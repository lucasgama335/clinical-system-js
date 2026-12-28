import { logger } from '@/common/utils/logger';
import { AppError } from '@/common/exceptions/AppError';
import {
    ApiError,
    BlockedReason,
    FinishReason,
    GoogleGenAI,
} from '@google/genai';

export interface GenerativeAiJsonInput {
    systemInstruction: string;
    prompt: string;
    maxOutputTokens: number;
    temperature?: number;
}

export interface IGenerativeAiClient {
    isConfigured(): boolean;
    generateJson(input: GenerativeAiJsonInput): Promise<unknown>;
}

export interface GeminiClientConfig {
    apiKey?: string;
    model: string;
    timeoutMs: number;
}

const BLOCKED_FINISH_REASONS = new Set<FinishReason>([
    FinishReason.SAFETY,
    FinishReason.RECITATION,
    FinishReason.LANGUAGE,
    FinishReason.BLOCKLIST,
    FinishReason.PROHIBITED_CONTENT,
    FinishReason.SPII,
]);

function contentBlockedError(): AppError {
    return new AppError(
        'Não foi possível melhorar o texto. Revise o conteúdo e tente novamente.',
        422,
        'AI_CONTENT_BLOCKED',
    );
}

function invalidResponseError(): AppError {
    return new AppError(
        'A IA retornou uma resposta inválida. Tente novamente em instantes.',
        502,
        'AI_INVALID_RESPONSE',
    );
}

function sanitizeProviderMessage(message: string): string {
    return message
        .replace(/AIza[0-9A-Za-z_-]+/g, '[REDACTED]')
        .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
        .slice(0, 500);
}

function extractProviderErrorMessage(error: ApiError): string {
    const raw = error.message;
    try {
        const parsed = JSON.parse(raw) as { error?: { message?: unknown } };
        if (typeof parsed.error?.message === 'string') {
            return sanitizeProviderMessage(parsed.error.message);
        }
    } catch {
        // Mantém a mensagem original sanitizada quando não for JSON.
    }
    return sanitizeProviderMessage(raw);
}

function parseJsonResponse(rawText: string): unknown {
    const trimmed = rawText.trim();
    try {
        return JSON.parse(trimmed);
    } catch {
        const firstBrace = trimmed.indexOf('{');
        const lastBrace = trimmed.lastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace) {
            try {
                return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
            } catch {
                // Cai no erro padrão de resposta inválida.
            }
        }
        throw invalidResponseError();
    }
}

export class GeminiClient implements IGenerativeAiClient {
    private readonly client?: GoogleGenAI;
    private readonly model: string;
    private readonly timeoutMs: number;

    constructor(config: GeminiClientConfig) {
        const apiKey = config.apiKey?.trim();
        this.client = apiKey ? new GoogleGenAI({ apiKey }) : undefined;
        this.model = config.model;
        this.timeoutMs = config.timeoutMs;
    }

    isConfigured(): boolean {
        return Boolean(this.client);
    }

    async generateJson(input: GenerativeAiJsonInput): Promise<unknown> {
        if (!this.client) {
            throw new AppError(
                'Integração com IA não configurada. Defina GEMINI_API_KEY no servidor.',
                503,
                'AI_NOT_CONFIGURED',
            );
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
            const response = await this.client.models.generateContent({
                model: this.model,
                contents: input.prompt,
                config: {
                    systemInstruction: input.systemInstruction,
                    responseMimeType: 'application/json',
                    temperature: input.temperature ?? 0.2,
                    maxOutputTokens: input.maxOutputTokens,
                    abortSignal: controller.signal,
                },
            });

            const blockReason = response.promptFeedback?.blockReason;
            if (blockReason && blockReason !== BlockedReason.BLOCKED_REASON_UNSPECIFIED) {
                throw contentBlockedError();
            }

            const finishReason = response.candidates?.[0]?.finishReason;
            if (finishReason && BLOCKED_FINISH_REASONS.has(finishReason)) {
                throw contentBlockedError();
            }
            if (finishReason === FinishReason.MAX_TOKENS) {
                throw invalidResponseError();
            }

            let rawText: string | undefined;
            try {
                rawText = response.text;
            } catch {
                throw invalidResponseError();
            }

            if (!rawText || rawText.trim().length === 0) {
                throw invalidResponseError();
            }

            return parseJsonResponse(rawText);
        } catch (error) {
            if (error instanceof AppError) {
                throw error;
            }
            if (controller.signal.aborted) {
                throw new AppError(
                    'O serviço de IA demorou para responder. Tente novamente em instantes.',
                    504,
                    'AI_TIMEOUT',
                );
            }

            const isProviderError = error instanceof ApiError;
            const providerStatus = isProviderError ? error.status : undefined;
            const providerMessage = isProviderError ? extractProviderErrorMessage(error) : undefined;
            logger.warn(
                {
                    provider: 'gemini',
                    model: this.model,
                    providerStatus,
                    providerMessage,
                    errorName: error instanceof Error ? error.name : undefined,
                },
                'Falha na chamada ao provedor de IA',
            );

            if (providerStatus === 429) {
                throw new AppError(
                    'O limite de requisições do serviço de IA foi atingido. Aguarde alguns instantes e tente novamente.',
                    429,
                    'AI_RATE_LIMITED',
                );
            }
            if (providerStatus === 404) {
                throw new AppError(
                    'O modelo de IA configurado não está disponível. Verifique GEMINI_MODEL no servidor.',
                    502,
                    'AI_MODEL_UNAVAILABLE',
                );
            }
            if (providerStatus === 401 || providerStatus === 403) {
                throw new AppError(
                    'A chave da API do serviço de IA foi recusada. Verifique GEMINI_API_KEY no servidor.',
                    502,
                    'AI_AUTH_FAILED',
                );
            }

            throw new AppError(
                'Não foi possível melhorar o texto com IA agora. Tente novamente em instantes.',
                502,
                'AI_PROVIDER_ERROR',
            );
        } finally {
            clearTimeout(timeout);
        }
    }
}

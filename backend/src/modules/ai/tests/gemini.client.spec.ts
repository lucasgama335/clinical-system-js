import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    generateContent: vi.fn(),
    warn: vi.fn(),
}));

vi.mock('@google/genai', () => {
    class MockApiError extends Error {
        status: number;

        constructor(options: { message: string; status: number }) {
            super(options.message);
            this.name = 'ApiError';
            this.status = options.status;
        }
    }

    return {
        ApiError: MockApiError,
        BlockedReason: {
            BLOCKED_REASON_UNSPECIFIED: 'BLOCKED_REASON_UNSPECIFIED',
            SAFETY: 'SAFETY',
            OTHER: 'OTHER',
        },
        FinishReason: {
            FINISH_REASON_UNSPECIFIED: 'FINISH_REASON_UNSPECIFIED',
            STOP: 'STOP',
            MAX_TOKENS: 'MAX_TOKENS',
            SAFETY: 'SAFETY',
            RECITATION: 'RECITATION',
            LANGUAGE: 'LANGUAGE',
            BLOCKLIST: 'BLOCKLIST',
            PROHIBITED_CONTENT: 'PROHIBITED_CONTENT',
            SPII: 'SPII',
        },
        GoogleGenAI: class {
            models = { generateContent: mocks.generateContent };
        },
    };
});

vi.mock('@/common/utils/logger', () => ({
    logger: { warn: mocks.warn },
}));

import { ApiError } from '@google/genai';
import { GeminiClient } from '../gemini.client';

const MODEL = 'gemini-3.5-flash-lite';

function successfulResponse(text = '{"improvedText":"Texto melhorado."}') {
    return {
        text,
        promptFeedback: { blockReason: 'BLOCKED_REASON_UNSPECIFIED' },
        candidates: [{ finishReason: 'STOP' }],
    };
}

function createClient(apiKey: string | undefined = 'test-api-key-1234567890') {
    return new GeminiClient({ apiKey, model: MODEL, timeoutMs: 1000 });
}

const INPUT = {
    systemInstruction: 'Instrução de sistema',
    prompt: 'Texto original do campo',
    maxOutputTokens: 256,
};

describe('[UNIT TEST]: Cliente Gemini de melhoria de texto', () => {
    beforeEach(() => {
        mocks.generateContent.mockReset();
        mocks.warn.mockReset();
        vi.useRealTimers();
    });

    it('não está configurado quando a API key está ausente e retorna 503 sem chamar o SDK', async () => {
        const client = new GeminiClient({ apiKey: undefined, model: MODEL, timeoutMs: 1000 });

        expect(client.isConfigured()).toBe(false);
        await expect(client.generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 503,
            code: 'AI_NOT_CONFIGURED',
        });
        expect(mocks.generateContent).not.toHaveBeenCalled();
    });

    it('trata API key em branco como não configurada', () => {
        expect(createClient('   ').isConfigured()).toBe(false);
    });

    it('envia modelo, prompt e configuração JSON com temperatura baixa e retorna o JSON parseado', async () => {
        mocks.generateContent.mockResolvedValue(successfulResponse());
        const client = createClient();

        const result = await client.generateJson({ ...INPUT, temperature: 0.1 });

        expect(client.isConfigured()).toBe(true);
        expect(result).toEqual({ improvedText: 'Texto melhorado.' });
        expect(mocks.generateContent).toHaveBeenCalledWith(
            expect.objectContaining({
                model: MODEL,
                contents: INPUT.prompt,
                config: expect.objectContaining({
                    systemInstruction: INPUT.systemInstruction,
                    responseMimeType: 'application/json',
                    temperature: 0.1,
                    maxOutputTokens: INPUT.maxOutputTokens,
                    abortSignal: expect.any(AbortSignal),
                }),
            }),
        );
    });

    it('usa temperatura 0.2 como padrão quando não informada', async () => {
        mocks.generateContent.mockResolvedValue(successfulResponse());
        const client = createClient();

        await client.generateJson(INPUT);

        expect(mocks.generateContent.mock.calls[0]?.[0]?.config?.temperature).toBe(0.2);
    });

    it('extrai JSON mesmo quando o modelo envolve a resposta em bloco de código', async () => {
        mocks.generateContent.mockResolvedValue(
            successfulResponse('```json\n{"improvedText":"Texto limpo."}\n```'),
        );
        const client = createClient();

        await expect(client.generateJson(INPUT)).resolves.toEqual({ improvedText: 'Texto limpo.' });
    });

    it('retorna 422 AI_CONTENT_BLOCKED quando o prompt é bloqueado pelo provedor', async () => {
        mocks.generateContent.mockResolvedValue({
            text: undefined,
            promptFeedback: { blockReason: 'SAFETY' },
            candidates: [],
        });

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 422,
            code: 'AI_CONTENT_BLOCKED',
        });
    });

    it.each([
        'SAFETY',
        'RECITATION',
        'LANGUAGE',
        'BLOCKLIST',
        'PROHIBITED_CONTENT',
        'SPII',
    ])('retorna 422 AI_CONTENT_BLOCKED quando o finishReason é %s', async (finishReason) => {
        mocks.generateContent.mockResolvedValue({
            text: '{"improvedText":"não deveria retornar"}',
            candidates: [{ finishReason }],
        });

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 422,
            code: 'AI_CONTENT_BLOCKED',
        });
    });

    it.each([
        ['texto ausente', { text: undefined, candidates: [{ finishReason: 'STOP' }] }],
        ['texto vazio', { text: '   ', candidates: [{ finishReason: 'STOP' }] }],
        ['JSON inválido', { text: 'não é json', candidates: [{ finishReason: 'STOP' }] }],
        ['finishReason MAX_TOKENS', { text: '{"improvedText":"cortado"', candidates: [{ finishReason: 'MAX_TOKENS' }] }],
        ['getter de texto lançando erro', { get text() { throw new Error('sem texto'); }, candidates: [] }],
    ])('retorna 502 AI_INVALID_RESPONSE para %s', async (_label, response) => {
        mocks.generateContent.mockResolvedValue(response);

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 502,
            code: 'AI_INVALID_RESPONSE',
        });
    });

    it('mapeia 429 do provedor para AI_RATE_LIMITED', async () => {
        mocks.generateContent.mockRejectedValue(
            new ApiError({ message: 'Too Many Requests', status: 429 }),
        );

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 429,
            code: 'AI_RATE_LIMITED',
        });
    });

    it('mapeia 404 do provedor para AI_MODEL_UNAVAILABLE com orientação de configuração', async () => {
        mocks.generateContent.mockRejectedValue(
            new ApiError({
                message: '{"error":{"message":"model not found"}}',
                status: 404,
            }),
        );

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 502,
            code: 'AI_MODEL_UNAVAILABLE',
            message: expect.stringContaining('GEMINI_MODEL'),
        });
    });

    it.each([401, 403])('mapeia %s do provedor para AI_AUTH_FAILED', async (status) => {
        mocks.generateContent.mockRejectedValue(
            new ApiError({ message: '{"error":{"message":"unauthorized"}}', status }),
        );

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 502,
            code: 'AI_AUTH_FAILED',
            message: expect.stringContaining('GEMINI_API_KEY'),
        });
    });

    it('mapeia erro genérico do provedor para AI_PROVIDER_ERROR e registra mensagem sanitizada', async () => {
        mocks.generateContent.mockRejectedValue(
            new ApiError({
                message: JSON.stringify({
                    error: {
                        message: 'Falha ao validar a chave AIzaSuperSecretKey123 no provedor',
                    },
                }),
                status: 400,
            }),
        );

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 502,
            code: 'AI_PROVIDER_ERROR',
        });

        expect(mocks.warn).toHaveBeenCalledWith(
            expect.objectContaining({
                provider: 'gemini',
                model: MODEL,
                providerStatus: 400,
                providerMessage: expect.stringContaining('[REDACTED]'),
            }),
            'Falha na chamada ao provedor de IA',
        );
        const logged = mocks.warn.mock.calls[0]?.[0] as { providerMessage?: string };
        expect(logged.providerMessage).not.toContain('AIzaSuperSecretKey123');
        expect(logged.providerMessage).not.toContain(INPUT.prompt);
    });

    it('mapeia erro não-ApiError para AI_PROVIDER_ERROR registrando apenas o nome do erro', async () => {
        mocks.generateContent.mockRejectedValue(new TypeError('fetch failed'));

        await expect(createClient().generateJson(INPUT)).rejects.toMatchObject({
            statusCode: 502,
            code: 'AI_PROVIDER_ERROR',
        });

        expect(mocks.warn).toHaveBeenCalledWith(
            expect.objectContaining({
                providerStatus: undefined,
                providerMessage: undefined,
                errorName: 'TypeError',
            }),
            'Falha na chamada ao provedor de IA',
        );
    });

    it('retorna 504 AI_TIMEOUT quando a chamada excede o tempo limite', async () => {
        vi.useFakeTimers();
        mocks.generateContent.mockImplementation(
            (args: { config?: { abortSignal?: AbortSignal } }) =>
                new Promise((_resolve, reject) => {
                    args.config?.abortSignal?.addEventListener('abort', () => {
                        reject(new Error('aborted'));
                    });
                }),
        );

        const client = new GeminiClient({ apiKey: 'test-api-key-1234567890', model: MODEL, timeoutMs: 50 });
        const promise = client.generateJson(INPUT);
        const expectation = expect(promise).rejects.toMatchObject({
            statusCode: 504,
            code: 'AI_TIMEOUT',
        });

        await vi.advanceTimersByTimeAsync(51);
        await expectation;
    });
});

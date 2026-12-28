import { AppError } from '@/common/exceptions/AppError';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { resolveRequestIp } from '@/common/utils/normalize-ip';
import { Request, RequestHandler } from 'express';
import { ClientRateLimitInfo, ipKeyGenerator, Options, rateLimit, Store } from 'express-rate-limit';
import crypto from 'node:crypto';
import { RedisStore, SendCommandFn } from 'rate-limit-redis';
import { withFailOpen } from './with-fail-open';

export interface IRedisCaller {
    call(command: string, ...args: string[]): Promise<unknown>;
    status?: string;
}

export type RateLimiterScope = 'ip' | 'email' | 'ipEmail' | 'userId';

export interface RateLimiterPolicy {
    scope: RateLimiterScope;
    windowMs: number;
    max: number;
    prefix: string;
    name?: string;
    skipSuccessfulRequests?: boolean;
    /** Teto de chaves no store em memória usado no fallback quando o Redis cai (proteção anti-OOM). */
    maxMemoryKeys?: number;
}

export interface FailOpenRateLimiter {
    middleware: RequestHandler;
    resetKey(key: string): Promise<void>;
    getStatus(key: string): Promise<ClientRateLimitInfo | null>;
}

const DEFAULT_MAX_MEMORY_KEYS = 10_000;
const MAX_PRUNE_INTERVAL_MS = 60_000;

interface MemoryCounterEntry {
    totalHits: number;
    resetTimeMs: number;
}

/**
 * Store em memória com limite rígido de cardinalidade (LRU + expurgo de expirados)
 * para o fallback de rate limiting quando o Redis está indisponível.
 * Impede crescimento ilimitado de RAM (OOM) sob ataques distribuídos durante queda do Redis.
 */
export class BoundedMemoryStore implements Store {
    public readonly localKeys = true;
    private readonly entries = new Map<string, MemoryCounterEntry>();
    private readonly maxKeys: number;
    private windowMs = 60_000;
    private pruneTimer: NodeJS.Timeout | null = null;

    constructor(maxKeys = DEFAULT_MAX_MEMORY_KEYS) {
        this.maxKeys = Math.max(100, maxKeys);
    }

    init(options: Options): void {
        this.windowMs = options.windowMs;
        if (this.pruneTimer) {
            clearInterval(this.pruneTimer);
        }

        const pruneIntervalMs = Math.max(5_000, Math.min(this.windowMs, MAX_PRUNE_INTERVAL_MS));
        this.pruneTimer = setInterval(() => {
            this.pruneExpired(Date.now());
        }, pruneIntervalMs);
        this.pruneTimer.unref();
    }

    private pruneExpired(nowMs: number): void {
        for (const [key, entry] of this.entries) {
            if (entry.resetTimeMs <= nowMs) {
                this.entries.delete(key);
            }
        }
    }

    increment(key: string): ClientRateLimitInfo {
        const nowMs = Date.now();
        const existing = this.entries.get(key);

        if (existing && existing.resetTimeMs > nowMs) {
            existing.totalHits += 1;
            // Move para o fim do Map para manter ordenação LRU
            this.entries.delete(key);
            this.entries.set(key, existing);
            return {
                totalHits: existing.totalHits,
                resetTime: new Date(existing.resetTimeMs),
            };
        }

        if (existing) {
            this.entries.delete(key);
        }

        if (this.entries.size >= this.maxKeys) {
            this.pruneExpired(nowMs);
        }

        while (this.entries.size >= this.maxKeys) {
            const oldestKey = this.entries.keys().next().value;
            if (oldestKey === undefined) {
                break;
            }
            this.entries.delete(oldestKey);
        }

        const resetTimeMs = nowMs + this.windowMs;
        this.entries.set(key, { totalHits: 1, resetTimeMs });

        return {
            totalHits: 1,
            resetTime: new Date(resetTimeMs),
        };
    }

    get(key: string): ClientRateLimitInfo | undefined {
        const existing = this.entries.get(key);
        if (!existing) {
            return undefined;
        }
        if (existing.resetTimeMs <= Date.now()) {
            this.entries.delete(key);
            return undefined;
        }
        return {
            totalHits: existing.totalHits,
            resetTime: new Date(existing.resetTimeMs),
        };
    }

    decrement(key: string): void {
        const existing = this.entries.get(key);
        if (!existing) {
            return;
        }

        if (existing.resetTimeMs <= Date.now()) {
            this.entries.delete(key);
            return;
        }

        if (existing.totalHits > 0) {
            existing.totalHits -= 1;
        }
    }

    resetKey(key: string): void {
        this.entries.delete(key);
    }

    resetAll(): void {
        this.entries.clear();
    }

    shutdown(): void {
        if (this.pruneTimer) {
            clearInterval(this.pruneTimer);
            this.pruneTimer = null;
        }
        this.entries.clear();
    }
}

/**
 * Normaliza e aplica SHA-256 no e-mail usado como chave do rate limiter:
 * - Limita o tamanho da chave no Redis a 64 bytes fixos (mesmo antes da validação Zod).
 * - Evita armazenar PII (e-mail em texto claro) nas chaves do Redis (LGPD).
 */
export const getAccountKey = (email: string) => {
    const normalized = email.trim().toLowerCase();
    return normalized.length > 0 ? hashToken(normalized) : 'unknown';
};

/**
 * Compõe a chave (IP normalizado + hash do e-mail) para isolar tentativas falhas por origem
 * sem permitir que um atacante de outro IP bloqueie a conta da vítima.
 */
export const getIpAccountKey = (ip: string, email: string) => {
    const trimmedIp = ip.trim();
    const normalizedIp = trimmedIp.length > 0 ? ipKeyGenerator(trimmedIp) : 'unknown';
    return `${normalizedIp}:${getAccountKey(email)}`;
};

const rateLimitHandlerIP = () => {
    throw new AppError('Muitas tentativas excedidas a partir deste IP. Tente novamente mais tarde.', 429);
};

const rateLimitHandlerAccount = () => {
    throw new AppError('Muitas tentativas excedidas desta conta. Tente novamente mais tarde.', 429);
};

const emailKeyGenerator = (req: Request) => {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    return getAccountKey(email);
};

const ipEmailKeyGenerator = (req: Request) => {
    const rawIp = resolveRequestIp(req) ?? '';
    const normalizedIp = rawIp.length > 0 ? ipKeyGenerator(rawIp) : 'unknown';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    return `${normalizedIp}:${getAccountKey(email)}`;
};

const userIdKeyGenerator = (req: Request) => req.user?.id ?? 'unknown';

const SCOPE_CONFIG: Record<RateLimiterScope, { handler: () => void; keyGenerator?: (req: Request) => string }> = {
    ip: { handler: rateLimitHandlerIP },
    email: { handler: rateLimitHandlerAccount, keyGenerator: emailKeyGenerator },
    ipEmail: { handler: rateLimitHandlerAccount, keyGenerator: ipEmailKeyGenerator },
    userId: { handler: rateLimitHandlerAccount, keyGenerator: userIdKeyGenerator },
};

function isNoScriptError(error: unknown): boolean {
    return error instanceof Error && error.message.toUpperCase().includes('NOSCRIPT');
}

function computeScriptSha1(script: string): string {
    return crypto.createHash('sha1').update(script).digest('hex');
}

function createRedisSendCommand(client: IRedisCaller): SendCommandFn {
    // Guarda o corpo dos scripts Lua registrados pelo RedisStore para recarga automática em caso de NOSCRIPT
    // (cobre tanto o boot com lazyConnect: true quanto eventuais restarts do Redis em produção).
    const scriptsBySha = new Map<string, string>();

    return (async (...args: string[]) => {
        const [command, ...rest] = args;
        const normalizedCommand = command?.toUpperCase();

        if (normalizedCommand === 'SCRIPT' && rest[0]?.toUpperCase() === 'LOAD' && typeof rest[1] === 'string') {
            const scriptBody = rest[1];
            const expectedSha = computeScriptSha1(scriptBody);
            scriptsBySha.set(expectedSha, scriptBody);

            // Com lazyConnect: true, evita disparar conexão prematura durante o import dos módulos
            // antes de bootstrap() chamar redisClient.connect(). O script será carregado no 1º NOSCRIPT.
            if (client.status === 'wait') {
                return expectedSha;
            }

            try {
                const loadedSha = await client.call(command!, ...rest);
                if (typeof loadedSha === 'string') {
                    scriptsBySha.set(loadedSha.toLowerCase(), scriptBody);
                }
                return loadedSha;
            } catch {
                return expectedSha;
            }
        }

        try {
            return await client.call(command!, ...rest);
        } catch (error: unknown) {
            if (normalizedCommand === 'EVALSHA' && isNoScriptError(error)) {
                const sha = rest[0]?.toLowerCase();
                const scriptBody = sha ? scriptsBySha.get(sha) : undefined;
                if (scriptBody) {
                    await client.call('SCRIPT', 'LOAD', scriptBody);
                    return await client.call(command!, ...rest);
                }
            }
            throw error;
        }
    }) as SendCommandFn;
}

/**
 * Cria um factory de rate limiters (Redis + fallback em memória com teto de chaves e fail-open)
 * desacoplado da instância concreta do Redis, facilitando testes e manutenção.
 */
export function createRateLimiterFactory(client: IRedisCaller) {
    const sendCommand = createRedisSendCommand(client);

    const normalizeStatus = (info: ClientRateLimitInfo | undefined): ClientRateLimitInfo | null => {
        if (!info || !Number.isFinite(info.totalHits) || info.totalHits <= 0) {
            return null;
        }
        return info;
    };

    return function createRateLimiter(policy: RateLimiterPolicy): FailOpenRateLimiter {
        const scopeConfig = SCOPE_CONFIG[policy.scope];
        const limiterName = policy.name ?? policy.prefix.replace(/^rl:/, '').replace(/:$/, '').replaceAll(':', '-');

        const baseOptions = {
            windowMs: policy.windowMs,
            max: policy.max,
            standardHeaders: true,
            legacyHeaders: false,
            skipSuccessfulRequests: policy.skipSuccessfulRequests ?? false,
            keyGenerator: scopeConfig.keyGenerator,
            handler: scopeConfig.handler,
        };

        const redisLimiter = rateLimit({
            ...baseOptions,
            store: new RedisStore({
                sendCommand,
                prefix: policy.prefix,
            }),
        });

        const memoryLimiter = rateLimit({
            ...baseOptions,
            store: new BoundedMemoryStore(policy.maxMemoryKeys),
        });

        return {
            middleware: withFailOpen(redisLimiter, memoryLimiter, limiterName),
            async resetKey(key: string): Promise<void> {
                try {
                    await redisLimiter.resetKey(key);
                } catch (error) {
                    logger.warn({ err: error, limiter: limiterName }, '[RateLimiter] Erro ao resetar chave no Redis (silenciado)');
                }

                try {
                    await memoryLimiter.resetKey(key);
                } catch (error) {
                    logger.warn({ err: error, limiter: limiterName }, '[RateLimiter] Erro ao resetar chave no Fallback (silenciado)');
                }
            },
            async getStatus(key: string): Promise<ClientRateLimitInfo | null> {
                try {
                    return normalizeStatus(await redisLimiter.getKey(key));
                } catch {
                    // Redis indisponível: reflete o contador do fallback em memória usado pelo fail-open.
                }
                try {
                    return normalizeStatus(await memoryLimiter.getKey(key));
                } catch {
                    return null;
                }
            },
        };
    };
}

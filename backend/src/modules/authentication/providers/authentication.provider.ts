import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';

export interface IRedisPipeline {
    set(key: string, value: string, mode: 'EX', seconds: number): unknown;
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): unknown;
    exec(): Promise<unknown>;
}

export interface IRedisCache {
    get(key: string): Promise<string | null>;
    mget?(...keys: string[]): Promise<(string | null)[]>;
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
    del(key: string): Promise<number>;
    eval?(script: string, numkeys: number, ...args: (string | number)[]): Promise<unknown>;
    pipeline?(): IRedisPipeline;
}

export interface SessionValidationState {
    isActive: boolean;
    revokedAt: Date | null;
    sessionRevoked: boolean;
    isEmailConfirmed?: boolean;
    isConsentsCompliant?: boolean;
}

export interface IUserSessionsRevocationProvider {
    getSessionValidationState(userId: string, sessionId?: string): Promise<SessionValidationState>;
    getRevokedAt(userId: string): Promise<Date | null>;
    revokeAllTokens(userId: string): Promise<void>;
    invalidateRevokedAtCache(userId: string): Promise<void>;
    markTokensRevokedInCache?(userId: string, revokedAt?: Date): Promise<void>;
    markUserRevokedInCache(userId: string, revokedAt?: Date): Promise<void>;
    markUserActiveInCache(userId: string, changedAt?: Date): Promise<void>;
    revokeSession(sessionId: string): Promise<void>;
    isSessionRevoked(sessionId: string): Promise<boolean>;
    isUserActive(userId: string): Promise<boolean>;
}

const CACHE_TTL_SECONDS = 60;
const REVOCATION_CACHE_TTL_SECONDS = 3600;

function formatActiveStatus(isActive: boolean, changedAtMs: number): string {
    return `${isActive ? '1' : '0'}:${changedAtMs}`;
}

function parseActiveStatus(value: string | null): boolean | null {
    if (value === null) {
        return null;
    }
    return value.startsWith('1');
}

function parseActiveStatusTimestamp(value: string | null): number {
    if (value === null) {
        return 0;
    }
    const separatorIndex = value.indexOf(':');
    if (separatorIndex < 0) {
        return 0;
    }
    const parsed = Number(value.slice(separatorIndex + 1));
    return Number.isFinite(parsed) ? parsed : 0;
}

const MONOTONIC_MARK_TOKENS_REVOKED_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local incoming = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local currentNum = current and current ~= 'null' and tonumber(current) or nil
if (not currentNum) or (incoming > currentNum) then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ttl)
    return 1
end
if redis.call('TTL', KEYS[1]) < ttl then
    redis.call('EXPIRE', KEYS[1], ttl)
end
return 0
`;

// Atualiza o status de atividade apenas se o timestamp da mudança for mais
// recente que o já cacheado. Assim, uma escrita atrasada de suspensão não
// sobrescreve uma reativação posterior (e vice-versa).
const SET_ACTIVE_STATUS_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local incoming = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local currentTs = 0
if current then
    local sep = string.find(current, ':', 1, true)
    if sep then
        currentTs = tonumber(string.sub(current, sep + 1)) or 0
    end
end
if (not current) or (incoming >= currentTs) then
    redis.call('SET', KEYS[1], ARGV[3] .. ':' .. ARGV[1], 'EX', ttl)
    return 1
end
return 0
`;

const MONOTONIC_MARK_USER_REVOKED_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local incoming = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local currentNum = current and current ~= 'null' and tonumber(current) or nil
if (not currentNum) or (incoming > currentNum) then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ttl)
elseif redis.call('TTL', KEYS[1]) < ttl then
    redis.call('EXPIRE', KEYS[1], ttl)
end
local active = redis.call('GET', KEYS[2])
local activeTs = 0
if active then
    local sep = string.find(active, ':', 1, true)
    if sep then
        activeTs = tonumber(string.sub(active, sep + 1)) or 0
    end
end
if (not active) or (incoming >= activeTs) then
    redis.call('SET', KEYS[2], '0:' .. ARGV[1], 'EX', ttl)
end
return 1
`;

interface PendingCacheWrite {
    key: string;
    value: string;
    ttlSeconds: number;
}

export class UserSessionsRevocationProvider implements IUserSessionsRevocationProvider {
    private readonly runSecurityCacheWrite = createResilientSecurityCacheWriter({
        component: 'session-revocation-cache',
        logPrefix: '[SessionRevocation]',
    });

    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly cache: IRedisCache,
        private readonly refreshTokenRepository?: IRefreshTokensRepository,
        private readonly consentsFingerprint?: string,
        private readonly isEmailConfirmationPending?: (userId: string) => boolean,
        private readonly isConsentsCompliancePending?: (userId: string) => boolean,
    ) {}

    private async readKeys(keys: string[]): Promise<(string | null)[]> {
        try {
            if (this.cache.mget) {
                return await this.cache.mget(...keys);
            }
            return await Promise.all(keys.map((key) => this.cache.get(key)));
        } catch {
            // Redis fora do ar: cai no fallback consolidado do PostgreSQL
            return keys.map(() => null);
        }
    }

    private async writeEntriesBestEffort(entries: PendingCacheWrite[]): Promise<void> {
        if (entries.length === 0) {
            return;
        }
        if (this.cache.pipeline) {
            try {
                const pipeline = this.cache.pipeline();
                for (const entry of entries) {
                    pipeline.set(entry.key, entry.value, 'EX', entry.ttlSeconds, 'NX');
                }
                const results = await pipeline.exec();
                const hasCommandError =
                    !Array.isArray(results) ||
                    results.length !== entries.length ||
                    results.some((result) => result instanceof Error || (Array.isArray(result) && Boolean(result[0])));
                if (!hasCommandError) {
                    return;
                }
            } catch {
                // Falha no pipeline: tenta escrita individual abaixo (fail-open)
            }
        }
        await Promise.allSettled(entries.map((entry) => this.cache.set(entry.key, entry.value, 'EX', entry.ttlSeconds, 'NX')));
    }

    private async writeActiveStatusWithoutEval(userId: string, status: '0' | '1', changedAtMs: number, ttlSeconds: number): Promise<void> {
        const activeKey = `user-active:${userId}`;
        const current = await this.cache.get(activeKey);
        if (current !== null && changedAtMs < parseActiveStatusTimestamp(current)) {
            return;
        }
        await this.cache.set(activeKey, formatActiveStatus(status === '1', changedAtMs), 'EX', ttlSeconds);
    }

    private async writeActiveStatusGuarded(userId: string, status: '0' | '1', changedAtMs: number, ttlSeconds: number): Promise<void> {
        const activeKey = `user-active:${userId}`;
        if (this.cache.eval) {
            try {
                await this.cache.eval(SET_ACTIVE_STATUS_SCRIPT, 1, activeKey, changedAtMs, ttlSeconds, status);
                return;
            } catch {
                // eval indisponível/falhou: tenta escrita condicional individual abaixo
            }
        }
        await this.writeActiveStatusWithoutEval(userId, status, changedAtMs, ttlSeconds);
    }

    async getSessionValidationState(userId: string, sessionId?: string): Promise<SessionValidationState> {
        const readStartedAt = Date.now();
        const revokedAtKey = `tokens-revoked-at:${userId}`;
        const activeKey = `user-active:${userId}`;
        const emailConfirmedKey = `user-email-confirmed:${userId}`;
        const sessionRevokedKey = sessionId ? `session-revoked:${sessionId}` : null;
        const consentsCompliantKey = this.consentsFingerprint ? `user-consents-compliant:${userId}:${this.consentsFingerprint}` : null;
        // Se uma escrita/invalidação falhou e está pendente de reconciliação,
        // não confia no valor antigo do cache: cai para o PostgreSQL.
        const hasPendingRevokedAt = this.runSecurityCacheWrite.hasPending(`tokens-revoked:${userId}`);
        const hasPendingUserActive = this.runSecurityCacheWrite.hasPending(`user-active:${userId}`);
        const hasPendingSession = sessionId ? this.runSecurityCacheWrite.hasPending(`session-revoked:${sessionId}`) : false;
        const hasPendingEmailConfirmed = this.isEmailConfirmationPending?.(userId) ?? false;
        const hasPendingConsents = this.isConsentsCompliancePending?.(userId) ?? false;

        const keysToRead = [revokedAtKey, activeKey, emailConfirmedKey];
        const sessionKeyIndex = sessionRevokedKey ? keysToRead.push(sessionRevokedKey) - 1 : -1;
        const consentsKeyIndex = consentsCompliantKey ? keysToRead.push(consentsCompliantKey) - 1 : -1;

        const values = await this.readKeys(keysToRead);
        const cachedRevokedAt = hasPendingRevokedAt ? null : (values[0] ?? null);
        const cachedActiveRaw = hasPendingUserActive ? null : (values[1] ?? null);
        const cachedActive = parseActiveStatus(cachedActiveRaw);
        const cachedEmailConfirmed = hasPendingEmailConfirmed ? null : (values[2] ?? null);
        const cachedSessionRevoked = sessionKeyIndex >= 0 && !hasPendingSession ? (values[sessionKeyIndex] ?? null) : null;
        const cachedConsentsCompliant = consentsKeyIndex >= 0 && !hasPendingConsents ? (values[consentsKeyIndex] ?? null) : null;
        const isConsentsCompliant = cachedConsentsCompliant === '1' ? true : cachedConsentsCompliant === '0' ? false : undefined;

        if (cachedActive === false) {
            return {
                isActive: false,
                revokedAt: cachedRevokedAt && cachedRevokedAt !== 'null' ? new Date(Number(cachedRevokedAt)) : null,
                sessionRevoked: cachedSessionRevoked === '1',
                isEmailConfirmed: cachedEmailConfirmed === null ? undefined : cachedEmailConfirmed === '1',
                ...(isConsentsCompliant !== undefined ? { isConsentsCompliant } : {}),
            };
        }

        const needsUserDbLookup = cachedRevokedAt === null || cachedActive === null || cachedEmailConfirmed === null;
        const needsSessionDbLookup = Boolean(sessionId && cachedSessionRevoked === null && this.refreshTokenRepository);

        const [dbUserState, dbSession] = await Promise.all([
            needsUserDbLookup ? this.userRepository.getAuthSecurityState(userId) : Promise.resolve(undefined),
            needsSessionDbLookup && sessionId && this.refreshTokenRepository ? this.refreshTokenRepository.findById(sessionId) : Promise.resolve(undefined),
        ]);

        let isActive: boolean;
        let revokedAt: Date | null;
        let isEmailConfirmed: boolean | undefined;
        const cacheWrites: PendingCacheWrite[] = [];

        if (needsUserDbLookup) {
            if (!dbUserState) {
                isActive = false;
                revokedAt = null;
                isEmailConfirmed = undefined;
                if (cachedActive === null) {
                    cacheWrites.push({
                        key: activeKey,
                        value: formatActiveStatus(false, readStartedAt),
                        ttlSeconds: CACHE_TTL_SECONDS,
                    });
                }
                if (cachedRevokedAt === null) {
                    cacheWrites.push({ key: revokedAtKey, value: 'null', ttlSeconds: CACHE_TTL_SECONDS });
                }
            } else {
                isActive = dbUserState.isActive;
                revokedAt = dbUserState.tokensRevokedAt;
                isEmailConfirmed = dbUserState.isEmailConfirmed;
                if (cachedActive === null) {
                    cacheWrites.push({
                        key: activeKey,
                        value: formatActiveStatus(isActive, readStartedAt),
                        ttlSeconds: CACHE_TTL_SECONDS,
                    });
                }
                if (cachedRevokedAt === null) {
                    cacheWrites.push({
                        key: revokedAtKey,
                        value: revokedAt ? revokedAt.getTime().toString() : 'null',
                        ttlSeconds: CACHE_TTL_SECONDS,
                    });
                }
                if (cachedEmailConfirmed === null) {
                    cacheWrites.push({
                        key: emailConfirmedKey,
                        value: isEmailConfirmed ? '1' : '0',
                        ttlSeconds: CACHE_TTL_SECONDS,
                    });
                }
            }
        } else {
            isActive = cachedActive === true;
            revokedAt = cachedRevokedAt === 'null' ? null : new Date(Number(cachedRevokedAt));
            isEmailConfirmed = cachedEmailConfirmed === '1';
        }

        let sessionRevoked = false;
        if (sessionId) {
            if (cachedSessionRevoked !== null && cachedSessionRevoked !== undefined) {
                sessionRevoked = cachedSessionRevoked === '1';
            } else if (needsSessionDbLookup) {
                sessionRevoked = !dbSession || (dbSession.revokedAt !== null && new Date() > new Date(dbSession.expiresAt));
                if (sessionRevokedKey) {
                    cacheWrites.push({
                        key: sessionRevokedKey,
                        value: sessionRevoked ? '1' : '0',
                        ttlSeconds: CACHE_TTL_SECONDS,
                    });
                }
            }
        }

        await this.writeEntriesBestEffort(cacheWrites);

        return {
            isActive,
            revokedAt,
            sessionRevoked,
            isEmailConfirmed,
            ...(isConsentsCompliant !== undefined ? { isConsentsCompliant } : {}),
        };
    }

    async getRevokedAt(userId: string): Promise<Date | null> {
        const cacheKey = `tokens-revoked-at:${userId}`;
        const hasPendingWrite = this.runSecurityCacheWrite.hasPending(`tokens-revoked:${userId}`);
        if (!hasPendingWrite) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached !== null) {
                    return cached === 'null' ? null : new Date(Number(cached));
                }
            } catch {
                // Redis fora do ar: segue direto pro banco, não bloqueia nem ignora a checagem
            }
        }
        const value = await this.userRepository.getTokensRevokedAt(userId);
        if (!hasPendingWrite) {
            try {
                await this.cache.set(cacheKey, value ? value.getTime().toString() : 'null', 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // cache indisponível não deveria travar o fluxo
            }
        }
        return value;
    }

    async invalidateRevokedAtCache(userId: string): Promise<void> {
        await this.runSecurityCacheWrite(
            'invalidate-revoked-at',
            { targetId: userId },
            async () => {
                await this.cache.del(`tokens-revoked-at:${userId}`);
            },
            { queueKey: `tokens-revoked:${userId}` },
        );
    }

    async markTokensRevokedInCache(userId: string, revokedAt = new Date()): Promise<void> {
        const key = `tokens-revoked-at:${userId}`;
        const timestampStr = revokedAt.getTime().toString();
        await this.runSecurityCacheWrite(
            'mark-tokens-revoked',
            { targetId: userId },
            async () => {
                if (this.cache.eval) {
                    await this.cache.eval(MONOTONIC_MARK_TOKENS_REVOKED_SCRIPT, 1, key, timestampStr, REVOCATION_CACHE_TTL_SECONDS);
                    return;
                }
                await this.cache.set(key, timestampStr, 'EX', REVOCATION_CACHE_TTL_SECONDS);
            },
            { queueKey: `tokens-revoked:${userId}` },
        );
    }

    async markUserRevokedInCache(userId: string, revokedAt = new Date()): Promise<void> {
        const revokedAtKey = `tokens-revoked-at:${userId}`;
        const activeKey = `user-active:${userId}`;
        const timestampMs = revokedAt.getTime();
        const timestampStr = timestampMs.toString();

        if (this.cache.eval) {
            try {
                await this.cache.eval(MONOTONIC_MARK_USER_REVOKED_SCRIPT, 2, revokedAtKey, activeKey, timestampStr, REVOCATION_CACHE_TTL_SECONDS);
                return;
            } catch {
                // fallback abaixo com escrita individual resiliente
            }
        }

        await Promise.all([
            this.markTokensRevokedInCache(userId, revokedAt),
            this.runSecurityCacheWrite(
                'mark-user-inactive',
                { targetId: userId },
                async () => {
                    await this.writeActiveStatusWithoutEval(userId, '0', timestampMs, REVOCATION_CACHE_TTL_SECONDS);
                },
                { queueKey: `user-active:${userId}` },
            ),
        ]);
    }

    async isUserActive(userId: string): Promise<boolean> {
        const cacheKey = `user-active:${userId}`;
        const hasPendingWrite = this.runSecurityCacheWrite.hasPending(`user-active:${userId}`);
        if (!hasPendingWrite) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached !== null) {
                    return parseActiveStatus(cached) ?? false;
                }
            } catch {
                // Fail-open: Redis indisponível cai direto para o PostgreSQL
            }
        }
        const readStartedAt = Date.now();
        const active = await this.userRepository.isUserActive(userId);
        if (!hasPendingWrite) {
            try {
                await this.cache.set(cacheKey, formatActiveStatus(active, readStartedAt), 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // Falha ao popular cache não interrompe a requisição
            }
        }
        return active;
    }

    async markUserActiveInCache(userId: string, changedAt = new Date()): Promise<void> {
        const queueKey = `user-active:${userId}`;
        this.runSecurityCacheWrite.cancelPending(queueKey);
        await this.runSecurityCacheWrite(
            'mark-user-active',
            { targetId: userId },
            async () => {
                await this.writeActiveStatusGuarded(userId, '1', changedAt.getTime(), CACHE_TTL_SECONDS);
            },
            { queueKey },
        );
    }

    async revokeAllTokens(userId: string): Promise<void> {
        const now = new Date();
        await this.userRepository.setTokensRevokedAt(userId, now);
        await this.markTokensRevokedInCache(userId, now);
    }

    async revokeSession(sessionId: string): Promise<void> {
        await this.runSecurityCacheWrite(
            'revoke-session',
            { targetId: sessionId },
            async () => {
                // Marca a sessão específica como revogada por 1h (cobre todo o tempo de vida de qualquer accessToken emitido para ela)
                await this.cache.set(`session-revoked:${sessionId}`, '1', 'EX', REVOCATION_CACHE_TTL_SECONDS);
            },
            { queueKey: `session-revoked:${sessionId}` },
        );
    }

    async isSessionRevoked(sessionId: string): Promise<boolean> {
        const cacheKey = `session-revoked:${sessionId}`;
        const hasPendingWrite = this.runSecurityCacheWrite.hasPending(`session-revoked:${sessionId}`);
        if (!hasPendingWrite) {
            try {
                const cached = await this.cache.get(cacheKey);
                if (cached !== null) {
                    return cached === '1';
                }
            } catch {
                // Redis fora do ar: segue pro fallback no banco
            }
        }
        if (!this.refreshTokenRepository) {
            return false;
        }
        const session = await this.refreshTokenRepository.findById(sessionId);
        // Sessão explicitamente encerrada tem expiresAt vencido (enquanto rotação mantém expiresAt no futuro para o grace period)
        const revoked = !session || (session.revokedAt !== null && new Date() > new Date(session.expiresAt));
        if (!hasPendingWrite) {
            try {
                await this.cache.set(cacheKey, revoked ? '1' : '0', 'EX', CACHE_TTL_SECONDS, 'NX');
            } catch {
                // falha de cache não bloqueia autenticação
            }
        }
        return revoked;
    }
}

export async function persistGlobalRevocationInCache(
    provider: Pick<IUserSessionsRevocationProvider, 'markTokensRevokedInCache' | 'invalidateRevokedAtCache'> | undefined,
    userId: string,
    revokedAt: Date,
): Promise<void> {
    if (!provider) {
        return;
    }
    if (provider.markTokensRevokedInCache) {
        await provider.markTokensRevokedInCache(userId, revokedAt);
        return;
    }
    await provider.invalidateRevokedAtCache(userId);
}

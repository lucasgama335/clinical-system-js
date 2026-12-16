import { createResilientSecurityCacheWriter } from '@/common/infra/redis-security-cache';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';

export interface IRedisPipeline {
    set(key: string, value: string, mode: 'EX', seconds: number): unknown;
    exec(): Promise<unknown>;
}

export interface IRedisCache {
    get(key: string): Promise<string | null>;
    mget?(...keys: string[]): Promise<(string | null)[]>;
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    del(key: string): Promise<number>;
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
    revokeSession(sessionId: string): Promise<void>;
    isSessionRevoked(sessionId: string): Promise<boolean>;
    isUserActive(userId: string): Promise<boolean>;
    invalidateUserActiveCache(userId: string): Promise<void>;
}

const CACHE_TTL_SECONDS = 300;
const REVOCATION_CACHE_TTL_SECONDS = 3600;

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
                    pipeline.set(entry.key, entry.value, 'EX', entry.ttlSeconds);
                }
                await pipeline.exec();
            } catch {
                // Falha ao popular cache não interrompe a autenticação
            }
            return;
        }

        await Promise.allSettled(entries.map((entry) => this.cache.set(entry.key, entry.value, 'EX', entry.ttlSeconds)));
    }

    async getSessionValidationState(userId: string, sessionId?: string): Promise<SessionValidationState> {
        const revokedAtKey = `tokens-revoked-at:${userId}`;
        const activeKey = `user-active:${userId}`;
        const emailConfirmedKey = `user-email-confirmed:${userId}`;
        const sessionRevokedKey = sessionId ? `session-revoked:${sessionId}` : null;
        const consentsCompliantKey = this.consentsFingerprint ? `user-consents-compliant:${userId}:${this.consentsFingerprint}` : null;

        const keysToRead = [revokedAtKey, activeKey, emailConfirmedKey];
        const sessionKeyIndex = sessionRevokedKey ? keysToRead.push(sessionRevokedKey) - 1 : -1;
        const consentsKeyIndex = consentsCompliantKey ? keysToRead.push(consentsCompliantKey) - 1 : -1;

        const values = await this.readKeys(keysToRead);
        const cachedRevokedAt = values[0] ?? null;
        const cachedActive = values[1] ?? null;
        const cachedEmailConfirmed = values[2] ?? null;
        const cachedSessionRevoked = sessionKeyIndex >= 0 ? (values[sessionKeyIndex] ?? null) : null;
        const cachedConsentsCompliant = consentsKeyIndex >= 0 ? (values[consentsKeyIndex] ?? null) : null;

        const isConsentsCompliant = cachedConsentsCompliant === '1' ? true : cachedConsentsCompliant === '0' ? false : undefined;

        // Short-circuit: conta marcada como inativa/excluída no Redis (ex: markUserRevokedInCache com TTL de 3600s)
        // evita SELECT recorrente no PostgreSQL quando `user-email-confirmed` está ausente e preserva o TTL longo.
        if (cachedActive === '0') {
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
                cacheWrites.push({ key: activeKey, value: '0', ttlSeconds: CACHE_TTL_SECONDS }, { key: revokedAtKey, value: 'null', ttlSeconds: CACHE_TTL_SECONDS });
            } else {
                isActive = dbUserState.isActive;
                revokedAt = dbUserState.tokensRevokedAt;
                isEmailConfirmed = dbUserState.isEmailConfirmed;
                cacheWrites.push(
                    { key: activeKey, value: isActive ? '1' : '0', ttlSeconds: CACHE_TTL_SECONDS },
                    { key: revokedAtKey, value: revokedAt ? revokedAt.getTime().toString() : 'null', ttlSeconds: CACHE_TTL_SECONDS },
                    { key: emailConfirmedKey, value: isEmailConfirmed ? '1' : '0', ttlSeconds: CACHE_TTL_SECONDS },
                );
            }
        } else {
            isActive = cachedActive === '1';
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
                    cacheWrites.push({ key: sessionRevokedKey, value: sessionRevoked ? '1' : '0', ttlSeconds: CACHE_TTL_SECONDS });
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
        try {
            const cached = await this.cache.get(cacheKey);
            if (cached !== null) {
                return cached === 'null' ? null : new Date(Number(cached));
            }
        } catch {
            // Redis fora do ar: segue direto pro banco, não bloqueia nem ignora a checagem
        }

        const value = await this.userRepository.getTokensRevokedAt(userId);
        try {
            await this.cache.set(cacheKey, value ? value.getTime().toString() : 'null', 'EX', CACHE_TTL_SECONDS);
        } catch {
            // cache indisponível não deveria travar o fluxo
        }

        return value;
    }

    async invalidateRevokedAtCache(userId: string): Promise<void> {
        await this.runSecurityCacheWrite('invalidate-revoked-at', { targetId: userId }, async () => {
            await this.cache.del(`tokens-revoked-at:${userId}`);
        });
    }

    async markTokensRevokedInCache(userId: string, revokedAt = new Date()): Promise<void> {
        await this.runSecurityCacheWrite('mark-tokens-revoked', { targetId: userId }, async () => {
            // Sobrescreve ativamente o corte de revogação por 1h (acima da vida de qualquer accessToken)
            await this.cache.set(`tokens-revoked-at:${userId}`, revokedAt.getTime().toString(), 'EX', REVOCATION_CACHE_TTL_SECONDS);
        });
    }

    async markUserRevokedInCache(userId: string, revokedAt = new Date()): Promise<void> {
        await this.runSecurityCacheWrite('mark-user-revoked', { targetId: userId }, async () => {
            // Persiste corte de revogação e inatividade por 1h (acima da vida de qualquer accessToken)
            await Promise.all([
                this.cache.set(`tokens-revoked-at:${userId}`, revokedAt.getTime().toString(), 'EX', REVOCATION_CACHE_TTL_SECONDS),
                this.cache.set(`user-active:${userId}`, '0', 'EX', REVOCATION_CACHE_TTL_SECONDS),
            ]);
        });
    }

    async isUserActive(userId: string): Promise<boolean> {
        const cacheKey = `user-active:${userId}`;
        try {
            const cached = await this.cache.get(cacheKey);
            if (cached !== null) {
                return cached === '1';
            }
        } catch {
            // Fail-open: Redis indisponível cai direto para o PostgreSQL
        }

        const active = await this.userRepository.isUserActive(userId);
        try {
            await this.cache.set(cacheKey, active ? '1' : '0', 'EX', CACHE_TTL_SECONDS);
        } catch {
            // Falha ao popular cache não interrompe a requisição
        }

        return active;
    }

    async invalidateUserActiveCache(userId: string): Promise<void> {
        await this.runSecurityCacheWrite('invalidate-user-active', { targetId: userId }, async () => {
            await this.cache.del(`user-active:${userId}`);
        });
    }

    async revokeAllTokens(userId: string): Promise<void> {
        const now = new Date();
        await this.userRepository.setTokensRevokedAt(userId, now);
        await this.markTokensRevokedInCache(userId, now);
    }

    async revokeSession(sessionId: string): Promise<void> {
        await this.runSecurityCacheWrite('revoke-session', { targetId: sessionId }, async () => {
            // Marca a sessão específica como revogada por 1h (cobre todo o tempo de vida de qualquer accessToken emitido para ela)
            await this.cache.set(`session-revoked:${sessionId}`, '1', 'EX', REVOCATION_CACHE_TTL_SECONDS);
        });
    }

    async isSessionRevoked(sessionId: string): Promise<boolean> {
        const cacheKey = `session-revoked:${sessionId}`;
        try {
            const cached = await this.cache.get(cacheKey);
            if (cached !== null) {
                return cached === '1';
            }
        } catch {
            // Redis fora do ar: segue pro fallback no banco
        }

        if (!this.refreshTokenRepository) {
            return false;
        }

        const session = await this.refreshTokenRepository.findById(sessionId);
        // Sessão explicitamente encerrada tem expiresAt vencido (enquanto rotação mantém expiresAt no futuro para o grace period)
        const revoked = !session || (session.revokedAt !== null && new Date() > new Date(session.expiresAt));

        try {
            await this.cache.set(cacheKey, revoked ? '1' : '0', 'EX', CACHE_TTL_SECONDS);
        } catch {
            // falha de cache não bloqueia autenticação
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

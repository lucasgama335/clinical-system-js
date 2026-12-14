import { logger } from '@/common/utils/logger';
import { IRefreshTokensRepository } from '@/modules/authentication/repositories/refresh-tokens.repository';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import * as Sentry from '@sentry/node';

export interface IRedisCache {
    get(key: string): Promise<string | null>;
    mget?(...keys: string[]): Promise<(string | null)[]>;
    set(key: string, value: string, mode: 'EX', seconds: number): Promise<'OK' | null>;
    del(key: string): Promise<number>;
}

export interface SessionValidationState {
    isActive: boolean;
    revokedAt: Date | null;
    sessionRevoked: boolean;
    isEmailConfirmed?: boolean;
}

export interface IUserSessionsRevocationProvider {
    getSessionValidationState(userId: string, sessionId?: string): Promise<SessionValidationState>;
    getRevokedAt(userId: string): Promise<Date | null>;
    revokeAllTokens(userId: string): Promise<void>;
    invalidateRevokedAtCache(userId: string): Promise<void>;
    markUserRevokedInCache(userId: string, revokedAt?: Date): Promise<void>;
    revokeSession(sessionId: string): Promise<void>;
    isSessionRevoked(sessionId: string): Promise<boolean>;
    isUserActive(userId: string): Promise<boolean>;
    invalidateUserActiveCache(userId: string): Promise<void>;
}

const CACHE_TTL_SECONDS = 300;
const RETRY_DELAY_MS = 50;
const REPORT_INTERVAL_MS = 60_000;

export class UserSessionsRevocationProvider implements IUserSessionsRevocationProvider {
    private lastWriteErrorReportedAt = 0;

    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly cache: IRedisCache,
        private readonly refreshTokenRepository?: IRefreshTokensRepository,
    ) {}

    private async runSecurityCacheWrite(operation: string, targetId: string, fn: () => Promise<void>): Promise<void> {
        try {
            await fn();
            return;
        } catch {
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        }

        try {
            await fn();
        } catch (error) {
            logger.error({ err: error, operation, targetId }, '[SessionRevocation] Falha ao atualizar/invalidar cache de segurança no Redis após retentativa');

            const now = Date.now();
            if (now - this.lastWriteErrorReportedAt > REPORT_INTERVAL_MS) {
                this.lastWriteErrorReportedAt = now;
                Sentry.captureException(error, {
                    tags: { component: 'session-revocation-cache', operation },
                    extra: { targetId },
                });
            }
        }
    }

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

    async getSessionValidationState(userId: string, sessionId?: string): Promise<SessionValidationState> {
        const revokedAtKey = `tokens-revoked-at:${userId}`;
        const activeKey = `user-active:${userId}`;
        const emailConfirmedKey = `user-email-confirmed:${userId}`;
        const sessionRevokedKey = sessionId ? `session-revoked:${sessionId}` : null;

        const keysToRead = sessionRevokedKey ? [revokedAtKey, activeKey, emailConfirmedKey, sessionRevokedKey] : [revokedAtKey, activeKey, emailConfirmedKey];

        const [cachedRevokedAt, cachedActive, cachedEmailConfirmed, cachedSessionRevoked] = await this.readKeys(keysToRead);

        // Short-circuit: conta marcada como inativa/excluída no Redis (ex: markUserRevokedInCache com TTL de 3600s)
        // evita SELECT recorrente no PostgreSQL quando `user-email-confirmed` está ausente e preserva o TTL longo.
        if (cachedActive === '0') {
            return {
                isActive: false,
                revokedAt: cachedRevokedAt && cachedRevokedAt !== 'null' ? new Date(Number(cachedRevokedAt)) : null,
                sessionRevoked: cachedSessionRevoked === '1',
                isEmailConfirmed: cachedEmailConfirmed === null ? undefined : cachedEmailConfirmed === '1',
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

        const cacheWrites: Promise<unknown>[] = [];

        if (needsUserDbLookup) {
            if (!dbUserState) {
                isActive = false;
                revokedAt = null;
                isEmailConfirmed = undefined;
                cacheWrites.push(this.cache.set(activeKey, '0', 'EX', CACHE_TTL_SECONDS), this.cache.set(revokedAtKey, 'null', 'EX', CACHE_TTL_SECONDS));
            } else {
                isActive = dbUserState.isActive;
                revokedAt = dbUserState.tokensRevokedAt;
                isEmailConfirmed = dbUserState.isEmailConfirmed;
                cacheWrites.push(
                    this.cache.set(activeKey, isActive ? '1' : '0', 'EX', CACHE_TTL_SECONDS),
                    this.cache.set(revokedAtKey, revokedAt ? revokedAt.getTime().toString() : 'null', 'EX', CACHE_TTL_SECONDS),
                    this.cache.set(emailConfirmedKey, isEmailConfirmed ? '1' : '0', 'EX', CACHE_TTL_SECONDS),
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
                    cacheWrites.push(this.cache.set(sessionRevokedKey, sessionRevoked ? '1' : '0', 'EX', CACHE_TTL_SECONDS));
                }
            }
        }

        if (cacheWrites.length > 0) {
            await Promise.allSettled(cacheWrites);
        }

        return {
            isActive,
            revokedAt,
            sessionRevoked,
            isEmailConfirmed,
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
        await this.runSecurityCacheWrite('invalidate-revoked-at', userId, async () => {
            await this.cache.del(`tokens-revoked-at:${userId}`);
        });
    }

    async markUserRevokedInCache(userId: string, revokedAt = new Date()): Promise<void> {
        await this.runSecurityCacheWrite('mark-user-revoked', userId, async () => {
            // Persiste corte de revogação e inatividade por 1h (acima da vida de qualquer accessToken)
            await Promise.all([
                this.cache.set(`tokens-revoked-at:${userId}`, revokedAt.getTime().toString(), 'EX', 3600),
                this.cache.set(`user-active:${userId}`, '0', 'EX', 3600),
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
        await this.runSecurityCacheWrite('invalidate-user-active', userId, async () => {
            await this.cache.del(`user-active:${userId}`);
        });
    }

    async revokeAllTokens(userId: string): Promise<void> {
        const now = new Date();
        await this.userRepository.setTokensRevokedAt(userId, now);
        await this.invalidateRevokedAtCache(userId);
    }

    async revokeSession(sessionId: string): Promise<void> {
        await this.runSecurityCacheWrite('revoke-session', sessionId, async () => {
            // Marca a sessão específica como revogada por 1h (cobre todo o tempo de vida de qualquer accessToken emitido para ela)
            await this.cache.set(`session-revoked:${sessionId}`, '1', 'EX', 3600);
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

import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { hashToken } from '@/common/utils/hash-token';
import { TransactionClient } from '@/database';
import { env } from '@/env';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider, persistGlobalRevocationInCache } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { SafeUser, toSafeUser, User } from '@/modules/users/types/users.types';
import crypto from 'node:crypto';
import { IAuthRateLimiter } from '../authentication.limiters';
import { GraceRotationEntry, IRefreshGraceCacheProvider } from '../providers/refresh-grace-cache.provider';
import { ILoginAttemptsRepository } from '../repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '../repositories/trusted-devices.repository';
import { RefreshToken } from '../types/authentication.types';

const GRACE_CACHE_RACE_WINDOW_SECONDS = 2;
const GRACE_CACHE_RETRY_ATTEMPTS = 3;
const GRACE_CACHE_RETRY_DELAY_MS = 25;

export interface IssuedSessionResult {
    user: SafeUser;
    accessToken: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
    isPersistent: boolean;
}

export interface AuthSessionIssuerDeps {
    userRepository: IUsersRepository;
    refreshTokenRepository: IRefreshTokensRepository;
    loginAttemptsRepository: ILoginAttemptsRepository;
    tokenProvider: ITokenProvider;
    geolocationProvider: IGeolocationProvider;
    userAgentProvider: IUserAgentProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    authRateLimiter: IAuthRateLimiter;
    trustedDevicesRepository: ITrustedDevicesRepository;
    auditLogger: IAuditLogger;
}

/**
 * Como o grace cache é gravado no Redis logo após o COMMIT da transação SQL (evitando reter conexão do pool),
 * uma requisição concorrente (F5 rápido) que leu o registro recém-revogado pode chegar alguns milissegundos
 * antes do SET no Redis. Faz uma espera curta apenas nos 2 primeiros segundos antes de falhar fechado.
 */
export async function getGraceRotationWithShortRetry(
    refreshGraceCacheProvider: IRefreshGraceCacheProvider,
    hashedToken: string,
    diffInSeconds: number,
): Promise<GraceRotationEntry | null> {
    const firstRead = await refreshGraceCacheProvider.get(hashedToken);
    if (firstRead || diffInSeconds >= GRACE_CACHE_RACE_WINDOW_SECONDS) {
        return firstRead;
    }

    for (let attempt = 1; attempt <= GRACE_CACHE_RETRY_ATTEMPTS; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, GRACE_CACHE_RETRY_DELAY_MS));
        const retryRead = await refreshGraceCacheProvider.get(hashedToken);
        if (retryRead) {
            return retryRead;
        }
    }

    return null;
}

export class AuthSessionIssuer {
    constructor(private readonly deps: AuthSessionIssuerDeps) {}

    calculateRefreshTokenExpiration(isPersistent: boolean): Date {
        const expiresAt = new Date();
        if (isPersistent) {
            expiresAt.setDate(expiresAt.getDate() + env.REFRESH_TOKEN_EXPIRES_AT);
        } else {
            expiresAt.setHours(expiresAt.getHours() + env.EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS);
        }
        return expiresAt;
    }

    /**
     * Valida posse, revogação e expiração sob row lock (`FOR UPDATE`) dentro da transação SQL,
     * impedindo corrida entre a rotação em outra aba e a preservação da sessão atual.
     */
    async findValidOwnedSessionForUpdate(
        userId: string,
        rawRefreshToken: string | undefined,
        tx: TransactionClient,
    ): Promise<{ session: RefreshToken; hashedToken: string } | null> {
        if (!rawRefreshToken) {
            return null;
        }

        const hashedToken = hashToken(rawRefreshToken);
        const session = await this.deps.refreshTokenRepository.findByTokenHashForUpdate(hashedToken, tx);
        if (!session || session.userId !== userId || session.revokedAt !== null || new Date(session.expiresAt) <= new Date()) {
            return null;
        }

        return { session, hashedToken };
    }

    async revokeAllSessionsOnTokenReuse(userId: string, tokenId: string, source: 'refresh' | 'logout', diffInSeconds: number): Promise<void> {
        const revokedAt = new Date();

        await this.deps.userRepository.transaction(async (tx) => {
            await this.deps.userRepository.setTokensRevokedAt(userId, revokedAt, tx);
            await this.deps.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
            await this.deps.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            await this.deps.auditLogger.record(
                {
                    actorId: userId,
                    action: AUDIT_ACTIONS.AUTH_TOKEN_REUSE_DETECTED,
                    status: 'failure',
                    entityType: 'session',
                    entityId: tokenId,
                    subjectId: userId,
                    metadata: {
                        source,
                        diffInSeconds: Math.round(diffInSeconds),
                    },
                },
                tx,
            );
        });

        await persistGlobalRevocationInCache(this.deps.userSessionRevocationProvider, userId, revokedAt);
    }

    async issueAuthenticatedSession(user: User, rememberMe: boolean, ipAddress: string, userAgentString: string): Promise<IssuedSessionResult> {
        const location = this.deps.geolocationProvider.lookup(ipAddress);
        const device = this.deps.userAgentProvider.parse(userAgentString);

        const rawRefreshToken = crypto.randomBytes(64).toString('hex');
        const hashedRefreshToken = hashToken(rawRefreshToken);
        const expiresAt = this.calculateRefreshTokenExpiration(rememberMe);

        const { sessionId, prunedSessionIds } = await this.deps.refreshTokenRepository.transaction(async (tx) => {
            const createdSessionId = await this.deps.refreshTokenRepository.create(
                user.id,
                hashedRefreshToken,
                expiresAt,
                ipAddress,
                location.city,
                location.region,
                location.country,
                device.os,
                device.deviceType,
                tx,
                rememberMe,
                device.browser,
            );
            const pruned = await this.deps.refreshTokenRepository.revokeOldestActiveSessionsBeyondLimit(user.id, env.MAX_ACTIVE_SESSIONS_PER_USER, tx);
            return { sessionId: createdSessionId, prunedSessionIds: pruned };
        });

        const accessToken = this.deps.tokenProvider.generate(user.id, sessionId);

        const postSessionTasks: Promise<unknown>[] = [
            this.deps.userRepository.updateLastLogin(user.id, new Date()),
            this.deps.loginAttemptsRepository.generateAttempt(
                'success',
                ipAddress,
                location.city,
                location.region,
                location.country,
                device.os,
                device.deviceType,
                user.email,
                user.id,
                device.browser,
            ),
            this.deps.authRateLimiter.resetLoginLimits(ipAddress, user.email),
            ...prunedSessionIds.map((prunedId) => this.deps.userSessionRevocationProvider.revokeSession(prunedId)),
        ];

        await Promise.all(postSessionTasks);

        return {
            user: toSafeUser(user),
            accessToken,
            refreshToken: rawRefreshToken,
            refreshTokenExpiresAt: expiresAt,
            isPersistent: rememberMe,
        };
    }
}

import { AppError } from '@/common/exceptions/AppError';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { hashToken } from '@/common/utils/hash-token';
import { env } from '@/env';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider, persistGlobalRevocationInCache } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { IRefreshGraceCacheProvider } from '../providers/refresh-grace-cache.provider';
import { ILoginAttemptsRepository } from '../repositories/login-attempts.repository';
import { IRefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '../repositories/trusted-devices.repository';
import { PaginatedLoginAttemptsResponse, SafeSession } from '../types/authentication.types';
import { AuthSessionIssuer, getGraceRotationWithShortRetry } from './auth-session-issuer';

export interface AuthSessionServiceDeps {
    userRepository: IUsersRepository;
    refreshTokenRepository: IRefreshTokensRepository;
    loginAttemptsRepository: ILoginAttemptsRepository;
    tokenProvider: ITokenProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    refreshGraceCacheProvider: IRefreshGraceCacheProvider;
    trustedDevicesRepository: ITrustedDevicesRepository;
    auditLogger: IAuditLogger;
    sessionIssuer: AuthSessionIssuer;
}

export class AuthSessionService {
    constructor(private readonly deps: AuthSessionServiceDeps) {}

    async revokeByRawToken(token: string, userId?: string): Promise<void> {
        if (!token) {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        const hashedToken = hashToken(token);
        const tokenRecord = await this.deps.refreshTokenRepository.findByTokenHash(hashedToken);
        if (!tokenRecord || (userId && tokenRecord.userId !== userId)) {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        const nowDate = new Date();
        if (tokenRecord.revokedAt) {
            // Sessão já expirada ou explicitamente encerrada (logout / revogação remota / revogação global):
            // nunca deve acionar reuse detection nem derrubar outras sessões ativas por retry/cookie obsoleto.
            if (nowDate > new Date(tokenRecord.expiresAt) || (await this.deps.userSessionRevocationProvider.isSessionRevoked(tokenRecord.id))) {
                await this.deps.refreshGraceCacheProvider.del(hashedToken);
                return;
            }

            const userRevokedAt = await this.deps.userSessionRevocationProvider.getRevokedAt(tokenRecord.userId);
            if (userRevokedAt && new Date(tokenRecord.revokedAt).getTime() <= userRevokedAt.getTime()) {
                await this.deps.refreshGraceCacheProvider.del(hashedToken);
                return;
            }

            const diffInSeconds = (nowDate.getTime() - new Date(tokenRecord.revokedAt).getTime()) / 1000;
            if (diffInSeconds > env.GRACE_PERIOD_SECONDS) {
                await this.deps.sessionIssuer.revokeAllSessionsOnTokenReuse(tokenRecord.userId, tokenRecord.id, 'logout', diffInSeconds);
                throw new AppError('Refresh token inválido ou já utilizado.', 401);
            }

            const cachedRotation = await getGraceRotationWithShortRetry(this.deps.refreshGraceCacheProvider, hashedToken, diffInSeconds);
            if (cachedRotation) {
                await this.deps.refreshTokenRepository.revokeToken(cachedRotation.sessionId, undefined, true);
                await this.deps.userSessionRevocationProvider.revokeSession(cachedRotation.sessionId);
                await this.deps.refreshGraceCacheProvider.del(hashedToken);
            }

            return;
        }

        await this.deps.refreshTokenRepository.revokeToken(tokenRecord.id, undefined, true);
        await this.deps.userSessionRevocationProvider.revokeSession(tokenRecord.id);
    }

    async revokeSessionForLogout(userId: string, sessionId: string): Promise<void> {
        const session = await this.deps.refreshTokenRepository.findById(sessionId);
        if (!session || session.userId !== userId) {
            return;
        }

        if (!session.revokedAt) {
            await this.deps.refreshTokenRepository.revokeToken(sessionId, undefined, true);
        }

        await this.deps.userSessionRevocationProvider.revokeSession(sessionId);
    }

    async revokeSessionsService(
        userId: string,
        keepCurrentSession: boolean,
        currentRefreshToken?: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ accessToken: string | null }> {
        const revokedAt = new Date();

        const ownedSession = await this.deps.userRepository.transaction(async (tx) => {
            await this.deps.userRepository.setTokensRevokedAt(userId, revokedAt, tx);

            const validSession = keepCurrentSession
                ? await this.deps.sessionIssuer.findValidOwnedSessionForUpdate(userId, currentRefreshToken, tx)
                : null;

            if (validSession) {
                await this.deps.refreshTokenRepository.revokeAllTokensByUser(userId, validSession.hashedToken, tx);
                await this.deps.trustedDevicesRepository.revokeAllByUser(
                    userId,
                    currentTrustedDeviceToken ? hashToken(currentTrustedDeviceToken) : undefined,
                    tx,
                );
            } else {
                await this.deps.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
                await this.deps.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            }

            await this.deps.auditLogger.record(
                {
                    actorId: userId,
                    action: AUDIT_ACTIONS.AUTH_SESSIONS_REVOKED_ALL,
                    entityType: 'user',
                    entityId: userId,
                    subjectId: userId,
                    metadata: { keepCurrentSession: Boolean(validSession) },
                },
                tx,
            );

            return validSession;
        });

        await persistGlobalRevocationInCache(this.deps.userSessionRevocationProvider, userId, revokedAt);

        if (!ownedSession) {
            return { accessToken: null };
        }

        if (Date.now() <= revokedAt.getTime()) {
            await new Promise((resolve) => setTimeout(resolve, 1));
        }

        const newAccessToken = this.deps.tokenProvider.generate(userId, ownedSession.session.id);
        return { accessToken: newAccessToken };
    }

    async listActiveSessions(userId: string, currentRefreshToken?: string): Promise<SafeSession[]> {
        const activeTokens = await this.deps.refreshTokenRepository.findActiveByUserId(userId);
        const currentHash = currentRefreshToken ? hashToken(currentRefreshToken) : null;

        return activeTokens.map(({ hashedToken, ...session }) => ({
            ...session,
            isCurrent: Boolean(currentHash && hashedToken === currentHash),
        }));
    }

    async revokeSessionById(userId: string, sessionId: string): Promise<void> {
        const session = await this.deps.refreshTokenRepository.findById(sessionId);
        if (!session || session.userId !== userId) {
            throw new AppError('Sessão não encontrada.', 404);
        }

        if (!session.revokedAt) {
            await this.deps.refreshTokenRepository.revokeToken(sessionId, undefined, true);
        }

        await this.deps.userSessionRevocationProvider.revokeSession(sessionId);
        await this.deps.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.AUTH_SESSION_REVOKED,
            entityType: 'session',
            entityId: sessionId,
            subjectId: userId,
        });
    }

    async listLoginAttempts(userId: string, page: number, limit: number): Promise<PaginatedLoginAttemptsResponse> {
        const { attempts, total } = await this.deps.loginAttemptsRepository.findByUserId(userId, page, limit);
        const totalPages = Math.ceil(total / limit) || 1;

        return {
            attempts,
            meta: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    }
}

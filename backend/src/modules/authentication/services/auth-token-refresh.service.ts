import { AppError } from '@/common/exceptions/AppError';
import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import crypto from 'node:crypto';
import { IRefreshGraceCacheProvider } from '../providers/refresh-grace-cache.provider';
import { IRefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { RefreshToken } from '../types/authentication.types';
import { AuthSessionIssuer, getGraceRotationWithShortRetry } from './auth-session-issuer';

export interface AuthTokenRefreshServiceDeps {
    userRepository: IUsersRepository;
    refreshTokenRepository: IRefreshTokensRepository;
    tokenProvider: ITokenProvider;
    geolocationProvider: IGeolocationProvider;
    userAgentProvider: IUserAgentProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    refreshGraceCacheProvider: IRefreshGraceCacheProvider;
    sessionIssuer: AuthSessionIssuer;
}

type RefreshTransactionOutcome =
    | { status: 'not_found' }
    | { status: 'expired' }
    | { status: 'inactive' }
    | { status: 'already_revoked'; token: RefreshToken }
    | { status: 'rotated'; sessionId: string; accessToken: string; refreshToken: string; expiresAt: Date; isPersistent: boolean };

export class AuthTokenRefreshService {
    constructor(private readonly deps: AuthTokenRefreshServiceDeps) {}

    async refresh(
        rawToken: string,
        ipAddress: string,
        userAgentString: string,
    ): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: Date | null; isPersistent: boolean }> {
        if (!rawToken) throw new AppError('Refresh token não encontrado.', 401);

        const hashedRawToken = hashToken(rawToken);

        const outcome = await this.deps.refreshTokenRepository.transaction<RefreshTransactionOutcome>(async (tx) => {
            const refreshTokenCurrentlyInUse = await this.deps.refreshTokenRepository.findByTokenHashForUpdate(hashedRawToken, tx);

            if (!refreshTokenCurrentlyInUse) {
                return { status: 'not_found' };
            }

            const nowDate = new Date();
            if (nowDate > new Date(refreshTokenCurrentlyInUse.expiresAt)) {
                return { status: 'expired' };
            }

            if (refreshTokenCurrentlyInUse.revokedAt) {
                return { status: 'already_revoked', token: refreshTokenCurrentlyInUse };
            }

            const isUserActive = await this.deps.userRepository.isUserActive(refreshTokenCurrentlyInUse.userId, tx);
            if (!isUserActive) {
                return { status: 'inactive' };
            }

            const locationInfo = this.deps.geolocationProvider.lookup(ipAddress);
            const deviceInfo = this.deps.userAgentProvider.parse(userAgentString);
            const { id: refreshTokenCurrentlyInUseId, userId, isPersistent } = refreshTokenCurrentlyInUse;

            const revoked = await this.deps.refreshTokenRepository.revokeToken(refreshTokenCurrentlyInUseId, tx);
            if (!revoked) {
                throw new AppError('Refresh token inválido ou já utilizado.', 401);
            }

            const rawRefresh = crypto.randomBytes(64).toString('hex');
            const hashedRefresh = hashToken(rawRefresh);
            const exp = this.deps.sessionIssuer.calculateRefreshTokenExpiration(isPersistent);

            const newSessionId = await this.deps.refreshTokenRepository.create(
                userId,
                hashedRefresh,
                exp,
                ipAddress,
                locationInfo.city,
                locationInfo.region,
                locationInfo.country,
                deviceInfo.os,
                deviceInfo.deviceType,
                tx,
                isPersistent,
                deviceInfo.browser,
            );
            const accessToken = this.deps.tokenProvider.generate(userId, newSessionId);

            return {
                status: 'rotated',
                sessionId: newSessionId,
                accessToken,
                refreshToken: rawRefresh,
                expiresAt: exp,
                isPersistent,
            };
        });

        if (outcome.status === 'not_found') {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        if (outcome.status === 'expired') {
            throw new AppError('Refresh token expirado.', 401);
        }

        if (outcome.status === 'inactive') {
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        if (outcome.status === 'rotated') {
            // Grava no Redis fora da transação SQL para nunca reter conexão do pool durante I/O de rede
            await this.deps.refreshGraceCacheProvider.set(
                hashedRawToken,
                {
                    sessionId: outcome.sessionId,
                    accessToken: outcome.accessToken,
                    refreshToken: outcome.refreshToken,
                    expiresAt: outcome.expiresAt.toISOString(),
                    isPersistent: outcome.isPersistent,
                },
                env.GRACE_PERIOD_SECONDS,
            );

            return {
                accessToken: outcome.accessToken,
                refreshToken: outcome.refreshToken,
                expiresAt: outcome.expiresAt,
                isPersistent: outcome.isPersistent,
            };
        }

        const { token: revokedToken } = outcome;

        if (await this.deps.userSessionRevocationProvider.isSessionRevoked(revokedToken.id)) {
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        const userRevokedAt = await this.deps.userSessionRevocationProvider.getRevokedAt(revokedToken.userId);
        if (userRevokedAt && new Date(revokedToken.revokedAt!).getTime() <= userRevokedAt.getTime()) {
            await this.deps.refreshGraceCacheProvider.del(hashedRawToken);
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        if (!(await this.deps.userSessionRevocationProvider.isUserActive(revokedToken.userId))) {
            await this.deps.refreshGraceCacheProvider.del(hashedRawToken);
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        const nowDate = new Date();
        const diffInSeconds = (nowDate.getTime() - new Date(revokedToken.revokedAt!).getTime()) / 1000;

        if (diffInSeconds > env.GRACE_PERIOD_SECONDS) {
            await this.deps.sessionIssuer.revokeAllSessionsOnTokenReuse(revokedToken.userId, revokedToken.id, 'refresh', diffInSeconds);
            throw new AppError('Sessão comprometida. Faça login novamente.', 401);
        }

        // Fail-closed: dentro do grace period, só devolve credencial se houver prova de rotação em cache
        // e se a sessão substituta (RT2) continuar ativa. Sem cache, nega (401) em vez de emitir novo JWT.
        const cachedRotation = await getGraceRotationWithShortRetry(this.deps.refreshGraceCacheProvider, hashedRawToken, diffInSeconds);
        if (!cachedRotation) {
            logger.warn(
                { userId: revokedToken.userId, refreshTokenId: revokedToken.id, diffInSeconds },
                'Refresh token reutilizado dentro do grace period sem cache disponível — bloqueado (fail-closed)',
            );
            throw new AppError('Sessão expirada ou revogada. Faça login novamente.', 401);
        }

        const replacementSession = await this.deps.refreshTokenRepository.findById(cachedRotation.sessionId);
        const isReplacementActive =
            replacementSession !== null &&
            replacementSession.revokedAt === null &&
            nowDate <= new Date(replacementSession.expiresAt) &&
            !(await this.deps.userSessionRevocationProvider.isSessionRevoked(cachedRotation.sessionId));

        if (!isReplacementActive) {
            await this.deps.refreshGraceCacheProvider.del(hashedRawToken);
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        logger.warn(
            { userId: revokedToken.userId, refreshTokenId: revokedToken.id, diffInSeconds },
            'Refresh token reutilizado dentro do grace period — devolvendo rotação em cache',
        );

        return {
            accessToken: cachedRotation.accessToken,
            refreshToken: cachedRotation.refreshToken,
            expiresAt: new Date(cachedRotation.expiresAt),
            isPersistent: cachedRotation.isPersistent,
        };
    }
}

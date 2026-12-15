import { AppError } from '@/common/exceptions/AppError';
import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { escapeHtml } from '@/common/utils/escape-html';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { TransactionClient } from '@/database';
import { env } from '@/env';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import { IAuditLogger, noopAuditLogger } from '../audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '../audit-logs/types/audit-logs.types';
import { SafeUser, toSafeUser, User } from '../users/types/users.types';
import { IAuthRateLimiter } from './authentication.limiters';
import { GraceRotationEntry, IRefreshGraceCacheProvider } from './providers/refresh-grace-cache.provider';
import { ITotpProvider } from './providers/totp.provider';
import { ITwoFactorStateProvider } from './providers/two-factor-state.provider';
import { ILoginAttemptsRepository } from './repositories/login-attempts.repository';
import { IRefreshTokensRepository } from './repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from './repositories/trusted-devices.repository';
import { IUserBackupCodesRepository } from './repositories/user-backup-codes.repository';
import { AuthenticateUserDTO } from './schemas/authentication.schemas';
import { VerifyTwoFactorLoginDTO } from './schemas/two-factor.schemas';
import { PaginatedLoginAttemptsResponse, RefreshToken, SafeSession } from './types/authentication.types';

const MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS = 5;
const MAX_TWO_FACTOR_USER_FAILURES = 10;
const TWO_FACTOR_USER_FAILURE_WINDOW_SECONDS = 30 * 60;
const TWO_FACTOR_USER_LOCK_SECONDS = 30 * 60;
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

export type LoginUserResult =
    | {
          requiresTwoFactor: true;
          challengeToken: string;
      }
    | ({
          requiresTwoFactor: false;
      } & IssuedSessionResult);

export type VerifyTwoFactorLoginResult = IssuedSessionResult & {
    trustedDeviceToken?: string;
    trustedDeviceExpiresAt?: Date;
};

export class AuthenticationService {
    constructor(
        private readonly userRepository: IUsersRepository,
        private readonly refreshTokenRepository: IRefreshTokensRepository,
        private readonly loginAttemptsRepository: ILoginAttemptsRepository,
        private readonly hashProvider: IHashProvider,
        private readonly tokenProvider: ITokenProvider,
        private readonly geolocationProvider: IGeolocationProvider,
        private readonly userAgentProvider: IUserAgentProvider,
        private readonly userSessionRevocationProvider: IUserSessionsRevocationProvider,
        private readonly authRateLimiter: IAuthRateLimiter,
        private readonly refreshGraceCacheProvider: IRefreshGraceCacheProvider,
        private readonly userBackupCodesRepository: IUserBackupCodesRepository,
        private readonly trustedDevicesRepository: ITrustedDevicesRepository,
        private readonly totpProvider: ITotpProvider,
        private readonly twoFactorStateProvider: ITwoFactorStateProvider,
        private readonly mailProvider: IMailProvider,
        private readonly userEmailConfirmationProvider?: IUserEmailConfirmationProvider,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
    ) {}

    private calculateRefreshTokenExpiration(isPersistent: boolean): Date {
        const expiresAt = new Date();
        if (isPersistent) {
            expiresAt.setDate(expiresAt.getDate() + env.REFRESH_TOKEN_EXPIRES_AT);
        } else {
            expiresAt.setHours(expiresAt.getHours() + env.EPHEMERAL_REFRESH_TOKEN_EXPIRES_HOURS);
        }
        return expiresAt;
    }

    private async persistGlobalRevocationInCache(userId: string, revokedAt: Date): Promise<void> {
        if (this.userSessionRevocationProvider.markTokensRevokedInCache) {
            await this.userSessionRevocationProvider.markTokensRevokedInCache(userId, revokedAt);
            return;
        }
        await this.userSessionRevocationProvider.invalidateRevokedAtCache(userId);
    }

    /**
     * Valida posse, revogação e expiração sob row lock (`FOR UPDATE`) dentro da transação SQL,
     * impedindo corrida entre a rotação em outra aba e a preservação da sessão atual.
     */
    private async findValidOwnedSessionForUpdate(
        userId: string,
        rawRefreshToken: string | undefined,
        tx: TransactionClient,
    ): Promise<{ session: RefreshToken; hashedToken: string } | null> {
        if (!rawRefreshToken) {
            return null;
        }

        const hashedToken = hashToken(rawRefreshToken);
        const session = await this.refreshTokenRepository.findByTokenHashForUpdate(hashedToken, tx);
        if (!session || session.userId !== userId || session.revokedAt !== null || new Date(session.expiresAt) <= new Date()) {
            return null;
        }

        return { session, hashedToken };
    }

    /**
     * Como o grace cache é gravado no Redis logo após o COMMIT da transação SQL (evitando reter conexão do pool),
     * uma requisição concorrente (F5 rápido) que leu o registro recém-revogado pode chegar alguns milissegundos
     * antes do SET no Redis. Faz uma espera curta apenas nos 2 primeiros segundos antes de falhar fechado.
     */
    private async getGraceRotationWithShortRetry(hashedToken: string, diffInSeconds: number): Promise<GraceRotationEntry | null> {
        const firstRead = await this.refreshGraceCacheProvider.get(hashedToken);
        if (firstRead || diffInSeconds >= GRACE_CACHE_RACE_WINDOW_SECONDS) {
            return firstRead;
        }

        for (let attempt = 1; attempt <= GRACE_CACHE_RETRY_ATTEMPTS; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, GRACE_CACHE_RETRY_DELAY_MS));
            const retryRead = await this.refreshGraceCacheProvider.get(hashedToken);
            if (retryRead) {
                return retryRead;
            }
        }

        return null;
    }

    private async revokeAllSessionsOnTokenReuse(userId: string, tokenId: string, source: 'refresh' | 'logout', diffInSeconds: number): Promise<void> {
        const revokedAt = new Date();

        await this.userRepository.transaction(async (tx) => {
            await this.userRepository.setTokensRevokedAt(userId, revokedAt, tx);
            await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
            await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            await this.auditLogger.record(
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

        await this.persistGlobalRevocationInCache(userId, revokedAt);
    }

    async loginUser(data: AuthenticateUserDTO, ipAddress: string, userAgentString: string, trustedDeviceToken?: string): Promise<LoginUserResult> {
        const { email, password, rememberMe = true } = data;

        const user = await this.userRepository.findByEmail(email);
        const location = this.geolocationProvider.lookup(ipAddress);
        const device = this.userAgentProvider.parse(userAgentString);
        const passwordMatch = await this.hashProvider.compare(password, user ? user.passwordHash : env.DUMMY_HASH);

        if (!user || !passwordMatch) {
            await this.loginAttemptsRepository.generateAttempt(
                'fail',
                ipAddress,
                location.city,
                location.region,
                location.country,
                device.os,
                device.deviceType,
                email,
                user?.id,
                device.browser,
            );
            throw new AppError('E-mail ou senha inválidos.', 401);
        }

        if (!user.isActive) {
            await this.loginAttemptsRepository.generateAttempt(
                'fail',
                ipAddress,
                location.city,
                location.region,
                location.country,
                device.os,
                device.deviceType,
                email,
                user.id,
                device.browser,
            );
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }

        if (user.isTwoFactorEnabled) {
            if (trustedDeviceToken) {
                const trustedDevice = await this.trustedDevicesRepository.findValidByTokenHash(user.id, hashToken(trustedDeviceToken));
                if (trustedDevice) {
                    await this.trustedDevicesRepository.touchLastUsed(trustedDevice.id);
                    const session = await this.issueAuthenticatedSession(user, rememberMe, ipAddress, userAgentString);
                    return { requiresTwoFactor: false, ...session };
                }
            }

            const challengeToken = crypto.randomBytes(32).toString('hex');
            await this.twoFactorStateProvider.saveLoginChallenge(
                hashToken(challengeToken),
                {
                    userId: user.id,
                    rememberMe,
                    createdAt: Date.now(),
                    passwordFingerprint: hashToken(user.passwordHash),
                },
                env.TWO_FACTOR_CHALLENGE_TTL_SECONDS,
            );

            return {
                requiresTwoFactor: true,
                challengeToken,
            };
        }

        const session = await this.issueAuthenticatedSession(user, rememberMe, ipAddress, userAgentString);
        return { requiresTwoFactor: false, ...session };
    }

    async verifyTwoFactorLogin(data: VerifyTwoFactorLoginDTO, ipAddress: string, userAgentString: string): Promise<VerifyTwoFactorLoginResult> {
        const challengeHash = hashToken(data.challengeToken);
        const challenge = await this.twoFactorStateProvider.getLoginChallenge(challengeHash);

        if (!challenge) {
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        const attemptNumber = await this.twoFactorStateProvider.incrementChallengeAttempts(challengeHash, env.TWO_FACTOR_CHALLENGE_TTL_SECONDS);
        if (attemptNumber > MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS) {
            await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Muitas tentativas inválidas. Faça login novamente.', 401);
        }

        // Reserva o slot de tentativa do usuário ANTES de validar o código (fecha corrida entre múltiplos challenges em paralelo)
        const userAttempt = await this.twoFactorStateProvider.reserveUserTwoFactorAttempt(
            challenge.userId,
            MAX_TWO_FACTOR_USER_FAILURES,
            TWO_FACTOR_USER_FAILURE_WINDOW_SECONDS,
            TWO_FACTOR_USER_LOCK_SECONDS,
        );

        if (userAttempt.locked) {
            await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);

            if (userAttempt.shouldSendAlert) {
                const lockedUser = await this.userRepository.findById(challenge.userId);
                await this.notifyTwoFactorLockout(lockedUser, challenge.userId, userAttempt.attempts, ipAddress);
            }

            throw new AppError('Verificação em dois fatores temporariamente bloqueada por excesso de tentativas inválidas. Tente novamente em 30 minutos.', 429);
        }

        const user = await this.userRepository.findById(challenge.userId);
        if (!user || !user.isTwoFactorEnabled || !user.totpSecret) {
            await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        if (!user.isActive) {
            await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }

        const revokedAt = (await this.userSessionRevocationProvider.getRevokedAt(user.id)) ?? user.tokensRevokedAt;
        const passwordChangedSinceChallenge = Boolean(challenge.passwordFingerprint) && challenge.passwordFingerprint !== hashToken(user.passwordHash);
        const revokedSinceChallenge = Boolean(revokedAt && challenge.createdAt <= revokedAt.getTime());

        if (passwordChangedSinceChallenge || revokedSinceChallenge) {
            await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        let verified = false;
        let failureMessage = 'Código de verificação inválido.';

        if (data.code) {
            const secretBase32 = this.totpProvider.decryptSecret(user.totpSecret, user.id);
            if (!secretBase32) {
                await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                throw new AppError('Não foi possível validar o segundo fator. Contate o suporte.', 500);
            }

            const validatedCounter = this.totpProvider.verifyCode(secretBase32, data.code);
            if (validatedCounter !== null) {
                const isFirstUse = await this.twoFactorStateProvider.tryMarkTotpCounterUsed(user.id, validatedCounter);
                if (!isFirstUse) {
                    failureMessage = 'Este código já foi utilizado. Aguarde a geração de um novo código.';
                } else {
                    verified = true;
                }
            }
        } else if (data.recoveryCode) {
            const codeHashes = this.totpProvider.hashBackupCodeCandidates(user.id, data.recoveryCode);
            verified = await this.userBackupCodesRepository.consumeByAnyHash(user.id, codeHashes);
            if (!verified) {
                failureMessage = 'Código de recuperação inválido ou já utilizado.';
            }
        }

        if (!verified) {
            const location = this.geolocationProvider.lookup(ipAddress);
            const device = this.userAgentProvider.parse(userAgentString);
            await this.loginAttemptsRepository.generateAttempt(
                'fail',
                ipAddress,
                location.city,
                location.region,
                location.country,
                device.os,
                device.deviceType,
                user.email,
                user.id,
                device.browser,
            );

            if (userAttempt.attempts >= MAX_TWO_FACTOR_USER_FAILURES) {
                await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                const { shouldSendAlert } = await this.twoFactorStateProvider.lockUserTwoFactor(user.id, TWO_FACTOR_USER_LOCK_SECONDS);

                if (shouldSendAlert) {
                    await this.notifyTwoFactorLockout(user, user.id, userAttempt.attempts, ipAddress);
                }

                throw new AppError('Verificação em dois fatores temporariamente bloqueada por excesso de tentativas inválidas. Tente novamente em 30 minutos.', 429);
            }

            if (attemptNumber >= MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS) {
                await this.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                throw new AppError('Muitas tentativas inválidas. Faça login novamente.', 401);
            }

            throw new AppError(failureMessage, 400);
        }

        const consumed = await this.twoFactorStateProvider.consumeLoginChallenge(challengeHash);
        if (!consumed) {
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        await this.twoFactorStateProvider.resetUserTwoFactorFailures(user.id);

        const session = await this.issueAuthenticatedSession(user, challenge.rememberMe, ipAddress, userAgentString);

        let trustedDeviceToken: string | undefined;
        let trustedDeviceExpiresAt: Date | undefined;

        if (data.trustDevice) {
            const device = this.userAgentProvider.parse(userAgentString);
            trustedDeviceToken = crypto.randomBytes(48).toString('hex');
            trustedDeviceExpiresAt = new Date();
            trustedDeviceExpiresAt.setDate(trustedDeviceExpiresAt.getDate() + env.TRUSTED_DEVICE_EXPIRES_DAYS);

            await this.trustedDevicesRepository.create({
                userId: user.id,
                tokenHash: hashToken(trustedDeviceToken),
                expiresAt: trustedDeviceExpiresAt,
                ipAddress,
                browser: device.browser,
                os: device.os,
                deviceType: device.deviceType,
            });
            await this.trustedDevicesRepository.revokeOldestActiveDevicesBeyondLimit(user.id, env.MAX_TRUSTED_DEVICES_PER_USER);
        }

        return {
            ...session,
            trustedDeviceToken,
            trustedDeviceExpiresAt,
        };
    }

    private async notifyTwoFactorLockout(user: Pick<User, 'id' | 'email' | 'firstName' | 'lastName'> | null, userId: string, failures: number, ipAddress: string): Promise<void> {
        await this.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.AUTH_2FA_LOCKED,
            status: 'failure',
            entityType: 'user',
            entityId: userId,
            subjectId: userId,
            metadata: {
                failures,
                lockMinutes: TWO_FACTOR_USER_LOCK_SECONDS / 60,
            },
        });

        if (user) {
            await this.sendTwoFactorLockoutAlert(user, ipAddress);
        }
    }

    private async sendTwoFactorLockoutAlert(user: Pick<User, 'id' | 'email' | 'firstName' | 'lastName'>, ipAddress: string): Promise<void> {
        const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
        const safeIp = escapeHtml(ipAddress);

        try {
            await this.mailProvider.sendMail(
                user.email,
                'Alerta de Segurança — Tentativas inválidas de verificação em dois fatores',
                `
                    <p>Olá, ${safeName}!</p>
                    <p>Detectamos múltiplas tentativas inválidas de código de verificação em dois fatores (2FA) na sua conta após a validação da sua senha (último IP: <strong>${safeIp}</strong>).</p>
                    <p>Por segurança, a verificação em dois fatores foi temporariamente bloqueada por 30 minutos.</p>
                    <p>Se não foi você, recomendamos alterar sua senha imediatamente e encerrar todas as sessões ativas.</p>
                `,
            );
        } catch (error) {
            logger.error({ err: error, userId: user.id }, 'Falha ao enfileirar alerta de bloqueio 2FA na outbox');
            Sentry.captureException(error, {
                tags: { component: 'authentication-service', action: 'two-factor-lockout-alert' },
            });
        }
    }

    async refresh(
        rawToken: string,
        ipAddress: string,
        userAgentString: string,
    ): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: Date | null; isPersistent: boolean }> {
        if (!rawToken) throw new AppError('Refresh token não encontrado.', 401);

        const hashedRawToken = hashToken(rawToken);

        type TransactionOutcome =
            | { status: 'not_found' }
            | { status: 'expired' }
            | { status: 'inactive' }
            | { status: 'already_revoked'; token: RefreshToken }
            | { status: 'rotated'; sessionId: string; accessToken: string; refreshToken: string; expiresAt: Date; isPersistent: boolean };

        const outcome = await this.refreshTokenRepository.transaction<TransactionOutcome>(async (tx) => {
            const refreshTokenCurrentlyInUse = await this.refreshTokenRepository.findByTokenHashForUpdate(hashedRawToken, tx);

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

            const isUserActive = await this.userRepository.isUserActive(refreshTokenCurrentlyInUse.userId, tx);
            if (!isUserActive) {
                return { status: 'inactive' };
            }

            const locationInfo = this.geolocationProvider.lookup(ipAddress);
            const deviceInfo = this.userAgentProvider.parse(userAgentString);
            const { id: refreshTokenCurrentlyInUseId, userId, isPersistent } = refreshTokenCurrentlyInUse;

            const revoked = await this.refreshTokenRepository.revokeToken(refreshTokenCurrentlyInUseId, tx);
            if (!revoked) {
                throw new AppError('Refresh token inválido ou já utilizado.', 401);
            }

            const rawRefresh = crypto.randomBytes(64).toString('hex');
            const hashedRefresh = hashToken(rawRefresh);
            const exp = this.calculateRefreshTokenExpiration(isPersistent);

            const newSessionId = await this.refreshTokenRepository.create(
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
            const accessToken = this.tokenProvider.generate(userId, newSessionId);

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
            await this.refreshGraceCacheProvider.set(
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

        if (await this.userSessionRevocationProvider.isSessionRevoked(revokedToken.id)) {
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        const userRevokedAt = await this.userSessionRevocationProvider.getRevokedAt(revokedToken.userId);
        if (userRevokedAt && new Date(revokedToken.revokedAt!).getTime() <= userRevokedAt.getTime()) {
            await this.refreshGraceCacheProvider.del(hashedRawToken);
            throw new AppError('Sessão revogada. Faça login novamente.', 401);
        }

        if (!(await this.userSessionRevocationProvider.isUserActive(revokedToken.userId))) {
            await this.refreshGraceCacheProvider.del(hashedRawToken);
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        const nowDate = new Date();
        const diffInSeconds = (nowDate.getTime() - new Date(revokedToken.revokedAt!).getTime()) / 1000;

        if (diffInSeconds > env.GRACE_PERIOD_SECONDS) {
            await this.revokeAllSessionsOnTokenReuse(revokedToken.userId, revokedToken.id, 'refresh', diffInSeconds);
            throw new AppError('Sessão comprometida. Faça login novamente.', 401);
        }

        // Fail-closed: dentro do grace period, só devolve credencial se houver prova de rotação em cache
        // e se a sessão substituta (RT2) continuar ativa. Sem cache, nega (401) em vez de emitir novo JWT.
        const cachedRotation = await this.getGraceRotationWithShortRetry(hashedRawToken, diffInSeconds);
        if (!cachedRotation) {
            logger.warn(
                { userId: revokedToken.userId, refreshTokenId: revokedToken.id, diffInSeconds },
                'Refresh token reutilizado dentro do grace period sem cache disponível — bloqueado (fail-closed)',
            );
            throw new AppError('Sessão expirada ou revogada. Faça login novamente.', 401);
        }

        const replacementSession = await this.refreshTokenRepository.findById(cachedRotation.sessionId);
        const isReplacementActive =
            replacementSession !== null &&
            replacementSession.revokedAt === null &&
            nowDate <= new Date(replacementSession.expiresAt) &&
            !(await this.userSessionRevocationProvider.isSessionRevoked(cachedRotation.sessionId));

        if (!isReplacementActive) {
            await this.refreshGraceCacheProvider.del(hashedRawToken);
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

    async createResetPassword(email: string): Promise<void> {
        const user = await this.userRepository.findByEmail(email);

        if (!user || !user.isActive) {
            return;
        }

        const resetPasswordToken = this.tokenProvider.generatePasswordResetToken(user.id, user.passwordHash, user.lastLoginAt, user.email, user.tokensRevokedAt);
        const resetUrl = `${env.FRONTEND_URL}/recuperar-senha?token=${resetPasswordToken}`;

        if (env.NODE_ENV === 'development') {
            console.log(`🛡️ [FORGET PASSWORD - LINK]: ${resetUrl}`);
        }

        const safeName = `${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}`.trim();
        const htmlBody = `
                <p>Olá, ${safeName}!</p>
                <p>Você solicitou a recuperação de sua senha. Clique no botão abaixo para criar uma nova senha:</p>
                <a href="${resetUrl}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Criar Nova Senha</a>
                <p>Se você não solicitou esta recuperação, ignore este email.</p>
            `;

        try {
            await this.mailProvider.sendMail(user.email, 'Recuperação de Senha', htmlBody);
        } catch (error) {
            // Mantém resposta uniforme (200) na rota pública para evitar enumeração de contas
            logger.error({ err: error, userId: user.id }, 'Falha ao enfileirar e-mail de recuperação de senha na outbox');
            Sentry.captureException(error, {
                tags: { component: 'authentication-service', action: 'reset-password-email' },
            });
        }
    }

    async resetPassword(resetPasswordToken: string, password: string): Promise<void> {
        const decoded = this.tokenProvider.decode(resetPasswordToken);
        if (!decoded || !decoded.sub || typeof decoded.sub !== 'string') {
            throw new AppError('Token inválido ou malformado.', 401);
        }

        const userId = decoded.sub;
        const user = await this.userRepository.findById(userId);

        if (!user) {
            throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
        }

        // Valida assinatura/expiração ANTES de checar isActive para não expor oráculo de conta suspensa
        try {
            this.tokenProvider.verifyPasswordResetToken(resetPasswordToken, user.passwordHash, user.lastLoginAt, user.email, user.tokensRevokedAt);
        } catch {
            throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
        }

        if (!user.isActive) {
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }

        // Capturados ANTES do hash Argon2 e da mutação para revalidação sob lock (TOCTOU)
        const expectedPasswordHash = user.passwordHash;
        const expectedLastLoginMs = user.lastLoginAt ? user.lastLoginAt.getTime() : 0;
        const expectedNormalizedEmail = user.email.trim().toLowerCase();
        const expectedTokensRevokedAtMs = user.tokensRevokedAt ? user.tokensRevokedAt.getTime() : 0;
        const hashedPassword = await this.hashProvider.hash(password);
        const revokedAt = new Date();
        let wasEmailConfirmed = user.isEmailConfirmed;

        await this.userRepository.transaction(async (tx) => {
            const lockedUser = await this.userRepository.findByIdForUpdate(userId, tx);
            if (!lockedUser) {
                throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
            }

            const lockedLastLoginMs = lockedUser.lastLoginAt ? lockedUser.lastLoginAt.getTime() : 0;
            const lockedNormalizedEmail = lockedUser.email.trim().toLowerCase();
            const lockedTokensRevokedAtMs = lockedUser.tokensRevokedAt ? lockedUser.tokensRevokedAt.getTime() : 0;
            if (
                lockedUser.passwordHash !== expectedPasswordHash ||
                lockedLastLoginMs !== expectedLastLoginMs ||
                lockedNormalizedEmail !== expectedNormalizedEmail ||
                lockedTokensRevokedAtMs !== expectedTokensRevokedAtMs
            ) {
                throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
            }

            if (!lockedUser.isActive) {
                throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
            }

            wasEmailConfirmed = lockedUser.isEmailConfirmed;

            await this.userRepository.updatePassword(userId, hashedPassword, { confirmEmail: !wasEmailConfirmed }, tx);
            await this.userRepository.setTokensRevokedAt(userId, revokedAt, tx);
            await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
            await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            await this.auditLogger.record(
                {
                    actorId: userId,
                    action: AUDIT_ACTIONS.AUTH_PASSWORD_RESET,
                    entityType: 'user',
                    entityId: userId,
                    subjectId: userId,
                },
                tx,
            );
        });

        // Grava revogação ativa e invalida caches no Redis somente após o COMMIT da transação SQL
        await Promise.all([
            this.persistGlobalRevocationInCache(userId, revokedAt),
            !wasEmailConfirmed && this.userEmailConfirmationProvider ? this.userEmailConfirmationProvider.invalidate(userId) : Promise.resolve(),
        ]);
    }

    async changeAuthenticatedUserPassword(
        userId: string,
        newPassword: string,
        currentRefreshToken: string | undefined,
        oldPassword: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ user: SafeUser; accessToken: string | null }> {
        const user = await this.userRepository.findById(userId);
        if (!user) {
            throw new AppError('E-mail ou senha inválidos.', 401);
        }

        if (!user.isActive) {
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        const matchOldPassword = await this.hashProvider.compare(oldPassword, user.passwordHash);
        if (!matchOldPassword) {
            throw new AppError('A senha atual está errada.', 400);
        }

        const expectedPasswordHash = user.passwordHash;
        const hashedPassword = await this.hashProvider.hash(newPassword);
        const revokedAt = new Date();

        const { updatedUser, ownedSession } = await this.userRepository.transaction(async (tx) => {
            const lockedUser = await this.userRepository.findByIdForUpdate(userId, tx);
            if (!lockedUser || !lockedUser.isActive) {
                throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
            }

            if (lockedUser.passwordHash !== expectedPasswordHash) {
                throw new AppError('A senha da conta foi alterada recentemente. Tente novamente.', 409);
            }

            // Revalida e bloqueia a sessão atual dentro da transação (evita corrida com refresh concorrente durante o Argon2)
            const validSession = await this.findValidOwnedSessionForUpdate(userId, currentRefreshToken, tx);
            const savedUser = await this.userRepository.updatePassword(lockedUser.id, hashedPassword, undefined, tx);
            await this.userRepository.setTokensRevokedAt(userId, revokedAt, tx);

            if (validSession) {
                await this.refreshTokenRepository.revokeAllTokensByUser(userId, validSession.hashedToken, tx);
                await this.trustedDevicesRepository.revokeAllByUser(userId, currentTrustedDeviceToken ? hashToken(currentTrustedDeviceToken) : undefined, tx);
            } else {
                await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
                await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            }

            await this.auditLogger.record(
                {
                    actorId: userId,
                    action: AUDIT_ACTIONS.AUTH_PASSWORD_CHANGED,
                    entityType: 'user',
                    entityId: userId,
                    subjectId: userId,
                    metadata: { keptCurrentSession: Boolean(validSession) },
                },
                tx,
            );

            return { updatedUser: savedUser, ownedSession: validSession };
        });

        await this.persistGlobalRevocationInCache(userId, revokedAt);

        if (!ownedSession) {
            return { user: toSafeUser(updatedUser), accessToken: null };
        }

        if (Date.now() <= revokedAt.getTime()) {
            await new Promise((resolve) => setTimeout(resolve, 1));
        }

        const accessToken = this.tokenProvider.generate(userId, ownedSession.session.id);

        return { user: toSafeUser(updatedUser), accessToken };
    }

    async revokeByRawToken(token: string, userId?: string): Promise<void> {
        if (!token) {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        const hashedToken = hashToken(token);
        const tokenRecord = await this.refreshTokenRepository.findByTokenHash(hashedToken);
        if (!tokenRecord || (userId && tokenRecord.userId !== userId)) {
            throw new AppError('Refresh token não encontrado.', 401);
        }

        const nowDate = new Date();
        if (tokenRecord.revokedAt) {
            // Sessão já expirada ou explicitamente encerrada (logout / revogação remota / revogação global):
            // nunca deve acionar reuse detection nem derrubar outras sessões ativas por retry/cookie obsoleto.
            if (nowDate > new Date(tokenRecord.expiresAt) || (await this.userSessionRevocationProvider.isSessionRevoked(tokenRecord.id))) {
                await this.refreshGraceCacheProvider.del(hashedToken);
                return;
            }

            const userRevokedAt = await this.userSessionRevocationProvider.getRevokedAt(tokenRecord.userId);
            if (userRevokedAt && new Date(tokenRecord.revokedAt).getTime() <= userRevokedAt.getTime()) {
                await this.refreshGraceCacheProvider.del(hashedToken);
                return;
            }

            const diffInSeconds = (nowDate.getTime() - new Date(tokenRecord.revokedAt).getTime()) / 1000;
            if (diffInSeconds > env.GRACE_PERIOD_SECONDS) {
                await this.revokeAllSessionsOnTokenReuse(tokenRecord.userId, tokenRecord.id, 'logout', diffInSeconds);
                throw new AppError('Refresh token inválido ou já utilizado.', 401);
            }

            const cachedRotation = await this.getGraceRotationWithShortRetry(hashedToken, diffInSeconds);
            if (cachedRotation) {
                await this.refreshTokenRepository.revokeToken(cachedRotation.sessionId, undefined, true);
                await this.userSessionRevocationProvider.revokeSession(cachedRotation.sessionId);
                await this.refreshGraceCacheProvider.del(hashedToken);
            }

            return;
        }

        await this.refreshTokenRepository.revokeToken(tokenRecord.id, undefined, true);
        await this.userSessionRevocationProvider.revokeSession(tokenRecord.id);
    }

    async revokeSessionForLogout(userId: string, sessionId: string): Promise<void> {
        const session = await this.refreshTokenRepository.findById(sessionId);
        if (!session || session.userId !== userId) {
            return;
        }

        if (!session.revokedAt) {
            await this.refreshTokenRepository.revokeToken(sessionId, undefined, true);
        }

        await this.userSessionRevocationProvider.revokeSession(sessionId);
    }

    async revokeSessionsService(
        userId: string,
        keepCurrentSession: boolean,
        currentRefreshToken?: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ accessToken: string | null }> {
        const revokedAt = new Date();

        const ownedSession = await this.userRepository.transaction(async (tx) => {
            await this.userRepository.setTokensRevokedAt(userId, revokedAt, tx);

            const validSession = keepCurrentSession ? await this.findValidOwnedSessionForUpdate(userId, currentRefreshToken, tx) : null;

            if (validSession) {
                await this.refreshTokenRepository.revokeAllTokensByUser(userId, validSession.hashedToken, tx);
                await this.trustedDevicesRepository.revokeAllByUser(userId, currentTrustedDeviceToken ? hashToken(currentTrustedDeviceToken) : undefined, tx);
            } else {
                await this.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
                await this.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            }

            await this.auditLogger.record(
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

        await this.persistGlobalRevocationInCache(userId, revokedAt);

        if (!ownedSession) {
            return { accessToken: null };
        }

        if (Date.now() <= revokedAt.getTime()) {
            await new Promise((resolve) => setTimeout(resolve, 1));
        }

        const newAccessToken = this.tokenProvider.generate(userId, ownedSession.session.id);
        return { accessToken: newAccessToken };
    }

    async listActiveSessions(userId: string, currentRefreshToken?: string): Promise<SafeSession[]> {
        const activeTokens = await this.refreshTokenRepository.findActiveByUserId(userId);
        const currentHash = currentRefreshToken ? hashToken(currentRefreshToken) : null;

        return activeTokens.map(({ hashedToken, ...session }) => ({
            ...session,
            isCurrent: Boolean(currentHash && hashedToken === currentHash),
        }));
    }

    async revokeSessionById(userId: string, sessionId: string): Promise<void> {
        const session = await this.refreshTokenRepository.findById(sessionId);
        if (!session || session.userId !== userId) {
            throw new AppError('Sessão não encontrada.', 404);
        }

        if (!session.revokedAt) {
            await this.refreshTokenRepository.revokeToken(sessionId, undefined, true);
        }

        await this.userSessionRevocationProvider.revokeSession(sessionId);
        await this.auditLogger.recordBestEffort({
            actorId: userId,
            action: AUDIT_ACTIONS.AUTH_SESSION_REVOKED,
            entityType: 'session',
            entityId: sessionId,
            subjectId: userId,
        });
    }

    async listLoginAttempts(userId: string, page: number, limit: number): Promise<PaginatedLoginAttemptsResponse> {
        const { attempts, total } = await this.loginAttemptsRepository.findByUserId(userId, page, limit);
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

    private async issueAuthenticatedSession(user: User, rememberMe: boolean, ipAddress: string, userAgentString: string): Promise<IssuedSessionResult> {
        const location = this.geolocationProvider.lookup(ipAddress);
        const device = this.userAgentProvider.parse(userAgentString);

        const rawRefreshToken = crypto.randomBytes(64).toString('hex');
        const hashedRefreshToken = hashToken(rawRefreshToken);
        const expiresAt = this.calculateRefreshTokenExpiration(rememberMe);

        const { sessionId, prunedSessionIds } = await this.refreshTokenRepository.transaction(async (tx) => {
            const createdSessionId = await this.refreshTokenRepository.create(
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
            const pruned = await this.refreshTokenRepository.revokeOldestActiveSessionsBeyondLimit(user.id, env.MAX_ACTIVE_SESSIONS_PER_USER, tx);
            return { sessionId: createdSessionId, prunedSessionIds: pruned };
        });

        const accessToken = this.tokenProvider.generate(user.id, sessionId);

        const postSessionTasks: Promise<unknown>[] = [
            this.userRepository.updateLastLogin(user.id, new Date()),
            this.loginAttemptsRepository.generateAttempt(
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
            this.authRateLimiter.resetLoginLimits(ipAddress, user.email),
            ...prunedSessionIds.map((prunedId) => this.userSessionRevocationProvider.revokeSession(prunedId)),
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

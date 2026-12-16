import { AppError } from '@/common/exceptions/AppError';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider, persistGlobalRevocationInCache } from '@/modules/authentication/providers/authentication.provider';
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { SafeUser, toSafeUser } from '@/modules/users/types/users.types';
import * as Sentry from '@sentry/node';
import { IRefreshTokensRepository } from '../repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from '../repositories/trusted-devices.repository';
import { buildResetPasswordEmailHtml } from '../templates/auth-mail.templates';
import { AuthSessionIssuer } from './auth-session-issuer';

export interface AuthPasswordServiceDeps {
    userRepository: IUsersRepository;
    refreshTokenRepository: IRefreshTokensRepository;
    hashProvider: IHashProvider;
    tokenProvider: ITokenProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    trustedDevicesRepository: ITrustedDevicesRepository;
    mailProvider: IMailProvider;
    userEmailConfirmationProvider?: IUserEmailConfirmationProvider;
    auditLogger: IAuditLogger;
    sessionIssuer: AuthSessionIssuer;
}

export class AuthPasswordService {
    constructor(private readonly deps: AuthPasswordServiceDeps) {}

    async createResetPassword(email: string): Promise<void> {
        const user = await this.deps.userRepository.findByEmail(email);

        if (!user || !user.isActive) {
            return;
        }

        const resetPasswordToken = this.deps.tokenProvider.generatePasswordResetToken(
            user.id,
            user.passwordHash,
            user.lastLoginAt,
            user.email,
            user.tokensRevokedAt,
        );
        const resetUrl = `${env.FRONTEND_URL}/recuperar-senha?token=${resetPasswordToken}`;

        if (env.NODE_ENV === 'development') {
            console.log(`🛡️ [FORGET PASSWORD - LINK]: ${resetUrl}`);
        }

        const htmlBody = buildResetPasswordEmailHtml(user, resetUrl);

        try {
            await this.deps.mailProvider.sendMail(user.email, 'Recuperação de Senha', htmlBody);
        } catch (error) {
            // Mantém resposta uniforme (200) na rota pública para evitar enumeração de contas
            logger.error({ err: error, userId: user.id }, 'Falha ao enfileirar e-mail de recuperação de senha na outbox');
            Sentry.captureException(error, {
                tags: { component: 'authentication-service', action: 'reset-password-email' },
            });
        }
    }

    async resetPassword(resetPasswordToken: string, password: string): Promise<void> {
        const decoded = this.deps.tokenProvider.decode(resetPasswordToken);
        if (!decoded || !decoded.sub || typeof decoded.sub !== 'string') {
            throw new AppError('Token inválido ou malformado.', 401);
        }

        const userId = decoded.sub;
        const user = await this.deps.userRepository.findById(userId);

        if (!user) {
            throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
        }

        try {
            this.deps.tokenProvider.verifyPasswordResetToken(
                resetPasswordToken,
                user.passwordHash,
                user.lastLoginAt,
                user.email,
                user.tokensRevokedAt,
            );
        } catch {
            throw new AppError('Token inválido e/ou expirado. Faça uma nova solicitação de token.', 401);
        }

        if (!user.isActive) {
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }

        const expectedPasswordHash = user.passwordHash;
        const expectedLastLoginMs = user.lastLoginAt ? user.lastLoginAt.getTime() : 0;
        const expectedNormalizedEmail = user.email.trim().toLowerCase();
        const expectedTokensRevokedAtMs = user.tokensRevokedAt ? user.tokensRevokedAt.getTime() : 0;
        const hashedPassword = await this.deps.hashProvider.hash(password);
        const revokedAt = new Date();
        let wasEmailConfirmed = user.isEmailConfirmed;

        await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(userId, tx);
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

            await this.deps.userRepository.updatePassword(userId, hashedPassword, { confirmEmail: !wasEmailConfirmed }, tx);
            await this.deps.userRepository.setTokensRevokedAt(userId, revokedAt, tx);
            await this.deps.refreshTokenRepository.revokeAllTokensByUser(userId, undefined, tx);
            await this.deps.trustedDevicesRepository.revokeAllByUser(userId, undefined, tx);
            await this.deps.auditLogger.record(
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
            persistGlobalRevocationInCache(this.deps.userSessionRevocationProvider, userId, revokedAt),
            !wasEmailConfirmed && this.deps.userEmailConfirmationProvider
                ? this.deps.userEmailConfirmationProvider.invalidate(userId)
                : Promise.resolve(),
        ]);
    }

    async changeAuthenticatedUserPassword(
        userId: string,
        newPassword: string,
        currentRefreshToken: string | undefined,
        oldPassword: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ user: SafeUser; accessToken: string | null }> {
        const user = await this.deps.userRepository.findById(userId);
        if (!user) {
            throw new AppError('E-mail ou senha inválidos.', 401);
        }

        if (!user.isActive) {
            throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
        }

        const matchOldPassword = await this.deps.hashProvider.compare(oldPassword, user.passwordHash);
        if (!matchOldPassword) {
            throw new AppError('A senha atual está errada.', 400);
        }

        const expectedPasswordHash = user.passwordHash;
        const hashedPassword = await this.deps.hashProvider.hash(newPassword);
        const revokedAt = new Date();

        const { updatedUser, ownedSession } = await this.deps.userRepository.transaction(async (tx) => {
            const lockedUser = await this.deps.userRepository.findByIdForUpdate(userId, tx);
            if (!lockedUser || !lockedUser.isActive) {
                throw new AppError('Conta suspensa ou inativa. Entre em contato com o administrador.', 401);
            }

            if (lockedUser.passwordHash !== expectedPasswordHash) {
                throw new AppError('A senha da conta foi alterada recentemente. Tente novamente.', 409);
            }

            // Revalida e bloqueia a sessão atual dentro da transação (evita corrida com refresh concorrente durante o Argon2)
            const validSession = await this.deps.sessionIssuer.findValidOwnedSessionForUpdate(userId, currentRefreshToken, tx);
            const savedUser = await this.deps.userRepository.updatePassword(lockedUser.id, hashedPassword, undefined, tx);
            await this.deps.userRepository.setTokensRevokedAt(userId, revokedAt, tx);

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

        await persistGlobalRevocationInCache(this.deps.userSessionRevocationProvider, userId, revokedAt);

        if (!ownedSession) {
            return { user: toSafeUser(updatedUser), accessToken: null };
        }

        if (Date.now() <= revokedAt.getTime()) {
            await new Promise((resolve) => setTimeout(resolve, 1));
        }

        const accessToken = this.deps.tokenProvider.generate(userId, ownedSession.session.id);

        return { user: toSafeUser(updatedUser), accessToken };
    }
}

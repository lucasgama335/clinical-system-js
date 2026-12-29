import { AppError } from '@/common/exceptions/AppError';
import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { hashToken } from '@/common/utils/hash-token';
import { logger } from '@/common/utils/logger';
import { env } from '@/env';
import { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { User } from '@/modules/users/types/users.types';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import { ITotpProvider } from '../providers/totp.provider';
import { ITwoFactorStateProvider } from '../providers/two-factor-state.provider';
import { ILoginAttemptsRepository } from '../repositories/login-attempts.repository';
import { ITrustedDevicesRepository } from '../repositories/trusted-devices.repository';
import { IUserBackupCodesRepository } from '../repositories/user-backup-codes.repository';
import { AuthenticateUserDTO } from '../schemas/authentication.schemas';
import { VerifyTwoFactorLoginDTO } from '../schemas/two-factor.schemas';
import { AuthSessionIssuer, IssuedSessionResult } from './auth-session-issuer';

const MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS = 5;
const MAX_TWO_FACTOR_USER_FAILURES = 10;
const TWO_FACTOR_USER_FAILURE_WINDOW_SECONDS = 30 * 60;
const TWO_FACTOR_USER_LOCK_SECONDS = 30 * 60;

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

export interface AuthLoginServiceDeps {
    userRepository: IUsersRepository;
    loginAttemptsRepository: ILoginAttemptsRepository;
    hashProvider: IHashProvider;
    geolocationProvider: IGeolocationProvider;
    userAgentProvider: IUserAgentProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    userBackupCodesRepository: IUserBackupCodesRepository;
    trustedDevicesRepository: ITrustedDevicesRepository;
    totpProvider: ITotpProvider;
    twoFactorStateProvider: ITwoFactorStateProvider;
    mailProvider: IMailProvider;
    auditLogger: IAuditLogger;
    sessionIssuer: AuthSessionIssuer;
}

export class AuthLoginService {
    constructor(private readonly deps: AuthLoginServiceDeps) {}

    private async notifyTwoFactorLockout(user: Pick<User, 'id' | 'email' | 'firstName' | 'lastName'> | null, userId: string, failures: number, ipAddress: string): Promise<void> {
        await this.deps.auditLogger.recordBestEffort({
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
        try {
            await this.deps.mailProvider.sendMail(
                user.email,
                'Alerta de Segurança — Tentativas inválidas de verificação em dois fatores',
                undefined,
                {
                    template: {
                        name: 'auth-two-factor-lockout',
                        data: {
                            name: `${user.firstName} ${user.lastName}`.trim(),
                            ipAddress,
                        },
                    },
                },
            );
        } catch (error) {
            logger.error({ err: error, userId: user.id }, 'Falha ao enfileirar alerta de bloqueio 2FA na outbox');
            Sentry.captureException(error, {
                tags: { component: 'authentication-service', action: 'two-factor-lockout-alert' },
            });
        }
    }

    async loginUser(data: AuthenticateUserDTO, ipAddress: string, userAgentString: string, trustedDeviceToken?: string): Promise<LoginUserResult> {
        const { email, password, rememberMe = true } = data;

        const user = await this.deps.userRepository.findByEmail(email);
        const location = this.deps.geolocationProvider.lookup(ipAddress);
        const device = this.deps.userAgentProvider.parse(userAgentString);
        const passwordMatch = await this.deps.hashProvider.compare(password, user ? user.passwordHash : env.DUMMY_HASH);

        if (!user || !passwordMatch) {
            await this.deps.loginAttemptsRepository.generateAttempt(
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
            await this.deps.loginAttemptsRepository.generateAttempt(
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
                const trustedDevice = await this.deps.trustedDevicesRepository.findValidByTokenHash(user.id, hashToken(trustedDeviceToken));
                if (trustedDevice) {
                    await this.deps.trustedDevicesRepository.touchLastUsed(trustedDevice.id);
                    const session = await this.deps.sessionIssuer.issueAuthenticatedSession(user, rememberMe, ipAddress, userAgentString);
                    return { requiresTwoFactor: false, ...session };
                }
            }

            const challengeToken = crypto.randomBytes(32).toString('hex');
            await this.deps.twoFactorStateProvider.saveLoginChallenge(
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

        const session = await this.deps.sessionIssuer.issueAuthenticatedSession(user, rememberMe, ipAddress, userAgentString);
        return { requiresTwoFactor: false, ...session };
    }

    async verifyTwoFactorLogin(data: VerifyTwoFactorLoginDTO, ipAddress: string, userAgentString: string): Promise<VerifyTwoFactorLoginResult> {
        const challengeHash = hashToken(data.challengeToken);
        const challenge = await this.deps.twoFactorStateProvider.getLoginChallenge(challengeHash);

        if (!challenge) {
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        const attemptNumber = await this.deps.twoFactorStateProvider.incrementChallengeAttempts(challengeHash, env.TWO_FACTOR_CHALLENGE_TTL_SECONDS);
        if (attemptNumber > MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS) {
            await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Muitas tentativas inválidas. Faça login novamente.', 401);
        }

        // Reserva o slot de tentativa do usuário ANTES de validar o código (fecha corrida entre múltiplos challenges em paralelo)
        const userAttempt = await this.deps.twoFactorStateProvider.reserveUserTwoFactorAttempt(
            challenge.userId,
            MAX_TWO_FACTOR_USER_FAILURES,
            TWO_FACTOR_USER_FAILURE_WINDOW_SECONDS,
            TWO_FACTOR_USER_LOCK_SECONDS,
        );

        if (userAttempt.locked) {
            await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);

            if (userAttempt.shouldSendAlert) {
                const lockedUser = await this.deps.userRepository.findById(challenge.userId);
                await this.notifyTwoFactorLockout(lockedUser, challenge.userId, userAttempt.attempts, ipAddress);
            }

            throw new AppError('Verificação em dois fatores temporariamente bloqueada por excesso de tentativas inválidas. Tente novamente em 30 minutos.', 429);
        }

        const user = await this.deps.userRepository.findById(challenge.userId);
        if (!user || !user.isTwoFactorEnabled || !user.totpSecret) {
            await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        if (!user.isActive) {
            await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sua conta está suspensa. Entre em contato com o administrador.', 403);
        }

        const revokedAt = (await this.deps.userSessionRevocationProvider.getRevokedAt(user.id)) ?? user.tokensRevokedAt;
        const passwordChangedSinceChallenge = Boolean(challenge.passwordFingerprint) && challenge.passwordFingerprint !== hashToken(user.passwordHash);
        const revokedSinceChallenge = Boolean(revokedAt && challenge.createdAt <= revokedAt.getTime());

        if (passwordChangedSinceChallenge || revokedSinceChallenge) {
            await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        let verified = false;
        let failureMessage = 'Código de verificação inválido.';

        if (data.code) {
            const secretBase32 = this.deps.totpProvider.decryptSecret(user.totpSecret, user.id);
            if (!secretBase32) {
                await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                throw new AppError('Não foi possível validar o segundo fator. Contate o suporte.', 500);
            }

            const validatedCounter = this.deps.totpProvider.verifyCode(secretBase32, data.code);
            if (validatedCounter !== null) {
                const isFirstUse = await this.deps.twoFactorStateProvider.tryMarkTotpCounterUsed(user.id, validatedCounter);
                if (!isFirstUse) {
                    failureMessage = 'Este código já foi utilizado. Aguarde a geração de um novo código.';
                } else {
                    verified = true;
                }
            }
        } else if (data.recoveryCode) {
            const codeHashes = this.deps.totpProvider.hashBackupCodeCandidates(user.id, data.recoveryCode);
            verified = await this.deps.userBackupCodesRepository.consumeByAnyHash(user.id, codeHashes);
            if (!verified) {
                failureMessage = 'Código de recuperação inválido ou já utilizado.';
            }
        }

        if (!verified) {
            const location = this.deps.geolocationProvider.lookup(ipAddress);
            const device = this.deps.userAgentProvider.parse(userAgentString);
            await this.deps.loginAttemptsRepository.generateAttempt(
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
                await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                const { shouldSendAlert } = await this.deps.twoFactorStateProvider.lockUserTwoFactor(user.id, TWO_FACTOR_USER_LOCK_SECONDS);

                if (shouldSendAlert) {
                    await this.notifyTwoFactorLockout(user, user.id, userAttempt.attempts, ipAddress);
                }

                throw new AppError('Verificação em dois fatores temporariamente bloqueada por excesso de tentativas inválidas. Tente novamente em 30 minutos.', 429);
            }

            if (attemptNumber >= MAX_TWO_FACTOR_CHALLENGE_ATTEMPTS) {
                await this.deps.twoFactorStateProvider.deleteLoginChallenge(challengeHash);
                throw new AppError('Muitas tentativas inválidas. Faça login novamente.', 401);
            }

            throw new AppError(failureMessage, 400);
        }

        const consumed = await this.deps.twoFactorStateProvider.consumeLoginChallenge(challengeHash);
        if (!consumed) {
            throw new AppError('Sessão de verificação expirada ou inválida. Faça login novamente.', 401);
        }

        await this.deps.twoFactorStateProvider.resetUserTwoFactorFailures(user.id);

        const session = await this.deps.sessionIssuer.issueAuthenticatedSession(user, challenge.rememberMe, ipAddress, userAgentString);

        let trustedDeviceToken: string | undefined;
        let trustedDeviceExpiresAt: Date | undefined;

        if (data.trustDevice) {
            const device = this.deps.userAgentProvider.parse(userAgentString);
            trustedDeviceToken = crypto.randomBytes(48).toString('hex');
            trustedDeviceExpiresAt = new Date();
            trustedDeviceExpiresAt.setDate(trustedDeviceExpiresAt.getDate() + env.TRUSTED_DEVICE_EXPIRES_DAYS);

            await this.deps.trustedDevicesRepository.create({
                userId: user.id,
                tokenHash: hashToken(trustedDeviceToken),
                expiresAt: trustedDeviceExpiresAt,
                ipAddress,
                browser: device.browser,
                os: device.os,
                deviceType: device.deviceType,
            });
            await this.deps.trustedDevicesRepository.revokeOldestActiveDevicesBeyondLimit(user.id, env.MAX_TRUSTED_DEVICES_PER_USER);
        }

        return {
            ...session,
            trustedDeviceToken,
            trustedDeviceExpiresAt,
        };
    }
}

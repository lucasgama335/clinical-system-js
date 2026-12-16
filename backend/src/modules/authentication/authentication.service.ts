import { IGeolocationProvider } from '@/common/infra/providers/geo-location.provider';
import { IHashProvider } from '@/common/infra/providers/hash.provider';
import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { ITokenProvider } from '@/common/infra/providers/token.provider';
import { IUserAgentProvider } from '@/common/infra/providers/user-agent.provider';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { IUserSessionsRevocationProvider } from '@/modules/authentication/providers/authentication.provider';
import { IUserEmailConfirmationProvider } from '@/modules/users/providers/email-confirmation-cache.provider';
import { IUsersRepository } from '@/modules/users/repositories/users.repository';
import { SafeUser } from '@/modules/users/types/users.types';
import { IAuthRateLimiter } from './authentication.limiters';
import { IRefreshGraceCacheProvider } from './providers/refresh-grace-cache.provider';
import { ITotpProvider } from './providers/totp.provider';
import { ITwoFactorStateProvider } from './providers/two-factor-state.provider';
import { ILoginAttemptsRepository } from './repositories/login-attempts.repository';
import { IRefreshTokensRepository } from './repositories/refresh-tokens.repository';
import { ITrustedDevicesRepository } from './repositories/trusted-devices.repository';
import { IUserBackupCodesRepository } from './repositories/user-backup-codes.repository';
import { AuthenticateUserDTO } from './schemas/authentication.schemas';
import { VerifyTwoFactorLoginDTO } from './schemas/two-factor.schemas';
import { AuthLoginService, LoginUserResult, VerifyTwoFactorLoginResult } from './services/auth-login.service';
import { AuthPasswordService } from './services/auth-password.service';
import { AuthSessionIssuer, IssuedSessionResult } from './services/auth-session-issuer';
import { AuthSessionService } from './services/auth-session.service';
import { AuthTokenRefreshService } from './services/auth-token-refresh.service';
import { PaginatedLoginAttemptsResponse, SafeSession } from './types/authentication.types';

export type { IssuedSessionResult, LoginUserResult, VerifyTwoFactorLoginResult };

export interface AuthenticationServiceDeps {
    userRepository: IUsersRepository;
    refreshTokenRepository: IRefreshTokensRepository;
    loginAttemptsRepository: ILoginAttemptsRepository;
    hashProvider: IHashProvider;
    tokenProvider: ITokenProvider;
    geolocationProvider: IGeolocationProvider;
    userAgentProvider: IUserAgentProvider;
    userSessionRevocationProvider: IUserSessionsRevocationProvider;
    authRateLimiter: IAuthRateLimiter;
    refreshGraceCacheProvider: IRefreshGraceCacheProvider;
    userBackupCodesRepository: IUserBackupCodesRepository;
    trustedDevicesRepository: ITrustedDevicesRepository;
    totpProvider: ITotpProvider;
    twoFactorStateProvider: ITwoFactorStateProvider;
    mailProvider: IMailProvider;
    userEmailConfirmationProvider?: IUserEmailConfirmationProvider;
    auditLogger?: IAuditLogger;
}

export class AuthenticationService {
    private readonly loginService: AuthLoginService;
    private readonly tokenRefreshService: AuthTokenRefreshService;
    private readonly passwordService: AuthPasswordService;
    private readonly sessionService: AuthSessionService;

    constructor(deps: AuthenticationServiceDeps) {
        const auditLogger = deps.auditLogger ?? noopAuditLogger;
        const sessionIssuer = new AuthSessionIssuer({
            userRepository: deps.userRepository,
            refreshTokenRepository: deps.refreshTokenRepository,
            loginAttemptsRepository: deps.loginAttemptsRepository,
            tokenProvider: deps.tokenProvider,
            geolocationProvider: deps.geolocationProvider,
            userAgentProvider: deps.userAgentProvider,
            userSessionRevocationProvider: deps.userSessionRevocationProvider,
            authRateLimiter: deps.authRateLimiter,
            trustedDevicesRepository: deps.trustedDevicesRepository,
            auditLogger,
        });

        this.loginService = new AuthLoginService({
            userRepository: deps.userRepository,
            loginAttemptsRepository: deps.loginAttemptsRepository,
            hashProvider: deps.hashProvider,
            geolocationProvider: deps.geolocationProvider,
            userAgentProvider: deps.userAgentProvider,
            userSessionRevocationProvider: deps.userSessionRevocationProvider,
            userBackupCodesRepository: deps.userBackupCodesRepository,
            trustedDevicesRepository: deps.trustedDevicesRepository,
            totpProvider: deps.totpProvider,
            twoFactorStateProvider: deps.twoFactorStateProvider,
            mailProvider: deps.mailProvider,
            auditLogger,
            sessionIssuer,
        });

        this.tokenRefreshService = new AuthTokenRefreshService({
            userRepository: deps.userRepository,
            refreshTokenRepository: deps.refreshTokenRepository,
            tokenProvider: deps.tokenProvider,
            geolocationProvider: deps.geolocationProvider,
            userAgentProvider: deps.userAgentProvider,
            userSessionRevocationProvider: deps.userSessionRevocationProvider,
            refreshGraceCacheProvider: deps.refreshGraceCacheProvider,
            sessionIssuer,
        });

        this.passwordService = new AuthPasswordService({
            userRepository: deps.userRepository,
            refreshTokenRepository: deps.refreshTokenRepository,
            hashProvider: deps.hashProvider,
            tokenProvider: deps.tokenProvider,
            userSessionRevocationProvider: deps.userSessionRevocationProvider,
            trustedDevicesRepository: deps.trustedDevicesRepository,
            mailProvider: deps.mailProvider,
            userEmailConfirmationProvider: deps.userEmailConfirmationProvider,
            auditLogger,
            sessionIssuer,
        });

        this.sessionService = new AuthSessionService({
            userRepository: deps.userRepository,
            refreshTokenRepository: deps.refreshTokenRepository,
            loginAttemptsRepository: deps.loginAttemptsRepository,
            tokenProvider: deps.tokenProvider,
            userSessionRevocationProvider: deps.userSessionRevocationProvider,
            refreshGraceCacheProvider: deps.refreshGraceCacheProvider,
            trustedDevicesRepository: deps.trustedDevicesRepository,
            auditLogger,
            sessionIssuer,
        });
    }

    loginUser(data: AuthenticateUserDTO, ipAddress: string, userAgentString: string, trustedDeviceToken?: string): Promise<LoginUserResult> {
        return this.loginService.loginUser(data, ipAddress, userAgentString, trustedDeviceToken);
    }

    verifyTwoFactorLogin(data: VerifyTwoFactorLoginDTO, ipAddress: string, userAgentString: string): Promise<VerifyTwoFactorLoginResult> {
        return this.loginService.verifyTwoFactorLogin(data, ipAddress, userAgentString);
    }

    refresh(
        rawToken: string,
        ipAddress: string,
        userAgentString: string,
    ): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: Date | null; isPersistent: boolean }> {
        return this.tokenRefreshService.refresh(rawToken, ipAddress, userAgentString);
    }

    createResetPassword(email: string): Promise<void> {
        return this.passwordService.createResetPassword(email);
    }

    resetPassword(resetPasswordToken: string, password: string): Promise<void> {
        return this.passwordService.resetPassword(resetPasswordToken, password);
    }

    changeAuthenticatedUserPassword(
        userId: string,
        newPassword: string,
        currentRefreshToken: string | undefined,
        oldPassword: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ user: SafeUser; accessToken: string | null }> {
        return this.passwordService.changeAuthenticatedUserPassword(userId, newPassword, currentRefreshToken, oldPassword, currentTrustedDeviceToken);
    }

    revokeByRawToken(token: string, userId?: string): Promise<void> {
        return this.sessionService.revokeByRawToken(token, userId);
    }

    revokeSessionForLogout(userId: string, sessionId: string): Promise<void> {
        return this.sessionService.revokeSessionForLogout(userId, sessionId);
    }

    revokeSessionsService(
        userId: string,
        keepCurrentSession: boolean,
        currentRefreshToken?: string,
        currentTrustedDeviceToken?: string,
    ): Promise<{ accessToken: string | null }> {
        return this.sessionService.revokeSessionsService(userId, keepCurrentSession, currentRefreshToken, currentTrustedDeviceToken);
    }

    listActiveSessions(userId: string, currentRefreshToken?: string): Promise<SafeSession[]> {
        return this.sessionService.listActiveSessions(userId, currentRefreshToken);
    }

    revokeSessionById(userId: string, sessionId: string): Promise<void> {
        return this.sessionService.revokeSessionById(userId, sessionId);
    }

    listLoginAttempts(userId: string, page: number, limit: number): Promise<PaginatedLoginAttemptsResponse> {
        return this.sessionService.listLoginAttempts(userId, page, limit);
    }
}

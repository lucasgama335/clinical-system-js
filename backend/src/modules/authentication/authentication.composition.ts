import {
    auditLogsService,
    geolocationProvider,
    hashProvider,
    mailProvider,
    refreshGraceCacheProvider,
    tokenProvider,
    totpProvider,
    twoFactorStateProvider,
    userAgentProvider,
    userEmailConfirmationProvider,
    userSessionRevocationProvider,
} from '@/common/composition-root';

import { loginAttemptRepository, refreshTokenRepository, trustedDevicesRepository, userBackupCodesRepository, userRepository } from '@/database/repositories';
import { AuthenticationController } from './authentication.controller';
import { authRateLimiter } from './authentication.limiters';
import { AuthenticationService } from './authentication.service';

const authenticateService = new AuthenticationService({
    userRepository,
    refreshTokenRepository,
    loginAttemptsRepository: loginAttemptRepository,
    hashProvider,
    tokenProvider,
    geolocationProvider,
    userAgentProvider,
    userSessionRevocationProvider,
    authRateLimiter,
    refreshGraceCacheProvider,
    userBackupCodesRepository,
    trustedDevicesRepository,
    totpProvider,
    twoFactorStateProvider,
    mailProvider,
    userEmailConfirmationProvider,
    auditLogger: auditLogsService,
});

export const authenticationController = new AuthenticationController(authenticateService);

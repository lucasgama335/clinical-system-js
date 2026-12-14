import { Router } from 'express';

import { authMiddleware, authenticatedUserApiLimiter, emailConfirmationMiddleware } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { createPaginationSchema, idParamSchema } from '@/common/schemas/common.schemas';
import { authenticationController } from './authentication.composition';
import { authLimiters } from './authentication.limiters';
import { authenticateUserSchema, changePasswordUserSchema, forgotPasswordSchema, logoutAllDevicesSchema, resetPasswordSchema } from './schemas/authentication.schemas';
import { confirmTwoFactorSchema, disableTwoFactorSchema, regenerateBackupCodesSchema, verifyTwoFactorLoginSchema } from './schemas/two-factor.schemas';
import { twoFactorController } from './two-factor.composition';

export const authRoutes = Router();

// Validação Zod executa após os limiters de IP e ANTES dos limiters por e-mail para impedir
// que payloads malformados (400) consumam a cota da conta de uma vítima.
authRoutes.post(
    '/login',
    authLimiters.loginIpHard.middleware,
    authLimiters.loginIp.middleware,
    validateDataMiddleware(authenticateUserSchema),
    authLimiters.loginIpEmailHard.middleware,
    authLimiters.loginIpEmail.middleware,
    authLimiters.loginEmailHard.middleware,
    authLimiters.loginEmail.middleware,
    authenticationController.loginUser,
);
authRoutes.post('/refresh', authLimiters.refreshIp.middleware, authenticationController.refreshToken);
authRoutes.post(
    '/forgot-password',
    authLimiters.forgotPasswordIp.middleware,
    validateDataMiddleware(forgotPasswordSchema),
    authLimiters.forgotPasswordEmail.middleware,
    authenticationController.forgotPassword,
);
authRoutes.post('/reset-password', authLimiters.resetPasswordIp.middleware, validateDataMiddleware(resetPasswordSchema), authenticationController.resetPassword);
authRoutes.post(
    '/change-password',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    authLimiters.changePasswordId.middleware,
    validateDataMiddleware(changePasswordUserSchema),
    authenticationController.changeAuthenticatedUserPassword,
);
authRoutes.post('/logout', authMiddleware, authenticatedUserApiLimiter.middleware, authenticationController.logout);
authRoutes.post(
    '/logout-all-devices',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    validateDataMiddleware(logoutAllDevicesSchema),
    authenticationController.revokeAllUserTokens,
);
authRoutes.get('/sessions', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, authenticationController.listActiveSessions);
authRoutes.delete(
    '/sessions/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    validateParamsMiddleware(idParamSchema),
    authenticationController.revokeSession,
);
authRoutes.get(
    '/login-attempts',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    validateQueryMiddleware(createPaginationSchema()),
    authenticationController.listLoginAttempts,
);

// Gestão de 2FA (TOTP + códigos de recuperação)
authRoutes.post('/2fa/verify', authLimiters.twoFactorVerifyIp.middleware, validateDataMiddleware(verifyTwoFactorLoginSchema), authenticationController.verifyTwoFactorLogin);
authRoutes.get('/2fa/status', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, twoFactorController.status);
authRoutes.post(
    '/2fa/setup',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    authLimiters.twoFactorSetupUser.middleware,
    twoFactorController.setup,
);
authRoutes.post(
    '/2fa/confirm',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    authLimiters.twoFactorConfirmUser.middleware,
    validateDataMiddleware(confirmTwoFactorSchema),
    twoFactorController.confirm,
);
authRoutes.post(
    '/2fa/disable',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    authLimiters.twoFactorSensitiveUser.middleware,
    validateDataMiddleware(disableTwoFactorSchema),
    twoFactorController.disable,
);
authRoutes.post(
    '/2fa/backup-codes/regenerate',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    authLimiters.twoFactorSensitiveUser.middleware,
    validateDataMiddleware(regenerateBackupCodesSchema),
    twoFactorController.regenerateBackupCodes,
);

// Dispositivos confiáveis (30 dias)
authRoutes.get('/trusted-devices', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, twoFactorController.listTrustedDevices);
authRoutes.delete('/trusted-devices', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, twoFactorController.revokeAllTrustedDevices);
authRoutes.delete(
    '/trusted-devices/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    validateParamsMiddleware(idParamSchema),
    twoFactorController.revokeTrustedDevice,
);

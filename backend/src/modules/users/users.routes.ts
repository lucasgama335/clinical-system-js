import { authMiddleware, authenticatedUserApiLimiter, authorize, consentsComplianceMiddleware, emailConfirmationMiddleware } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    changeUserEmailSchema,
    confirmEmailSchema,
    registerUserSchema,
    updateOwnProfileSchema,
    updateUserSchema,
    updateUserStatusSchema,
    usersListQuerySchema,
} from './schemas/users.schemas';
import { usersController } from './users.composition';
import { usersLimiters } from './users.limiters';

export const usersRoutes = Router();

usersRoutes.get(
    '/',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:show']),
    validateQueryMiddleware(usersListQuerySchema),
    usersController.list,
);
// Acessível para usuário autenticado mesmo antes de confirmar e-mail ou aceitar termos
usersRoutes.get('/me', authMiddleware, authenticatedUserApiLimiter.middleware, usersController.showProfile);
// Permite o boot do frontend consultar permissões próprias sem 403 quando há novos termos pendentes de aceite
usersRoutes.get('/me/permission', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, usersController.showPermissions);
usersRoutes.patch(
    '/me',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    validateDataMiddleware(updateOwnProfileSchema),
    usersController.updateOwnProfile,
);
usersRoutes.get(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:show']),
    validateParamsMiddleware(idParamSchema),
    usersController.show,
);
usersRoutes.patch(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:update']),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateUserSchema),
    usersController.update,
);
usersRoutes.patch(
    '/:id/status',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:update']),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateUserStatusSchema),
    usersController.updateStatus,
);
usersRoutes.patch(
    '/:id/email',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:change-email']),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(changeUserEmailSchema),
    usersController.changeEmail,
);
usersRoutes.post(
    '/:id/revoke-sessions',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:update']),
    validateParamsMiddleware(idParamSchema),
    usersController.revokeSessions,
);
usersRoutes.delete(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:delete']),
    validateParamsMiddleware(idParamSchema),
    usersController.delete,
);
usersRoutes.post(
    '/register',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize(['users:create']),
    usersLimiters.registerUser.middleware,
    validateDataMiddleware(registerUserSchema),
    usersController.registerUser,
);
usersRoutes.post('/confirm-email', usersLimiters.confirmEmailIp.middleware, validateDataMiddleware(confirmEmailSchema), usersController.confirmEmail);
usersRoutes.post(
    '/resend-confirmation-email',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    usersLimiters.resendConfirmationEmailUser.middleware,
    usersController.resendConfirmationEmail,
);

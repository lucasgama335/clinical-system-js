import { authMiddleware, authenticatedUserApiLimiter, authorize, consentsComplianceMiddleware, emailConfirmationMiddleware } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    changeUserEmailSchema,
    confirmEmailSchema,
    registerUserSchema,
    setUserAvatarSchema,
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
    authorize([PERMISSIONS.USERS_SHOW]),
    validateQueryMiddleware(usersListQuerySchema),
    usersController.list,
);
usersRoutes.get('/me', authMiddleware, authenticatedUserApiLimiter.middleware, usersController.showProfile);
usersRoutes.get('/me/permission', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, usersController.showPermissions);
usersRoutes.get('/me/departments', authMiddleware, authenticatedUserApiLimiter.middleware, emailConfirmationMiddleware, usersController.showOwnDepartments);
usersRoutes.patch(
    '/me',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    validateDataMiddleware(updateOwnProfileSchema),
    usersController.updateOwnProfile,
);
usersRoutes.put(
    '/me/avatar',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    usersLimiters.updateAvatarUser.middleware,
    validateDataMiddleware(setUserAvatarSchema),
    usersController.setOwnAvatar,
);
usersRoutes.delete(
    '/me/avatar',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    usersLimiters.updateAvatarUser.middleware,
    usersController.removeOwnAvatar,
);
usersRoutes.get(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_SHOW]),
    validateParamsMiddleware(idParamSchema),
    usersController.show,
);
usersRoutes.patch(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_UPDATE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateUserSchema),
    usersController.update,
);
usersRoutes.put(
    '/:id/avatar',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_UPDATE]),
    usersLimiters.updateAvatarUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(setUserAvatarSchema),
    usersController.setUserAvatar,
);
usersRoutes.delete(
    '/:id/avatar',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_UPDATE]),
    usersLimiters.updateAvatarUser.middleware,
    validateParamsMiddleware(idParamSchema),
    usersController.removeUserAvatar,
);
usersRoutes.patch(
    '/:id/status',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_UPDATE]),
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
    authorize([PERMISSIONS.USERS_CHANGE_EMAIL]),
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
    authorize([PERMISSIONS.USERS_UPDATE]),
    validateParamsMiddleware(idParamSchema),
    usersController.revokeSessions,
);
usersRoutes.delete(
    '/:id',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_DELETE]),
    validateParamsMiddleware(idParamSchema),
    usersController.delete,
);
usersRoutes.post(
    '/register',
    authMiddleware,
    authenticatedUserApiLimiter.middleware,
    emailConfirmationMiddleware,
    consentsComplianceMiddleware,
    authorize([PERMISSIONS.USERS_CREATE]),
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

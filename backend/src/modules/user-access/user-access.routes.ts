import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    setUserDeniedPermissionsDTOSchema,
    setUserDepartmentsDTOSchema,
    setUserPermissionsDTOSchema,
    userDepartmentParamsSchema,
    userPermissionParamsSchema,
} from './schemas/user-access.schemas';
import { userAccessController } from './user-access.composition';

export const userAccessRoutes = Router();

userAccessRoutes.get('/:id', authorize([PERMISSIONS.USER_ACCESS_SHOW]), validateParamsMiddleware(idParamSchema), userAccessController.show);

userAccessRoutes.post(
    '/:id',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(setUserPermissionsDTOSchema),
    userAccessController.create,
);
userAccessRoutes.post(
    '/:id/permissions/:permissionId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userPermissionParamsSchema),
    userAccessController.addPermission,
);
userAccessRoutes.delete(
    '/:id/permissions/:permissionId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userPermissionParamsSchema),
    userAccessController.removePermission,
);

userAccessRoutes.post(
    '/deny/:id',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(setUserDeniedPermissionsDTOSchema),
    userAccessController.deny,
);
userAccessRoutes.post(
    '/deny/:id/:permissionId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userPermissionParamsSchema),
    userAccessController.addDeniedPermission,
);
userAccessRoutes.delete(
    '/deny/:id/:permissionId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userPermissionParamsSchema),
    userAccessController.removeDeniedPermission,
);

userAccessRoutes.put(
    '/:id/departments',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(setUserDepartmentsDTOSchema),
    userAccessController.setDepartments,
);
userAccessRoutes.post(
    '/:id/departments/:departmentId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userDepartmentParamsSchema),
    userAccessController.addDepartment,
);
userAccessRoutes.delete(
    '/:id/departments/:departmentId',
    authorize([PERMISSIONS.USER_ACCESS_MANAGE]),
    validateParamsMiddleware(userDepartmentParamsSchema),
    userAccessController.removeDepartment,
);

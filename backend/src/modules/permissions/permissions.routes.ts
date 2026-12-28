import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { permissionTemplatesController, permissionsController } from './permissions.composition';
import {
    permissionTemplateCreateSchema,
    permissionTemplatesListQuerySchema,
    permissionTemplateUpdateSchema,
    permissionsCatalogQuerySchema,
    permissionsCreateSchema,
    permissionsListQuerySchema,
    permissionsUpdateSchema,
} from './schemas/permissions.schemas';

export const permissionsRoutes = Router();

permissionsRoutes.get('/', authorize([PERMISSIONS.PERMISSIONS_SHOW]), validateQueryMiddleware(permissionsListQuerySchema), permissionsController.list);
permissionsRoutes.get(
    '/catalog',
    authorize([PERMISSIONS.PERMISSIONS_SHOW]),
    validateQueryMiddleware(permissionsCatalogQuerySchema),
    permissionsController.catalog,
);

permissionsRoutes.get(
    '/templates',
    authorize([PERMISSIONS.PERMISSIONS_SHOW]),
    validateQueryMiddleware(permissionTemplatesListQuerySchema),
    permissionTemplatesController.list,
);
permissionsRoutes.post(
    '/templates',
    authorize([PERMISSIONS.PERMISSION_TEMPLATES_MANAGE]),
    validateDataMiddleware(permissionTemplateCreateSchema),
    permissionTemplatesController.create,
);
permissionsRoutes.get(
    '/templates/:id',
    authorize([PERMISSIONS.PERMISSIONS_SHOW]),
    validateParamsMiddleware(idParamSchema),
    permissionTemplatesController.show,
);
permissionsRoutes.patch(
    '/templates/:id',
    authorize([PERMISSIONS.PERMISSION_TEMPLATES_MANAGE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(permissionTemplateUpdateSchema),
    permissionTemplatesController.update,
);
permissionsRoutes.delete(
    '/templates/:id',
    authorize([PERMISSIONS.PERMISSION_TEMPLATES_MANAGE]),
    validateParamsMiddleware(idParamSchema),
    permissionTemplatesController.delete,
);

permissionsRoutes.get('/:id', authorize([PERMISSIONS.PERMISSIONS_SHOW]), validateParamsMiddleware(idParamSchema), permissionsController.show);
permissionsRoutes.post('/', authorize([PERMISSIONS.ALL]), validateDataMiddleware(permissionsCreateSchema), permissionsController.create);
permissionsRoutes.patch(
    '/:id',
    authorize([PERMISSIONS.ALL]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(permissionsUpdateSchema),
    permissionsController.update,
);
permissionsRoutes.delete('/:id', authorize([PERMISSIONS.ALL]), validateParamsMiddleware(idParamSchema), permissionsController.delete);

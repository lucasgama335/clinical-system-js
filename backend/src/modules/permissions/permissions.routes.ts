import { authorize } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { permissionsController } from './permissions.composition';
import { permissionsCreateSchema, permissionsListQuerySchema, permissionsUpdateSchema } from './schemas/permissions.schemas';

export const permissionsRoutes = Router();

permissionsRoutes.get('/', authorize(['permissions:show']), validateQueryMiddleware(permissionsListQuerySchema), permissionsController.list);
permissionsRoutes.get('/:id', authorize(['permissions:show']), validateParamsMiddleware(idParamSchema), permissionsController.show);
permissionsRoutes.post('/', authorize(['*']), validateDataMiddleware(permissionsCreateSchema), permissionsController.create);
permissionsRoutes.patch('/:id', authorize(['*']), validateParamsMiddleware(idParamSchema), validateDataMiddleware(permissionsUpdateSchema), permissionsController.update);
permissionsRoutes.delete('/:id', authorize(['*']), validateParamsMiddleware(idParamSchema), permissionsController.delete);

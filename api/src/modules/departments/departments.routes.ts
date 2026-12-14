import { authorize } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { departmentsController } from './departments.composition';
import { departmentsCreateSchema, departmentsListQuerySchema, departmentsUpdateSchema } from './schemas/departments.schemas';

export const departmentsRoutes = Router();

departmentsRoutes.get('/', authorize(['departments:show']), validateQueryMiddleware(departmentsListQuerySchema), departmentsController.list);
departmentsRoutes.get('/:id', authorize(['departments:show']), validateParamsMiddleware(idParamSchema), departmentsController.show);
departmentsRoutes.post('/', authorize(['departments:create']), validateDataMiddleware(departmentsCreateSchema), departmentsController.create);
departmentsRoutes.patch(
    '/:id',
    authorize(['departments:update']),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(departmentsUpdateSchema),
    departmentsController.update,
);
departmentsRoutes.delete('/:id', authorize(['departments:delete']), validateParamsMiddleware(idParamSchema), departmentsController.delete);

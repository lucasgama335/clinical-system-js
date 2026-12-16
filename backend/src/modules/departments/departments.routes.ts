import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { departmentsController } from './departments.composition';
import { departmentsCreateSchema, departmentsListQuerySchema, departmentsUpdateSchema } from './schemas/departments.schemas';

export const departmentsRoutes = Router();

departmentsRoutes.get('/', authorize([PERMISSIONS.DEPARTMENTS_SHOW]), validateQueryMiddleware(departmentsListQuerySchema), departmentsController.list);
departmentsRoutes.get('/:id', authorize([PERMISSIONS.DEPARTMENTS_SHOW]), validateParamsMiddleware(idParamSchema), departmentsController.show);
departmentsRoutes.post('/', authorize([PERMISSIONS.DEPARTMENTS_CREATE]), validateDataMiddleware(departmentsCreateSchema), departmentsController.create);
departmentsRoutes.patch(
    '/:id',
    authorize([PERMISSIONS.DEPARTMENTS_UPDATE]),
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(departmentsUpdateSchema),
    departmentsController.update,
);
departmentsRoutes.delete('/:id', authorize([PERMISSIONS.DEPARTMENTS_DELETE]), validateParamsMiddleware(idParamSchema), departmentsController.delete);

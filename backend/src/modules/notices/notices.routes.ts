import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { noticesController } from './notices.composition';
import { noticesLimiters } from './notices.limiters';
import { createNoticeSchema, noticesListQuerySchema, updateNoticeSchema } from './notices.schemas';

export const noticesRoutes = Router();

noticesRoutes.get('/me', noticesLimiters.readUser.middleware, noticesController.listMine);
noticesRoutes.post('/me/:id/view', noticesLimiters.writeUser.middleware, validateParamsMiddleware(idParamSchema), noticesController.markMineViewed);

noticesRoutes.get('/audience-options', authorize([PERMISSIONS.NOTICES_SHOW]), noticesLimiters.readUser.middleware, noticesController.audienceOptions);

noticesRoutes.get('/', authorize([PERMISSIONS.NOTICES_SHOW]), noticesLimiters.readUser.middleware, validateQueryMiddleware(noticesListQuerySchema), noticesController.list);

noticesRoutes.get('/:id', authorize([PERMISSIONS.NOTICES_SHOW]), noticesLimiters.readUser.middleware, validateParamsMiddleware(idParamSchema), noticesController.show);

noticesRoutes.post('/', authorize([PERMISSIONS.NOTICES_MANAGE]), noticesLimiters.writeUser.middleware, validateDataMiddleware(createNoticeSchema), noticesController.create);

noticesRoutes.patch(
    '/:id',
    authorize([PERMISSIONS.NOTICES_MANAGE]),
    noticesLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateNoticeSchema),
    noticesController.update,
);

noticesRoutes.delete('/:id', authorize([PERMISSIONS.NOTICES_MANAGE]), noticesLimiters.writeUser.middleware, validateParamsMiddleware(idParamSchema), noticesController.delete);

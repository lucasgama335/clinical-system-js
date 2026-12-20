import { emailConfirmationMiddleware } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { env } from '@/env';
import { Router } from 'express';
import { initUploadBodySchema, uploadIdParamsSchema } from './schemas/uploads.schemas';
import { uploadsController } from './uploads.composition';
import { uploadsLimiters } from './uploads.limiters';

export const uploadsRoutes = Router();

uploadsRoutes.post('/init', emailConfirmationMiddleware, uploadsLimiters.init.middleware, validateDataMiddleware(initUploadBodySchema), uploadsController.initUpload);

if (env.STORAGE_DRIVER === 'local') {
    uploadsRoutes.put(
        '/:id/content',
        emailConfirmationMiddleware,
        uploadsLimiters.putContent.middleware,
        validateParamsMiddleware(uploadIdParamsSchema),
        uploadsController.putLocalUploadContent,
    );
}

uploadsRoutes.post(
    '/:id/complete',
    emailConfirmationMiddleware,
    uploadsLimiters.complete.middleware,
    validateParamsMiddleware(uploadIdParamsSchema),
    uploadsController.completeUpload,
);

uploadsRoutes.get('/:id/content', uploadsLimiters.getContent.middleware, validateParamsMiddleware(uploadIdParamsSchema), uploadsController.getUploadContent);

import { authorize, consentsComplianceMiddleware } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { consentsController } from './consents.composition';
import { consentsLimiters } from './consents.limiters';
import { consentTypeParamSchema, registerConsentSchema, registerConsentsBatchSchema } from './schemas/consents.schemas';

export const consentsRoutes = Router();

consentsRoutes.get('/policies', consentsController.listPolicies);
consentsRoutes.get('/me', consentsController.listMine);
consentsRoutes.post('/me', consentsLimiters.writeUser.middleware, validateDataMiddleware(registerConsentSchema), consentsController.register);
consentsRoutes.post('/me/batch', consentsLimiters.writeUser.middleware, validateDataMiddleware(registerConsentsBatchSchema), consentsController.registerBatch);
consentsRoutes.delete('/me/:type', consentsLimiters.writeUser.middleware, validateParamsMiddleware(consentTypeParamSchema), consentsController.revoke);
consentsRoutes.get('/users/:id', consentsComplianceMiddleware, authorize([PERMISSIONS.USERS_SHOW]), validateParamsMiddleware(idParamSchema), consentsController.listByUser);

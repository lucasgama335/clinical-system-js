import { authorize } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientClinicalProfileController, patientsController, patientTimelineController } from './patients.composition';
import { patientsLimiters } from './patients.limiters';
import { upsertPatientClinicalProfileSchema } from './schemas/patient-clinical-profile.schemas';
import { patientTimelineListQuerySchema } from './schemas/patient-timeline.schemas';
import { createPatientSchema, patientsListQuerySchema, updatePatientSchema } from './schemas/patients.schemas';

export const patientsRoutes = Router();

patientsRoutes.get('/', authorize(['patients:show']), patientsLimiters.readListUser.middleware, validateQueryMiddleware(patientsListQuerySchema), patientsController.list);
patientsRoutes.get(
    '/:id/timeline',
    authorize(['patients:show']),
    patientsLimiters.readTimelineUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTimelineListQuerySchema),
    patientTimelineController.list,
);
patientsRoutes.get(
    '/:id/clinical-profile',
    authorize(['patients:show']),
    authorize(['medical-records:show']),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalProfileController.show,
);
patientsRoutes.put(
    '/:id/clinical-profile',
    authorize(['patients:show']),
    authorize(['medical-records:show']),
    authorize(['medical-records:update']),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(upsertPatientClinicalProfileSchema),
    patientClinicalProfileController.upsert,
);
patientsRoutes.get('/:id', authorize(['patients:show']), validateParamsMiddleware(idParamSchema), patientsController.show);
patientsRoutes.post('/', authorize(['patients:create']), patientsLimiters.writeUser.middleware, validateDataMiddleware(createPatientSchema), patientsController.create);
patientsRoutes.patch(
    '/:id',
    authorize(['patients:update']),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updatePatientSchema),
    patientsController.update,
);
patientsRoutes.delete('/:id', authorize(['patients:delete']), patientsLimiters.deleteUser.middleware, validateParamsMiddleware(idParamSchema), patientsController.delete);

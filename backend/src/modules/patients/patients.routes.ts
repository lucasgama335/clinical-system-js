import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import {
    patientAccessGrantsController,
    patientClinicalEvolutionsController,
    patientClinicalProfileController,
    patientsController,
    patientTimelineController,
} from './patients.composition';
import { patientsLimiters } from './patients.limiters';
import { createPatientAccessGrantSchema, listPatientAccessGrantsQuerySchema, patientAccessGrantIdParamSchema } from './grants/patient-access-grants.schemas';
import { createClinicalEvolutionGrantSchema, grantIdParamSchema, listClinicalEvolutionGrantsQuerySchema } from './grants/patient-clinical-evolution-grants.schemas';
import {
    createPatientClinicalEvolutionSchema,
    patientClinicalEvolutionParamsSchema,
    patientClinicalEvolutionsListQuerySchema,
    updatePatientClinicalEvolutionSchema,
} from './clinical-evolutions/patient-clinical-evolutions.schemas';
import { upsertPatientClinicalProfileSchema } from './clinical-profile/patient-clinical-profile.schemas';
import { patientTimelineListQuerySchema } from './timeline/patient-timeline.schemas';
import { createPatientSchema, patientsListQuerySchema, updatePatientSchema } from './registration/patients.schemas';

const EVOLUTION_UPDATE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE, PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL];
const EVOLUTION_DELETE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE, PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE_ALL];

export const patientsRoutes = Router();

patientsRoutes.get('/access', patientsLimiters.readListUser.middleware, patientsController.access);

patientsRoutes.get(
    '/access-grants',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(listPatientAccessGrantsQuerySchema),
    patientAccessGrantsController.list,
);
patientsRoutes.post(
    '/access-grants',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createPatientAccessGrantSchema),
    patientAccessGrantsController.create,
);
patientsRoutes.delete(
    '/access-grants/:grantId',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientAccessGrantIdParamSchema),
    patientAccessGrantsController.revoke,
);

patientsRoutes.get('/', patientsLimiters.readListUser.middleware, validateQueryMiddleware(patientsListQuerySchema), patientsController.list);
patientsRoutes.get(
    '/evolutions/departments',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    patientClinicalEvolutionsController.listDepartments,
);
patientsRoutes.get(
    '/evolutions/grants',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateQueryMiddleware(listClinicalEvolutionGrantsQuerySchema),
    patientClinicalEvolutionsController.listGrants,
);
patientsRoutes.post(
    '/evolutions/grants',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createClinicalEvolutionGrantSchema),
    patientClinicalEvolutionsController.createGrant,
);
patientsRoutes.delete(
    '/evolutions/grants/:grantId',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(grantIdParamSchema),
    patientClinicalEvolutionsController.revokeGrant,
);
patientsRoutes.get(
    '/:id/timeline',
    patientsLimiters.readTimelineUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTimelineListQuerySchema),
    patientTimelineController.list,
);
patientsRoutes.get(
    '/:id/clinical-profile',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalProfileController.show,
);
patientsRoutes.put(
    '/:id/clinical-profile',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(upsertPatientClinicalProfileSchema),
    patientClinicalProfileController.upsert,
);
patientsRoutes.get(
    '/:id/evolutions',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientClinicalEvolutionsListQuerySchema),
    patientClinicalEvolutionsController.list,
);
patientsRoutes.get(
    '/:id/evolutions/attendance-status',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE]),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalEvolutionsController.attendanceStatus,
);
patientsRoutes.get(
    '/:id/evolutions/:evolutionId',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.show,
);
patientsRoutes.post(
    '/:id/evolutions',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.create,
);
patientsRoutes.patch(
    '/:id/evolutions/:evolutionId',
    authorizeAny(EVOLUTION_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    validateDataMiddleware(updatePatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.update,
);
patientsRoutes.delete(
    '/:id/evolutions/:evolutionId',
    authorizeAny(EVOLUTION_DELETE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.delete,
);
patientsRoutes.get('/:id', patientsLimiters.readDetailUser.middleware, validateParamsMiddleware(idParamSchema), patientsController.show);
patientsRoutes.post('/', authorize([PERMISSIONS.PATIENTS_CREATE]), patientsLimiters.writeUser.middleware, validateDataMiddleware(createPatientSchema), patientsController.create);
patientsRoutes.patch(
    '/:id',
    authorize([PERMISSIONS.PATIENTS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updatePatientSchema),
    patientsController.update,
);
patientsRoutes.delete('/:id', authorize([PERMISSIONS.PATIENTS_DELETE]), patientsLimiters.deleteUser.middleware, validateParamsMiddleware(idParamSchema), patientsController.delete);

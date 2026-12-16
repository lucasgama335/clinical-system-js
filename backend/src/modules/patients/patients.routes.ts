import { authorize, authorizeAny } from '@/common/composition-root';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientClinicalEvolutionsController, patientClinicalProfileController, patientsController, patientTimelineController } from './patients.composition';
import { patientsLimiters } from './patients.limiters';
import { createClinicalEvolutionGrantSchema, grantIdParamSchema, listClinicalEvolutionGrantsQuerySchema } from './schemas/patient-clinical-evolution-grants.schemas';
import {
    createPatientClinicalEvolutionSchema,
    patientClinicalEvolutionParamsSchema,
    patientClinicalEvolutionsListQuerySchema,
    updatePatientClinicalEvolutionSchema,
} from './schemas/patient-clinical-evolutions.schemas';
import { upsertPatientClinicalProfileSchema } from './schemas/patient-clinical-profile.schemas';
import { patientTimelineListQuerySchema } from './schemas/patient-timeline.schemas';
import { createPatientSchema, patientsListQuerySchema, updatePatientSchema } from './schemas/patients.schemas';

const EVOLUTION_VIEW_PERMISSIONS = ['clinical-evolutions:show', 'clinical-evolutions:show-department', 'clinical-evolutions:show-all'];
const EVOLUTION_UPDATE_PERMISSIONS = ['clinical-evolutions:update', 'clinical-evolutions:update-all'];
const EVOLUTION_DELETE_PERMISSIONS = ['clinical-evolutions:delete', 'clinical-evolutions:delete-all'];
const EVOLUTION_DEPARTMENT_CATALOG_PERMISSIONS = [...EVOLUTION_VIEW_PERMISSIONS, 'clinical-evolutions:create', ...EVOLUTION_UPDATE_PERMISSIONS];

export const patientsRoutes = Router();

patientsRoutes.get('/', authorize(['patients:show']), patientsLimiters.readListUser.middleware, validateQueryMiddleware(patientsListQuerySchema), patientsController.list);
patientsRoutes.get(
    '/evolutions/departments',
    authorize(['patients:show']),
    authorizeAny(EVOLUTION_DEPARTMENT_CATALOG_PERMISSIONS),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    patientClinicalEvolutionsController.listDepartments,
);
patientsRoutes.get(
    '/evolutions/grants',
    authorize(['clinical-evolutions:grants-manage']),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateQueryMiddleware(listClinicalEvolutionGrantsQuerySchema),
    patientClinicalEvolutionsController.listGrants,
);
patientsRoutes.post(
    '/evolutions/grants',
    authorize(['clinical-evolutions:grants-manage']),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createClinicalEvolutionGrantSchema),
    patientClinicalEvolutionsController.createGrant,
);
patientsRoutes.delete(
    '/evolutions/grants/:grantId',
    authorize(['clinical-evolutions:grants-manage']),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(grantIdParamSchema),
    patientClinicalEvolutionsController.revokeGrant,
);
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
patientsRoutes.get(
    '/:id/evolutions',
    authorize(['patients:show']),
    authorizeAny(EVOLUTION_VIEW_PERMISSIONS),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientClinicalEvolutionsListQuerySchema),
    patientClinicalEvolutionsController.list,
);
patientsRoutes.get(
    '/:id/evolutions/:evolutionId',
    authorize(['patients:show']),
    authorizeAny(EVOLUTION_VIEW_PERMISSIONS),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.show,
);
patientsRoutes.post(
    '/:id/evolutions',
    authorize(['patients:show']),
    authorize(['clinical-evolutions:create']),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.create,
);
patientsRoutes.patch(
    '/:id/evolutions/:evolutionId',
    authorize(['patients:show']),
    authorizeAny(EVOLUTION_VIEW_PERMISSIONS),
    authorizeAny(EVOLUTION_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    validateDataMiddleware(updatePatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.update,
);
patientsRoutes.delete(
    '/:id/evolutions/:evolutionId',
    authorize(['patients:show']),
    authorizeAny(EVOLUTION_VIEW_PERMISSIONS),
    authorizeAny(EVOLUTION_DELETE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.delete,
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

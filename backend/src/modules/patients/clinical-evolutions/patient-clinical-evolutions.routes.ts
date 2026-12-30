import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { createClinicalEvolutionGrantSchema, grantIdParamSchema, listClinicalEvolutionGrantsQuerySchema } from '../grants/patient-clinical-evolution-grants.schemas';
import { patientClinicalEvolutionsController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { improveClinicalEvolutionTextSchema } from './clinical-evolution-text-improvement.schemas';
import {
    createPatientClinicalEvolutionSchema,
    patientClinicalEvolutionParamsSchema,
    patientClinicalEvolutionsListQuerySchema,
    patientClinicalEvolutionsPrintQuerySchema,
    updatePatientClinicalEvolutionSchema,
} from './patient-clinical-evolutions.schemas';

const EVOLUTION_UPDATE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE, PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL];
const EVOLUTION_DELETE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE, PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE_ALL];
const EVOLUTION_AI_IMPROVE_PERMISSIONS = [
    PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE,
    PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE,
    PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL,
];

export const patientClinicalEvolutionsStaticRoutes = Router();

patientClinicalEvolutionsStaticRoutes.get(
    '/evolutions/departments',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    patientClinicalEvolutionsController.listDepartments,
);
patientClinicalEvolutionsStaticRoutes.get(
    '/evolutions/improve-text/limit',
    authorizeAny(EVOLUTION_AI_IMPROVE_PERMISSIONS),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    patientClinicalEvolutionsController.getImprovementLimit,
);
patientClinicalEvolutionsStaticRoutes.get(
    '/evolutions/grants',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateQueryMiddleware(listClinicalEvolutionGrantsQuerySchema),
    patientClinicalEvolutionsController.listGrants,
);
patientClinicalEvolutionsStaticRoutes.post(
    '/evolutions/grants',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createClinicalEvolutionGrantSchema),
    patientClinicalEvolutionsController.createGrant,
);
patientClinicalEvolutionsStaticRoutes.delete(
    '/evolutions/grants/:grantId',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(grantIdParamSchema),
    patientClinicalEvolutionsController.revokeGrant,
);

export const patientClinicalEvolutionsRoutes = Router();

patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientClinicalEvolutionsListQuerySchema),
    patientClinicalEvolutionsController.list,
);
patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions/authors',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalEvolutionsController.listAuthors,
);
patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions/print',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientClinicalEvolutionsPrintQuerySchema),
    patientClinicalEvolutionsController.printByAuthor,
);
patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions/attendance-status',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE]),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalEvolutionsController.attendanceStatus,
);
patientClinicalEvolutionsRoutes.post(
    '/:id/evolutions/improve-text',
    authorizeAny(EVOLUTION_AI_IMPROVE_PERMISSIONS),
    patientsLimiters.improveEvolutionTextUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(improveClinicalEvolutionTextSchema),
    patientClinicalEvolutionsController.improveText,
);
patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions/:evolutionId/print',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.printOne,
);
patientClinicalEvolutionsRoutes.get(
    '/:id/evolutions/:evolutionId',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.show,
);
patientClinicalEvolutionsRoutes.post(
    '/:id/evolutions',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.create,
);
patientClinicalEvolutionsRoutes.patch(
    '/:id/evolutions/:evolutionId',
    authorizeAny(EVOLUTION_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    validateDataMiddleware(updatePatientClinicalEvolutionSchema),
    patientClinicalEvolutionsController.update,
);
patientClinicalEvolutionsRoutes.delete(
    '/:id/evolutions/:evolutionId',
    authorizeAny(EVOLUTION_DELETE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.delete,
);

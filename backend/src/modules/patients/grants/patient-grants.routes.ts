import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { Router } from 'express';
import { patientAccessGrantsController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { createPatientAccessGrantSchema, listPatientAccessGrantsQuerySchema, patientAccessGrantIdParamSchema } from './patient-access-grants.schemas';

export const patientGrantsRoutes = Router();

patientGrantsRoutes.get(
    '/access-grants',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(listPatientAccessGrantsQuerySchema),
    patientAccessGrantsController.list,
);
patientGrantsRoutes.post(
    '/access-grants',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createPatientAccessGrantSchema),
    patientAccessGrantsController.create,
);
patientGrantsRoutes.delete(
    '/access-grants/:grantId',
    authorize([PERMISSIONS.PATIENTS_GRANTS_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientAccessGrantIdParamSchema),
    patientAccessGrantsController.revoke,
);

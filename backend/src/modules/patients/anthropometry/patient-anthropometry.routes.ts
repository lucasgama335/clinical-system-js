import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientAnthropometryController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { createPatientAnthropometrySchema, patientAnthropometryParamsSchema, updatePatientAnthropometrySchema } from './patient-anthropometry.schemas';

export const patientAnthropometryRoutes = Router();

patientAnthropometryRoutes.get(
    '/:id/anthropometry',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientAnthropometryController.list,
);
patientAnthropometryRoutes.get(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    patientAnthropometryController.show,
);
patientAnthropometryRoutes.post(
    '/:id/anthropometry',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientAnthropometrySchema),
    patientAnthropometryController.create,
);
patientAnthropometryRoutes.patch(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    validateDataMiddleware(updatePatientAnthropometrySchema),
    patientAnthropometryController.update,
);
patientAnthropometryRoutes.delete(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    patientAnthropometryController.delete,
);

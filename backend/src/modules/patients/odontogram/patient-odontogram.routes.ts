import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientOdontogramController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { createPatientOdontogramSchema, patientOdontogramParamsSchema, updatePatientOdontogramSchema } from './patient-odontogram.schemas';

export const patientOdontogramRoutes = Router();

patientOdontogramRoutes.get(
    '/:id/odontograms',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientOdontogramController.list,
);
patientOdontogramRoutes.get(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    patientOdontogramController.show,
);
patientOdontogramRoutes.post(
    '/:id/odontograms',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientOdontogramSchema),
    patientOdontogramController.create,
);
patientOdontogramRoutes.patch(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    validateDataMiddleware(updatePatientOdontogramSchema),
    patientOdontogramController.update,
);
patientOdontogramRoutes.delete(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    patientOdontogramController.delete,
);

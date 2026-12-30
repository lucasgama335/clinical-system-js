import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientFilesController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { createPatientFileSchema, patientFileParamsSchema, patientFilesListQuerySchema } from './patient-files.schemas';

export const patientFilesRoutes = Router();

patientFilesRoutes.get(
    '/:id/files',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW]),
    patientsLimiters.readPatientFilesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientFilesListQuerySchema),
    patientFilesController.list,
);
patientFilesRoutes.post(
    '/:id/files',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_UPLOAD]),
    patientsLimiters.writePatientFilesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientFileSchema),
    patientFilesController.create,
);
patientFilesRoutes.delete(
    '/:id/files/:fileId',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_DELETE]),
    patientsLimiters.writePatientFilesUser.middleware,
    validateParamsMiddleware(patientFileParamsSchema),
    patientFilesController.delete,
);

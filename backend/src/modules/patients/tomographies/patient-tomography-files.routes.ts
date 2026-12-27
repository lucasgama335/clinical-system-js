import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { Router } from 'express';
import { patientsLimiters } from '../patients.limiters';
import { patientTomographiesController } from '../patients.composition';
import { patientTomographyInstanceParamsSchema } from './patient-tomographies.schemas';

export const patientTomographyFilesRoutes = Router();

patientTomographyFilesRoutes.get(
    '/:id/tomographies/:tomographyId/instances/:instanceId/file',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographyFilesUser.middleware,
    validateParamsMiddleware(patientTomographyInstanceParamsSchema),
    patientTomographiesController.instanceFile,
);

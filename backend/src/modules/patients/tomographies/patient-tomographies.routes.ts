import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientTomographiesController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import {
    createPatientTomographyImportSchema,
    patientTomographiesListQuerySchema,
    patientTomographyImportParamsSchema,
    patientTomographyImportsListQuerySchema,
    patientTomographyParamsSchema,
    updatePatientTomographyAnnotationsSchema,
    updatePatientTomographySchema,
} from './patient-tomographies.schemas';

export const patientTomographiesRoutes = Router();

patientTomographiesRoutes.get(
    '/:id/tomographies',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTomographiesListQuerySchema),
    patientTomographiesController.list,
);
patientTomographiesRoutes.get(
    '/:id/tomographies/imports',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTomographyImportsListQuerySchema),
    patientTomographiesController.listImports,
);
patientTomographiesRoutes.post(
    '/:id/tomographies/imports',
    authorize([PERMISSIONS.TOMOGRAPHIES_UPLOAD]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientTomographyImportSchema),
    patientTomographiesController.createImport,
);
patientTomographiesRoutes.put(
    '/:id/tomographies/imports/:importId/content',
    authorize([PERMISSIONS.TOMOGRAPHIES_UPLOAD]),
    patientsLimiters.writeTomographiesUser.middleware,
    (req, _res, next) => {
        req.setTimeout(10 * 60 * 1000);
        next();
    },
    validateParamsMiddleware(patientTomographyImportParamsSchema),
    patientTomographiesController.putImportContent,
);
patientTomographiesRoutes.post(
    '/:id/tomographies/imports/:importId/complete',
    authorize([PERMISSIONS.TOMOGRAPHIES_UPLOAD]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyImportParamsSchema),
    patientTomographiesController.completeImport,
);
patientTomographiesRoutes.get(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    patientTomographiesController.show,
);
patientTomographiesRoutes.patch(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_EDIT]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    validateDataMiddleware(updatePatientTomographySchema),
    patientTomographiesController.update,
);
patientTomographiesRoutes.put(
    '/:id/tomographies/:tomographyId/annotations',
    authorize([PERMISSIONS.TOMOGRAPHIES_EDIT]),
    patientsLimiters.writeTomographyAnnotationsUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    validateDataMiddleware(updatePatientTomographyAnnotationsSchema),
    patientTomographiesController.saveAnnotations,
);
patientTomographiesRoutes.delete(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_DELETE]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    patientTomographiesController.delete,
);

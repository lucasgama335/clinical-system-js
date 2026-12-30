import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientDocumentsController } from '../patients.composition';
import { patientsLimiters } from '../patients.limiters';
import { prescriptionMedicationsController } from '../prescription-medications/prescription-medications.composition';
import {
    prescriptionMedicationsListQuerySchema,
    savePrescriptionMedicationSchema,
    updatePrescriptionMedicationSchema,
} from '../prescription-medications/prescription-medications.schemas';
import {
    createPatientDocumentSchema,
    patientDocumentParamsSchema,
    patientDocumentsListQuerySchema,
    updatePatientDocumentSchema,
} from './patient-documents.schemas';

const MEDICAL_RECORD_UPDATE_PERMISSIONS = [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE];

export const prescriptionMedicationsRoutes = Router();

prescriptionMedicationsRoutes.get(
    '/prescription-medications',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(prescriptionMedicationsListQuerySchema),
    prescriptionMedicationsController.list,
);
prescriptionMedicationsRoutes.post(
    '/prescription-medications',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(savePrescriptionMedicationSchema),
    prescriptionMedicationsController.create,
);
prescriptionMedicationsRoutes.put(
    '/prescription-medications/:id',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updatePrescriptionMedicationSchema),
    prescriptionMedicationsController.update,
);
prescriptionMedicationsRoutes.delete(
    '/prescription-medications/:id',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    prescriptionMedicationsController.delete,
);

export const patientDocumentsRoutes = Router();

patientDocumentsRoutes.get(
    '/:id/documents',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientDocumentsListQuerySchema),
    patientDocumentsController.list,
);
patientDocumentsRoutes.get(
    '/:id/documents/:documentId/print',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.printOne,
);
patientDocumentsRoutes.get(
    '/:id/documents/:documentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.show,
);
patientDocumentsRoutes.post(
    '/:id/documents',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientDocumentSchema),
    patientDocumentsController.create,
);
patientDocumentsRoutes.patch(
    '/:id/documents/:documentId',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    validateDataMiddleware(updatePatientDocumentSchema),
    patientDocumentsController.update,
);
patientDocumentsRoutes.delete(
    '/:id/documents/:documentId',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.delete,
);

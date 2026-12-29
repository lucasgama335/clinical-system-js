import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { createPatientAnthropometrySchema, patientAnthropometryParamsSchema, updatePatientAnthropometrySchema } from './anthropometry/patient-anthropometry.schemas';
import {
    createPatientClinicalEvolutionSchema,
    patientClinicalEvolutionParamsSchema,
    patientClinicalEvolutionsListQuerySchema,
    patientClinicalEvolutionsPrintQuerySchema,
    updatePatientClinicalEvolutionSchema,
} from './clinical-evolutions/patient-clinical-evolutions.schemas';
import { improveClinicalEvolutionTextSchema } from './clinical-evolutions/clinical-evolution-text-improvement.schemas';
import { upsertPatientClinicalProfileSchema } from './clinical-profile/patient-clinical-profile.schemas';
import { createPatientDocumentSchema, patientDocumentParamsSchema, patientDocumentsListQuerySchema, updatePatientDocumentSchema } from './documents/patient-documents.schemas';
import {
    createPatientBudgetSchema,
    patientBudgetParamsSchema,
    rejectPatientBudgetSchema,
    savePatientBudgetContractSchema,
    updatePatientBudgetSchema,
} from './budgets/patient-budgets.schemas';
import {
    budgetContractTemplatesController,
    patientBudgetsController,
} from './budgets/patient-budgets.composition';
import {
    budgetContractTemplatesListQuerySchema,
    createBudgetContractTemplateSchema,
    updateBudgetContractTemplateSchema,
} from './budgets/budget-contract-templates.schemas';
import { createPatientFileSchema, patientFileParamsSchema, patientFilesListQuerySchema } from './files/patient-files.schemas';
import { prescriptionMedicationsController } from './prescription-medications/prescription-medications.composition';
import {
    prescriptionMedicationsListQuerySchema,
    savePrescriptionMedicationSchema,
    updatePrescriptionMedicationSchema,
} from './prescription-medications/prescription-medications.schemas';
import { createPatientAccessGrantSchema, listPatientAccessGrantsQuerySchema, patientAccessGrantIdParamSchema } from './grants/patient-access-grants.schemas';
import { createClinicalEvolutionGrantSchema, grantIdParamSchema, listClinicalEvolutionGrantsQuerySchema } from './grants/patient-clinical-evolution-grants.schemas';
import { createPatientOdontogramSchema, patientOdontogramParamsSchema, updatePatientOdontogramSchema } from './odontogram/patient-odontogram.schemas';
import {
    createPatientTomographyImportSchema,
    patientTomographiesListQuerySchema,
    patientTomographyImportParamsSchema,
    patientTomographyImportsListQuerySchema,
    patientTomographyParamsSchema,
    updatePatientTomographyAnnotationsSchema,
    updatePatientTomographySchema,
} from './tomographies/patient-tomographies.schemas';
import {
    patientAccessGrantsController,
    patientAnthropometryController,
    patientClinicalEvolutionsController,
    patientClinicalProfileController,
    patientDocumentsController,
    patientFilesController,
    patientOdontogramController,
    patientTomographiesController,
    patientsController,
    patientTimelineController,
} from './patients.composition';
import { documentSignaturesRoutes } from '@/modules/document-signatures/document-signatures.routes';
import { patientsLimiters } from './patients.limiters';
import { createPatientSchema, patientsListQuerySchema, setPatientAvatarSchema, updatePatientSchema } from './registration/patients.schemas';
import { patientTimelineListQuerySchema } from './timeline/patient-timeline.schemas';

const EVOLUTION_UPDATE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE, PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL];
const EVOLUTION_DELETE_PERMISSIONS = [PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE, PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE_ALL];
const EVOLUTION_AI_IMPROVE_PERMISSIONS = [
    PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE,
    PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE,
    PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL,
];
const BUDGET_ACCESS_PERMISSIONS = [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.BUDGETS_MANAGE_ALL];
const BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS = [
    PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_SHOW,
    PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE,
];
const MEDICAL_RECORD_UPDATE_PERMISSIONS = [PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE];

export const patientsRoutes = Router();

patientsRoutes.use(documentSignaturesRoutes);

patientsRoutes.get('/access', patientsLimiters.readListUser.middleware, patientsController.access);
patientsRoutes.get('/communication-consent-policy', patientsLimiters.readDetailUser.middleware, patientsController.communicationConsentPolicy);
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
patientsRoutes.get(
    '/budget-contract-templates',
    authorizeAny(BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(budgetContractTemplatesListQuerySchema),
    budgetContractTemplatesController.list,
);
patientsRoutes.get(
    '/budget-contract-templates/:id',
    authorizeAny(BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS),
    patientsLimiters.readDetailUser.middleware,
    validateParamsMiddleware(idParamSchema),
    budgetContractTemplatesController.show,
);
patientsRoutes.post(
    '/budget-contract-templates',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createBudgetContractTemplateSchema),
    budgetContractTemplatesController.create,
);
patientsRoutes.put(
    '/budget-contract-templates/:id',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateBudgetContractTemplateSchema),
    budgetContractTemplatesController.update,
);
patientsRoutes.delete(
    '/budget-contract-templates/:id',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    budgetContractTemplatesController.delete,
);
patientsRoutes.get(
    '/prescription-medications',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(prescriptionMedicationsListQuerySchema),
    prescriptionMedicationsController.list,
);
patientsRoutes.post(
    '/prescription-medications',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(savePrescriptionMedicationSchema),
    prescriptionMedicationsController.create,
);
patientsRoutes.put(
    '/prescription-medications/:id',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updatePrescriptionMedicationSchema),
    prescriptionMedicationsController.update,
);
patientsRoutes.delete(
    '/prescription-medications/:id',
    authorize(MEDICAL_RECORD_UPDATE_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    prescriptionMedicationsController.delete,
);
patientsRoutes.get('/', patientsLimiters.readListUser.middleware, validateQueryMiddleware(patientsListQuerySchema), patientsController.list);
patientsRoutes.get('/evolutions/departments', patientsLimiters.readClinicalEvolutionsUser.middleware, patientClinicalEvolutionsController.listDepartments);
patientsRoutes.get(
    '/evolutions/improve-text/limit',
    authorizeAny(EVOLUTION_AI_IMPROVE_PERMISSIONS),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    patientClinicalEvolutionsController.getImprovementLimit,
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
patientsRoutes.put(
    '/:id/avatar',
    authorize([PERMISSIONS.PATIENTS_UPDATE]),
    patientsLimiters.updateAvatarUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(setPatientAvatarSchema),
    patientsController.setAvatar,
);
patientsRoutes.delete(
    '/:id/avatar',
    authorize([PERMISSIONS.PATIENTS_UPDATE]),
    patientsLimiters.updateAvatarUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientsController.removeAvatar,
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
    '/:id/evolutions/authors',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalEvolutionsController.listAuthors,
);
patientsRoutes.get(
    '/:id/evolutions/print',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientClinicalEvolutionsPrintQuerySchema),
    patientClinicalEvolutionsController.printByAuthor,
);
patientsRoutes.get(
    '/:id/evolutions/attendance-status',
    authorize([PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE]),
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientClinicalEvolutionsController.attendanceStatus,
);
patientsRoutes.post(
    '/:id/evolutions/improve-text',
    authorizeAny(EVOLUTION_AI_IMPROVE_PERMISSIONS),
    patientsLimiters.improveEvolutionTextUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(improveClinicalEvolutionTextSchema),
    patientClinicalEvolutionsController.improveText,
);
patientsRoutes.get(
    '/:id/evolutions/:evolutionId/print',
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(patientClinicalEvolutionParamsSchema),
    patientClinicalEvolutionsController.printOne,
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
patientsRoutes.get(
    '/:id/files',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW]),
    patientsLimiters.readPatientFilesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientFilesListQuerySchema),
    patientFilesController.list,
);
patientsRoutes.post(
    '/:id/files',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_UPLOAD]),
    patientsLimiters.writePatientFilesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientFileSchema),
    patientFilesController.create,
);
patientsRoutes.delete(
    '/:id/files/:fileId',
    authorize([PERMISSIONS.PATIENT_FILES_SHOW, PERMISSIONS.PATIENT_FILES_DELETE]),
    patientsLimiters.writePatientFilesUser.middleware,
    validateParamsMiddleware(patientFileParamsSchema),
    patientFilesController.delete,
);
patientsRoutes.get(
    '/:id/documents',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientDocumentsListQuerySchema),
    patientDocumentsController.list,
);
patientsRoutes.get(
    '/:id/documents/:documentId/print',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.printOne,
);
patientsRoutes.get(
    '/:id/documents/:documentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.show,
);
patientsRoutes.post(
    '/:id/documents',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientDocumentSchema),
    patientDocumentsController.create,
);
patientsRoutes.patch(
    '/:id/documents/:documentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    validateDataMiddleware(updatePatientDocumentSchema),
    patientDocumentsController.update,
);
patientsRoutes.delete(
    '/:id/documents/:documentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientDocumentParamsSchema),
    patientDocumentsController.delete,
);
patientsRoutes.get(
    '/:id/budgets',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientBudgetsController.list,
);
patientsRoutes.post(
    '/:id/budgets',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientBudgetSchema),
    patientBudgetsController.create,
);
patientsRoutes.get(
    '/:id/budgets/:budgetId/contract',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.getContract,
);
patientsRoutes.put(
    '/:id/budgets/:budgetId/contract',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(savePatientBudgetContractSchema),
    patientBudgetsController.saveContract,
);
patientsRoutes.post(
    '/:id/budgets/:budgetId/duplicate',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.duplicate,
);
patientsRoutes.post(
    '/:id/budgets/:budgetId/approve',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.approve,
);
patientsRoutes.post(
    '/:id/budgets/:budgetId/dental-followup',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    authorize([PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.sendToDentalFollowup,
);
patientsRoutes.post(
    '/:id/budgets/:budgetId/reject',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(rejectPatientBudgetSchema),
    patientBudgetsController.reject,
);
patientsRoutes.post(
    '/:id/budgets/:budgetId/restore',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.restore,
);
patientsRoutes.get(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.show,
);
patientsRoutes.patch(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(updatePatientBudgetSchema),
    patientBudgetsController.update,
);
patientsRoutes.delete(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.delete,
);
patientsRoutes.get(
    '/:id/odontograms',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientOdontogramController.list,
);
patientsRoutes.get(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    patientOdontogramController.show,
);
patientsRoutes.post(
    '/:id/odontograms',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientOdontogramSchema),
    patientOdontogramController.create,
);
patientsRoutes.patch(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    validateDataMiddleware(updatePatientOdontogramSchema),
    patientOdontogramController.update,
);
patientsRoutes.delete(
    '/:id/odontograms/:odontogramId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientOdontogramParamsSchema),
    patientOdontogramController.delete,
);
patientsRoutes.get(
    '/:id/anthropometry',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientAnthropometryController.list,
);
patientsRoutes.get(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW]),
    patientsLimiters.readClinicalProfileUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    patientAnthropometryController.show,
);
patientsRoutes.post(
    '/:id/anthropometry',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientAnthropometrySchema),
    patientAnthropometryController.create,
);
patientsRoutes.patch(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    validateDataMiddleware(updatePatientAnthropometrySchema),
    patientAnthropometryController.update,
);
patientsRoutes.delete(
    '/:id/anthropometry/:assessmentId',
    authorize([PERMISSIONS.MEDICAL_RECORDS_SHOW, PERMISSIONS.MEDICAL_RECORDS_UPDATE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientAnthropometryParamsSchema),
    patientAnthropometryController.delete,
);
patientsRoutes.get(
    '/:id/tomographies',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTomographiesListQuerySchema),
    patientTomographiesController.list,
);
patientsRoutes.get(
    '/:id/tomographies/imports',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateQueryMiddleware(patientTomographyImportsListQuerySchema),
    patientTomographiesController.listImports,
);
patientsRoutes.post(
    '/:id/tomographies/imports',
    authorize([PERMISSIONS.TOMOGRAPHIES_UPLOAD]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientTomographyImportSchema),
    patientTomographiesController.createImport,
);
patientsRoutes.put(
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
patientsRoutes.post(
    '/:id/tomographies/imports/:importId/complete',
    authorize([PERMISSIONS.TOMOGRAPHIES_UPLOAD]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyImportParamsSchema),
    patientTomographiesController.completeImport,
);
patientsRoutes.get(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_SHOW]),
    patientsLimiters.readTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    patientTomographiesController.show,
);
patientsRoutes.patch(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_EDIT]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    validateDataMiddleware(updatePatientTomographySchema),
    patientTomographiesController.update,
);
patientsRoutes.put(
    '/:id/tomographies/:tomographyId/annotations',
    authorize([PERMISSIONS.TOMOGRAPHIES_EDIT]),
    patientsLimiters.writeTomographyAnnotationsUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    validateDataMiddleware(updatePatientTomographyAnnotationsSchema),
    patientTomographiesController.saveAnnotations,
);
patientsRoutes.delete(
    '/:id/tomographies/:tomographyId',
    authorize([PERMISSIONS.TOMOGRAPHIES_DELETE]),
    patientsLimiters.writeTomographiesUser.middleware,
    validateParamsMiddleware(patientTomographyParamsSchema),
    patientTomographiesController.delete,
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

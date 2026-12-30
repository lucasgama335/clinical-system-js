import { authorize } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { documentSignaturesRoutes } from '@/modules/document-signatures/document-signatures.routes';
import { Router } from 'express';
import { patientAnthropometryRoutes } from './anthropometry/patient-anthropometry.routes';
import { budgetContractTemplatesRoutes, patientBudgetsRoutes } from './budgets/patient-budgets.routes';
import { patientClinicalEvolutionsRoutes, patientClinicalEvolutionsStaticRoutes } from './clinical-evolutions/patient-clinical-evolutions.routes';
import { upsertPatientClinicalProfileSchema } from './clinical-profile/patient-clinical-profile.schemas';
import { patientDocumentsRoutes, prescriptionMedicationsRoutes } from './documents/patient-documents.routes';
import { patientFilesRoutes } from './files/patient-files.routes';
import { patientGrantsRoutes } from './grants/patient-grants.routes';
import { patientOdontogramRoutes } from './odontogram/patient-odontogram.routes';
import { patientClinicalProfileController, patientsController, patientTimelineController } from './patients.composition';
import { patientsLimiters } from './patients.limiters';
import { createPatientSchema, patientsListQuerySchema, setPatientAvatarSchema, updatePatientSchema } from './registration/patients.schemas';
import { patientTimelineListQuerySchema } from './timeline/patient-timeline.schemas';
import { patientTomographiesRoutes } from './tomographies/patient-tomographies.routes';

export const patientsRoutes = Router();

patientsRoutes.use(documentSignaturesRoutes);

// Rotas estáticas precisam ser registradas antes das rotas parametrizadas `/:id`.
patientsRoutes.get('/access', patientsLimiters.readListUser.middleware, patientsController.access);
patientsRoutes.get('/communication-consent-policy', patientsLimiters.readDetailUser.middleware, patientsController.communicationConsentPolicy);
patientsRoutes.use(patientGrantsRoutes);
patientsRoutes.use(budgetContractTemplatesRoutes);
patientsRoutes.use(prescriptionMedicationsRoutes);
patientsRoutes.get('/', patientsLimiters.readListUser.middleware, validateQueryMiddleware(patientsListQuerySchema), patientsController.list);
patientsRoutes.use(patientClinicalEvolutionsStaticRoutes);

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

patientsRoutes.use(patientClinicalEvolutionsRoutes);
patientsRoutes.use(patientFilesRoutes);
patientsRoutes.use(patientDocumentsRoutes);
patientsRoutes.use(patientBudgetsRoutes);
patientsRoutes.use(patientOdontogramRoutes);
patientsRoutes.use(patientAnthropometryRoutes);
patientsRoutes.use(patientTomographiesRoutes);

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

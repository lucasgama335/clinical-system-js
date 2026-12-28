import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { Router } from 'express';
import { patientsLimiters } from '@/modules/patients/patients.limiters';
import {
    createDocumentSignatureSchema,
    documentSignatureBudgetContractParamsSchema,
    documentSignatureDocumentParamsSchema,
    documentSignatureEvolutionParamsSchema,
    uploadDocumentSignatureSchema,
} from './document-signatures.schemas';
import { documentSignaturesController } from './document-signatures.composition';

const DOCUMENT_SIGNATURE_BASE = '/:id/documents/:documentId/signature';
const EVOLUTION_SIGNATURE_BASE = '/:id/evolutions/:evolutionId/signature';
const BUDGET_CONTRACT_SIGNATURE_BASE = '/:id/budgets/:budgetId/contract/signature';

export const documentSignaturesRoutes = Router();

documentSignaturesRoutes.post(
    DOCUMENT_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    validateDataMiddleware(createDocumentSignatureSchema),
    documentSignaturesController.createForDocument,
);
documentSignaturesRoutes.post(
    `${DOCUMENT_SIGNATURE_BASE}/upload`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    validateDataMiddleware(uploadDocumentSignatureSchema),
    documentSignaturesController.uploadForDocument,
);
documentSignaturesRoutes.get(
    DOCUMENT_SIGNATURE_BASE,
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    documentSignaturesController.getForDocument,
);
documentSignaturesRoutes.post(
    `${DOCUMENT_SIGNATURE_BASE}/resend`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    documentSignaturesController.resendForDocument,
);
documentSignaturesRoutes.post(
    `${DOCUMENT_SIGNATURE_BASE}/sync`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    documentSignaturesController.syncForDocument,
);
documentSignaturesRoutes.delete(
    DOCUMENT_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureDocumentParamsSchema),
    documentSignaturesController.cancelForDocument,
);

documentSignaturesRoutes.post(
    EVOLUTION_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    validateDataMiddleware(createDocumentSignatureSchema),
    documentSignaturesController.createForEvolution,
);
documentSignaturesRoutes.post(
    `${EVOLUTION_SIGNATURE_BASE}/upload`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    validateDataMiddleware(uploadDocumentSignatureSchema),
    documentSignaturesController.uploadForEvolution,
);
documentSignaturesRoutes.get(
    EVOLUTION_SIGNATURE_BASE,
    patientsLimiters.readClinicalEvolutionsUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    documentSignaturesController.getForEvolution,
);
documentSignaturesRoutes.post(
    `${EVOLUTION_SIGNATURE_BASE}/resend`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    documentSignaturesController.resendForEvolution,
);
documentSignaturesRoutes.post(
    `${EVOLUTION_SIGNATURE_BASE}/sync`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    documentSignaturesController.syncForEvolution,
);
documentSignaturesRoutes.delete(
    EVOLUTION_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureEvolutionParamsSchema),
    documentSignaturesController.cancelForEvolution,
);

documentSignaturesRoutes.post(
    BUDGET_CONTRACT_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    documentSignaturesController.createForBudgetContract,
);
documentSignaturesRoutes.post(
    `${BUDGET_CONTRACT_SIGNATURE_BASE}/upload`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    validateDataMiddleware(uploadDocumentSignatureSchema),
    documentSignaturesController.uploadForBudgetContract,
);
documentSignaturesRoutes.get(
    BUDGET_CONTRACT_SIGNATURE_BASE,
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    documentSignaturesController.getForBudgetContract,
);
documentSignaturesRoutes.post(
    `${BUDGET_CONTRACT_SIGNATURE_BASE}/resend`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    documentSignaturesController.resendForBudgetContract,
);
documentSignaturesRoutes.post(
    `${BUDGET_CONTRACT_SIGNATURE_BASE}/sync`,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    documentSignaturesController.syncForBudgetContract,
);
documentSignaturesRoutes.delete(
    BUDGET_CONTRACT_SIGNATURE_BASE,
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(documentSignatureBudgetContractParamsSchema),
    documentSignaturesController.cancelForBudgetContract,
);

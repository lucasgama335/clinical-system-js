import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { patientsLimiters } from '../patients.limiters';
import { budgetContractTemplatesController, patientBudgetsController } from './patient-budgets.composition';
import {
    budgetContractTemplatesListQuerySchema,
    createBudgetContractTemplateSchema,
    updateBudgetContractTemplateSchema,
} from './budget-contract-templates.schemas';
import {
    createPatientBudgetSchema,
    patientBudgetParamsSchema,
    rejectPatientBudgetSchema,
    savePatientBudgetContractSchema,
    updatePatientBudgetSchema,
} from './patient-budgets.schemas';

const BUDGET_ACCESS_PERMISSIONS = [PERMISSIONS.BUDGETS_SHOW, PERMISSIONS.BUDGETS_MANAGE, PERMISSIONS.BUDGETS_MANAGE_ALL];
const BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS = [
    PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_SHOW,
    PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE,
];

export const budgetContractTemplatesRoutes = Router();

budgetContractTemplatesRoutes.get(
    '/budget-contract-templates',
    authorizeAny(BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS),
    patientsLimiters.readListUser.middleware,
    validateQueryMiddleware(budgetContractTemplatesListQuerySchema),
    budgetContractTemplatesController.list,
);
budgetContractTemplatesRoutes.get(
    '/budget-contract-templates/:id',
    authorizeAny(BUDGET_CONTRACT_TEMPLATE_VIEW_PERMISSIONS),
    patientsLimiters.readDetailUser.middleware,
    validateParamsMiddleware(idParamSchema),
    budgetContractTemplatesController.show,
);
budgetContractTemplatesRoutes.post(
    '/budget-contract-templates',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateDataMiddleware(createBudgetContractTemplateSchema),
    budgetContractTemplatesController.create,
);
budgetContractTemplatesRoutes.put(
    '/budget-contract-templates/:id',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateBudgetContractTemplateSchema),
    budgetContractTemplatesController.update,
);
budgetContractTemplatesRoutes.delete(
    '/budget-contract-templates/:id',
    authorize([PERMISSIONS.BUDGET_CONTRACT_TEMPLATES_MANAGE]),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    budgetContractTemplatesController.delete,
);

export const patientBudgetsRoutes = Router();

patientBudgetsRoutes.get(
    '/:id/budgets',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(idParamSchema),
    patientBudgetsController.list,
);
patientBudgetsRoutes.post(
    '/:id/budgets',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(createPatientBudgetSchema),
    patientBudgetsController.create,
);
patientBudgetsRoutes.get(
    '/:id/budgets/:budgetId/contract',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.getContract,
);
patientBudgetsRoutes.put(
    '/:id/budgets/:budgetId/contract',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(savePatientBudgetContractSchema),
    patientBudgetsController.saveContract,
);
patientBudgetsRoutes.post(
    '/:id/budgets/:budgetId/duplicate',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.duplicate,
);
patientBudgetsRoutes.post(
    '/:id/budgets/:budgetId/approve',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.approve,
);
patientBudgetsRoutes.post(
    '/:id/budgets/:budgetId/dental-followup',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    authorize([PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE]),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.sendToDentalFollowup,
);
patientBudgetsRoutes.post(
    '/:id/budgets/:budgetId/reject',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(rejectPatientBudgetSchema),
    patientBudgetsController.reject,
);
patientBudgetsRoutes.post(
    '/:id/budgets/:budgetId/restore',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.restore,
);
patientBudgetsRoutes.get(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.readDocumentsUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.show,
);
patientBudgetsRoutes.patch(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.writeUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    validateDataMiddleware(updatePatientBudgetSchema),
    patientBudgetsController.update,
);
patientBudgetsRoutes.delete(
    '/:id/budgets/:budgetId',
    authorizeAny(BUDGET_ACCESS_PERMISSIONS),
    patientsLimiters.deleteUser.middleware,
    validateParamsMiddleware(patientBudgetParamsSchema),
    patientBudgetsController.delete,
);

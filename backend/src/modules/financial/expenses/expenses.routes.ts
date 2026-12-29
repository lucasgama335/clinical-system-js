import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { z } from 'zod';
import { financialLimiters } from '../financial.limiters';
import { expensesController } from './expenses.composition';
import {
    addExpensePaymentSchema,
    cancelFinancialExpenseSchema,
    cashFlowSummaryQuerySchema,
    createExpenseCategorySchema,
    createFinancialExpenseSchema,
    createFinancialPartnerSchema,
    createRecurringExpenseSchema,
    expenseCategoriesListQuerySchema,
    financialExpensesListQuerySchema,
    financialPartnersListQuerySchema,
    generateRecurringExpenseSchema,
    partnerOptionsQuerySchema,
    recurringExpensesListQuerySchema,
    updateExpenseCategorySchema,
    updateFinancialExpenseSchema,
    updateFinancialPartnerSchema,
    updateRecurringExpenseSchema,
} from './expenses.schemas';

export const expensesRoutes = Router();

const MANAGE_PERMISSIONS = [PERMISSIONS.FINANCIAL_EXPENSES_MANAGE];
const READ_OR_MANAGE_PERMISSIONS = [PERMISSIONS.FINANCIAL_EXPENSES_SHOW, PERMISSIONS.FINANCIAL_EXPENSES_MANAGE];

const expensePaymentParamsSchema = z.object({
    id: z.uuid('O ID da despesa informado não é um UUID válido.'),
    paymentId: z.uuid('O ID do pagamento informado não é um UUID válido.'),
});

// Parceiros financeiros (clientes e fornecedores)
expensesRoutes.get(
    '/partners/options',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(partnerOptionsQuerySchema),
    expensesController.partnerOptions,
);
expensesRoutes.get(
    '/partners',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(financialPartnersListQuerySchema),
    expensesController.listPartners,
);
expensesRoutes.get(
    '/partners/:id',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.showPartner,
);
expensesRoutes.post(
    '/partners',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createFinancialPartnerSchema),
    expensesController.createPartner,
);
expensesRoutes.patch(
    '/partners/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateFinancialPartnerSchema),
    expensesController.updatePartner,
);
expensesRoutes.delete(
    '/partners/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.deletePartner,
);

// Categorias de despesa
expensesRoutes.get('/expense-categories/options', authorizeAny(READ_OR_MANAGE_PERMISSIONS), financialLimiters.readUser.middleware, expensesController.categoryOptions);
expensesRoutes.get(
    '/expense-categories',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(expenseCategoriesListQuerySchema),
    expensesController.listCategories,
);
expensesRoutes.get(
    '/expense-categories/:id',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.showCategory,
);
expensesRoutes.post(
    '/expense-categories',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createExpenseCategorySchema),
    expensesController.createCategory,
);
expensesRoutes.patch(
    '/expense-categories/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateExpenseCategorySchema),
    expensesController.updateCategory,
);
expensesRoutes.delete(
    '/expense-categories/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.deleteCategory,
);

// Despesas, pagamentos e fluxo de caixa
expensesRoutes.get('/expenses/options', authorizeAny(READ_OR_MANAGE_PERMISSIONS), financialLimiters.readUser.middleware, expensesController.expenseOptions);
expensesRoutes.get(
    '/expenses',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(financialExpensesListQuerySchema),
    expensesController.listExpenses,
);
expensesRoutes.get(
    '/expenses/:id',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.showExpense,
);
expensesRoutes.post(
    '/expenses',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createFinancialExpenseSchema),
    expensesController.createExpense,
);
expensesRoutes.patch(
    '/expenses/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateFinancialExpenseSchema),
    expensesController.updateExpense,
);
expensesRoutes.delete(
    '/expenses/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.deleteExpense,
);
expensesRoutes.post(
    '/expenses/:id/payments',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(addExpensePaymentSchema),
    expensesController.addExpensePayment,
);
expensesRoutes.delete(
    '/expenses/:id/payments/:paymentId',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(expensePaymentParamsSchema),
    expensesController.removeExpensePayment,
);
expensesRoutes.post(
    '/expenses/:id/cancel',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(cancelFinancialExpenseSchema),
    expensesController.cancelExpense,
);
expensesRoutes.get(
    '/cash-flow/summary',
    authorizeAny([...READ_OR_MANAGE_PERMISSIONS, PERMISSIONS.FINANCIAL_SHOW_ALL]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(cashFlowSummaryQuerySchema),
    expensesController.cashFlowSummary,
);

// Despesas recorrentes
expensesRoutes.get(
    '/recurring-expenses',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(recurringExpensesListQuerySchema),
    expensesController.listRecurring,
);
expensesRoutes.get(
    '/recurring-expenses/:id',
    authorizeAny(READ_OR_MANAGE_PERMISSIONS),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.showRecurring,
);
expensesRoutes.post(
    '/recurring-expenses',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createRecurringExpenseSchema),
    expensesController.createRecurring,
);
expensesRoutes.patch(
    '/recurring-expenses/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateRecurringExpenseSchema),
    expensesController.updateRecurring,
);
expensesRoutes.delete(
    '/recurring-expenses/:id',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    expensesController.deleteRecurring,
);
expensesRoutes.post(
    '/recurring-expenses/:id/generate',
    authorize(MANAGE_PERMISSIONS),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(generateRecurringExpenseSchema),
    expensesController.generateRecurring,
);

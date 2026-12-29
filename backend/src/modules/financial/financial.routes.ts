import { authorize, authorizeAny } from '@/common/composition-root';
import { PERMISSIONS } from '@/common/constants/permissions';
import { validateDataMiddleware } from '@/common/http/middlewares/validate-data-middleware';
import { validateParamsMiddleware } from '@/common/http/middlewares/validate-params-middleware';
import { validateQueryMiddleware } from '@/common/http/middlewares/validate-query-middleware';
import { idParamSchema } from '@/common/schemas/common.schemas';
import { Router } from 'express';
import { expensesRoutes } from './expenses/expenses.routes';
import { financialOrdersController, financialSettingsController, professionalPayoutsController } from './financial.composition';
import {
    createProfessionalPayoutSchema,
    payoutStatementQuerySchema,
    professionalPayoutsListQuerySchema,
    reopenProfessionalPayoutSchema,
} from './schemas/professional-payouts.schemas';
import { financialLimiters } from './financial.limiters';
import {
    addFinancialOrderPaymentsSchema,
    appointmentIdParamSchema,
    createFinancialOrderSchema,
    financialOrdersListQuerySchema,
    setAppointmentServicesSchema,
    updateFinancialOrderSchema,
} from './schemas/financial-orders.schemas';
import {
    clinicalServiceOptionsQuerySchema,
    clinicalServicesListQuerySchema,
    createClinicalServiceSchema,
    createPaymentMethodSchema,
    paymentMethodsListQuerySchema,
    professionalCommissionsListQuerySchema,
    professionalIdParamSchema,
    updateClinicalServiceSchema,
    updatePaymentMethodSchema,
    upsertProfessionalCommissionSchema,
} from './schemas/financial-settings.schemas';

export const financialRoutes = Router();

// Catálogo de Serviços Clínicos
financialRoutes.get(
    '/services/options',
    authorizeAny([
        PERMISSIONS.SERVICES_SHOW,
        PERMISSIONS.SERVICES_SHOW_ALL,
        PERMISSIONS.SERVICES_MANAGE,
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.APPOINTMENTS_CREATE,
        PERMISSIONS.APPOINTMENTS_UPDATE,
        PERMISSIONS.BUDGETS_SHOW,
        PERMISSIONS.BUDGETS_MANAGE,
        PERMISSIONS.BUDGETS_MANAGE_ALL,
    ]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(clinicalServiceOptionsQuerySchema),
    financialSettingsController.listServiceOptions,
);

financialRoutes.get(
    '/services',
    authorizeAny([
        PERMISSIONS.SERVICES_SHOW,
        PERMISSIONS.SERVICES_SHOW_ALL,
        PERMISSIONS.SERVICES_MANAGE,
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.APPOINTMENTS_CREATE,
        PERMISSIONS.APPOINTMENTS_UPDATE,
        PERMISSIONS.BUDGETS_SHOW,
        PERMISSIONS.BUDGETS_MANAGE,
        PERMISSIONS.BUDGETS_MANAGE_ALL,
    ]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(clinicalServicesListQuerySchema),
    financialSettingsController.listServices,
);

financialRoutes.get(
    '/services/departments',
    authorizeAny([
        PERMISSIONS.SERVICES_SHOW,
        PERMISSIONS.SERVICES_MANAGE,
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_UPDATE,
        PERMISSIONS.FINANCIAL_SHOW,
        PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
    ]),
    financialLimiters.readUser.middleware,
    financialSettingsController.listServiceDepartments,
);

financialRoutes.get(
    '/services/professionals',
    authorizeAny([
        PERMISSIONS.SERVICES_SHOW,
        PERMISSIONS.SERVICES_MANAGE,
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.BUDGETS_SHOW,
        PERMISSIONS.BUDGETS_MANAGE,
        PERMISSIONS.BUDGETS_MANAGE_ALL,
    ]),
    financialLimiters.readUser.middleware,
    financialSettingsController.listLinkableProfessionals,
);

financialRoutes.post(
    '/services',
    authorize([PERMISSIONS.SERVICES_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createClinicalServiceSchema),
    financialSettingsController.createService,
);

financialRoutes.patch(
    '/services/:id',
    authorize([PERMISSIONS.SERVICES_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateClinicalServiceSchema),
    financialSettingsController.updateService,
);

financialRoutes.delete(
    '/services/:id',
    authorize([PERMISSIONS.SERVICES_MANAGE]),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    financialSettingsController.deleteService,
);

// Meios de Pagamento e Taxas por Parcela
financialRoutes.get(
    '/payment-methods',
    authorizeAny([
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_UPDATE,
        PERMISSIONS.FINANCIAL_SHOW,
        PERMISSIONS.APPOINTMENTS_CREATE,
        PERMISSIONS.APPOINTMENTS_UPDATE,
    ]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(paymentMethodsListQuerySchema),
    financialSettingsController.listPaymentMethods,
);

financialRoutes.post(
    '/payment-methods',
    authorize([PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createPaymentMethodSchema),
    financialSettingsController.createPaymentMethod,
);

financialRoutes.patch(
    '/payment-methods/:id',
    authorize([PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updatePaymentMethodSchema),
    financialSettingsController.updatePaymentMethod,
);

financialRoutes.delete(
    '/payment-methods/:id',
    authorize([PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    financialSettingsController.deletePaymentMethod,
);

// Regras de Repasse por Profissional
financialRoutes.get(
    '/commissions',
    authorizeAny([PERMISSIONS.FINANCIAL_SETTINGS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(professionalCommissionsListQuerySchema),
    financialSettingsController.listCommissions,
);

financialRoutes.put(
    '/commissions/:professionalId',
    authorize([PERMISSIONS.FINANCIAL_SETTINGS_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(professionalIdParamSchema),
    validateDataMiddleware(upsertProfessionalCommissionSchema),
    financialSettingsController.upsertCommission,
);

// Contexto de Checkout e Serviços do Agendamento
financialRoutes.get(
    '/checkout-context',
    authorizeAny([
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_UPDATE,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_SETTINGS_MANAGE,
        PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
    ]),
    financialLimiters.readUser.middleware,
    financialOrdersController.getCheckoutContext,
);

financialRoutes.get(
    '/appointments/:appointmentId/summary',
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(appointmentIdParamSchema),
    financialOrdersController.getAppointmentSummary,
);

financialRoutes.put(
    '/appointments/:appointmentId/services',
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(appointmentIdParamSchema),
    validateDataMiddleware(setAppointmentServicesSchema),
    financialOrdersController.setAppointmentServices,
);

// Comandas / Lançamentos Financeiros
financialRoutes.get(
    '/orders',
    authorizeAny([PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(financialOrdersListQuerySchema),
    financialOrdersController.listOrders,
);

financialRoutes.get(
    '/orders/:id',
    authorizeAny([PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    financialOrdersController.showOrder,
);

financialRoutes.post(
    '/orders',
    authorize([PERMISSIONS.FINANCIAL_CREATE]),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createFinancialOrderSchema),
    financialOrdersController.createOrder,
);

financialRoutes.post(
    '/orders/:id/payments',
    authorizeAny([PERMISSIONS.FINANCIAL_CREATE, PERMISSIONS.FINANCIAL_UPDATE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(addFinancialOrderPaymentsSchema),
    financialOrdersController.addOrderPayments,
);

financialRoutes.patch(
    '/orders/:id',
    authorize([PERMISSIONS.FINANCIAL_UPDATE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(updateFinancialOrderSchema),
    financialOrdersController.updateOrder,
);

financialRoutes.delete(
    '/orders/:id',
    authorize([PERMISSIONS.FINANCIAL_DELETE]),
    financialLimiters.deleteUser.middleware,
    validateParamsMiddleware(idParamSchema),
    financialOrdersController.deleteOrder,
);

// Repasses de Profissionais (Extrato, Fechamento e Estorno de Lotes)
financialRoutes.get(
    '/payouts/statement',
    authorizeAny([PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(payoutStatementQuerySchema),
    professionalPayoutsController.getStatement,
);

financialRoutes.get(
    '/payouts',
    authorizeAny([PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateQueryMiddleware(professionalPayoutsListQuerySchema),
    professionalPayoutsController.list,
);

financialRoutes.get(
    '/payouts/:id',
    authorizeAny([PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE, PERMISSIONS.FINANCIAL_SHOW_ALL, PERMISSIONS.FINANCIAL_SHOW]),
    financialLimiters.readUser.middleware,
    validateParamsMiddleware(idParamSchema),
    professionalPayoutsController.show,
);

financialRoutes.post(
    '/payouts',
    authorize([PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateDataMiddleware(createProfessionalPayoutSchema),
    professionalPayoutsController.create,
);

financialRoutes.post(
    '/payouts/:id/reopen',
    authorize([PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE]),
    financialLimiters.writeUser.middleware,
    validateParamsMiddleware(idParamSchema),
    validateDataMiddleware(reopenProfessionalPayoutSchema),
    professionalPayoutsController.reopen,
);

// Despesas, parceiros, categorias, recorrências e fluxo de caixa
financialRoutes.use('/', expensesRoutes);

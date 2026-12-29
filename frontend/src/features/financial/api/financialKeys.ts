import type {
    ClinicalServiceOptionsQueryParams,
    ClinicalServicesListQueryParams,
    FinancialOrdersListQueryParams,
    PaymentMethodsListQueryParams,
    PayoutStatementQueryParams,
    ProfessionalCommissionsListQueryParams,
    ProfessionalPayoutsListQueryParams,
} from '../types';

export const financialKeys = {
    all: ['financial'] as const,
    services: () => [...financialKeys.all, 'services'] as const,
    servicesList: (params: ClinicalServicesListQueryParams) =>
        [...financialKeys.services(), 'list', params] as const,
    serviceOptions: (params: ClinicalServiceOptionsQueryParams) =>
        [...financialKeys.services(), 'options', params] as const,
    serviceDepartments: () => [...financialKeys.services(), 'departments'] as const,
    linkableProfessionals: () => [...financialKeys.services(), 'professionals'] as const,
    paymentMethods: () => [...financialKeys.all, 'payment-methods'] as const,
    paymentMethodsList: (params?: boolean | PaymentMethodsListQueryParams) =>
        [...financialKeys.paymentMethods(), 'list', params ?? 'all'] as const,
    commissions: () => [...financialKeys.all, 'commissions'] as const,
    commissionsList: (params: ProfessionalCommissionsListQueryParams) =>
        [...financialKeys.commissions(), 'list', params] as const,
    checkoutContext: () => [...financialKeys.all, 'checkout-context'] as const,
    appointmentSummaries: () => [...financialKeys.all, 'appointment-summary'] as const,
    appointmentSummary: (appointmentId: string) =>
        [...financialKeys.appointmentSummaries(), appointmentId] as const,
    orders: () => [...financialKeys.all, 'orders'] as const,
    ordersList: (params: FinancialOrdersListQueryParams) =>
        [...financialKeys.orders(), 'list', params] as const,
    orderDetail: (orderId: string) => [...financialKeys.orders(), orderId] as const,
    payouts: () => [...financialKeys.all, 'payouts'] as const,
    payoutStatement: (params: PayoutStatementQueryParams) =>
        [...financialKeys.payouts(), 'statement', params] as const,
    payoutsList: (params: ProfessionalPayoutsListQueryParams) =>
        [...financialKeys.payouts(), 'list', params] as const,
    payoutDetail: (payoutId: string) => [...financialKeys.payouts(), payoutId] as const,
};

export type ClinicalServiceCategory = 'consultation' | 'exam' | 'procedure' | 'session';
export type ClinicalServiceType =
    | 'medicina'
    | 'enfermagem'
    | 'psicologia'
    | 'nutricao'
    | 'fisioterapia'
    | 'farmacia'
    | 'fonoaudiologia'
    | 'biomedicina'
    | 'educacao_fisica'
    | 'servico_social'
    | 'biologia'
    | 'medicina_veterinaria'
    | 'radiologia'
    | 'quimica'
    | 'odontologia'
    | 'outro';
export type FinancialPricingMode = 'cash' | 'installment';
export type CommissionBase = 'net' | 'gross';
export type FinancialBillingType = 'private' | 'insurance';
export type FinancialOrderStatus = 'pending' | 'partial' | 'paid' | 'cancelled';
export type ProfessionalPayoutStatus = 'paid' | 'cancelled';

export interface ApiScopedLinkItem {
    id: string;
    name: string;
}

export interface ApiLinkableProfessional {
    id: string;
    name: string;
    departments: ApiScopedLinkItem[];
}

export interface ApiClinicalService {
    id: string;
    name: string;
    category: ClinicalServiceCategory;
    serviceType: ClinicalServiceType | null;
    departmentId: string | null;
    departmentName: string | null;
    departments: ApiScopedLinkItem[];
    professionals: ApiScopedLinkItem[];
    cashPriceCents: number;
    installmentPriceCents: number;
    defaultMaterialCostCents: number;
    isActive: boolean;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ClinicalServicesListQueryParams {
    page?: number;
    limit?: number;
    search?: string;
    category?: ClinicalServiceCategory;
    serviceType?: ClinicalServiceType;
    departmentId?: string;
    professionalId?: string;
    forProfessionalId?: string;
    forDepartmentId?: string;
    isActive?: boolean;
}

export interface ClinicalServiceOptionsQueryParams {
    page?: number;
    limit?: number;
    search?: string;
    category?: ClinicalServiceCategory;
    serviceType?: ClinicalServiceType;
    forProfessionalId?: string;
    forDepartmentId?: string;
}

export interface CreateClinicalServicePayload {
    name: string;
    category: ClinicalServiceCategory;
    serviceType?: ClinicalServiceType | null;
    departmentId?: string | null;
    departmentIds?: string[];
    professionalIds?: string[];
    cashPriceCents: number;
    installmentPriceCents: number;
    defaultMaterialCostCents?: number;
    isActive?: boolean;
    notes?: string | null;
}

export interface UpdateClinicalServicePayload {
    name?: string;
    category?: ClinicalServiceCategory;
    serviceType?: ClinicalServiceType | null;
    departmentId?: string | null;
    departmentIds?: string[];
    professionalIds?: string[];
    cashPriceCents?: number;
    installmentPriceCents?: number;
    defaultMaterialCostCents?: number;
    isActive?: boolean;
    notes?: string | null;
    expectedUpdatedAt?: string;
}

export interface ApiPaymentMethodFee {
    installments: number;
    feeBps: number;
}

export interface PaymentMethodsListQueryParams {
    isActive?: boolean;
    forProfessionalId?: string;
    forDepartmentId?: string;
}

export interface ApiPaymentMethod {
    id: string;
    name: string;
    pricingMode: FinancialPricingMode;
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
    isActive: boolean;
    fees: ApiPaymentMethodFee[];
    departments: ApiScopedLinkItem[];
    professionals: ApiScopedLinkItem[];
    createdAt: string;
    updatedAt: string;
}

export interface CreatePaymentMethodPayload {
    name: string;
    pricingMode: FinancialPricingMode;
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
    isActive?: boolean;
    fees?: ApiPaymentMethodFee[];
    departmentIds?: string[];
    professionalIds?: string[];
}

export interface UpdatePaymentMethodPayload {
    name?: string;
    pricingMode?: FinancialPricingMode;
    supportsInstallments?: boolean;
    maxInstallments?: number;
    defaultFeeBps?: number;
    isActive?: boolean;
    fees?: ApiPaymentMethodFee[];
    departmentIds?: string[];
    professionalIds?: string[];
    expectedUpdatedAt?: string;
}

export interface ProfessionalCommissionsListQueryParams {
    page?: number;
    limit?: number;
    search?: string;
}

export interface ApiProfessionalCommission {
    professional: {
        id: string;
        name: string;
        email: string;
        isActive: boolean;
        professionalCouncilType: string | null;
        professionalCouncilState: string | null;
        professionalCouncilNumber: string | null;
        departments: { id: string; name: string }[];
    };
    rule: {
        id: string;
        defaultPercentageBps: number;
        commissionBase: CommissionBase;
        updatedAt: string;
    } | null;
    serviceExceptions: {
        id: string;
        serviceId: string;
        serviceName: string;
        serviceCategory: ClinicalServiceCategory;
        percentageBps: number;
    }[];
}

export interface UpsertProfessionalCommissionPayload {
    defaultPercentageBps: number;
    commissionBase: CommissionBase;
    serviceExceptions: {
        serviceId: string;
        percentageBps: number;
    }[];
}

export interface ApiAppointmentService {
    id: string;
    appointmentId: string;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string | null;
    professionalName: string | null;
    quantity: number;
    cashPriceCents: number;
    installmentPriceCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    createdAt: string;
}

export interface SetAppointmentServiceItemPayload {
    serviceId: string;
    professionalId?: string | null;
    quantity: number;
    materialCostCents?: number;
    materialCostNotes?: string | null;
}

export interface PlannedServiceDraft {
    rowKey: string;
    serviceId: string;
    serviceName: string;
    category: ClinicalServiceCategory;
    quantity: number;
    cashPriceCents: number;
    installmentPriceCents: number;
    materialCostCents: number;
}

export interface ApiFinancialOrderItem {
    id: string;
    orderId: string;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string | null;
    professionalName: string;
    quantity: number;
    unitPriceCents: number;
    allocatedDiscountCents: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    netAmountCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
    payoutId: string | null;
}

export interface ApiFinancialPayment {
    id: string;
    orderId: string;
    paymentMethodId: string | null;
    paymentMethodName: string;
    installments: number;
    grossAmountCents: number;
    feeBps: number;
    feeCents: number;
    netAmountCents: number;
    paidAt: string;
    createdById: string | null;
    createdAt: string;
}

export interface ApiFinancialOrder {
    id: string;
    patientId: string | null;
    patientName: string;
    appointmentId: string | null;
    billingType: FinancialBillingType;
    pricingMode: FinancialPricingMode;
    status: FinancialOrderStatus;
    subtotalCents: number;
    discountCents: number;
    grossTotalCents: number;
    totalPaidCents: number;
    totalFeeCents: number;
    totalMaterialCostCents: number;
    netTotalCents: number;
    notes: string | null;
    occurredAt: string;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
    items: ApiFinancialOrderItem[];
    payments: ApiFinancialPayment[];
}

export interface ApiAppointmentFinancialSummary {
    services: ApiAppointmentService[];
    order: ApiFinancialOrder | null;
}

export interface ApiCheckoutProfessionalOption {
    id: string;
    name: string;
    subtitle: string | null;
    departmentIds: string[];
    defaultPercentageBps: number;
    commissionBase: CommissionBase;
    serviceExceptions: {
        serviceId: string;
        percentageBps: number;
    }[];
}

export interface CreateFinancialOrderPayload {
    appointmentId?: string | null;
    patientId?: string | null;
    patientName?: string | null;
    billingType?: FinancialBillingType;
    pricingMode?: FinancialPricingMode;
    discountCents?: number;
    occurredAt?: string;
    notes?: string | null;
    settleZeroOrder?: boolean;
    items: {
        serviceId?: string | null;
        serviceName?: string;
        category?: ClinicalServiceCategory;
        professionalId: string;
        quantity: number;
        unitPriceCents?: number;
        materialCostCents?: number;
        materialCostNotes?: string | null;
    }[];
    payments: {
        paymentMethodId: string;
        installments: number;
        grossAmountCents: number;
        paidAt?: string;
    }[];
}

export interface AddFinancialOrderPaymentsPayload {
    payments: {
        paymentMethodId: string;
        installments: number;
        grossAmountCents: number;
        paidAt?: string;
    }[];
    pricingMode?: FinancialPricingMode;
    expectedUpdatedAt?: string;
}

export interface UpdateFinancialOrderPayload {
    billingType?: FinancialBillingType;
    pricingMode?: FinancialPricingMode;
    discountCents?: number;
    occurredAt?: string;
    notes?: string | null;
    items?: CreateFinancialOrderPayload['items'];
    payments?: CreateFinancialOrderPayload['payments'];
    expectedUpdatedAt?: string;
}

export interface FinancialOrdersListQueryParams {
    page?: number;
    limit?: number;
    search?: string;
    status?: FinancialOrderStatus;
    billingType?: FinancialBillingType;
    professionalId?: string;
    departmentIds?: string[];
    paymentMethodId?: string;
    startDate?: string;
    endDate?: string;
}

export interface ApiFinancialOrdersKpiSummary {
    scope: 'all' | 'own';
    ordersCount: number;
    paidOrdersCount: number;
    grossBilledCents: number;
    receivedPaidCents: number;
    pendingBalanceCents: number;
    totalFeeCents: number;
    totalMaterialCostCents: number;
    professionalCommissionCents: number;
    clinicNetCents: number;
}

export interface ApiFinancialOrdersListResponse {
    orders: ApiFinancialOrder[];
    summary: ApiFinancialOrdersKpiSummary;
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface ApiPayoutStatementLineItem {
    itemId: string;
    orderId: string;
    occurredAt: string;
    patientName: string;
    billingType: FinancialBillingType;
    orderStatus: FinancialOrderStatus;
    serviceName: string;
    category: ClinicalServiceCategory;
    quantity: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    netAmountCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
    payoutId: string | null;
}

export interface ApiProfessionalPayoutStatementEntry {
    professional: {
        id: string;
        name: string;
        email: string;
        professionalCouncilType: string | null;
        professionalCouncilState: string | null;
        professionalCouncilNumber: string | null;
    };
    eligible: {
        itemsCount: number;
        grossTotalCents: number;
        feeTotalCents: number;
        materialCostTotalCents: number;
        commissionBaseTotalCents: number;
        professionalTotalCents: number;
        clinicTotalCents: number;
        items: ApiPayoutStatementLineItem[];
    };
    awaitingSettlement: {
        itemsCount: number;
        grossTotalCents: number;
        estimatedProfessionalTotalCents: number;
        items: ApiPayoutStatementLineItem[];
    };
    paidOut: {
        itemsCount: number;
        professionalTotalCents: number;
        items: ApiPayoutStatementLineItem[];
    };
}

export interface ApiPayoutStatementResponse {
    scope: 'all' | 'own';
    totals: {
        eligibleProfessionalCents: number;
        awaitingProfessionalCents: number;
        paidOutProfessionalCents: number;
        eligibleItemsCount: number;
    };
    professionals: ApiProfessionalPayoutStatementEntry[];
}

export interface ApiProfessionalPayoutItemSnapshot {
    itemId: string;
    orderId: string;
    occurredAt: string;
    patientName: string;
    serviceName: string;
    category: ClinicalServiceCategory;
    quantity: number;
    grossAmountCents: number;
    allocatedFeeCents: number;
    materialCostCents: number;
    materialCostNotes: string | null;
    commissionBase: CommissionBase;
    commissionBaseAmountCents: number;
    professionalPercentageBps: number;
    professionalAmountCents: number;
    clinicAmountCents: number;
}

export interface ApiProfessionalPayout {
    id: string;
    professionalId: string;
    professionalName: string;
    periodStart: string;
    periodEnd: string;
    itemsCount: number;
    grossTotalCents: number;
    feeTotalCents: number;
    materialCostTotalCents: number;
    netTotalCents: number;
    professionalTotalCents: number;
    clinicTotalCents: number;
    status: ProfessionalPayoutStatus;
    paidAt: string;
    notes: string | null;
    cancelledAt: string | null;
    cancelledById: string | null;
    cancellationReason: string | null;
    createdById: string | null;
    createdAt: string;
}

export interface ApiProfessionalPayoutDetail extends ApiProfessionalPayout {
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
    itemsSnapshot: ApiProfessionalPayoutItemSnapshot[];
}

export interface PayoutStatementQueryParams {
    professionalId?: string;
    departmentIds?: string[];
    startDate?: string;
    endDate?: string;
}

export interface ProfessionalPayoutsListQueryParams {
    page?: number;
    limit?: number;
    professionalId?: string;
    departmentIds?: string[];
    status?: ProfessionalPayoutStatus;
    startDate?: string;
    endDate?: string;
}

export interface CreateProfessionalPayoutPayload {
    professionalId: string;
    periodStart: string;
    periodEnd: string;
    itemIds?: string[];
    paidAt?: string;
    notes?: string | null;
}

export interface ReopenProfessionalPayoutPayload {
    reason: string;
}

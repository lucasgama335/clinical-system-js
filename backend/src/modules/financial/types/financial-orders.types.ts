import type { ClinicalServiceCategory, CommissionBase, FinancialBillingType, FinancialOrderStatus, FinancialPricingMode } from '@/database/schemas/financial.schema';

export type { FinancialBillingType, FinancialOrderStatus };

export interface AppointmentServiceView {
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
    createdAt: Date;
}

export interface SetAppointmentServiceItemInput {
    serviceId: string;
    professionalId?: string | null;
    quantity: number;
    materialCostCents?: number;
    materialCostNotes?: string | null;
}

export interface PersistAppointmentServiceItem {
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
}

export interface FinancialOrderItemView {
    id: string;
    orderId: string;
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string | null;
    professionalName: string;
    departmentId: string | null;
    departmentName: string | null;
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

export interface FinancialPaymentView {
    id: string;
    orderId: string;
    paymentMethodId: string | null;
    paymentMethodName: string;
    installments: number;
    grossAmountCents: number;
    feeBps: number;
    feeCents: number;
    netAmountCents: number;
    paidAt: Date;
    createdById: string | null;
    createdAt: Date;
}

export interface FinancialOrderView {
    id: string;
    patientId: string | null;
    patientName: string;
    appointmentId: string | null;
    budgetId?: string | null;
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
    occurredAt: Date;
    createdById: string | null;
    updatedById: string | null;
    createdAt: Date;
    updatedAt: Date;
    items: FinancialOrderItemView[];
    payments: FinancialPaymentView[];
}

export interface AppointmentFinancialSummaryView {
    services: AppointmentServiceView[];
    order: FinancialOrderView | null;
}

export interface CheckoutProfessionalOption {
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

export interface FinancialOrderItemInput {
    serviceId?: string | null;
    serviceName?: string;
    category?: ClinicalServiceCategory;
    professionalId: string;
    quantity: number;
    unitPriceCents?: number;
    materialCostCents?: number;
    materialCostNotes?: string | null;
}

export interface FinancialOrderPaymentInput {
    paymentMethodId: string;
    installments: number;
    grossAmountCents: number;
    paidAt?: Date;
}

export interface CreateFinancialOrderInput {
    appointmentId?: string | null;
    patientId?: string | null;
    patientName?: string | null;
    billingType?: FinancialBillingType;
    pricingMode?: FinancialPricingMode;
    discountCents?: number;
    occurredAt?: Date;
    notes?: string | null;
    departmentId?: string | null;
    settleZeroOrder?: boolean;
    items: FinancialOrderItemInput[];
    payments: FinancialOrderPaymentInput[];
}

export interface AddFinancialOrderPaymentsInput {
    payments: FinancialOrderPaymentInput[];
    pricingMode?: FinancialPricingMode;
    expectedUpdatedAt?: string;
}

export interface UpdateFinancialOrderInput {
    billingType?: FinancialBillingType;
    pricingMode?: FinancialPricingMode;
    discountCents?: number;
    occurredAt?: Date;
    notes?: string | null;
    departmentId?: string | null;
    items?: FinancialOrderItemInput[];
    payments?: FinancialOrderPaymentInput[];
    expectedUpdatedAt?: string;
}

export interface FinancialOrdersListFilters {
    page: number;
    limit: number;
    search?: string;
    status?: FinancialOrderStatus;
    billingType?: FinancialBillingType;
    professionalId?: string;
    departmentIds?: string[];
    paymentMethodId?: string;
    startDate?: Date;
    endDate?: Date;
}

export interface FinancialOrdersKpiSummary {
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

export interface FinancialOrdersListResult {
    orders: FinancialOrderView[];
    summary: FinancialOrdersKpiSummary;
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

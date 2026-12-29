import type { ClinicalServiceCategory, ClinicalServiceType, CommissionBase, FinancialPricingMode } from '@/database/schemas/financial.schema';

export type { ClinicalServiceCategory, ClinicalServiceType, CommissionBase, FinancialPricingMode };

export interface ScopedLinkItem {
    id: string;
    name: string;
}

export interface LinkableProfessionalView {
    id: string;
    name: string;
    departments: ScopedLinkItem[];
}

export interface ClinicalServiceView {
    id: string;
    name: string;
    category: ClinicalServiceCategory;
    serviceType: ClinicalServiceType | null;
    departmentId: string | null;
    departmentName: string | null;
    departments: ScopedLinkItem[];
    professionals: ScopedLinkItem[];
    cashPriceCents: number;
    installmentPriceCents: number;
    defaultMaterialCostCents: number;
    isActive: boolean;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface ClinicalServicesListFilters {
    page: number;
    limit: number;
    search?: string;
    category?: ClinicalServiceCategory;
    serviceType?: ClinicalServiceType;
    departmentId?: string;
    professionalId?: string;
    forProfessionalId?: string;
    forDepartmentId?: string;
    onlyUnlinked?: boolean;
    isActive?: boolean;
}

export interface ClinicalServicesListResult {
    services: ClinicalServiceView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface CreateClinicalServiceInput {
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

export interface UpdateClinicalServiceInput {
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

export interface PaymentMethodFeeItem {
    installments: number;
    feeBps: number;
}

export interface PaymentMethodsListFilters {
    isActive?: boolean;
    forProfessionalId?: string;
    forDepartmentId?: string;
}

export interface PaymentMethodView {
    id: string;
    name: string;
    pricingMode: FinancialPricingMode;
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
    isActive: boolean;
    fees: PaymentMethodFeeItem[];
    departments: ScopedLinkItem[];
    professionals: ScopedLinkItem[];
    createdAt: Date;
    updatedAt: Date;
}

export interface CreatePaymentMethodInput {
    name: string;
    pricingMode: FinancialPricingMode;
    supportsInstallments: boolean;
    maxInstallments: number;
    defaultFeeBps: number;
    isActive?: boolean;
    fees?: PaymentMethodFeeItem[];
    departmentIds?: string[];
    professionalIds?: string[];
}

export interface UpdatePaymentMethodInput {
    name?: string;
    pricingMode?: FinancialPricingMode;
    supportsInstallments?: boolean;
    maxInstallments?: number;
    defaultFeeBps?: number;
    isActive?: boolean;
    fees?: PaymentMethodFeeItem[];
    departmentIds?: string[];
    professionalIds?: string[];
    expectedUpdatedAt?: string;
}

export interface ProfessionalCommissionRuleView {
    id: string;
    defaultPercentageBps: number;
    commissionBase: CommissionBase;
    updatedAt: Date;
}

export interface ProfessionalServiceCommissionView {
    id: string;
    serviceId: string;
    serviceName: string;
    serviceCategory: ClinicalServiceCategory;
    percentageBps: number;
}

export interface ProfessionalCommissionSummaryView {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
    departments: { id: string; name: string }[];
}

export interface ProfessionalCommissionView {
    professional: ProfessionalCommissionSummaryView;
    rule: ProfessionalCommissionRuleView | null;
    serviceExceptions: ProfessionalServiceCommissionView[];
}

export interface ProfessionalCommissionsListFilters {
    page: number;
    limit: number;
    search?: string;
    professionalId?: string;
}

export interface ProfessionalCommissionsListResult {
    commissions: ProfessionalCommissionView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface UpsertProfessionalCommissionInput {
    defaultPercentageBps: number;
    commissionBase: CommissionBase;
    serviceExceptions: {
        serviceId: string;
        percentageBps: number;
    }[];
}

import type {
    ClinicalServiceCategory,
    CommissionBase,
    FinancialBillingType,
    FinancialOrderStatus,
    ProfessionalPayoutItemSnapshotJson,
    ProfessionalPayoutStatus,
} from '@/database/schemas/financial.schema';

export type { ProfessionalPayoutItemSnapshotJson, ProfessionalPayoutStatus };

export interface PayoutStatementLineItem {
    itemId: string;
    orderId: string;
    occurredAt: Date;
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

export interface ProfessionalPayoutStatementEntry {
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
        items: PayoutStatementLineItem[];
    };
    awaitingSettlement: {
        itemsCount: number;
        grossTotalCents: number;
        estimatedProfessionalTotalCents: number;
        items: PayoutStatementLineItem[];
    };
    paidOut: {
        itemsCount: number;
        professionalTotalCents: number;
        items: PayoutStatementLineItem[];
    };
}

export interface PayoutStatementResult {
    scope: 'all' | 'own';
    totals: {
        eligibleProfessionalCents: number;
        awaitingProfessionalCents: number;
        paidOutProfessionalCents: number;
        eligibleItemsCount: number;
    };
    professionals: ProfessionalPayoutStatementEntry[];
}

export interface ProfessionalPayoutView {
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
    paidAt: Date;
    notes: string | null;
    cancelledAt: Date | null;
    cancelledById: string | null;
    cancellationReason: string | null;
    createdById: string | null;
    createdAt: Date;
}

export interface ProfessionalPayoutDetailView extends ProfessionalPayoutView {
    professionalCouncilType: string | null;
    professionalCouncilState: string | null;
    professionalCouncilNumber: string | null;
    itemsSnapshot: ProfessionalPayoutItemSnapshotJson[];
}

export interface PayoutStatementFilters {
    professionalId?: string;
    departmentIds?: string[];
    startDate?: Date;
    endDate?: Date;
}

export interface ProfessionalPayoutsListFilters {
    page: number;
    limit: number;
    professionalId?: string;
    departmentIds?: string[];
    status?: ProfessionalPayoutStatus;
    startDate?: Date;
    endDate?: Date;
}

export interface ProfessionalPayoutsListResult {
    payouts: ProfessionalPayoutView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface CreateProfessionalPayoutInput {
    professionalId: string;
    periodStart: string;
    periodEnd: string;
    itemIds?: string[];
    paidAt?: Date;
    notes?: string | null;
}

export interface ReopenProfessionalPayoutInput {
    reason: string;
}

import type { ClinicalServiceCategory, FinancialBillingType } from '@/database/schema';
import type { TransactionClient } from '@/database';

export interface BudgetFinancialOrderItemInput {
    serviceId: string | null;
    serviceName: string;
    category: ClinicalServiceCategory;
    professionalId: string;
    unitPriceCents: number;
}

export interface CreateFinancialOrderFromBudgetInput {
    budgetId: string;
    patientId: string;
    patientName: string;
    billingType: FinancialBillingType;
    notes: string | null;
    occurredAt: Date;
    actorId: string;
    discountCents: number;
    items: BudgetFinancialOrderItemInput[];
}

export interface IBudgetFinancialOrderGateway {
    createFromBudget(tx: TransactionClient, input: CreateFinancialOrderFromBudgetInput): Promise<{ id: string }>;
    deleteForBudgetInTransaction(
        tx: TransactionClient,
        budgetId: string,
        actorId: string,
        options?: { force?: boolean },
    ): Promise<void>;
}

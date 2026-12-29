import type { TransactionClient } from '@/database';

export interface BudgetDentalFollowupItemInput {
    budgetItemId: string;
    serviceId: string;
    serviceName: string;
    professionalId: string;
    professionalName: string;
    toothCodes: string[];
    regions: string[];
}

export interface CreateDentalFollowupsFromBudgetInput {
    patientId: string;
    patientName: string;
    budgetId: string;
    budgetNumber: number;
    budgetDescription: string;
    financialOrderId: string | null;
    actorId: string;
    items: BudgetDentalFollowupItemInput[];
}

export interface IBudgetDentalFollowupGateway {
    createFromBudget(
        tx: TransactionClient,
        input: CreateDentalFollowupsFromBudgetInput,
    ): Promise<{ createdCount: number; existingCount: number }>;
}

import type { budgetContractTemplates } from '@/database/schema';

export type BudgetContractTemplateRow = typeof budgetContractTemplates.$inferSelect;

export interface BudgetContractTemplateSummaryView {
    id: string;
    name: string;
    title: string;
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    isDefault: boolean;
    createdAt: Date;
    updatedAt: Date;
}

export interface BudgetContractTemplateView extends BudgetContractTemplateSummaryView {
    content: BudgetContractTemplateRow['content'];
}

export interface BudgetContractTemplatesListFilters {
    page: number;
    limit: number;
    search?: string;
}

export interface BudgetContractTemplatesListResult {
    templates: BudgetContractTemplateSummaryView[];
    meta: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface UpsertBudgetContractTemplateInput {
    name: string;
    title: string;
    content: BudgetContractTemplateRow['content'];
    allowPatientSignature: boolean;
    allowProfessionalSignature: boolean;
    isDefault: boolean;
}

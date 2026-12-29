import type { expenseCategories, expensePayments, financialExpenses, financialPartners, recurringExpenses } from '@/database/schema';
import type { FinancialExpenseOrigin, FinancialExpenseStatus, FinancialPartnerKind, FinancialPersonType } from '@/database/schemas/expenses.schema';

export type { FinancialExpenseOrigin, FinancialExpenseStatus, FinancialPartnerKind, FinancialPersonType };

export type FinancialPartner = typeof financialPartners.$inferSelect;
export type ExpenseCategory = typeof expenseCategories.$inferSelect;
export type ExpensePayment = typeof expensePayments.$inferSelect;
export type RecurringExpense = typeof recurringExpenses.$inferSelect;
export type FinancialExpense = typeof financialExpenses.$inferSelect;

export interface RecurringExpenseView extends RecurringExpense {
    supplierName: string | null;
    categoryName: string;
}

export type ExpensePaymentView = ExpensePayment;

export interface FinancialExpenseView extends FinancialExpense {
    supplierName: string | null;
    categoryName: string;
    remainingCents: number;
    isOverdue: boolean;
    payments?: ExpensePaymentView[];
}

export interface PartnersListFilters {
    search?: string;
    kind?: FinancialPartnerKind;
    isActive?: boolean;
}

export interface PartnerOptionsFilters {
    kind?: 'client' | 'supplier' | 'all';
    search?: string;
}

export interface PartnerOption {
    id: string;
    name: string;
    kind: FinancialPartnerKind;
    document: string | null;
}

export interface CreatePartnerInput {
    kind?: FinancialPartnerKind;
    personType?: FinancialPersonType;
    name: string;
    document?: string | null;
    email?: string | null;
    phone?: string | null;
    notes?: string | null;
    isActive?: boolean;
}

export interface UpdatePartnerInput {
    kind?: FinancialPartnerKind;
    personType?: FinancialPersonType;
    name?: string;
    document?: string | null;
    email?: string | null;
    phone?: string | null;
    notes?: string | null;
    isActive?: boolean;
}

export interface CreateExpenseCategoryInput {
    name: string;
    description?: string | null;
    isActive?: boolean;
}

export interface UpdateExpenseCategoryInput {
    name?: string;
    description?: string | null;
    isActive?: boolean;
}

export interface CategoryOptionsFilters {
    search?: string;
    includeInactive?: boolean;
}

export type ExpenseStatusFilter = FinancialExpenseStatus | 'overdue' | 'open';

export interface FinancialExpensesListFilters {
    page: number;
    limit: number;
    search?: string;
    status?: ExpenseStatusFilter;
    supplierId?: string;
    categoryId?: string;
    professionalId?: string;
    departmentId?: string;
    origin?: FinancialExpenseOrigin;
    dueFrom?: string;
    dueTo?: string;
    orderBy?: 'due_asc' | 'due_desc' | 'created_desc';
}

export interface FinancialExpensesSummary {
    totalCount: number;
    totalAmountCents: number;
    openCount: number;
    openTotalCents: number;
    overdueCount: number;
    overdueTotalCents: number;
    paidTotalCents: number;
}

export interface FinancialExpensesListResult {
    expenses: FinancialExpenseView[];
    summary: FinancialExpensesSummary;
    total: number;
}

export interface CashFlowPeriod {
    startDate?: Date;
    endDate?: Date;
}

export interface CashFlowSummary {
    periodStart: string | null;
    periodEnd: string | null;
    incomeReceivedCents: number;
    expensesPaidCents: number;
    netResultCents: number;
    openPayablesCents: number;
    overduePayablesCents: number;
    activeRecurringMonthlyCents: number;
}

export interface CreateExpenseInput {
    description: string;
    supplierId?: string | null;
    categoryId: string;
    professionalId?: string | null;
    departmentId?: string | null;
    amountCents: number;
    dueDate: string;
    notes?: string | null;
    initialPayment?: {
        amountCents: number;
        paidAt: Date;
        paymentMethodId?: string | null;
        notes?: string | null;
    } | null;
}

export interface UpdateExpenseInput {
    description?: string;
    supplierId?: string | null;
    categoryId?: string;
    professionalId?: string | null;
    departmentId?: string | null;
    amountCents?: number;
    dueDate?: string;
    notes?: string | null;
}

export interface CreateExpenseDTO {
    description: string;
    supplierId: string | null;
    categoryId: string;
    professionalId: string | null;
    professionalName: string | null;
    departmentId: string | null;
    departmentName: string | null;
    amountCents: number;
    dueDate: string;
    notes: string | null;
    createdById: string;
}

export interface UpdateExpenseDTO {
    description?: string;
    supplierId?: string | null;
    categoryId?: string;
    professionalId?: string | null;
    professionalName?: string | null;
    departmentId?: string | null;
    departmentName?: string | null;
    amountCents?: number;
    paidTotalCents?: number;
    status?: FinancialExpenseStatus;
    dueDate?: string;
    notes?: string | null;
    updatedById: string;
}

export interface AddExpensePaymentInput {
    amountCents: number;
    paidAt: Date;
    paymentMethodId?: string | null;
    notes?: string | null;
}

export interface AddExpensePaymentDTO {
    expenseId: string;
    amountCents: number;
    paidAt: Date;
    paymentMethodId: string | null;
    paymentMethodName: string | null;
    notes: string | null;
    createdById: string;
}

export interface CancelExpenseDTO {
    cancelledById: string;
    cancellationReason: string | null;
    cancelledAt: Date;
}

export interface CreateRecurringExpenseInput {
    description: string;
    supplierId?: string | null;
    categoryId: string;
    professionalId?: string | null;
    departmentId?: string | null;
    amountCents: number;
    dayOfMonth: number;
    startDate: string;
    endDate?: string | null;
    isActive?: boolean;
    notes?: string | null;
}

export interface UpdateRecurringExpenseInput {
    description?: string;
    supplierId?: string | null;
    categoryId?: string;
    professionalId?: string | null;
    departmentId?: string | null;
    amountCents?: number;
    dayOfMonth?: number;
    startDate?: string;
    endDate?: string | null;
    isActive?: boolean;
    notes?: string | null;
}

export interface CreateRecurringExpenseDTO {
    description: string;
    supplierId: string | null;
    categoryId: string;
    professionalId: string | null;
    professionalName: string | null;
    departmentId: string | null;
    departmentName: string | null;
    amountCents: number;
    dayOfMonth: number;
    startDate: string;
    endDate: string | null;
    isActive: boolean;
    notes: string | null;
    createdById: string;
}

export interface UpdateRecurringExpenseDTO {
    description?: string;
    supplierId?: string | null;
    categoryId?: string;
    professionalId?: string | null;
    professionalName?: string | null;
    departmentId?: string | null;
    departmentName?: string | null;
    amountCents?: number;
    dayOfMonth?: number;
    startDate?: string;
    endDate?: string | null;
    isActive?: boolean;
    notes?: string | null;
    updatedById: string;
}

export interface RecurringExpensesListFilters {
    page: number;
    limit: number;
    search?: string;
    isActive?: boolean;
    supplierId?: string;
    categoryId?: string;
    professionalId?: string;
    departmentId?: string;
}

export interface RecurringGenerationResult {
    recurringExpenseId: string;
    competenceDate: string;
    dueDate: string;
    created: boolean;
    expenseId?: string;
}

export interface ExpenseOptions {
    departments: { id: string; name: string }[];
    professionals: { id: string; name: string }[];
    paymentMethods: { id: string; name: string }[];
}

export interface ReferencePerson {
    id: string;
    name: string;
    isActive: boolean;
}


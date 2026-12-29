import type { PaginationMeta } from '@/shared/types/pagination';

export type FinancialPartnerKind = 'client' | 'supplier' | 'both';
export type FinancialPersonType = 'individual' | 'company';
export type FinancialExpenseStatus = 'pending' | 'partial' | 'paid' | 'cancelled';
export type FinancialExpenseOrigin = 'one_off' | 'recurring';
export type FinancialExpenseStatusFilter = FinancialExpenseStatus | 'overdue' | 'open';

export interface ApiFinancialPartner {
    id: string;
    kind: FinancialPartnerKind;
    personType: FinancialPersonType;
    name: string;
    document: string | null;
    email: string | null;
    phone: string | null;
    notes: string | null;
    isActive: boolean;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ApiFinancialPartnerOption {
    id: string;
    name: string;
    kind: FinancialPartnerKind;
    document: string | null;
}

export interface ApiExpenseCategory {
    id: string;
    name: string;
    description: string | null;
    isActive: boolean;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ApiExpensePayment {
    id: string;
    expenseId: string;
    amountCents: number;
    paidAt: string;
    paymentMethodId: string | null;
    paymentMethodName: string | null;
    notes: string | null;
    createdById: string | null;
    createdAt: string;
}

export interface ApiFinancialExpense {
    id: string;
    description: string;
    supplierId: string | null;
    supplierName: string | null;
    categoryId: string;
    categoryName: string;
    professionalId: string | null;
    professionalName: string | null;
    departmentId: string | null;
    departmentName: string | null;
    amountCents: number;
    paidTotalCents: number;
    remainingCents: number;
    status: FinancialExpenseStatus;
    isOverdue: boolean;
    origin: FinancialExpenseOrigin;
    dueDate: string;
    competenceDate: string | null;
    recurringExpenseId: string | null;
    notes: string | null;
    cancelledAt: string | null;
    cancelledById: string | null;
    cancellationReason: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
    payments?: ApiExpensePayment[];
}

export interface ApiRecurringExpense {
    id: string;
    description: string;
    supplierId: string | null;
    supplierName: string | null;
    categoryId: string;
    categoryName: string;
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
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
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

export interface FinancialExpensesListResponse {
    expenses: ApiFinancialExpense[];
    summary: FinancialExpensesSummary;
    meta: PaginationMeta;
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

export interface ExpenseOptions {
    departments: { id: string; name: string }[];
    professionals: { id: string; name: string }[];
    paymentMethods: { id: string; name: string }[];
}

export interface PaginatedPartnersResponse {
    partners: ApiFinancialPartner[];
    meta: PaginationMeta;
}

export interface PaginatedCategoriesResponse {
    categories: ApiExpenseCategory[];
    meta: PaginationMeta;
}

export interface PaginatedRecurringExpensesResponse {
    items: ApiRecurringExpense[];
    meta: PaginationMeta;
}

export interface FinancialExpensesListParams {
    page?: number;
    limit?: number;
    search?: string;
    status?: FinancialExpenseStatusFilter;
    supplierId?: string;
    categoryId?: string;
    professionalId?: string;
    departmentId?: string;
    origin?: FinancialExpenseOrigin;
    dueFrom?: string;
    dueTo?: string;
    orderBy?: 'due_asc' | 'due_desc' | 'created_desc';
}

export interface FinancialPartnersListParams {
    page?: number;
    limit?: number;
    search?: string;
    kind?: FinancialPartnerKind;
    isActive?: boolean;
}

export interface RecurringExpensesListParams {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
    supplierId?: string;
    categoryId?: string;
    professionalId?: string;
    departmentId?: string;
}

export interface CreatePartnerPayload {
    kind: FinancialPartnerKind;
    personType: FinancialPersonType;
    name: string;
    document?: string | null;
    email?: string | null;
    phone?: string | null;
    notes?: string | null;
    isActive?: boolean;
}

export type UpdatePartnerPayload = Partial<CreatePartnerPayload>;

export interface CreateExpenseCategoryPayload {
    name: string;
    description?: string | null;
    isActive?: boolean;
}

export type UpdateExpenseCategoryPayload = Partial<CreateExpenseCategoryPayload>;

export interface CreateExpensePayload {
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
        paidAt: string;
        paymentMethodId?: string | null;
        notes?: string | null;
    } | null;
}

export type UpdateExpensePayload = Partial<Omit<CreateExpensePayload, 'initialPayment'>>;

export interface AddExpensePaymentPayload {
    amountCents: number;
    paidAt?: string;
    paymentMethodId?: string | null;
    notes?: string | null;
}

export interface CreateRecurringExpensePayload {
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

export type UpdateRecurringExpensePayload = Partial<CreateRecurringExpensePayload>;

export interface RecurringGenerationResponse {
    recurringExpenseId: string;
    competenceDate: string;
    dueDate: string;
    created: boolean;
    expenseId?: string;
}

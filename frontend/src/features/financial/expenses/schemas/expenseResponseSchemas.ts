import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const apiFinancialPartnerSchema = z.object({
    id: z.string(),
    kind: z.enum(['client', 'supplier', 'both']),
    personType: z.enum(['individual', 'company']),
    name: z.string(),
    document: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    notes: z.string().nullable(),
    isActive: z.boolean(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const paginatedPartnersResponseSchema = z.object({
    partners: z.array(apiFinancialPartnerSchema),
    meta: paginationMetaSchema,
});

export const partnerResponseSchema = z.object({
    partner: apiFinancialPartnerSchema,
});

export const partnerOptionsResponseSchema = z.object({
    partners: z.array(
        z.object({
            id: z.string(),
            name: z.string(),
            kind: z.enum(['client', 'supplier', 'both']),
            document: z.string().nullable(),
        }),
    ),
});

export const apiExpenseCategorySchema = z.object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    isActive: z.boolean(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const paginatedCategoriesResponseSchema = z.object({
    categories: z.array(apiExpenseCategorySchema),
    meta: paginationMetaSchema,
});

export const categoryResponseSchema = z.object({
    category: apiExpenseCategorySchema,
});

export const categoryOptionsResponseSchema = z.object({
    categories: z.array(apiExpenseCategorySchema),
});

export const apiExpensePaymentSchema = z.object({
    id: z.string(),
    expenseId: z.string(),
    amountCents: z.number(),
    paidAt: z.string(),
    paymentMethodId: z.string().nullable(),
    paymentMethodName: z.string().nullable(),
    notes: z.string().nullable(),
    createdById: z.string().nullable(),
    createdAt: z.string(),
});

export const apiFinancialExpenseSchema = z.object({
    id: z.string(),
    description: z.string(),
    supplierId: z.string().nullable(),
    supplierName: z.string().nullable(),
    categoryId: z.string(),
    categoryName: z.string(),
    professionalId: z.string().nullable(),
    professionalName: z.string().nullable(),
    departmentId: z.string().nullable(),
    departmentName: z.string().nullable(),
    amountCents: z.number(),
    paidTotalCents: z.number(),
    remainingCents: z.number(),
    status: z.enum(['pending', 'partial', 'paid', 'cancelled']),
    isOverdue: z.boolean(),
    origin: z.enum(['one_off', 'recurring']),
    dueDate: z.string(),
    competenceDate: z.string().nullable(),
    recurringExpenseId: z.string().nullable(),
    notes: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    cancelledById: z.string().nullable(),
    cancellationReason: z.string().nullable(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    payments: z.array(apiExpensePaymentSchema).optional(),
});

export const financialExpensesListResponseSchema = z.object({
    expenses: z.array(apiFinancialExpenseSchema),
    summary: z.object({
        totalCount: z.number(),
        totalAmountCents: z.number(),
        openCount: z.number(),
        openTotalCents: z.number(),
        overdueCount: z.number(),
        overdueTotalCents: z.number(),
        paidTotalCents: z.number(),
    }),
    meta: paginationMetaSchema,
});

export const financialExpenseResponseSchema = z.object({
    expense: apiFinancialExpenseSchema,
});

export const apiRecurringExpenseSchema = z.object({
    id: z.string(),
    description: z.string(),
    supplierId: z.string().nullable(),
    supplierName: z.string().nullable(),
    categoryId: z.string(),
    categoryName: z.string(),
    professionalId: z.string().nullable(),
    professionalName: z.string().nullable(),
    departmentId: z.string().nullable(),
    departmentName: z.string().nullable(),
    amountCents: z.number(),
    dayOfMonth: z.number(),
    startDate: z.string(),
    endDate: z.string().nullable(),
    isActive: z.boolean(),
    notes: z.string().nullable(),
    createdById: z.string().nullable(),
    updatedById: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
});

export const paginatedRecurringExpensesResponseSchema = z.object({
    items: z.array(apiRecurringExpenseSchema),
    meta: paginationMetaSchema,
});

export const recurringExpenseResponseSchema = z.object({
    recurring: apiRecurringExpenseSchema,
});

export const recurringGenerationResponseSchema = z.object({
    generation: z.object({
        recurringExpenseId: z.string(),
        competenceDate: z.string(),
        dueDate: z.string(),
        created: z.boolean(),
        expenseId: z.string().optional(),
    }),
});

export const expenseOptionsResponseSchema = z.object({
    departments: z.array(z.object({ id: z.string(), name: z.string() })),
    professionals: z.array(z.object({ id: z.string(), name: z.string() })),
    paymentMethods: z.array(z.object({ id: z.string(), name: z.string() })),
});

export const cashFlowSummaryResponseSchema = z.object({
    summary: z.object({
        periodStart: z.string().nullable(),
        periodEnd: z.string().nullable(),
        incomeReceivedCents: z.number(),
        expensesPaidCents: z.number(),
        netResultCents: z.number(),
        openPayablesCents: z.number(),
        overduePayablesCents: z.number(),
        activeRecurringMonthlyCents: z.number(),
    }),
});

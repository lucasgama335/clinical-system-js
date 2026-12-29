import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    categoryOptionsResponseSchema,
    categoryResponseSchema,
    cashFlowSummaryResponseSchema,
    expenseOptionsResponseSchema,
    financialExpenseResponseSchema,
    financialExpensesListResponseSchema,
    paginatedCategoriesResponseSchema,
    paginatedPartnersResponseSchema,
    paginatedRecurringExpensesResponseSchema,
    partnerOptionsResponseSchema,
    partnerResponseSchema,
    recurringExpenseResponseSchema,
    recurringGenerationResponseSchema,
} from '../schemas/expenseResponseSchemas';
import type {
    AddExpensePaymentPayload,
    CreateExpenseCategoryPayload,
    CreateExpensePayload,
    CreatePartnerPayload,
    CreateRecurringExpensePayload,
    FinancialExpensesListParams,
    FinancialPartnersListParams,
    RecurringExpensesListParams,
    UpdateExpenseCategoryPayload,
    UpdateExpensePayload,
    UpdatePartnerPayload,
    UpdateRecurringExpensePayload,
} from '../types';
import { expenseKeys } from './expenseKeys';

export { expenseKeys };

const STALE_TIME_MS = 30 * 1000;

function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
    void queryClient.invalidateQueries({ queryKey: expenseKeys.all });
}

// ---------------------------------------------------------------------------
// Parceiros financeiros
// ---------------------------------------------------------------------------

export function useFinancialPartnersList(params: FinancialPartnersListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.partnersList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/partners', {
                params: {
                    page: params.page ?? 1,
                    limit: params.limit ?? 20,
                    ...(params.search?.trim() ? { search: params.search.trim() } : {}),
                    ...(params.kind ? { kind: params.kind } : {}),
                    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
                },
            });
            return paginatedPartnersResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: STALE_TIME_MS,
    });
}

export function useFinancialPartnerOptions(
    enabled = true,
    filters: { kind?: 'client' | 'supplier' | 'all'; search?: string } = {},
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.partnersOptions(filters.kind, filters.search),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/partners/options', {
                params: {
                    ...(filters.kind ? { kind: filters.kind } : {}),
                    ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
                },
            });
            return partnerOptionsResponseSchema.parse(data).partners;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 60 * 1000,
    });
}

export function useCreateFinancialPartner() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreatePartnerPayload) => {
            const { data } = await apiClient.post<unknown>('/financial/partners', payload);
            return partnerResponseSchema.parse(data).partner;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useUpdateFinancialPartner() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdatePartnerPayload }) => {
            const { data } = await apiClient.patch<unknown>(`/financial/partners/${id}`, payload);
            return partnerResponseSchema.parse(data).partner;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useDeleteFinancialPartner() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/financial/partners/${id}`);
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

// ---------------------------------------------------------------------------
// Categorias de despesa
// ---------------------------------------------------------------------------

export function useExpenseCategoriesList(
    params: { page?: number; limit?: number; search?: string; isActive?: boolean },
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.categoriesList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/expense-categories', {
                params: {
                    page: params.page ?? 1,
                    limit: params.limit ?? 20,
                    ...(params.search?.trim() ? { search: params.search.trim() } : {}),
                    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
                },
            });
            return paginatedCategoriesResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: STALE_TIME_MS,
    });
}

export function useExpenseCategoryOptions(enabled = true, includeInactive = false) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.categoriesOptions(includeInactive),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/expense-categories/options', {
                params: includeInactive ? { isActive: 'true' } : undefined,
            });
            return categoryOptionsResponseSchema.parse(data).categories;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useCreateExpenseCategory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateExpenseCategoryPayload) => {
            const { data } = await apiClient.post<unknown>(
                '/financial/expense-categories',
                payload,
            );
            return categoryResponseSchema.parse(data).category;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useUpdateExpenseCategory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateExpenseCategoryPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/financial/expense-categories/${id}`,
                payload,
            );
            return categoryResponseSchema.parse(data).category;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useDeleteExpenseCategory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/financial/expense-categories/${id}`);
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

// ---------------------------------------------------------------------------
// Despesas, pagamentos e fluxo de caixa
// ---------------------------------------------------------------------------

export function useExpenseOptions(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.options(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/expenses/options');
            return expenseOptionsResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useFinancialExpensesList(params: FinancialExpensesListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.expensesList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/expenses', {
                params: {
                    page: params.page ?? 1,
                    limit: params.limit ?? 20,
                    ...(params.search?.trim() ? { search: params.search.trim() } : {}),
                    ...(params.status ? { status: params.status } : {}),
                    ...(params.supplierId ? { supplierId: params.supplierId } : {}),
                    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
                    ...(params.professionalId ? { professionalId: params.professionalId } : {}),
                    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
                    ...(params.origin ? { origin: params.origin } : {}),
                    ...(params.dueFrom ? { dueFrom: params.dueFrom } : {}),
                    ...(params.dueTo ? { dueTo: params.dueTo } : {}),
                    ...(params.orderBy ? { orderBy: params.orderBy } : {}),
                },
            });
            return financialExpensesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: STALE_TIME_MS,
    });
}

export function useFinancialExpenseDetail(id: string | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.expenseDetail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/financial/expenses/${id}`);
            return financialExpenseResponseSchema.parse(data).expense;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateFinancialExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateExpensePayload) => {
            const { data } = await apiClient.post<unknown>('/financial/expenses', payload);
            return financialExpenseResponseSchema.parse(data).expense;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useUpdateFinancialExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateExpensePayload }) => {
            const { data } = await apiClient.patch<unknown>(`/financial/expenses/${id}`, payload);
            return financialExpenseResponseSchema.parse(data).expense;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useDeleteFinancialExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/financial/expenses/${id}`);
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useAddExpensePayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: AddExpensePaymentPayload }) => {
            const { data } = await apiClient.post<unknown>(
                `/financial/expenses/${id}/payments`,
                payload,
            );
            return financialExpenseResponseSchema.parse(data).expense;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useRemoveExpensePayment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, paymentId }: { id: string; paymentId: string }) => {
            const { data } = await apiClient.delete<unknown>(
                `/financial/expenses/${id}/payments/${paymentId}`,
            );
            return financialExpenseResponseSchema.parse(data).expense;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useCancelExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            cancellationReason,
        }: {
            id: string;
            cancellationReason?: string | null;
        }) => {
            const { data } = await apiClient.post<unknown>(`/financial/expenses/${id}/cancel`, {
                cancellationReason: cancellationReason ?? null,
            });
            return financialExpenseResponseSchema.parse(data).expense;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useCashFlowSummary(
    params: { startDate?: string; endDate?: string },
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.cashFlow(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/cash-flow/summary', {
                params: {
                    ...(params.startDate ? { startDate: params.startDate } : {}),
                    ...(params.endDate ? { endDate: params.endDate } : {}),
                },
            });
            return cashFlowSummaryResponseSchema.parse(data).summary;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: STALE_TIME_MS,
    });
}

// ---------------------------------------------------------------------------
// Despesas recorrentes
// ---------------------------------------------------------------------------

export function useRecurringExpensesList(params: RecurringExpensesListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: expenseKeys.recurringList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/financial/recurring-expenses', {
                params: {
                    page: params.page ?? 1,
                    limit: params.limit ?? 20,
                    ...(params.search?.trim() ? { search: params.search.trim() } : {}),
                    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
                    ...(params.supplierId ? { supplierId: params.supplierId } : {}),
                    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
                    ...(params.professionalId ? { professionalId: params.professionalId } : {}),
                    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
                },
            });
            return paginatedRecurringExpensesResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: STALE_TIME_MS,
    });
}

export function useCreateRecurringExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateRecurringExpensePayload) => {
            const { data } = await apiClient.post<unknown>(
                '/financial/recurring-expenses',
                payload,
            );
            return recurringExpenseResponseSchema.parse(data).recurring;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useUpdateRecurringExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateRecurringExpensePayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/financial/recurring-expenses/${id}`,
                payload,
            );
            return recurringExpenseResponseSchema.parse(data).recurring;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useDeleteRecurringExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/financial/recurring-expenses/${id}`);
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

export function useGenerateRecurringExpense() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, competenceMonth }: { id: string; competenceMonth: string }) => {
            const { data } = await apiClient.post<unknown>(
                `/financial/recurring-expenses/${id}/generate`,
                {
                    competenceMonth,
                },
            );
            return recurringGenerationResponseSchema.parse(data).generation;
        },
        onSuccess: () => invalidateAll(queryClient),
    });
}

import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientBudgetContractResponseSchema,
    patientBudgetResponseSchema,
    patientBudgetsListResponseSchema,
} from '../schemas/budgetSchemas';
import type {
    ApiBudgetContract,
    ApiPatientBudgetDetail,
    ApiPatientBudgetSummary,
    SaveBudgetContractPayload,
    SavePatientBudgetPayload,
} from '../types/budgets';
import { patientKeys } from './patientKeys';

const BUDGETS_STALE_TIME_MS = 20 * 1000;

export function usePatientBudgets(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.budgetList(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/budgets`);
            return patientBudgetsListResponseSchema.parse(data).budgets;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: BUDGETS_STALE_TIME_MS,
    });
}

export function usePatientBudget(
    patientId: string | undefined,
    budgetId: string | null | undefined,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.budgetDetail(patientId ?? '', budgetId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/budgets/${budgetId}`,
            );
            return patientBudgetResponseSchema.parse(data).budget;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && Boolean(budgetId) && enabled,
        staleTime: BUDGETS_STALE_TIME_MS,
    });
}

function useInvalidateBudgets(patientId: string) {
    const queryClient = useQueryClient();
    return (budgetId?: string) => {
        void queryClient.invalidateQueries({ queryKey: patientKeys.budgetList(patientId) });
        if (budgetId) {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.budgetDetail(patientId, budgetId),
            });
        } else {
            void queryClient.invalidateQueries({ queryKey: [...patientKeys.all, 'budgets', patientId] });
        }
        void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
    };
}

export function useCreatePatientBudget(patientId: string) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async (payload: SavePatientBudgetPayload) => {
            const { data } = await apiClient.post<unknown>(`/patients/${patientId}/budgets`, payload);
            return patientBudgetResponseSchema.parse(data).budget;
        },
        onSuccess: (budget) => invalidate(budget.id),
    });
}

export function useUpdatePatientBudget(patientId: string) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async ({
            budgetId,
            payload,
        }: {
            budgetId: string;
            payload: SavePatientBudgetPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/budgets/${budgetId}`,
                payload,
            );
            return patientBudgetResponseSchema.parse(data).budget;
        },
        onSuccess: (budget) => invalidate(budget.id),
    });
}

export function useDeletePatientBudget(patientId: string) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async (budgetId: string) => {
            await apiClient.delete(`/patients/${patientId}/budgets/${budgetId}`);
            return budgetId;
        },
        onSuccess: (budgetId) => invalidate(budgetId),
    });
}

function useBudgetActionMutation(
    patientId: string,
    action: 'duplicate' | 'approve' | 'restore',
) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async (budgetId: string) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/budgets/${budgetId}/${action}`,
            );
            return patientBudgetResponseSchema.parse(data).budget;
        },
        onSuccess: (budget) => invalidate(budget.id),
    });
}

export function useDuplicatePatientBudget(patientId: string) {
    return useBudgetActionMutation(patientId, 'duplicate');
}

export function useApprovePatientBudget(patientId: string) {
    return useBudgetActionMutation(patientId, 'approve');
}

export function useRestorePatientBudget(patientId: string) {
    return useBudgetActionMutation(patientId, 'restore');
}

export function useRejectPatientBudget(patientId: string) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async ({ budgetId, reason }: { budgetId: string; reason: string | null }) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/budgets/${budgetId}/reject`,
                { reason },
            );
            return patientBudgetResponseSchema.parse(data).budget;
        },
        onSuccess: (budget) => invalidate(budget.id),
    });
}

export function useSavePatientBudgetContract(patientId: string, budgetId: string) {
    const invalidate = useInvalidateBudgets(patientId);
    return useMutation({
        mutationFn: async (payload: SaveBudgetContractPayload): Promise<ApiBudgetContract> => {
            const { data } = await apiClient.put<unknown>(
                `/patients/${patientId}/budgets/${budgetId}/contract`,
                payload,
            );
            const contract = patientBudgetContractResponseSchema.parse(data).contract;
            if (!contract) {
                throw new Error('Contrato não retornado após salvar.');
            }
            return contract;
        },
        onSuccess: () => invalidate(budgetId),
    });
}

export async function fetchPatientBudgetDetail(
    patientId: string,
    budgetId: string,
): Promise<ApiPatientBudgetDetail> {
    const { data } = await apiClient.get<unknown>(`/patients/${patientId}/budgets/${budgetId}`);
    return patientBudgetResponseSchema.parse(data).budget;
}

export type { ApiPatientBudgetSummary };

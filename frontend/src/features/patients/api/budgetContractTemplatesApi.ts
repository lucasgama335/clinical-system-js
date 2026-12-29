import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    budgetContractTemplateResponseSchema,
    budgetContractTemplatesListResponseSchema,
} from '../schemas/budgetSchemas';
import type {
    BudgetContractTemplate,
    BudgetContractTemplatesListQueryParams,
    SaveBudgetContractTemplatePayload,
    UpdateBudgetContractTemplatePayload,
} from '../types/budgets';
import { patientKeys } from './patientKeys';

const TEMPLATES_STALE_TIME_MS = 20 * 1000;

export function useBudgetContractTemplates(
    params: BudgetContractTemplatesListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.budgetContractTemplatesList(params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/budget-contract-templates', {
                params,
            });
            return budgetContractTemplatesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: TEMPLATES_STALE_TIME_MS,
    });
}

export async function fetchBudgetContractTemplate(templateId: string): Promise<BudgetContractTemplate> {
    const { data } = await apiClient.get<unknown>(
        `/patients/budget-contract-templates/${templateId}`,
    );
    return budgetContractTemplateResponseSchema.parse(data).template;
}

export function useCreateBudgetContractTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SaveBudgetContractTemplatePayload) => {
            const { data } = await apiClient.post<unknown>(
                '/patients/budget-contract-templates',
                payload,
            );
            return budgetContractTemplateResponseSchema.parse(data).template;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.budgetContractTemplatesAll(),
            });
        },
    });
}

export function useUpdateBudgetContractTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            templateId,
            payload,
        }: {
            templateId: string;
            payload: UpdateBudgetContractTemplatePayload;
        }) => {
            const { data } = await apiClient.put<unknown>(
                `/patients/budget-contract-templates/${templateId}`,
                payload,
            );
            return budgetContractTemplateResponseSchema.parse(data).template;
        },
        onSuccess: (template) => {
            queryClient.setQueryData(
                patientKeys.budgetContractTemplate(template.id),
                template,
            );
            void queryClient.invalidateQueries({
                queryKey: patientKeys.budgetContractTemplatesAll(),
            });
        },
    });
}

export function useDeleteBudgetContractTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (templateId: string) => {
            await apiClient.delete(`/patients/budget-contract-templates/${templateId}`);
            return templateId;
        },
        onSuccess: (templateId) => {
            queryClient.removeQueries({
                queryKey: patientKeys.budgetContractTemplate(templateId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.budgetContractTemplatesAll(),
            });
        },
    });
}

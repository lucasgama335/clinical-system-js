import { patientKeys } from '@/features/patients/api/patientKeys';
import { sendBudgetToDentalFollowupResponseSchema } from '@/features/patients/schemas/budgetSchemas';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    dentalFollowupBoardResponseSchema,
    dentalFollowupDetailResponseSchema,
    dentalFollowupNoteResponseSchema,
    dentalFollowupOptionsSchema,
    dentalFollowupProfessionalSummaryResponseSchema,
    dentalFollowupSummaryResponseSchema,
    dentalLabelResponseSchema,
    dentalLaboratoryResponseSchema,
    unapprovedDentalBudgetsResponseSchema,
} from '../schemas/dentalFollowupsSchemas';
import type {
    CreateDentalFollowupPayload,
    CreateDentalLabelPayload,
    CreateDentalLaboratoryPayload,
    DentalFollowupBoardFilters,
    UnapprovedDentalBudgetsQueryParams,
    UpdateDentalFollowupLinksPayload,
    UpdateDentalFollowupPayload,
    UpdateDentalFollowupStagePayload,
    UpdateDentalLabelPayload,
    UpdateDentalLaboratoryPayload,
} from '../types';
import { dentalFollowupsKeys } from './dentalFollowupsKeys';

export { dentalFollowupsKeys };

function normalizeFilters(filters: DentalFollowupBoardFilters): DentalFollowupBoardFilters {
    const patient = filters.patient?.trim() || undefined;
    const treatment = filters.treatment?.trim() || undefined;
    const laboratory = filters.laboratory?.trim() || undefined;
    return {
        ...(patient ? { patient } : {}),
        ...(treatment ? { treatment } : {}),
        ...(laboratory ? { laboratory } : {}),
        ...(filters.overdue ? { overdue: true } : {}),
    };
}

export function useDentalFollowupBoard(filters: DentalFollowupBoardFilters, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeFilters(filters);
    return useQuery({
        queryKey: dentalFollowupsKeys.board(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/dental-followups', {
                params: normalized,
            });
            return dentalFollowupBoardResponseSchema.parse(data).cases;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 15 * 1000,
    });
}

export function useDentalFollowupUnapprovedBudgets(
    params: UnapprovedDentalBudgetsQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = {
        page: params.page ?? 1,
        limit: params.limit ?? 10,
        ...(params.patient?.trim() ? { patient: params.patient.trim() } : {}),
        ...(params.treatment?.trim() ? { treatment: params.treatment.trim() } : {}),
    };
    return useQuery({
        queryKey: dentalFollowupsKeys.unapprovedBudgets(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/dental-followups/unapproved-budgets', {
                params: normalized,
            });
            return unapprovedDentalBudgetsResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 15 * 1000,
    });
}

export function useSendBudgetToDentalFollowup() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ patientId, budgetId }: { patientId: string; budgetId: string }) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/budgets/${budgetId}/dental-followup`,
            );
            return sendBudgetToDentalFollowupResponseSchema.parse(data);
        },
        onSuccess: (result, variables) => {
            queryClient.setQueryData(
                patientKeys.budgetDetail(variables.patientId, result.budget.id),
                result.budget,
            );
            void queryClient.invalidateQueries({
                queryKey: patientKeys.budgetList(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: [...patientKeys.all, 'budgets', variables.patientId],
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.all });
        },
    });
}

export function useDentalFollowupOptions(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: dentalFollowupsKeys.options(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/dental-followups/options');
            return dentalFollowupOptionsSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useDentalFollowupProfessionalSummary(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: dentalFollowupsKeys.mySummary(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/dental-followups/summary/me');
            return dentalFollowupProfessionalSummaryResponseSchema.parse(data).summary;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 0,
        refetchOnMount: 'always',
    });
}

export function useDentalFollowupDetail(id: string | null, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: dentalFollowupsKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/dental-followups/${id}`);
            return dentalFollowupDetailResponseSchema.parse(data).case;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 5 * 1000,
    });
}

export function useCreateDentalFollowup() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateDentalFollowupPayload) => {
            const { data } = await apiClient.post<unknown>('/dental-followups', payload);
            return dentalFollowupDetailResponseSchema.parse(data).case;
        },
        onSuccess: (created) => {
            queryClient.setQueryData(dentalFollowupsKeys.detail(created.id), created);
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.all });
        },
    });
}

export function useUpdateDentalFollowup() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateDentalFollowupPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/dental-followups/${id}`, payload);
            return dentalFollowupDetailResponseSchema.parse(data).case;
        },
        onSuccess: (updated) => {
            queryClient.setQueryData(dentalFollowupsKeys.detail(updated.id), updated);
            void queryClient.invalidateQueries({
                queryKey: [...dentalFollowupsKeys.all, 'board'],
            });
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.options() });
        },
    });
}

export function useUpdateDentalFollowupStage() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateDentalFollowupStagePayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/dental-followups/${id}/stage`,
                payload,
            );
            return dentalFollowupSummaryResponseSchema.parse(data).case;
        },
        onMutate: async ({ id, payload }) => {
            const boardKey = [...dentalFollowupsKeys.all, 'board'] as const;
            await queryClient.cancelQueries({ queryKey: boardKey });
            const previous = queryClient.getQueriesData({
                queryKey: boardKey,
            });
            queryClient.setQueriesData({ queryKey: boardKey }, (old: unknown) => {
                if (!Array.isArray(old)) return old;
                return old.map((item) => {
                    const caseItem = item as { id?: string; stage?: string };
                    return caseItem.id === id ? { ...caseItem, stage: payload.stage } : caseItem;
                });
            });
            return { previous };
        },
        onError: (_error, _variables, context) => {
            context?.previous?.forEach(([queryKey, data]) => {
                queryClient.setQueryData(queryKey, data);
            });
        },
        onSettled: (_data, _error, variables) => {
            void queryClient.invalidateQueries({
                queryKey: [...dentalFollowupsKeys.all, 'board'],
            });
            void queryClient.invalidateQueries({
                queryKey: dentalFollowupsKeys.detail(variables.id),
            });
        },
    });
}

export function useUpdateDentalFollowupLinks() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateDentalFollowupLinksPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/dental-followups/${id}/links`,
                payload,
            );
            return dentalFollowupDetailResponseSchema.parse(data).case;
        },
        onSuccess: (updated) => {
            queryClient.setQueryData(dentalFollowupsKeys.detail(updated.id), updated);
            void queryClient.invalidateQueries({
                queryKey: [...dentalFollowupsKeys.all, 'board'],
            });
        },
    });
}

export function useAddDentalFollowupNote() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, content }: { id: string; content: string }) => {
            const { data } = await apiClient.post<unknown>(`/dental-followups/${id}/notes`, {
                content,
            });
            return dentalFollowupNoteResponseSchema.parse(data).note;
        },
        onSuccess: (_note, variables) => {
            void queryClient.invalidateQueries({
                queryKey: dentalFollowupsKeys.detail(variables.id),
            });
        },
    });
}

export function useCreateDentalLabel() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateDentalLabelPayload) => {
            const { data } = await apiClient.post<unknown>('/dental-followups/labels', payload);
            return dentalLabelResponseSchema.parse(data).label;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.options() });
            void queryClient.invalidateQueries({ queryKey: [...dentalFollowupsKeys.all, 'board'] });
        },
    });
}

export function useUpdateDentalLabel() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateDentalLabelPayload }) => {
            const { data } = await apiClient.patch<unknown>(
                `/dental-followups/labels/${id}`,
                payload,
            );
            return dentalLabelResponseSchema.parse(data).label;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.options() });
            void queryClient.invalidateQueries({ queryKey: [...dentalFollowupsKeys.all, 'board'] });
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.details() });
        },
    });
}

export function useDeleteDentalLabel() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/dental-followups/labels/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.all });
        },
    });
}

export function useCreateDentalLaboratory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateDentalLaboratoryPayload) => {
            const { data } = await apiClient.post<unknown>(
                '/dental-followups/laboratories',
                payload,
            );
            return dentalLaboratoryResponseSchema.parse(data).laboratory;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.options() });
            void queryClient.invalidateQueries({ queryKey: [...dentalFollowupsKeys.all, 'board'] });
        },
    });
}

export function useUpdateDentalLaboratory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpdateDentalLaboratoryPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/dental-followups/laboratories/${id}`,
                payload,
            );
            return dentalLaboratoryResponseSchema.parse(data).laboratory;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.options() });
            void queryClient.invalidateQueries({ queryKey: [...dentalFollowupsKeys.all, 'board'] });
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.details() });
        },
    });
}

export function useDeleteDentalLaboratory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/dental-followups/laboratories/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: dentalFollowupsKeys.all });
        },
    });
}

import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
    ApiPatient,
    CreatePatientPayload,
    PaginatedPatientsResponse,
    PatientsListParams,
    UpdatePatientPayload,
} from '../types';

export const patientKeys = {
    all: ['patients'] as const,
    lists: () => [...patientKeys.all, 'list'] as const,
    list: (params: PatientsListParams) => [...patientKeys.lists(), params] as const,
    detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
};

export function usePatientsList(params: PatientsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;
    const coverageType = params.coverageType;

    return useQuery({
        queryKey: patientKeys.list({ page, limit, search, coverageType }),
        queryFn: async () => {
            const { data } = await apiClient.get<PaginatedPatientsResponse>('/patients', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                    ...(coverageType ? { coverageType } : {}),
                },
            });
            return data;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function usePatientDetail(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: patientKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<{ patient: ApiPatient }>(`/patients/${id}`);
            return data.patient;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        // Evita refetches redundantes em navegações curtas já que GET /patients/:id registra patient.viewed
        staleTime: 60 * 1000,
    });
}

export function useCreatePatient() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: CreatePatientPayload) => {
            const { data } = await apiClient.post<{ patient: ApiPatient }>('/patients', payload);
            return data.patient;
        },
        onSuccess: (createdPatient) => {
            queryClient.setQueryData(patientKeys.detail(createdPatient.id), createdPatient);
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
        },
    });
}

export function useUpdatePatient() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdatePatientPayload }) => {
            const { data } = await apiClient.patch<{ patient: ApiPatient }>(
                `/patients/${id}`,
                payload,
            );
            return data.patient;
        },
        onSuccess: (updatedPatient, variables) => {
            queryClient.setQueryData(patientKeys.detail(variables.id), updatedPatient);
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
        },
    });
}

export function useDeletePatient() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/patients/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.removeQueries({ queryKey: patientKeys.detail(id) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
        },
    });
}

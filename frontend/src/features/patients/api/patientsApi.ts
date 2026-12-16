import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    paginatedPatientsResponseSchema,
    patientDetailResponseSchema,
} from '../schemas/patientResponseSchemas';
import type { CreatePatientPayload, PatientsListParams, UpdatePatientPayload } from '../types';
import { patientKeys } from './patientKeys';

export function usePatientsList(params: PatientsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;
    const coverageType = params.coverageType;
    return useQuery({
        queryKey: patientKeys.list({ page, limit, search, coverageType }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                    ...(coverageType ? { coverageType } : {}),
                },
            });
            return paginatedPatientsResponseSchema.parse(data);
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
            const { data } = await apiClient.get<unknown>(`/patients/${id}`);
            return patientDetailResponseSchema.parse(data).patient;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 60 * 1000,
    });
}

export function useCreatePatient() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreatePatientPayload) => {
            const { data } = await apiClient.post<unknown>('/patients', payload);
            return patientDetailResponseSchema.parse(data).patient;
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
            const { data } = await apiClient.patch<unknown>(`/patients/${id}`, payload);
            return patientDetailResponseSchema.parse(data).patient;
        },
        onSuccess: (updatedPatient, variables) => {
            queryClient.setQueryData(patientKeys.detail(variables.id), updatedPatient);
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(variables.id) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionGrantsAll() });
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
            queryClient.removeQueries({ queryKey: patientKeys.timelines(id) });
            queryClient.removeQueries({ queryKey: patientKeys.clinicalProfile(id) });
            queryClient.removeQueries({ queryKey: patientKeys.evolutions(id) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionGrantsAll() });
        },
    });
}

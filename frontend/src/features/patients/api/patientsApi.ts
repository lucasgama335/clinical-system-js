import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import { evictAvatarObjectUrl } from '@/features/uploads/utils/avatarObjectUrlCache';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    paginatedPatientsResponseSchema,
    patientDetailResponseSchema,
} from '../schemas/patientResponseSchemas';
import type {
    ApiPatient,
    CreatePatientPayload,
    PatientsListParams,
    UpdatePatientPayload,
} from '../types';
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

function syncPatientAvatarCaches(
    queryClient: ReturnType<typeof useQueryClient>,
    updatedPatient: ApiPatient,
    previousUrl: string | null | undefined,
): void {
    if (previousUrl && previousUrl !== updatedPatient.avatarUrl) {
        evictAvatarObjectUrl(previousUrl, true);
    }
    queryClient.setQueryData(patientKeys.detail(updatedPatient.id), updatedPatient);
    void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(updatedPatient.id) });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.details() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
}

export function useUpdatePatientAvatar() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, uploadId }: { id: string; uploadId: string }) => {
            const { data } = await apiClient.put<unknown>(`/patients/${id}/avatar`, { uploadId });
            return patientDetailResponseSchema.parse(data).patient;
        },
        onSuccess: (updatedPatient, variables) => {
            const previousUrl = queryClient.getQueryData<ApiPatient>(
                patientKeys.detail(variables.id),
            )?.avatarUrl;
            syncPatientAvatarCaches(queryClient, updatedPatient, previousUrl);
        },
    });
}

export function useRemovePatientAvatar() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            const { data } = await apiClient.delete<unknown>(`/patients/${id}/avatar`);
            return patientDetailResponseSchema.parse(data).patient;
        },
        onSuccess: (updatedPatient, id) => {
            const previousUrl = queryClient.getQueryData<ApiPatient>(
                patientKeys.detail(id),
            )?.avatarUrl;
            syncPatientAvatarCaches(queryClient, updatedPatient, previousUrl);
        },
    });
}

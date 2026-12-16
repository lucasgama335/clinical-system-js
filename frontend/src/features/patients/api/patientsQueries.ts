import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import type {
    ApiPatient,
    ApiPatientClinicalProfile,
    CreatePatientPayload,
    CursorPaginatedPatientTimelineResponse,
    PaginatedPatientsResponse,
    PatientsListParams,
    PatientTimelineFilterParams,
    UpdatePatientPayload,
    UpsertPatientClinicalProfilePayload,
} from '../types';

export const PATIENT_TIMELINE_DEFAULT_LIMIT = 20;

const TIMELINE_STALE_TIME_MS = 30 * 1000;

export const patientKeys = {
    all: ['patients'] as const,
    lists: () => [...patientKeys.all, 'list'] as const,
    list: (params: PatientsListParams) => [...patientKeys.lists(), params] as const,
    detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
    timelines: (id: string) => [...patientKeys.all, 'timeline', id] as const,
    timeline: (id: string, params: PatientTimelineFilterParams) =>
        [...patientKeys.timelines(id), params] as const,
    clinicalProfile: (id: string) => [...patientKeys.all, 'clinical-profile', id] as const,
};

function normalizeTimelineParams(params: PatientTimelineFilterParams): PatientTimelineFilterParams {
    const limit = params.limit ?? PATIENT_TIMELINE_DEFAULT_LIMIT;
    const category = params.category || undefined;
    const startDate = params.startDate || undefined;
    const endDate = params.endDate || undefined;

    return {
        limit,
        ...(category ? { category } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
    };
}

function buildPatientTimelineInfiniteQueryOptions(
    patientId: string,
    params: PatientTimelineFilterParams,
) {
    const normalizedFilters = normalizeTimelineParams(params);

    return {
        queryKey: patientKeys.timeline(patientId, normalizedFilters),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
            const { data } = await apiClient.get<CursorPaginatedPatientTimelineResponse>(
                `/patients/${patientId}/timeline`,
                {
                    params: {
                        ...normalizedFilters,
                        ...(pageParam ? { cursor: pageParam } : {}),
                    },
                },
            );
            return data;
        },
        getNextPageParam: (lastPage: CursorPaginatedPatientTimelineResponse) =>
            lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
        staleTime: TIMELINE_STALE_TIME_MS,
    };
}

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

export function usePatientTimelineInfinite(
    patientId: string | undefined,
    params: PatientTimelineFilterParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);

    return useInfiniteQuery({
        ...buildPatientTimelineInfiniteQueryOptions(patientId ?? '', params),
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
    });
}

/**
 * Inicia a busca da primeira página da timeline em paralelo ao carregamento do detalhe do paciente,
 * eliminando o waterfall pai -> filho sem inscrever o layout nas mudanças de estado da lista.
 */
export function usePrefetchPatientTimeline(patientId: string | undefined, enabled: boolean) {
    const status = useAuthStore((s) => s.status);
    const queryClient = useQueryClient();

    useEffect(() => {
        if (status !== 'authenticated' || !patientId || !enabled) {
            return;
        }

        void queryClient.prefetchInfiniteQuery({
            ...buildPatientTimelineInfiniteQueryOptions(patientId, {
                limit: PATIENT_TIMELINE_DEFAULT_LIMIT,
            }),
            pages: 1,
        });
    }, [status, patientId, enabled, queryClient]);
}

export function usePatientClinicalProfile(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: patientKeys.clinicalProfile(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<{ clinicalProfile: ApiPatientClinicalProfile }>(
                `/patients/${patientId}/clinical-profile`,
            );
            return data.clinicalProfile;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        // Evita refetches redundantes em trocas de aba já que a leitura audita patient.clinical_profile_viewed
        staleTime: 60 * 1000,
    });
}

export function useUpsertPatientClinicalProfile() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpsertPatientClinicalProfilePayload;
        }) => {
            const { data } = await apiClient.put<{ clinicalProfile: ApiPatientClinicalProfile }>(
                `/patients/${id}/clinical-profile`,
                payload,
            );
            return data.clinicalProfile;
        },
        onSuccess: (savedProfile, variables) => {
            queryClient.setQueryData(patientKeys.clinicalProfile(variables.id), savedProfile);
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(variables.id) });
        },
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
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(variables.id) });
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
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
        },
    });
}

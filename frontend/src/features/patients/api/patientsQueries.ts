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
import {
    clinicalEvolutionDepartmentsResponseSchema,
    clinicalEvolutionGrantResponseSchema,
    clinicalEvolutionGrantsListResponseSchema,
    cursorPaginatedPatientClinicalEvolutionsResponseSchema,
    cursorPaginatedPatientTimelineResponseSchema,
    paginatedPatientsResponseSchema,
    patientClinicalEvolutionResponseSchema,
    patientClinicalProfileResponseSchema,
    patientDetailResponseSchema,
} from '../schemas/patientResponseSchemas';
import type {
    CreateClinicalEvolutionGrantPayload,
    CreatePatientClinicalEvolutionPayload,
    CreatePatientPayload,
    CursorPaginatedPatientTimelineResponse,
    ListClinicalEvolutionGrantsParams,
    PatientClinicalEvolutionsFilterParams,
    PatientsListParams,
    PatientTimelineFilterParams,
    UpdatePatientClinicalEvolutionPayload,
    UpdatePatientPayload,
    UpsertPatientClinicalProfilePayload,
} from '../types';

export const PATIENT_TIMELINE_DEFAULT_LIMIT = 20;
export const PATIENT_EVOLUTIONS_DEFAULT_LIMIT = 20;
const TIMELINE_STALE_TIME_MS = 30 * 1000;
const EVOLUTIONS_STALE_TIME_MS = 30 * 1000;

export const patientKeys = {
    all: ['patients'] as const,
    lists: () => [...patientKeys.all, 'list'] as const,
    list: (params: PatientsListParams) => [...patientKeys.lists(), params] as const,
    detail: (id: string) => [...patientKeys.all, 'detail', id] as const,
    timelinesAll: () => [...patientKeys.all, 'timeline'] as const,
    timelines: (id: string) => [...patientKeys.timelinesAll(), id] as const,
    timeline: (id: string, params: PatientTimelineFilterParams) =>
        [...patientKeys.timelines(id), params] as const,
    clinicalProfile: (id: string) => [...patientKeys.all, 'clinical-profile', id] as const,
    evolutionDepartments: () => [...patientKeys.all, 'evolution-departments'] as const,
    evolutionGrantsAll: () => [...patientKeys.all, 'evolution-grants'] as const,
    evolutionGrants: (params: ListClinicalEvolutionGrantsParams) =>
        [...patientKeys.evolutionGrantsAll(), params] as const,
    evolutionsAll: () => [...patientKeys.all, 'evolutions'] as const,
    evolutions: (id: string) => [...patientKeys.evolutionsAll(), id] as const,
    evolutionLists: (id: string) => [...patientKeys.evolutions(id), 'list'] as const,
    evolutionList: (id: string, params: PatientClinicalEvolutionsFilterParams) =>
        [...patientKeys.evolutionLists(id), params] as const,
    evolutionDetail: (id: string, evolutionId: string) =>
        [...patientKeys.evolutions(id), 'detail', evolutionId] as const,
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

function normalizeEvolutionsParams(
    params: PatientClinicalEvolutionsFilterParams,
): PatientClinicalEvolutionsFilterParams {
    const limit = params.limit ?? PATIENT_EVOLUTIONS_DEFAULT_LIMIT;
    const consultationType = params.consultationType || undefined;
    const departmentId = params.departmentId?.trim() || undefined;
    const onlyMine = params.onlyMine === true ? true : undefined;
    const search = params.search?.trim() || undefined;
    const startDate = params.startDate || undefined;
    const endDate = params.endDate || undefined;
    return {
        limit,
        ...(consultationType ? { consultationType } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(onlyMine ? { onlyMine } : {}),
        ...(search ? { search } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
    };
}

function normalizeGrantsParams(
    params: ListClinicalEvolutionGrantsParams,
): ListClinicalEvolutionGrantsParams {
    const granteeUserId = params.granteeUserId?.trim() || undefined;
    const patientId = params.patientId?.trim() || undefined;
    const includeExpired = params.includeExpired ? true : undefined;
    return {
        ...(granteeUserId ? { granteeUserId } : {}),
        ...(patientId ? { patientId } : {}),
        ...(includeExpired ? { includeExpired } : {}),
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
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/timeline`, {
                params: {
                    ...normalizedFilters,
                    ...(pageParam ? { cursor: pageParam } : {}),
                },
            });
            return cursorPaginatedPatientTimelineResponseSchema.parse(data);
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
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/clinical-profile`);
            return patientClinicalProfileResponseSchema.parse(data).clinicalProfile;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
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
            const { data } = await apiClient.put<unknown>(
                `/patients/${id}/clinical-profile`,
                payload,
            );
            return patientClinicalProfileResponseSchema.parse(data).clinicalProfile;
        },
        onSuccess: (savedProfile, variables) => {
            queryClient.setQueryData(patientKeys.clinicalProfile(variables.id), savedProfile);
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(variables.id) });
        },
    });
}

export function useClinicalEvolutionDepartments(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionDepartments(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/evolutions/departments');
            return clinicalEvolutionDepartmentsResponseSchema.parse(data).departments;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 60 * 1000,
    });
}

export function useClinicalEvolutionGrants(
    params: ListClinicalEvolutionGrantsParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeGrantsParams(params);
    return useQuery({
        queryKey: patientKeys.evolutionGrants(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/evolutions/grants', {
                params: {
                    ...normalized,
                    ...(normalized.includeExpired ? { includeExpired: 'true' } : {}),
                },
            });
            return clinicalEvolutionGrantsListResponseSchema.parse(data).grants;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreateClinicalEvolutionGrant(patientIdForContext?: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateClinicalEvolutionGrantPayload) => {
            const { data } = await apiClient.post<unknown>('/patients/evolutions/grants', payload);
            return clinicalEvolutionGrantResponseSchema.parse(data).grant;
        },
        onSuccess: (created) => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionGrantsAll() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
            if (created.scopeType === 'global') {
                void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionsAll() });
                void queryClient.invalidateQueries({ queryKey: patientKeys.timelinesAll() });
                return;
            }
            const targetPatientId = created.patient?.id ?? patientIdForContext;
            if (targetPatientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutions(targetPatientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(targetPatientId),
                });
            }
        },
    });
}

export function useRevokeClinicalEvolutionGrant(patientIdForContext?: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            grantId,
        }: {
            grantId: string;
            patientId?: string | null;
            scopeType?: 'global' | 'patient';
        }) => {
            await apiClient.delete(`/patients/evolutions/grants/${grantId}`);
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionGrantsAll() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
            if (variables.scopeType === 'global' || variables.patientId === null) {
                void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionsAll() });
                void queryClient.invalidateQueries({ queryKey: patientKeys.timelinesAll() });
                return;
            }
            const revokedPatientId = variables.patientId ?? patientIdForContext;
            if (revokedPatientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.evolutions(revokedPatientId),
                });
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.timelines(revokedPatientId),
                });
            }
        },
    });
}

export function usePatientClinicalEvolutionsInfinite(
    patientId: string | undefined,
    params: PatientClinicalEvolutionsFilterParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalizedFilters = normalizeEvolutionsParams(params);
    return useInfiniteQuery({
        queryKey: patientKeys.evolutionList(patientId ?? '', normalizedFilters),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/evolutions`, {
                params: {
                    ...normalizedFilters,
                    ...(normalizedFilters.onlyMine ? { onlyMine: 'true' } : {}),
                    ...(pageParam ? { cursor: pageParam } : {}),
                },
            });
            return cursorPaginatedPatientClinicalEvolutionsResponseSchema.parse(data);
        },
        getNextPageParam: (lastPage) =>
            lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: EVOLUTIONS_STALE_TIME_MS,
    });
}

export function usePatientClinicalEvolutionDetail(
    patientId: string | undefined,
    evolutionId: string | undefined,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionDetail(patientId ?? '', evolutionId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/evolutions/${evolutionId}`,
            );
            return patientClinicalEvolutionResponseSchema.parse(data).evolution;
        },
        enabled:
            status === 'authenticated' && Boolean(patientId) && Boolean(evolutionId) && enabled,
        staleTime: EVOLUTIONS_STALE_TIME_MS,
    });
}

export function useCreatePatientClinicalEvolution() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            patientId,
            payload,
        }: {
            patientId: string;
            payload: CreatePatientClinicalEvolutionPayload;
        }) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/evolutions`,
                payload,
            );
            return patientClinicalEvolutionResponseSchema.parse(data).evolution;
        },
        onSuccess: (created, variables) => {
            queryClient.setQueryData(
                patientKeys.evolutionDetail(variables.patientId, created.id),
                created,
            );
            void queryClient.invalidateQueries({
                queryKey: patientKeys.evolutionLists(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
        },
    });
}

export function useUpdatePatientClinicalEvolution() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            patientId,
            evolutionId,
            payload,
        }: {
            patientId: string;
            evolutionId: string;
            payload: UpdatePatientClinicalEvolutionPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/evolutions/${evolutionId}`,
                payload,
            );
            return patientClinicalEvolutionResponseSchema.parse(data).evolution;
        },
        onSuccess: (updated, variables) => {
            queryClient.setQueryData(
                patientKeys.evolutionDetail(variables.patientId, variables.evolutionId),
                updated,
            );
            void queryClient.invalidateQueries({
                queryKey: patientKeys.evolutionLists(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
        },
    });
}

export function useDeletePatientClinicalEvolution() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            patientId,
            evolutionId,
        }: {
            patientId: string;
            evolutionId: string;
        }) => {
            await apiClient.delete(`/patients/${patientId}/evolutions/${evolutionId}`);
        },
        onSuccess: (_, variables) => {
            queryClient.removeQueries({
                queryKey: patientKeys.evolutionDetail(variables.patientId, variables.evolutionId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.evolutionLists(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
        },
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

import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    clinicalEvolutionAiLimitSchema,
    clinicalEvolutionDepartmentsResponseSchema,
    clinicalEvolutionGrantResponseSchema,
    clinicalEvolutionGrantsListResponseSchema,
    cursorPaginatedPatientClinicalEvolutionsResponseSchema,
    improveClinicalEvolutionTextResponseSchema,
    patientClinicalEvolutionAuthorsResponseSchema,
    patientClinicalEvolutionResponseSchema,
    patientClinicalEvolutionsPrintResponseSchema,
    patientEvolutionAttendanceStatusSchema,
} from '../schemas/patientResponseSchemas';
import type {
    CreateClinicalEvolutionGrantPayload,
    CreatePatientClinicalEvolutionPayload,
    ImproveClinicalEvolutionTextPayload,
    ListClinicalEvolutionGrantsParams,
    PatientClinicalEvolutionsFilterParams,
    UpdatePatientClinicalEvolutionPayload,
} from '../types';
import { patientKeys } from './patientKeys';
export const PATIENT_EVOLUTIONS_DEFAULT_LIMIT = 20;
const EVOLUTIONS_STALE_TIME_MS = 30 * 1000;
function normalizeEvolutionsParams(
    params: PatientClinicalEvolutionsFilterParams,
): PatientClinicalEvolutionsFilterParams {
    const limit = params.limit ?? PATIENT_EVOLUTIONS_DEFAULT_LIMIT;
    const consultationType = params.consultationType || undefined;
    const departmentId = params.departmentId?.trim() || undefined;
    const authorId = params.authorId?.trim() || undefined;
    const onlyMine = params.onlyMine === true ? true : undefined;
    const search = params.search?.trim() || undefined;
    const startDate = params.startDate || undefined;
    const endDate = params.endDate || undefined;
    return {
        limit,
        ...(consultationType ? { consultationType } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(authorId ? { authorId } : {}),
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
export function usePatientClinicalEvolutionAuthors(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionAuthors(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/evolutions/authors`,
            );
            return patientClinicalEvolutionAuthorsResponseSchema.parse(data).authors;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: EVOLUTIONS_STALE_TIME_MS,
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
export async function fetchPatientClinicalEvolution(patientId: string, evolutionId: string) {
    const { data } = await apiClient.get<unknown>(
        `/patients/${patientId}/evolutions/${evolutionId}`,
    );
    return patientClinicalEvolutionResponseSchema.parse(data).evolution;
}
export async function fetchPatientClinicalEvolutionForPrint(
    patientId: string,
    evolutionId: string,
) {
    const { data } = await apiClient.get<unknown>(
        `/patients/${patientId}/evolutions/${evolutionId}/print`,
    );
    return patientClinicalEvolutionResponseSchema.parse(data).evolution;
}
export async function fetchPatientClinicalEvolutionsByAuthorForPrint(
    patientId: string,
    authorId: string,
) {
    const { data } = await apiClient.get<unknown>(`/patients/${patientId}/evolutions/print`, {
        params: { authorId },
    });
    return patientClinicalEvolutionsPrintResponseSchema.parse(data);
}
export function usePatientClinicalEvolutionDetail(
    patientId: string | undefined,
    evolutionId: string | undefined,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionDetail(patientId ?? '', evolutionId ?? ''),
        queryFn: () => fetchPatientClinicalEvolution(patientId!, evolutionId!),
        enabled:
            status === 'authenticated' && Boolean(patientId) && Boolean(evolutionId) && enabled,
        staleTime: EVOLUTIONS_STALE_TIME_MS,
    });
}
export function usePatientEvolutionAttendanceStatus(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionAttendanceStatus(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/evolutions/attendance-status`,
            );
            return patientEvolutionAttendanceStatusSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: 10 * 1000,
        refetchOnWindowFocus: true,
    });
}
export function useClinicalEvolutionAiLimit(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.evolutionAiLimit(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                '/patients/evolutions/improve-text/limit',
            );
            return clinicalEvolutionAiLimitSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 10 * 1000,
        refetchInterval: 30 * 1000,
        refetchOnWindowFocus: true,
    });
}
export function useImproveClinicalEvolutionText() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            patientId,
            field,
            text,
            signal,
        }: ImproveClinicalEvolutionTextPayload & { patientId: string; signal?: AbortSignal }) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/evolutions/improve-text`,
                { field, text },
                signal ? { signal } : undefined,
            );
            return improveClinicalEvolutionTextResponseSchema.parse(data);
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionAiLimit() });
        },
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
                queryKey: patientKeys.evolutionAuthors(variables.patientId),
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
                queryKey: patientKeys.evolutionAuthors(variables.patientId),
            });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.timelines(variables.patientId),
            });
        },
    });
}

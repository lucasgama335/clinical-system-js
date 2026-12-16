import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { cursorPaginatedPatientTimelineResponseSchema } from '../schemas/patientResponseSchemas';
import type { CursorPaginatedPatientTimelineResponse, PatientTimelineFilterParams } from '../types';
import { patientKeys } from './patientKeys';

export const PATIENT_TIMELINE_DEFAULT_LIMIT = 20;
const TIMELINE_STALE_TIME_MS = 30 * 1000;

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

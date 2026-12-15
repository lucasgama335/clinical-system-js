import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { AuditLogsFilterParams, CursorPaginatedAuditLogsResponse } from '../types';

export const auditLogKeys = {
    all: ['audit-logs'] as const,
    lists: () => [...auditLogKeys.all, 'list'] as const,
    list: (params: AuditLogsFilterParams) => [...auditLogKeys.lists(), params] as const,
};

export function useAuditLogsInfinite(params: AuditLogsFilterParams, enabled = true) {
    const authStatus = useAuthStore((s) => s.status);
    const limit = params.limit ?? 20;
    const action = params.action?.trim() || undefined;
    const entityType = params.entityType?.trim() || undefined;
    const actorId = params.actorId?.trim() || undefined;
    const subjectId = params.subjectId?.trim() || undefined;
    const entityId = params.entityId?.trim() || undefined;
    const status = params.status || undefined;
    const startDate = params.startDate || undefined;
    const endDate = params.endDate || undefined;

    const normalizedFilters: AuditLogsFilterParams = {
        limit,
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {}),
        ...(actorId ? { actorId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(entityId ? { entityId } : {}),
        ...(status ? { status } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
    };

    return useInfiniteQuery({
        queryKey: auditLogKeys.list(normalizedFilters),
        initialPageParam: undefined as string | undefined,
        queryFn: async ({ pageParam }) => {
            const { data } = await apiClient.get<CursorPaginatedAuditLogsResponse>('/audit-logs', {
                params: {
                    ...normalizedFilters,
                    ...(pageParam ? { cursor: pageParam } : {}),
                },
            });
            return data;
        },
        getNextPageParam: (lastPage) =>
            lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
        enabled: authStatus === 'authenticated' && enabled,
        staleTime: 15 * 1000,
        refetchOnMount: 'always',
    });
}

import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyConsents } from '@/features/consents/api/consentsQueries';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    myNoticesResponseSchema,
    noticeAudienceOptionsSchema,
    noticeDetailResponseSchema,
    paginatedNoticesResponseSchema,
    userNoticeDetailResponseSchema,
} from '../schemas/noticeResponseSchemas';
import type {
    ApiUserNotice,
    CreateNoticePayload,
    NoticesListParams,
    UpdateNoticePayload,
} from '../types';
import { noticeKeys } from './noticeKeys';

export { noticeKeys };

export function useNoticesList(params: NoticesListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;

    return useQuery({
        queryKey: noticeKeys.list({
            page,
            limit,
            search,
            isActive: params.isActive,
            isBlocking: params.isBlocking,
        }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/notices', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                    ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
                    ...(params.isBlocking !== undefined ? { isBlocking: params.isBlocking } : {}),
                },
            });
            return paginatedNoticesResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function useNoticeDetail(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: noticeKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/notices/${id}`);
            return noticeDetailResponseSchema.parse(data).notice;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}

export function useNoticeAudienceOptions(enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: noticeKeys.audienceOptions(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/notices/audience-options');
            return noticeAudienceOptionsSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useCreateNotice() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateNoticePayload) => {
            const { data } = await apiClient.post<unknown>('/notices', payload);
            return noticeDetailResponseSchema.parse(data).notice;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: noticeKeys.all });
        },
    });
}

export function useUpdateNotice() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateNoticePayload }) => {
            const { data } = await apiClient.patch<unknown>(`/notices/${id}`, payload);
            return noticeDetailResponseSchema.parse(data).notice;
        },
        onSuccess: (updatedNotice, variables) => {
            queryClient.setQueryData(noticeKeys.detail(variables.id), updatedNotice);
            void queryClient.invalidateQueries({ queryKey: noticeKeys.all });
        },
    });
}

export function useDeleteNotice() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/notices/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.removeQueries({ queryKey: noticeKeys.detail(id) });
            void queryClient.invalidateQueries({ queryKey: noticeKeys.all });
        },
    });
}

export function useMyNotices(enabled = true) {
    const status = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();
    const { data: myConsents, isLoading: isLoadingConsents } = useMyConsents(
        Boolean(currentUser?.isEmailConfirmed) && enabled,
    );

    const permissionsEnabled =
        status === 'authenticated' &&
        currentUser?.isEmailConfirmed === true &&
        myConsents?.isCompliant === true;

    return useQuery({
        queryKey: noticeKeys.mine(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/notices/me');
            return myNoticesResponseSchema.parse(data).notices;
        },
        enabled: enabled && permissionsEnabled && !isLoadingConsents,
        staleTime: 15 * 1000,
        refetchInterval: 30 * 1000,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: 'always',
        refetchOnReconnect: 'always',
    });
}

export function useMarkNoticeViewed() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            const { data } = await apiClient.post<unknown>(`/notices/me/${id}/view`);
            return userNoticeDetailResponseSchema.parse(data).notice;
        },
        onSuccess: (updatedNotice) => {
            queryClient.setQueryData<ApiUserNotice[]>(noticeKeys.mine(), (current) =>
                current
                    ? current.map((notice) =>
                          notice.id === updatedNotice.id ? updatedNotice : notice,
                      )
                    : current,
            );
        },
    });
}

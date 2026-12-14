import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authKeys } from './useAuthQueries';

export interface ApiPermission {
    id: string;
    code: string;
    description: string;
    createdAt: string;
    updatedAt: string;
}

export interface PaginationMeta {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedPermissionsResponse {
    permissions: ApiPermission[];
    meta: PaginationMeta;
}

export interface PermissionsListParams {
    page?: number;
    limit?: number;
    code?: string;
}

export interface PermissionMutationPayload {
    code: string;
    description: string;
}

export const permissionKeys = {
    all: ['permissions'] as const,
    lists: () => [...permissionKeys.all, 'list'] as const,
    list: (params: PermissionsListParams) => [...permissionKeys.lists(), params] as const,
    detail: (id: string) => [...permissionKeys.all, 'detail', id] as const,
    options: (code?: string) => [...permissionKeys.all, 'options', { code }] as const,
};

export function usePermissionsList(params: PermissionsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const code = params.code?.trim() || undefined;

    return useQuery({
        queryKey: permissionKeys.list({ page, limit, code }),
        queryFn: async () => {
            const { data } = await apiClient.get<PaginatedPermissionsResponse>('/permissions', {
                params: {
                    page,
                    limit,
                    ...(code ? { code } : {}),
                },
            });
            return data;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function usePermissionOptions(search = '', enabled = true) {
    const status = useAuthStore((s) => s.status);
    const code = search.trim() || undefined;

    return useQuery({
        queryKey: permissionKeys.options(code),
        queryFn: async () => {
            const { data } = await apiClient.get<PaginatedPermissionsResponse>('/permissions', {
                params: {
                    page: 1,
                    limit: 30,
                    ...(code ? { code } : {}),
                },
            });
            return data.permissions;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 60 * 1000,
    });
}

export function useCreatePermission() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: PermissionMutationPayload) => {
            const { data } = await apiClient.post<{ permission: ApiPermission }>(
                '/permissions',
                payload,
            );
            return data.permission;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.all });
        },
    });
}

export function useUpdatePermission() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: Partial<PermissionMutationPayload>;
        }) => {
            const { data } = await apiClient.patch<{ permission: ApiPermission }>(
                `/permissions/${id}`,
                payload,
            );
            return data.permission;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.all });
            void queryClient.invalidateQueries({ queryKey: permissionKeys.detail(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useDeletePermission() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/permissions/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.all });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

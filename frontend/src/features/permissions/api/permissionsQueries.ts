import { authKeys } from '@/features/auth/api/authKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    paginatedPermissionsResponseSchema,
    permissionDetailResponseSchema,
} from '../schemas/permissionResponseSchemas';
import type { PermissionMutationPayload, PermissionsListParams } from '../types';
import { permissionKeys } from './permissionKeys';

export { permissionKeys };

export function usePermissionsList(params: PermissionsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const code = params.code?.trim() || undefined;

    return useQuery({
        queryKey: permissionKeys.list({ page, limit, code }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/permissions', {
                params: {
                    page,
                    limit,
                    ...(code ? { code } : {}),
                },
            });
            return paginatedPermissionsResponseSchema.parse(data);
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
            const { data } = await apiClient.get<unknown>('/permissions', {
                params: {
                    page: 1,
                    limit: 30,
                    ...(code ? { code } : {}),
                },
            });
            return paginatedPermissionsResponseSchema.parse(data).permissions;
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
            const { data } = await apiClient.post<unknown>('/permissions', payload);
            return permissionDetailResponseSchema.parse(data).permission;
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
            const { data } = await apiClient.patch<unknown>(`/permissions/${id}`, payload);
            return permissionDetailResponseSchema.parse(data).permission;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.all });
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

import { authKeys } from '@/features/auth/api/authKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    paginatedPermissionsCatalogResponseSchema,
    paginatedPermissionsResponseSchema,
    permissionDetailResponseSchema,
} from '../schemas/permissionResponseSchemas';
import type {
    PermissionMutationPayload,
    PermissionsCatalogParams,
    PermissionsListParams,
} from '../types';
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

export function usePermissionCatalog(params: PermissionsCatalogParams = {}, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 25;
    const search = params.search?.trim() || undefined;
    const resource = params.resource?.trim() || undefined;

    return useQuery({
        queryKey: permissionKeys.catalog({ page, limit, search: search ?? '', resource: resource ?? '' }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/permissions/catalog', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                    ...(resource ? { resource } : {}),
                },
            });
            return paginatedPermissionsCatalogResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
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

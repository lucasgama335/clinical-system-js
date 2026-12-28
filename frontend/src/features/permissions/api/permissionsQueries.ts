import { authKeys } from '@/features/auth/api/authKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    paginatedPermissionTemplatesResponseSchema,
    paginatedPermissionsCatalogResponseSchema,
    paginatedPermissionsResponseSchema,
    permissionDetailResponseSchema,
    permissionTemplateDetailResponseSchema,
} from '../schemas/permissionResponseSchemas';
import type {
    PermissionMutationPayload,
    PermissionsCatalogParams,
    PermissionsListParams,
    PermissionTemplatesListParams,
    SavePermissionTemplatePayload,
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

export function usePermissionTemplates(
    params: PermissionTemplatesListParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;

    return useQuery({
        queryKey: permissionKeys.templatesList({ page, limit, search: search ?? '' }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/permissions/templates', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                },
            });
            return paginatedPermissionTemplatesResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function usePermissionTemplateDetail(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: permissionKeys.templateDetail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/permissions/templates/${id}`);
            return permissionTemplateDetailResponseSchema.parse(data).template;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}

export function useCreatePermissionTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SavePermissionTemplatePayload) => {
            const { data } = await apiClient.post<unknown>('/permissions/templates', payload);
            return permissionTemplateDetailResponseSchema.parse(data).template;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.templatesAll() });
        },
    });
}

export function useUpdatePermissionTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: Partial<SavePermissionTemplatePayload>;
        }) => {
            const { data } = await apiClient.patch<unknown>(`/permissions/templates/${id}`, payload);
            return permissionTemplateDetailResponseSchema.parse(data).template;
        },
        onSuccess: (template) => {
            queryClient.setQueryData(permissionKeys.templateDetail(template.id), template);
            void queryClient.invalidateQueries({ queryKey: permissionKeys.templatesAll() });
        },
    });
}

export function useDeletePermissionTemplate() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/permissions/templates/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: permissionKeys.templatesAll() });
        },
    });
}

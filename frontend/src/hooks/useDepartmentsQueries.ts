import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authKeys } from './useAuthQueries';
import type { ApiPermission, PaginationMeta } from './usePermissionsQueries';

export interface ApiDepartment {
    id: string;
    name: string;
    description: string | null;
    createdById: string | null;
    updatedById: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ApiDepartmentWithPermissions extends ApiDepartment {
    permissions: ApiPermission[] | null;
}

export interface PaginatedDepartmentsResponse {
    departments: ApiDepartment[];
    meta: PaginationMeta;
}

export interface DepartmentsListParams {
    page?: number;
    limit?: number;
    name?: string;
}

export interface CreateDepartmentPayload {
    name: string;
    description: string | null;
    permissions?: string[];
}

export interface UpdateDepartmentPayload {
    name?: string;
    description?: string | null;
    permissions?: string[];
}

export const departmentKeys = {
    all: ['departments'] as const,
    lists: () => [...departmentKeys.all, 'list'] as const,
    list: (params: DepartmentsListParams) => [...departmentKeys.lists(), params] as const,
    options: (name?: string) => [...departmentKeys.all, 'options', { name }] as const,
    detail: (id: string) => [...departmentKeys.all, 'detail', id] as const,
};

export function useDepartmentsList(params: DepartmentsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const name = params.name?.trim() || undefined;

    return useQuery({
        queryKey: departmentKeys.list({ page, limit, name }),
        queryFn: async () => {
            const { data } = await apiClient.get<PaginatedDepartmentsResponse>('/departments', {
                params: {
                    page,
                    limit,
                    ...(name ? { name } : {}),
                },
            });
            return data;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}

export function useDepartmentOptions(search = '', enabled = true) {
    const status = useAuthStore((s) => s.status);
    const name = search.trim() || undefined;

    return useQuery({
        queryKey: departmentKeys.options(name),
        queryFn: async () => {
            const { data } = await apiClient.get<PaginatedDepartmentsResponse>('/departments', {
                params: {
                    page: 1,
                    limit: 30,
                    ...(name ? { name } : {}),
                },
            });
            return data.departments;
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 60 * 1000,
    });
}

export function useDepartmentDetail(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: departmentKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<{ department: ApiDepartmentWithPermissions }>(
                `/departments/${id}`,
            );
            return data.department;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}

export function useCreateDepartment() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: CreateDepartmentPayload) => {
            const { data } = await apiClient.post<{ department: ApiDepartmentWithPermissions }>(
                '/departments',
                payload,
            );
            return data.department;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: departmentKeys.all });
        },
    });
}

export function useUpdateDepartment() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateDepartmentPayload }) => {
            const { data } = await apiClient.patch<{ department: ApiDepartmentWithPermissions }>(
                `/departments/${id}`,
                payload,
            );
            return data.department;
        },
        onSuccess: (updatedDepartment, variables) => {
            queryClient.setQueryData(departmentKeys.detail(variables.id), updatedDepartment);
            void queryClient.invalidateQueries({ queryKey: departmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: departmentKeys.options() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useDeleteDepartment() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/departments/${id}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: departmentKeys.all });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

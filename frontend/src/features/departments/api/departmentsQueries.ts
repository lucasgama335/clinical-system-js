import { authKeys } from '@/features/auth/api/authKeys';
import { patientKeys } from '@/features/patients/api/patientKeys';
import { userKeys } from '@/features/users/api/userKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    departmentDetailResponseSchema,
    paginatedDepartmentsResponseSchema,
} from '../schemas/departmentResponseSchemas';
import type {
    CreateDepartmentPayload,
    DepartmentsListParams,
    UpdateDepartmentPayload,
} from '../types';
import { departmentKeys } from './departmentKeys';
export { departmentKeys };
export function useDepartmentsList(params: DepartmentsListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const name = params.name?.trim() || undefined;
    return useQuery({
        queryKey: departmentKeys.list({ page, limit, name }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/departments', {
                params: {
                    page,
                    limit,
                    ...(name ? { name } : {}),
                },
            });
            return paginatedDepartmentsResponseSchema.parse(data);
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
            const { data } = await apiClient.get<unknown>('/departments', {
                params: {
                    page: 1,
                    limit: 30,
                    ...(name ? { name } : {}),
                },
            });
            return paginatedDepartmentsResponseSchema.parse(data).departments;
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
            const { data } = await apiClient.get<unknown>(`/departments/${id}`);
            return departmentDetailResponseSchema.parse(data).department;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}
export function useCreateDepartment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreateDepartmentPayload) => {
            const { data } = await apiClient.post<unknown>('/departments', payload);
            return departmentDetailResponseSchema.parse(data).department;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: departmentKeys.all });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
        },
    });
}
export function useUpdateDepartment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateDepartmentPayload }) => {
            const { data } = await apiClient.patch<unknown>(`/departments/${id}`, payload);
            return departmentDetailResponseSchema.parse(data).department;
        },
        onSuccess: (updatedDepartment, variables) => {
            queryClient.setQueryData(departmentKeys.detail(variables.id), updatedDepartment);
            void queryClient.invalidateQueries({ queryKey: departmentKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: departmentKeys.optionsAll() });
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.departments() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
        },
    });
}
export function useDeleteDepartment() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/departments/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.removeQueries({ queryKey: departmentKeys.detail(id) });
            void queryClient.invalidateQueries({ queryKey: departmentKeys.all });
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.departments() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
        },
    });
}

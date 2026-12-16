import { authKeys } from '@/features/auth/api/authKeys';
import { patientKeys } from '@/features/patients/api/patientKeys';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { messageResponseSchema } from '@/shared/validations/apiSchemas';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    apiUserSchema,
    paginatedUsersResponseSchema,
    userAccessOverviewSchema,
} from '../schemas/userResponseSchemas';
import type { RegisterUserPayload, UpdateUserPayload, UsersListParams } from '../types';
import { userKeys } from './userKeys';
export { userKeys };
export function useUsersList(params: UsersListParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;
    const isEmailConfirmed = params.isEmailConfirmed;
    const isActive = params.isActive;
    return useQuery({
        queryKey: userKeys.list({ page, limit, search, isEmailConfirmed, isActive }),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/users', {
                params: {
                    page,
                    limit,
                    ...(search ? { search } : {}),
                    ...(typeof isEmailConfirmed === 'boolean'
                        ? { isEmailConfirmed: String(isEmailConfirmed) }
                        : {}),
                    ...(typeof isActive === 'boolean' ? { isActive: String(isActive) } : {}),
                },
            });
            return paginatedUsersResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        placeholderData: keepPreviousData,
        staleTime: 30 * 1000,
    });
}
export function useUserDetail(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: userKeys.detail(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/users/${id}`);
            return apiUserSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}
export function useRegisterUser() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: RegisterUserPayload) => {
            const { data } = await apiClient.post<unknown>('/users/register', payload);
            return apiUserSchema.parse(data);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
        },
    });
}
export function useUpdateUser() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, payload }: { id: string; payload: UpdateUserPayload }) => {
            const { data } = await apiClient.patch<unknown>(`/users/${id}`, payload);
            return apiUserSchema.parse(data);
        },
        onSuccess: (updatedUser, variables) => {
            queryClient.setQueryData(userKeys.detail(variables.id), updatedUser);
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.me() });
        },
    });
}
export function useDeleteUser() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            await apiClient.delete(`/users/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.removeQueries({ queryKey: userKeys.detail(id) });
            queryClient.removeQueries({ queryKey: userKeys.access(id) });
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
        },
    });
}
export function useUserAccess(id: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: userKeys.access(id ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/userAccess/${id}`);
            return userAccessOverviewSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}
export function useSetUserDepartments() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, departments }: { id: string; departments: string[] }) => {
            const { data } = await apiClient.put<unknown>(`/userAccess/${id}/departments`, {
                departments,
            });
            return data;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.departments() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.evolutionDepartments() });
        },
    });
}
export function useSetUserDirectPermissions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, permissions }: { id: string; permissions: string[] }) => {
            const { data } = await apiClient.post<unknown>(`/userAccess/${id}`, { permissions });
            return data;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}
export function useSetUserDeniedPermissions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, permissions }: { id: string; permissions: string[] }) => {
            const { data } = await apiClient.post<unknown>(`/userAccess/deny/${id}`, {
                permissions,
            });
            return data;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}
export function useUpdateUserStatus() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
            const { data } = await apiClient.patch<unknown>(`/users/${id}/status`, { isActive });
            return apiUserSchema.parse(data);
        },
        onSuccess: (updatedUser, variables) => {
            queryClient.setQueryData(userKeys.detail(variables.id), updatedUser);
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
        },
    });
}
export function useChangeUserEmail() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, email }: { id: string; email: string }) => {
            const { data } = await apiClient.patch<unknown>(`/users/${id}/email`, { email });
            return apiUserSchema.parse(data);
        },
        onSuccess: (updatedUser, variables) => {
            queryClient.setQueryData(userKeys.detail(variables.id), updatedUser);
            void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
        },
    });
}
export function useRevokeUserSessions() {
    return useMutation({
        mutationFn: async (id: string) => {
            const { data } = await apiClient.post<unknown>(`/users/${id}/revoke-sessions`);
            return messageResponseSchema.parse(data);
        },
    });
}

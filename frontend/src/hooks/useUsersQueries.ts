import { apiClient } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authKeys, type AuthenticatedUser } from './useAuthQueries';
import type { ApiDepartment } from './useDepartmentsQueries';
import type { ApiPermission, PaginationMeta } from './usePermissionsQueries';

export type ApiUser = AuthenticatedUser;

export interface PaginatedUsersResponse {
    users: ApiUser[];
    meta: PaginationMeta;
}

export interface UsersListParams {
    page?: number;
    limit?: number;
    search?: string;
    isEmailConfirmed?: boolean;
    isActive?: boolean;
}

export interface RegisterUserPayload {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    password: string;
    passwordConfirmation: string;
    departments?: string[];
}

export interface UpdateUserPayload {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string | null;
}

export interface UserAccessOverview {
    user: ApiUser;
    isSuperUser: boolean;
    departments: ApiDepartment[];
    directPermissions: ApiPermission[];
    departmentPermissions: ApiPermission[];
    deniedPermissions: ApiPermission[];
    effectivePermissions: ApiPermission[];
}

export const userKeys = {
    all: ['users'] as const,
    lists: () => [...userKeys.all, 'list'] as const,
    list: (params: UsersListParams) => [...userKeys.lists(), params] as const,
    detail: (id: string) => [...userKeys.all, 'detail', id] as const,
    access: (id: string) => [...userKeys.all, 'access', id] as const,
};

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
            const { data } = await apiClient.get<PaginatedUsersResponse>('/users', {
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
            return data;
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
            const { data } = await apiClient.get<ApiUser>(`/users/${id}`);
            return data;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}

export function useRegisterUser() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: RegisterUserPayload) => {
            const { data } = await apiClient.post<ApiUser>('/users/register', payload);
            return data;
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
            const { data } = await apiClient.patch<ApiUser>(`/users/${id}`, payload);
            return data;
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
            const { data } = await apiClient.get<UserAccessOverview>(`/userAccess/${id}`);
            return data;
        },
        enabled: status === 'authenticated' && Boolean(id) && enabled,
        staleTime: 30 * 1000,
    });
}

export function useSetUserDepartments() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, departments }: { id: string; departments: string[] }) => {
            const { data } = await apiClient.put(`/userAccess/${id}/departments`, { departments });
            return data;
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: userKeys.access(variables.id) });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useSetUserDirectPermissions() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, permissions }: { id: string; permissions: string[] }) => {
            const { data } = await apiClient.post(`/userAccess/${id}`, { permissions });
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
            const { data } = await apiClient.post(`/userAccess/deny/${id}`, { permissions });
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
            const { data } = await apiClient.patch<ApiUser>(`/users/${id}/status`, { isActive });
            return data;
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
            const { data } = await apiClient.patch<ApiUser>(`/users/${id}/email`, { email });
            return data;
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
            const { data } = await apiClient.post<{ message: string }>(
                `/users/${id}/revoke-sessions`,
            );
            return data;
        },
    });
}

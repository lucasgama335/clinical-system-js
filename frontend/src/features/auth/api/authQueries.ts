import { clearAvatarObjectUrlCache } from '@/features/uploads/utils/avatarObjectUrlCache';
import { apiClient, invalidateLocalSession, syncAccessToken } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { messageResponseSchema } from '@/shared/validations/apiSchemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    authenticatedUserSchema,
    loginResponseSchema,
    myDepartmentsResponseSchema,
    userPermissionsResponseSchema,
    verifyTwoFactorResponseSchema,
} from '../schemas/authResponseSchemas';
import type {
    LoginPayload,
    ResetPasswordPayload,
    UserPermissionsResponse,
    VerifyTwoFactorPayload,
} from '../types';
import { authKeys } from './authKeys';

export async function fetchMyPermissions(): Promise<UserPermissionsResponse> {
    const { data } = await apiClient.get<unknown>('/users/me/permission');
    return userPermissionsResponseSchema.parse(data);
}

export async function logoutRequest(): Promise<void> {
    await apiClient.post('/auth/logout');
}

export function useCurrentUser() {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: authKeys.me(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/users/me');
            return authenticatedUserSchema.parse(data);
        },
        enabled: status === 'authenticated',
        staleTime: 60 * 1000,
        refetchOnMount: 'always',
        refetchOnWindowFocus: 'always',
        refetchOnReconnect: 'always',
        retry: false,
    });
}

export function useMyDepartments(enabled = true) {
    const status = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();
    return useQuery({
        queryKey: authKeys.departments(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/users/me/departments');
            return myDepartmentsResponseSchema.parse(data).departments;
        },
        enabled: status === 'authenticated' && currentUser?.isEmailConfirmed === true && enabled,
        staleTime: 60 * 1000,
    });
}

export function useLogin() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: LoginPayload) => {
            const { data } = await apiClient.post<unknown>('/auth/login', payload);
            return loginResponseSchema.parse(data);
        },
        onSuccess: (data) => {
            if (data.requiresTwoFactor) return;
            clearAvatarObjectUrlCache();
            queryClient.clear();
            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken, true, data.user.id);
        },
    });
}

export function useVerifyTwoFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: VerifyTwoFactorPayload) => {
            const { data } = await apiClient.post<unknown>('/auth/2fa/verify', payload);
            return verifyTwoFactorResponseSchema.parse(data);
        },
        onSuccess: (data) => {
            clearAvatarObjectUrlCache();
            queryClient.clear();
            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken, true, data.user.id);
        },
    });
}

export function useForgotPassword() {
    return useMutation({
        mutationFn: async (email: string) => {
            await apiClient.post('/auth/forgot-password', { email });
        },
    });
}

export function useResetPassword() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: ResetPasswordPayload) => {
            await apiClient.post('/auth/reset-password', payload);
        },
        onSuccess: () => {
            invalidateLocalSession(true);
            queryClient.clear();
        },
    });
}

export function useConfirmEmail() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (token: string) => {
            await apiClient.post('/users/confirm-email', { token });
        },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: authKeys.me() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.departments() });
        },
    });
}

export function useResendConfirmationEmail() {
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<unknown>('/users/resend-confirmation-email');
            return messageResponseSchema.parse(data);
        },
    });
}

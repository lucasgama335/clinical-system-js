import type { ApiDepartment } from '@/features/departments/types';
import { apiClient, invalidateLocalSession, syncAccessToken } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
    ApiSession,
    ApiTrustedDevice,
    AuthenticatedUser,
    ChangePasswordPayload,
    ChangePasswordResponse,
    ConfirmTwoFactorPayload,
    DisableTwoFactorPayload,
    LoginPayload,
    LoginResponse,
    RegenerateBackupCodesPayload,
    ResetPasswordPayload,
    TwoFactorSetupResponse,
    TwoFactorStatusResponse,
    UpdateOwnProfilePayload,
    VerifyTwoFactorPayload,
    VerifyTwoFactorResponse,
} from '../types';
import { authKeys } from './authKeys';

export function useCurrentUser() {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: authKeys.me(),
        queryFn: async () => {
            const { data } = await apiClient.get<AuthenticatedUser>('/users/me');
            return data;
        },
        enabled: status === 'authenticated',
        staleTime: 60 * 1000,
        refetchOnWindowFocus: 'always',
        retry: false,
    });
}

export function useMyDepartments(enabled = true) {
    const status = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();
    return useQuery({
        queryKey: authKeys.departments(),
        queryFn: async () => {
            const { data } = await apiClient.get<{ departments: ApiDepartment[] }>(
                '/users/me/departments',
            );
            return data.departments;
        },
        enabled: status === 'authenticated' && currentUser?.isEmailConfirmed === true && enabled,
        staleTime: 60 * 1000,
    });
}

export function useLogin() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: LoginPayload) => {
            const { data } = await apiClient.post<LoginResponse>('/auth/login', payload);
            return data;
        },
        onSuccess: (data) => {
            if (data.requiresTwoFactor) return;
            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken);
        },
    });
}

export function useVerifyTwoFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: VerifyTwoFactorPayload) => {
            const { data } = await apiClient.post<VerifyTwoFactorResponse>(
                '/auth/2fa/verify',
                payload,
            );
            return data;
        },
        onSuccess: (data) => {
            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken);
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
            const { data } = await apiClient.post<{ message: string }>(
                '/users/resend-confirmation-email',
            );
            return data;
        },
    });
}

export function useActiveSessions(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: authKeys.sessions(),
        queryFn: async () => {
            const { data } = await apiClient.get<{ sessions: ApiSession[] }>('/auth/sessions');
            return data.sessions;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useUpdateOwnProfile() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: UpdateOwnProfilePayload) => {
            const { data } = await apiClient.patch<AuthenticatedUser>('/users/me', payload);
            return data;
        },
        onSuccess: (updatedUser) => {
            queryClient.setQueryData(authKeys.me(), updatedUser);
        },
    });
}

export function useChangePassword() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: ChangePasswordPayload) => {
            const { data } = await apiClient.post<ChangePasswordResponse>(
                '/auth/change-password',
                payload,
            );
            return data;
        },
        onSuccess: (data) => {
            if (!data.accessToken) {
                invalidateLocalSession(true);
                queryClient.clear();
                return;
            }
            syncAccessToken(data.accessToken);
            queryClient.setQueryData(authKeys.me(), data.user);
            void queryClient.invalidateQueries({ queryKey: authKeys.sessions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

export function useRevokeSession() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (sessionId: string) => {
            await apiClient.delete(`/auth/sessions/${sessionId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.sessions() });
        },
    });
}

export function useLogoutOtherDevices() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<{
                message: string;
                accessToken?: string;
            }>('/auth/logout-all-devices', { keepCurrentSession: true });
            return data;
        },
        onSuccess: (data) => {
            if (data.accessToken) {
                syncAccessToken(data.accessToken);
            }
            void queryClient.invalidateQueries({ queryKey: authKeys.sessions() });
            void queryClient.invalidateQueries({ queryKey: authKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

export function useTwoFactorStatus(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: authKeys.twoFactorStatus(),
        queryFn: async () => {
            const { data } = await apiClient.get<TwoFactorStatusResponse>('/auth/2fa/status');
            return data;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useSetupTwoFactor() {
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<TwoFactorSetupResponse>('/auth/2fa/setup');
            return data;
        },
    });
}

export function useConfirmTwoFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: ConfirmTwoFactorPayload) => {
            const { data } = await apiClient.post<{ backupCodes: string[] }>(
                '/auth/2fa/confirm',
                payload,
            );
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.me() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

export function useDisableTwoFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: DisableTwoFactorPayload) => {
            await apiClient.post('/auth/2fa/disable', payload);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.me() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
            void queryClient.invalidateQueries({ queryKey: authKeys.trustedDevices() });
        },
    });
}

export function useRegenerateBackupCodes() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: RegenerateBackupCodesPayload) => {
            const { data } = await apiClient.post<{ backupCodes: string[] }>(
                '/auth/2fa/backup-codes/regenerate',
                payload,
            );
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

export function useTrustedDevices(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: authKeys.trustedDevices(),
        queryFn: async () => {
            const { data } = await apiClient.get<{ devices: ApiTrustedDevice[] }>(
                '/auth/trusted-devices',
            );
            return data.devices;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useRevokeTrustedDevice() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (deviceId: string) => {
            await apiClient.delete(`/auth/trusted-devices/${deviceId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

export function useRevokeAllTrustedDevices() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            await apiClient.delete('/auth/trusted-devices');
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: authKeys.twoFactorStatus() });
        },
    });
}

import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import { authKeys } from '@/features/auth/api/authKeys';
import { authenticatedUserSchema } from '@/features/auth/schemas/authResponseSchemas';
import type { AuthenticatedUser } from '@/features/auth/types';
import { evictAvatarObjectUrl } from '@/features/uploads/utils/avatarObjectUrlCache';
import { userKeys } from '@/features/users/api/userKeys';
import { apiClient, invalidateLocalSession, syncAccessToken } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    activeSessionsResponseSchema,
    backupCodesResponseSchema,
    changePasswordResponseSchema,
    logoutOtherDevicesResponseSchema,
    trustedDevicesResponseSchema,
    twoFactorSetupResponseSchema,
    twoFactorStatusResponseSchema,
} from '../schemas/profileResponseSchemas';
import type {
    ChangePasswordPayload,
    ConfirmTwoFactorPayload,
    DisableTwoFactorPayload,
    RegenerateBackupCodesPayload,
    UpdateOwnProfilePayload,
} from '../types';
import { profileKeys } from './profileKeys';

export function useActiveSessions(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: profileKeys.sessions(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/auth/sessions');
            return activeSessionsResponseSchema.parse(data).sessions;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useUpdateOwnProfile() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: UpdateOwnProfilePayload) => {
            const { data } = await apiClient.patch<unknown>('/users/me', payload);
            return authenticatedUserSchema.parse(data);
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
            const { data } = await apiClient.post<unknown>('/auth/change-password', payload);
            return changePasswordResponseSchema.parse(data);
        },
        onSuccess: (data) => {
            if (!data.accessToken) {
                invalidateLocalSession(true);
                queryClient.clear();
                return;
            }
            syncAccessToken(data.accessToken);
            queryClient.setQueryData(authKeys.me(), data.user);
            void queryClient.invalidateQueries({ queryKey: profileKeys.sessions() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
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
            void queryClient.invalidateQueries({ queryKey: profileKeys.sessions() });
        },
    });
}

export function useLogoutOtherDevices() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<unknown>('/auth/logout-all-devices', {
                keepCurrentSession: true,
            });
            return logoutOtherDevicesResponseSchema.parse(data);
        },
        onSuccess: (data) => {
            if (data.accessToken) {
                syncAccessToken(data.accessToken);
            }
            void queryClient.invalidateQueries({ queryKey: profileKeys.sessions() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
        },
    });
}

export function useTwoFactorStatus(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: profileKeys.twoFactorStatus(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/auth/2fa/status');
            return twoFactorStatusResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 30 * 1000,
    });
}

export function useSetupTwoFactor() {
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.post<unknown>('/auth/2fa/setup');
            return twoFactorSetupResponseSchema.parse(data);
        },
    });
}

export function useConfirmTwoFactor() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: ConfirmTwoFactorPayload) => {
            const { data } = await apiClient.post<unknown>('/auth/2fa/confirm', payload);
            return backupCodesResponseSchema.parse(data);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: authKeys.me() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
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
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.trustedDevices() });
        },
    });
}

export function useRegenerateBackupCodes() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: RegenerateBackupCodesPayload) => {
            const { data } = await apiClient.post<unknown>(
                '/auth/2fa/backup-codes/regenerate',
                payload,
            );
            return backupCodesResponseSchema.parse(data);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
        },
    });
}

export function useTrustedDevices(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: profileKeys.trustedDevices(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/auth/trusted-devices');
            return trustedDevicesResponseSchema.parse(data).devices;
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
            void queryClient.invalidateQueries({ queryKey: profileKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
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
            void queryClient.invalidateQueries({ queryKey: profileKeys.trustedDevices() });
            void queryClient.invalidateQueries({ queryKey: profileKeys.twoFactorStatus() });
        },
    });
}

function syncOwnAvatarCaches(
    queryClient: ReturnType<typeof useQueryClient>,
    updatedUser: AuthenticatedUser,
    previousUrl: string | null | undefined,
): void {
    if (previousUrl && previousUrl !== updatedUser.avatarUrl) {
        evictAvatarObjectUrl(previousUrl, true);
    }
    queryClient.setQueryData(authKeys.me(), updatedUser);
    void queryClient.invalidateQueries({ queryKey: userKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: userKeys.detail(updatedUser.id) });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.professionals() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.details() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
    void queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() });
}

export function useUpdateMyAvatar() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (uploadId: string) => {
            const { data } = await apiClient.put<unknown>('/users/me/avatar', { uploadId });
            return authenticatedUserSchema.parse(data);
        },
        onSuccess: (updatedUser) => {
            const previousUrl = queryClient.getQueryData<AuthenticatedUser>(
                authKeys.me(),
            )?.avatarUrl;
            syncOwnAvatarCaches(queryClient, updatedUser, previousUrl);
        },
    });
}

export function useRemoveMyAvatar() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            const { data } = await apiClient.delete<unknown>('/users/me/avatar');
            return authenticatedUserSchema.parse(data);
        },
        onSuccess: (updatedUser) => {
            const previousUrl = queryClient.getQueryData<AuthenticatedUser>(
                authKeys.me(),
            )?.avatarUrl;
            syncOwnAvatarCaches(queryClient, updatedUser, previousUrl);
        },
    });
}

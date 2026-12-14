import { apiClient, invalidateLocalSession, syncAccessToken } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMyConsents } from './useConsentsQueries';

export interface AuthenticatedUser {
    id: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    email: string;
    isEmailConfirmed: boolean;
    isSuperUser: boolean;
    isActive: boolean;
    isTwoFactorEnabled: boolean;
    tokensRevokedAt: string | null;
    createdAt: string;
    updatedAt: string;
    lastLoginAt: string | null;
}

export interface TwoFactorStatusResponse {
    isTwoFactorEnabled: boolean;
    remainingBackupCodes: number;
    trustedDevicesCount: number;
}

export interface TwoFactorSetupResponse {
    otpauthUrl: string;
    manualEntryKey: string;
    expiresInSeconds: number;
}

export interface ConfirmTwoFactorPayload {
    code: string;
    password: string;
}

export interface RegenerateBackupCodesPayload {
    password: string;
    code: string;
}

export type DisableTwoFactorPayload =
    | {
          password: string;
          code: string;
      }
    | {
          password: string;
          recoveryCode: string;
      };

export interface ApiTrustedDevice {
    id: string;
    userId: string;
    expiresAt: string;
    revokedAt: string | null;
    lastUsedAt: string | null;
    ipAddress: string;
    browser: string | null;
    os: string | null;
    deviceType: string | null;
    createdAt: string;
    isCurrent: boolean;
}

export interface UserPermissionsResponse {
    isSuperUser: boolean;
    permissions: string[];
}

export interface ApiSession {
    id: string;
    userId: string;
    expiresAt: string;
    isPersistent: boolean;
    revokedAt: string | null;
    ipAddress: string;
    city: string | null;
    region: string | null;
    country: string | null;
    browser: string | null;
    os: string | null;
    deviceType: string | null;
    createdAt: string;
    updatedAt: string;
    isCurrent: boolean;
}

export interface UpdateOwnProfilePayload {
    firstName: string;
    lastName: string;
    phone: string | null;
}

export interface ChangePasswordPayload {
    oldPassword: string;
    newPassword: string;
    passwordConfirmation: string;
}

export interface ChangePasswordResponse {
    user: AuthenticatedUser;
    accessToken: string | null;
}

export const authKeys = {
    all: ['auth'] as const,
    me: () => [...authKeys.all, 'me'] as const,
    permissions: () => [...authKeys.all, 'permissions'] as const,
    sessions: () => [...authKeys.all, 'sessions'] as const,
    twoFactorStatus: () => [...authKeys.all, '2fa-status'] as const,
    trustedDevices: () => [...authKeys.all, 'trusted-devices'] as const,
};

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
        refetchOnWindowFocus: 'always', // Detecta revogação assim que o usuário volta para a aba/dispositivo
        retry: false,
    });
}

export function useMyPermissions() {
    const status = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();
    const { data: myConsents, isLoading: isLoadingConsents } = useMyConsents(
        Boolean(currentUser?.isEmailConfirmed),
    );

    const permissionsEnabled =
        status === 'authenticated' &&
        currentUser?.isEmailConfirmed === true &&
        myConsents?.isCompliant === true;

    const query = useQuery({
        queryKey: authKeys.permissions(),
        queryFn: async () => {
            const { data } = await apiClient.get<UserPermissionsResponse>('/users/me/permission');
            return data;
        },
        enabled: permissionsEnabled,
        staleTime: 60 * 1000, // 1 min
    });

    const can = (permissionCode: string): boolean => {
        if (!query.data) return false;
        return (
            query.data.isSuperUser ||
            query.data.permissions.includes('*') ||
            query.data.permissions.includes(permissionCode)
        );
    };

    const canAll = (codes: string[]): boolean => codes.every((code) => can(code));
    const canAny = (codes: string[]): boolean => codes.some((code) => can(code));

    return {
        ...query,
        isLoading: query.isLoading || (permissionsEnabled && isLoadingConsents),
        can,
        canAll,
        canAny,
    };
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
            // Atualiza a fonte única da verdade em memória — reflete em DashboardLayout, HomePage e ProfilePage na hora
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
                // Sem sessão própria válida para preservar: o backend revogou tudo e limpou os cookies
                invalidateLocalSession(true);
                queryClient.clear();
                return;
            }

            // O backend revoga os accessTokens antigos no Redis e devolve um novo para manter a sessão atual viva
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

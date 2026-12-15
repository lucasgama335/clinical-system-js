import { authKeys } from '@/features/auth/api/authKeys';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
    ApiUserConsent,
    ConsentType,
    RegisterConsentPayload,
    RegisterConsentsBatchPayload,
    UserConsentsOverview,
} from '../types';

export const consentKeys = {
    all: ['consents'] as const,
    me: () => [...consentKeys.all, 'me'] as const,
    byUser: (userId: string) => [...consentKeys.all, 'user', userId] as const,
};

export function useMyConsents(enabled = true) {
    const authStatus = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();

    return useQuery({
        queryKey: consentKeys.me(),
        queryFn: async () => {
            const { data } = await apiClient.get<UserConsentsOverview>('/consents/me');
            return data;
        },
        enabled:
            authStatus === 'authenticated' && currentUser?.isEmailConfirmed === true && enabled,
        staleTime: 60 * 1000,
    });
}

export function useRegisterConsent() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: RegisterConsentPayload) => {
            const { data } = await apiClient.post<ApiUserConsent>('/consents/me', payload);
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: consentKeys.me() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useRegisterConsentsBatch() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: RegisterConsentsBatchPayload) => {
            const { data } = await apiClient.post<UserConsentsOverview>(
                '/consents/me/batch',
                payload,
            );
            return data;
        },
        onSuccess: (updatedOverview) => {
            queryClient.setQueryData(consentKeys.me(), updatedOverview);
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useRevokeConsent() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (type: ConsentType) => {
            const { data } = await apiClient.delete<ApiUserConsent>(`/consents/me/${type}`);
            return data;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: consentKeys.me() });
            void queryClient.invalidateQueries({ queryKey: authKeys.permissions() });
        },
    });
}

export function useUserConsents(userId: string | undefined, enabled = false) {
    const authStatus = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: consentKeys.byUser(userId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<UserConsentsOverview>(`/consents/users/${userId}`);
            return data;
        },
        enabled: authStatus === 'authenticated' && Boolean(userId) && enabled,
        staleTime: 30 * 1000,
    });
}
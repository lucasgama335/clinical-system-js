import { authKeys } from '@/features/auth/api/authKeys';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    apiUserConsentSchema,
    userConsentsOverviewSchema,
} from '../schemas/consentResponseSchemas';
import type {
    ConsentType,
    RegisterConsentPayload,
    RegisterConsentsBatchPayload,
} from '../types';
import { consentKeys } from './consentKeys';

export { consentKeys };

export function useMyConsents(enabled = true) {
    const authStatus = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();

    return useQuery({
        queryKey: consentKeys.me(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/consents/me');
            return userConsentsOverviewSchema.parse(data);
        },
        enabled:
            authStatus === 'authenticated' && currentUser?.isEmailConfirmed === true && enabled,
        staleTime: 60 * 1000,
        refetchOnMount: 'always',
        refetchOnWindowFocus: 'always',
        refetchOnReconnect: 'always',
    });
}

export function useRegisterConsent() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: RegisterConsentPayload) => {
            const { data } = await apiClient.post<unknown>('/consents/me', payload);
            return apiUserConsentSchema.parse(data);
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
            const { data } = await apiClient.post<unknown>('/consents/me/batch', payload);
            return userConsentsOverviewSchema.parse(data);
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
            const { data } = await apiClient.delete<unknown>(`/consents/me/${type}`);
            return apiUserConsentSchema.parse(data);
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
            const { data } = await apiClient.get<unknown>(`/consents/users/${userId}`);
            return userConsentsOverviewSchema.parse(data);
        },
        enabled: authStatus === 'authenticated' && Boolean(userId) && enabled,
        staleTime: 30 * 1000,
    });
}

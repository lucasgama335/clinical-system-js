import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientAccessGrantResponseSchema,
    patientAccessGrantsListResponseSchema,
    patientAccessResponseSchema,
} from '../schemas/patientResponseSchemas';
import type { CreatePatientAccessGrantPayload, ListPatientAccessGrantsParams } from '../types';
import { patientKeys } from './patientKeys';

function normalizeAccessGrantsParams(
    params: ListPatientAccessGrantsParams,
): ListPatientAccessGrantsParams {
    const granteeUserId = params.granteeUserId?.trim() || undefined;
    const patientId = params.patientId?.trim() || undefined;
    const includeExpired = params.includeExpired ? true : undefined;
    return {
        ...(granteeUserId ? { granteeUserId } : {}),
        ...(patientId ? { patientId } : {}),
        ...(includeExpired ? { includeExpired } : {}),
    };
}

export function usePatientAccess(enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.access(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/access');
            return patientAccessResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 60 * 1000,
    });
}

export function usePatientAccessGrants(params: ListPatientAccessGrantsParams, enabled = true) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeAccessGrantsParams(params);
    return useQuery({
        queryKey: patientKeys.accessGrants(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/access-grants', {
                params: {
                    ...normalized,
                    ...(normalized.includeExpired ? { includeExpired: 'true' } : {}),
                },
            });
            return patientAccessGrantsListResponseSchema.parse(data).grants;
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 15 * 1000,
    });
}

export function useCreatePatientAccessGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: CreatePatientAccessGrantPayload) => {
            const { data } = await apiClient.post<unknown>('/patients/access-grants', payload);
            return patientAccessGrantResponseSchema.parse(data).grant;
        },
        onSuccess: (created) => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.access() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.accessGrantsAll() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
            void queryClient.invalidateQueries({
                queryKey: patientKeys.detail(created.patient.id),
            });
        },
    });
}

export function useRevokePatientAccessGrant() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ grantId }: { grantId: string; patientId?: string }) => {
            await apiClient.delete(`/patients/access-grants/${grantId}`);
        },
        onSuccess: (_, variables) => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.access() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.accessGrantsAll() });
            void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
            if (variables.patientId) {
                void queryClient.invalidateQueries({
                    queryKey: patientKeys.detail(variables.patientId),
                });
            }
        },
    });
}

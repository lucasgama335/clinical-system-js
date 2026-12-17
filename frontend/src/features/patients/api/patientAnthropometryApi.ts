import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientAnthropometryListResponseSchema,
    patientAnthropometryResponseSchema,
} from '../schemas/anthropometrySchemas';
import type { SavePatientAnthropometryPayload } from '../types';
import { patientKeys } from './patientKeys';

const ANTHROPOMETRY_STALE_TIME_MS = 30 * 1000;

export function usePatientAnthropometryList(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.anthropometry(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/anthropometry`);
            return patientAnthropometryListResponseSchema.parse(data).assessments;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: ANTHROPOMETRY_STALE_TIME_MS,
    });
}

export function useCreatePatientAnthropometry(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SavePatientAnthropometryPayload) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/anthropometry`,
                payload,
            );
            return patientAnthropometryResponseSchema.parse(data).assessment;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.anthropometry(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function useUpdatePatientAnthropometry(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            assessmentId,
            payload,
        }: {
            assessmentId: string;
            payload: SavePatientAnthropometryPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/anthropometry/${assessmentId}`,
                payload,
            );
            return patientAnthropometryResponseSchema.parse(data).assessment;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.anthropometry(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function useDeletePatientAnthropometry(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (assessmentId: string) => {
            await apiClient.delete(`/patients/${patientId}/anthropometry/${assessmentId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.anthropometry(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

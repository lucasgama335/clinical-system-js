import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientOdontogramResponseSchema,
    patientOdontogramsListResponseSchema,
} from '../schemas/odontogramSchemas';
import type { SavePatientOdontogramPayload } from '../types';
import { patientKeys } from './patientKeys';

const ODONTOGRAM_STALE_TIME_MS = 30 * 1000;

export function usePatientOdontograms(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.odontograms(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/odontograms`);
            return patientOdontogramsListResponseSchema.parse(data).odontograms;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: ODONTOGRAM_STALE_TIME_MS,
    });
}

export function useCreatePatientOdontogram(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SavePatientOdontogramPayload) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/odontograms`,
                payload,
            );
            return patientOdontogramResponseSchema.parse(data).odontogram;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.odontograms(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
            void queryClient.invalidateQueries({ queryKey: [...patientKeys.all, 'budgets', patientId] });
        },
    });
}

export function useUpdatePatientOdontogram(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            odontogramId,
            payload,
        }: {
            odontogramId: string;
            payload: SavePatientOdontogramPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/odontograms/${odontogramId}`,
                payload,
            );
            return patientOdontogramResponseSchema.parse(data).odontogram;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.odontograms(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
            void queryClient.invalidateQueries({ queryKey: [...patientKeys.all, 'budgets', patientId] });
        },
    });
}

export function useDeletePatientOdontogram(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (odontogramId: string) => {
            await apiClient.delete(`/patients/${patientId}/odontograms/${odontogramId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.odontograms(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
            void queryClient.invalidateQueries({ queryKey: [...patientKeys.all, 'budgets', patientId] });
        },
    });
}

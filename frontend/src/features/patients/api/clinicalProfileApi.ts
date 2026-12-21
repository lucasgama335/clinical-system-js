import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { patientClinicalProfileResponseSchema } from '../schemas/patientResponseSchemas';
import type { UpsertPatientClinicalProfilePayload } from '../types';
import { patientKeys } from './patientKeys';

export function usePatientClinicalProfile(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.clinicalProfile(patientId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/clinical-profile`,
            );
            return patientClinicalProfileResponseSchema.parse(data).clinicalProfile;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: 60 * 1000,
    });
}

export function useUpsertPatientClinicalProfile() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            id,
            payload,
        }: {
            id: string;
            payload: UpsertPatientClinicalProfilePayload;
        }) => {
            const { data } = await apiClient.put<unknown>(
                `/patients/${id}/clinical-profile`,
                payload,
            );
            return patientClinicalProfileResponseSchema.parse(data).clinicalProfile;
        },
        onSuccess: (savedProfile, variables) => {
            queryClient.setQueryData(patientKeys.clinicalProfile(variables.id), savedProfile);
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(variables.id) });
        },
    });
}

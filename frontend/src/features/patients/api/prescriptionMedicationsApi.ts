import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    prescriptionMedicationResponseSchema,
    prescriptionMedicationsListResponseSchema,
} from '../schemas/patientDocumentsSchemas';
import type {
    PrescriptionMedicationsListQueryParams,
    SavePrescriptionMedicationPayload,
    UpdatePrescriptionMedicationPayload,
} from '../types';
import { patientKeys } from './patientKeys';

const MEDICATIONS_STALE_TIME_MS = 30 * 1000;

function normalizeParams(params: PrescriptionMedicationsListQueryParams) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const search = params.search?.trim() || undefined;
    return { page, limit, ...(search ? { search } : {}) };
}

export function usePrescriptionMedications(
    params: PrescriptionMedicationsListQueryParams = {},
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeParams(params);
    return useQuery({
        queryKey: patientKeys.prescriptionMedicationsList(normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/patients/prescription-medications', {
                params: normalized,
            });
            return prescriptionMedicationsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: MEDICATIONS_STALE_TIME_MS,
    });
}

export async function fetchPrescriptionMedications(
    params: PrescriptionMedicationsListQueryParams = {},
) {
    const normalized = normalizeParams(params);
    const { data } = await apiClient.get<unknown>('/patients/prescription-medications', {
        params: normalized,
    });
    return prescriptionMedicationsListResponseSchema.parse(data);
}

export function useCreatePrescriptionMedication() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SavePrescriptionMedicationPayload) => {
            const { data } = await apiClient.post<unknown>(
                '/patients/prescription-medications',
                payload,
            );
            return prescriptionMedicationResponseSchema.parse(data).medication;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.prescriptionMedicationsAll(),
            });
        },
    });
}

export function useUpdatePrescriptionMedication() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            medicationId,
            payload,
        }: {
            medicationId: string;
            payload: UpdatePrescriptionMedicationPayload;
        }) => {
            const { data } = await apiClient.put<unknown>(
                `/patients/prescription-medications/${medicationId}`,
                payload,
            );
            return prescriptionMedicationResponseSchema.parse(data).medication;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.prescriptionMedicationsAll(),
            });
        },
    });
}

export function useDeletePrescriptionMedication() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (medicationId: string) => {
            await apiClient.delete(`/patients/prescription-medications/${medicationId}`);
            return medicationId;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.prescriptionMedicationsAll(),
            });
        },
    });
}

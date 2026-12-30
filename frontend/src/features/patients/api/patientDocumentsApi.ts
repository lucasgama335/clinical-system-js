import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientDocumentSingleResponseSchema,
    patientDocumentsListResponseSchema,
} from '../schemas/patientDocumentsSchemas';
import type { PatientDocumentsFilterParams, SavePatientDocumentPayload } from '../types';
import { patientKeys } from './patientKeys';

const DOCUMENTS_STALE_TIME_MS = 30 * 1000;

function normalizeDocumentsParams(
    params: PatientDocumentsFilterParams,
): PatientDocumentsFilterParams {
    const page = params.page ?? 1;
    const limit = params.limit ?? 50;
    const type = params.type || undefined;
    const search = params.search?.trim() || undefined;
    return {
        page,
        limit,
        ...(type ? { type } : {}),
        ...(search ? { search } : {}),
    };
}

export function usePatientDocuments(
    patientId: string | undefined,
    params: PatientDocumentsFilterParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizeDocumentsParams(params);
    return useQuery({
        queryKey: patientKeys.documentList(patientId ?? '', normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/documents`, {
                params: normalized,
            });
            return patientDocumentsListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        staleTime: DOCUMENTS_STALE_TIME_MS,
    });
}

export function useCreatePatientDocument(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (payload: SavePatientDocumentPayload) => {
            const { data } = await apiClient.post<unknown>(
                `/patients/${patientId}/documents`,
                payload,
            );
            return patientDocumentSingleResponseSchema.parse(data).document;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.documents(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function useUpdatePatientDocument(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({
            documentId,
            payload,
        }: {
            documentId: string;
            payload: SavePatientDocumentPayload;
        }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/documents/${documentId}`,
                payload,
            );
            return patientDocumentSingleResponseSchema.parse(data).document;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.documents(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function useDeletePatientDocument(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (documentId: string) => {
            await apiClient.delete(`/patients/${patientId}/documents/${documentId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.documents(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export async function fetchPatientDocumentForPrint(patientId: string, documentId: string) {
    const { data } = await apiClient.get<unknown>(
        `/patients/${patientId}/documents/${documentId}/print`,
    );
    return patientDocumentSingleResponseSchema.parse(data).document;
}

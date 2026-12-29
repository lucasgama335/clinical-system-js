import { fetchUploadBlob, uploadPatientFileStream } from '@/features/uploads/api/uploadsApi';
import { apiClient } from '@/shared/api/httpClient';
import { openSafeBlobInNewTab } from '@/shared/utils/openSafeBlob';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    patientFileResponseSchema,
    patientFilesListResponseSchema,
    type ApiPatientFile,
    type PatientFilesFilterParams,
} from '../schemas/patientFilesSchemas';
import { patientKeys } from './patientKeys';

const PATIENT_FILES_STALE_TIME_MS = 30 * 1000;

function normalizePatientFilesParams(params: PatientFilesFilterParams): PatientFilesFilterParams {
    const limit = params.limit ?? 12;
    const page = params.page ?? 1;
    const search = params.search?.trim() || undefined;
    return {
        page,
        limit,
        ...(params.kind ? { kind: params.kind } : {}),
        ...(search ? { search } : {}),
    };
}

export function usePatientFiles(
    patientId: string | undefined,
    params: PatientFilesFilterParams,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    const normalized = normalizePatientFilesParams(params);
    return useQuery({
        queryKey: patientKeys.fileList(patientId ?? '', normalized),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/files`, {
                params: normalized,
            });
            return patientFilesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        placeholderData: keepPreviousData,
        staleTime: PATIENT_FILES_STALE_TIME_MS,
    });
}

export function useUploadPatientFile(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (input: {
            file: File;
            title?: string;
            description?: string;
            signal?: AbortSignal;
        }): Promise<ApiPatientFile> => {
            const uploaded = await uploadPatientFileStream({
                file: input.file,
                signal: input.signal,
            });
            const { data } = await apiClient.post<unknown>(`/patients/${patientId}/files`, {
                uploadId: uploaded.id,
                title: input.title?.trim() || null,
                description: input.description?.trim() || null,
            });
            return patientFileResponseSchema.parse(data).file;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.files(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function useDeletePatientFile(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (fileId: string) => {
            await apiClient.delete(`/patients/${patientId}/files/${fileId}`);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: patientKeys.files(patientId) });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export async function fetchPatientFileBlob(file: ApiPatientFile): Promise<Blob> {
    return fetchUploadBlob(file.contentUrl);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

export async function downloadPatientFile(file: ApiPatientFile): Promise<void> {
    const blob = await fetchPatientFileBlob(file);
    triggerBlobDownload(blob, file.originalFilename);
}

export async function openPatientFileInNewTab(file: ApiPatientFile): Promise<void> {
    // Pré-abre a aba sincronamente no gesto do usuário para evitar bloqueio de pop-up
    const previewWindow = window.open('', '_blank');
    if (previewWindow) {
        previewWindow.opener = null;
    }
    try {
        const blob = await fetchPatientFileBlob(file);
        openSafeBlobInNewTab(blob, file.originalFilename, previewWindow);
    } catch (error) {
        previewWindow?.close();
        throw error;
    }
}

import { sanitizeUploadHeaders } from '@/features/uploads/api/uploadsApi';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { resolveApiClientPath } from '@/features/uploads/utils/uploadUrl';
import {
    completePatientTomographyImportResponseSchema,
    createPatientTomographyImportResponseSchema,
    patientTomographiesListResponseSchema,
    patientTomographyDetailResponseSchema,
    patientTomographyImportsResponseSchema,
    savePatientTomographyAnnotationsResponseSchema,
    type PatientTomographyImportView,
    type PatientTomographyUploadTarget,
    type TomographyAnnotation,
} from '../schemas/tomographySchemas';
import { patientKeys } from './patientKeys';

const TOMOGRAPHIES_STALE_TIME_MS = 30 * 1000;
const ACTIVE_IMPORT_STATUSES = new Set(['pending_upload', 'queued', 'processing']);

export function usePatientTomographies(
    patientId: string | undefined,
    params: { page: number; limit: number },
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.tomographyList(patientId ?? '', params),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(`/patients/${patientId}/tomographies`, {
                params,
            });
            return patientTomographiesListResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        placeholderData: keepPreviousData,
        staleTime: TOMOGRAPHIES_STALE_TIME_MS,
    });
}

export function usePatientTomographyDetail(
    patientId: string | undefined,
    tomographyId: string | undefined,
    enabled = true,
) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.tomographyDetail(patientId ?? '', tomographyId ?? ''),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/tomographies/${tomographyId}`,
            );
            return patientTomographyDetailResponseSchema.parse(data).tomography;
        },
        enabled:
            status === 'authenticated' && Boolean(patientId) && Boolean(tomographyId) && enabled,
        staleTime: TOMOGRAPHIES_STALE_TIME_MS,
    });
}

export function usePatientTomographyImports(patientId: string | undefined, enabled = true) {
    const status = useAuthStore((s) => s.status);
    return useQuery({
        queryKey: patientKeys.tomographyImports(patientId ?? '', false),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>(
                `/patients/${patientId}/tomographies/imports`,
            );
            return patientTomographyImportsResponseSchema.parse(data).imports;
        },
        enabled: status === 'authenticated' && Boolean(patientId) && enabled,
        refetchInterval: (query) => {
            const imports = query.state.data;
            if (!imports) return false;
            return imports.some((item) => ACTIVE_IMPORT_STATUSES.has(item.status)) ? 2500 : false;
        },
        refetchIntervalInBackground: false,
    });
}

function uploadArchiveToTarget(
    target: PatientTomographyUploadTarget,
    file: File,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
): Promise<void> {
    if (target.strategy === 'local') {
        const localPutPath = resolveApiClientPath(target.uploadUrl, apiClient.defaults.baseURL);
        return apiClient
            .put(localPutPath, file, {
                headers: target.headers,
                timeout: 0,
                signal,
                onUploadProgress: (event) => {
                    if (!onProgress) return;
                    const total = event.total ?? file.size;
                    if (total > 0 && typeof event.loaded === 'number') {
                        onProgress(Math.min(100, Math.round((event.loaded / total) * 100)));
                    }
                },
            })
            .then(() => undefined);
    }

    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException('Envio cancelado.', 'AbortError'));
            return;
        }
        const xhr = new XMLHttpRequest();
        xhr.open(target.method, target.uploadUrl);
        xhr.timeout = 15 * 60 * 1000;
        const safeHeaders = sanitizeUploadHeaders(target.headers);
        for (const [key, value] of Object.entries(safeHeaders)) {
            xhr.setRequestHeader(key, value);
        }
        xhr.upload.onprogress = (event) => {
            if (onProgress && event.lengthComputable && event.total > 0) {
                onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
            }
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                onProgress?.(100);
                resolve();
            } else {
                reject(new Error(`Falha ao enviar o arquivo para o armazenamento (${xhr.status}).`));
            }
        };
        xhr.onerror = () => reject(new Error('Falha de rede ao enviar o arquivo.'));
        xhr.ontimeout = () =>
            reject(new Error('Tempo limite excedido ao enviar o arquivo para o armazenamento.'));
        xhr.onabort = () => reject(new DOMException('Envio cancelado.', 'AbortError'));

        const handleAbort = () => xhr.abort();
        signal?.addEventListener('abort', handleAbort, { once: true });
        xhr.onloadend = () => signal?.removeEventListener('abort', handleAbort);
        xhr.send(file);
    });
}

export function useUploadPatientTomographyArchive(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (input: {
            title: string;
            file: File;
            onProgress?: (percent: number) => void;
            signal?: AbortSignal;
        }): Promise<PatientTomographyImportView> => {
            const { data: initData } = await apiClient.post<unknown>(
                `/patients/${patientId}/tomographies/imports`,
                {
                    title: input.title,
                    originalFilename: input.file.name,
                    sizeBytes: input.file.size,
                },
                { signal: input.signal },
            );
            const init = createPatientTomographyImportResponseSchema.parse(initData);
            await uploadArchiveToTarget(init.target, input.file, input.onProgress, input.signal);

            const { data: completeData } = await apiClient.post<unknown>(
                `/patients/${patientId}/tomographies/imports/${init.import.id}/complete`,
                {},
                { signal: input.signal },
            );
            return completePatientTomographyImportResponseSchema.parse(completeData).import;
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.tomographyImports(patientId, false),
            });
        },
    });
}

export function useUpdatePatientTomographyTitle(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ tomographyId, title }: { tomographyId: string; title: string }) => {
            const { data } = await apiClient.patch<unknown>(
                `/patients/${patientId}/tomographies/${tomographyId}`,
                { title },
            );
            return patientTomographyDetailResponseSchema.parse(data).tomography;
        },
        onSuccess: (updated) => {
            queryClient.setQueryData(
                patientKeys.tomographyDetail(patientId, updated.id),
                updated,
            );
            void queryClient.invalidateQueries({
                queryKey: patientKeys.tomographies(patientId),
            });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export async function savePatientTomographyAnnotations(
    patientId: string,
    tomographyId: string,
    annotations: TomographyAnnotation[],
): Promise<TomographyAnnotation[]> {
    const { data } = await apiClient.put<unknown>(
        `/patients/${patientId}/tomographies/${tomographyId}/annotations`,
        { annotations },
    );
    return savePatientTomographyAnnotationsResponseSchema.parse(data).annotations;
}

export function useDeletePatientTomography(patientId: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (tomographyId: string) => {
            await apiClient.delete(`/patients/${patientId}/tomographies/${tomographyId}`);
        },
        onSuccess: (_, tomographyId) => {
            void queryClient.invalidateQueries({
                queryKey: patientKeys.tomographies(patientId),
            });
            void queryClient.removeQueries({
                queryKey: patientKeys.tomographyDetail(patientId, tomographyId),
            });
            void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        },
    });
}

export function isActiveTomographyImport(item: PatientTomographyImportView): boolean {
    return ACTIVE_IMPORT_STATUSES.has(item.status);
}

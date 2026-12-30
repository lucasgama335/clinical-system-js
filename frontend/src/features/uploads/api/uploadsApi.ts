import {
    apiClient,
    getApiErrorCode,
    getApiErrorMessage,
    getApiErrorStatus,
} from '@/shared/api/httpClient';
import axios from 'axios';
import { LOCAL_UPLOAD_TIMEOUT_MS, type UploadPurpose } from '../constants/uploadConstants';
import {
    completeUploadResponseSchema,
    initUploadResponseSchema,
    type UploadSummary,
} from '../schemas/uploadSchemas';
import {
    getOrFetchAvatarObjectUrl,
    type AvatarFetchErrorMeta,
} from '../utils/avatarObjectUrlCache';
import { putUploadBinary } from '../utils/putUploadBinary';
import { resolveApiClientPath } from '../utils/uploadUrl';
import { validateAvatarFile } from '../utils/validateAvatarFile';
import { validateCouncilDocumentFile } from '../utils/validateCouncilDocumentFile';
import { validatePatientFile } from '../utils/validatePatientFile';
import { validateSignatureFile } from '../utils/validateSignatureFile';

const FORBIDDEN_BROWSER_HEADERS = new Set([
    'content-length',
    'host',
    'origin',
    'referer',
    'cookie',
    'connection',
]);

const UPLOAD_ERROR_FALLBACKS: Readonly<Record<string, string>> = {
    UPLOAD_UNSUPPORTED_FORMAT: 'Formato não suportado. Envie uma imagem JPEG, PNG ou WebP.',
    UPLOAD_MIME_MISMATCH: 'O conteúdo do arquivo não corresponde ao formato declarado.',
    UPLOAD_IMAGE_TOO_LARGE: 'A imagem excede o limite de resolução permitido.',
    UPLOAD_SIZE_EXCEEDED: 'A imagem excede o tamanho máximo permitido (5 MB).',
    UPLOAD_EMPTY_IMAGE: 'O arquivo de imagem está vazio.',
    UPLOAD_CORRUPTED_IMAGE: 'Não foi possível processar a imagem. Ela pode estar corrompida.',
    UPLOAD_SIZE_MISMATCH: 'O tamanho enviado não confere com o informado. Tente novamente.',
    UPLOAD_EXPIRED: 'O envio expirou antes da conclusão. Selecione a imagem novamente.',
    UPLOAD_INVALID_STATE: 'O upload não está em um estado válido para conclusão.',
    UPLOAD_CLAIM_FAILED: 'Não foi possível vincular a imagem enviada. Tente novamente.',
};

export function sanitizeUploadHeaders(headers: Record<string, string>): Record<string, string> {
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
        if (!FORBIDDEN_BROWSER_HEADERS.has(key.toLowerCase())) {
            clean[key] = value;
        }
    }
    return clean;
}

function classifyAvatarFetchError(error: unknown): AvatarFetchErrorMeta {
    const status = getApiErrorStatus(error);
    let retryAfterMs: number | undefined;
    if (axios.isAxiosError(error)) {
        const rawRetryAfter = error.response?.headers?.['retry-after'];
        if (typeof rawRetryAfter === 'string' || typeof rawRetryAfter === 'number') {
            const seconds = Number(rawRetryAfter);
            if (Number.isFinite(seconds) && seconds > 0) {
                retryAfterMs = Math.min(seconds * 1000, 60_000);
            }
        }
    }
    return { status, retryAfterMs };
}

export function getUploadErrorMessage(error: unknown): string {
    const code = getApiErrorCode(error);
    const fallback =
        (code && UPLOAD_ERROR_FALLBACKS[code]) ||
        'Não foi possível enviar a imagem. Tente novamente.';

    if (axios.isAxiosError(error)) {
        return getApiErrorMessage(error, fallback);
    }

    if (error instanceof DOMException && error.name === 'TimeoutError') {
        return 'Tempo limite excedido ao enviar a imagem. Tente novamente.';
    }

    if (error instanceof Error && error.message.trim().length > 0) {
        return error.message;
    }

    return fallback;
}

export async function fetchUploadBlob(apiUrl: string): Promise<Blob> {
    const requestPath = resolveApiClientPath(apiUrl, apiClient.defaults.baseURL);
    const { data } = await apiClient.get<Blob>(requestPath, {
        responseType: 'blob',
    });
    return data;
}

export function resolveAvatarObjectUrl(apiUrl: string): Promise<string | null> {
    return getOrFetchAvatarObjectUrl(apiUrl, fetchUploadBlob, classifyAvatarFetchError);
}

export interface UploadAvatarFileOptions {
    file: File;
    purpose: UploadPurpose;
    signal?: AbortSignal;
}

export async function uploadAvatarFile({
    file,
    purpose,
    signal,
}: UploadAvatarFileOptions): Promise<UploadSummary> {
    const validation = validateAvatarFile(file);
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const initPath = resolveApiClientPath('/api/uploads/init', apiClient.defaults.baseURL);
    const { data: initData } = await apiClient.post<unknown>(
        initPath,
        {
            purpose,
            originalFilename: validation.originalFilename,
            mimeType: validation.mimeType,
            sizeBytes: validation.sizeBytes,
        },
        { signal },
    );

    const { upload, target } = initUploadResponseSchema.parse(initData);

    await putUploadBinary({
        target: {
            ...target,
            headers: sanitizeUploadHeaders(target.headers),
        },
        file,
        signal,
        localPut: async (uploadUrl, binaryFile, headers, localSignal) => {
            const localPutPath = resolveApiClientPath(uploadUrl, apiClient.defaults.baseURL);
            await apiClient.put(localPutPath, binaryFile, {
                headers,
                timeout: LOCAL_UPLOAD_TIMEOUT_MS,
                signal: localSignal,
            });
        },
    });

    const completePath = resolveApiClientPath(
        `/api/uploads/${upload.id}/complete`,
        apiClient.defaults.baseURL,
    );
    const { data: completeData } = await apiClient.post<unknown>(completePath, {}, { signal });
    return completeUploadResponseSchema.parse(completeData).upload;
}

export async function uploadPatientFileStream({
    file,
    signal,
}: {
    file: File;
    signal?: AbortSignal;
}): Promise<UploadSummary> {
    const validation = validatePatientFile(file);
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const initPath = resolveApiClientPath('/api/uploads/init', apiClient.defaults.baseURL);
    const { data: initData } = await apiClient.post<unknown>(
        initPath,
        {
            purpose: 'patient_file',
            originalFilename: validation.originalFilename,
            mimeType: validation.mimeType,
            sizeBytes: validation.sizeBytes,
        },
        { signal },
    );
    const { upload, target } = initUploadResponseSchema.parse(initData);

    await putUploadBinary({
        target: {
            ...target,
            headers: sanitizeUploadHeaders(target.headers),
        },
        file,
        signal,
        localPut: async (uploadUrl, binaryFile, headers, localSignal) => {
            const localPutPath = resolveApiClientPath(uploadUrl, apiClient.defaults.baseURL);
            await apiClient.put(localPutPath, binaryFile, {
                headers,
                timeout: LOCAL_UPLOAD_TIMEOUT_MS,
                signal: localSignal,
            });
        },
    });

    const completePath = resolveApiClientPath(
        `/api/uploads/${upload.id}/complete`,
        apiClient.defaults.baseURL,
    );
    const { data: completeData } = await apiClient.post<unknown>(completePath, {}, { signal });
    return completeUploadResponseSchema.parse(completeData).upload;
}

export async function uploadCouncilDocumentFile(
    file: File,
    signal?: AbortSignal,
): Promise<UploadSummary> {
    const validation = validateCouncilDocumentFile(file);
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const initPath = resolveApiClientPath('/api/uploads/init', apiClient.defaults.baseURL);
    const { data: initData } = await apiClient.post<unknown>(
        initPath,
        {
            purpose: 'professional_council_document',
            originalFilename: validation.originalFilename,
            mimeType: validation.mimeType,
            sizeBytes: validation.sizeBytes,
        },
        { signal },
    );
    const { upload, target } = initUploadResponseSchema.parse(initData);

    await putUploadBinary({
        target: {
            ...target,
            headers: sanitizeUploadHeaders(target.headers),
        },
        file,
        signal,
        localPut: async (uploadUrl, binaryFile, headers, localSignal) => {
            const localPutPath = resolveApiClientPath(uploadUrl, apiClient.defaults.baseURL);
            await apiClient.put(localPutPath, binaryFile, {
                headers,
                timeout: LOCAL_UPLOAD_TIMEOUT_MS,
                signal: localSignal,
            });
        },
    });

    const completePath = resolveApiClientPath(
        `/api/uploads/${upload.id}/complete`,
        apiClient.defaults.baseURL,
    );
    const { data: completeData } = await apiClient.post<unknown>(completePath, {}, { signal });
    return completeUploadResponseSchema.parse(completeData).upload;
}

export async function uploadDocumentSignatureFile(
    file: File,
    signal?: AbortSignal,
): Promise<UploadSummary> {
    const validation = validateSignatureFile(file);
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const initPath = resolveApiClientPath('/api/uploads/init', apiClient.defaults.baseURL);
    const { data: initData } = await apiClient.post<unknown>(
        initPath,
        {
            purpose: 'document_signature_file',
            originalFilename: validation.originalFilename,
            mimeType: validation.mimeType,
            sizeBytes: validation.sizeBytes,
        },
        { signal },
    );
    const { upload, target } = initUploadResponseSchema.parse(initData);

    await putUploadBinary({
        target: {
            ...target,
            headers: sanitizeUploadHeaders(target.headers),
        },
        file,
        signal,
        localPut: async (uploadUrl, binaryFile, headers, localSignal) => {
            const localPutPath = resolveApiClientPath(uploadUrl, apiClient.defaults.baseURL);
            await apiClient.put(localPutPath, binaryFile, {
                headers,
                timeout: LOCAL_UPLOAD_TIMEOUT_MS,
                signal: localSignal,
            });
        },
    });

    const completePath = resolveApiClientPath(
        `/api/uploads/${upload.id}/complete`,
        apiClient.defaults.baseURL,
    );
    const { data: completeData } = await apiClient.post<unknown>(completePath, {}, { signal });
    return completeUploadResponseSchema.parse(completeData).upload;
}

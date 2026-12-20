import { S3_UPLOAD_TIMEOUT_MS } from '../constants/uploadConstants';
import type { UploadTarget } from '../schemas/uploadSchemas';

export type LocalPutUploader = (
    uploadUrl: string,
    file: File,
    headers: Record<string, string>,
    signal?: AbortSignal,
) => Promise<void>;

export interface PutUploadBinaryOptions {
    target: UploadTarget;
    file: File;
    localPut: LocalPutUploader;
    signal?: AbortSignal;
}

function createCombinedSignal(
    timeoutMs: number,
    externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
        controller.abort(
            new DOMException('Tempo limite excedido ao enviar o arquivo.', 'TimeoutError'),
        );
    }, timeoutMs);

    const onExternalAbort = (): void => {
        controller.abort(externalSignal?.reason);
    };

    if (externalSignal) {
        if (externalSignal.aborted) {
            controller.abort(externalSignal.reason);
        } else {
            externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }
    }

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timeoutId);
            externalSignal?.removeEventListener('abort', onExternalAbort);
        },
    };
}

export async function putUploadBinary({
    target,
    file,
    localPut,
    signal,
}: PutUploadBinaryOptions): Promise<void> {
    if (target.strategy === 'local') {
        await localPut(target.uploadUrl, file, target.headers, signal);
        return;
    }

    const { signal: s3Signal, cleanup } = createCombinedSignal(S3_UPLOAD_TIMEOUT_MS, signal);

    try {
        const response = await fetch(target.uploadUrl, {
            method: target.method,
            headers: target.headers,
            body: file,
            credentials: 'omit',
            mode: 'cors',
            signal: s3Signal,
        });

        if (!response.ok) {
            throw new Error(`Falha no envio da imagem para o armazenamento (${response.status}).`);
        }
    } finally {
        cleanup();
    }
}

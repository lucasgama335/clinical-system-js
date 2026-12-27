import type {
    CreateUploadTargetParams,
    IStorageProvider,
    StorageDriver,
    StorageObjectHead,
    StorageObjectStream,
    UploadTarget,
} from '@/common/infra/providers/storage/storage.provider';
import { Readable } from 'node:stream';

export class InMemoryStorageProvider implements IStorageProvider {
    readonly driver: StorageDriver;
    readonly objects = new Map<string, { body: Buffer; contentType: string }>();

    constructor(driver: StorageDriver = 'local') {
        this.driver = driver;
    }

    async createUploadTarget(params: CreateUploadTargetParams): Promise<UploadTarget> {
        return {
            strategy: this.driver,
            uploadUrl: this.driver === 'local' ? `/api/uploads/${encodeURIComponent(params.uploadId)}/content` : `https://s3.local/${params.key}?signed=1`,
            method: 'PUT',
            headers: { 'Content-Type': params.mimeType },
            expiresAt: new Date(Date.now() + params.expiresInSeconds * 1000),
        };
    }

    async putObject(key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
        this.objects.set(key, { body: Buffer.from(body), contentType });
    }

    async putObjectStream(key: string, stream: Readable, contentType: string, expectedSizeBytes?: number): Promise<{ sizeBytes: number }> {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        for await (const chunk of stream) {
            const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array | string);
            totalBytes += bufferChunk.byteLength;
            if (expectedSizeBytes !== undefined && totalBytes > expectedSizeBytes) {
                throw new Error('O arquivo excede o tamanho máximo permitido.');
            }
            chunks.push(bufferChunk);
        }
        const body = Buffer.concat(chunks, totalBytes);
        await this.putObject(key, body, contentType);
        return { sizeBytes: totalBytes };
    }

    async headObject(key: string): Promise<StorageObjectHead | null> {
        const object = this.objects.get(key);
        return object ? { sizeBytes: object.body.byteLength, contentType: object.contentType } : null;
    }

    async getObjectStream(key: string): Promise<StorageObjectStream | null> {
        const object = this.objects.get(key);
        if (!object) {
            return null;
        }

        return {
            stream: Readable.from(object.body),
            sizeBytes: object.body.byteLength,
            contentType: object.contentType,
        };
    }

    async deleteObject(key: string): Promise<void> {
        this.objects.delete(key);
    }
}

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

import { Readable } from 'node:stream';

export type StorageDriver = 'local' | 's3';
export type CreateUploadTargetParams = {
    uploadId: string;
    key: string;
    mimeType: string;
    sizeBytes: number;
    expiresInSeconds: number;
};

export type UploadTarget = { strategy: StorageDriver; uploadUrl: string; method: 'PUT'; headers: Record<string, string>; expiresAt: Date };
export type StorageObjectHead = { sizeBytes: number; contentType: string | null };
export type StorageObjectStream = { stream: Readable; sizeBytes: number | null; contentType: string | null };

export interface IStorageProvider {
    readonly driver: StorageDriver;
    createUploadTarget(params: CreateUploadTargetParams): Promise<UploadTarget>;
    putObject(key: string, body: Buffer | Uint8Array, contentType: string): Promise<void>;
    putObjectStream(key: string, stream: Readable, contentType: string, expectedSizeBytes?: number): Promise<{ sizeBytes: number }>;
    headObject(key: string): Promise<StorageObjectHead | null>;
    getObjectStream(key: string): Promise<StorageObjectStream | null>;
    deleteObject(key: string): Promise<void>;
}

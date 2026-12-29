import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import type { CreateUploadTargetParams, IStorageProvider, StorageDriver, StorageObjectHead, StorageObjectStream, UploadTarget } from './storage.provider';

const MAX_PRESIGN_EXPIRES_SECONDS = 7 * 24 * 60 * 60; // Limite do protocolo SigV4 (7 dias)

export interface S3StorageProviderConfig {
    bucket: string;
    region: string;
    accessKeyId: string;
    secretAccessKey: string;
    endpoint?: string;
    forcePathStyle?: boolean;
}

function assertNonEmpty(value: string, fieldName: string): string {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        throw new Error(`Configuração S3 inválida: "${fieldName}" não pode estar vazio.`);
    }
    return trimmed;
}

function assertValidKey(key: string): string {
    if (!key || key.trim() !== key || key.includes('\0') || key.startsWith('/') || key.includes('\\')) {
        throw new Error('Chave de armazenamento inválida.');
    }

    const segments = key.split('/');
    if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
        throw new Error('Chave de armazenamento inválida.');
    }

    return key;
}

function isS3NotFoundError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
        return false;
    }

    const name = 'name' in error && typeof error.name === 'string' ? error.name : undefined;

    // Bucket ausente é erro de configuração/infraestrutura, não objeto inexistente
    if (name === 'NoSuchBucket') {
        return false;
    }

    if (name === 'NotFound' || name === 'NoSuchKey') {
        return true;
    }

    if ('$metadata' in error && typeof error.$metadata === 'object' && error.$metadata !== null) {
        const httpStatusCode = 'httpStatusCode' in error.$metadata && typeof error.$metadata.httpStatusCode === 'number' ? error.$metadata.httpStatusCode : undefined;

        if (httpStatusCode === 404) {
            return true;
        }
    }

    return false;
}

export class S3StorageProvider implements IStorageProvider {
    readonly driver: StorageDriver = 's3';
    private readonly client: S3Client;
    private readonly bucket: string;

    constructor(config: S3StorageProviderConfig) {
        this.bucket = assertNonEmpty(config.bucket, 'bucket');
        const region = assertNonEmpty(config.region, 'region');
        const accessKeyId = assertNonEmpty(config.accessKeyId, 'accessKeyId');
        const secretAccessKey = assertNonEmpty(config.secretAccessKey, 'secretAccessKey');
        const endpoint = config.endpoint?.trim();

        this.client = new S3Client({
            region,
            credentials: {
                accessKeyId,
                secretAccessKey,
            },
            ...(endpoint ? { endpoint } : {}),
            forcePathStyle: config.forcePathStyle ?? false,
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
        });
    }

    async createUploadTarget(params: CreateUploadTargetParams): Promise<UploadTarget> {
        const key = assertValidKey(params.key);
        const contentType = assertNonEmpty(params.mimeType, 'mimeType');

        if (!Number.isSafeInteger(params.sizeBytes) || params.sizeBytes <= 0) {
            throw new Error('Tamanho do upload inválido.');
        }

        if (!Number.isFinite(params.expiresInSeconds) || params.expiresInSeconds <= 0) {
            throw new Error('Tempo de expiração do upload inválido.');
        }

        const expiresIn = Math.floor(params.expiresInSeconds);
        if (expiresIn <= 0 || expiresIn > MAX_PRESIGN_EXPIRES_SECONDS) {
            throw new Error('Tempo de expiração do upload inválido para assinatura S3.');
        }

        const command = new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            ContentType: contentType,
            ContentLength: params.sizeBytes,
        });

        const uploadUrl = await getSignedUrl(this.client, command, {
            expiresIn,
        });

        return {
            strategy: this.driver,
            uploadUrl,
            method: 'PUT',
            headers: {
                'Content-Type': contentType,
            },
            expiresAt: new Date(Date.now() + expiresIn * 1000),
        };
    }

    async putObject(key: string, body: Buffer | Uint8Array, contentType: string): Promise<void> {
        const safeKey = assertValidKey(key);
        const normalizedContentType = assertNonEmpty(contentType, 'contentType');

        await this.client.send(
            new PutObjectCommand({
                Bucket: this.bucket,
                Key: safeKey,
                Body: body,
                ContentType: normalizedContentType,
                ContentLength: body.byteLength,
            }),
        );
    }

    async putObjectStream(key: string, stream: Readable, contentType: string, expectedSizeBytes?: number): Promise<{ sizeBytes: number }> {
        const maxBytes = expectedSizeBytes ?? 50 * 1024 * 1024;
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        for await (const chunk of stream) {
            const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array | string);
            totalBytes += bufferChunk.byteLength;
            if (totalBytes > maxBytes) {
                const error = new Error('O arquivo excede o tamanho máximo permitido.') as NodeJS.ErrnoException;
                error.code = 'STORAGE_SIZE_EXCEEDED';
                throw error;
            }
            chunks.push(bufferChunk);
        }
        const body = Buffer.concat(chunks, totalBytes);
        await this.putObject(key, body, contentType);
        return { sizeBytes: totalBytes };
    }

    async headObject(key: string): Promise<StorageObjectHead | null> {
        const safeKey = assertValidKey(key);

        try {
            const response = await this.client.send(
                new HeadObjectCommand({
                    Bucket: this.bucket,
                    Key: safeKey,
                }),
            );

            if (typeof response.ContentLength !== 'number') {
                throw new Error('Resposta inválida do S3: ContentLength ausente.');
            }

            return {
                sizeBytes: response.ContentLength,
                contentType: response.ContentType ?? null,
            };
        } catch (error) {
            if (isS3NotFoundError(error)) {
                return null;
            }

            throw error;
        }
    }

    async getObjectStream(key: string): Promise<StorageObjectStream | null> {
        const safeKey = assertValidKey(key);

        try {
            const response = await this.client.send(
                new GetObjectCommand({
                    Bucket: this.bucket,
                    Key: safeKey,
                }),
            );

            if (!(response.Body instanceof Readable)) {
                throw new Error('Resposta inválida do S3: corpo do objeto não é um stream legível.');
            }

            return {
                stream: response.Body,
                sizeBytes: typeof response.ContentLength === 'number' ? response.ContentLength : null,
                contentType: response.ContentType ?? null,
            };
        } catch (error) {
            if (isS3NotFoundError(error)) {
                return null;
            }

            throw error;
        }
    }

    async deleteObject(key: string): Promise<void> {
        const safeKey = assertValidKey(key);

        try {
            await this.client.send(
                new DeleteObjectCommand({
                    Bucket: this.bucket,
                    Key: safeKey,
                }),
            );
        } catch (error) {
            if (isS3NotFoundError(error)) {
                return;
            }

            throw error;
        }
    }
}

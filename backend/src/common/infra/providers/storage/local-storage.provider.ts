import crypto from 'node:crypto';
import { mkdir, open, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { CreateUploadTargetParams, IStorageProvider, StorageDriver, StorageObjectHead, StorageObjectStream, UploadTarget } from './storage.provider';

function isFileNotFoundError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export class LocalStorageProvider implements IStorageProvider {
    readonly driver: StorageDriver = 'local';
    private readonly baseDir: string;

    constructor(baseDir: string) {
        if (!baseDir || baseDir.trim().length === 0) {
            throw new Error('Configuração de storage local inválida: "baseDir" não pode estar vazio.');
        }

        this.baseDir = path.resolve(baseDir);
    }

    private resolveSafePath(key: string): string {
        if (!key || key.trim().length === 0 || key.includes('\0') || path.isAbsolute(key)) {
            throw new Error('Chave de armazenamento inválida.');
        }

        const resolvedPath = path.resolve(this.baseDir, key);
        const basePrefix = this.baseDir.endsWith(path.sep) ? this.baseDir : `${this.baseDir}${path.sep}`;

        if (!resolvedPath.startsWith(basePrefix)) {
            throw new Error('Chave de armazenamento inválida.');
        }

        return resolvedPath;
    }

    async createUploadTarget(params: CreateUploadTargetParams): Promise<UploadTarget> {
        this.resolveSafePath(params.key);

        if (!params.uploadId || params.uploadId.trim().length === 0) {
            throw new Error('ID do upload inválido.');
        }

        const contentType = params.mimeType.trim();
        if (contentType.length === 0) {
            throw new Error('Tipo MIME do upload inválido.');
        }

        if (!Number.isFinite(params.expiresInSeconds) || params.expiresInSeconds <= 0) {
            throw new Error('Tempo de expiração do upload inválido.');
        }

        const safeUploadId = encodeURIComponent(params.uploadId.trim());
        const expiresAt = new Date(Date.now() + params.expiresInSeconds * 1000);

        return {
            strategy: this.driver,
            uploadUrl: `/api/uploads/${safeUploadId}/content`,
            method: 'PUT',
            headers: {
                'Content-Type': contentType,
            },
            expiresAt,
        };
    }

    async putObject(key: string, body: Buffer | Uint8Array, _contentType: string): Promise<void> {
        const targetPath = this.resolveSafePath(key);
        const directory = path.dirname(targetPath);

        await mkdir(directory, { recursive: true, mode: 0o700 });

        const tempPath = path.join(directory, `.${path.basename(targetPath)}.${crypto.randomUUID()}.tmp`);

        try {
            await writeFile(tempPath, body, { flag: 'wx', mode: 0o600 });
            await rename(tempPath, targetPath);
        } catch (error) {
            await unlink(tempPath).catch(() => undefined);
            throw error;
        }
    }

    async putObjectStream(key: string, stream: Readable, _contentType: string, expectedSizeBytes?: number): Promise<{ sizeBytes: number }> {
        const targetPath = this.resolveSafePath(key);
        const directory = path.dirname(targetPath);

        await mkdir(directory, { recursive: true, mode: 0o700 });

        const tempPath = path.join(directory, `.${path.basename(targetPath)}.${crypto.randomUUID()}.tmp`);
        const handle = await open(tempPath, 'wx', 0o600);
        let totalBytes = 0;

        try {
            for await (const chunk of stream) {
                const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array | string);
                totalBytes += bufferChunk.byteLength;
                if (expectedSizeBytes !== undefined && totalBytes > expectedSizeBytes) {
                    const error = new Error('O arquivo excede o tamanho máximo permitido.');
                    (error as Error & { code?: string }).code = 'STORAGE_SIZE_EXCEEDED';
                    throw error;
                }
                if (bufferChunk.byteLength > 0) {
                    await handle.write(bufferChunk);
                }
            }
            await handle.close();
            await rename(tempPath, targetPath);
            return { sizeBytes: totalBytes };
        } catch (error) {
            await handle.close().catch(() => undefined);
            await unlink(tempPath).catch(() => undefined);
            throw error;
        }
    }

    async headObject(key: string): Promise<StorageObjectHead | null> {
        const targetPath = this.resolveSafePath(key);

        try {
            const stats = await stat(targetPath);

            if (!stats.isFile()) {
                return null;
            }

            return {
                sizeBytes: stats.size,
                contentType: null,
            };
        } catch (error) {
            if (isFileNotFoundError(error)) {
                return null;
            }

            throw error;
        }
    }

    async getObjectStream(key: string): Promise<StorageObjectStream | null> {
        const targetPath = this.resolveSafePath(key);

        try {
            const handle = await open(targetPath, 'r');

            try {
                const stats = await handle.stat();

                if (!stats.isFile()) {
                    await handle.close();
                    return null;
                }

                const stream = handle.createReadStream({ autoClose: true });

                return {
                    stream,
                    sizeBytes: stats.size,
                    contentType: null,
                };
            } catch (error) {
                await handle.close().catch(() => undefined);
                throw error;
            }
        } catch (error) {
            if (isFileNotFoundError(error)) {
                return null;
            }

            throw error;
        }
    }

    async deleteObject(key: string): Promise<void> {
        const targetPath = this.resolveSafePath(key);

        try {
            await unlink(targetPath);
        } catch (error) {
            if (isFileNotFoundError(error)) {
                return;
            }

            throw error;
        }
    }
}

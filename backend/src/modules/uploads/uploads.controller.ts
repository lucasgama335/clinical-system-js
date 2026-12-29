import { AppError } from '@/common/exceptions/AppError';
import { getValidatedParams } from '@/common/http/typed-request';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { ALLOWED_IMAGE_MIME_TYPES, UPLOAD_POLICIES } from './policies/uploads.policies';
import { type InitUploadBody, type UploadIdParams, uploadContentTypeHeaderSchema } from './schemas/uploads.schemas';
import type { UploadsService } from './uploads.service';

const MAX_LOCAL_UPLOAD_BODY_BYTES = Math.max(...Object.values(UPLOAD_POLICIES).map((policy) => policy.maxSizeBytes));
const CONTENT_LENGTH_PATTERN = /^\d+$/;

function assertValidContentLengthHeader(rawHeader: string | undefined, maxBytes: number): void {
    if (rawHeader === undefined) {
        return;
    }

    const trimmed = rawHeader.trim();
    if (trimmed.length === 0) {
        return;
    }

    if (!CONTENT_LENGTH_PATTERN.test(trimmed)) {
        throw new AppError('Cabeçalho Content-Length inválido.', 400, 'UPLOAD_INVALID_CONTENT_LENGTH');
    }

    const parsedLength = Number(trimmed);
    if (!Number.isSafeInteger(parsedLength)) {
        throw new AppError('Cabeçalho Content-Length inválido.', 400, 'UPLOAD_INVALID_CONTENT_LENGTH');
    }

    if (parsedLength > maxBytes) {
        throw new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED');
    }
}

function readRequestBodyWithLimit(req: Request, maxBytes: number): Promise<Buffer> {
    if (req.readableEnded) {
        return Promise.reject(new Error('O corpo da requisição já foi consumido por um middleware antes do controller de upload.'));
    }

    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;

        const cleanup = (): void => {
            req.off('data', onData);
            req.off('end', onEnd);
            req.off('error', onError);
            req.off('close', onClose);
        };

        const fail = (error: Error): void => {
            if (settled) {
                return;
            }

            settled = true;
            cleanup();
            reject(error);
        };

        const onData = (chunk: Buffer | string): void => {
            const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            totalBytes += bufferChunk.byteLength;

            if (totalBytes > maxBytes) {
                req.pause();
                fail(new AppError('O arquivo excede o tamanho máximo permitido.', 413, 'UPLOAD_SIZE_EXCEEDED'));
                return;
            }

            chunks.push(bufferChunk);
        };

        const onEnd = (): void => {
            if (settled) {
                return;
            }

            settled = true;
            cleanup();
            resolve(Buffer.concat(chunks, totalBytes));
        };

        const onError = (error: Error): void => {
            fail(error);
        };

        const onClose = (): void => {
            if (!req.complete) {
                fail(new AppError('O envio do arquivo foi interrompido antes da conclusão.', 400, 'UPLOAD_INTERRUPTED'));
            }
        };

        req.on('data', onData);
        req.on('end', onEnd);
        req.on('error', onError);
        req.on('close', onClose);
    });
}

function encodeRfc5987ValueChars(value: string): string {
    return encodeURIComponent(value).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function buildContentDisposition(mimeType: string, originalFilename: string): string {
    const dispositionType = mimeType === 'application/pdf' || (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType) ? 'inline' : 'attachment';

    const asciiFallback =
        originalFilename
            .replace(/[^\x20-\x7E]/g, '_')
            .replace(/["\\;]/g, '_')
            .trim() || 'arquivo';

    const encodedFilename = encodeRfc5987ValueChars(originalFilename);

    return `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}

function isPrematureCloseError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ERR_STREAM_PREMATURE_CLOSE';
}

export class UploadsController {
    constructor(private readonly uploadsService: UploadsService) {}

    initUpload = async (req: Request, res: Response): Promise<Response> => {
        const body = req.body as InitUploadBody;

        const result = await this.uploadsService.initUpload({
            purpose: body.purpose,
            originalFilename: body.originalFilename,
            mimeType: body.mimeType,
            sizeBytes: body.sizeBytes,
            actorId: req.user.id,
        });

        return res.status(201).json(result);
    };

    putLocalUploadContent = async (req: Request, res: Response): Promise<Response> => {
        const { id: uploadId } = getValidatedParams<UploadIdParams>(req);

        const parsedContentType = uploadContentTypeHeaderSchema.safeParse(req.headers['content-type']);
        if (!parsedContentType.success) {
            const message = parsedContentType.error.issues[0]?.message ?? 'O cabeçalho Content-Type é inválido.';
            throw new AppError(message, 400, 'UPLOAD_INVALID_CONTENT_TYPE');
        }

        const rawContentLength = typeof req.headers['content-length'] === 'string' ? req.headers['content-length'] : undefined;
        let maxBodyBytes = MAX_LOCAL_UPLOAD_BODY_BYTES;
        if (typeof this.uploadsService.validatePendingLocalUpload === 'function') {
            const validatedUpload = await this.uploadsService.validatePendingLocalUpload({
                uploadId,
                actorId: req.user.id,
                contentType: parsedContentType.data,
                contentLengthHeader: rawContentLength,
            });
            maxBodyBytes = validatedUpload.sizeBytes;
        }

        if (typeof this.uploadsService.putLocalUploadStream === 'function') {
            if (req.readableEnded) {
                throw new Error('O corpo da requisição já foi consumido por um middleware antes do controller de upload.');
            }
            try {
                assertValidContentLengthHeader(req.headers['content-length'], maxBodyBytes);
                await this.uploadsService.putLocalUploadStream({
                    uploadId,
                    actorId: req.user.id,
                    contentType: parsedContentType.data,
                    stream: req,
                    contentLengthHeader: rawContentLength,
                });
            } catch (error) {
                if (error instanceof AppError && error.statusCode === 413) {
                    res.setHeader('Connection', 'close');
                }
                throw error;
            }
            return res.status(204).send();
        }

        let body: Buffer;
        try {
            assertValidContentLengthHeader(req.headers['content-length'], maxBodyBytes);
            body = await readRequestBodyWithLimit(req, maxBodyBytes);
        } catch (error) {
            if (error instanceof AppError && error.statusCode === 413) {
                res.setHeader('Connection', 'close');
            }

            throw error;
        }

        await this.uploadsService.putLocalUploadContent({
            uploadId,
            actorId: req.user.id,
            contentType: parsedContentType.data,
            body,
        });

        return res.status(204).send();
    };

    completeUpload = async (req: Request, res: Response): Promise<Response> => {
        const { id: uploadId } = getValidatedParams<UploadIdParams>(req);

        const upload = await this.uploadsService.completeUpload({
            uploadId,
            actorId: req.user.id,
        });

        return res.status(200).json({ upload });
    };

    getUploadContent = async (req: Request, res: Response): Promise<void> => {
        const { id: uploadId } = getValidatedParams<UploadIdParams>(req);

        const content = await this.uploadsService.getUploadContent({
            uploadId,
            actorId: req.user.id,
            isEmailConfirmed: req.user.isEmailConfirmed,
        });

        res.setHeader('Content-Type', content.mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Content-Disposition', buildContentDisposition(content.mimeType, content.originalFilename));

        if (typeof content.sizeBytes === 'number' && content.sizeBytes >= 0) {
            res.setHeader('Content-Length', String(content.sizeBytes));
        }

        try {
            await pipeline(content.stream, res);
        } catch (error) {
            if (isPrematureCloseError(error)) {
                return;
            }

            if (!res.headersSent) {
                throw error;
            }

            logger.error(
                {
                    err: error,
                    uploadId,
                },
                '[Uploads] Falha durante o streaming de conteúdo do upload.',
            );
            Sentry.captureException(error, {
                tags: { component: 'uploads', action: 'stream-content' },
                extra: { uploadId },
            });

            if (!res.destroyed) {
                res.destroy();
            }
        }
    };
}

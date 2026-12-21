import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';
import { PassThrough, Readable, Writable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_MAX_SIZE_BYTES } from '../policies/uploads.policies';
import type { UploadsService } from '../uploads.service';
import { UploadsController } from '../uploads.controller';

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const UPLOAD_UUID = '11111111-1111-4111-8111-111111111111';
const ACTOR_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

interface FakeStreamingResponse extends Writable {
    headers: Record<string, string>;
    headersSent: boolean;
    statusCode: number;
    setHeader: ReturnType<typeof vi.fn>;
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    received: Buffer;
    receivedSpy: ReturnType<typeof vi.fn>;
}

function makeStreamingResponse(initialHeadersSent = false): FakeStreamingResponse {
    const chunks: Buffer[] = [];
    const res = new Writable({
        write(chunk, _encoding, callback) {
            chunks.push(Buffer.from(chunk));
            callback();
        },
    }) as unknown as FakeStreamingResponse;

    res.headers = {};
    res.headersSent = initialHeadersSent;
    res.statusCode = 200;
    res.received = Buffer.alloc(0);
    res.receivedSpy = vi.fn(() => Buffer.concat(chunks));
    Object.defineProperty(res, 'received', {
        get: () => Buffer.concat(chunks),
    });
    res.setHeader = vi.fn((name: string, value: string) => {
        res.headers[name.toLowerCase()] = String(value);
    });
    res.status = vi.fn((code: number) => {
        res.statusCode = code;
        return res;
    });
    res.json = vi.fn(() => res);
    res.send = vi.fn(() => res);
    return res;
}

function makeJsonResponse(): Partial<Response> & {
    setHeader: ReturnType<typeof vi.fn>;
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
} {
    const res = {
        setHeader: vi.fn(),
        status: vi.fn().mockReturnThis(),
        json: vi.fn().mockReturnThis(),
        send: vi.fn().mockReturnThis(),
        headersSent: false,
        destroyed: false,
    };
    return res;
}

function makeReadableRequest(headers: Record<string, string | undefined>, params: Record<string, string> = { id: UPLOAD_UUID }) {
    const req = new PassThrough();
    return Object.assign(req, {
        headers,
        params,
        user: { id: ACTOR_UUID },
        body: undefined,
    }) as unknown as Request & PassThrough;
}

function makePlainRequest(overrides: Record<string, unknown> = {}): Partial<Request> {
    return {
        headers: {},
        params: { id: UPLOAD_UUID },
        body: {},
        user: { id: ACTOR_UUID },
        ...overrides,
    } as Partial<Request>;
}

describe('[UNIT TEST]: Módulo de Uploads - Controller', () => {
    let mockUploadsService: {
        initUpload: ReturnType<typeof vi.fn>;
        putLocalUploadContent: ReturnType<typeof vi.fn>;
        completeUpload: ReturnType<typeof vi.fn>;
        getUploadContent: ReturnType<typeof vi.fn>;
    };
    let controller: UploadsController;

    beforeEach(() => {
        vi.clearAllMocks();
        mockUploadsService = {
            initUpload: vi.fn(),
            putLocalUploadContent: vi.fn(),
            completeUpload: vi.fn(),
            getUploadContent: vi.fn(),
        };
        controller = new UploadsController(mockUploadsService as unknown as UploadsService);
    });

    describe('[method]: #initUpload', () => {
        it('deve chamar service com body validado + actorId e retornar 201 com resultado', async () => {
            const body = { purpose: 'user_avatar', originalFilename: 'avatar.png', mimeType: 'image/png', sizeBytes: 123 };
            const req = makePlainRequest({ body });
            const res = makeJsonResponse();
            const result = { upload: { id: UPLOAD_UUID, status: 'pending' }, target: { uploadUrl: '/api/uploads/x/content' } };
            mockUploadsService.initUpload.mockResolvedValue(result);

            await controller.initUpload(req as Request, res as unknown as Response);

            expect(mockUploadsService.initUpload).toHaveBeenCalledWith({ ...body, actorId: ACTOR_UUID });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith(result);
        });
    });

    describe('[method]: #putLocalUploadContent', () => {
        it('deve retornar 400 UPLOAD_INVALID_CONTENT_TYPE quando Content-Type estiver ausente', async () => {
            const req = makeReadableRequest({});
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_INVALID_CONTENT_TYPE',
            });
            expect(mockUploadsService.putLocalUploadContent).not.toHaveBeenCalled();
        });

        it('deve retornar 400 UPLOAD_INVALID_CONTENT_TYPE quando Content-Type for só parâmetros/vazio', async () => {
            const req = makeReadableRequest({ 'content-type': '  ; charset=utf-8' });
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_INVALID_CONTENT_TYPE',
            });
        });

        it('deve retornar 400 UPLOAD_INVALID_CONTENT_LENGTH quando Content-Length não for numérico', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png', 'content-length': '12abc' });
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_INVALID_CONTENT_LENGTH',
            });
        });

        it('deve retornar 400 UPLOAD_INVALID_CONTENT_LENGTH para número fora de inteiro seguro', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png', 'content-length': '9007199254740993' });
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_INVALID_CONTENT_LENGTH',
            });
        });

        it('deve retornar 413 e Connection: close quando Content-Length exceder o limite máximo', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png', 'content-length': String(AVATAR_MAX_SIZE_BYTES + 1) });
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toMatchObject({
                statusCode: 413,
                code: 'UPLOAD_SIZE_EXCEEDED',
            });
            expect(res.setHeader).toHaveBeenCalledWith('Connection', 'close');
        });

        it('deve retornar 400 UPLOAD_INTERRUPTED quando a requisição fechar antes do fim do corpo', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png' });
            const res = makeJsonResponse();

            const promise = controller.putLocalUploadContent(req, res as unknown as Response);
            req.destroy();
            await expect(promise).rejects.toMatchObject({ statusCode: 400, code: 'UPLOAD_INTERRUPTED' });
            expect(res.setHeader).not.toHaveBeenCalledWith('Connection', 'close');
        });

        it('deve retornar erro quando corpo da requisição emitir erro', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png' });
            const res = makeJsonResponse();

            const promise = controller.putLocalUploadContent(req, res as unknown as Response);
            req.emit('error', new Error('socket reset'));
            await expect(promise).rejects.toThrow('socket reset');
        });

        it('deve rejeitar quando o corpo já foi consumido anteriormente', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png' });
            Object.defineProperty(req, 'readableEnded', { value: true });
            const res = makeJsonResponse();

            await expect(controller.putLocalUploadContent(req, res as unknown as Response)).rejects.toThrow('já foi consumido');
        });

        it('deve retornar 413 + Connection: close quando o corpo em streaming exceder o limite máximo', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png' });
            const res = makeJsonResponse();
            const chunk = Buffer.alloc(3 * 1024 * 1024);

            const promise = controller.putLocalUploadContent(req, res as unknown as Response);
            req.write(chunk);
            req.write(chunk);

            await expect(promise).rejects.toMatchObject({ statusCode: 413, code: 'UPLOAD_SIZE_EXCEEDED' });
            expect(res.setHeader).toHaveBeenCalledWith('Connection', 'close');
        });

        it('deve ler o corpo, normalizar Content-Type, chamar service e retornar 204', async () => {
            const req = makeReadableRequest({ 'content-type': '  IMAGE/PNG ; charset=utf-8', 'content-length': '4' });
            const res = makeJsonResponse();
            mockUploadsService.putLocalUploadContent.mockResolvedValue(undefined);

            const promise = controller.putLocalUploadContent(req, res as unknown as Response);
            req.end(Buffer.from('data'));
            await promise;

            expect(mockUploadsService.putLocalUploadContent).toHaveBeenCalledWith({
                uploadId: UPLOAD_UUID,
                actorId: ACTOR_UUID,
                contentType: 'image/png',
                body: Buffer.from('data'),
            });
            expect(res.status).toHaveBeenCalledWith(204);
            expect(res.send).toHaveBeenCalledOnce();
        });

        it('deve propagar erro do service', async () => {
            const req = makeReadableRequest({ 'content-type': 'image/png' });
            const res = makeJsonResponse();
            mockUploadsService.putLocalUploadContent.mockRejectedValue(new AppError('conflict', 409, 'UPLOAD_INVALID_STATE'));

            const promise = controller.putLocalUploadContent(req, res as unknown as Response);
            req.end(Buffer.from('data'));
            await expect(promise).rejects.toMatchObject({ statusCode: 409, code: 'UPLOAD_INVALID_STATE' });
        });
    });

    describe('[method]: #completeUpload', () => {
        it('deve chamar service com id + actorId e retornar 200 com { upload }', async () => {
            const req = makePlainRequest({ params: { id: UPLOAD_UUID } });
            const res = makeJsonResponse();
            const upload = { id: UPLOAD_UUID, status: 'ready', contentUrl: `/api/uploads/${UPLOAD_UUID}/content` };
            mockUploadsService.completeUpload.mockResolvedValue(upload);

            await controller.completeUpload(req as Request, res as unknown as Response);

            expect(mockUploadsService.completeUpload).toHaveBeenCalledWith({ uploadId: UPLOAD_UUID, actorId: ACTOR_UUID });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({ upload });
        });
    });

    describe('[method]: #getUploadContent', () => {
        it('deve definir cabeçalhos de segurança e transmitir stream inline para imagem permitida', async () => {
            const req = makePlainRequest({
                params: { id: UPLOAD_UUID },
                user: { id: ACTOR_UUID, isEmailConfirmed: true },
            });
            const res = makeStreamingResponse();
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: Readable.from(Buffer.from('conteudo-imagem')),
                mimeType: 'image/png',
                sizeBytes: 14,
                originalFilename: 'minha foto (1)*.png',
            });

            await controller.getUploadContent(req as Request, res as unknown as Response);

            expect(mockUploadsService.getUploadContent).toHaveBeenCalledWith({
                uploadId: UPLOAD_UUID,
                actorId: ACTOR_UUID,
                isEmailConfirmed: true,
            });
            expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');
            expect(res.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
            expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
            expect(res.setHeader).toHaveBeenCalledWith('Content-Security-Policy', "default-src 'none'; sandbox");
            expect(res.setHeader).toHaveBeenCalledWith('Content-Length', '14');
            expect(res.setHeader).toHaveBeenCalledWith('Content-Disposition', 'inline; filename="minha foto (1)*.png"; filename*=UTF-8\'\'minha%20foto%20%281%29%2A.png');
            expect(res.received.toString()).toBe('conteudo-imagem');
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('deve usar attachment para MIME não permitido e sanitizar fallback ASCII + RFC5987', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse();
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: Readable.from(Buffer.from('pdf')),
                mimeType: 'application/pdf',
                sizeBytes: 3,
                originalFilename: 'relatório "final"\\v1;ç.pdf',
            });

            await controller.getUploadContent(req as Request, res as unknown as Response);

            const disposition = res.headers['content-disposition'] as string;
            expect(disposition.startsWith('attachment; filename="relat_rio _final__v1__.pdf"; filename*=UTF-8\'\'')).toBe(true);
            expect(disposition).toContain('relat%C3%B3rio%20%22final%22%5Cv1%3B%C3%A7.pdf');
        });

        it('deve usar fallback "arquivo" quando nome original for vazio ou só inválido', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse();
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: Readable.from(Buffer.from('x')),
                mimeType: 'application/pdf',
                sizeBytes: 1,
                originalFilename: '   ',
            });

            await controller.getUploadContent(req as Request, res as unknown as Response);

            expect(res.headers['content-disposition']).toBe('attachment; filename="arquivo"; filename*=UTF-8\'\'%20%20%20');
        });

        it('deve omitir Content-Length quando sizeBytes for null e transmitir mesmo assim', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse();
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: Readable.from(Buffer.from('abc')),
                mimeType: 'image/webp',
                sizeBytes: null,
                originalFilename: 'avatar.webp',
            });

            await controller.getUploadContent(req as Request, res as unknown as Response);

            expect(res.setHeader).not.toHaveBeenCalledWith('Content-Length', expect.anything());
            expect(res.received.toString()).toBe('abc');
        });

        it('deve ignorar erro ERR_STREAM_PREMATURE_CLOSE sem logar nem lançar', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse();
            const error = Object.assign(new Error('premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' });
            const source = Readable.from(
                (async function* () {
                    yield Buffer.from('partial');
                    throw error;
                })(),
            );
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: source,
                mimeType: 'image/png',
                sizeBytes: 100,
                originalFilename: 'avatar.png',
            });

            await expect(controller.getUploadContent(req as Request, res as unknown as Response)).resolves.toBeUndefined();
            expect(logger.error).not.toHaveBeenCalled();
            expect(Sentry.captureException).not.toHaveBeenCalled();
        });

        it('deve relançar erro de stream quando cabeçalhos ainda não foram enviados', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse(false);
            const failingIterable: AsyncIterable<never> = {
                [Symbol.asyncIterator]: () => ({
                    next: () => Promise.reject(new Error('source failed')),
                }),
            };
            const source = Readable.from(failingIterable);
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: source,
                mimeType: 'image/png',
                sizeBytes: 10,
                originalFilename: 'avatar.png',
            });

            await expect(controller.getUploadContent(req as Request, res as unknown as Response)).rejects.toThrow('source failed');
            expect(logger.error).not.toHaveBeenCalled();
        });

        it('deve logar, capturar no Sentry e destruir resposta quando erro ocorrer após envio de headers', async () => {
            const req = makePlainRequest();
            const res = makeStreamingResponse();
            Object.defineProperty(res, 'headersSent', { value: true, writable: true });
            const source = Readable.from(
                (async function* () {
                    yield Buffer.from('part');
                    throw new Error('stream broken');
                })(),
            );
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: source,
                mimeType: 'image/png',
                sizeBytes: 100,
                originalFilename: 'avatar.png',
            });

            await expect(controller.getUploadContent(req as Request, res as unknown as Response)).resolves.toBeUndefined();
            expect(logger.error).toHaveBeenCalled();
            expect(Sentry.captureException).toHaveBeenCalledWith(
                expect.objectContaining({ message: 'stream broken' }),
                expect.objectContaining({ extra: { uploadId: UPLOAD_UUID } }),
            );
            expect(res.destroyed).toBe(true);
        });

        it('deve encaminhar isEmailConfirmed=false ao service', async () => {
            const req = makePlainRequest({
                params: { id: UPLOAD_UUID },
                user: { id: ACTOR_UUID, isEmailConfirmed: false },
            });
            const res = makeStreamingResponse();
            mockUploadsService.getUploadContent.mockResolvedValue({
                stream: Readable.from(Buffer.from('payload')),
                mimeType: 'image/png',
                sizeBytes: 7,
                originalFilename: 'avatar.png',
            });

            await controller.getUploadContent(req as Request, res as unknown as Response);

            expect(mockUploadsService.getUploadContent).toHaveBeenCalledWith({
                uploadId: UPLOAD_UUID,
                actorId: ACTOR_UUID,
                isEmailConfirmed: false,
            });
            expect(res.received.toString()).toBe('payload');
        });
    });
});

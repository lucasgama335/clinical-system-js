import { AppError } from '@/common/exceptions/AppError';
import { logger } from '@/common/utils/logger';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import * as Sentry from '@sentry/node';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidImageError, processImage } from '../domain/image-processor';
import { AVATAR_MAX_SIZE_BYTES } from '../policies/uploads.policies';
import type { UploadReadAuthorizerRegistry, UploadRecord } from '../types/uploads.types';
import { UploadsService } from '../uploads.service';
import { ACTOR_UUID, makeUploadRecord, OTHER_ACTOR_UUID, OTHER_UPLOAD_UUID, PATIENT_UUID, UPLOAD_UUID } from './factories/uploads.factory';
import { InMemoryStorageProvider } from './helpers/in-memory-storage.provider';
import { InMemoryUploadsRepository } from './repositories/in-memory-uploads.repository';

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
    captureMessage: vi.fn(),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../domain/image-processor', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../domain/image-processor')>();
    return {
        ...actual,
        processImage: vi.fn(actual.processImage),
    };
});

const DEFAULT_CONFIG = {
    pendingTtlMinutes: 30,
    readyTtlMinutes: 60,
    presignExpiresSeconds: 120,
};

describe('[UNIT TEST]: Módulo de Uploads - Service', () => {
    let repository: InMemoryUploadsRepository;
    let storage: InMemoryStorageProvider;
    let readAuthorizers: {
        user_avatar: ReturnType<typeof vi.fn>;
        patient_avatar: ReturnType<typeof vi.fn>;
    };
    let auditLogger: {
        record: ReturnType<typeof vi.fn>;
        recordBestEffort: ReturnType<typeof vi.fn>;
    };
    let service: UploadsService;

    let pngBuffer: Buffer;

    beforeAll(async () => {
        pngBuffer = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 10, g: 20, b: 30 } } })
            .png()
            .toBuffer();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        repository = new InMemoryUploadsRepository();
        storage = new InMemoryStorageProvider('local');
        readAuthorizers = {
            user_avatar: vi.fn().mockResolvedValue(undefined),
            patient_avatar: vi.fn().mockResolvedValue(undefined),
        };
        auditLogger = {
            record: vi.fn().mockResolvedValue(undefined),
            recordBestEffort: vi.fn().mockResolvedValue(undefined),
        };
        service = new UploadsService(repository, storage, readAuthorizers as unknown as UploadReadAuthorizerRegistry, DEFAULT_CONFIG, auditLogger as unknown as IAuditLogger);
    });

    function createService(
        overrides: Partial<typeof DEFAULT_CONFIG> = {},
        provider?: InMemoryStorageProvider,
        repo?: InMemoryUploadsRepository,
        emailConfirmationChecker?: (context: { actorId: string; isEmailConfirmed?: boolean }) => Promise<void>,
    ): UploadsService {
        return new UploadsService(
            repo ?? repository,
            provider ?? storage,
            readAuthorizers as unknown as UploadReadAuthorizerRegistry,
            { ...DEFAULT_CONFIG, ...overrides },
            auditLogger as unknown as IAuditLogger,
            emailConfirmationChecker,
        );
    }

    async function seedUpload(override: Partial<UploadRecord> = {}): Promise<UploadRecord> {
        const record = await repository.create({
            purpose: override.purpose ?? 'user_avatar',
            storageDriver: override.storageDriver ?? storage.driver,
            storageKey: override.storageKey ?? 'user_avatar/2026/12/object.png',
            originalFilename: override.originalFilename ?? 'avatar.png',
            mimeType: override.mimeType ?? 'image/png',
            sizeBytes: override.sizeBytes ?? pngBuffer.byteLength,
            uploadedById: override.uploadedById ?? ACTOR_UUID,
            expiresAt: override.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000),
        });

        const merged: UploadRecord = { ...record, ...override };
        const index = repository.items.findIndex((item) => item.id === record.id);
        repository.items[index] = merged;
        return { ...merged };
    }

    describe('[constructor]', () => {
        it('deve rejeitar configurações não positivas ou não finitas', () => {
            const invalidConfigs = [
                { pendingTtlMinutes: 0, field: 'pendingTtlMinutes' },
                { pendingTtlMinutes: -5, field: 'pendingTtlMinutes' },
                { pendingTtlMinutes: Number.NaN, field: 'pendingTtlMinutes' },
                { readyTtlMinutes: 0, field: 'readyTtlMinutes' },
                { readyTtlMinutes: Infinity, field: 'readyTtlMinutes' },
                { presignExpiresSeconds: 0, field: 'presignExpiresSeconds' },
                { presignExpiresSeconds: -1, field: 'presignExpiresSeconds' },
            ];

            for (const invalid of invalidConfigs) {
                const { field, ...configOverride } = invalid;
                expect(() => createService(configOverride as Partial<typeof DEFAULT_CONFIG>)).toThrow(`Configuração de uploads inválida: "${field}" deve ser um número positivo.`);
            }
        });
    });

    describe('[method]: #initUpload', () => {
        it('deve lançar 401 quando actorId for vazio', async () => {
            await expect(
                service.initUpload({
                    purpose: 'user_avatar',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes: 100,
                    actorId: '',
                }),
            ).rejects.toMatchObject({ statusCode: 401 });

            expect(repository.items).toHaveLength(0);
        });

        it('deve rejeitar MIME type não permitido com UPLOAD_INVALID_MIME_TYPE', async () => {
            await expect(
                service.initUpload({
                    purpose: 'user_avatar',
                    originalFilename: 'anim.gif',
                    mimeType: 'image/gif',
                    sizeBytes: 100,
                    actorId: ACTOR_UUID,
                }),
            ).rejects.toMatchObject({ statusCode: 400, code: 'UPLOAD_INVALID_MIME_TYPE' });
        });

        it.each([0, -1, 1.5, Number.NaN, AVATAR_MAX_SIZE_BYTES + 1])('deve rejeitar tamanho inválido %s com UPLOAD_INVALID_SIZE', async (sizeBytes) => {
            await expect(
                service.initUpload({
                    purpose: 'user_avatar',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes,
                    actorId: ACTOR_UUID,
                }),
            ).rejects.toMatchObject({ statusCode: 400, code: 'UPLOAD_INVALID_SIZE' });
        });

        it('deve criar upload pendente local com DTO sanitizado e destino válido', async () => {
            const before = Date.now();
            const result = await service.initUpload({
                purpose: 'user_avatar',
                originalFilename: '  C:\\fakepath\\minha   foto.PNG  ',
                mimeType: '  IMAGE/PNG  ',
                sizeBytes: 2048,
                actorId: ACTOR_UUID,
            });

            expect(result.upload).toMatchObject({
                id: expect.any(String),
                purpose: 'user_avatar',
                status: 'pending',
                originalFilename: 'minha foto.PNG',
                mimeType: 'image/png',
                sizeBytes: 2048,
            });
            expect(result.upload.originalFilename).toBe('minha foto.PNG');
            expect(result.upload.contentUrl).toBe(`/api/uploads/${result.upload.id}/content`);
            expect(result.upload.expiresAt!.getTime()).toBeGreaterThanOrEqual(before + 30 * 60 * 1000 - 1000);
            expect(result.upload.expiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000 + 1000);

            expect(result.target).toMatchObject({
                strategy: 'local',
                uploadUrl: `/api/uploads/${encodeURIComponent(result.upload.id)}/content`,
                method: 'PUT',
                headers: { 'Content-Type': 'image/png' },
            });
            expect(result.target.expiresAt.getTime()).toBeGreaterThan(Date.now());

            expect(repository.items).toHaveLength(1);
            expect(repository.items[0]).toMatchObject({
                status: 'pending',
                storageDriver: 'local',
                mimeType: 'image/png',
                uploadedById: ACTOR_UUID,
            });
            expect(repository.items[0].storageKey).toMatch(/^user_avatar\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
        });

        it('S3: deve limitar expiração do destino ao mínimo entre presignExpiresSeconds e TTL pendente', async () => {
            const s3Storage = new InMemoryStorageProvider('s3');
            const createTargetSpy = vi.spyOn(s3Storage, 'createUploadTarget');
            const s3Service = createService({ presignExpiresSeconds: 60 }, s3Storage);

            const result = await s3Service.initUpload({
                purpose: 'patient_avatar',
                originalFilename: 'avatar.jpg',
                mimeType: 'image/jpeg',
                sizeBytes: 1024,
                actorId: ACTOR_UUID,
            });

            expect(result.target.strategy).toBe('s3');
            expect(createTargetSpy).toHaveBeenCalledWith(expect.objectContaining({ expiresInSeconds: 60 }));
            expect(repository.items[0]).toMatchObject({ storageDriver: 's3', purpose: 'patient_avatar' });
        });

        it('S3: deve usar o TTL pendente quando ele for menor que o presign configurado', async () => {
            const s3Storage = new InMemoryStorageProvider('s3');
            const createTargetSpy = vi.spyOn(s3Storage, 'createUploadTarget');
            const s3Service = createService({ pendingTtlMinutes: 1, presignExpiresSeconds: 3600 }, s3Storage);

            await s3Service.initUpload({
                purpose: 'user_avatar',
                originalFilename: 'avatar.png',
                mimeType: 'image/png',
                sizeBytes: 1024,
                actorId: ACTOR_UUID,
            });

            expect(createTargetSpy).toHaveBeenCalledWith(expect.objectContaining({ expiresInSeconds: 60 }));
        });

        it('deve marcar upload como deletado quando a criação do destino falhar, propagando o erro', async () => {
            vi.spyOn(storage, 'createUploadTarget').mockRejectedValueOnce(new Error('storage offline'));

            await expect(
                service.initUpload({
                    purpose: 'user_avatar',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes: 1024,
                    actorId: ACTOR_UUID,
                }),
            ).rejects.toThrow('storage offline');

            expect(repository.items).toHaveLength(1);
            expect(repository.items[0].status).toBe('deleted');
            expect(repository.items[0].deletedAt).not.toBeNull();
        });

        it('deve capturar falha na limpeza do upload quando a criação do destino falhar e ainda propagar o erro original', async () => {
            vi.spyOn(storage, 'createUploadTarget').mockRejectedValueOnce(new Error('storage offline'));
            vi.spyOn(repository, 'markPendingDeleted').mockRejectedValueOnce(new Error('db cleanup failure'));

            await expect(
                service.initUpload({
                    purpose: 'user_avatar',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes: 1024,
                    actorId: ACTOR_UUID,
                }),
            ).rejects.toThrow('storage offline');

            expect(logger.error).toHaveBeenCalled();
            expect(Sentry.captureException).toHaveBeenCalled();
        });
    });

    describe('[method]: #putLocalUploadContent', () => {
        it('deve lançar 401 sem actorId', async () => {
            await expect(
                service.putLocalUploadContent({
                    uploadId: UPLOAD_UUID,
                    actorId: '   ',
                    contentType: 'image/png',
                    body: Buffer.from([1]),
                }),
            ).rejects.toMatchObject({ statusCode: 401 });
        });

        it('deve retornar 404 UPLOAD_NOT_FOUND quando o driver ativo não for local', async () => {
            const s3Storage = new InMemoryStorageProvider('s3');
            const s3Service = createService({}, s3Storage);
            const upload = await seedUpload();

            await expect(
                s3Service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: Buffer.from([1]),
                }),
            ).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });
        });

        it('deve retornar 404 para upload inexistente, de outro usuário ou deletado', async () => {
            const otherUpload = await seedUpload({ uploadedById: OTHER_ACTOR_UUID });
            const deletedUpload = await seedUpload({ status: 'deleted', deletedAt: new Date() });
            const otherId = await seedUpload();

            const invalidCases = [
                { uploadId: OTHER_UPLOAD_UUID, actorId: ACTOR_UUID },
                { uploadId: otherUpload.id, actorId: ACTOR_UUID },
                { uploadId: deletedUpload.id, actorId: ACTOR_UUID },
                { uploadId: otherId.id, actorId: OTHER_ACTOR_UUID },
            ];

            for (const input of invalidCases) {
                await expect(
                    service.putLocalUploadContent({
                        ...input,
                        contentType: 'image/png',
                        body: pngBuffer,
                    }),
                ).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });
            }
        });

        it('deve lançar erro de driver incompatível quando registro diverge do driver ativo', async () => {
            const upload = await seedUpload({ storageDriver: 's3' });

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: pngBuffer,
                }),
            ).rejects.toThrow('Driver incompatível');
        });

        it('deve retornar 409 quando upload não estiver pendente', async () => {
            const upload = await seedUpload({ status: 'ready' });

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: pngBuffer,
                }),
            ).rejects.toMatchObject({ statusCode: 409, code: 'UPLOAD_INVALID_STATE' });
        });

        it('deve retornar 410 quando upload estiver expirado ou sem expiração', async () => {
            const expired = await seedUpload({ expiresAt: new Date(Date.now() - 1000) });
            const noExpiry = await seedUpload({ expiresAt: null });

            for (const upload of [expired, noExpiry]) {
                await expect(
                    service.putLocalUploadContent({
                        uploadId: upload.id,
                        actorId: ACTOR_UUID,
                        contentType: 'image/png',
                        body: pngBuffer,
                    }),
                ).rejects.toMatchObject({ statusCode: 410, code: 'UPLOAD_EXPIRED' });
            }
        });

        it('deve retornar 415 quando Content-Type divergir do MIME registrado', async () => {
            const upload = await seedUpload();

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/jpeg',
                    body: pngBuffer,
                }),
            ).rejects.toMatchObject({ statusCode: 415, code: 'UPLOAD_MIME_MISMATCH' });
        });

        it('deve rejeitar corpo vazio com 400 UPLOAD_EMPTY_IMAGE', async () => {
            const upload = await seedUpload({ sizeBytes: 0 });

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: Buffer.alloc(0),
                }),
            ).rejects.toMatchObject({ statusCode: 400, code: 'UPLOAD_EMPTY_IMAGE' });
        });

        it('deve rejeitar corpo acima do tamanho máximo com 413 UPLOAD_SIZE_EXCEEDED', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: Buffer.alloc(AVATAR_MAX_SIZE_BYTES + 1),
                }),
            ).rejects.toMatchObject({ statusCode: 413, code: 'UPLOAD_SIZE_EXCEEDED' });
        });

        it('deve rejeitar divergência entre tamanho do corpo e tamanho inicializado com 400 UPLOAD_SIZE_MISMATCH', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength + 1 });

            await expect(
                service.putLocalUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    contentType: 'image/png',
                    body: pngBuffer,
                }),
            ).rejects.toMatchObject({ statusCode: 400, code: 'UPLOAD_SIZE_MISMATCH' });
        });

        it('deve gravar objeto no armazenamento quando os dados são válidos (Content-Type normalizado)', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            const putSpy = vi.spyOn(storage, 'putObject');

            await service.putLocalUploadContent({
                uploadId: upload.id,
                actorId: ACTOR_UUID,
                contentType: '  IMAGE/PNG ',
                body: pngBuffer,
            });

            expect(putSpy).toHaveBeenCalledWith(upload.storageKey, pngBuffer, 'image/png');
            expect(storage.objects.get(upload.storageKey)?.body.equals(pngBuffer)).toBe(true);
        });
    });

    describe('[method]: #completeUpload', () => {
        it('deve lançar 401 sem actorId', async () => {
            await expect(service.completeUpload({ uploadId: UPLOAD_UUID, actorId: '' })).rejects.toMatchObject({ statusCode: 401 });
        });

        it('deve retornar 404 para upload inexistente, de outro ator ou deletado', async () => {
            const other = await seedUpload({ uploadedById: OTHER_ACTOR_UUID });
            const deleted = await seedUpload({ status: 'deleted', deletedAt: new Date() });
            const own = await seedUpload();

            for (const input of [
                { uploadId: OTHER_UPLOAD_UUID, actorId: ACTOR_UUID },
                { uploadId: other.id, actorId: ACTOR_UUID },
                { uploadId: deleted.id, actorId: ACTOR_UUID },
                { uploadId: own.id, actorId: OTHER_ACTOR_UUID },
            ]) {
                await expect(service.completeUpload(input)).rejects.toMatchObject({ statusCode: 404, code: 'UPLOAD_NOT_FOUND' });
            }
        });

        it('deve retornar 409 quando upload não estiver pendente', async () => {
            const upload = await seedUpload({ status: 'ready' });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 409,
                code: 'UPLOAD_INVALID_STATE',
            });
        });

        it('deve lançar erro de driver incompatível', async () => {
            const upload = await seedUpload({ storageDriver: 's3' });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toThrow('Driver incompatível');
        });

        it('deve retornar 410 quando expirado ou sem expiração', async () => {
            const expired = await seedUpload({ expiresAt: new Date(Date.now() - 1000) });
            const noExpiry = await seedUpload({ expiresAt: null });

            for (const upload of [expired, noExpiry]) {
                await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                    statusCode: 410,
                    code: 'UPLOAD_EXPIRED',
                });
            }
        });

        it('deve retornar 400 UPLOAD_FILE_NOT_UPLOADED quando headObject retornar null', async () => {
            const upload = await seedUpload();
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce(null);

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_FILE_NOT_UPLOADED',
            });
        });

        it('deve descartar upload (empty_file) e retornar 400 quando headObject informar tamanho zero', async () => {
            const upload = await seedUpload();
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce({ sizeBytes: 0, contentType: 'image/png' });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_EMPTY_IMAGE',
            });

            expect(repository.items[0].status).toBe('deleted');
            expect(storage.objects.has(upload.storageKey)).toBe(false);
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    status: 'failure',
                    entityType: 'upload',
                    entityId: upload.id,
                    metadata: { purpose: upload.purpose, reason: 'empty_file' },
                }),
            );
        });

        it('deve descartar upload (max_size_exceeded) e retornar 413 quando headObject exceder limite da policy', async () => {
            const upload = await seedUpload();
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce({ sizeBytes: AVATAR_MAX_SIZE_BYTES + 1, contentType: 'image/png' });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 413,
                code: 'UPLOAD_SIZE_EXCEEDED',
            });
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    metadata: { purpose: upload.purpose, reason: 'max_size_exceeded' },
                }),
            );
        });

        it('deve descartar upload (size_mismatch) e retornar 400 quando tamanho do objeto diferir do inicializado', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength + 5 });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_SIZE_MISMATCH',
            });
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    metadata: { purpose: upload.purpose, reason: 'size_mismatch' },
                }),
            );
        });

        it('deve retornar 400 UPLOAD_FILE_NOT_UPLOADED quando getObjectStream retornar null', async () => {
            const upload = await seedUpload();
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce(null);

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_FILE_NOT_UPLOADED',
            });
        });

        it('deve descartar upload (stream_size_exceeded) e retornar 413 quando o stream exceder o limite da policy', async () => {
            const upload = await seedUpload({ sizeBytes: AVATAR_MAX_SIZE_BYTES });
            const bigChunk = Buffer.alloc(1024 * 1024);
            const bigStream = Readable.from(Array.from({ length: 6 }, () => bigChunk));
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce({ sizeBytes: AVATAR_MAX_SIZE_BYTES, contentType: 'image/png' });
            vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce({ stream: bigStream, sizeBytes: AVATAR_MAX_SIZE_BYTES, contentType: 'image/png' });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 413,
                code: 'UPLOAD_SIZE_EXCEEDED',
            });
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    metadata: { purpose: upload.purpose, reason: 'stream_size_exceeded' },
                }),
            );
        });

        it('deve descartar upload (empty_file) e retornar 400 quando o stream vier vazio apesar do head', async () => {
            const upload = await seedUpload({ sizeBytes: 10 });
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce({ sizeBytes: 10, contentType: 'image/png' });
            vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce({
                stream: Readable.from([]),
                sizeBytes: 10,
                contentType: 'image/png',
            });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_EMPTY_IMAGE',
            });
            expect(repository.items[0].status).toBe('deleted');
        });

        it('deve descartar upload (size_mismatch) e retornar 400 quando o stream entregar tamanho diferente do inicializado', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            const partial = pngBuffer.subarray(0, 5);
            vi.spyOn(storage, 'headObject').mockResolvedValueOnce({ sizeBytes: pngBuffer.byteLength, contentType: 'image/png' });
            vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce({
                stream: Readable.from(partial),
                sizeBytes: pngBuffer.byteLength,
                contentType: 'image/png',
            });

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_SIZE_MISMATCH',
            });
            expect(repository.items[0].status).toBe('deleted');
        });

        it('deve processar imagem válida, substituir chave, remover objeto original e auditar conclusão', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            const putSpy = vi.spyOn(storage, 'putObject');
            const before = Date.now();

            const result = await service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID });

            expect(result).toMatchObject({
                id: upload.id,
                purpose: 'user_avatar',
                status: 'ready',
                originalFilename: 'avatar.png',
                mimeType: 'image/webp',
                contentUrl: `/api/uploads/${upload.id}/content`,
            });
            expect(result.sizeBytes).toBeGreaterThan(0);
            expect(result.expiresAt!.getTime()).toBeGreaterThanOrEqual(before + 60 * 60 * 1000 - 1000);

            expect(putSpy).toHaveBeenCalled();
            const stored = repository.items[0];
            expect(stored.status).toBe('ready');
            expect(stored.mimeType).toBe('image/webp');
            expect(stored.storageKey).toMatch(/^user_avatar\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.webp$/);
            expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
            expect(stored.sizeBytes).toBe(result.sizeBytes);

            expect(storage.objects.has(upload.storageKey)).toBe(false);
            expect(storage.objects.has(stored.storageKey)).toBe(true);
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    actorId: ACTOR_UUID,
                    action: AUDIT_ACTIONS.UPLOAD_COMPLETED,
                    entityType: 'upload',
                    entityId: upload.id,
                    metadata: {
                        purpose: 'user_avatar',
                        mimeType: 'image/webp',
                        sizeBytes: stored.sizeBytes,
                        processed: true,
                    },
                }),
            );
        });

        it.each([
            ['UNSUPPORTED_FORMAT', 415, 'UPLOAD_UNSUPPORTED_FORMAT'],
            ['MIME_MISMATCH', 415, 'UPLOAD_MIME_MISMATCH'],
            ['IMAGE_TOO_LARGE', 413, 'UPLOAD_IMAGE_TOO_LARGE'],
            ['EMPTY_IMAGE', 400, 'UPLOAD_EMPTY_IMAGE'],
            ['CORRUPTED_IMAGE', 400, 'UPLOAD_CORRUPTED_IMAGE'],
        ] as const)('deve mapear InvalidImageError %s para AppError %s e descartar upload', async (imageCode, statusCode, appCode) => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            vi.mocked(processImage).mockRejectedValueOnce(new InvalidImageError(imageCode, 'imagem inválida'));

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode,
                code: appCode,
            });

            expect(repository.items[0].status).toBe('deleted');
            expect(storage.objects.has(upload.storageKey)).toBe(false);
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    metadata: { purpose: upload.purpose, reason: `invalid_image:${imageCode}` },
                }),
            );
        });

        it('deve propagar erro não-InvalidImageError de processImage sem descartar upload', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            vi.mocked(processImage).mockRejectedValueOnce(new Error('sharp crash'));

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toThrow('sharp crash');
            expect(repository.items[0].status).toBe('pending');
        });

        it('deve remover novo objeto e retornar 409 quando markReady retornar null', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            const putSpy = vi.spyOn(storage, 'putObject');
            vi.spyOn(repository, 'markReady').mockResolvedValueOnce(null);

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 409,
                code: 'UPLOAD_INVALID_STATE',
            });

            const newKey = putSpy.mock.calls.at(-1)?.[0] as string;
            expect(newKey).toBeDefined();
            expect(storage.objects.has(newKey)).toBe(false);
            expect(storage.objects.has(upload.storageKey)).toBe(true);
        });

        it('deve remover novo objeto e propagar erro quando markReady lançar exceção', async () => {
            const upload = await seedUpload({ sizeBytes: pngBuffer.byteLength });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            const putSpy = vi.spyOn(storage, 'putObject');
            vi.spyOn(repository, 'markReady').mockRejectedValueOnce(new Error('db failure'));

            await expect(service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toThrow('db failure');

            const newKey = putSpy.mock.calls.at(-1)?.[0] as string;
            expect(storage.objects.has(newKey)).toBe(false);
            expect(storage.objects.has(upload.storageKey)).toBe(true);
        });

        it('deve validar conteúdo e mover PDF de documento do conselho para nova chave sem processamento de imagem', async () => {
            const pdfBuffer = Buffer.from('%PDF-1.4\nconteudo do documento');
            const upload = await seedUpload({
                purpose: 'professional_council_document',
                storageKey: 'professional_council_document/2026/12/staging.pdf',
                originalFilename: 'carteira.pdf',
                mimeType: 'application/pdf',
                sizeBytes: pdfBuffer.byteLength,
            });
            await storage.putObject(upload.storageKey, pdfBuffer, 'application/pdf');

            const result = await service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID });

            expect(result).toMatchObject({
                id: upload.id,
                purpose: 'professional_council_document',
                status: 'ready',
                originalFilename: 'carteira.pdf',
                mimeType: 'application/pdf',
                contentUrl: `/api/uploads/${upload.id}/content`,
            });
            const stored = repository.items[0];
            expect(stored.storageKey).toMatch(
                /^professional_council_document\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/,
            );
            expect(storage.objects.has(upload.storageKey)).toBe(false);
            expect(storage.objects.has(stored.storageKey)).toBe(true);
            expect(vi.mocked(processImage)).not.toHaveBeenCalled();
        });

        it('deve descartar documento do conselho com conteúdo incompatível', async () => {
            const invalidPdf = Buffer.from('nao-e-um-pdf');
            const upload = await seedUpload({
                purpose: 'professional_council_document',
                storageKey: 'professional_council_document/2026/12/staging.pdf',
                originalFilename: 'carteira.pdf',
                mimeType: 'application/pdf',
                sizeBytes: invalidPdf.byteLength,
            });
            await storage.putObject(upload.storageKey, invalidPdf, 'application/pdf');

            await expect(
                service.completeUpload({ uploadId: upload.id, actorId: ACTOR_UUID }),
            ).rejects.toMatchObject({ statusCode: 415, code: 'UPLOAD_MIME_MISMATCH' });

            expect(repository.items[0].status).toBe('deleted');
            expect(auditLogger.recordBestEffort).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: AUDIT_ACTIONS.UPLOAD_DISCARDED,
                    metadata: {
                        purpose: 'professional_council_document',
                        reason: 'invalid_professional_council_document_content',
                    },
                }),
            );
        });
    });

    describe('[method]: #getUploadContent', () => {
        it('deve lançar 401 sem actorId', async () => {
            await expect(service.getUploadContent({ uploadId: UPLOAD_UUID, actorId: '' })).rejects.toMatchObject({ statusCode: 401 });
        });

        it('deve retornar 404 para upload inexistente, deletado/deletedAt preenchido', async () => {
            const deleted = await seedUpload({ status: 'deleted', deletedAt: new Date() });
            const softDeleted = await seedUpload({ deletedAt: new Date() });

            for (const uploadId of [UPLOAD_UUID, deleted.id, softDeleted.id]) {
                await expect(service.getUploadContent({ uploadId, actorId: ACTOR_UUID })).rejects.toMatchObject({
                    statusCode: 404,
                    code: 'UPLOAD_NOT_FOUND',
                });
            }
        });

        it('deve retornar 409 UPLOAD_NOT_READY para dono de upload pendente e 404 para não dono', async () => {
            const upload = await seedUpload({ status: 'pending' });

            await expect(service.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 409,
                code: 'UPLOAD_NOT_READY',
            });
            await expect(service.getUploadContent({ uploadId: upload.id, actorId: OTHER_ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 404,
                code: 'UPLOAD_NOT_FOUND',
            });
        });

        it('deve retornar 404 para upload ready de outro usuário ou expirado', async () => {
            const upload = await seedUpload({ status: 'ready' });
            const expired = await seedUpload({ status: 'ready', expiresAt: new Date(Date.now() - 1000) });

            await expect(service.getUploadContent({ uploadId: upload.id, actorId: OTHER_ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 404,
                code: 'UPLOAD_NOT_FOUND',
            });
            await expect(service.getUploadContent({ uploadId: expired.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 404,
                code: 'UPLOAD_NOT_FOUND',
            });
        });

        it('deve retornar stream e metadados para upload ready do próprio usuário', async () => {
            const upload = await seedUpload({ status: 'ready' });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');
            const getStreamSpy = vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce({
                stream: Readable.from(pngBuffer),
                sizeBytes: pngBuffer.byteLength,
                contentType: 'image/png',
            });

            const content = await service.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID });

            expect(getStreamSpy).toHaveBeenCalledWith(upload.storageKey);
            expect(content.mimeType).toBe('image/png');
            expect(content.sizeBytes).toBe(pngBuffer.byteLength);
            expect(content.originalFilename).toBe('avatar.png');
            const chunks: Buffer[] = [];
            for await (const chunk of content.stream) {
                chunks.push(Buffer.from(chunk));
            }
            expect(Buffer.concat(chunks).equals(pngBuffer)).toBe(true);
        });

        it('deve usar upload.sizeBytes quando getObjectStream não informar sizeBytes', async () => {
            const upload = await seedUpload({ status: 'ready', sizeBytes: 321 });
            vi.spyOn(storage, 'getObjectStream').mockResolvedValueOnce({
                stream: Readable.from(Buffer.from('x')),
                sizeBytes: null,
                contentType: 'image/png',
            });

            const content = await service.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID });
            expect(content.sizeBytes).toBe(321);
        });

        it('deve consultar authorizer correto para upload claimed e permitir leitura quando autorizado', async () => {
            const upload = await seedUpload({
                status: 'claimed',
                purpose: 'patient_avatar',
                ownerEntityType: 'patient',
                ownerEntityId: PATIENT_UUID,
                claimedAt: new Date(),
                expiresAt: null,
            });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');

            const content = await service.getUploadContent({ uploadId: upload.id, actorId: OTHER_ACTOR_UUID });

            expect(readAuthorizers.patient_avatar).toHaveBeenCalledWith({ upload: expect.objectContaining({ id: upload.id }), actorId: OTHER_ACTOR_UUID });
            expect(readAuthorizers.user_avatar).not.toHaveBeenCalled();
            expect(content.mimeType).toBe('image/png');
            content.stream.destroy();
        });

        it('deve propagar negação do authorizer para upload claimed', async () => {
            const upload = await seedUpload({
                status: 'claimed',
                ownerEntityType: 'user',
                ownerEntityId: ACTOR_UUID,
                claimedAt: new Date(),
                expiresAt: null,
            });
            readAuthorizers.user_avatar.mockRejectedValueOnce(new AppError('Sem permissão.', 403, 'FORBIDDEN'));

            await expect(service.getUploadContent({ uploadId: upload.id, actorId: OTHER_ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 403,
                code: 'FORBIDDEN',
            });
        });

        it('deve lançar erro de driver incompatível antes de buscar objeto', async () => {
            const upload = await seedUpload({ status: 'ready', storageDriver: 's3' });

            await expect(service.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toThrow('Driver incompatível');
        });

        it('deve retornar 404 quando objeto não existir no armazenamento', async () => {
            const upload = await seedUpload({ status: 'ready' });

            await expect(service.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 404,
                code: 'UPLOAD_NOT_FOUND',
            });
        });
    });

    describe('[method]: #getUploadContent - confirmação de e-mail e avatar próprio', () => {
        it('deve chamar checker de confirmação de e-mail com actorId/isEmailConfirmed e bloquear antes de acessar o armazenamento', async () => {
            const checker = vi.fn().mockRejectedValue(new AppError('Confirme seu e-mail.', 403, 'EMAIL_NOT_CONFIRMED'));
            const guardedService = createService({}, undefined, undefined, checker);
            const upload = await seedUpload({ status: 'ready' });
            const getStreamSpy = vi.spyOn(storage, 'getObjectStream');

            await expect(
                guardedService.getUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    isEmailConfirmed: false,
                }),
            ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_CONFIRMED' });

            expect(checker).toHaveBeenCalledWith({ actorId: ACTOR_UUID, isEmailConfirmed: false });
            expect(getStreamSpy).not.toHaveBeenCalled();
        });

        it('deve encaminhar isEmailConfirmed=true ao checker e retornar o conteúdo quando permitido', async () => {
            const checker = vi.fn().mockResolvedValue(undefined);
            const guardedService = createService({}, undefined, undefined, checker);
            const upload = await seedUpload({ status: 'ready' });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');

            const content = await guardedService.getUploadContent({
                uploadId: upload.id,
                actorId: ACTOR_UUID,
                isEmailConfirmed: true,
            });

            expect(checker).toHaveBeenCalledWith({ actorId: ACTOR_UUID, isEmailConfirmed: true });
            expect(content.mimeType).toBe('image/png');
            content.stream.destroy();
        });

        it('deve chamar checker com isEmailConfirmed ausente quando o chamador não informa o estado', async () => {
            const checker = vi.fn().mockRejectedValue(new AppError('Confirme seu e-mail.', 403, 'EMAIL_NOT_CONFIRMED'));
            const guardedService = createService({}, undefined, undefined, checker);
            const upload = await seedUpload({ status: 'ready' });

            await expect(guardedService.getUploadContent({ uploadId: upload.id, actorId: ACTOR_UUID })).rejects.toMatchObject({
                statusCode: 403,
                code: 'EMAIL_NOT_CONFIRMED',
            });

            expect(checker).toHaveBeenCalledWith({ actorId: ACTOR_UUID, isEmailConfirmed: undefined });
        });

        it('deve permitir leitura do próprio avatar reivindicado sem chamar checker de e-mail', async () => {
            const checker = vi.fn().mockRejectedValue(new AppError('Confirme seu e-mail.', 403, 'EMAIL_NOT_CONFIRMED'));
            const guardedService = createService({}, undefined, undefined, checker);
            const upload = await seedUpload({
                status: 'claimed',
                purpose: 'user_avatar',
                ownerEntityType: 'user',
                ownerEntityId: ACTOR_UUID,
                claimedAt: new Date(),
                expiresAt: null,
            });
            await storage.putObject(upload.storageKey, pngBuffer, 'image/png');

            const content = await guardedService.getUploadContent({
                uploadId: upload.id,
                actorId: ACTOR_UUID,
                isEmailConfirmed: false,
            });

            expect(checker).not.toHaveBeenCalled();
            expect(readAuthorizers.user_avatar).toHaveBeenCalledWith({
                upload: expect.objectContaining({ id: upload.id }),
                actorId: ACTOR_UUID,
            });
            expect(content.mimeType).toBe('image/png');
            content.stream.destroy();
        });

        it.each([
            [
                'avatar de outro usuário',
                {
                    status: 'claimed' as const,
                    purpose: 'user_avatar' as const,
                    ownerEntityType: 'user' as const,
                    ownerEntityId: OTHER_ACTOR_UUID,
                    uploadedById: ACTOR_UUID,
                    claimedAt: new Date(),
                    expiresAt: null,
                },
            ],
            [
                'avatar de paciente',
                {
                    status: 'claimed' as const,
                    purpose: 'patient_avatar' as const,
                    ownerEntityType: 'patient' as const,
                    ownerEntityId: PATIENT_UUID,
                    uploadedById: ACTOR_UUID,
                    claimedAt: new Date(),
                    expiresAt: null,
                },
            ],
            [
                'avatar próprio com exclusão lógica',
                {
                    status: 'claimed' as const,
                    purpose: 'user_avatar' as const,
                    ownerEntityType: 'user' as const,
                    ownerEntityId: ACTOR_UUID,
                    claimedAt: new Date(),
                    expiresAt: null,
                    deletedAt: new Date(),
                },
            ],
        ])('deve exigir confirmação de e-mail para %s', async (_label, override) => {
            const checker = vi.fn().mockRejectedValue(new AppError('Confirme seu e-mail.', 403, 'EMAIL_NOT_CONFIRMED'));
            const guardedService = createService({}, undefined, undefined, checker);
            const upload = await seedUpload(override);

            await expect(
                guardedService.getUploadContent({
                    uploadId: upload.id,
                    actorId: ACTOR_UUID,
                    isEmailConfirmed: false,
                }),
            ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_NOT_CONFIRMED' });

            expect(checker).toHaveBeenCalledWith({ actorId: ACTOR_UUID, isEmailConfirmed: false });
        });
    });

    describe('[method]: #claimUpload', () => {
        const claimParams = {
            uploadId: UPLOAD_UUID,
            actorId: ACTOR_UUID,
            expectedPurpose: 'user_avatar' as const,
            ownerEntityType: 'user' as const,
            ownerEntityId: ACTOR_UUID,
        };

        it('deve lançar 401 sem actorId', async () => {
            await expect(service.claimUpload({ ...claimParams, actorId: '  ' })).rejects.toMatchObject({ statusCode: 401 });
        });

        it('deve lançar erro quando ownerEntityType não corresponder à policy da finalidade', async () => {
            await expect(
                service.claimUpload({
                    ...claimParams,
                    ownerEntityType: 'patient',
                }),
            ).rejects.toThrow('Vínculo inválido');
        });

        it('deve retornar 400 UPLOAD_CLAIM_FAILED quando repositório não conseguir reivindicar', async () => {
            await expect(service.claimUpload(claimParams)).rejects.toMatchObject({
                statusCode: 400,
                code: 'UPLOAD_CLAIM_FAILED',
            });
        });

        it('deve reivindicar upload e repassar transação ao repositório', async () => {
            const upload = await seedUpload({ status: 'ready' });
            const claimSpy = vi.spyOn(repository, 'claim');
            const tx = {} as never;

            const claimed = await service.claimUpload({ ...claimParams, uploadId: upload.id }, tx);

            expect(claimed.status).toBe('claimed');
            expect(claimSpy).toHaveBeenCalledWith({ ...claimParams, uploadId: upload.id }, tx);
        });
    });

    describe('[method]: #releaseUpload', () => {
        it('deve delegar ao repositório com transação', async () => {
            const upload = await seedUpload({
                status: 'claimed',
                ownerEntityType: 'user',
                ownerEntityId: ACTOR_UUID,
                claimedAt: new Date(),
                expiresAt: null,
            });
            const releaseSpy = vi.spyOn(repository, 'release');
            const tx = {} as never;

            const released = await service.releaseUpload({ uploadId: upload.id, expectedOwnerEntityType: 'user', expectedOwnerEntityId: ACTOR_UUID }, tx);

            expect(released).toMatchObject({ id: upload.id });
            expect(releaseSpy).toHaveBeenCalledWith({ uploadId: upload.id, expectedOwnerEntityType: 'user', expectedOwnerEntityId: ACTOR_UUID }, tx);
        });
    });

    describe('[method]: #deleteObjectAfterCommit', () => {
        it('deve ser no-op quando ref for null', async () => {
            const deleteSpy = vi.spyOn(storage, 'deleteObject');
            await service.deleteObjectAfterCommit(null);
            expect(deleteSpy).not.toHaveBeenCalled();
        });

        it('deve remover objeto quando driver corresponder', async () => {
            await storage.putObject('key.png', pngBuffer, 'image/png');
            const deleteSpy = vi.spyOn(storage, 'deleteObject');

            await service.deleteObjectAfterCommit({ id: UPLOAD_UUID, storageDriver: 'local', storageKey: 'key.png' });

            expect(deleteSpy).toHaveBeenCalledWith('key.png');
            expect(storage.objects.has('key.png')).toBe(false);
        });

        it('deve registrar log e Sentry quando driver divergir, sem deletar', async () => {
            const deleteSpy = vi.spyOn(storage, 'deleteObject');

            await service.deleteObjectAfterCommit({ id: UPLOAD_UUID, storageDriver: 's3', storageKey: 'key.png' });

            expect(deleteSpy).not.toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalled();
            expect(Sentry.captureMessage).toHaveBeenCalledWith('[Uploads] Divergência de driver ao remover objeto físico.', expect.objectContaining({ level: 'error' }));
        });

        it('deve registrar log e Sentry quando exclusão física falhar, sem propagar erro', async () => {
            vi.spyOn(storage, 'deleteObject').mockRejectedValueOnce(new Error('disk failure'));

            await expect(service.deleteObjectAfterCommit({ id: UPLOAD_UUID, storageDriver: 'local', storageKey: 'key.png' })).resolves.toBeUndefined();

            expect(logger.error).toHaveBeenCalled();
            expect(Sentry.captureException).toHaveBeenCalled();
        });
    });

    describe('[10 integração leve] fluxo completo local', () => {
        it('init -> upload local -> complete -> leitura de conteúdo', async () => {
            const init = await service.initUpload({
                purpose: 'user_avatar',
                originalFilename: 'avatar.png',
                mimeType: 'image/png',
                sizeBytes: pngBuffer.byteLength,
                actorId: ACTOR_UUID,
            });

            await service.putLocalUploadContent({
                uploadId: init.upload.id,
                actorId: ACTOR_UUID,
                contentType: 'image/png',
                body: pngBuffer,
            });

            const completed = await service.completeUpload({ uploadId: init.upload.id, actorId: ACTOR_UUID });
            expect(completed.status).toBe('ready');

            const content = await service.getUploadContent({ uploadId: init.upload.id, actorId: ACTOR_UUID });
            expect(content.mimeType).toBe('image/webp');
            expect(content.sizeBytes).toBe(completed.sizeBytes);
            content.stream.destroy();

            expect(makeUploadRecord({ id: init.upload.id }).id).toBe(init.upload.id);
        });
    });
});

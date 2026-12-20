import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTOR_UUID, makeUploadRecord } from '@/modules/uploads/tests/factories/uploads.factory';
import { InMemoryStorageProvider } from '@/modules/uploads/tests/helpers/in-memory-storage.provider';
import { InMemoryUploadsRepository } from '@/modules/uploads/tests/repositories/in-memory-uploads.repository';
import type { UploadRecord, UploadStorageRef } from '@/modules/uploads/types/uploads.types';
import {
    DEFAULT_UPLOAD_CLEANUP_BATCH_SIZE,
    DEFAULT_UPLOAD_CLEANUP_INITIAL_DELAY_MS,
    DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS,
    DEFAULT_UPLOAD_CLEANUP_LOCK_TTL_SECONDS,
    DEFAULT_UPLOAD_CLEANUP_MAX_BATCHES_PER_RUN,
    DEFAULT_UPLOAD_PURGE_GRACE_MINUTES,
    type IUploadCleanupLockClient,
    runUploadCleanup,
    startUploadCleanupJob,
    UPLOAD_CLEANUP_LOCK_KEY,
} from '../upload-cleanup.job';

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
    captureMessage: vi.fn(),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const NOW = new Date('2026-12-20T12:00:00.000Z');

function makeRef(override: Partial<UploadStorageRef> = {}): UploadStorageRef {
    return {
        id: '11111111-1111-4111-8111-111111111111',
        storageDriver: 'local',
        storageKey: 'user_avatar/2026/12/a.png',
        ...override,
    };
}

describe('[UNIT TEST]: Upload Cleanup Job', () => {
    let repository: InMemoryUploadsRepository;
    let storage: InMemoryStorageProvider;

    beforeEach(() => {
        vi.clearAllMocks();
        repository = new InMemoryUploadsRepository();
        storage = new InMemoryStorageProvider('local');
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    async function seedDeletedUpload(override: Partial<UploadRecord> = {}): Promise<UploadRecord> {
        const created = await repository.create({
            purpose: override.purpose ?? 'user_avatar',
            storageDriver: override.storageDriver ?? 'local',
            storageKey: override.storageKey ?? `user_avatar/2026/12/${Math.random().toString(36).slice(2)}.png`,
            originalFilename: override.originalFilename ?? 'avatar.png',
            mimeType: override.mimeType ?? 'image/png',
            sizeBytes: override.sizeBytes ?? 10,
            uploadedById: override.uploadedById ?? ACTOR_UUID,
            expiresAt: override.expiresAt ?? new Date('2026-12-20T13:00:00.000Z'),
        });

        const merged: UploadRecord = {
            ...created,
            ...override,
            status: override.status ?? 'deleted',
            deletedAt: override.deletedAt ?? new Date('2026-12-20T11:00:00.000Z'),
            expiresAt: override.expiresAt ?? null,
        };
        const index = repository.items.findIndex((item) => item.id === created.id);
        repository.items[index] = merged;
        return merged;
    }

    describe('[function]: runUploadCleanup - validação de configuração', () => {
        it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('deve rejeitar lockTtlSeconds inválido (%s)', async (lockTtlSeconds) => {
            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, config: { lockTtlSeconds } })).rejects.toThrow(
                'Configuração de limpeza de uploads inválida: "lockTtlSeconds" deve ser um inteiro positivo.',
            );
        });

        it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('deve rejeitar purgeGraceMinutes inválido (%s)', async (purgeGraceMinutes) => {
            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, config: { purgeGraceMinutes } })).rejects.toThrow(
                'Configuração de limpeza de uploads inválida: "purgeGraceMinutes" deve ser maior ou igual a zero.',
            );
        });

        it.each([0, -1, 2.5, Number.NaN])('deve rejeitar batchSize inválido (%s)', async (batchSize) => {
            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, config: { batchSize } })).rejects.toThrow(
                'Configuração de limpeza de uploads inválida: "batchSize" deve ser um inteiro positivo.',
            );
        });

        it.each([0, -1, 1.2, Number.POSITIVE_INFINITY])('deve rejeitar maxBatchesPerRun inválido (%s)', async (maxBatchesPerRun) => {
            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, config: { maxBatchesPerRun } })).rejects.toThrow(
                'Configuração de limpeza de uploads inválida: "maxBatchesPerRun" deve ser um inteiro positivo.',
            );
        });
    });

    describe('[function]: runUploadCleanup - lock distribuído', () => {
        it('deve pular execução quando lock já estiver ativo, sem tocar no repositório nem liberar lock', async () => {
            const lockClient: IUploadCleanupLockClient = {
                set: vi.fn().mockResolvedValue(null),
                eval: vi.fn(),
            };
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted');
            const findSpy = vi.spyOn(repository, 'findDeletedForPurge');

            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient });

            expect(lockClient.set).toHaveBeenCalledWith(UPLOAD_CLEANUP_LOCK_KEY, expect.any(String), 'EX', 300, 'NX');
            expect(result).toEqual({ skipped: true, expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 0 });
            expect(markSpy).not.toHaveBeenCalled();
            expect(findSpy).not.toHaveBeenCalled();
            expect(lockClient.eval).not.toHaveBeenCalled();
            expect(logger.debug).toHaveBeenCalledWith({ lockKey: UPLOAD_CLEANUP_LOCK_KEY }, '[UploadCleanup] Limpeza ignorada — lock já ativo.');
        });

        it('deve usar lockTtlSeconds customizado na aquisição', async () => {
            const lockClient: IUploadCleanupLockClient = { set: vi.fn().mockResolvedValue(null) };

            await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient, config: { lockTtlSeconds: 45 } });

            expect(lockClient.set).toHaveBeenCalledWith(UPLOAD_CLEANUP_LOCK_KEY, expect.any(String), 'EX', 45, 'NX');
        });

        it('deve ignorar execução e logar warn quando Redis falhar ao adquirir lock', async () => {
            const redisError = new Error('redis down');
            const lockClient: IUploadCleanupLockClient = {
                set: vi.fn().mockRejectedValue(redisError),
                eval: vi.fn(),
            };
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted');

            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient });

            expect(result).toEqual({ skipped: true, expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 0 });
            expect(logger.warn).toHaveBeenCalledWith(
                { err: redisError, lockKey: UPLOAD_CLEANUP_LOCK_KEY },
                '[UploadCleanup] Falha ao adquirir lock no Redis — execução adiada para o próximo ciclo.',
            );
            expect(markSpy).not.toHaveBeenCalled();
            expect(lockClient.eval).not.toHaveBeenCalled();
        });

        it('deve liberar lock com script compare-and-delete usando mesmo token ao final', async () => {
            const lockClient: IUploadCleanupLockClient = {
                set: vi.fn().mockResolvedValue('OK'),
                eval: vi.fn().mockResolvedValue(1),
            };

            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient });

            expect(result).toEqual({ skipped: false, expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 0 });
            const tokenUsed = (lockClient.set as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as string;
            expect(lockClient.eval).toHaveBeenCalledOnce();
            const evalArgs = (lockClient.eval as ReturnType<typeof vi.fn>).mock.calls[0];
            expect(evalArgs?.[0]).toContain("redis.call('get', KEYS[1]) == ARGV[1]");
            expect(evalArgs?.[1]).toBe(1);
            expect(evalArgs?.[2]).toBe(UPLOAD_CLEANUP_LOCK_KEY);
            expect(evalArgs?.[3]).toBe(tokenUsed);
        });

        it('deve capturar falha ao liberar lock sem propagar erro', async () => {
            const releaseError = new Error('eval failed');
            const lockClient: IUploadCleanupLockClient = {
                set: vi.fn().mockResolvedValue('OK'),
                eval: vi.fn().mockRejectedValue(releaseError),
            };

            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient });

            expect(result.skipped).toBe(false);
            expect(logger.warn).toHaveBeenCalledWith(
                { err: releaseError, lockKey: UPLOAD_CLEANUP_LOCK_KEY },
                '[UploadCleanup] Falha ao liberar lock no Redis — expirará pelo TTL.',
            );
        });

        it('deve funcionar sem lockClient e sem método eval', async () => {
            const lockClient: IUploadCleanupLockClient = { set: vi.fn().mockResolvedValue('OK') };

            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, lockClient })).resolves.toMatchObject({ skipped: false });
            await expect(runUploadCleanup({ uploadsRepository: repository, storageProvider: storage })).resolves.toMatchObject({ skipped: false });
        });
    });

    describe('[function]: runUploadCleanup - expiração em lotes', () => {
        it('deve parar de marcar expirados quando último lote vier incompleto', async () => {
            const markSpy = vi
                .spyOn(repository, 'markExpiredAsDeleted')
                .mockResolvedValueOnce([makeRef({ id: '11111111-1111-4111-8111-111111111111' }), makeRef({ id: '22222222-2222-4222-8222-222222222222' })])
                .mockResolvedValueOnce([makeRef({ id: '33333333-3333-4333-8333-333333333333' })]);
            const findSpy = vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage, config: { batchSize: 2, purgeGraceMinutes: 15 } });

            expect(markSpy).toHaveBeenCalledTimes(2);
            expect(markSpy).toHaveBeenNthCalledWith(1, NOW, 2);
            expect(markSpy).toHaveBeenNthCalledWith(2, NOW, 2);
            expect(result.expiredMarked).toBe(3);
            expect(findSpy).toHaveBeenCalledWith(new Date('2026-12-20T11:45:00.000Z'), 2);
            expect(logger.info).toHaveBeenCalledWith(
                { expiredMarked: 3, purged: 0, failed: 0, skippedDriverMismatch: 0 },
                '[UploadCleanup] Ciclo de limpeza concluído.',
            );
        });

        it('deve limitar quantidade de lotes de expiração a maxBatchesPerRun', async () => {
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted').mockResolvedValue([makeRef(), makeRef({ id: '22222222-2222-4222-8222-222222222222' })]);
            vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 2, maxBatchesPerRun: 3 },
            });

            expect(markSpy).toHaveBeenCalledTimes(3);
            expect(result.expiredMarked).toBe(6);
        });
    });

    describe('[function]: runUploadCleanup - expurgo físico', () => {
        it('deve expurgar apenas registros deletados antes da janela de carência, em lotes, e logar info', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            const old1 = await seedDeletedUpload({ storageKey: 'k/old1.png', deletedAt: new Date('2026-12-20T10:00:00.000Z') });
            const old2 = await seedDeletedUpload({ storageKey: 'k/old2.png', deletedAt: new Date('2026-12-20T11:00:00.000Z') });
            const old3 = await seedDeletedUpload({ storageKey: 'k/old3.png', deletedAt: new Date('2026-12-20T11:44:00.000Z') });
            const recent = await seedDeletedUpload({ storageKey: 'k/recent.png', deletedAt: new Date('2026-12-20T11:46:00.000Z') });

            for (const key of ['k/old1.png', 'k/old2.png', 'k/old3.png', 'k/recent.png']) {
                await storage.putObject(key, Buffer.from('x'), 'image/png');
            }

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 2, purgeGraceMinutes: 15 },
            });

            expect(result).toEqual({ skipped: false, expiredMarked: 0, purged: 3, failed: 0, skippedDriverMismatch: 0 });
            expect(repository.items.map((item) => item.id)).toEqual([recent.id]);
            expect(storage.objects.has('k/old1.png')).toBe(false);
            expect(storage.objects.has('k/old2.png')).toBe(false);
            expect(storage.objects.has('k/old3.png')).toBe(false);
            expect(storage.objects.has('k/recent.png')).toBe(true);
            expect(old1.id).toBeDefined();
            expect(old2.id).toBeDefined();
            expect(old3.id).toBeDefined();
            expect(logger.info).toHaveBeenCalledWith(
                { expiredMarked: 0, purged: 3, failed: 0, skippedDriverMismatch: 0 },
                '[UploadCleanup] Ciclo de limpeza concluído.',
            );
            expect(logger.warn).not.toHaveBeenCalled();
        });

        it('deve contar falha ao deletar objeto, capturar no Sentry, logar erro e interromper lote sem progresso', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            await seedDeletedUpload({ storageKey: 'k/fail1.png' });
            await seedDeletedUpload({ storageKey: 'k/fail2.png' });
            const deleteError = new Error('disk failure');
            vi.spyOn(storage, 'deleteObject').mockRejectedValueOnce(deleteError);
            const findSpy = vi.spyOn(repository, 'findDeletedForPurge');
            const dbDeleteSpy = vi.spyOn(repository, 'deletePurgedById');

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 1, purgeGraceMinutes: 15 },
            });

            expect(result).toMatchObject({ purged: 0, failed: 1, skippedDriverMismatch: 0 });
            expect(findSpy).toHaveBeenCalledOnce();
            expect(dbDeleteSpy).not.toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalledWith(
                { err: deleteError, uploadId: expect.any(String), storageDriver: 'local' },
                '[UploadCleanup] Falha ao expurgar upload removido no armazenamento ou banco.',
            );
            expect(Sentry.captureException).toHaveBeenCalledWith(
                deleteError,
                expect.objectContaining({
                    tags: { component: 'upload-cleanup', step: 'purge-object' },
                    extra: { uploadId: expect.any(String), storageDriver: 'local' },
                }),
            );
            expect(logger.warn).toHaveBeenCalledWith(
                { expiredMarked: 0, purged: 0, failed: 1, skippedDriverMismatch: 0 },
                '[UploadCleanup] Ciclo de limpeza concluído com falhas parciais.',
            );
            expect(repository.items).toHaveLength(2);
        });

        it('deve contar falha quando remoção no banco falhar após deletar objeto', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            const candidate = await seedDeletedUpload({ storageKey: 'k/db-fail.png' });
            await storage.putObject('k/db-fail.png', Buffer.from('x'), 'image/png');
            const dbError = new Error('db failure');
            vi.spyOn(repository, 'deletePurgedById').mockRejectedValueOnce(dbError);

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 10 },
            });

            expect(result).toMatchObject({ purged: 0, failed: 1 });
            expect(storage.objects.has('k/db-fail.png')).toBe(false);
            expect(logger.error).toHaveBeenCalled();
            expect(Sentry.captureException).toHaveBeenCalledWith(dbError, expect.any(Object));
            expect(repository.items.some((item) => item.id === candidate.id)).toBe(true);
        });

        it('deve ignorar candidatos com driver divergente, logar erro, capturar mensagem no Sentry e seguir', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            const mismatch = await seedDeletedUpload({ storageDriver: 's3', storageKey: 'k/s3.png' });
            const deleteSpy = vi.spyOn(storage, 'deleteObject');
            const dbDeleteSpy = vi.spyOn(repository, 'deletePurgedById');

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 10 },
            });

            expect(result).toEqual({ skipped: false, expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 1 });
            expect(deleteSpy).not.toHaveBeenCalled();
            expect(dbDeleteSpy).not.toHaveBeenCalled();
            expect(logger.error).toHaveBeenCalledWith(
                { uploadId: mismatch.id, recordDriver: 's3', activeDriver: 'local' },
                '[UploadCleanup] Limpeza ignorada para upload: driver do registro difere do driver ativo.',
            );
            expect(Sentry.captureMessage).toHaveBeenCalledWith(
                '[UploadCleanup] Divergência de driver ao expurgar upload.',
                expect.objectContaining({
                    level: 'error',
                    tags: { component: 'upload-cleanup', step: 'driver-mismatch' },
                    extra: { uploadId: mismatch.id, recordDriver: 's3', activeDriver: 'local' },
                }),
            );
            expect(logger.warn).toHaveBeenCalledWith(
                { expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 1 },
                '[UploadCleanup] Ciclo de limpeza concluído com falhas parciais.',
            );
        });

        it('deve interromper após lote quando nenhum candidato for efetivamente expurgado (deletePurgedById false)', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            await seedDeletedUpload({ storageKey: 'k/noop1.png' });
            await seedDeletedUpload({ storageKey: 'k/noop2.png' });
            vi.spyOn(repository, 'deletePurgedById').mockResolvedValue(false);
            const findSpy = vi.spyOn(repository, 'findDeletedForPurge');

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 1 },
            });

            expect(result).toMatchObject({ purged: 0, failed: 0, skippedDriverMismatch: 0 });
            expect(findSpy).toHaveBeenCalledOnce();
            expect(repository.items).toHaveLength(2);
            expect(logger.info).not.toHaveBeenCalled();
            expect(logger.warn).not.toHaveBeenCalled();
        });

        it('deve continuar para o próximo lote quando lote cheio teve progresso', async () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(NOW);

            for (const key of ['k/p1.png', 'k/p2.png', 'k/p3.png']) {
                await seedDeletedUpload({ storageKey: key });
            }
            const findSpy = vi.spyOn(repository, 'findDeletedForPurge');

            const result = await runUploadCleanup({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { batchSize: 2, maxBatchesPerRun: 5 },
            });

            expect(result.purged).toBe(3);
            expect(findSpy).toHaveBeenCalledTimes(2);
            expect(repository.items).toHaveLength(0);
        });

        it('deve usar valores padrão e não logar info/warn quando não houver trabalho', async () => {
            const result = await runUploadCleanup({ uploadsRepository: repository, storageProvider: storage });

            expect(result).toEqual({ skipped: false, expiredMarked: 0, purged: 0, failed: 0, skippedDriverMismatch: 0 });
            expect(logger.info).not.toHaveBeenCalled();
            expect(logger.warn).not.toHaveBeenCalled();
            expect(DEFAULT_UPLOAD_PURGE_GRACE_MINUTES).toBe(15);
            expect(DEFAULT_UPLOAD_CLEANUP_BATCH_SIZE).toBe(100);
            expect(DEFAULT_UPLOAD_CLEANUP_MAX_BATCHES_PER_RUN).toBe(10);
            expect(DEFAULT_UPLOAD_CLEANUP_LOCK_TTL_SECONDS).toBe(300);
            expect(DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS).toBe(15 * 60 * 1000);
            expect(DEFAULT_UPLOAD_CLEANUP_INITIAL_DELAY_MS).toBe(60 * 1000);
            expect(makeUploadRecord()).toBeDefined();
        });
    });

    describe('[function]: startUploadCleanupJob', () => {
        it('deve validar intervalMs e initialDelayMs', () => {
            for (const intervalMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
                expect(() => startUploadCleanupJob({ uploadsRepository: repository, storageProvider: storage, config: { intervalMs } })).toThrow(
                    'Configuração de limpeza de uploads inválida: "intervalMs" deve ser maior que zero.',
                );
            }

            for (const initialDelayMs of [-1, Number.NaN, Number.NEGATIVE_INFINITY]) {
                expect(() => startUploadCleanupJob({ uploadsRepository: repository, storageProvider: storage, config: { initialDelayMs } })).toThrow(
                    'Configuração de limpeza de uploads inválida: "initialDelayMs" deve ser maior ou igual a zero.',
                );
            }
        });

        it('deve agendar primeira execução após initialDelayMs e repetir a cada intervalMs', async () => {
            vi.useFakeTimers();
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted').mockResolvedValue([]);
            vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            const handle = startUploadCleanupJob({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { initialDelayMs: 1000, intervalMs: 5000 },
            });

            expect(markSpy).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(999);
            expect(markSpy).not.toHaveBeenCalled();

            await vi.advanceTimersByTimeAsync(1);
            expect(markSpy).toHaveBeenCalledTimes(1);
            await handle.waitForCurrentRun();

            await vi.advanceTimersByTimeAsync(3999);
            expect(markSpy).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(1);
            expect(markSpy).toHaveBeenCalledTimes(2);
            await handle.waitForCurrentRun();

            await vi.advanceTimersByTimeAsync(5000);
            expect(markSpy).toHaveBeenCalledTimes(3);
            await handle.waitForCurrentRun();

            handle.stop();
        });

        it('não deve sobrepor execuções quando tick anterior ainda estiver em andamento', async () => {
            vi.useFakeTimers();
            let releaseFirstRun!: () => void;
            const firstRunGate = new Promise<void>((resolve) => {
                releaseFirstRun = resolve;
            });
            const markSpy = vi
                .spyOn(repository, 'markExpiredAsDeleted')
                .mockImplementationOnce(async () => {
                    await firstRunGate;
                    return [];
                })
                .mockResolvedValue([]);
            vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            const handle = startUploadCleanupJob({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { initialDelayMs: 100, intervalMs: 100 },
            });

            await vi.advanceTimersByTimeAsync(100);
            expect(markSpy).toHaveBeenCalledTimes(1);

            await vi.advanceTimersByTimeAsync(100);
            expect(markSpy).toHaveBeenCalledTimes(1);

            releaseFirstRun();
            await handle.waitForCurrentRun();

            await vi.advanceTimersByTimeAsync(100);
            expect(markSpy).toHaveBeenCalledTimes(2);
            await handle.waitForCurrentRun();

            handle.stop();
        });

        it('stop deve impedir execuções futuras', async () => {
            vi.useFakeTimers();
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted').mockResolvedValue([]);
            vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            const handle = startUploadCleanupJob({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { initialDelayMs: 100, intervalMs: 100 },
            });

            handle.stop();
            await vi.advanceTimersByTimeAsync(1000);
            expect(markSpy).not.toHaveBeenCalled();
            await expect(handle.waitForCurrentRun()).resolves.toBeUndefined();
        });

        it('deve capturar erro inesperado do tick, logar/Sentry e continuar nos próximos ciclos', async () => {
            vi.useFakeTimers();
            const tickError = new Error('unexpected boom');
            const markSpy = vi.spyOn(repository, 'markExpiredAsDeleted').mockRejectedValueOnce(tickError).mockResolvedValue([]);
            vi.spyOn(repository, 'findDeletedForPurge').mockResolvedValue([]);

            const handle = startUploadCleanupJob({
                uploadsRepository: repository,
                storageProvider: storage,
                config: { initialDelayMs: 50, intervalMs: 100 },
            });

            await vi.advanceTimersByTimeAsync(50);
            await handle.waitForCurrentRun();

            expect(markSpy).toHaveBeenCalledTimes(1);
            expect(logger.error).toHaveBeenCalledWith(
                { err: tickError },
                '[UploadCleanup] Erro inesperado ao executar job de limpeza de uploads.',
            );
            expect(Sentry.captureException).toHaveBeenCalledWith(tickError, {
                tags: { component: 'upload-cleanup', step: 'tick' },
            });

            await vi.advanceTimersByTimeAsync(50);
            await handle.waitForCurrentRun();
            expect(markSpy).toHaveBeenCalledTimes(2);

            handle.stop();
        });
    });
});

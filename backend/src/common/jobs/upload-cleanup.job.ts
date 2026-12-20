import type { IStorageProvider } from '@/common/infra/providers/storage/storage.provider';
import { logger } from '@/common/utils/logger';
import type { IUploadsRepository } from '@/modules/uploads/repositories/uploads.repository';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import type { ICleanupLockClient } from './session-cleanup.job';

const MS_PER_MINUTE = 60 * 1000;

export const UPLOAD_CLEANUP_LOCK_KEY = 'lock:upload-cleanup';
export const DEFAULT_UPLOAD_CLEANUP_LOCK_TTL_SECONDS = 300;
export const DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS = 15 * MS_PER_MINUTE;
export const DEFAULT_UPLOAD_CLEANUP_INITIAL_DELAY_MS = 60 * 1000;
export const DEFAULT_UPLOAD_PURGE_GRACE_MINUTES = 15;
export const DEFAULT_UPLOAD_CLEANUP_BATCH_SIZE = 100;
export const DEFAULT_UPLOAD_CLEANUP_MAX_BATCHES_PER_RUN = 10;

const RELEASE_LOCK_SCRIPT = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

export interface IUploadCleanupLockClient extends ICleanupLockClient {
    eval?(script: string, numKeys: number, ...args: string[]): Promise<unknown>;
}

export interface UploadCleanupConfig {
    lockTtlSeconds?: number;
    purgeGraceMinutes?: number;
    batchSize?: number;
    maxBatchesPerRun?: number;
    intervalMs?: number;
    initialDelayMs?: number;
}

export interface UploadCleanupDeps {
    uploadsRepository: IUploadsRepository;
    storageProvider: IStorageProvider;
    lockClient?: IUploadCleanupLockClient;
    config?: UploadCleanupConfig;
}

export interface UploadCleanupResult {
    skipped: boolean;
    expiredMarked: number;
    purged: number;
    failed: number;
    skippedDriverMismatch: number;
}

export interface UploadCleanupHandle {
    stop: () => void;
    waitForCurrentRun: () => Promise<void>;
}

function assertPositiveInteger(value: number, fieldName: string): number {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`Configuração de limpeza de uploads inválida: "${fieldName}" deve ser um inteiro positivo.`);
    }

    return value;
}

function assertNonNegativeFinite(value: number, fieldName: string): number {
    if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Configuração de limpeza de uploads inválida: "${fieldName}" deve ser maior ou igual a zero.`);
    }

    return value;
}

function assertPositiveFinite(value: number, fieldName: string): number {
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`Configuração de limpeza de uploads inválida: "${fieldName}" deve ser maior que zero.`);
    }

    return value;
}

export async function runUploadCleanup(deps: UploadCleanupDeps): Promise<UploadCleanupResult> {
    const config = deps.config ?? {};
    const lockTtlSeconds = assertPositiveInteger(config.lockTtlSeconds ?? DEFAULT_UPLOAD_CLEANUP_LOCK_TTL_SECONDS, 'lockTtlSeconds');
    const purgeGraceMinutes = assertNonNegativeFinite(config.purgeGraceMinutes ?? DEFAULT_UPLOAD_PURGE_GRACE_MINUTES, 'purgeGraceMinutes');
    const batchSize = assertPositiveInteger(config.batchSize ?? DEFAULT_UPLOAD_CLEANUP_BATCH_SIZE, 'batchSize');
    const maxBatchesPerRun = assertPositiveInteger(config.maxBatchesPerRun ?? DEFAULT_UPLOAD_CLEANUP_MAX_BATCHES_PER_RUN, 'maxBatchesPerRun');

    let lockAcquired = false;
    let lockToken: string | null = null;

    if (deps.lockClient) {
        lockToken = crypto.randomUUID();

        try {
            const lockResult = await deps.lockClient.set(UPLOAD_CLEANUP_LOCK_KEY, lockToken, 'EX', lockTtlSeconds, 'NX');

            if (lockResult !== 'OK') {
                logger.debug({ lockKey: UPLOAD_CLEANUP_LOCK_KEY }, '[UploadCleanup] Limpeza ignorada — lock já ativo.');
                return {
                    skipped: true,
                    expiredMarked: 0,
                    purged: 0,
                    failed: 0,
                    skippedDriverMismatch: 0,
                };
            }

            lockAcquired = true;
        } catch (error) {
            logger.warn({ err: error, lockKey: UPLOAD_CLEANUP_LOCK_KEY }, '[UploadCleanup] Falha ao adquirir lock no Redis — execução adiada para o próximo ciclo.');
            return {
                skipped: true,
                expiredMarked: 0,
                purged: 0,
                failed: 0,
                skippedDriverMismatch: 0,
            };
        }
    }

    let expiredMarked = 0;
    let purged = 0;
    let failed = 0;
    let skippedDriverMismatch = 0;

    try {
        const now = new Date();

        for (let batch = 0; batch < maxBatchesPerRun; batch += 1) {
            const expiredRefs = await deps.uploadsRepository.markExpiredAsDeleted(now, batchSize);
            expiredMarked += expiredRefs.length;

            if (expiredRefs.length < batchSize) {
                break;
            }
        }

        const deletedBefore = new Date(now.getTime() - purgeGraceMinutes * MS_PER_MINUTE);

        for (let batch = 0; batch < maxBatchesPerRun; batch += 1) {
            const candidates = await deps.uploadsRepository.findDeletedForPurge(deletedBefore, batchSize);

            if (candidates.length === 0) {
                break;
            }

            let purgedInBatch = 0;

            for (const ref of candidates) {
                if (ref.storageDriver !== deps.storageProvider.driver) {
                    skippedDriverMismatch += 1;
                    logger.error(
                        {
                            uploadId: ref.id,
                            recordDriver: ref.storageDriver,
                            activeDriver: deps.storageProvider.driver,
                        },
                        '[UploadCleanup] Limpeza ignorada para upload: driver do registro difere do driver ativo.',
                    );
                    Sentry.captureMessage('[UploadCleanup] Divergência de driver ao expurgar upload.', {
                        level: 'error',
                        tags: { component: 'upload-cleanup', step: 'driver-mismatch' },
                        extra: {
                            uploadId: ref.id,
                            recordDriver: ref.storageDriver,
                            activeDriver: deps.storageProvider.driver,
                        },
                    });
                    continue;
                }

                try {
                    await deps.storageProvider.deleteObject(ref.storageKey);
                    const wasDeleted = await deps.uploadsRepository.deletePurgedById(ref.id);

                    if (wasDeleted) {
                        purged += 1;
                        purgedInBatch += 1;
                    }
                } catch (error) {
                    failed += 1;
                    logger.error(
                        {
                            err: error,
                            uploadId: ref.id,
                            storageDriver: ref.storageDriver,
                        },
                        '[UploadCleanup] Falha ao expurgar upload removido no armazenamento ou banco.',
                    );
                    Sentry.captureException(error, {
                        tags: { component: 'upload-cleanup', step: 'purge-object' },
                        extra: {
                            uploadId: ref.id,
                            storageDriver: ref.storageDriver,
                        },
                    });
                }
            }

            if (candidates.length < batchSize || purgedInBatch === 0) {
                break;
            }
        }

        if (failed > 0 || skippedDriverMismatch > 0) {
            logger.warn({ expiredMarked, purged, failed, skippedDriverMismatch }, '[UploadCleanup] Ciclo de limpeza concluído com falhas parciais.');
        } else if (expiredMarked > 0 || purged > 0) {
            logger.info({ expiredMarked, purged, failed, skippedDriverMismatch }, '[UploadCleanup] Ciclo de limpeza concluído.');
        }

        return {
            skipped: false,
            expiredMarked,
            purged,
            failed,
            skippedDriverMismatch,
        };
    } finally {
        if (lockAcquired && deps.lockClient?.eval && lockToken) {
            try {
                await deps.lockClient.eval(RELEASE_LOCK_SCRIPT, 1, UPLOAD_CLEANUP_LOCK_KEY, lockToken);
            } catch (error) {
                logger.warn({ err: error, lockKey: UPLOAD_CLEANUP_LOCK_KEY }, '[UploadCleanup] Falha ao liberar lock no Redis — expirará pelo TTL.');
            }
        }
    }
}

export function startUploadCleanupJob(deps: UploadCleanupDeps): UploadCleanupHandle {
    const config = deps.config ?? {};
    const intervalMs = assertPositiveFinite(config.intervalMs ?? DEFAULT_UPLOAD_CLEANUP_INTERVAL_MS, 'intervalMs');
    const initialDelayMs = assertNonNegativeFinite(config.initialDelayMs ?? DEFAULT_UPLOAD_CLEANUP_INITIAL_DELAY_MS, 'initialDelayMs');

    let stopped = false;
    let inFlight: Promise<void> | null = null;

    const runTick = (): void => {
        if (stopped || inFlight !== null) {
            return;
        }

        inFlight = runUploadCleanup(deps)
            .then(() => undefined)
            .catch((error: unknown) => {
                logger.error({ err: error }, '[UploadCleanup] Erro inesperado ao executar job de limpeza de uploads.');
                Sentry.captureException(error, {
                    tags: { component: 'upload-cleanup', step: 'tick' },
                });
            })
            .finally(() => {
                inFlight = null;
            });
    };

    const initialTimer = setTimeout(runTick, initialDelayMs);
    initialTimer.unref();

    const intervalTimer = setInterval(runTick, intervalMs);
    intervalTimer.unref();

    return {
        stop: () => {
            stopped = true;
            clearTimeout(initialTimer);
            clearInterval(intervalTimer);
        },
        waitForCurrentRun: async () => {
            if (inFlight) {
                await inFlight;
            }
        },
    };
}

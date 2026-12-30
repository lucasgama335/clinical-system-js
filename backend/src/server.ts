import '@/instrument';

import { app } from '@/common/app';
import { auditLogsService, storageProvider } from '@/common/composition-root';
import { recurringExpensesService } from '@/modules/financial/expenses/expenses.composition';
import { startRecurringExpensesJob } from '@/modules/financial/expenses/recurring-expenses.job';
import { redisClient } from '@/common/infra/redis-client.provider';
import { startSessionCleanupJob } from '@/common/jobs/session-cleanup.job';
import { startUploadCleanupJob } from '@/common/jobs/upload-cleanup.job';
import { startPatientTomographyImportWorker } from '@/modules/patients/tomographies/patient-tomography-import.worker';
import { patientActivityTracker, patientTimelineService } from '@/modules/patients/patients.composition';
import { logger } from '@/common/utils/logger';
import { tvPanelBroker } from '@/modules/queue-panel/queue-panel.composition';
import { closeDatabaseConnection, testDatabaseConnection } from '@/database';
import {
    auditLogsRepository,
    loginAttemptRepository,
    mailOutboxRepository,
    patientTomographiesRepository,
    patientsRepository,
    refreshTokenRepository,
    trustedDevicesRepository,
    uploadsRepository,
    userRepository,
} from '@/database/repositories';
import { env } from '@/env';
import * as Sentry from '@sentry/node';

const SHUTDOWN_TIMEOUT_MS = 25_000;

function flushLogger(): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, 500);
        timer.unref();
        logger.flush(() => {
            clearTimeout(timer);
            resolve();
        });
    });
}

let isFatalExiting = false;

async function handleFatalProcessError(event: 'unhandledRejection' | 'uncaughtException', error: unknown): Promise<void> {
    if (isFatalExiting) return;
    isFatalExiting = true;
    logger.fatal({ err: error, event }, 'Erro fatal não tratado no processo. Encerrando servidor...');
    Sentry.captureException(error, { tags: { component: 'process', event } });
    await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
    process.exit(1);
}

process.on('unhandledRejection', (reason) => {
    void handleFatalProcessError('unhandledRejection', reason);
});
process.on('uncaughtException', (error) => {
    void handleFatalProcessError('uncaughtException', error);
});

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error(message)), timeoutMs);
                timer.unref();
            }),
        ]);
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}

async function ensureRedisConnected(timeoutMs = env.REDIS_CONNECT_TIMEOUT_MS): Promise<void> {
    const timeoutMessage = `Timeout ao conectar no Redis após ${timeoutMs}ms (status: ${redisClient.status})`;
    if (redisClient.status === 'ready') {
        await withTimeout(redisClient.ping(), timeoutMs, timeoutMessage);
        return;
    }
    if (redisClient.status === 'wait') {
        await withTimeout(
            redisClient.connect().then(() => redisClient.ping()),
            timeoutMs,
            timeoutMessage,
        );
        return;
    }
    await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
            clearTimeout(timer);
            redisClient.off('ready', onReady);
            redisClient.off('error', onError);
        };
        const onReady = () => {
            cleanup();
            resolve();
        };
        const onError = (err: Error) => {
            cleanup();
            reject(err);
        };
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error(timeoutMessage));
        }, timeoutMs);
        timer.unref();
        redisClient.once('ready', onReady);
        redisClient.once('error', onError);
        if (redisClient.status === 'ready') {
            onReady();
        }
    });
    await withTimeout(redisClient.ping(), timeoutMs, timeoutMessage);
}

async function bootstrap() {
    try {
        await testDatabaseConnection();
        logger.info('Conexão com PostgreSQL estabelecida com sucesso.');
    } catch (error) {
        logger.fatal({ err: error }, 'Falha ao conectar no PostgreSQL. Encerrando servidor.');
        await flushLogger();
        process.exit(1);
    }
    try {
        await ensureRedisConnected();
        logger.info('Conexão com Redis estabelecida com sucesso.');
    } catch (error) {
        logger.warn({ err: error }, 'Falha ao conectar no Redis na inicialização (seguindo em modo fail-open).');
    }
    const cleanupJob = startSessionCleanupJob({
        refreshTokenRepository,
        loginAttemptsRepository: loginAttemptRepository,
        trustedDevicesRepository,
        auditLogsRepository,
        mailOutboxRepository,
        auditLogRetentionDays: env.AUDIT_LOG_RETENTION_DAYS,
        lockClient: redisClient,
    });
    const uploadCleanupJob = startUploadCleanupJob({
        uploadsRepository,
        storageProvider,
        lockClient: redisClient,
    });
    const recurringExpensesJob = startRecurringExpensesJob({
        service: recurringExpensesService,
        lockClient: redisClient,
    });
    const tomographyImportWorker =
        env.NODE_ENV === 'test'
            ? null
            : startPatientTomographyImportWorker({
                  repository: patientTomographiesRepository,
                  storageProvider,
                  patientsRepository,
                  usersRepository: userRepository,
                  auditLogger: auditLogsService,
                  timelineRecorder: patientTimelineService,
                  patientActivityTracker,
                  config: {
                      maxUncompressedBytes: env.TOMOGRAPHY_MAX_UNCOMPRESSED_BYTES,
                      maxArchiveFiles: env.TOMOGRAPHY_MAX_ARCHIVE_FILES,
                      maxEntryBytes: env.TOMOGRAPHY_MAX_ENTRY_BYTES,
                      pollIntervalMs: env.TOMOGRAPHY_IMPORT_POLL_INTERVAL_MS,
                  },
              });
    const server = app.listen(env.SERVER_PORT, () => {
        logger.info(`Servidor rodando na porta ${env.SERVER_PORT} (${env.NODE_ENV})`);
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    // Permite uploads longos de tomografia (estendido até 10 min de inatividade na rota); mantém socket idle padrão em 60s.
    server.requestTimeout = 15 * 60_000;
    server.setTimeout(60_000);
    let isShuttingDown = false;
    const gracefulShutdown = (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        logger.info({ signal }, 'Sinal de encerramento recebido. Fechando servidor...');
        cleanupJob.stop();
        uploadCleanupJob.stop();
        recurringExpensesJob.stop();
        tomographyImportWorker?.stop();
        tvPanelBroker.shutdown();
        const stopSessionCleanupPromise = cleanupJob.waitForCurrentRun().catch((error) => {
            logger.error({ err: error }, 'Erro ao aguardar encerramento do job de limpeza de sessões.');
        });
        const stopUploadCleanupPromise = uploadCleanupJob.waitForCurrentRun().catch((error) => {
            logger.error({ err: error }, 'Erro ao aguardar encerramento do job de limpeza de uploads.');
        });
        const stopTomographyWorkerPromise = tomographyImportWorker
            ? tomographyImportWorker.waitForCurrentRun().catch((error) => {
                  logger.error({ err: error }, 'Erro ao aguardar encerramento do worker de tomografias.');
              })
            : Promise.resolve();
        const stopRecurringExpensesPromise = recurringExpensesJob.waitForCurrentRun().catch((error) => {
            logger.error({ err: error }, 'Erro ao aguardar encerramento do job de despesas recorrentes.');
        });
        const forceExitTimer = setTimeout(async () => {
            logger.error('Tempo limite de encerramento atingido. Forçando saída.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        forceExitTimer.unref();
        server.closeIdleConnections?.();
        server.close(async () => {
            await Promise.all([stopSessionCleanupPromise, stopUploadCleanupPromise, stopTomographyWorkerPromise, stopRecurringExpensesPromise]);
            try {
                await redisClient.quit();
            } catch {
                redisClient.disconnect();
            }
            try {
                await closeDatabaseConnection();
            } catch (error) {
                logger.error({ err: error }, 'Erro ao encerrar pool do PostgreSQL.');
            }
            clearTimeout(forceExitTimer);
            logger.info('Servidor encerrado com segurança.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(0);
        });
    };
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

void bootstrap();

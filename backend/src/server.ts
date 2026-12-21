import '@/instrument';

import { app } from '@/common/app';
import { mailProvider, smtpMailProvider, storageProvider } from '@/common/composition-root';
import { redisClient } from '@/common/infra/redis-client.provider';
import { startSessionCleanupJob } from '@/common/jobs/session-cleanup.job';
import { startUploadCleanupJob } from '@/common/jobs/upload-cleanup.job';
import { startMailOutboxWorker } from '@/common/queues/mail-outbox.worker';
import { logger } from '@/common/utils/logger';
import { tvPanelBroker } from '@/modules/queue-panel/queue-panel.composition';
import { closeDatabaseConnection, testDatabaseConnection } from '@/database';
import { auditLogsRepository, loginAttemptRepository, mailOutboxRepository, refreshTokenRepository, trustedDevicesRepository, uploadsRepository } from '@/database/repositories';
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
    const smtpConnected = await mailProvider.checkConnection();
    if (smtpConnected) {
        logger.info('Conexão com servidor SMTP verificada com sucesso.');
    } else {
        logger.warn('Servidor SMTP inacessível na inicialização (seguindo em modo degradado para envios de e-mail).');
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
    const mailWorker =
        env.MAIL_WORKER_EMBEDDED === 'true'
            ? startMailOutboxWorker(mailOutboxRepository, smtpMailProvider, {
                  pollIntervalMs: env.MAIL_WORKER_POLL_INTERVAL_MS,
                  batchSize: env.MAIL_WORKER_BATCH_SIZE,
                  concurrency: env.MAIL_WORKER_CONCURRENCY,
              })
            : null;
    if (mailWorker) {
        mailProvider.setOnEnqueuedListener(() => mailWorker.wakeUp());
        logger.info('Worker da fila de e-mails (PostgreSQL Outbox) iniciado em modo embutido.');
    }
    const server = app.listen(env.SERVER_PORT, () => {
        logger.info(`Servidor rodando na porta ${env.SERVER_PORT} (${env.NODE_ENV})`);
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    server.requestTimeout = 30_000;
    let isShuttingDown = false;
    const gracefulShutdown = (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        logger.info({ signal }, 'Sinal de encerramento recebido. Fechando servidor...');
        cleanupJob.stop();
        uploadCleanupJob.stop();
        tvPanelBroker.shutdown();
        let stopMailWorkerPromise: Promise<void> = Promise.resolve();
        if (mailWorker) {
            mailProvider.setOnEnqueuedListener(undefined);
            stopMailWorkerPromise = mailWorker.stop().catch((error) => {
                logger.error({ err: error }, 'Erro ao encerrar worker da fila de e-mails.');
            });
        }
        const stopUploadCleanupPromise = uploadCleanupJob.waitForCurrentRun().catch((error) => {
            logger.error({ err: error }, 'Erro ao aguardar encerramento do job de limpeza de uploads.');
        });
        const forceExitTimer = setTimeout(async () => {
            logger.error('Tempo limite de encerramento atingido. Forçando saída.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        forceExitTimer.unref();
        server.closeIdleConnections?.();
        server.close(async () => {
            await Promise.all([stopMailWorkerPromise, stopUploadCleanupPromise]);
            mailProvider.close();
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

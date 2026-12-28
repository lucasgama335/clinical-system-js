import '@/instrument';

import { smtpMailProvider } from '@/common/composition-root';
import { startMailOutboxWorker } from '@/common/queues/mail-outbox.worker';
import { logger } from '@/common/utils/logger';
import { closeDatabaseConnection, testDatabaseConnection } from '@/database';
import { mailOutboxRepository } from '@/database/repositories';
import { env } from '@/env';
import * as Sentry from '@sentry/node';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function bootstrapWorker() {
    await testDatabaseConnection();
    logger.info('Conexão com PostgreSQL estabelecida no worker dedicado.');

    const mailWorker = startMailOutboxWorker(mailOutboxRepository, smtpMailProvider, {
        pollIntervalMs: env.MAIL_WORKER_POLL_INTERVAL_MS,
        batchSize: env.MAIL_WORKER_BATCH_SIZE,
        concurrency: env.MAIL_WORKER_CONCURRENCY,
        keepProcessAlive: true,
    });
    logger.info('Worker dedicado de e-mails (PostgreSQL Outbox) iniciado.');

    let isShuttingDown = false;
    const shutdown = async (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        logger.info({ signal }, 'Encerrando worker dedicado...');
        const forceExitTimer = setTimeout(() => {
            logger.error('Tempo limite de encerramento do worker de e-mails atingido. Forçando saída.');
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        forceExitTimer.unref();

        try {
            await mailWorker.stop();
            smtpMailProvider.close();
            await closeDatabaseConnection();
            clearTimeout(forceExitTimer);
            await Promise.allSettled([Sentry.flush(2_000)]);
            process.exit(0);
        } catch (error) {
            logger.error({ err: error }, 'Erro ao encerrar worker dedicado de e-mails.');
            Sentry.captureException(error);
            await Promise.allSettled([Sentry.flush(2_000)]);
            process.exit(1);
        }
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('unhandledRejection', (reason) => {
        logger.error({ err: reason }, '[MailWorker] Promise rejeitada sem tratamento.');
        Sentry.captureException(reason);
        void shutdown('unhandledRejection');
    });
    process.on('uncaughtException', (error) => {
        logger.error({ err: error }, '[MailWorker] Exceção não tratada.');
        Sentry.captureException(error);
        void shutdown('uncaughtException');
    });
}

bootstrapWorker().catch(async (error: unknown) => {
    logger.error({ err: error }, '[MailWorker] Falha fatal ao iniciar worker dedicado de e-mails.');
    Sentry.captureException(error);
    await Promise.allSettled([Sentry.flush(2_000)]);
    process.exit(1);
});

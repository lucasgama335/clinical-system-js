import '@/instrument';

import { smtpMailProvider } from '@/common/composition-root';
import { startMailOutboxWorker } from '@/common/queues/mail-outbox.worker';
import { logger } from '@/common/utils/logger';
import { closeDatabaseConnection, testDatabaseConnection } from '@/database';
import { mailOutboxRepository } from '@/database/repositories';
import { env } from '@/env';

async function bootstrapWorker() {
    await testDatabaseConnection();
    logger.info('Conexão com PostgreSQL estabelecida no worker dedicado.');

    const mailWorker = startMailOutboxWorker(mailOutboxRepository, smtpMailProvider, {
        pollIntervalMs: env.MAIL_WORKER_POLL_INTERVAL_MS,
        batchSize: env.MAIL_WORKER_BATCH_SIZE,
    });
    logger.info('Worker dedicado de e-mails (PostgreSQL Outbox) iniciado.');

    let isShuttingDown = false;
    const shutdown = async (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        logger.info({ signal }, 'Encerrando worker dedicado...');
        await mailWorker.stop();
        smtpMailProvider.close();
        await closeDatabaseConnection();
        process.exit(0);
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void bootstrapWorker();

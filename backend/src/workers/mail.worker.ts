import '@/instrument';

import { MailProvider, mailTransporter } from '@/common/infra/providers/mail.provider';
import { MAIL_OUTBOX_NOTIFY_CHANNEL } from '@/common/queues/mail-outbox.repository';
import { startMailOutboxWorker } from '@/common/queues/mail-outbox.worker';
import { logger } from '@/common/utils/logger';
import { closeDatabaseConnection, listenToPostgresChannel, testDatabaseConnection, type PostgresChannelListener } from '@/database';
import { mailOutboxRepository } from '@/database/repositories';
import { env } from '@/env';
import * as Sentry from '@sentry/node';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function bootstrapWorker() {
    await testDatabaseConnection();
    logger.info('[MailWorker] Conexão com PostgreSQL estabelecida com sucesso.');

    const smtpMailProvider = new MailProvider(mailTransporter());
    const smtpConnected = await smtpMailProvider.checkConnection();
    if (smtpConnected) {
        logger.info('[MailWorker] Conexão com servidor SMTP verificada com sucesso.');
    } else {
        logger.warn('[MailWorker] Servidor SMTP inacessível no boot; o worker seguirá processando a fila.');
    }

    const mailWorker = startMailOutboxWorker(mailOutboxRepository, smtpMailProvider, {
        pollIntervalMs: env.MAIL_WORKER_POLL_INTERVAL_MS,
        batchSize: env.MAIL_WORKER_BATCH_SIZE,
        concurrency: env.MAIL_WORKER_CONCURRENCY,
        keepProcessAlive: true,
    });
    logger.info('[MailWorker] Worker dedicado de e-mails (PostgreSQL Outbox) iniciado.');

    let notificationListener: PostgresChannelListener | null = null;
    try {
        notificationListener = await listenToPostgresChannel(MAIL_OUTBOX_NOTIFY_CHANNEL, () => {
            mailWorker.wakeUp();
        });
        logger.info(`[MailWorker] Escutando notificações da fila (${MAIL_OUTBOX_NOTIFY_CHANNEL}).`);
    } catch (error) {
        logger.warn({ err: error }, '[MailWorker] Não foi possível ativar LISTEN/NOTIFY; continuando apenas com polling.');
    }

    let isShuttingDown = false;
    const shutdown = async (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;

        logger.info({ signal }, '[MailWorker] Encerrando worker dedicado...');
        const forceExitTimer = setTimeout(() => {
            logger.error('[MailWorker] Tempo limite de encerramento do worker de e-mails atingido. Forçando saída.');
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        forceExitTimer.unref();

        try {
            await mailWorker.stop();
            smtpMailProvider.close();
            if (notificationListener) {
                await notificationListener.close();
            }
            await closeDatabaseConnection();
            clearTimeout(forceExitTimer);
            await Promise.allSettled([Sentry.flush(2_000)]);
            process.exit(0);
        } catch (error) {
            logger.error({ err: error }, '[MailWorker] Erro ao encerrar worker dedicado de e-mails.');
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

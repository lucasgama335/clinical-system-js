import '@/instrument';

import { redisClient } from '@/common/infra/redis-client.provider';
import { MailProvider, mailTransporter } from '@/common/infra/providers/mail.provider';
import { OutboxMailProvider } from '@/common/infra/providers/outbox-mail.provider';
import { logger } from '@/common/utils/logger';
import { acquireAdvisoryLock, closeDatabaseConnection, testDatabaseConnection } from '@/database';
import {
    auditLogsRepository,
    departmentsRepository,
    mailOutboxRepository,
    patientTimelineRepository,
    patientsRepository,
    userDepartmentsRepository,
    userPermissionsRepository,
    whatsappAutomationRepository,
    whatsappAutomationRulesRepository,
    whatsappCampaignsRepository,
    whatsappOutboxRepository,
    whatsappSessionsRepository,
    whatsappTemplatesRepository,
} from '@/database/repositories';
import { env } from '@/env';
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { PatientTimelineService } from '@/modules/patients/timeline/patient-timeline.service';
import { UserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { startWhatsappAutomationScheduler } from '@/modules/whatsapp/jobs/whatsapp-automation-scheduler.job';
import { startWhatsappCampaignDispatcher } from '@/modules/whatsapp/jobs/whatsapp-campaign-dispatcher.job';
import { startWhatsappRetentionJob } from '@/modules/whatsapp/jobs/whatsapp-retention.job';
import { WhatsAppWebJsProvider } from '@/modules/whatsapp/providers/whatsapp-webjs.provider';
import { WhatsappAppointmentConfirmationService } from '@/modules/whatsapp/services/whatsapp-appointment-confirmation.service';
import { WhatsappEmailFallbackService } from '@/modules/whatsapp/services/whatsapp-email-fallback.service';
import { WhatsappEventsHandler } from '@/modules/whatsapp/worker/whatsapp-events.handler';
import { startWhatsappOutboxWorker } from '@/modules/whatsapp/worker/whatsapp-outbox.worker';
import { WhatsappSessionController } from '@/modules/whatsapp/worker/whatsapp-session.controller';
import * as Sentry from '@sentry/node';

const ADVISORY_LOCK_NAME = 'whatsapp-worker';
const SHUTDOWN_TIMEOUT_MS = 70_000;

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

async function bootstrapWorker(): Promise<void> {
    if (env.WHATSAPP_ENABLED !== 'true') {
        logger.warn('[WhatsAppWorker] WHATSAPP_ENABLED != "true" — worker encerrando sem conectar ao WhatsApp.');
        process.exit(0);
    }

    await testDatabaseConnection();
    logger.info('Conexão com PostgreSQL estabelecida no worker do WhatsApp.');

    let triggerShutdown: ((signal: string) => void) | null = null;
    const lock = await acquireAdvisoryLock(ADVISORY_LOCK_NAME, {
        onLost: (error) => {
            logger.error({ err: error }, '[WhatsAppWorker] Conexão do advisory lock perdida; encerrando worker para evitar split-brain.');
            Sentry.captureException(error, { tags: { component: 'whatsapp-worker-lock' } });
            triggerShutdown?.('advisory_lock_lost');
        },
    });
    if (!lock) {
        logger.warn('[WhatsAppWorker] Outra instância do worker do WhatsApp já está em execução (advisory lock). Encerrando.');
        process.exit(0);
    }

    // At-most-once: itens presos em "processing" podem já ter sido enviados pelo processo anterior; nunca são reenviados.
    const recovered = await whatsappOutboxRepository.recoverStaleProcessingAsDead('interrupted_during_send');
    if (recovered > 0) {
        logger.warn({ recovered }, '[WhatsAppWorker] Itens em processamento de execução anterior marcados como dead (sem reenvio).');
        Sentry.captureMessage('WhatsApp worker: itens presos em processing recuperados como dead.', {
            level: 'warning',
            tags: { component: 'whatsapp-worker' },
            extra: { recovered },
        });
    }

    const auditLogger = new AuditLogsService(auditLogsRepository);
    const userPermissionsProvider = new UserPermissionsProvider(userPermissionsRepository, userDepartmentsRepository, redisClient);
    const timelineRecorder = new PatientTimelineService(patientTimelineRepository, patientsRepository, userPermissionsProvider, auditLogger);

    // Fallback por e-mail: enfileira no mail_outbox (o worker de e-mail da API/processo dedicado entrega)
    const smtpMailProvider = new MailProvider(mailTransporter());
    const mailOutboxProvider = new OutboxMailProvider(mailOutboxRepository, smtpMailProvider);
    const emailFallbackService = new WhatsappEmailFallbackService({
        templatesRepository: whatsappTemplatesRepository,
        patientsRepository,
        automationRepository: whatsappAutomationRepository,
        outboxRepository: whatsappOutboxRepository,
        mailProvider: mailOutboxProvider,
        auditLogger,
    });

    const provider = new WhatsAppWebJsProvider({
        clientId: 'clinic-default',
        dataPath: env.WHATSAPP_AUTH_DATA_PATH,
        executablePath: env.WHATSAPP_PUPPETEER_EXECUTABLE_PATH,
    });

    const eventsHandler = new WhatsappEventsHandler({
        outboxRepository: whatsappOutboxRepository,
        sessionsRepository: whatsappSessionsRepository,
        automationRepository: whatsappAutomationRepository,
        timelineRecorder,
        auditLogger,
    });
    provider.onAck((event) => {
        void eventsHandler.handleAck(event);
    });
    provider.onIncoming((event) => {
        void eventsHandler.handleIncoming(event);
    });

    const sessionController = new WhatsappSessionController({
        provider,
        sessionsRepository: whatsappSessionsRepository,
    });
    sessionController.start();

    const outboxWorker = startWhatsappOutboxWorker({
        provider,
        outboxRepository: whatsappOutboxRepository,
        sessionsRepository: whatsappSessionsRepository,
        templatesRepository: whatsappTemplatesRepository,
        patientsRepository,
        automationRepository: whatsappAutomationRepository,
        campaignsRepository: whatsappCampaignsRepository,
        timelineRecorder,
        auditLogger,
        emailFallbackService,
    });
    outboxWorker.start();

    const appointmentConfirmationService = new WhatsappAppointmentConfirmationService({
        templatesRepository: whatsappTemplatesRepository,
        patientsRepository,
        departmentsRepository,
        outboxRepository: whatsappOutboxRepository,
        sessionsRepository: whatsappSessionsRepository,
        auditLogger,
    });

    const automationScheduler = startWhatsappAutomationScheduler({
        rulesRepository: whatsappAutomationRulesRepository,
        templatesRepository: whatsappTemplatesRepository,
        outboxRepository: whatsappOutboxRepository,
        automationRepository: whatsappAutomationRepository,
        sessionsRepository: whatsappSessionsRepository,
        appointmentConfirmationService,
        emailFallbackService,
    });

    const campaignDispatcher = startWhatsappCampaignDispatcher({
        campaignsRepository: whatsappCampaignsRepository,
        templatesRepository: whatsappTemplatesRepository,
        automationRepository: whatsappAutomationRepository,
        outboxRepository: whatsappOutboxRepository,
        sessionsRepository: whatsappSessionsRepository,
    });

    const retentionJob = startWhatsappRetentionJob({
        outboxRepository: whatsappOutboxRepository,
        retentionDays: env.WHATSAPP_OUTBOX_RETENTION_DAYS,
    });

    logger.info('[WhatsAppWorker] Worker dedicado do WhatsApp iniciado (sessão, fila de envio, automações, campanhas e retenção).');

    let isShuttingDown = false;
    const shutdown = async (signal: string): Promise<void> => {
        if (isShuttingDown) {
            return;
        }
        isShuttingDown = true;
        logger.info({ signal }, '[WhatsAppWorker] Sinal de encerramento recebido. Encerrando worker...');

        const forceExitTimer = setTimeout(async () => {
            logger.error('[WhatsAppWorker] Tempo limite de encerramento atingido. Forçando saída.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        forceExitTimer.unref();

        try {
            await retentionJob.stop();
            await campaignDispatcher.stop();
            await automationScheduler.stop();
            await outboxWorker.stop();
            await sessionController.stop();
            mailOutboxProvider.close();
            await lock.release();
            await closeDatabaseConnection();
            clearTimeout(forceExitTimer);
            logger.info('[WhatsAppWorker] Worker encerrado com segurança.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(0);
        } catch (error) {
            logger.error({ err: error }, '[WhatsAppWorker] Erro ao encerrar worker.');
            await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
            process.exit(1);
        }
    };

    triggerShutdown = (signal: string) => {
        void shutdown(signal);
    };

    process.on('SIGINT', () => void shutdown('SIGINT'));
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('unhandledRejection', (reason) => {
        logger.error({ err: reason }, '[WhatsAppWorker] Promise rejeitada sem tratamento.');
        Sentry.captureException(reason, { tags: { component: 'whatsapp-worker', event: 'unhandledRejection' } });
    });
    process.on('uncaughtException', (error) => {
        logger.fatal({ err: error }, '[WhatsAppWorker] Exceção não tratada no worker; encerrando para reinício seguro.');
        Sentry.captureException(error, { tags: { component: 'whatsapp-worker', event: 'uncaughtException' } });
        void shutdown('uncaughtException');
    });
}

void bootstrapWorker().catch(async (error) => {
    logger.fatal({ err: error }, '[WhatsAppWorker] Falha fatal no bootstrap do worker do WhatsApp.');
    Sentry.captureException(error, { tags: { component: 'whatsapp-worker', stage: 'bootstrap' } });
    await Promise.allSettled([Sentry.flush(2_000), flushLogger()]);
    process.exit(1);
});

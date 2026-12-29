import { IMailProvider } from '@/common/infra/providers/mail.provider';
import { renderOutboxMailHtml } from '@/common/mail/mail-renderer';
import { logger } from '@/common/utils/logger';
import { sanitizeSensitiveErrorText } from '@/common/utils/sanitize-sentry-event';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import os from 'node:os';
import { IMailOutboxRepository, MailOutboxRecord } from './mail-outbox.repository';
import { decryptMailPayload } from './mail-payload.crypto';

const DEFAULT_MARK_SENT_RETRY_DELAY_MS = 200;
const MAX_WORKER_ID_LENGTH = 120;

export interface MailOutboxWorkerOptions {
    pollIntervalMs?: number;
    batchSize?: number;
    concurrency?: number;
    staleLockMs?: number;
    staleRecoveryIntervalMs?: number;
    baseBackoffMs?: number;
    markSentRetryDelayMs?: number;
    workerId?: string;
    keepProcessAlive?: boolean;
}

export interface MailOutboxWorkerHandle {
    wakeUp(): void;
    processBatch(): Promise<number>;
    stop(): Promise<void>;
}

interface SmtpErrorLike extends Error {
    code?: string;
    responseCode?: number;
    command?: string;
}

const DEFAULT_POLL_INTERVAL_MS = 10_000;
const DEFAULT_BATCH_SIZE = 10;
const DEFAULT_CONCURRENCY = 5; // Alinhado ao maxConnections: 5 do pool SMTP em mail.provider.ts
const DEFAULT_STALE_LOCK_MS = 5 * 60 * 1000; // 5 min (bem acima do socketTimeout de 15s do SMTP)
const DEFAULT_STALE_RECOVERY_INTERVAL_MS = 60_000; // Recupera locks presos no máximo 1x por minuto
const DEFAULT_BASE_BACKOFF_MS = 5_000;
const REPORT_INTERVAL_MS = 60_000;

function buildDefaultWorkerId(): string {
    // Sufixo aleatório por boot garante fencing token único mesmo em containers com PID 1 e hostname fixo
    const suffix = `${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
    const maxHostLength = Math.max(1, MAX_WORKER_ID_LENGTH - suffix.length - 1);
    const safeHost = os.hostname().slice(0, maxHostLength);
    return `${safeHost}-${suffix}`;
}

export function calculateBackoffDelayMs(attemptNumber: number, baseDelayMs = DEFAULT_BASE_BACKOFF_MS): number {
    // 1ª falha: 5s, 2ª: 15s, 3ª: 45s, 4ª: 135s...
    return baseDelayMs * Math.pow(3, Math.max(0, attemptNumber - 1));
}

function buildSafeSmtpError(error: unknown): {
    sanitizedMessage: string;
    safeError: Error;
    smtpMeta: { smtpCode?: string; smtpResponseCode?: number; smtpCommand?: string };
} {
    if (error instanceof Error) {
        const smtpErr = error as SmtpErrorLike;
        const sanitizedMessage = sanitizeSensitiveErrorText(smtpErr.message || 'Erro desconhecido no envio SMTP.');
        const safeError = new Error(sanitizedMessage);
        safeError.name = smtpErr.name;
        safeError.stack = smtpErr.stack ? sanitizeSensitiveErrorText(smtpErr.stack) : undefined;

        return {
            sanitizedMessage,
            safeError,
            smtpMeta: {
                ...(smtpErr.code ? { smtpCode: smtpErr.code } : {}),
                ...(typeof smtpErr.responseCode === 'number' ? { smtpResponseCode: smtpErr.responseCode } : {}),
                ...(smtpErr.command ? { smtpCommand: smtpErr.command } : {}),
            },
        };
    }

    const sanitizedMessage = 'Erro desconhecido no envio SMTP.';
    return {
        sanitizedMessage,
        safeError: new Error(sanitizedMessage),
        smtpMeta: {},
    };
}

async function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
    if (items.length === 0) return;

    const workerCount = Math.max(1, Math.min(concurrency, items.length));
    let nextIndex = 0;

    const runners = Array.from({ length: workerCount }, async () => {
        while (nextIndex < items.length) {
            const currentIndex = nextIndex;
            nextIndex += 1;
            try {
                await worker(items[currentIndex]);
            } catch (error) {
                logger.error({ err: error }, '[MailOutboxWorker] Erro inesperado ao processar item do lote');
            }
        }
    });

    await Promise.all(runners);
}

export function startMailOutboxWorker(mailOutboxRepository: IMailOutboxRepository, smtpMailProvider: IMailProvider, options: MailOutboxWorkerOptions = {}): MailOutboxWorkerHandle {
    const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
    const staleLockMs = options.staleLockMs ?? DEFAULT_STALE_LOCK_MS;
    const staleRecoveryIntervalMs = options.staleRecoveryIntervalMs ?? DEFAULT_STALE_RECOVERY_INTERVAL_MS;
    const baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    const workerId = (options.workerId ?? buildDefaultWorkerId()).slice(0, MAX_WORKER_ID_LENGTH);
    const keepProcessAlive = options.keepProcessAlive ?? false;

    let stopped = false;
    let pollTimer: NodeJS.Timeout | null = null;
    let activeRun: Promise<number> | null = null;
    let pendingWakeUp = false;
    let lastInfraErrorReportedAt = 0;
    let lastStaleRecoveryAt = 0;

    const markSentRetryDelayMs = options.markSentRetryDelayMs ?? DEFAULT_MARK_SENT_RETRY_DELAY_MS;

    const processSingleJob = async (job: MailOutboxRecord): Promise<void> => {
        if (!job.encryptedPayload) {
            await mailOutboxRepository.markFailed(job.id, 'Payload criptografado ausente.', null, workerId);
            return;
        }

        const payload = decryptMailPayload(job.encryptedPayload);
        if (!payload) {
            const msg = 'Não foi possível descriptografar o payload do e-mail na outbox.';
            await mailOutboxRepository.markFailed(job.id, msg, null, workerId);
            logger.error({ jobId: job.id }, `[MailOutboxWorker] ${msg}`);
            Sentry.captureMessage(msg, {
                level: 'error',
                tags: { component: 'mail-outbox-worker' },
                extra: { jobId: job.id },
            });
            return;
        }

        try {
            // Renderização do template/layout e sanitização acontecem no worker dedicado,
            // nunca na API que apenas enfileira o job criptografado.
            const html = await renderOutboxMailHtml(payload);
            await smtpMailProvider.sendMail(payload.to, payload.subject, html, {
                text: payload.text,
                replyTo: payload.replyTo,
            });
        } catch (error) {
            const { sanitizedMessage, safeError, smtpMeta } = buildSafeSmtpError(error);
            const isFinalFailure = job.attempts >= job.maxAttempts;
            const nextAttemptAt = isFinalFailure ? null : new Date(Date.now() + calculateBackoffDelayMs(job.attempts, baseBackoffMs));

            const updated = await mailOutboxRepository.markFailed(job.id, sanitizedMessage, nextAttemptAt, workerId);
            if (!updated) {
                logger.warn({ jobId: job.id, workerId }, '[MailOutboxWorker] Lease do job perdida antes de marcar falha — atualização ignorada');
                return;
            }

            logger.error(
                { err: safeError, ...smtpMeta, jobId: job.id, attempts: job.attempts, maxAttempts: job.maxAttempts, isFinalFailure, nextAttemptAt },
                isFinalFailure
                    ? '[MailOutboxWorker] Falha definitiva ao enviar e-mail (movido para dead-letter)'
                    : '[MailOutboxWorker] Falha temporária ao enviar e-mail (reagendado com backoff)',
            );

            if (isFinalFailure) {
                Sentry.captureException(safeError, {
                    tags: { component: 'mail-outbox-worker' },
                    extra: { jobId: job.id, attempts: job.attempts, maxAttempts: job.maxAttempts, ...smtpMeta },
                });
            }
            return;
        }

        // SMTP já aceitou a mensagem: nunca cair em markFailed (evita disparo duplicado).
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                const marked = await mailOutboxRepository.markSent(job.id, workerId);
                if (!marked) {
                    logger.warn({ jobId: job.id, workerId }, '[MailOutboxWorker] Lease do job perdida antes de marcar como sent — outro worker já assumiu/concluiu');
                    return;
                }

                logger.info({ jobId: job.id, attempts: job.attempts }, '[MailOutboxWorker] E-mail entregue com sucesso');
                return;
            } catch (dbError) {
                if (attempt < 3) {
                    if (markSentRetryDelayMs > 0) {
                        await new Promise((resolve) => setTimeout(resolve, attempt * markSentRetryDelayMs));
                    }
                    continue;
                }

                logger.error({ err: dbError, jobId: job.id, attempts: job.attempts }, '[MailOutboxWorker] E-mail entregue via SMTP, mas falhou ao marcar como sent na outbox');
                Sentry.captureException(dbError, {
                    tags: { component: 'mail-outbox-worker', action: 'mark-sent-failed' },
                    extra: { jobId: job.id, attempts: job.attempts },
                });
            }
        }
    };

    const processBatch = async (): Promise<number> => {
        if (activeRun) {
            pendingWakeUp = true;
            return activeRun;
        }

        const run = (async () => {
            try {
                const now = Date.now();
                if (now - lastStaleRecoveryAt >= staleRecoveryIntervalMs) {
                    lastStaleRecoveryAt = now;
                    const recovered = await mailOutboxRepository.recoverStaleLocks(staleLockMs);
                    if (recovered.requeued > 0 || recovered.deadLettered > 0) {
                        logger.warn(recovered, '[MailOutboxWorker] Locks expirados recuperados na mail_outbox');
                    }
                }

                const jobs = await mailOutboxRepository.claimBatch(workerId, batchSize);
                if (jobs.length === 0) {
                    return 0;
                }

                await runWithConcurrency(jobs, concurrency, processSingleJob);
                return jobs.length;
            } catch (error) {
                logger.error({ err: error }, '[MailOutboxWorker] Erro ao consultar/reservar lote na mail_outbox');
                const now = Date.now();
                if (now - lastInfraErrorReportedAt > REPORT_INTERVAL_MS) {
                    lastInfraErrorReportedAt = now;
                    Sentry.captureException(error, { tags: { component: 'mail-outbox-worker' } });
                }
                return 0;
            }
        })();

        activeRun = run;
        try {
            return await run;
        } finally {
            activeRun = null;
        }
    };

    const scheduleNextPoll = (delayMs = pollIntervalMs) => {
        if (stopped) return;
        if (pollTimer) clearTimeout(pollTimer);
        pollTimer = setTimeout(() => {
            void tick();
        }, delayMs);
        if (!keepProcessAlive) {
            pollTimer.unref();
        }
    };

    const tick = async () => {
        if (stopped) return;
        pendingWakeUp = false;

        const processedCount = await processBatch();
        if (stopped) return;

        // Se o lote veio cheio ou chegou novo e-mail durante o envio, drena imediatamente
        if (processedCount >= batchSize || pendingWakeUp) {
            scheduleNextPoll(50);
            return;
        }

        scheduleNextPoll(pollIntervalMs);
    };

    const wakeUp = () => {
        if (stopped) return;
        if (activeRun) {
            pendingWakeUp = true;
            return;
        }
        scheduleNextPoll(25);
    };

    // Inicia o primeiro ciclo logo após subir
    scheduleNextPoll(500);

    return {
        wakeUp,
        processBatch,
        async stop(): Promise<void> {
            stopped = true;
            if (pollTimer) {
                clearTimeout(pollTimer);
                pollTimer = null;
            }
            if (activeRun) {
                await activeRun;
            }
        },
    };
}

import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { env } from '@/env';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';

const DEFAULT_INTERVAL_MS = 6 * 60 * 60_000;
const DEFAULT_INITIAL_DELAY_MS = 30_000;
const DAY_MS = 86_400_000;

export interface WhatsappRetentionJobDeps {
    outboxRepository: Pick<IWhatsappOutboxRepository, 'deleteFinishedOlderThan'>;
    retentionDays?: number;
    intervalMs?: number;
    initialDelayMs?: number;
    now?: () => Date;
}

export interface WhatsappRetentionJobHandle {
    stop(): Promise<void>;
    runOnce(): Promise<{ deleted: number; cutoff: Date }>;
}

/**
 * Retenção LGPD: remove itens finalizados do outbox (enviados, falhos, cancelados, pulados etc.)
 * após WHATSAPP_OUTBOX_RETENTION_DAYS (padrão 90 dias). O histórico permanente fica na timeline do paciente.
 */
export function startWhatsappRetentionJob(deps: WhatsappRetentionJobDeps): WhatsappRetentionJobHandle {
    const retentionDays = Math.max(1, deps.retentionDays ?? env.WHATSAPP_OUTBOX_RETENTION_DAYS);
    const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
    const initialDelayMs = deps.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;
    const now = deps.now ?? (() => new Date());

    let stopped = false;
    let timer: NodeJS.Timeout | null = null;
    let activeRun: Promise<{ deleted: number; cutoff: Date }> | null = null;

    const runOnce = async (): Promise<{ deleted: number; cutoff: Date }> => {
        if (activeRun) {
            return activeRun;
        }
        const run = (async () => {
            const cutoff = new Date(now().getTime() - retentionDays * DAY_MS);
            try {
                const deleted = await deps.outboxRepository.deleteFinishedOlderThan(cutoff);
                if (deleted > 0) {
                    logger.info({ deleted, cutoff: cutoff.toISOString(), retentionDays }, '[WhatsappRetention] Itens finalizados expurgados do outbox.');
                }
                return { deleted, cutoff };
            } catch (error) {
                logger.error({ err: error }, '[WhatsappRetention] Falha ao expurgar itens antigos do outbox.');
                Sentry.captureException(error, { tags: { component: 'whatsapp-retention-job' } });
                return { deleted: 0, cutoff };
            }
        })();
        activeRun = run;
        try {
            return await run;
        } finally {
            activeRun = null;
        }
    };

    const scheduleNext = (delayMs: number) => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            void tick();
        }, delayMs);
        timer.unref?.();
    };

    const tick = async () => {
        if (stopped) return;
        await runOnce();
        if (!stopped) {
            scheduleNext(intervalMs);
        }
    };

    scheduleNext(initialDelayMs);

    return {
        runOnce,
        async stop(): Promise<void> {
            stopped = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            if (activeRun) {
                await activeRun;
            }
        },
    };
}

import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';

const DEFAULT_RETRY_DELAY_MS = 50;
const DEFAULT_REPORT_INTERVAL_MS = 60_000;

export interface ResilientSecurityCacheWriterOptions {
    component: string;
    logPrefix: string;
    retryDelayMs?: number;
    reportIntervalMs?: number;
}

/**
 * Executa escritas/invalidações de cache de segurança no Redis com 1 retentativa curta,
 * logging estruturado e alerta ao Sentry com throttle para evitar flood em quedas prolongadas.
 */
export function createResilientSecurityCacheWriter(options: ResilientSecurityCacheWriterOptions) {
    const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    const reportIntervalMs = options.reportIntervalMs ?? DEFAULT_REPORT_INTERVAL_MS;
    let lastReportedAt = 0;

    return async function runSecurityCacheWrite(operation: string, context: Record<string, unknown>, fn: () => Promise<void>): Promise<void> {
        try {
            await fn();
            return;
        } catch {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }

        try {
            await fn();
        } catch (error) {
            logger.error({ err: error, operation, ...context }, `${options.logPrefix} Falha ao atualizar/invalidar cache de segurança no Redis após retentativa`);

            const now = Date.now();
            if (now - lastReportedAt > reportIntervalMs) {
                lastReportedAt = now;
                Sentry.captureException(error, {
                    tags: { component: options.component, operation },
                    extra: context,
                });
            }
        }
    };
}

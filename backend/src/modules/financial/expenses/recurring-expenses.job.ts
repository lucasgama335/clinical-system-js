import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import type { RecurringExpensesService } from './recurring-expenses.service';

export const RECURRING_EXPENSES_LOCK_KEY = 'lock:recurring-expenses-generation';
const LOCK_TTL_SECONDS = 300;
const RELEASE_LOCK_SCRIPT = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_INITIAL_DELAY_MS = 30 * 1000;

export interface RecurringExpensesJobLockClient {
    set(key: string, value: string, mode: 'EX', seconds: number, nx: 'NX'): Promise<'OK' | null>;
    eval?(script: string, numKeys: number, ...args: string[]): Promise<unknown>;
}

export interface RecurringExpensesJobDeps {
    service: Pick<RecurringExpensesService, 'generateCurrentMonthForAll'>;
    lockClient?: RecurringExpensesJobLockClient;
    intervalMs?: number;
    initialDelayMs?: number;
}

export interface RecurringExpensesJobHandle {
    stop(): void;
    waitForCurrentRun(): Promise<void>;
}

export async function runRecurringExpensesGeneration(
    deps: RecurringExpensesJobDeps,
): Promise<{ skipped: boolean; competenceMonth?: string; processed?: number; generated?: number }> {
    const lockToken = crypto.randomUUID();
    let lockAcquired = false;

    if (deps.lockClient) {
        try {
            const acquired = await deps.lockClient.set(RECURRING_EXPENSES_LOCK_KEY, lockToken, 'EX', LOCK_TTL_SECONDS, 'NX');
            if (acquired !== 'OK') {
                logger.info('[RecurringExpenses] Geração mensal ignorada: outra instância está executando.');
                return { skipped: true };
            }
            lockAcquired = true;
        } catch (error) {
            logger.warn({ err: error }, '[RecurringExpenses] Falha ao adquirir lock no Redis; prosseguindo localmente.');
        }
    }

    try {
        const result = await deps.service.generateCurrentMonthForAll();
        logger.info(
            { competenceMonth: result.competenceMonth, processed: result.processed, generated: result.generated },
            '[RecurringExpenses] Geração mensal de despesas recorrentes concluída.',
        );
        return { skipped: false, ...result };
    } finally {
        if (lockAcquired && deps.lockClient?.eval) {
            try {
                await deps.lockClient.eval(RELEASE_LOCK_SCRIPT, 1, RECURRING_EXPENSES_LOCK_KEY, lockToken);
            } catch (error) {
                logger.warn({ err: error }, '[RecurringExpenses] Falha ao liberar lock no Redis.');
            }
        }
    }
}

export function startRecurringExpensesJob(deps: RecurringExpensesJobDeps): RecurringExpensesJobHandle {
    const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
    const initialDelayMs = deps.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;

    let stopped = false;
    let inFlight: Promise<void> | null = null;

    const runTick = (): void => {
        if (stopped || inFlight) return;
        inFlight = runRecurringExpensesGeneration(deps)
            .then(() => undefined)
            .catch((error: unknown) => {
                logger.error({ err: error }, '[RecurringExpenses] Erro inesperado na geração mensal de despesas recorrentes.');
                Sentry.captureException(error, {
                    tags: { component: 'recurring-expenses-job', step: 'tick' },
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
        stop() {
            stopped = true;
            clearTimeout(initialTimer);
            clearInterval(intervalTimer);
        },
        async waitForCurrentRun() {
            if (inFlight) {
                await inFlight;
            }
        },
    };
}

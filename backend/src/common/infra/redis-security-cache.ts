import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { randomUUID } from 'node:crypto';
const DEFAULT_INLINE_RETRY_DELAYS_MS = [50, 150, 350] as const;
const DEFAULT_REPORT_INTERVAL_MS = 60_000;
const DEFAULT_MAX_RETRY_WINDOW_MS = 60 * 60 * 1000; // cobre o maior TTL de cache de segurança (1h)
const DEFAULT_MAX_PENDING_RETRIES = 500;
const DEFAULT_BASE_BACKGROUND_DELAY_MS = 2_000;
const DEFAULT_MAX_BACKGROUND_DELAY_MS = 30_000;
interface FailureReportState {
    lastReportedAt: number;
    suppressedFailures: number;
    suppressedTargets: Set<string>;
}
export interface ResilientSecurityCacheWriterOptions {
    component: string;
    logPrefix: string;
    inlineRetryDelaysMs?: readonly number[];
    reportIntervalMs?: number;
    maxRetryWindowMs?: number;
    maxPendingRetries?: number;
    baseBackgroundDelayMs?: number;
    maxBackgroundDelayMs?: number;
}
export interface SecurityCacheWriteOptions {
    queueKey?: string;
}
export interface ResilientSecurityCacheWriter {
    (operation: string, context: Record<string, unknown>, fn: () => Promise<void>, writeOptions?: SecurityCacheWriteOptions): Promise<boolean>;
    cancelPending(queueKey: string): void;
    hasPending(queueKey: string): boolean;
    getPendingCount(): number;
}
interface KeyConcurrencyState {
    generation: number;
    activeCount: number;
}
interface PendingRetryTask {
    queueKey?: string;
    generation: number | null;
    operation: string;
    context: Record<string, unknown>;
    fn: () => Promise<void>;
    attempts: number;
    nextAttemptAt: number;
    expiresAt: number;
}
function delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, ms);
        timer.unref();
    });
}
export function createResilientSecurityCacheWriter(options: ResilientSecurityCacheWriterOptions): ResilientSecurityCacheWriter {
    const inlineRetryDelaysMs = options.inlineRetryDelaysMs ?? DEFAULT_INLINE_RETRY_DELAYS_MS;
    const reportIntervalMs = options.reportIntervalMs ?? DEFAULT_REPORT_INTERVAL_MS;
    const maxRetryWindowMs = options.maxRetryWindowMs ?? DEFAULT_MAX_RETRY_WINDOW_MS;
    const maxPendingRetries = Math.max(10, options.maxPendingRetries ?? DEFAULT_MAX_PENDING_RETRIES);
    const baseBackgroundDelayMs = options.baseBackgroundDelayMs ?? DEFAULT_BASE_BACKGROUND_DELAY_MS;
    const maxBackgroundDelayMs = options.maxBackgroundDelayMs ?? DEFAULT_MAX_BACKGROUND_DELAY_MS;
    const reportStateByOperation = new Map<string, FailureReportState>();
    const pendingRetries = new Map<string, PendingRetryTask>();
    const keyStates = new Map<string, KeyConcurrencyState>();
    let retryTimer: NodeJS.Timeout | null = null;
    let isDraining = false;
    const clearTimerIfIdle = (): void => {
        if (pendingRetries.size === 0 && retryTimer) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }
    };
    const cleanupKeyStateIfIdle = (queueKey: string): void => {
        const state = keyStates.get(queueKey);
        if (state && state.activeCount === 0 && !pendingRetries.has(queueKey)) {
            keyStates.delete(queueKey);
        }
    };
    const beginKeyedOperation = (queueKey: string): number => {
        const existing = keyStates.get(queueKey);
        if (existing) {
            existing.generation += 1;
            existing.activeCount += 1;
            return existing.generation;
        }
        const state: KeyConcurrencyState = { generation: 1, activeCount: 1 };
        keyStates.set(queueKey, state);
        return state.generation;
    };
    const incrementActiveCount = (queueKey: string, fallbackGeneration: number): void => {
        const existing = keyStates.get(queueKey);
        if (existing) {
            existing.activeCount += 1;
            return;
        }
        keyStates.set(queueKey, { generation: fallbackGeneration, activeCount: 1 });
    };
    const endKeyedOperation = (queueKey: string): void => {
        const state = keyStates.get(queueKey);
        if (!state) {
            return;
        }
        state.activeCount = Math.max(0, state.activeCount - 1);
        cleanupKeyStateIfIdle(queueKey);
    };
    const isCurrentGeneration = (queueKey: string, generation: number): boolean => {
        const state = keyStates.get(queueKey);
        return state !== undefined && state.generation === generation;
    };
    const clearPendingIfNotNewer = (queueKey: string, generation: number): void => {
        const pending = pendingRetries.get(queueKey);
        if (!pending) {
            return;
        }
        if (pending.generation === null || pending.generation <= generation) {
            pendingRetries.delete(queueKey);
            clearTimerIfIdle();
            cleanupKeyStateIfIdle(queueKey);
        }
    };
    const extractTargetKey = (context: Record<string, unknown>): string | null => {
        for (const field of ['targetId', 'userId', 'sessionId', 'departmentId', 'permissionId']) {
            const value = context[field];
            if (typeof value === 'string' && value.length > 0) {
                return `${field}:${value}`;
            }
        }
        return null;
    };
    const reportFailure = (operation: string, error: unknown, context: Record<string, unknown>, stage: 'inline' | 'expired' | 'evicted'): void => {
        const now = Date.now();
        const previousReport = reportStateByOperation.get(operation);
        if (previousReport && now - previousReport.lastReportedAt <= reportIntervalMs) {
            previousReport.suppressedFailures += 1;
            const targetKey = extractTargetKey(context);
            if (targetKey && previousReport.suppressedTargets.size < 20) {
                previousReport.suppressedTargets.add(targetKey);
            }
            return;
        }
        const suppressedFailures = previousReport?.suppressedFailures ?? 0;
        const suppressedTargets = previousReport ? [...previousReport.suppressedTargets] : [];
        reportStateByOperation.set(operation, { lastReportedAt: now, suppressedFailures: 0, suppressedTargets: new Set() });
        Sentry.captureException(error, {
            level: 'error',
            tags: {
                component: options.component,
                operation,
                stage,
                security_cache_failure: 'true',
            },
            extra: {
                ...context,
                pendingRetries: pendingRetries.size,
                suppressedFailures,
                ...(suppressedTargets.length > 0 ? { suppressedTargets } : {}),
            },
        });
    };
    const scheduleDrain = (): void => {
        if (retryTimer) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }
        if (pendingRetries.size === 0 || isDraining) {
            return;
        }
        const now = Date.now();
        let nextDueAt = Infinity;
        for (const task of pendingRetries.values()) {
            if (task.nextAttemptAt < nextDueAt) {
                nextDueAt = task.nextAttemptAt;
            }
        }
        const waitMs = Math.max(200, Math.min(nextDueAt - now, maxBackgroundDelayMs));
        retryTimer = setTimeout(() => {
            retryTimer = null;
            void drainDueTasks();
        }, waitMs);
        retryTimer.unref();
    };
    const drainDueTasks = async (): Promise<void> => {
        if (isDraining || pendingRetries.size === 0) {
            return;
        }
        isDraining = true;
        try {
            const now = Date.now();
            const dueEntries = [...pendingRetries.entries()].filter(([, task]) => task.nextAttemptAt <= now);
            for (const [key, task] of dueEntries) {
                if (pendingRetries.get(key) !== task) {
                    continue;
                }
                if (task.queueKey !== undefined && task.generation !== null && !isCurrentGeneration(task.queueKey, task.generation)) {
                    pendingRetries.delete(key);
                    cleanupKeyStateIfIdle(task.queueKey);
                    continue;
                }
                if (Date.now() >= task.expiresAt) {
                    pendingRetries.delete(key);
                    if (task.queueKey !== undefined) {
                        cleanupKeyStateIfIdle(task.queueKey);
                    }
                    const expiredErr = new Error('Janela de retentativa do cache de segurança expirada.');
                    logger.error(
                        { operation: task.operation, attempts: task.attempts, ...task.context },
                        `${options.logPrefix} Invalidação/revogação pendente descartada após expirar a janela de retentativa`,
                    );
                    reportFailure(task.operation, expiredErr, { ...task.context, attempts: task.attempts }, 'expired');
                    continue;
                }
                if (task.queueKey !== undefined) {
                    incrementActiveCount(task.queueKey, task.generation ?? 0);
                }
                try {
                    await task.fn();
                    const superseded = task.queueKey !== undefined && task.generation !== null && !isCurrentGeneration(task.queueKey, task.generation);
                    if (pendingRetries.get(key) === task) {
                        pendingRetries.delete(key);
                    }
                    if (!superseded) {
                        logger.info(
                            { operation: task.operation, attempts: task.attempts + 1, ...task.context },
                            `${options.logPrefix} Escrita no cache de segurança reconciliada em retentativa`,
                        );
                    }
                } catch (error) {
                    const superseded = task.queueKey !== undefined && task.generation !== null && !isCurrentGeneration(task.queueKey, task.generation);
                    if (superseded || pendingRetries.get(key) !== task) {
                        continue;
                    }
                    task.attempts += 1;
                    const backoffMs = Math.min(baseBackgroundDelayMs * Math.pow(2, task.attempts - 1), maxBackgroundDelayMs);
                    if (Date.now() + backoffMs >= task.expiresAt) {
                        pendingRetries.delete(key);
                        logger.error(
                            { err: error, operation: task.operation, attempts: task.attempts, ...task.context },
                            `${options.logPrefix} Falha definitiva ao reconciliar cache de segurança no Redis`,
                        );
                        reportFailure(task.operation, error, { ...task.context, attempts: task.attempts }, 'expired');
                    } else {
                        task.nextAttemptAt = Date.now() + backoffMs;
                    }
                } finally {
                    if (task.queueKey !== undefined) {
                        endKeyedOperation(task.queueKey);
                    }
                }
            }
        } finally {
            isDraining = false;
            scheduleDrain();
        }
    };
    const enqueueRetry = (
        queueKey: string | undefined,
        generation: number | null,
        operation: string,
        context: Record<string, unknown>,
        fn: () => Promise<void>,
        error: unknown,
    ): void => {
        const key = queueKey ?? `${operation}:${randomUUID()}`;
        if (!pendingRetries.has(key) && pendingRetries.size >= maxPendingRetries) {
            const oldestKey = pendingRetries.keys().next().value;
            if (oldestKey !== undefined) {
                const evicted = pendingRetries.get(oldestKey);
                pendingRetries.delete(oldestKey);
                if (evicted?.queueKey !== undefined) {
                    cleanupKeyStateIfIdle(evicted.queueKey);
                }
                logger.error({ operation: evicted?.operation, ...evicted?.context }, `${options.logPrefix} Fila de retentativa cheia; entrada mais antiga descartada`);
                reportFailure(evicted?.operation ?? operation, new Error('Fila de retentativa do cache de segurança cheia.'), { ...evicted?.context }, 'evicted');
            }
        }
        const now = Date.now();
        pendingRetries.delete(key);
        pendingRetries.set(key, {
            queueKey,
            generation,
            operation,
            context,
            fn,
            attempts: 0,
            nextAttemptAt: now + baseBackgroundDelayMs,
            expiresAt: now + maxRetryWindowMs,
        });
        scheduleDrain();
        logger.error(
            { err: error, operation, queueKey: key, pendingRetries: pendingRetries.size, ...context },
            `${options.logPrefix} Falha ao atualizar/invalidar cache de segurança no Redis após retentativas inline (agendada reconciliação)`,
        );
        reportFailure(operation, error, context, 'inline');
    };
    const cancelPending = (queueKey: string): void => {
        const state = keyStates.get(queueKey);
        if (state) {
            state.generation += 1;
        }
        pendingRetries.delete(queueKey);
        clearTimerIfIdle();
        cleanupKeyStateIfIdle(queueKey);
    };
    const runSecurityCacheWrite = async (
        operation: string,
        context: Record<string, unknown>,
        fn: () => Promise<void>,
        writeOptions?: SecurityCacheWriteOptions,
    ): Promise<boolean> => {
        const queueKey = writeOptions?.queueKey;
        const generation = queueKey !== undefined ? beginKeyedOperation(queueKey) : null;
        const isSuperseded = (): boolean => queueKey !== undefined && generation !== null && !isCurrentGeneration(queueKey, generation);
        try {
            let lastError: unknown;
            for (let attempt = 0; attempt <= inlineRetryDelaysMs.length; attempt += 1) {
                if (isSuperseded()) {
                    return true;
                }
                try {
                    await fn();
                    if (queueKey !== undefined && generation !== null) {
                        clearPendingIfNotNewer(queueKey, generation);
                    }
                    return true;
                } catch (error) {
                    if (isSuperseded()) {
                        return true;
                    }
                    lastError = error;
                    if (attempt < inlineRetryDelaysMs.length) {
                        await delay(inlineRetryDelaysMs[attempt]);
                    }
                }
            }
            if (isSuperseded()) {
                return true;
            }
            enqueueRetry(queueKey, generation, operation, context, fn, lastError);
            return false;
        } finally {
            if (queueKey !== undefined) {
                endKeyedOperation(queueKey);
            }
        }
    };
    return Object.assign(runSecurityCacheWrite, {
        cancelPending,
        hasPending: (queueKey: string) => pendingRetries.has(queueKey),
        getPendingCount: () => pendingRetries.size,
    });
}

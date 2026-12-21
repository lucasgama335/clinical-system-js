import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createResilientSecurityCacheWriter, ResilientSecurityCacheWriterOptions } from '../redis-security-cache';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

function buildWriter(overrides: Partial<ResilientSecurityCacheWriterOptions> = {}) {
    return createResilientSecurityCacheWriter({
        component: 'test-security-cache',
        logPrefix: '[TestSecurityCache]',
        inlineRetryDelaysMs: [10, 20],
        baseBackgroundDelayMs: 100,
        maxBackgroundDelayMs: 400,
        maxRetryWindowMs: 10_000,
        ...overrides,
    });
}

describe('[UNIT TEST]: createResilientSecurityCacheWriter', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve retornar true sem enfileirar quando a escrita falha de forma transitória e recupera nas retentativas inline', async () => {
        const writer = buildWriter();
        const fn = vi.fn().mockRejectedValueOnce(new Error('blip 1')).mockRejectedValueOnce(new Error('blip 2')).mockResolvedValueOnce(undefined);

        const pending = writer('mark-tokens-revoked', { targetId: 'user-1' }, fn, { queueKey: 'tokens-revoked:user-1' });
        await vi.advanceTimersByTimeAsync(10);
        await vi.advanceTimersByTimeAsync(20);

        await expect(pending).resolves.toBe(true);
        expect(fn).toHaveBeenCalledTimes(3);
        expect(writer.getPendingCount()).toBe(0);
        expect(logger.error).not.toHaveBeenCalled();
        expect(logger.info).not.toHaveBeenCalled();
        expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('deve retornar false, logar erro e alertar Sentry (stage inline) ao esgotar as retentativas inline, mantendo reconciliação pendente', async () => {
        const writer = buildWriter();
        const error = new Error('Redis offline');
        const fn = vi.fn().mockRejectedValue(error);

        const pending = writer('invalidate-permissions', { userId: 'user-1' }, fn, { queueKey: 'user-perm-ver:user-1' });
        await vi.advanceTimersByTimeAsync(10);
        await vi.advanceTimersByTimeAsync(20);

        await expect(pending).resolves.toBe(false);
        expect(fn).toHaveBeenCalledTimes(3);
        expect(writer.getPendingCount()).toBe(1);
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({
                err: error,
                operation: 'invalidate-permissions',
                queueKey: 'user-perm-ver:user-1',
                pendingRetries: 1,
                userId: 'user-1',
            }),
            expect.stringContaining('agendada reconciliação'),
        );
        expect(Sentry.captureException).toHaveBeenCalledWith(
            error,
            expect.objectContaining({
                tags: {
                    component: 'test-security-cache',
                    operation: 'invalidate-permissions',
                    stage: 'inline',
                    security_cache_failure: 'true',
                },
                extra: expect.objectContaining({ userId: 'user-1', pendingRetries: 1 }),
            }),
        );
    });

    it('deve reconciliar a escrita em background e remover a pendência quando o Redis voltar', async () => {
        const writer = buildWriter();
        const fn = vi
            .fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockRejectedValueOnce(new Error('offline'))
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(undefined);

        const pending = writer('mark-user-inactive', { targetId: 'user-1' }, fn, { queueKey: 'user-active:user-1' });
        await vi.advanceTimersByTimeAsync(30);
        await expect(pending).resolves.toBe(false);
        expect(fn).toHaveBeenCalledTimes(3);
        expect(writer.getPendingCount()).toBe(1);
        expect(writer.hasPending('user-active:user-1')).toBe(true);

        // Primeira tentativa em background respeita o piso de 200ms do agendador
        await vi.advanceTimersByTimeAsync(200);

        expect(fn).toHaveBeenCalledTimes(4);
        expect(writer.getPendingCount()).toBe(0);
        expect(writer.hasPending('user-active:user-1')).toBe(false);
        expect(logger.info).toHaveBeenCalledWith(
            expect.objectContaining({
                operation: 'mark-user-inactive',
                attempts: 1,
                targetId: 'user-1',
            }),
            expect.stringContaining('reconciliada em retentativa'),
        );
    });

    it('deve aplicar backoff exponencial limitado por maxBackgroundDelayMs e desistir ao ultrapassar a janela máxima', async () => {
        const writer = buildWriter({
            inlineRetryDelaysMs: [],
            baseBackgroundDelayMs: 1_000,
            maxBackgroundDelayMs: 4_000,
            maxRetryWindowMs: 10_000,
            reportIntervalMs: -1,
        });
        const fn = vi.fn().mockRejectedValue(new Error('Redis offline'));

        await expect(writer('invalidate-consents-compliance', { userId: 'user-1' }, fn, { queueKey: 'consents:user-1' })).resolves.toBe(false);
        expect(fn).toHaveBeenCalledTimes(1);
        expect(writer.getPendingCount()).toBe(1);
        expect(logger.error).toHaveBeenLastCalledWith(expect.objectContaining({ operation: 'invalidate-consents-compliance' }), expect.stringContaining('agendada reconciliação'));

        // t=1000ms → tentativa 1 falha, backoff 1000ms
        await vi.advanceTimersByTimeAsync(1_000);
        expect(fn).toHaveBeenCalledTimes(2);
        expect(writer.getPendingCount()).toBe(1);

        // t=2000ms → tentativa 2 falha, backoff 2000ms
        await vi.advanceTimersByTimeAsync(1_000);
        expect(fn).toHaveBeenCalledTimes(3);

        // t=4000ms → tentativa 3 falha, backoff 4000ms (cap)
        await vi.advanceTimersByTimeAsync(2_000);
        expect(fn).toHaveBeenCalledTimes(4);

        // t=8000ms → tentativa 4 falha e próxima passaria de 10000ms → desiste
        await vi.advanceTimersByTimeAsync(4_000);
        expect(fn).toHaveBeenCalledTimes(5);
        expect(writer.getPendingCount()).toBe(0);
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({
                err: expect.any(Error),
                operation: 'invalidate-consents-compliance',
                attempts: 4,
            }),
            expect.stringContaining('Falha definitiva'),
        );
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({
                    operation: 'invalidate-consents-compliance',
                    stage: 'expired',
                    security_cache_failure: 'true',
                }),
                extra: expect.objectContaining({ attempts: 4 }),
            }),
        );
    });

    it('deve descartar tarefa pendente cuja janela de retentativa expirou e reportar Sentry com stage expired', async () => {
        const writer = buildWriter({
            inlineRetryDelaysMs: [],
            baseBackgroundDelayMs: 1_000,
            maxRetryWindowMs: 500,
            reportIntervalMs: -1,
        });
        const fn = vi.fn().mockRejectedValue(new Error('Redis offline'));

        await expect(writer('invalidate-user-active', { targetId: 'user-1' }, fn, { queueKey: 'user-active:user-1' })).resolves.toBe(false);
        expect(writer.getPendingCount()).toBe(1);

        await vi.advanceTimersByTimeAsync(1_000);

        expect(fn).toHaveBeenCalledTimes(1);
        expect(writer.getPendingCount()).toBe(0);
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({ operation: 'invalidate-user-active', attempts: 0, targetId: 'user-1' }),
            expect.stringContaining('pendente descartada após expirar'),
        );
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.objectContaining({ message: 'Janela de retentativa do cache de segurança expirada.' }),
            expect.objectContaining({
                tags: expect.objectContaining({
                    operation: 'invalidate-user-active',
                    stage: 'expired',
                    security_cache_failure: 'true',
                }),
            }),
        );
    });

    it('deve limitar a fila a maxPendingRetries (mínimo 10) descartando a entrada mais antiga e reportando eviction', async () => {
        const writer = buildWriter({
            inlineRetryDelaysMs: [],
            baseBackgroundDelayMs: 5_000,
            maxPendingRetries: 2, // normalizado para o mínimo de 10
            reportIntervalMs: -1,
        });
        const fn = vi.fn().mockRejectedValue(new Error('Redis offline'));

        for (let i = 0; i < 10; i += 1) {
            await writer('mark-tokens-revoked', { targetId: `user-${i}` }, fn, { queueKey: `tokens-revoked:user-${i}` });
        }
        expect(writer.getPendingCount()).toBe(10);
        expect(logger.error).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('Fila de retentativa cheia'));

        await writer('mark-tokens-revoked', { targetId: 'user-10' }, fn, { queueKey: 'tokens-revoked:user-10' });

        expect(writer.getPendingCount()).toBe(10);
        expect(logger.error).toHaveBeenCalledWith(
            expect.objectContaining({ operation: 'mark-tokens-revoked', targetId: 'user-0' }),
            expect.stringContaining('Fila de retentativa cheia'),
        );
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.objectContaining({ message: 'Fila de retentativa do cache de segurança cheia.' }),
            expect.objectContaining({
                tags: expect.objectContaining({
                    operation: 'mark-tokens-revoked',
                    stage: 'evicted',
                    security_cache_failure: 'true',
                }),
            }),
        );
        expect(Sentry.captureException).toHaveBeenCalledWith(
            expect.objectContaining({ message: 'Fila de retentativa do cache de segurança cheia.' }),
            expect.objectContaining({
                extra: expect.objectContaining({ targetId: 'user-0' }),
            }),
        );
    });

    it('cancelPending deve remover a pendência da chave e impedir retentativas futuras sem afetar outras chaves', async () => {
        const writer = buildWriter({ inlineRetryDelaysMs: [], baseBackgroundDelayMs: 100 });
        const fn = vi.fn().mockRejectedValueOnce(new Error('Redis offline')).mockRejectedValueOnce(new Error('Redis offline')).mockResolvedValue(undefined);

        await writer('mark-user-inactive', { targetId: 'user-1' }, fn, { queueKey: 'user-active:user-1' });
        await writer('mark-user-inactive', { targetId: 'user-2' }, fn, { queueKey: 'user-active:user-2' });
        expect(writer.getPendingCount()).toBe(2);

        writer.cancelPending('user-active:user-1');
        expect(writer.getPendingCount()).toBe(1);

        await vi.advanceTimersByTimeAsync(200);

        expect(fn).toHaveBeenCalledTimes(3);
        expect(writer.getPendingCount()).toBe(0);
    });

    it('uma operação mais nova na mesma chave deve superseder a anterior sem enfileirar a antiga', async () => {
        const writer = buildWriter({ inlineRetryDelaysMs: [50], baseBackgroundDelayMs: 100 });
        const failedFn = vi.fn().mockRejectedValue(new Error('Redis offline'));
        const successFn = vi.fn().mockResolvedValue(undefined);

        const older = writer('invalidate-permissions', { userId: 'user-1', attempt: 1 }, failedFn, { queueKey: 'user-perm-ver:user-1' });
        const newer = writer('invalidate-permissions', { userId: 'user-1', attempt: 2 }, successFn, { queueKey: 'user-perm-ver:user-1' });

        await expect(newer).resolves.toBe(true);
        await vi.advanceTimersByTimeAsync(50);
        await expect(older).resolves.toBe(true);

        expect(successFn).toHaveBeenCalledTimes(1);
        expect(failedFn).toHaveBeenCalledTimes(1);
        expect(writer.getPendingCount()).toBe(0);
        expect(logger.error).not.toHaveBeenCalled();
        expect(Sentry.captureException).not.toHaveBeenCalled();
    });

    it('uma escrita bem-sucedida em uma chave deve limpar pendência antiga apenas da mesma chave', async () => {
        const writer = buildWriter({ inlineRetryDelaysMs: [], baseBackgroundDelayMs: 5_000 });
        const failFn = vi.fn().mockRejectedValue(new Error('Redis offline'));
        const successFn = vi.fn().mockResolvedValue(undefined);

        await writer('mark-user-inactive', { targetId: 'user-1' }, failFn, { queueKey: 'user-active:user-1' });
        await writer('mark-user-inactive', { targetId: 'user-2' }, failFn, { queueKey: 'user-active:user-2' });
        expect(writer.getPendingCount()).toBe(2);

        await writer('invalidate-user-active', { targetId: 'user-1' }, successFn, { queueKey: 'user-active:user-1' });

        expect(writer.getPendingCount()).toBe(1);
    });

    it('deve fazer throttle do alerta ao Sentry por operação, mantendo logger.error para cada falha', async () => {
        const writer = buildWriter({ inlineRetryDelaysMs: [], baseBackgroundDelayMs: 5_000 });
        const fn = vi.fn().mockRejectedValue(new Error('Redis offline'));

        await writer('invalidate-consents-compliance', { userId: 'user-1' }, fn, { queueKey: 'consents:user-1' });
        await writer('invalidate-consents-compliance', { userId: 'user-2' }, fn, { queueKey: 'consents:user-2' });
        await writer('mark-email-unconfirmed', { userId: 'user-1' }, fn, { queueKey: 'email:user-1' });

        expect(logger.error).toHaveBeenCalledTimes(3);
        expect(Sentry.captureException).toHaveBeenCalledTimes(2);
        expect(Sentry.captureException).toHaveBeenNthCalledWith(
            1,
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({ operation: 'invalidate-consents-compliance', stage: 'inline' }),
            }),
        );
        expect(Sentry.captureException).toHaveBeenNthCalledWith(
            2,
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({ operation: 'mark-email-unconfirmed', stage: 'inline' }),
            }),
        );
    });

    it('deve contabilizar falhas suprimidas pelo throttle e listar alvos distintos no próximo alerta', async () => {
        const writer = buildWriter({ inlineRetryDelaysMs: [], baseBackgroundDelayMs: 5_000, maxRetryWindowMs: 60_000, reportIntervalMs: 60_000 });
        const fn = vi.fn().mockRejectedValue(new Error('Redis offline'));

        await writer('invalidate-permissions', { userId: 'user-1' }, fn, { queueKey: 'user-perm-ver:user-1' });
        await writer('invalidate-permissions', { userId: 'user-2' }, fn, { queueKey: 'user-perm-ver:user-2' });
        expect(Sentry.captureException).toHaveBeenCalledTimes(1);

        vi.setSystemTime(new Date('2026-12-20T12:01:01.000Z'));
        await writer('invalidate-permissions', { userId: 'user-3' }, fn, { queueKey: 'user-perm-ver:user-3' });

        expect(Sentry.captureException).toHaveBeenCalledTimes(2);
        expect(Sentry.captureException).toHaveBeenNthCalledWith(
            2,
            expect.any(Error),
            expect.objectContaining({
                tags: expect.objectContaining({ operation: 'invalidate-permissions', stage: 'inline' }),
                extra: expect.objectContaining({
                    userId: 'user-3',
                    suppressedFailures: 1,
                    suppressedTargets: ['userId:user-2'],
                }),
            }),
        );
    });
});

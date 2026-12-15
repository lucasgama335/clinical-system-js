import { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHealthCheckHandler } from '../health-check';

describe('[UNIT TEST]: HealthCheck Handler', () => {
    function buildRes() {
        const res = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
        };
        return res;
    }

    afterEach(() => {
        vi.useRealTimers();
    });

    it('deve retornar 200 e status ok quando banco e Redis estão saudáveis', async () => {
        const handler = createHealthCheckHandler({
            checkDatabase: vi.fn().mockResolvedValue(undefined),
            checkRedis: vi.fn().mockResolvedValue('PONG'),
        });
        const res = buildRes();

        await handler({} as Request, res as unknown as Response);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 'ok',
                services: { database: 'up', redis: 'up' },
            }),
        );
    });

    it('deve retornar 200 e status degraded quando banco está up e Redis está down (fail-open)', async () => {
        const handler = createHealthCheckHandler({
            checkDatabase: vi.fn().mockResolvedValue(undefined),
            checkRedis: vi.fn().mockRejectedValue(new Error('Redis down')),
        });
        const res = buildRes();

        await handler({} as Request, res as unknown as Response);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 'degraded',
                services: { database: 'up', redis: 'down' },
            }),
        );
    });

    it('deve retornar 503 e status error quando o PostgreSQL está down', async () => {
        const handler = createHealthCheckHandler({
            checkDatabase: vi.fn().mockRejectedValue(new Error('DB down')),
            checkRedis: vi.fn().mockResolvedValue('PONG'),
        });
        const res = buildRes();

        await handler({} as Request, res as unknown as Response);

        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 'error',
                services: { database: 'down', redis: 'up' },
            }),
        );
    });

    it('SEGURANÇA (exposeDetails=false / produção): deve omitir uptime, services e status degraded mesmo no cache hit', async () => {
        const handlerOk = createHealthCheckHandler({
            checkDatabase: vi.fn().mockResolvedValue(undefined),
            checkRedis: vi.fn().mockRejectedValue(new Error('Redis down')),
            exposeDetails: false,
            cacheTtlMs: 5_000,
        });

        const firstRes = buildRes();
        await handlerOk({} as Request, firstRes as unknown as Response);
        expect(firstRes.status).toHaveBeenCalledWith(200);
        const firstPayload = firstRes.json.mock.calls[0][0];
        expect(firstPayload).toEqual({
            status: 'ok',
            timestamp: expect.any(String),
        });
        expect(firstPayload).not.toHaveProperty('uptime');
        expect(firstPayload).not.toHaveProperty('services');

        // 2ª chamada servida do cache continua sem vazar uptime ou services
        const cachedRes = buildRes();
        await handlerOk({} as Request, cachedRes as unknown as Response);
        const cachedPayload = cachedRes.json.mock.calls[0][0];
        expect(cachedPayload).toEqual(firstPayload);
        expect(cachedPayload).not.toHaveProperty('uptime');
        expect(cachedPayload).not.toHaveProperty('services');

        const handlerDown = createHealthCheckHandler({
            checkDatabase: vi.fn().mockRejectedValue(new Error('DB down')),
            checkRedis: vi.fn().mockResolvedValue('PONG'),
            exposeDetails: false,
        });
        const downRes = buildRes();
        await handlerDown({} as Request, downRes as unknown as Response);
        expect(downRes.status).toHaveBeenCalledWith(503);
        expect(downRes.json.mock.calls[0][0]).toEqual({
            status: 'error',
            timestamp: expect.any(String),
        });
    });

    it('deve reutilizar o snapshot em cache dentro do cacheTtlMs e revalidar após expirar', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

        const checkDatabase = vi.fn().mockResolvedValue(undefined);
        const checkRedis = vi.fn().mockResolvedValue('PONG');

        const handler = createHealthCheckHandler({
            checkDatabase,
            checkRedis,
            cacheTtlMs: 5_000,
        });

        await handler({} as Request, buildRes() as unknown as Response);
        await handler({} as Request, buildRes() as unknown as Response);

        expect(checkDatabase).toHaveBeenCalledTimes(1);
        expect(checkRedis).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(5_001);
        await handler({} as Request, buildRes() as unknown as Response);

        expect(checkDatabase).toHaveBeenCalledTimes(2);
        expect(checkRedis).toHaveBeenCalledTimes(2);
    });

    it('deve deduplicar chamadas simultâneas enquanto uma checagem já está em andamento', async () => {
        let resolveDb!: () => void;
        const checkDatabase = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    resolveDb = resolve;
                }),
        );
        const checkRedis = vi.fn().mockResolvedValue('PONG');

        const handler = createHealthCheckHandler({ checkDatabase, checkRedis, cacheTtlMs: 5_000 });

        const res1 = buildRes();
        const res2 = buildRes();
        const req1 = handler({} as Request, res1 as unknown as Response);
        const req2 = handler({} as Request, res2 as unknown as Response);

        resolveDb();
        await Promise.all([req1, req2]);

        expect(checkDatabase).toHaveBeenCalledTimes(1);
        expect(checkRedis).toHaveBeenCalledTimes(1);
        expect(res1.status).toHaveBeenCalledWith(200);
        expect(res2.status).toHaveBeenCalledWith(200);
    });
});

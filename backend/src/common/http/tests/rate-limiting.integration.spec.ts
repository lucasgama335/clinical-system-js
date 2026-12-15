import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('pino-http', () => ({
    default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        fatal: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    init: vi.fn(),
    captureException: vi.fn(),
}));

vi.mock('@/database', () => ({
    databaseInstance: {},
    testDatabaseConnection: vi.fn().mockResolvedValue(undefined),
    closeDatabaseConnection: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/common/infra/redis-client.provider', () => ({
    redisClient: {
        ping: vi.fn().mockResolvedValue('PONG'),
        call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        get: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        set: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        del: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        incr: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        expire: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
    },
}));

import { app } from '@/common/app';
import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { createRateLimiterFactory, IRedisCaller } from '@/common/http/middlewares/rate-limiter.middleware';
import { redisClient } from '@/common/infra/redis-client.provider';
import { testDatabaseConnection } from '@/database';

describe('[INTEGRATION TEST]: Rate Limiting (App real, Health Check e Escopo por userId)', () => {
    let server: Server;

    beforeAll(() => {
        server = app.listen(0);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => {
            server.close(() => resolve());
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(testDatabaseConnection).mockResolvedValue(undefined);
        vi.mocked(redisClient.ping).mockResolvedValue('PONG');
    });

    it('GET /health: deve cachear checagens de Postgres/Redis dentro de 5s e bloquear com 429 (AppError) na 61ª requisição', async () => {
        const first = await request(server).get('/health');
        const second = await request(server).get('/health');

        expect(first.status).toBe(200);
        expect(first.body).toMatchObject({
            status: 'ok',
            services: { database: 'up', redis: 'up' },
        });
        expect(second.status).toBe(200);

        // Cache de 5s: duas requisições consecutivas disparam apenas 1 checagem em cada dependência
        expect(testDatabaseConnection).toHaveBeenCalledTimes(1);
        expect(redisClient.ping).toHaveBeenCalledTimes(1);

        // Completa as 60 requisições permitidas pelo healthCheckLimiter
        for (let i = 2; i < 60; i++) {
            const res = await request(server).get('/health');
            expect(res.status).toBe(200);
        }

        // 61ª requisição excede o teto e deve ser bloqueada no formato padrão de AppError (via fallback em memória)
        const blocked = await request(server).get('/health');

        expect(blocked.status).toBe(429);
        expect(blocked.body).toEqual({
            status: 'error',
            message: 'Muitas tentativas excedidas a partir deste IP. Tente novamente mais tarde.',
        });
        expect(blocked.headers['ratelimit-limit']).toBe('60');
        expect(blocked.headers['ratelimit-remaining']).toBe('0');
    }, 15_000);

    it('GET /api/*: deve aplicar o globalApiLimiter (1000 req/min/IP) e retornar 429 no formato padrão na 1001ª requisição', async () => {
        const BATCH_SIZE = 50;
        for (let i = 0; i < 1_000; i += BATCH_SIZE) {
            const responses = await Promise.all(Array.from({ length: BATCH_SIZE }, () => request(server).get('/api/users/me')));
            for (const res of responses) {
                expect(res.status).toBe(401);
            }
        }

        const blocked = await request(server).get('/api/users/me');

        expect(blocked.status).toBe(429);
        expect(blocked.body).toEqual({
            status: 'error',
            message: 'Muitas tentativas excedidas a partir deste IP. Tente novamente mais tarde.',
        });
        expect(blocked.headers['ratelimit-limit']).toBe('1000');
        expect(blocked.headers['ratelimit-remaining']).toBe('0');
    }, 20_000);

    it('scope userId (ex: /users/register): deve isolar contadores por operador autenticado mesmo compartilhando o mesmo IP', async () => {
        const offlineRedis: IRedisCaller = {
            call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        };
        const createRateLimiter = createRateLimiterFactory(offlineRedis);
        const registerLimiter = createRateLimiter({
            scope: 'userId',
            windowMs: 60_000,
            max: 2,
            prefix: 'rl:users:user_id:register-test:',
            name: 'users-register-test',
        });

        const miniApp = express();
        miniApp.use(express.json());
        miniApp.use((req, _res, next) => {
            const userId = req.headers['x-test-user-id'];
            if (typeof userId === 'string') {
                req.user = { id: userId };
            }
            next();
        });
        miniApp.post('/register', registerLimiter.middleware, (_req, res) => {
            res.status(201).json({ ok: true });
        });
        miniApp.use(errorHandler);

        const miniServer = miniApp.listen(0);
        try {
            const op1First = await request(miniServer).post('/register').set('x-test-user-id', 'operator-a').send({});
            const op1Second = await request(miniServer).post('/register').set('x-test-user-id', 'operator-a').send({});
            const op1Blocked = await request(miniServer).post('/register').set('x-test-user-id', 'operator-a').send({});

            expect(op1First.status).toBe(201);
            expect(op1Second.status).toBe(201);
            expect(op1Blocked.status).toBe(429);
            expect(op1Blocked.body).toEqual({
                status: 'error',
                message: 'Muitas tentativas excedidas desta conta. Tente novamente mais tarde.',
            });

            // Outro operador no mesmo IP (escritório compartilhado) continua liberado
            const op2First = await request(miniServer).post('/register').set('x-test-user-id', 'operator-b').send({});
            expect(op2First.status).toBe(201);
        } finally {
            await new Promise<void>((resolve) => {
                miniServer.close(() => resolve());
            });
        }
    });
});

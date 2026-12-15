import crypto from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PRIMARY_ORIGIN = 'http://localhost:3000';
const LAN_MOBILE_ORIGIN = 'http://192.168.18.10:3000';

vi.mock('@/env', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/env')>();
    return {
        ...actual,
        env: {
            ...actual.env,
            FRONTEND_URL: 'http://localhost:3000',
            CORS_EXTRA_ORIGINS: ['http://192.168.18.10:3000'],
        },
    };
});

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

vi.mock('@/common/infra/redis-client.provider', () => {
    const loadedScripts = new Set<string>();
    return {
        redisClient: {
            status: 'ready',
            ping: vi.fn().mockResolvedValue('PONG'),
            call: vi.fn(async (command: string, ...args: string[]) => {
                const cmd = command.toUpperCase();
                if (cmd === 'SCRIPT' && args[0]?.toUpperCase() === 'LOAD') {
                    const sha = crypto.createHash('sha1').update(args[1] ?? '').digest('hex');
                    loadedScripts.add(sha);
                    return sha;
                }
                if (cmd === 'EVALSHA') {
                    return [1, 60_000];
                }
                return 'OK';
            }),
            get: vi.fn().mockResolvedValue(null),
            mget: vi.fn().mockResolvedValue([]),
            set: vi.fn().mockResolvedValue('OK'),
            del: vi.fn().mockResolvedValue(1),
            unlink: vi.fn().mockResolvedValue(1),
            eval: vi.fn().mockResolvedValue(1),
        },
    };
});

import { app } from '@/common/app';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';

describe('[INTEGRATION TEST]: CORS + EnsureTrustedOrigin (Múltiplas Origens Confiáveis)', () => {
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
    });

    it.each([PRIMARY_ORIGIN, LAN_MOBILE_ORIGIN])(
        'OPTIONS /api/auth/refresh (preflight): deve refletir CORS com credentials para origem autorizada (%s)',
        async (allowedOrigin) => {
            const res = await request(server)
                .options('/api/auth/refresh')
                .set('Origin', allowedOrigin)
                .set('Access-Control-Request-Method', 'POST');

            expect(res.status).toBe(204);
            expect(res.headers['access-control-allow-origin']).toBe(allowedOrigin);
            expect(res.headers['access-control-allow-credentials']).toBe('true');
            expect(res.headers.vary).toContain('Origin');
            expect(Sentry.captureException).not.toHaveBeenCalled();
        },
    );

    it.each([PRIMARY_ORIGIN, LAN_MOBILE_ORIGIN])(
        'POST /api/auth/refresh: deve atravessar CORS e ensureTrustedOriginMiddleware e chegar ao controller para %s',
        async (allowedOrigin) => {
            const res = await request(server).post('/api/auth/refresh').set('Origin', allowedOrigin);

            // Sem cookie refreshToken, o controller responde 401 — comprovando que não foi barrado em 403 por CSRF/origem
            expect(res.status).toBe(401);
            expect(res.body).toEqual({
                status: 'error',
                message: 'Refresh token não encontrado.',
            });
            expect(res.headers['access-control-allow-origin']).toBe(allowedOrigin);
            expect(res.headers['access-control-allow-credentials']).toBe('true');
            expect(Sentry.captureException).not.toHaveBeenCalled();
            expect(logger.error).not.toHaveBeenCalled();
        },
    );

    it.each(['https://evil.example', 'http://192.168.18.10:3000.evil.com', 'http://192.168.18.11:3000', 'null'])(
        'SEGURANÇA: POST /api/auth/refresh com Origin não autorizado (%s) deve retornar 403 sem headers CORS e sem acionar Sentry/logger.error',
        async (blockedOrigin) => {
            const res = await request(server).post('/api/auth/refresh').set('Origin', blockedOrigin);

            expect(res.status).toBe(403);
            expect(res.body).toEqual({
                status: 'error',
                message: 'Origem da requisição não autorizada.',
            });
            expect(res.headers['access-control-allow-origin']).toBeUndefined();
            expect(Sentry.captureException).not.toHaveBeenCalled();
            expect(logger.error).not.toHaveBeenCalled();
        },
    );

    it('SEGURANÇA: OPTIONS /api/auth/refresh (preflight) com Origin não autorizado não deve expor Access-Control-Allow-Origin nem retornar 500', async () => {
        const res = await request(server)
            .options('/api/auth/refresh')
            .set('Origin', 'https://evil.example')
            .set('Access-Control-Request-Method', 'POST');

        expect(res.status).toBe(204);
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
        expect(Sentry.captureException).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
    });
});
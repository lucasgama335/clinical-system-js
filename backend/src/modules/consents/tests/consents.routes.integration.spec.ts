import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_UUID = '11111111-1111-4111-8111-111111111111';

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

vi.mock('@/common/infra/redis-client.provider', () => ({
    redisClient: {
        ping: vi.fn().mockResolvedValue('PONG'),
        call: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        get: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        mget: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        set: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        del: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
        eval: vi.fn().mockRejectedValue(new Error('Redis offline (simulado)')),
    },
}));

const authState = vi.hoisted(() => ({
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    permissions: [] as string[],
    consentsCompliant: false,
}));

const controllerMock = vi.hoisted(() => ({
    listPolicies: vi.fn((_req, res) => res.status(200).json({ policies: [] })),
    listMine: vi.fn((_req, res) => res.status(200).json({ consents: [] })),
    register: vi.fn((_req, res) => res.status(201).json({ consent: { type: 'terms_of_service' } })),
    registerBatch: vi.fn((_req, res) => res.status(201).json({ consents: [] })),
    revoke: vi.fn((_req, res) => res.status(200).json({ revoked: true })),
    listByUser: vi.fn((_req, res) => res.status(200).json({ consents: [] })),
}));

vi.mock('@/common/composition-root', async () => {
    const { createRateLimiterFactory } = await import('@/common/http/middlewares/rate-limiter.middleware');
    const { redisClient } = await import('@/common/infra/redis-client.provider');
    const { AppError } = await import('@/common/exceptions/AppError');

    const checkPermissions = (mode: 'all' | 'any', required: string[]) => {
        return (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
            const perms = authState.permissions;
            if (perms.includes('*')) {
                return next();
            }
            const allowed = mode === 'all' ? required.every((p) => perms.includes(p)) : required.some((p) => perms.includes(p));
            if (!allowed) {
                return next(new AppError('Acesso negado.', 403));
            }
            return next();
        };
    };

    const consentsComplianceMiddleware = (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
        if (!authState.consentsCompliant) {
            return next(new AppError('É necessário aceitar os termos obrigatórios.', 403));
        }
        return next();
    };

    return {
        createRateLimiter: createRateLimiterFactory(redisClient),
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
        consentsComplianceMiddleware,
    };
});

vi.mock('../consents.composition', () => ({
    consentsController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { consentsRoutes } from '../consents.routes';

describe('[INTEGRATION TEST]: Consents Routes - Gate LGPD, RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.use('/api/consents', (req, _res, next) => {
            req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/consents', consentsRoutes);
        app.use(errorHandler);
        server = app.listen(0);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => {
            server.close(() => resolve());
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        authState.permissions = [];
        authState.consentsCompliant = false;
    });

    it('GATE LGPD: usuário ainda não aderente deve acessar /policies, /me e aceitar/revogar termos, mas ser barrado em /users/:id', async () => {
        authState.consentsCompliant = false;
        authState.permissions = ['users:show'];

        expect((await request(server).get('/api/consents/policies')).status).toBe(200);
        expect((await request(server).get('/api/consents/me')).status).toBe(200);
        expect((await request(server).post('/api/consents/me').send({ type: 'terms_of_service', version: '1.0' })).status).toBe(201);
        expect(
            (
                await request(server)
                    .post('/api/consents/me/batch')
                    .send({
                        consents: [
                            { type: 'terms_of_service', version: '1.0' },
                            { type: 'privacy_policy', version: '1.0' },
                        ],
                    })
            ).status,
        ).toBe(201);
        expect((await request(server).delete('/api/consents/me/marketing')).status).toBe(200);

        const blockedAdmin = await request(server).get(`/api/consents/users/${USER_UUID}`);
        expect(blockedAdmin.status).toBe(403);
        expect(controllerMock.listByUser).not.toHaveBeenCalled();
    });

    it('RBAC GET /users/:id: deve exigir consentsComplianceMiddleware + users:show', async () => {
        authState.consentsCompliant = true;
        authState.permissions = ['patients:show'];

        expect((await request(server).get(`/api/consents/users/${USER_UUID}`)).status).toBe(403);
        expect(controllerMock.listByUser).not.toHaveBeenCalled();

        authState.permissions = ['users:show'];
        expect((await request(server).get(`/api/consents/users/${USER_UUID}`)).status).toBe(200);
        expect(controllerMock.listByUser).toHaveBeenCalledOnce();
    });

    it('VALIDAÇÃO ZOD: deve barrar tipo inválido, lote vazio/duplicado, versão vazia e :id inválido com HTTP 400', async () => {
        authState.consentsCompliant = true;
        authState.permissions = ['users:show'];

        expect((await request(server).post('/api/consents/me').send({ type: 'invalido', version: '1.0' })).status).toBe(400);
        expect((await request(server).post('/api/consents/me').send({ type: 'terms_of_service', version: '   ' })).status).toBe(400);
        expect((await request(server).post('/api/consents/me/batch').send({ consents: [] })).status).toBe(400);
        expect(
            (
                await request(server)
                    .post('/api/consents/me/batch')
                    .send({
                        consents: [
                            { type: 'terms_of_service', version: '1.0' },
                            { type: 'terms_of_service', version: '1.0' },
                        ],
                    })
            ).status,
        ).toBe(400);
        expect((await request(server).delete('/api/consents/me/invalid_type')).status).toBe(400);
        expect((await request(server).get('/api/consents/users/nao-uuid')).status).toBe(400);
    });
});

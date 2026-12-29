import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const NOTICE_UUID = '11111111-1111-4111-8111-111111111111';
const USER_UUID = '22222222-2222-4222-8222-222222222222';

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
}));

vi.mock('@sentry/node', () => ({ init: vi.fn(), captureException: vi.fn() }));

const authState = vi.hoisted(() => ({
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    permissions: [] as string[],
}));

const controllerMock = vi.hoisted(() => ({
    list: vi.fn((_req, res) => res.status(200).json({ notices: [], meta: { page: 1, limit: 20, total: 0, totalPages: 1 } })),
    show: vi.fn((_req, res) => res.status(200).json({ notice: { id: NOTICE_UUID } })),
    audienceOptions: vi.fn((_req, res) => res.status(200).json({ departments: [], users: [] })),
    create: vi.fn((_req, res) => res.status(201).json({ notice: { id: NOTICE_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ notice: { id: NOTICE_UUID } })),
    delete: vi.fn((_req, res) => res.status(204).send()),
    listMine: vi.fn((_req, res) => res.status(200).json({ notices: [] })),
    markMineViewed: vi.fn((_req, res) => res.status(200).json({ notice: { id: NOTICE_UUID } })),
}));

vi.mock('@/common/composition-root', async () => {
    const { AppError } = await import('@/common/exceptions/AppError');
    return {
        createRateLimiter: () => ({ middleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next() }),
        authorize: (required: string[]) => (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
            const perms = authState.permissions;
            if (perms.includes('*') || required.every((permission) => perms.includes(permission))) {
                return next();
            }
            return next(new AppError('Acesso negado.', 403));
        },
    };
});

vi.mock('../notices.composition', () => ({ noticesController: controllerMock }));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { noticesRoutes } from '../notices.routes';

describe('[INTEGRATION TEST]: Notices Routes - RBAC, inbox do usuário e validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/notices', (req, _res, next) => {
            req.user = { id: authState.actorId } as express.Request['user'];
            next();
        });
        app.use('/api/notices', noticesRoutes);
        app.use(errorHandler);
        server = app.listen(0);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    beforeEach(() => {
        vi.clearAllMocks();
        authState.permissions = [];
    });

    it('mantém /me e /me/:id/view acessíveis sem permissões administrativas', async () => {
        expect((await request(server).get('/api/notices/me')).status).toBe(200);
        expect(controllerMock.listMine.mock.calls[0]?.[0]?.user?.id).toBe(authState.actorId);

        expect((await request(server).post(`/api/notices/me/${NOTICE_UUID}/view`)).status).toBe(200);
        expect(controllerMock.markMineViewed.mock.calls[0]?.[0]?.params?.id).toBe(NOTICE_UUID);

        expect((await request(server).post('/api/notices/me/nao-uuid/view')).status).toBe(400);
    });

    it('exige notices:show para leitura e opções e notices:manage para escrita', async () => {
        expect((await request(server).get('/api/notices')).status).toBe(403);
        expect((await request(server).get('/api/notices/audience-options')).status).toBe(403);
        expect((await request(server).get(`/api/notices/${NOTICE_UUID}`)).status).toBe(403);
        expect((await request(server).post('/api/notices').send({ title: 'Título', message: 'Mensagem' })).status).toBe(403);

        authState.permissions = ['notices:show'];
        expect((await request(server).get('/api/notices')).status).toBe(200);
        expect((await request(server).get('/api/notices/audience-options')).status).toBe(200);
        expect((await request(server).get(`/api/notices/${NOTICE_UUID}`)).status).toBe(200);
        expect((await request(server).post('/api/notices').send({ title: 'Título', message: 'Mensagem' })).status).toBe(403);

        authState.permissions = ['notices:manage'];
        expect((await request(server).post('/api/notices').send({ title: 'Título', message: 'Mensagem' })).status).toBe(201);
        expect((await request(server).patch(`/api/notices/${NOTICE_UUID}`).send({ isBlocking: true })).status).toBe(200);
        expect((await request(server).delete(`/api/notices/${NOTICE_UUID}`)).status).toBe(204);
        expect((await request(server).get('/api/notices')).status).toBe(403);
    });

    it('valida payloads, UUIDs e query string com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/notices/nao-uuid')).status).toBe(400);
        expect((await request(server).patch('/api/notices/nao-uuid').send({ isActive: false })).status).toBe(400);
        expect((await request(server).delete('/api/notices/nao-uuid')).status).toBe(400);
        expect((await request(server).post('/api/notices').send({ title: 'A', message: 'Mensagem' })).status).toBe(400);
        expect((await request(server).post('/api/notices').send({ title: 'Título', message: 'Mensagem', audienceType: 'departments', departmentIds: [] })).status).toBe(400);
        expect((await request(server).patch(`/api/notices/${NOTICE_UUID}`).send({})).status).toBe(400);
        expect((await request(server).get('/api/notices?limit=0')).status).toBe(400);
        expect((await request(server).get('/api/notices?isActive=talvez')).status).toBe(400);

        const validResponse = await request(server)
            .post('/api/notices')
            .send({ title: 'Título', message: 'Mensagem', audienceType: 'users', userIds: [USER_UUID] });
        expect(validResponse.status).toBe(201);
        expect(controllerMock.create.mock.calls.at(-1)?.[0]?.body).toMatchObject({
            audienceType: 'users',
            userIds: [USER_UUID],
        });
    });
});

import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const DEPT_UUID = '11111111-1111-4111-8111-111111111111';
const PERM_UUID = '22222222-2222-4222-8222-222222222222';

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

const authState = vi.hoisted(() => ({
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    permissions: [] as string[],
}));

const controllerMock = vi.hoisted(() => ({
    list: vi.fn((_req, res) => res.status(200).json({ departments: [], meta: {} })),
    show: vi.fn((_req, res) => res.status(200).json({ department: { id: DEPT_UUID } })),
    create: vi.fn((_req, res) => res.status(201).json({ department: { id: DEPT_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ department: { id: DEPT_UUID } })),
    delete: vi.fn((_req, res) => res.status(204).send()),
}));

vi.mock('@/common/composition-root', async () => {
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

    return {
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
    };
});

vi.mock('../departments.composition', () => ({
    departmentsController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { departmentsRoutes } from '../departments.routes';

describe('[INTEGRATION TEST]: Departments Routes - RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/departments', (req, _res, next) => {
            req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/departments', departmentsRoutes);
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
    });

    it('RBAC GRANULAR: deve exigir departments:show, create, update e delete separadamente', async () => {
        authState.permissions = ['departments:show'];
        expect((await request(server).get('/api/departments')).status).toBe(200);
        expect((await request(server).get(`/api/departments/${DEPT_UUID}`)).status).toBe(200);
        expect((await request(server).post('/api/departments').send({ name: 'Cardiologia' })).status).toBe(403);
        expect((await request(server).patch(`/api/departments/${DEPT_UUID}`).send({ name: 'Neurologia' })).status).toBe(403);
        expect((await request(server).delete(`/api/departments/${DEPT_UUID}`)).status).toBe(403);

        authState.permissions = ['departments:create'];
        expect(
            (
                await request(server)
                    .post('/api/departments')
                    .send({ name: '  clínica médica  ', permissions: [PERM_UUID] })
            ).status,
        ).toBe(201);
        expect(controllerMock.create.mock.calls[0]?.[0]?.body).toEqual({
            name: 'Clínica Médica',
            permissions: [PERM_UUID],
        });

        authState.permissions = ['departments:update'];
        expect((await request(server).patch(`/api/departments/${DEPT_UUID}`).send({ description: 'atendimento ambulatorial' })).status).toBe(200);
        expect(controllerMock.update.mock.calls[0]?.[0]?.body).toEqual({
            description: 'Atendimento Ambulatorial',
        });

        authState.permissions = ['departments:delete'];
        expect((await request(server).delete(`/api/departments/${DEPT_UUID}`)).status).toBe(204);
    });

    it('VALIDAÇÃO ZOD: deve barrar nome curto, UUIDs inválidos, PATCH vazio e parâmetros malformados com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/departments/nao-uuid')).status).toBe(400);
        expect((await request(server).patch('/api/departments/nao-uuid').send({ name: 'Ortopedia' })).status).toBe(400);
        expect((await request(server).delete('/api/departments/nao-uuid')).status).toBe(400);
        expect((await request(server).post('/api/departments').send({ name: 'A' })).status).toBe(400);
        expect(
            (
                await request(server)
                    .post('/api/departments')
                    .send({ name: 'Pediatria', permissions: ['nao-uuid'] })
            ).status,
        ).toBe(400);
        expect((await request(server).patch(`/api/departments/${DEPT_UUID}`).send({})).status).toBe(400);
        expect((await request(server).get('/api/departments?limit=0')).status).toBe(400);
    });
});

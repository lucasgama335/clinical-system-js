import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_UUID = '11111111-1111-4111-8111-111111111111';
const PERM_UUID = '22222222-2222-4222-8222-222222222222';
const DEPT_UUID = '33333333-3333-4333-8333-333333333333';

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
    show: vi.fn((_req, res) => res.status(200).json({ access: {} })),
    create: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    addPermission: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    removePermission: vi.fn((_req, res) => res.status(204).send()),
    deny: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    addDeniedPermission: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    removeDeniedPermission: vi.fn((_req, res) => res.status(204).send()),
    setDepartments: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    addDepartment: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    removeDepartment: vi.fn((_req, res) => res.status(204).send()),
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

vi.mock('../user-access.composition', () => ({
    userAccessController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { userAccessRoutes } from '../user-access.routes';

describe('[INTEGRATION TEST]: User Access Routes - Roteamento, RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/userAccess', (req, _res, next) => {
            req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/userAccess', userAccessRoutes);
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

    it('RBAC: user-access:show permite apenas GET /:id; mutações exigem user-access:manage', async () => {
        authState.permissions = ['user-access:show'];

        expect((await request(server).get(`/api/userAccess/${USER_UUID}`)).status).toBe(200);
        expect(controllerMock.show).toHaveBeenCalledOnce();

        expect(
            (
                await request(server)
                    .post(`/api/userAccess/${USER_UUID}`)
                    .send({ permissions: [PERM_UUID] })
            ).status,
        ).toBe(403);
        expect((await request(server).post(`/api/userAccess/${USER_UUID}/permissions/${PERM_UUID}`)).status).toBe(403);
        expect((await request(server).delete(`/api/userAccess/${USER_UUID}/permissions/${PERM_UUID}`)).status).toBe(403);
        expect(
            (
                await request(server)
                    .post(`/api/userAccess/deny/${USER_UUID}`)
                    .send({ permissions: [PERM_UUID] })
            ).status,
        ).toBe(403);
        expect((await request(server).post(`/api/userAccess/deny/${USER_UUID}/${PERM_UUID}`)).status).toBe(403);
        expect((await request(server).delete(`/api/userAccess/deny/${USER_UUID}/${PERM_UUID}`)).status).toBe(403);
        expect(
            (
                await request(server)
                    .put(`/api/userAccess/${USER_UUID}/departments`)
                    .send({ departments: [DEPT_UUID] })
            ).status,
        ).toBe(403);
        expect((await request(server).post(`/api/userAccess/${USER_UUID}/departments/${DEPT_UUID}`)).status).toBe(403);
        expect((await request(server).delete(`/api/userAccess/${USER_UUID}/departments/${DEPT_UUID}`)).status).toBe(403);
    });

    it('ROTEAMENTO & RBAC MANAGE: cada sub-rota de permissões, negações e departamentos aciona o handler correto', async () => {
        authState.permissions = ['user-access:manage'];

        expect(
            (
                await request(server)
                    .post(`/api/userAccess/${USER_UUID}`)
                    .send({ permissions: [PERM_UUID] })
            ).status,
        ).toBe(200);
        expect(controllerMock.create).toHaveBeenCalledOnce();

        expect((await request(server).post(`/api/userAccess/${USER_UUID}/permissions/${PERM_UUID}`)).status).toBe(200);
        expect(controllerMock.addPermission).toHaveBeenCalledOnce();

        expect((await request(server).delete(`/api/userAccess/${USER_UUID}/permissions/${PERM_UUID}`)).status).toBe(204);
        expect(controllerMock.removePermission).toHaveBeenCalledOnce();

        expect(
            (
                await request(server)
                    .post(`/api/userAccess/deny/${USER_UUID}`)
                    .send({ permissions: [PERM_UUID] })
            ).status,
        ).toBe(200);
        expect(controllerMock.deny).toHaveBeenCalledOnce();

        expect((await request(server).post(`/api/userAccess/deny/${USER_UUID}/${PERM_UUID}`)).status).toBe(200);
        expect(controllerMock.addDeniedPermission).toHaveBeenCalledOnce();

        expect((await request(server).delete(`/api/userAccess/deny/${USER_UUID}/${PERM_UUID}`)).status).toBe(204);
        expect(controllerMock.removeDeniedPermission).toHaveBeenCalledOnce();

        expect(
            (
                await request(server)
                    .put(`/api/userAccess/${USER_UUID}/departments`)
                    .send({ departments: [DEPT_UUID] })
            ).status,
        ).toBe(200);
        expect(controllerMock.setDepartments).toHaveBeenCalledOnce();

        expect((await request(server).post(`/api/userAccess/${USER_UUID}/departments/${DEPT_UUID}`)).status).toBe(200);
        expect(controllerMock.addDepartment).toHaveBeenCalledOnce();

        expect((await request(server).delete(`/api/userAccess/${USER_UUID}/departments/${DEPT_UUID}`)).status).toBe(204);
        expect(controllerMock.removeDepartment).toHaveBeenCalledOnce();
    });

    it('VALIDAÇÃO ZOD: deve rejeitar UUIDs inválidos em params e arrays com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/userAccess/nao-uuid')).status).toBe(400);
        expect((await request(server).post(`/api/userAccess/${USER_UUID}/permissions/nao-uuid`)).status).toBe(400);
        expect((await request(server).delete(`/api/userAccess/deny/${USER_UUID}/nao-uuid`)).status).toBe(400);
        expect((await request(server).post(`/api/userAccess/${USER_UUID}/departments/nao-uuid`)).status).toBe(400);
        expect(
            (
                await request(server)
                    .post(`/api/userAccess/${USER_UUID}`)
                    .send({ permissions: ['nao-uuid'] })
            ).status,
        ).toBe(400);
        expect(
            (
                await request(server)
                    .post(`/api/userAccess/deny/${USER_UUID}`)
                    .send({ permissions: ['nao-uuid'] })
            ).status,
        ).toBe(400);
        expect(
            (
                await request(server)
                    .put(`/api/userAccess/${USER_UUID}/departments`)
                    .send({ departments: ['nao-uuid'] })
            ).status,
        ).toBe(400);
    });
});

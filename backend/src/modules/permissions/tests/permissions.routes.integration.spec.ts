import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PERM_UUID = '11111111-1111-4111-8111-111111111111';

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
    list: vi.fn((_req, res) => res.status(200).json({ permissions: [], meta: {} })),
    catalog: vi.fn((_req, res) => res.status(200).json({ permissions: [], meta: {}, resources: [] })),
    show: vi.fn((_req, res) => res.status(200).json({ permission: { id: PERM_UUID } })),
    create: vi.fn((_req, res) => res.status(201).json({ permission: { id: PERM_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ permission: { id: PERM_UUID } })),
    delete: vi.fn((_req, res) => res.status(204).send()),
}));

const templateControllerMock = vi.hoisted(() => ({
    list: vi.fn((_req, res) => res.status(200).json({ templates: [], meta: {} })),
    show: vi.fn((_req, res) => res.status(200).json({ template: { id: PERM_UUID } })),
    create: vi.fn((_req, res) => res.status(201).json({ template: { id: PERM_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ template: { id: PERM_UUID } })),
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

vi.mock('../permissions.composition', () => ({
    permissionsController: controllerMock,
    permissionTemplatesController: templateControllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { permissionsRoutes } from '../permissions.routes';

describe('[INTEGRATION TEST]: Permissions Routes - RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/permissions', (req, _res, next) => {
            req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/permissions', permissionsRoutes);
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

    it('RBAC: permissions:show libera apenas leitura; criação, edição e exclusão exigem superadmin (*)', async () => {
        authState.permissions = ['permissions:show'];

        expect((await request(server).get('/api/permissions')).status).toBe(200);
        expect((await request(server).get(`/api/permissions/${PERM_UUID}`)).status).toBe(200);
        expect((await request(server).post('/api/permissions').send({ code: 'patients:export', description: 'Exportar dados' })).status).toBe(403);
        expect((await request(server).patch(`/api/permissions/${PERM_UUID}`).send({ description: 'Nova descrição' })).status).toBe(403);
        expect((await request(server).delete(`/api/permissions/${PERM_UUID}`)).status).toBe(403);

        authState.permissions = ['*'];
        expect((await request(server).post('/api/permissions').send({ code: '  PATIENTS:EXPORT  ', description: 'Exportar dados de pacientes' })).status).toBe(201);
        expect(controllerMock.create.mock.calls[0]?.[0]?.body).toEqual({
            code: 'patients:export',
            description: 'Exportar dados de pacientes',
        });
        expect((await request(server).patch(`/api/permissions/${PERM_UUID}`).send({ description: 'Descrição atualizada' })).status).toBe(200);
        expect((await request(server).delete(`/api/permissions/${PERM_UUID}`)).status).toBe(204);
    });

    it('CATÁLOGO: /catalog deve ser roteado antes de /:id, exigir permissions:show e validar paginação, busca e recurso', async () => {
        expect((await request(server).get('/api/permissions/catalog')).status).toBe(403);
        expect(controllerMock.catalog).not.toHaveBeenCalled();

        authState.permissions = ['permissions:show'];
        const defaultRes = await request(server).get('/api/permissions/catalog');
        expect(defaultRes.status).toBe(200);
        expect(controllerMock.catalog).toHaveBeenCalledOnce();
        expect(controllerMock.catalog.mock.calls[0]?.[0]?.query).toEqual({
            page: 1,
            limit: 25,
        });
        expect(controllerMock.show).not.toHaveBeenCalled();

        const filteredRes = await request(server).get(
            '/api/permissions/catalog?page=2&limit=50&search=financeiro&resource=Financial',
        );
        expect(filteredRes.status).toBe(200);
        expect(controllerMock.catalog.mock.calls[1]?.[0]?.query).toEqual({
            page: 2,
            limit: 50,
            search: 'financeiro',
            resource: 'financial',
        });
        expect(controllerMock.show).not.toHaveBeenCalled();

        controllerMock.catalog.mockClear();
        const invalidQueries = [
            'page=0',
            'limit=0',
            'limit=101',
            `search=${'a'.repeat(151)}`,
            'resource=Users!',
            'resource=users_extra',
        ];
        for (const query of invalidQueries) {
            expect((await request(server).get(`/api/permissions/catalog?${query}`)).status).toBe(400);
        }
        expect(controllerMock.catalog).not.toHaveBeenCalled();
    });

    it('MODELOS: /templates exige permissões corretas, fica antes de /:id e valida payload', async () => {
        expect((await request(server).get('/api/permissions/templates')).status).toBe(403);

        authState.permissions = ['permissions:show'];
        const listRes = await request(server).get('/api/permissions/templates?page=2&limit=10&search=recepcao');
        expect(listRes.status).toBe(200);
        expect(templateControllerMock.list).toHaveBeenCalledOnce();
        expect(templateControllerMock.list.mock.calls[0]?.[0]?.query).toEqual({
            page: 2,
            limit: 10,
            search: 'recepcao',
        });
        expect(controllerMock.show).not.toHaveBeenCalled();

        expect((await request(server).get(`/api/permissions/templates/${PERM_UUID}`)).status).toBe(200);
        expect(templateControllerMock.show).toHaveBeenCalledOnce();

        expect(
            (
                await request(server)
                    .post('/api/permissions/templates')
                    .send({ name: 'Recepção', permissionIds: [PERM_UUID] })
            ).status,
        ).toBe(403);

        authState.permissions = ['permission-templates:manage'];
        const createRes = await request(server)
            .post('/api/permissions/templates')
            .send({ name: '  Recepção  ', description: '  Atendimento  ', permissionIds: [PERM_UUID] });
        expect(createRes.status).toBe(201);
        expect(templateControllerMock.create.mock.calls[0]?.[0]?.body).toEqual({
            name: 'Recepção',
            description: 'Atendimento',
            permissionIds: [PERM_UUID],
        });

        expect(
            (await request(server).patch(`/api/permissions/templates/${PERM_UUID}`).send({ permissionIds: [] })).status,
        ).toBe(400);
        expect(
            (
                await request(server)
                    .patch(`/api/permissions/templates/${PERM_UUID}`)
                    .send({ name: 'Novo nome' })
            ).status,
        ).toBe(200);
        expect((await request(server).delete(`/api/permissions/templates/${PERM_UUID}`)).status).toBe(204);
        authState.permissions = ['permissions:show'];
        expect((await request(server).get('/api/permissions/templates/nao-uuid')).status).toBe(400);
    });

    it('VALIDAÇÃO ZOD: deve barrar código fora de recurso:acao, descrição curta e UUID inválido com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/permissions/nao-uuid')).status).toBe(400);
        expect((await request(server).post('/api/permissions').send({ code: 'invalido', description: 'Descrição válida' })).status).toBe(400);
        expect((await request(server).post('/api/permissions').send({ code: 'users:create', description: 'Abc' })).status).toBe(400);
        expect((await request(server).patch(`/api/permissions/${PERM_UUID}`).send({ code: 'sem_dois_pontos' })).status).toBe(400);
        expect((await request(server).delete('/api/permissions/nao-uuid')).status).toBe(400);
    });
});

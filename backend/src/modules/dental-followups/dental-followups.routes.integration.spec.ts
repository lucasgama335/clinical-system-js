import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({ permissions: [] as string[] }));

const controllerMocks = vi.hoisted(() => ({
    list: vi.fn((_req, res) => res.status(200).json({ cases: [] })),
    unapprovedBudgets: vi.fn((_req, res) => res.status(200).json({ budgets: [], meta: {} })),
    options: vi.fn((_req, res) => res.status(200).json({ professionals: [], services: [], laboratories: [], labels: [] })),
    summary: vi.fn((_req, res) => res.status(200).json({ summary: {} })),
    show: vi.fn((_req, res) => res.status(200).json({ case: {} })),
    create: vi.fn((_req, res) => res.status(201).json({ case: {} })),
    update: vi.fn((_req, res) => res.status(200).json({ case: {} })),
    updateStage: vi.fn((_req, res) => res.status(200).json({ case: {} })),
    updateLinks: vi.fn((_req, res) => res.status(200).json({ case: {} })),
    addNote: vi.fn((_req, res) => res.status(201).json({ note: {} })),
    createLabel: vi.fn((_req, res) => res.status(201).json({ label: {} })),
    updateLabel: vi.fn((_req, res) => res.status(200).json({ label: {} })),
    deleteLabel: vi.fn((_req, res) => res.status(204).send()),
    createLaboratory: vi.fn((_req, res) => res.status(201).json({ laboratory: {} })),
    updateLaboratory: vi.fn((_req, res) => res.status(200).json({ laboratory: {} })),
    deleteLaboratory: vi.fn((_req, res) => res.status(204).send()),
}));

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
}));

vi.mock('@/common/composition-root', async () => {
    const { AppError } = await import('@/common/exceptions/AppError');
    const checkPermissions = (mode: 'all' | 'any', required: string[]) => {
        return (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
            if (authState.permissions.includes('*')) return next();
            const allowed =
                mode === 'all'
                    ? required.every((permission) => authState.permissions.includes(permission))
                    : required.some((permission) => authState.permissions.includes(permission));
            if (!allowed) return next(new AppError('Acesso negado.', 403));
            return next();
        };
    };
    return {
        createRateLimiter: () => ({ middleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next() }),
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
    };
});

vi.mock('./dental-followups.composition', () => ({
    dentalFollowupsController: controllerMocks,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { dentalFollowupsRoutes } from './dental-followups.routes';

describe('[INTEGRATION TEST]: Dental Followups Routes - unapproved budgets RBAC, validação e ordem', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/dental-followups', (req, _res, next) => {
            req.user = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/dental-followups', dentalFollowupsRoutes);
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

    it('exige permissão de FollowUp e de orçamentos e não é capturada por /:id', async () => {
        authState.permissions = ['dental-followups:show'];
        expect((await request(server).get('/api/dental-followups/unapproved-budgets')).status).toBe(403);

        authState.permissions = ['budgets:show'];
        expect((await request(server).get('/api/dental-followups/unapproved-budgets')).status).toBe(403);

        authState.permissions = ['dental-followups:show', 'budgets:show'];
        const res = await request(server).get('/api/dental-followups/unapproved-budgets?patient=Maria&treatment=Restaura%C3%A7%C3%A3o&page=2&limit=5');
        expect(res.status).toBe(200);
        expect(controllerMocks.unapprovedBudgets).toHaveBeenCalledOnce();
        expect(controllerMocks.show).not.toHaveBeenCalled();
        expect(controllerMocks.unapprovedBudgets.mock.calls[0]?.[0]?.query).toMatchObject({ patient: 'Maria', page: 2, limit: 5 });
    });

    it('valida paginação e filtros da listagem', async () => {
        authState.permissions = ['dental-followups:show', 'budgets:show'];
        expect((await request(server).get('/api/dental-followups/unapproved-budgets?limit=101')).status).toBe(400);
        expect((await request(server).get('/api/dental-followups/unapproved-budgets?page=0')).status).toBe(400);
        expect((await request(server).get(`/api/dental-followups/unapproved-budgets?patient=${'a'.repeat(121)}`)).status).toBe(400);
        expect(controllerMocks.unapprovedBudgets).not.toHaveBeenCalled();
    });
});

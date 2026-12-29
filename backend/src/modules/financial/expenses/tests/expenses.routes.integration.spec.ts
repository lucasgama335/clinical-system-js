import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '11111111-1111-4111-8111-111111111111';
const PAYMENT_ID = '22222222-2222-4222-8222-222222222222';

vi.mock('@/common/utils/logger', () => ({
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
}));
vi.mock('@sentry/node', () => ({ init: vi.fn(), captureException: vi.fn() }));

const authState = vi.hoisted(() => ({
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    permissions: [] as string[],
}));

const controllerMock = vi.hoisted(() => ({
    listPartners: vi.fn((_req, res) => res.status(200).json({ partners: [], meta: {} })),
    partnerOptions: vi.fn((_req, res) => res.status(200).json({ partners: [] })),
    showPartner: vi.fn((_req, res) => res.status(200).json({ partner: { id: ID } })),
    createPartner: vi.fn((_req, res) => res.status(201).json({ partner: { id: ID } })),
    updatePartner: vi.fn((_req, res) => res.status(200).json({ partner: { id: ID } })),
    deletePartner: vi.fn((_req, res) => res.status(204).send()),
    listCategories: vi.fn((_req, res) => res.status(200).json({ categories: [], meta: {} })),
    categoryOptions: vi.fn((_req, res) => res.status(200).json({ categories: [] })),
    showCategory: vi.fn((_req, res) => res.status(200).json({ category: { id: ID } })),
    createCategory: vi.fn((_req, res) => res.status(201).json({ category: { id: ID } })),
    updateCategory: vi.fn((_req, res) => res.status(200).json({ category: { id: ID } })),
    deleteCategory: vi.fn((_req, res) => res.status(204).send()),
    expenseOptions: vi.fn((_req, res) => res.status(200).json({ departments: [], professionals: [], paymentMethods: [] })),
    listExpenses: vi.fn((_req, res) => res.status(200).json({ expenses: [], summary: {}, meta: {} })),
    showExpense: vi.fn((_req, res) => res.status(200).json({ expense: { id: ID } })),
    createExpense: vi.fn((_req, res) => res.status(201).json({ expense: { id: ID } })),
    updateExpense: vi.fn((_req, res) => res.status(200).json({ expense: { id: ID } })),
    deleteExpense: vi.fn((_req, res) => res.status(204).send()),
    addExpensePayment: vi.fn((_req, res) => res.status(201).json({ expense: { id: ID } })),
    removeExpensePayment: vi.fn((_req, res) => res.status(200).json({ expense: { id: ID } })),
    cancelExpense: vi.fn((_req, res) => res.status(200).json({ expense: { id: ID } })),
    cashFlowSummary: vi.fn((_req, res) => res.status(200).json({ summary: {} })),
    listRecurring: vi.fn((_req, res) => res.status(200).json({ items: [], meta: {} })),
    showRecurring: vi.fn((_req, res) => res.status(200).json({ recurring: { id: ID } })),
    createRecurring: vi.fn((_req, res) => res.status(201).json({ recurring: { id: ID } })),
    updateRecurring: vi.fn((_req, res) => res.status(200).json({ recurring: { id: ID } })),
    deleteRecurring: vi.fn((_req, res) => res.status(204).send()),
    generateRecurring: vi.fn((_req, res) => res.status(200).json({ generation: { created: true } })),
}));

vi.mock('@/common/composition-root', async () => {
    const { AppError } = await import('@/common/exceptions/AppError');
    const check = (mode: 'all' | 'any', required: string[]) => {
        return (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
            const perms = authState.permissions;
            if (perms.includes('*')) return next();
            const allowed = mode === 'all' ? required.every((p) => perms.includes(p)) : required.some((p) => perms.includes(p));
            return allowed ? next() : next(new AppError('Acesso negado.', 403));
        };
    };
    return {
        createRateLimiter: () => ({ middleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next() }),
        authorize: (required: string[]) => check('all', required),
        authorizeAny: (required: string[]) => check('any', required),
    };
});

vi.mock('../expenses.composition', () => ({ expensesController: controllerMock }));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { expensesRoutes } from '../expenses.routes';

describe('[INTEGRATION TEST]: Financial Expenses Routes - RBAC, ordem de rotas e validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/financial', (req, _res, next) => {
            req.user = { id: authState.actorId } as express.Request['user'];
            next();
        });
        app.use('/api/financial', expensesRoutes);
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

    it('exige permissões de visualização/gerenciamento de despesas', async () => {
        expect((await request(server).get('/api/financial/expenses')).status).toBe(403);
        expect((await request(server).get('/api/financial/expenses/options')).status).toBe(403);
        expect((await request(server).get('/api/financial/partners/options')).status).toBe(403);
        expect((await request(server).get('/api/financial/cash-flow/summary')).status).toBe(403);

        authState.permissions = ['financial-expenses:show'];
        expect((await request(server).get('/api/financial/expenses')).status).toBe(200);
        expect((await request(server).get('/api/financial/expenses/options')).status).toBe(200);
        expect((await request(server).get('/api/financial/partners/options')).status).toBe(200);
        expect((await request(server).get('/api/financial/expense-categories/options')).status).toBe(200);
        expect((await request(server).get('/api/financial/cash-flow/summary')).status).toBe(200);

        const payload = {
            description: 'Energia',
            categoryId: ID,
            amountCents: 1000,
            dueDate: '2027-01-10',
        };
        expect((await request(server).post('/api/financial/expenses').send(payload)).status).toBe(403);
        expect((await request(server).post('/api/financial/partners').send({ name: 'Fornecedor' })).status).toBe(403);

        authState.permissions = ['financial-expenses:manage'];
        expect((await request(server).post('/api/financial/expenses').send(payload)).status).toBe(201);
        expect((await request(server).post('/api/financial/partners').send({ name: 'Fornecedor' })).status).toBe(201);
        expect((await request(server).post('/api/financial/expense-categories').send({ name: 'Energia' })).status).toBe(201);
        expect((await request(server).post(`/api/financial/expenses/${ID}/payments`).send({ amountCents: 500 })).status).toBe(201);
        expect((await request(server).delete(`/api/financial/expenses/${ID}/payments/${PAYMENT_ID}`)).status).toBe(200);
        expect((await request(server).post(`/api/financial/expenses/${ID}/cancel`).send({ cancellationReason: 'Duplicada' })).status).toBe(200);
        expect((await request(server).post(`/api/financial/recurring-expenses/${ID}/generate`).send({ competenceMonth: '2026-12' })).status).toBe(200);
        expect((await request(server).get('/api/financial/expenses')).status).toBe(200);
        expect((await request(server).get('/api/financial/partners')).status).toBe(200);
        expect((await request(server).get('/api/financial/recurring-expenses')).status).toBe(200);
    });

    it('mantém rotas de options antes de /:id', async () => {
        authState.permissions = ['financial-expenses:show'];

        expect((await request(server).get('/api/financial/partners/options')).status).toBe(200);
        expect(controllerMock.partnerOptions).toHaveBeenCalledOnce();
        expect(controllerMock.showPartner).not.toHaveBeenCalled();

        expect((await request(server).get('/api/financial/expense-categories/options')).status).toBe(200);
        expect(controllerMock.categoryOptions).toHaveBeenCalledOnce();
        expect(controllerMock.showCategory).not.toHaveBeenCalled();

        expect((await request(server).get('/api/financial/expenses/options')).status).toBe(200);
        expect(controllerMock.expenseOptions).toHaveBeenCalledOnce();
        expect(controllerMock.showExpense).not.toHaveBeenCalled();
    });

    it('valida payloads, UUIDs e queries inválidas com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/financial/expenses/nao-uuid')).status).toBe(400);
        expect((await request(server).patch(`/api/financial/expenses/${ID}`).send({})).status).toBe(400);
        expect((await request(server).delete('/api/financial/expenses/nao-uuid')).status).toBe(400);
        expect((await request(server).post('/api/financial/expenses').send({ description: 'X', categoryId: ID, amountCents: 100, dueDate: '2027-01-10' })).status).toBe(400);
        expect((await request(server).post('/api/financial/expenses').send({ description: 'Despesa', categoryId: ID, amountCents: 0, dueDate: '2027-01-10' })).status).toBe(400);
        expect((await request(server).post('/api/financial/expenses').send({ description: 'Despesa', categoryId: ID, amountCents: 100, dueDate: '2027-02-30' })).status).toBe(400);
        expect((await request(server).post(`/api/financial/expenses/${ID}/payments`).send({ amountCents: 0 })).status).toBe(400);
        expect((await request(server).delete(`/api/financial/expenses/${ID}/payments/nao-uuid`)).status).toBe(400);
        expect((await request(server).get('/api/financial/expenses?dueFrom=2026-12-31&dueTo=2026-12-01')).status).toBe(400);
        expect((await request(server).get('/api/financial/expenses?status=invalido')).status).toBe(400);
        expect((await request(server).get('/api/financial/cash-flow/summary?startDate=2026-12-31&endDate=2026-12-01')).status).toBe(400);
        expect((await request(server).post('/api/financial/partners').send({ name: 'A' })).status).toBe(400);
        expect((await request(server).post('/api/financial/expense-categories').send({})).status).toBe(400);
        expect((await request(server).post(`/api/financial/recurring-expenses/${ID}/generate`).send({ competenceMonth: '2026-13' })).status).toBe(400);
        expect(
            (
                await request(server)
                    .post('/api/financial/recurring-expenses')
                    .send({ description: 'Aluguel', categoryId: ID, amountCents: 100, dayOfMonth: 32, startDate: '2026-12-01' })
            ).status,
        ).toBe(400);

        expect(
            (
                await request(server).post('/api/financial/expenses').send({
                    description: 'Despesa válida',
                    categoryId: ID,
                    amountCents: 1000,
                    dueDate: '2027-01-10',
                    professionalId: ID,
                    departmentId: PAYMENT_ID,
                })
            ).status,
        ).toBe(201);
    });
});

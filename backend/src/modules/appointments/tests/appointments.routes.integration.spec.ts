import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const APPOINTMENT_UUID = '11111111-1111-4111-8111-111111111111';
const PROFESSIONAL_UUID = '22222222-2222-4222-8222-222222222222';
const GRANTEE_UUID = '33333333-3333-4333-8333-333333333333';
const GRANT_UUID = '44444444-4444-4444-8444-444444444444';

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
}));

const controllerMock = vi.hoisted(() => ({
    access: vi.fn((_req, res) => res.status(200).json({ canAccess: true, visibilityScope: 'own', hasActiveGrants: false })),
    activeAttendance: vi.fn((_req, res) => res.status(200).json({ appointment: null, canComplete: false })),
    waitingQueue: vi.fn((_req, res) => res.status(200).json({ items: [], isMultiSchedule: false })),
    listGrants: vi.fn((_req, res) => res.status(200).json({ grants: [] })),
    createGrant: vi.fn((_req, res) => res.status(201).json({ grant: { id: 'ok' } })),
    revokeGrant: vi.fn((_req, res) => res.status(204).send()),
    list: vi.fn((_req, res) => res.status(200).json({ appointments: [], meta: {} })),
    summary: vi.fn((_req, res) => res.status(200).json({ countByDate: {}, dailySummary: {} })),
    professionals: vi.fn((_req, res) => res.status(200).json({ professionals: [] })),
    conflicts: vi.fn((_req, res) => res.status(200).json({ conflicts: [] })),
    show: vi.fn((_req, res) => res.status(200).json({ appointment: { id: APPOINTMENT_UUID } })),
    create: vi.fn((_req, res) => res.status(201).json({ appointment: { id: APPOINTMENT_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ appointment: { id: APPOINTMENT_UUID } })),
    updateStatus: vi.fn((_req, res) => res.status(200).json({ appointment: { id: APPOINTMENT_UUID } })),
    whatsappConfirmationPreview: vi.fn((_req, res) => res.status(200).json({ preview: {} })),
    whatsappConfirmationSend: vi.fn((_req, res) => res.status(201).json({ message: { id: 'message-id' } })),
    delete: vi.fn((_req, res) => res.status(204).send()),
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

    return {
        createRateLimiter: createRateLimiterFactory(redisClient),
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
    };
});

vi.mock('../appointments.composition', () => ({
    appointmentsController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { appointmentsRoutes } from '../appointments.routes';

describe('[INTEGRATION TEST]: Appointments Routes - Ordenação, RBAC e Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.use('/api/appointments', (req, _res, next) => {
            req.user = {
                id: authState.actorId,
                roleId: null,
            } as express.Request['user'];
            next();
        });
        app.use('/api/appointments', appointmentsRoutes);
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
        authState.actorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        authState.permissions = [];
    });

    it('ORDENAÇÃO DE ROTAS: /access, /in-progress, /waiting-queue, /grants, /summary, /professionals e /conflicts não devem ser capturadas por /:id', async () => {
        authState.permissions = ['appointments:grants-manage'];

        expect((await request(server).get('/api/appointments/access')).status).toBe(200);
        expect(controllerMock.access).toHaveBeenCalledOnce();

        expect((await request(server).get('/api/appointments/in-progress')).status).toBe(200);
        expect(controllerMock.activeAttendance).toHaveBeenCalledOnce();

        expect((await request(server).get('/api/appointments/waiting-queue')).status).toBe(200);
        expect(controllerMock.waitingQueue).toHaveBeenCalledOnce();

        expect((await request(server).get('/api/appointments/grants')).status).toBe(200);
        expect(controllerMock.listGrants).toHaveBeenCalledOnce();

        expect((await request(server).get('/api/appointments/professionals')).status).toBe(200);
        expect(controllerMock.professionals).toHaveBeenCalledOnce();

        expect(
            (
                await request(server).get('/api/appointments/summary').query({
                    startDate: '2026-12-14',
                    endDate: '2026-12-20',
                    calendarStartDate: '2026-11-29',
                    calendarEndDate: '2027-01-02',
                    selectedDate: '2026-12-16',
                })
            ).status,
        ).toBe(200);
        expect(controllerMock.summary).toHaveBeenCalledOnce();

        expect(
            (
                await request(server).get('/api/appointments/conflicts').query({
                    professionalId: PROFESSIONAL_UUID,
                    startsAt: '2026-12-16T09:00:00.000-03:00',
                    endsAt: '2026-12-16T09:30:00.000-03:00',
                })
            ).status,
        ).toBe(200);
        expect(controllerMock.conflicts).toHaveBeenCalledOnce();
        expect(controllerMock.show).not.toHaveBeenCalled();
    });

    it('RBAC /grants: deve exigir appointments:grants-manage', async () => {
        authState.permissions = ['appointments:show'];

        expect((await request(server).get('/api/appointments/grants')).status).toBe(403);
        expect((await request(server).post('/api/appointments/grants').send({ granteeUserId: GRANTEE_UUID, targetProfessionalId: PROFESSIONAL_UUID })).status).toBe(403);
        expect((await request(server).delete(`/api/appointments/grants/${GRANT_UUID}`)).status).toBe(403);

        authState.permissions = ['appointments:grants-manage'];
        expect((await request(server).post('/api/appointments/grants').send({ granteeUserId: GRANTEE_UUID, targetProfessionalId: PROFESSIONAL_UUID })).status).toBe(201);
        expect((await request(server).delete(`/api/appointments/grants/${GRANT_UUID}`)).status).toBe(204);
    });

    it('VALIDAÇÃO ZOD: deve rejeitar UUIDs inválidos, intervalos invertidos, payloads incompletos e status inválidos com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/appointments/nao-uuid')).status).toBe(400);
        expect((await request(server).get('/api/appointments?startDate=2026-12-20&endDate=2026-12-01')).status).toBe(400);
        expect((await request(server).delete('/api/appointments/grants/nao-uuid')).status).toBe(400);
        expect((await request(server).post('/api/appointments').send({ professionalId: PROFESSIONAL_UUID })).status).toBe(400);
        expect((await request(server).patch(`/api/appointments/${APPOINTMENT_UUID}/status`).send({ status: 'invalido' })).status).toBe(400);
        expect((await request(server).patch(`/api/appointments/${APPOINTMENT_UUID}`).send({ expectedUpdatedAt: '2026-12-16T10:00:00.000Z' })).status).toBe(400);
    });
});

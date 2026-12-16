import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAuditLogsCursor } from '../utils/audit-logs-cursor';

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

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
    list: vi.fn((_req, res) => res.status(200).json({ logs: [], meta: { hasMore: false, nextCursor: null } })),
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

vi.mock('../audit-logs.composition', () => ({
    auditLogsController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { getValidatedQuery } from '@/common/http/typed-request';
import { auditLogsRoutes } from '../audit-logs.routes';

describe('[INTEGRATION TEST]: Audit Logs Routes - RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.use(express.json());
        app.use('/api/audit-logs', (req, _res, next) => {
            req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
            next();
        });
        app.use('/api/audit-logs', auditLogsRoutes);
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

    it('RBAC: deve exigir audit-logs:show (ou *) em GET /api/audit-logs', async () => {
        authState.permissions = ['patients:show'];
        const deniedRes = await request(server).get('/api/audit-logs');
        expect(deniedRes.status).toBe(403);
        expect(controllerMock.list).not.toHaveBeenCalled();

        authState.permissions = ['audit-logs:show'];
        const allowedRes = await request(server).get('/api/audit-logs');
        expect(allowedRes.status).toBe(200);
        expect(controllerMock.list).toHaveBeenCalledOnce();
    });

    it('VALIDAÇÃO ZOD: deve aceitar filtros e cursor válidos normalizando action e barrar parâmetros inválidos com HTTP 400', async () => {
        authState.permissions = ['audit-logs:show'];
        const cursor = encodeAuditLogsCursor({
            createdAt: new Date('2026-12-16T10:00:00.000Z'),
            createdAtRaw: '2026-12-16 10:00:00+00',
            id: VALID_UUID,
        });

        const validRes = await request(server).get('/api/audit-logs').query({
            limit: '50',
            cursor,
            actorId: VALID_UUID,
            subjectId: VALID_UUID,
            entityType: 'patient',
            entityId: VALID_UUID,
            action: '  PATIENT_VIEWED  ',
            status: 'success',
        });
        expect(validRes.status).toBe(200);
        const passedReq = controllerMock.list.mock.calls[0]?.[0] as express.Request;
        expect(getValidatedQuery(passedReq)).toMatchObject({
            limit: 50,
            cursor,
            actorId: VALID_UUID,
            action: 'patient_viewed',
            status: 'success',
        });

        expect((await request(server).get('/api/audit-logs?limit=0')).status).toBe(400);
        expect((await request(server).get('/api/audit-logs?limit=101')).status).toBe(400);
        expect((await request(server).get('/api/audit-logs?cursor=invalido')).status).toBe(400);
        expect((await request(server).get('/api/audit-logs?actorId=nao-uuid')).status).toBe(400);
        expect((await request(server).get('/api/audit-logs?status=pending')).status).toBe(400);
    });
});

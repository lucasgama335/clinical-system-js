import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_UUID = '11111111-1111-4111-8111-111111111111';
const DEPT_UUID = '22222222-2222-4222-8222-222222222222';
const VALID_JWT_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl';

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
    authenticated: true,
    actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    emailConfirmed: true,
    consentsCompliant: true,
    permissions: [] as string[],
}));

const controllerMock = vi.hoisted(() => ({
    list: vi.fn((_req, res) => res.status(200).json({ users: [], meta: {} })),
    showProfile: vi.fn((_req, res) => res.status(200).json({ user: { id: authState.actorId } })),
    showPermissions: vi.fn((_req, res) => res.status(200).json({ permissions: [] })),
    showOwnDepartments: vi.fn((_req, res) => res.status(200).json({ departments: [] })),
    updateOwnProfile: vi.fn((_req, res) => res.status(200).json({ user: { id: authState.actorId } })),
    setOwnAvatar: vi.fn((_req, res) => res.status(200).json({ user: { id: authState.actorId, avatarUrl: '/api/uploads/avatar/content' } })),
    removeOwnAvatar: vi.fn((_req, res) => res.status(200).json({ user: { id: authState.actorId, avatarUrl: null } })),
    show: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID } })),
    update: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID } })),
    setUserAvatar: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID, avatarUrl: '/api/uploads/avatar/content' } })),
    removeUserAvatar: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID, avatarUrl: null } })),
    setUserProfessionalCouncilDocument: vi.fn((_req, res) =>
        res.status(200).json({ user: { id: USER_UUID, professionalCouncilDocumentUrl: '/api/uploads/document/content' } }),
    ),
    removeUserProfessionalCouncilDocument: vi.fn((_req, res) =>
        res.status(200).json({ user: { id: USER_UUID, professionalCouncilDocumentUrl: null } }),
    ),
    updateStatus: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID, isActive: false } })),
    changeEmail: vi.fn((_req, res) => res.status(200).json({ user: { id: USER_UUID } })),
    revokeSessions: vi.fn((_req, res) => res.status(200).json({ ok: true })),
    delete: vi.fn((_req, res) => res.status(204).send()),
    registerUser: vi.fn((_req, res) => res.status(201).json({ user: { id: USER_UUID } })),
    confirmEmail: vi.fn((_req, res) => res.status(200).json({ confirmed: true })),
    resendConfirmationEmail: vi.fn((_req, res) => res.status(200).json({ sent: true })),
}));

vi.mock('@/common/composition-root', async () => {
    const { createRateLimiterFactory } = await import('@/common/http/middlewares/rate-limiter.middleware');
    const { redisClient } = await import('@/common/infra/redis-client.provider');
    const { AppError } = await import('@/common/exceptions/AppError');

    const authMiddleware = (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        if (!authState.authenticated) {
            return next(new AppError('Não autenticado.', 401));
        }
        req.user = { id: authState.actorId, roleId: null } as express.Request['user'];
        return next();
    };

    const emailConfirmationMiddleware = (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
        if (!authState.emailConfirmed) {
            return next(new AppError('Confirme seu e-mail para continuar.', 403));
        }
        return next();
    };

    const consentsComplianceMiddleware = (_req: express.Request, _res: express.Response, next: express.NextFunction) => {
        if (!authState.consentsCompliant) {
            return next(new AppError('Aceite os termos obrigatórios para continuar.', 403));
        }
        return next();
    };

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
        authenticatedUserApiLimiter: { middleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next() },
        authMiddleware,
        emailConfirmationMiddleware,
        consentsComplianceMiddleware,
        blockingNoticesMiddleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
        authorize: (required: string[]) => checkPermissions('all', required),
        authorizeAny: (required: string[]) => checkPermissions('any', required),
    };
});

vi.mock('../users.composition', () => ({
    usersController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { usersRoutes } from '../users.routes';

describe('[INTEGRATION TEST]: Users Routes - Gates Progressivos, Ordenação, RBAC & Validação Zod', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.use('/api/users', usersRoutes);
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
        authState.authenticated = true;
        authState.emailConfirmed = true;
        authState.consentsCompliant = true;
        authState.permissions = [];
    });

    it('PÚBLICA vs AUTENTICADA: /confirm-email aceita sem sessão validando JWT, enquanto /me exige autenticação (401)', async () => {
        authState.authenticated = false;

        expect((await request(server).get('/api/users/me')).status).toBe(401);
        expect((await request(server).post('/api/users/confirm-email').send({ token: 'invalido' })).status).toBe(400);
        expect((await request(server).post('/api/users/confirm-email').send({ token: VALID_JWT_TOKEN })).status).toBe(200);
        expect(controllerMock.confirmEmail).toHaveBeenCalledOnce();
    });

    it('GATES PROGRESSIVOS & ORDENAÇÃO /me*: libera /me e /resend sem e-mail confirmado, libera /me/permission sem consentimento e protege /:id', async () => {
        authState.emailConfirmed = false;
        authState.consentsCompliant = false;

        expect((await request(server).get('/api/users/me')).status).toBe(200);
        expect(controllerMock.showProfile).toHaveBeenCalledOnce();
        expect(controllerMock.show).not.toHaveBeenCalled();

        expect((await request(server).post('/api/users/resend-confirmation-email')).status).toBe(200);
        expect((await request(server).get('/api/users/me/permission')).status).toBe(403);
        expect((await request(server).get('/api/users/me/departments')).status).toBe(403);
        expect((await request(server).patch('/api/users/me').send({ firstName: 'Ana' })).status).toBe(403);

        // E-mail confirmado, mas consentimentos pendentes
        authState.emailConfirmed = true;
        expect((await request(server).get('/api/users/me/permission')).status).toBe(200);
        expect((await request(server).get('/api/users/me/departments')).status).toBe(200);
        expect((await request(server).patch('/api/users/me').send({ firstName: 'Ana' })).status).toBe(403);

        // E-mail confirmado e consentimentos aceitos
        authState.consentsCompliant = true;
        expect((await request(server).patch('/api/users/me').send({ firstName: '  ana  ', phone: '' })).status).toBe(200);
        expect(controllerMock.updateOwnProfile.mock.calls[0]?.[0]?.body).toEqual({
            firstName: 'Ana',
            phone: null,
        });
    });

    it('AVATAR PRÓPRIO: /me/avatar exige autenticação, e-mail confirmado, consentimentos e valida uploadId', async () => {
        const uploadId = '99999999-9999-4999-8999-999999999999';
        authState.authenticated = false;
        expect((await request(server).put('/api/users/me/avatar').send({ uploadId })).status).toBe(401);
        expect((await request(server).delete('/api/users/me/avatar')).status).toBe(401);

        authState.authenticated = true;
        authState.emailConfirmed = false;
        expect((await request(server).put('/api/users/me/avatar').send({ uploadId })).status).toBe(403);

        authState.emailConfirmed = true;
        authState.consentsCompliant = false;
        expect((await request(server).delete('/api/users/me/avatar')).status).toBe(403);
        expect(controllerMock.setOwnAvatar).not.toHaveBeenCalled();
        expect(controllerMock.removeOwnAvatar).not.toHaveBeenCalled();

        authState.consentsCompliant = true;
        expect((await request(server).put('/api/users/me/avatar').send({ uploadId: 'invalido' })).status).toBe(400);
        expect((await request(server).put('/api/users/me/avatar').send({ uploadId, extra: true })).status).toBe(400);
        expect((await request(server).put('/api/users/me/avatar').send({ uploadId })).status).toBe(200);
        expect((await request(server).delete('/api/users/me/avatar')).status).toBe(200);

        expect(controllerMock.setOwnAvatar).toHaveBeenCalledOnce();
        expect(controllerMock.setOwnAvatar.mock.calls[0]?.[0]?.body).toEqual({ uploadId });
        expect(controllerMock.removeOwnAvatar).toHaveBeenCalledOnce();
    });

    it('AVATAR ADMINISTRATIVO: /:id/avatar exige users:update, valida params e body, e libera com permissão', async () => {
        const uploadId = '99999999-9999-4999-8999-999999999999';
        authState.permissions = ['users:show'];
        expect((await request(server).put(`/api/users/${USER_UUID}/avatar`).send({ uploadId })).status).toBe(403);
        expect((await request(server).delete(`/api/users/${USER_UUID}/avatar`)).status).toBe(403);
        expect(controllerMock.setUserAvatar).not.toHaveBeenCalled();

        authState.permissions = ['users:update'];
        expect((await request(server).put('/api/users/nao-uuid/avatar').send({ uploadId })).status).toBe(400);
        expect((await request(server).put(`/api/users/${USER_UUID}/avatar`).send({ uploadId: 'invalido' })).status).toBe(400);
        expect((await request(server).put(`/api/users/${USER_UUID}/avatar`).send({ uploadId, extra: true })).status).toBe(400);
        expect((await request(server).delete('/api/users/nao-uuid/avatar')).status).toBe(400);
        expect(controllerMock.setUserAvatar).not.toHaveBeenCalled();
        expect(controllerMock.removeUserAvatar).not.toHaveBeenCalled();

        expect((await request(server).put(`/api/users/${USER_UUID}/avatar`).send({ uploadId })).status).toBe(200);
        expect((await request(server).delete(`/api/users/${USER_UUID}/avatar`)).status).toBe(200);
        expect(controllerMock.setUserAvatar).toHaveBeenCalledOnce();
        expect(controllerMock.removeUserAvatar).toHaveBeenCalledOnce();
    });

    it('DOCUMENTO DO CONSELHO: /:id/professional-council-document exige users:update, valida params e body, e libera com permissão', async () => {
        const uploadId = '99999999-9999-4999-8999-999999999999';

        authState.authenticated = false;
        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId })).status).toBe(401);
        expect((await request(server).delete(`/api/users/${USER_UUID}/professional-council-document`)).status).toBe(401);

        authState.authenticated = true;
        authState.emailConfirmed = false;
        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId })).status).toBe(403);

        authState.emailConfirmed = true;
        authState.consentsCompliant = false;
        expect((await request(server).delete(`/api/users/${USER_UUID}/professional-council-document`)).status).toBe(403);

        authState.consentsCompliant = true;
        authState.permissions = ['users:show'];
        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId })).status).toBe(403);
        expect((await request(server).delete(`/api/users/${USER_UUID}/professional-council-document`)).status).toBe(403);
        expect(controllerMock.setUserProfessionalCouncilDocument).not.toHaveBeenCalled();
        expect(controllerMock.removeUserProfessionalCouncilDocument).not.toHaveBeenCalled();

        authState.permissions = ['users:update'];
        expect((await request(server).put('/api/users/nao-uuid/professional-council-document').send({ uploadId })).status).toBe(400);
        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId: 'invalido' })).status).toBe(400);
        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId, extra: true })).status).toBe(400);
        expect((await request(server).delete('/api/users/nao-uuid/professional-council-document')).status).toBe(400);
        expect(controllerMock.setUserProfessionalCouncilDocument).not.toHaveBeenCalled();
        expect(controllerMock.removeUserProfessionalCouncilDocument).not.toHaveBeenCalled();

        expect((await request(server).put(`/api/users/${USER_UUID}/professional-council-document`).send({ uploadId })).status).toBe(200);
        expect((await request(server).delete(`/api/users/${USER_UUID}/professional-council-document`)).status).toBe(200);
        expect(controllerMock.setUserProfessionalCouncilDocument).toHaveBeenCalledOnce();
        expect(controllerMock.setUserProfessionalCouncilDocument.mock.calls[0]?.[0]?.body).toEqual({ uploadId });
        expect(controllerMock.removeUserProfessionalCouncilDocument).toHaveBeenCalledOnce();
    });

    it('RBAC ADMINISTRATIVO: cada rota administrativa exige sua permissão exata', async () => {
        authState.permissions = ['users:show'];
        expect((await request(server).get('/api/users')).status).toBe(200);
        expect((await request(server).get(`/api/users/${USER_UUID}`)).status).toBe(200);
        expect((await request(server).patch(`/api/users/${USER_UUID}`).send({ firstName: 'Maria' })).status).toBe(403);
        expect((await request(server).patch(`/api/users/${USER_UUID}/status`).send({ isActive: false })).status).toBe(403);
        expect((await request(server).patch(`/api/users/${USER_UUID}/email`).send({ email: 'novo@clinica.test' })).status).toBe(403);
        expect((await request(server).post(`/api/users/${USER_UUID}/revoke-sessions`)).status).toBe(403);
        expect((await request(server).delete(`/api/users/${USER_UUID}`)).status).toBe(403);
        expect(
            (
                await request(server)
                    .post('/api/users/register')
                    .send({
                        firstName: 'ana',
                        lastName: 'silva',
                        email: 'ana@clinica.test',
                        password: 'Forte@Password123',
                        passwordConfirmation: 'Forte@Password123',
                        departments: [DEPT_UUID],
                    })
            ).status,
        ).toBe(403);

        authState.permissions = ['users:update'];
        expect((await request(server).patch(`/api/users/${USER_UUID}`).send({ firstName: 'Maria' })).status).toBe(200);
        expect((await request(server).patch(`/api/users/${USER_UUID}/status`).send({ isActive: false })).status).toBe(200);
        expect((await request(server).post(`/api/users/${USER_UUID}/revoke-sessions`)).status).toBe(200);

        authState.permissions = ['users:change-email'];
        expect((await request(server).patch(`/api/users/${USER_UUID}/email`).send({ email: 'novo@clinica.test' })).status).toBe(200);

        authState.permissions = ['users:delete'];
        expect((await request(server).delete(`/api/users/${USER_UUID}`)).status).toBe(204);

        authState.permissions = ['users:create'];
        expect(
            (
                await request(server)
                    .post('/api/users/register')
                    .send({
                        firstName: 'ana',
                        lastName: 'silva',
                        email: 'ana@clinica.test',
                        password: 'Forte@Password123',
                        passwordConfirmation: 'Forte@Password123',
                        departments: [DEPT_UUID],
                    })
            ).status,
        ).toBe(201);
    });

    it('VALIDAÇÃO ZOD: deve barrar senhas fracas/divergentes, e-mail inválido, isActive não-booleano e UUID inválido com HTTP 400', async () => {
        authState.permissions = ['*'];

        expect((await request(server).get('/api/users/nao-uuid')).status).toBe(400);
        expect((await request(server).patch('/api/users/me').send({ phone: 'abc' })).status).toBe(400);
        expect((await request(server).patch(`/api/users/${USER_UUID}/status`).send({ isActive: 'false' })).status).toBe(400);
        expect((await request(server).patch(`/api/users/${USER_UUID}/email`).send({ email: 'invalido' })).status).toBe(400);
        expect(
            (
                await request(server).post('/api/users/register').send({
                    firstName: 'Ana',
                    lastName: 'Silva',
                    email: 'ana@clinica.test',
                    password: '123',
                    passwordConfirmation: '456',
                })
            ).status,
        ).toBe(400);
    });
});

import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const UPLOAD_UUID = '11111111-1111-4111-8111-111111111111';
const ACTOR_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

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
    emailConfirmed: true,
    consentsCompliant: true,
}));

const controllerMock = vi.hoisted(() => ({
    initUpload: vi.fn((_req: express.Request, res: express.Response) => res.status(201).json({ upload: { id: UPLOAD_UUID, status: 'pending' } })),
    putLocalUploadContent: vi.fn((_req: express.Request, res: express.Response) => res.status(204).send()),
    completeUpload: vi.fn((_req: express.Request, res: express.Response) => res.status(200).json({ upload: { id: UPLOAD_UUID, status: 'ready' } })),
    getUploadContent: vi.fn((_req: express.Request, res: express.Response) => res.status(200).json({ content: true })),
}));

vi.mock('@/common/composition-root', async () => {
    const { createRateLimiterFactory } = await import('@/common/http/middlewares/rate-limiter.middleware');
    const { redisClient } = await import('@/common/infra/redis-client.provider');
    const { AppError } = await import('@/common/exceptions/AppError');

    const authMiddleware = (req: express.Request, _res: express.Response, next: express.NextFunction) => {
        if (!authState.authenticated) {
            return next(new AppError('Não autenticado.', 401));
        }
        req.user = { id: ACTOR_UUID, roleId: null, isEmailConfirmed: authState.emailConfirmed } as express.Request['user'];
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

    return {
        createRateLimiter: createRateLimiterFactory(redisClient),
        authenticatedUserApiLimiter: { middleware: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next() },
        authMiddleware,
        emailConfirmationMiddleware,
        consentsComplianceMiddleware,
    };
});

vi.mock('../uploads.composition', () => ({
    uploadsController: controllerMock,
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { authenticatedUserApiLimiter, authMiddleware, consentsComplianceMiddleware } from '@/common/composition-root';
import { uploadsRoutes } from '../uploads.routes';

const VALID_INIT_BODY = {
    purpose: 'user_avatar',
    originalFilename: 'avatar.png',
    mimeType: 'image/png',
    sizeBytes: 1024,
};

describe('[INTEGRATION TEST]: Uploads Routes - Gates, Validação Zod, Streaming Local & Condição de Driver', () => {
    let server: Server;

    beforeAll(() => {
        const app = express();
        app.set('trust proxy', 1);
        app.use(express.json());
        app.use('/api/uploads', authMiddleware, authenticatedUserApiLimiter.middleware, consentsComplianceMiddleware, uploadsRoutes);
        app.use((_req, res) => {
            res.status(404).json({ status: 'error', message: 'Rota não encontrada.' });
        });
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
    });

    it('AUTENTICAÇÃO: deve bloquear todas as rotas com 401 sem usuário autenticado e 403 sem consentimentos', async () => {
        const routes = [
            () => request(server).post('/api/uploads/init').send(VALID_INIT_BODY),
            () => request(server).put(`/api/uploads/${UPLOAD_UUID}/content`).set('Content-Type', 'image/png').send(Buffer.from('abc')),
            () => request(server).post(`/api/uploads/${UPLOAD_UUID}/complete`),
            () => request(server).get(`/api/uploads/${UPLOAD_UUID}/content`),
        ];

        authState.authenticated = false;
        for (const call of routes) {
            expect((await call()).status).toBe(401);
        }

        expect(controllerMock.initUpload).not.toHaveBeenCalled();
        expect(controllerMock.putLocalUploadContent).not.toHaveBeenCalled();
        expect(controllerMock.completeUpload).not.toHaveBeenCalled();
        expect(controllerMock.getUploadContent).not.toHaveBeenCalled();

        authState.authenticated = true;
        authState.consentsCompliant = false;
        for (const call of routes) {
            expect((await call()).status).toBe(403);
        }

        expect(controllerMock.initUpload).not.toHaveBeenCalled();
        expect(controllerMock.putLocalUploadContent).not.toHaveBeenCalled();
        expect(controllerMock.completeUpload).not.toHaveBeenCalled();
        expect(controllerMock.getUploadContent).not.toHaveBeenCalled();
    });

    it('E-MAIL: rotas de escrita/busca bloqueiam e-mail não confirmado, mas GET content segue para o controller/service validarem', async () => {
        authState.emailConfirmed = false;

        const initResponse = await request(server).post('/api/uploads/init').send(VALID_INIT_BODY);
        const putResponse = await request(server).put(`/api/uploads/${UPLOAD_UUID}/content`).set('Content-Type', 'image/png').send(Buffer.from('abc'));
        const completeResponse = await request(server).post(`/api/uploads/${UPLOAD_UUID}/complete`);
        const contentResponse = await request(server).get(`/api/uploads/${UPLOAD_UUID}/content`);

        expect(initResponse.status).toBe(403);
        expect(putResponse.status).toBe(403);
        expect(completeResponse.status).toBe(403);
        expect(contentResponse.status).toBe(200);

        expect(controllerMock.initUpload).not.toHaveBeenCalled();
        expect(controllerMock.putLocalUploadContent).not.toHaveBeenCalled();
        expect(controllerMock.completeUpload).not.toHaveBeenCalled();
        expect(controllerMock.getUploadContent).toHaveBeenCalledOnce();
        const [contentReq] = controllerMock.getUploadContent.mock.calls[0];
        expect(contentReq.user).toMatchObject({ id: ACTOR_UUID, isEmailConfirmed: false });
    });

    it('INIT: deve validar body com Zod (strict), normalizar campos e chamar controller com usuário autenticado', async () => {
        const response = await request(server)
            .post('/api/uploads/init')
            .send({
                purpose: 'user_avatar',
                originalFilename: '  minha foto.png  ',
                mimeType: '  IMAGE/PNG  ',
                sizeBytes: 1024,
            });

        expect(response.status).toBe(201);
        expect(controllerMock.initUpload).toHaveBeenCalledOnce();
        const [req] = controllerMock.initUpload.mock.calls[0];
        expect(req.user.id).toBe(ACTOR_UUID);
        expect(req.body).toEqual({
            purpose: 'user_avatar',
            originalFilename: 'minha foto.png',
            mimeType: 'image/png',
            sizeBytes: 1024,
        });
    });

    it('INIT: deve retornar 201 aceitando finalidade patient_avatar', async () => {
        const response = await request(server)
            .post('/api/uploads/init')
            .send({ ...VALID_INIT_BODY, purpose: 'patient_avatar', sizeBytes: 5 * 1024 * 1024 });

        expect(response.status).toBe(201);
    });

    it('INIT: deve retornar 400 para purpose inválido, MIME não permitido, tamanho inválido/acima do limite, nome vazio e campos extras', async () => {
        const invalidBodies = [
            { ...VALID_INIT_BODY, purpose: 'outro' },
            { ...VALID_INIT_BODY, mimeType: 'image/gif' },
            { ...VALID_INIT_BODY, mimeType: '   ' },
            { ...VALID_INIT_BODY, sizeBytes: 0 },
            { ...VALID_INIT_BODY, sizeBytes: -10 },
            { ...VALID_INIT_BODY, sizeBytes: 1.5 },
            { ...VALID_INIT_BODY, sizeBytes: 5 * 1024 * 1024 + 1 },
            { ...VALID_INIT_BODY, sizeBytes: '1024' },
            { ...VALID_INIT_BODY, originalFilename: '   ' },
            { ...VALID_INIT_BODY, originalFilename: 'a'.repeat(256) },
            { ...VALID_INIT_BODY, extra: true },
            {},
        ];

        for (const body of invalidBodies) {
            const response = await request(server).post('/api/uploads/init').send(body);
            expect(response.status, JSON.stringify(body)).toBe(400);
        }

        expect(controllerMock.initUpload).not.toHaveBeenCalled();
    });

    it('LOCAL PUT: deve validar UUID em params e chamar controller para corpo binário', async () => {
        const badId = await request(server).put('/api/uploads/nao-uuid/content').set('Content-Type', 'image/png').send(Buffer.from('abc'));
        expect(badId.status).toBe(400);
        expect(controllerMock.putLocalUploadContent).not.toHaveBeenCalled();

        const payload = Buffer.from('conteudo-binario');
        const response = await request(server).put(`/api/uploads/${UPLOAD_UUID}/content`).set('Content-Type', 'image/png').send(payload);

        expect(response.status).toBe(204);
        expect(controllerMock.putLocalUploadContent).toHaveBeenCalledOnce();
        const [req] = controllerMock.putLocalUploadContent.mock.calls[0];
        expect(req.user.id).toBe(ACTOR_UUID);
        expect(req.params).toEqual({ id: UPLOAD_UUID });
    });

    it('COMPLETE & CONTENT: devem validar UUID e chamar controllers com params e usuário', async () => {
        expect((await request(server).post('/api/uploads/nao-uuid/complete')).status).toBe(400);
        expect((await request(server).get('/api/uploads/nao-uuid/content')).status).toBe(400);

        const completeResponse = await request(server).post(`/api/uploads/${UPLOAD_UUID}/complete`).send({});
        expect(completeResponse.status).toBe(200);
        expect(completeResponse.body).toEqual({ upload: { id: UPLOAD_UUID, status: 'ready' } });

        const contentResponse = await request(server).get(`/api/uploads/${UPLOAD_UUID}/content`);
        expect(contentResponse.status).toBe(200);
        expect(contentResponse.body).toEqual({ content: true });

        expect(controllerMock.completeUpload).toHaveBeenCalledOnce();
        expect(controllerMock.getUploadContent).toHaveBeenCalledOnce();
        expect(controllerMock.completeUpload.mock.calls[0][0].user.id).toBe(ACTOR_UUID);
        expect(controllerMock.getUploadContent.mock.calls[0][0].user.id).toBe(ACTOR_UUID);
    });

    it('ROTA CONDICIONAL: com STORAGE_DRIVER=s3 a rota local PUT /:id/content não deve ser registrada', async () => {
        vi.resetModules();
        vi.stubEnv('STORAGE_DRIVER', 's3');
        vi.stubEnv('S3_BUCKET', 'bucket-test');
        vi.stubEnv('S3_REGION', 'us-east-1');
        vi.stubEnv('S3_ACCESS_KEY_ID', 'access-key');
        vi.stubEnv('S3_SECRET_ACCESS_KEY', 'secret-key');

        try {
            const { uploadsRoutes: s3UploadsRoutes } = await import('../uploads.routes');
            const s3App = express();
            s3App.use(express.json());
            s3App.use((req, _res, next) => {
                req.user = { id: ACTOR_UUID, roleId: null } as express.Request['user'];
                next();
            });
            s3App.use('/api/uploads', s3UploadsRoutes);
            s3App.use((_req, res) => {
                res.status(404).json({ status: 'error', message: 'Rota não encontrada.' });
            });
            s3App.use(errorHandler);

            const s3Server = s3App.listen(0);
            try {
                const response = await request(s3Server)
                    .put(`/api/uploads/${UPLOAD_UUID}/content`)
                    .set('Content-Type', 'image/png')
                    .send(Buffer.from('abc'));

                expect(response.status).toBe(404);
            } finally {
                await new Promise<void>((resolve) => {
                    s3Server.close(() => resolve());
                });
            }
        } finally {
            vi.unstubAllEnvs();
            vi.resetModules();
        }
    });
});

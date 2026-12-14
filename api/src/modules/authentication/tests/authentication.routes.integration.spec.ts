import express from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

const { loginUserMock, forgotPasswordMock } = vi.hoisted(() => ({
    loginUserMock: vi.fn((_req, res) => res.status(200).json({ accessToken: 'ok' })),
    forgotPasswordMock: vi.fn((_req, res) => res.status(200).send()),
}));

vi.mock('../authentication.composition', () => ({
    authenticationController: {
        loginUser: loginUserMock,
        verifyTwoFactorLogin: vi.fn((_req, res) => res.status(200).json({ ok: true })),
        refreshToken: vi.fn((_req, res) => res.status(200).json({ accessToken: 'ok' })),
        logout: vi.fn((_req, res) => res.status(204).send()),
        forgotPassword: forgotPasswordMock,
        resetPassword: vi.fn((_req, res) => res.status(200).json({ message: 'ok' })),
        changeAuthenticatedUserPassword: vi.fn((_req, res) => res.status(200).json({ ok: true })),
        revokeAllUserTokens: vi.fn((_req, res) => res.status(200).json({ ok: true })),
        listActiveSessions: vi.fn((_req, res) => res.status(200).json({ sessions: [] })),
        revokeSession: vi.fn((_req, res) => res.status(204).send()),
        listLoginAttempts: vi.fn((_req, res) => res.status(200).json({ attempts: [] })),
    },
}));

vi.mock('../two-factor.composition', () => ({
    twoFactorController: {
        status: vi.fn((_req, res) => res.status(200).json({})),
        setup: vi.fn((_req, res) => res.status(200).json({})),
        confirm: vi.fn((_req, res) => res.status(200).json({})),
        disable: vi.fn((_req, res) => res.status(204).send()),
        regenerateBackupCodes: vi.fn((_req, res) => res.status(200).json({})),
        listTrustedDevices: vi.fn((_req, res) => res.status(200).json({ devices: [] })),
        revokeTrustedDevice: vi.fn((_req, res) => res.status(204).send()),
        revokeAllTrustedDevices: vi.fn((_req, res) => res.status(204).send()),
    },
}));

import { errorHandler } from '@/common/http/middlewares/error-handler-middleware';
import { authRoutes } from '../authentication.routes';

describe('[INTEGRATION TEST]: Auth Routes - Ordem de Validação Zod vs. Rate Limit por Conta e Proteção DoS', () => {
    let server: Server;

    beforeAll(() => {
        const testApp = express();
        testApp.set('trust proxy', 1);
        testApp.use(express.json());
        testApp.use('/api/auth', authRoutes);
        testApp.use(errorHandler);
        server = testApp.listen(0);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => {
            server.close(() => resolve());
        });
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('POST /api/auth/login: 30 payloads malformados (sem password) de IPs distintos NÃO devem consumir a cota da conta nem bloquear o login legítimo da vítima', async () => {
        const victimEmail = 'vitima-dos-login@clinica.com';

        // 15 payloads inválidos de cada um de 2 IPs (total 30 > teto loginEmail de 25, ficando abaixo de loginIp de 20 por IP)
        for (let i = 0; i < 15; i++) {
            const resA = await request(server).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.41').send({ email: victimEmail });
            expect(resA.status).toBe(400);

            const resB = await request(server).post('/api/auth/login').set('X-Forwarded-For', '198.51.100.42').send({ email: victimEmail });
            expect(resB.status).toBe(400);
        }

        expect(loginUserMock).not.toHaveBeenCalled();

        // Vítima em um 3º IP faz login válido e passa normalmente (200, não 429)
        const legitimateLogin = await request(server).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.80').send({ email: victimEmail, password: 'Password@123' });

        expect(legitimateLogin.status).toBe(200);
        expect(loginUserMock).toHaveBeenCalledOnce();
    });

    it('SEGURANÇA (DoS Argon2): múltiplos logins bem-sucedidos (200 OK) do mesmo IP+conta devem ser barrados na 16ª requisição pelo loginIpEmailHard', async () => {
        const attackerIp = '203.0.113.95';
        const targetEmail = 'dos-valid-login@clinica.com';

        for (let i = 0; i < 15; i++) {
            const res = await request(server).post('/api/auth/login').set('X-Forwarded-For', attackerIp).send({ email: targetEmail, password: 'Password@123' });
            expect(res.status).toBe(200);
        }

        // 16ª tentativa com credencial válida (200 OK) estoura o teto absoluto por IP+conta
        const blocked = await request(server).post('/api/auth/login').set('X-Forwarded-For', attackerIp).send({ email: targetEmail, password: 'Password@123' });
        expect(blocked.status).toBe(429);
        expect(blocked.body).toEqual({
            status: 'error',
            message: 'Muitas tentativas excedidas desta conta. Tente novamente mais tarde.',
        });
        expect(loginUserMock).toHaveBeenCalledTimes(15);

        // Outro IP legítimo continua conseguindo autenticar na mesma conta (anti-lockout por IP)
        const otherIpRes = await request(server).post('/api/auth/login').set('X-Forwarded-For', '203.0.113.96').send({ email: targetEmail, password: 'Password@123' });
        expect(otherIpRes.status).toBe(200);
    });

    it('POST /api/auth/forgot-password: payloads inválidos não devem consumir o limite por e-mail antes do Zod validar o body', async () => {
        for (let i = 0; i < 4; i++) {
            const invalidRes = await request(server)
                .post('/api/auth/forgot-password')
                .set('X-Forwarded-For', `198.51.100.${50 + i}`)
                .send({ email: 'nao-e-um-email' });

            expect(invalidRes.status).toBe(400);
        }

        expect(forgotPasswordMock).not.toHaveBeenCalled();

        // A vítima ainda consegue disparar o limite completo de 3 pedidos válidos
        for (let i = 0; i < 3; i++) {
            const validRes = await request(server).post('/api/auth/forgot-password').set('X-Forwarded-For', '203.0.113.90').send({ email: 'vitima-reset@clinica.com' });

            expect(validRes.status).toBe(200);
        }

        const fourthRes = await request(server).post('/api/auth/forgot-password').set('X-Forwarded-For', '203.0.113.90').send({ email: 'vitima-reset@clinica.com' });

        expect(fourthRes.status).toBe(429);
        expect(forgotPasswordMock).toHaveBeenCalledTimes(3);
    });
});

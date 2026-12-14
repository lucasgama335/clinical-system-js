/* eslint-disable @typescript-eslint/no-explicit-any */
import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAuthorizedMiddleware } from '../ensure-authorized-middleware';

describe('[UNIT TEST]: Middleware - Ensure Authorized', () => {
    let mockPermissionsService: any;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextFunction: any;

    beforeEach(() => {
        mockPermissionsService = {
            getPermissions: vi.fn(),
        };
        mockReq = {
            user: { id: 'user-123' } as any,
        };
        mockRes = {};
        nextFunction = vi.fn();
    });

    it('deve lançar AppError 401 (fallback) se o objeto req.user não existir', async () => {
        mockReq.user = undefined; // Desenvolvedor esqueceu de colocar o authMiddleware antes
        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['users:create']);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Usuário não autenticado.',
        });
    });

    it('deve chamar next() imediatamente e pular o banco se o array de permissões exigidas for vazio', async () => {
        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, []);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockPermissionsService.getPermissions).not.toHaveBeenCalled();
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve chamar next() permitindo o acesso se o usuário possuir o curinga de Super Admin (*)', async () => {
        mockPermissionsService.getPermissions.mockResolvedValue(['users:read', '*']); // Possui curinga
        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['users:create', 'departments:delete']);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(mockPermissionsService.getPermissions).toHaveBeenCalledWith('user-123');
        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('deve lançar AppError 403 se o usuário NÃO possuir TODAS as permissões exigidas', async () => {
        mockPermissionsService.getPermissions.mockResolvedValue(['users:create']); // Tem uma, mas falta a outra
        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['users:create', 'users:update']);

        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você não possui permissão para realizar esta ação.',
        });
        expect(nextFunction).not.toHaveBeenCalled();
    });

    it('deve chamar next() se o usuário possuir TODAS as permissões exigidas', async () => {
        mockPermissionsService.getPermissions.mockResolvedValue(['users:create', 'users:update', 'departments:read']);
        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['users:create', 'users:update']);

        await middleware(mockReq as Request, mockRes as Response, nextFunction);

        expect(nextFunction).toHaveBeenCalledOnce();
    });

    it('LGPD / Auditoria: deve registrar access.denied em caso de 403 removendo a query string da URL', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);

        mockPermissionsService.getPermissions.mockResolvedValue(['users:show']);

        const req = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: '/api/users?search=paciente@clinica.com&cpf=12345678900',
        } as unknown as Request;

        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['audit-logs:show'], auditLogsService);

        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
        });

        expect(auditLogsRepository.items).toHaveLength(1);
        expect(auditLogsRepository.items[0]).toMatchObject({
            actorId: 'user-123',
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'route',
            metadata: {
                method: 'GET',
                path: '/api/users',
                requiredPermissions: ['audit-logs:show'],
            },
        });
    });

    it('deve deduplicar auditoria de access.denied por 60s via Redis mantendo o 403 e operando fail-open se o Redis cair', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);
        mockPermissionsService.getPermissions.mockResolvedValue(['users:show']);

        const dedupeCache = {
            set: vi
                .fn()
                .mockResolvedValueOnce('OK') // 1ª tentativa: grava auditoria
                .mockResolvedValueOnce(null) // 2ª tentativa dentro de 60s: pula auditoria
                .mockRejectedValueOnce(new Error('Redis offline')), // 3ª tentativa: fail-open grava auditoria
        };

        const req = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: '/api/audit-logs?page=1',
        } as unknown as Request;

        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['audit-logs:show'], auditLogsService, dedupeCache);

        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });

        expect(dedupeCache.set).toHaveBeenCalledTimes(3);
        expect(auditLogsRepository.items).toHaveLength(2);
    });

    it('deve usar o padrão da rota (baseUrl + route.path) no dedupe/metadata e truncar paths sem route acima de 255 caracteres', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);
        mockPermissionsService.getPermissions.mockResolvedValue(['users:show']);

        const keysSeen = new Set<string>();
        const dedupeCache = {
            set: vi.fn(async (key: string) => {
                if (keysSeen.has(key)) return null;
                keysSeen.add(key);
                return 'OK' as const;
            }),
        };

        const middleware = ensureAuthorizedMiddleware(mockPermissionsService, ['users:delete'], auditLogsService, dedupeCache);

        const reqA = {
            user: { id: 'user-123' },
            method: 'DELETE',
            baseUrl: '/api/users',
            route: { path: '/:id' },
            originalUrl: '/api/users/id-invalido-aaa',
        } as unknown as Request;

        const reqB = {
            user: { id: 'user-123' },
            method: 'DELETE',
            baseUrl: '/api/users',
            route: { path: '/:id' },
            originalUrl: '/api/users/id-invalido-bbb',
        } as unknown as Request;

        await expect(middleware(reqA, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        await expect(middleware(reqB, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });

        expect(auditLogsRepository.items).toHaveLength(1);
        expect(auditLogsRepository.items[0].metadata).toMatchObject({
            method: 'DELETE',
            path: '/api/users/:id',
        });

        // Fallback sem req.route com URL gigante -> truncado em 255 caracteres
        const hugeReq = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: `/api/${'x'.repeat(1_000)}`,
        } as unknown as Request;

        await expect(middleware(hugeReq, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        expect(auditLogsRepository.items).toHaveLength(2);
        expect((auditLogsRepository.items[1].metadata as { path: string }).path).toHaveLength(255);
    });
});

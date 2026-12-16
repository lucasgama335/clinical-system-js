import { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { InMemoryAuditLogsRepository } from '@/modules/audit-logs/tests/repositories/in-memory-audit-logs.repository';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { ensureAuthorizedMiddleware } from '../ensure-authorized-middleware';

describe('[UNIT TEST]: Middleware - Ensure Authorized', () => {
    let mockPermissionsProvider: {
        getPermissions: Mock<(userId: string) => Promise<string[]>>;
    };
    let permissionsProvider: IUserPermissionsProvider;
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let nextSpy: Mock<(...args: unknown[]) => void>;
    let nextFunction: NextFunction;

    beforeEach(() => {
        mockPermissionsProvider = {
            getPermissions: vi.fn<(userId: string) => Promise<string[]>>(),
        };
        permissionsProvider = mockPermissionsProvider as unknown as IUserPermissionsProvider;
        mockReq = {
            user: { id: 'user-123' },
        };
        mockRes = {};
        nextSpy = vi.fn<(...args: unknown[]) => void>();
        nextFunction = nextSpy as unknown as NextFunction;
    });

    it('deve lançar AppError 401 (fallback) se o objeto req.user não existir', async () => {
        mockReq.user = undefined;
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['users:create']);
        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 401,
            message: 'Usuário não autenticado.',
        });
    });

    it('deve chamar next() imediatamente e pular o banco se o array de permissões exigidas for vazio', async () => {
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, []);
        await middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(mockPermissionsProvider.getPermissions).not.toHaveBeenCalled();
        expect(nextSpy).toHaveBeenCalledOnce();
    });

    it('deve chamar next() permitindo o acesso se o usuário possuir o curinga de Super Admin (*)', async () => {
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:read', '*']);
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['users:create', 'departments:delete']);
        await middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(mockPermissionsProvider.getPermissions).toHaveBeenCalledWith('user-123');
        expect(nextSpy).toHaveBeenCalledOnce();
    });

    it('deve lançar AppError 403 se o usuário NÃO possuir TODAS as permissões exigidas', async () => {
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:create']);
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['users:create', 'users:update']);
        await expect(middleware(mockReq as Request, mockRes as Response, nextFunction)).rejects.toMatchObject({
            statusCode: 403,
            message: 'Acesso negado. Você não possui permissão para realizar esta ação.',
        });
        expect(nextSpy).not.toHaveBeenCalled();
    });

    it('deve chamar next() se o usuário possuir TODAS as permissões exigidas', async () => {
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:create', 'users:update', 'departments:read']);
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['users:create', 'users:update']);
        await middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextSpy).toHaveBeenCalledOnce();
    });

    it('mode="any": deve liberar acesso quando o usuário possuir ao menos uma das permissões e negar com auditoria quando não possuir nenhuma', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);
        const middleware = ensureAuthorizedMiddleware(
            permissionsProvider,
            ['clinical-evolutions:show', 'clinical-evolutions:show-department', 'clinical-evolutions:show-all'],
            auditLogsService,
            undefined,
            'any',
        );

        mockPermissionsProvider.getPermissions.mockResolvedValueOnce(['clinical-evolutions:show-department']);
        await middleware(mockReq as Request, mockRes as Response, nextFunction);
        expect(nextSpy).toHaveBeenCalledOnce();

        mockPermissionsProvider.getPermissions.mockResolvedValueOnce(['patients:show']);
        const deniedReq = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: '/api/patients/123/evolutions',
        } as unknown as Request;
        await expect(middleware(deniedReq, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        expect(auditLogsRepository.items[0]?.metadata).toMatchObject({ matchMode: 'any' });
    });

    it('LGPD / Auditoria: deve registrar access.denied em caso de 403 removendo a query string da URL', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:show']);
        const req = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: '/api/users?search=paciente@clinica.com&cpf=12345678900',
        } as unknown as Request;
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['audit-logs:show'], auditLogsService);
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
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:show']);
        const dedupeCache = {
            set: vi.fn().mockResolvedValueOnce('OK').mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('Redis offline')),
        };
        const req = {
            user: { id: 'user-123' },
            method: 'GET',
            originalUrl: '/api/audit-logs?page=1',
        } as unknown as Request;
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['audit-logs:show'], auditLogsService, dedupeCache);
        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        await expect(middleware(req, mockRes as Response, nextFunction)).rejects.toMatchObject({ statusCode: 403 });
        expect(dedupeCache.set).toHaveBeenCalledTimes(3);
        expect(auditLogsRepository.items).toHaveLength(2);
    });

    it('deve usar o padrão da rota (baseUrl + route.path) no dedupe/metadata e truncar paths sem route acima de 255 caracteres', async () => {
        const auditLogsRepository = new InMemoryAuditLogsRepository();
        const auditLogsService = new AuditLogsService(auditLogsRepository);
        mockPermissionsProvider.getPermissions.mockResolvedValue(['users:show']);
        const keysSeen = new Set<string>();
        const dedupeCache = {
            set: vi.fn(async (key: string) => {
                if (keysSeen.has(key)) return null;
                keysSeen.add(key);
                return 'OK' as const;
            }),
        };
        const middleware = ensureAuthorizedMiddleware(permissionsProvider, ['users:delete'], auditLogsService, dedupeCache);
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

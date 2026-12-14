import { runWithRequestContext } from '@/common/http/request-context';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditLogsService } from '../audit-logs.service';
import { AuditLogRow } from '../repositories/audit-logs.repository';
import { AUDIT_ACTIONS } from '../types/audit-logs.types';
import { decodeAuditLogsCursor } from '../utils/audit-logs-cursor';
import { InMemoryAuditLogsRepository } from './repositories/in-memory-audit-logs.repository';

vi.mock('@/common/utils/logger', () => ({
    logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
    },
}));

vi.mock('@sentry/node', () => ({
    captureException: vi.fn(),
}));

describe('[UNIT TEST]: Módulo de Auditoria - Service', () => {
    let auditLogsRepository: InMemoryAuditLogsRepository;
    let auditLogsService: AuditLogsService;

    beforeEach(() => {
        vi.clearAllMocks();
        auditLogsRepository = new InMemoryAuditLogsRepository();
        auditLogsService = new AuditLogsService(auditLogsRepository);
    });

    it('deve enriquecer o evento automaticamente com requestId, ipAddress, userAgent e actorId do AsyncLocalStorage', async () => {
        await runWithRequestContext(
            {
                requestId: 'req-abc-123456',
                ipAddress: '198.51.100.42',
                userAgent: 'Vitest-Agent/1.0',
                actorId: 'actor-from-context',
            },
            async () => {
                await auditLogsService.record({
                    action: AUDIT_ACTIONS.USER_UPDATED,
                    entityType: 'user',
                    entityId: 'target-1',
                    subjectId: 'target-1',
                    metadata: { changedFields: ['firstName'] },
                });
            },
        );

        expect(auditLogsRepository.items).toHaveLength(1);
        expect(auditLogsRepository.items[0]).toMatchObject({
            actorId: 'actor-from-context',
            action: AUDIT_ACTIONS.USER_UPDATED,
            status: 'success',
            entityType: 'user',
            entityId: 'target-1',
            subjectId: 'target-1',
            ipAddress: '198.51.100.42',
            userAgent: 'Vitest-Agent/1.0',
            requestId: 'req-abc-123456',
            metadata: { changedFields: ['firstName'] },
        });
    });

    it('deve respeitar actorId explícito (inclusive null) sobre o valor do AsyncLocalStorage', async () => {
        await runWithRequestContext(
            {
                requestId: 'req-override-1',
                ipAddress: '127.0.0.1',
                userAgent: null,
                actorId: 'actor-from-context',
            },
            async () => {
                await auditLogsService.record({
                    actorId: 'explicit-actor',
                    action: AUDIT_ACTIONS.DEPARTMENT_CREATED,
                    entityType: 'department',
                    entityId: 'dept-1',
                });
                await auditLogsService.record({
                    actorId: null,
                    action: AUDIT_ACTIONS.USER_DELETED,
                    entityType: 'user',
                    entityId: 'user-1',
                });
            },
        );

        expect(auditLogsRepository.items[0].actorId).toBe('explicit-actor');
        expect(auditLogsRepository.items[1].actorId).toBeNull();
    });

    it('LGPD: deve redigir chaves sensíveis e PII em metadata e converter objeto vazio em null', async () => {
        await auditLogsService.record({
            action: AUDIT_ACTIONS.USER_UPDATED,
            entityType: 'user',
            entityId: 'user-1',
            metadata: {
                changedFields: ['email', 'phone'],
                email: 'paciente@clinica.com',
                phone: '79999998888',
                password: 'Secret123!',
                nested: { cpf: '12345678900', permissionCode: 'users:show' },
            },
        });

        await auditLogsService.record({
            action: AUDIT_ACTIONS.USER_DELETED,
            entityType: 'user',
            entityId: 'user-2',
            metadata: {},
        });

        expect(auditLogsRepository.items[0].metadata).toEqual({
            changedFields: ['email', 'phone'],
            email: '[REDACTED]',
            phone: '[REDACTED]',
            password: '[REDACTED]',
            nested: { cpf: '[REDACTED]', permissionCode: 'users:show' },
        });
        expect(auditLogsRepository.items[1].metadata).toBeNull();
    });

    it('record() deve propagar erro do repositório (para rollback de transação crítica)', async () => {
        vi.spyOn(auditLogsRepository, 'create').mockRejectedValueOnce(new Error('DB write failed'));

        await expect(
            auditLogsService.record({
                action: AUDIT_ACTIONS.AUTH_PASSWORD_RESET,
                entityType: 'user',
                entityId: 'user-1',
            }),
        ).rejects.toThrow('DB write failed');
    });

    it('recordBestEffort() deve capturar erro, logar e notificar o Sentry sem derrubar a requisição', async () => {
        const dbError = new Error('Audit insert timeout');
        vi.spyOn(auditLogsRepository, 'create').mockRejectedValueOnce(dbError);

        await expect(
            auditLogsService.recordBestEffort({
                action: AUDIT_ACTIONS.ACCESS_DENIED,
                status: 'failure',
                entityType: 'route',
            }),
        ).resolves.toBeUndefined();

        expect(logger.error).toHaveBeenCalled();
        expect(Sentry.captureException).toHaveBeenCalledWith(dbError, {
            tags: { component: 'audit-logs', action: AUDIT_ACTIONS.ACCESS_DENIED },
        });
    });

    it('list() deve aplicar filtros por prefixo em action e retornar metadados de cursor corretos', async () => {
        await auditLogsService.record({
            actorId: 'actor-1',
            action: AUDIT_ACTIONS.USER_CREATED,
            entityType: 'user',
            entityId: 'u-1',
            subjectId: 'u-1',
        });
        await auditLogsService.record({
            actorId: 'actor-2',
            action: AUDIT_ACTIONS.ACCESS_DENIED,
            status: 'failure',
            entityType: 'route',
        });

        const filtered = await auditLogsService.list(10, { status: 'failure', action: 'access.' });
        expect(filtered.logs).toHaveLength(1);
        expect(filtered.logs[0].action).toBe(AUDIT_ACTIONS.ACCESS_DENIED);
        expect(filtered.meta).toEqual({
            limit: 10,
            hasMore: false,
            nextCursor: null,
        });

        // Garante busca por prefixo (não substring solta)
        const nonPrefix = await auditLogsService.list(10, { status: 'failure', action: 'denied' });
        expect(nonPrefix.logs).toHaveLength(0);
    });

    it('list() deve paginar por cursor preservando microssegundos (createdAtRaw) e sem duplicar/perder linhas mesmo com createdAt idêntico', async () => {
        const sameTimestamp = new Date('2026-06-10T10:00:00.123Z');
        const olderTimestamp = new Date('2026-06-09T10:00:00.000Z');

        const first = (await auditLogsRepository.create({
            actorId: null,
            action: AUDIT_ACTIONS.USER_CREATED,
            status: 'success',
            entityType: 'user',
            entityId: null,
            subjectId: null,
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        })) as AuditLogRow;
        first.id = '00000000-0000-4000-8000-000000000001';
        first.createdAt = sameTimestamp;
        first.createdAtRaw = '2026-06-10 10:00:00.123456+00';

        const second = (await auditLogsRepository.create({
            actorId: null,
            action: AUDIT_ACTIONS.USER_UPDATED,
            status: 'success',
            entityType: 'user',
            entityId: null,
            subjectId: null,
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        })) as AuditLogRow;
        second.id = '00000000-0000-4000-8000-000000000002';
        second.createdAt = sameTimestamp;
        second.createdAtRaw = '2026-06-10 10:00:00.123789+00';

        const third = (await auditLogsRepository.create({
            actorId: null,
            action: AUDIT_ACTIONS.USER_DELETED,
            status: 'success',
            entityType: 'user',
            entityId: null,
            subjectId: null,
            metadata: null,
            ipAddress: null,
            userAgent: null,
            requestId: null,
        })) as AuditLogRow;
        third.id = '00000000-0000-4000-8000-000000000003';
        third.createdAt = olderTimestamp;
        third.createdAtRaw = '2026-06-09 10:00:00.000000+00';

        const page1 = await auditLogsService.list(2);
        expect(page1.logs.map((l) => l.id)).toEqual(['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001']);
        expect(page1.meta.hasMore).toBe(true);
        expect(page1.meta.nextCursor).toBeTypeOf('string');
        expect(decodeAuditLogsCursor(page1.meta.nextCursor!)?.createdAtRaw).toBe('2026-06-10 10:00:00.123456+00');

        const page2 = await auditLogsService.list(2, undefined, page1.meta.nextCursor!);
        expect(page2.logs.map((l) => l.id)).toEqual(['00000000-0000-4000-8000-000000000003']);
        expect(page2.meta).toEqual({
            limit: 2,
            hasMore: false,
            nextCursor: null,
        });
    });

    it('list() deve lançar AppError 400 quando receber cursor adulterado ou malformado', async () => {
        await expect(auditLogsService.list(20, undefined, 'cursor-adulterado')).rejects.toMatchObject({
            statusCode: 400,
            message: 'Cursor de paginação inválido.',
        });
    });
});

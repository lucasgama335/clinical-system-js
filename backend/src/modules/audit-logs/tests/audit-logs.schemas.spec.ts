import { describe, expect, it } from 'vitest';
import { auditLogsListQuerySchema } from '../schemas/audit-logs.schemas';
import { encodeAuditLogsCursor } from '../utils/audit-logs-cursor';

describe('[UNIT TEST]: Módulo de Auditoria - Schemas', () => {
    const validUuid = '123e4567-e89b-42d3-a456-426614174000';
    const validCursor = encodeAuditLogsCursor({
        createdAt: new Date('2026-06-01T12:00:00.000Z'),
        createdAtRaw: '2026-06-01 12:00:00.123456+00',
        id: validUuid,
    });

    it('deve aplicar limite padrão e aceitar cursor Base64URL (inclusive com microssegundos) e todos os filtros válidos', () => {
        const parsedDefault = auditLogsListQuerySchema.parse({});
        expect(parsedDefault).toEqual({ limit: 20 });

        const parsedFull = auditLogsListQuerySchema.parse({
            limit: '50',
            cursor: validCursor,
            actorId: validUuid,
            subjectId: validUuid,
            entityType: ' user ',
            entityId: validUuid,
            action: ' USER.Email_Changed ',
            status: 'failure',
            startDate: '2026-01-01T00:00:00.000Z',
            endDate: '2026-12-31T23:59:59.999Z',
        });

        expect(parsedFull.limit).toBe(50);
        expect(parsedFull.cursor).toBe(validCursor);
        expect(parsedFull.entityType).toBe('user');
        expect(parsedFull.action).toBe('user.email_changed');
        expect(parsedFull.status).toBe('failure');
        expect(parsedFull.startDate).toBeInstanceOf(Date);
        expect(parsedFull.endDate).toBeInstanceOf(Date);
    });

    it.each([
        { cursor: '' },
        { cursor: 'cursor-invalido' },
        { cursor: Buffer.from(JSON.stringify({ c: 'data-invalida', i: validUuid })).toString('base64url') },
        { cursor: Buffer.from(JSON.stringify({ c: '2026-06-01T12:00:00.000Z', i: 'nao-e-uuid' })).toString('base64url') },
        { cursor: 'a'.repeat(513) },
        { actorId: 'nao-e-uuid' },
        { subjectId: '123' },
        { entityId: 'invalido' },
        { status: 'pending' },
        { limit: 0 },
        { limit: 1.5 },
        { limit: 101 },
        { entityType: 'a'.repeat(61) },
        { action: 'a'.repeat(101) },
    ])('deve rejeitar cursor ou filtros inválidos (%o)', (input) => {
        expect(auditLogsListQuerySchema.safeParse(input).success).toBe(false);
    });
});

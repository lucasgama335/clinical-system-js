import { describe, expect, it } from 'vitest';
import { patientTimelineListQuerySchema } from '../timeline/patient-timeline.schemas';
import { decodePatientTimelineCursor, encodePatientTimelineCursor } from '../timeline/patient-timeline-cursor';

describe('[UNIT TEST]: Timeline do Prontuário - Cursor e Schemas', () => {
    const validUuid = '123e4567-e89b-42d3-a456-426614174000';
    const validCursor = encodePatientTimelineCursor({
        occurredAt: new Date('2026-12-15T12:00:00.123Z'),
        occurredAtRaw: '2026-12-15 12:00:00.123456+00',
        id: validUuid,
    });

    describe('[utils]: encodePatientTimelineCursor & decodePatientTimelineCursor', () => {
        it('deve codificar e decodificar preservando precisão textual de microssegundos (occurredAtRaw) e UUID', () => {
            const decoded = decodePatientTimelineCursor(validCursor);

            expect(decoded).not.toBeNull();
            expect(decoded?.id).toBe(validUuid);
            expect(decoded?.occurredAtRaw).toBe('2026-12-15 12:00:00.123456+00');
            expect(decoded?.occurredAt).toBeInstanceOf(Date);
            expect(decoded?.occurredAt.getTime()).toBe(new Date('2026-12-15 12:00:00.123456+00').getTime());
        });

        it('deve usar ISO string como fallback quando occurredAtRaw vier vazio na codificação', () => {
            const date = new Date('2026-12-15T15:30:00.000Z');
            const encoded = encodePatientTimelineCursor({
                occurredAt: date,
                occurredAtRaw: '',
                id: validUuid,
            });

            const decoded = decodePatientTimelineCursor(encoded);
            expect(decoded).toEqual({
                occurredAt: date,
                occurredAtRaw: '2026-12-15T15:30:00.000Z',
                id: validUuid,
            });
        });

        it.each([
            '',
            'cursor com espaco!',
            'a'.repeat(513),
            Buffer.from('nao-e-json').toString('base64url'),
            Buffer.from(JSON.stringify({ o: 'data-invalida', i: validUuid })).toString('base64url'),
            Buffer.from(JSON.stringify({ o: '2026-12-15T12:00:00.000Z', i: 'nao-e-uuid' })).toString('base64url'),
            Buffer.from(JSON.stringify({ c: '2026-12-15T12:00:00.000Z', i: validUuid })).toString('base64url'),
        ])('deve retornar null para cursor malformado ou adulterado (%s)', (invalidCursor) => {
            expect(decodePatientTimelineCursor(invalidCursor)).toBeNull();
        });
    });

    describe('[schema]: patientTimelineListQuerySchema', () => {
        it('deve aplicar limite padrão 20 e aceitar cursor, categoria e intervalo de datas válidos', () => {
            expect(patientTimelineListQuerySchema.parse({})).toEqual({ limit: 20 });

            const parsed = patientTimelineListQuerySchema.parse({
                limit: '50',
                cursor: validCursor,
                category: 'clinical',
                startDate: '2026-01-01T00:00:00.000Z',
                endDate: '2026-12-31T23:59:59.999Z',
            });

            expect(parsed.limit).toBe(50);
            expect(parsed.cursor).toBe(validCursor);
            expect(parsed.category).toBe('clinical');
            expect(parsed.startDate).toBeInstanceOf(Date);
            expect(parsed.endDate).toBeInstanceOf(Date);
        });

        it.each(['registration', 'appointment', 'clinical', 'document', 'financial', 'communication'] as const)('deve aceitar todas as categorias suportadas (%s)', (category) => {
            const parsed = patientTimelineListQuerySchema.safeParse({ category });
            expect(parsed.success).toBe(true);
        });

        it.each([
            { limit: 0 },
            { limit: -5 },
            { limit: 1.5 },
            { limit: 51 },
            { cursor: '' },
            { cursor: 'cursor-invalido' },
            { cursor: 'a'.repeat(513) },
            { category: 'unknown' },
            { startDate: 'data-invalida' },
        ])('deve rejeitar parâmetros fora do contrato ou limites seguros (%o)', (invalidInput) => {
            expect(patientTimelineListQuerySchema.safeParse(invalidInput).success).toBe(false);
        });
    });
});

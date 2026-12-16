import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzlePatientTimelineRepository } from '../repositories/patient-timeline.repository';
import { CreatePatientTimelineEventInput } from '../types/patient-timeline.types';

const VALID_PATIENT_UUID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_ACTOR_UUID = '660e8400-e29b-41d4-a716-446655440000';

/**
 * Extrai os nomes de colunas referenciadas em uma expressão Drizzle SQL (`and(...)`)
 * para validar o formato real do predicado WHERE sem acoplar a mocks internos do ORM.
 */
function collectReferencedColumns(node: unknown, out = new Set<string>()): Set<string> {
    if (!node || typeof node !== 'object') {
        return out;
    }

    if (Array.isArray(node)) {
        for (const item of node) {
            collectReferencedColumns(item, out);
        }
        return out;
    }

    const record = node as Record<string, unknown>;
    if (typeof record.name === 'string' && 'table' in record) {
        out.add(record.name);
    }

    if (Array.isArray(record.queryChunks)) {
        collectReferencedColumns(record.queryChunks, out);
    }

    return out;
}

describe('[UNIT TEST]: DrizzlePatientTimelineRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let repository: DrizzlePatientTimelineRepository;

    beforeEach(() => {
        selectMock = vi.fn();
        insertMock = vi.fn();

        const mockDb = {
            select: selectMock,
            insert: insertMock,
        } as unknown as DatabaseType;

        repository = new DrizzlePatientTimelineRepository(mockDb);
    });

    describe('[method]: #create', () => {
        it('deve inserir com snapshot de actorName no banco principal ou na transação quando tx for informado', async () => {
            const now = new Date('2026-12-15T15:00:00.000Z');
            const payload: CreatePatientTimelineEventInput = {
                patientId: VALID_PATIENT_UUID,
                actorId: VALID_ACTOR_UUID,
                actorName: 'Maria Silva',
                category: 'registration',
                visibility: 'administrative',
                action: 'patient.created',
                title: 'Cadastro do paciente realizado',
                summary: 'Ficha aberta com atendimento particular.',
                entityType: 'patient',
                entityId: VALID_PATIENT_UUID,
                metadata: { coverageType: 'particular' },
                occurredAt: now,
            };
            const createdRow = { id: 'event-1', ...payload, createdAt: now };

            const returningMock = vi.fn().mockResolvedValueOnce([createdRow]);
            const valuesMock = vi.fn(() => ({ returning: returningMock }));
            insertMock.mockReturnValueOnce({ values: valuesMock });

            const created = await repository.create(payload);
            expect(insertMock).toHaveBeenCalledOnce();
            expect(valuesMock).toHaveBeenCalledWith(payload);
            expect(created).toEqual(createdRow);

            const txReturning = vi.fn().mockResolvedValueOnce([createdRow]);
            const txValues = vi.fn(() => ({ returning: txReturning }));
            const txInsert = vi.fn(() => ({ values: txValues }));
            const fakeTx = { insert: txInsert } as unknown as TransactionClient;

            const createdInTx = await repository.create(payload, fakeTx);
            expect(txInsert).toHaveBeenCalledOnce();
            expect(insertMock).toHaveBeenCalledTimes(1);
            expect(createdInTx).toEqual(createdRow);
        });
    });

    describe('[method]: #findManyByPatient', () => {
        it.each(['', 'nao-e-uuid', 'patient-123'])(
            'SEGURANÇA (anti-22P02): deve retornar lista vazia sem consultar o PostgreSQL para patientId malformado (%s)',
            async (invalidId) => {
                const result = await repository.findManyByPatient(invalidId, ['administrative'], 20);

                expect(result).toEqual({ events: [], hasMore: false });
                expect(selectMock).not.toHaveBeenCalled();
            },
        );

        it('SEGURANÇA (fail-closed): deve retornar lista vazia sem consultar o banco quando allowedVisibilities estiver vazio', async () => {
            const result = await repository.findManyByPatient(VALID_PATIENT_UUID, [], 20);

            expect(result).toEqual({ events: [], hasMore: false });
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('PERFORMANCE (Index Scan): deve omitir predicado de visibility quando todas as visibilidades são permitidas e incluí-lo quando restrito a administrative', async () => {
            const setupQueryMock = () => {
                const limitMock = vi.fn().mockResolvedValueOnce([]);
                const orderByMock = vi.fn(() => ({ limit: limitMock }));
                const whereMock = vi.fn((_where?: unknown) => ({ orderBy: orderByMock }));
                const leftJoinMock = vi.fn(() => ({ where: whereMock }));
                const fromMock = vi.fn(() => ({ leftJoin: leftJoinMock }));
                selectMock.mockReturnValueOnce({ from: fromMock });
                return whereMock;
            };

            // Perfil clínico: todas as visibilidades permitidas -> sem filtro de `visibility` no WHERE
            const clinicalWhereMock = setupQueryMock();
            await repository.findManyByPatient(VALID_PATIENT_UUID, ['administrative', 'clinical'], 20, {
                category: 'clinical',
            });

            const clinicalColumns = collectReferencedColumns(clinicalWhereMock.mock.calls[0]?.[0]);
            expect(clinicalColumns.has('patient_id')).toBe(true);
            expect(clinicalColumns.has('category')).toBe(true);
            expect(clinicalColumns.has('visibility')).toBe(false);

            // Perfil administrativo: apenas `administrative` -> inclui `visibility` no WHERE
            const adminWhereMock = setupQueryMock();
            await repository.findManyByPatient(VALID_PATIENT_UUID, ['administrative'], 20);

            const adminColumns = collectReferencedColumns(adminWhereMock.mock.calls[0]?.[0]);
            expect(adminColumns.has('patient_id')).toBe(true);
            expect(adminColumns.has('visibility')).toBe(true);
        });

        it('deve consultar com limit + 1, priorizar nome ativo do LEFT JOIN, preservar snapshot actorName quando usuário foi removido e retornar null para eventos de sistema', async () => {
            const occurredAt1 = new Date('2026-12-15T15:00:00.000Z');
            const occurredAt2 = new Date('2026-12-15T14:00:00.000Z');
            const occurredAt3 = new Date('2026-12-15T13:00:00.000Z');
            const occurredAt4 = new Date('2026-12-15T12:00:00.000Z');

            const rawRows = [
                {
                    id: 'evt-1',
                    patientId: VALID_PATIENT_UUID,
                    actorId: VALID_ACTOR_UUID,
                    actorName: 'Maria Antiga',
                    category: 'registration',
                    visibility: 'administrative',
                    action: 'patient.updated',
                    title: 'Dados cadastrais atualizados',
                    summary: 'Campos atualizados: Cidade.',
                    entityType: 'patient',
                    entityId: VALID_PATIENT_UUID,
                    metadata: { changedFields: ['city'] },
                    occurredAt: occurredAt1,
                    createdAt: occurredAt1,
                    occurredAtRaw: '2026-12-15 15:00:00.123456+00',
                    actorFirstName: 'Maria',
                    actorLastName: 'Silva',
                },
                {
                    id: 'evt-2',
                    patientId: VALID_PATIENT_UUID,
                    actorId: null,
                    actorName: 'Dr. Carlos Mendes',
                    category: 'clinical',
                    visibility: 'clinical',
                    action: 'evolution.recorded',
                    title: 'Evolução registrada',
                    summary: null,
                    entityType: 'evolution',
                    entityId: null,
                    metadata: null,
                    occurredAt: occurredAt2,
                    createdAt: occurredAt2,
                    occurredAtRaw: '2026-12-15 14:00:00.000000+00',
                    actorFirstName: null,
                    actorLastName: null,
                },
                {
                    id: 'evt-3',
                    patientId: VALID_PATIENT_UUID,
                    actorId: null,
                    actorName: null,
                    category: 'appointment',
                    visibility: 'administrative',
                    action: 'appointment.auto_cancelled',
                    title: 'Agendamento expirado',
                    summary: null,
                    entityType: 'appointment',
                    entityId: null,
                    metadata: null,
                    occurredAt: occurredAt3,
                    createdAt: occurredAt3,
                    occurredAtRaw: '2026-12-15 13:00:00.000000+00',
                    actorFirstName: null,
                    actorLastName: null,
                },
                // 4ª linha extra indica hasMore = true quando limit = 3
                {
                    id: 'evt-4',
                    patientId: VALID_PATIENT_UUID,
                    actorId: null,
                    actorName: null,
                    category: 'registration',
                    visibility: 'administrative',
                    action: 'patient.created',
                    title: 'Cadastro do paciente realizado',
                    summary: null,
                    entityType: 'patient',
                    entityId: VALID_PATIENT_UUID,
                    metadata: null,
                    occurredAt: occurredAt4,
                    createdAt: occurredAt4,
                    occurredAtRaw: '2026-12-15 12:00:00.000000+00',
                    actorFirstName: null,
                    actorLastName: null,
                },
            ];

            const limitMock = vi.fn().mockResolvedValueOnce(rawRows);
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const whereMock = vi.fn(() => ({ orderBy: orderByMock }));
            const leftJoinMock = vi.fn(() => ({ where: whereMock }));
            const fromMock = vi.fn(() => ({ leftJoin: leftJoinMock }));
            selectMock.mockReturnValueOnce({ from: fromMock });

            const result = await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                ['administrative', 'clinical'],
                3,
                {
                    startDate: new Date('2026-01-01T00:00:00.000Z'),
                    endDate: new Date('2026-12-31T23:59:59.999Z'),
                },
                {
                    occurredAt: occurredAt1,
                    occurredAtRaw: '2026-12-15 15:00:00.123456+00',
                    id: 'evt-0',
                },
            );

            expect(limitMock).toHaveBeenCalledWith(4);
            expect(result.hasMore).toBe(true);
            expect(result.events).toHaveLength(3);
            expect(result.events[0]).toMatchObject({
                id: 'evt-1',
                occurredAtRaw: '2026-12-15 15:00:00.123456+00',
                actor: { id: VALID_ACTOR_UUID, name: 'Maria Silva' },
            });
            // Usuário excluído (ON DELETE SET NULL) preserva o snapshot histórico do nome
            expect(result.events[1]).toMatchObject({
                id: 'evt-2',
                actor: { id: null, name: 'Dr. Carlos Mendes' },
            });
            // Evento automático de sistema permanece com actor: null
            expect(result.events[2]).toMatchObject({
                id: 'evt-3',
                actor: null,
            });
            expect(result.events[0]).not.toHaveProperty('actorFirstName');
            expect(result.events[0]).not.toHaveProperty('actorLastName');
            expect(result.events[0]).not.toHaveProperty('actorName');
        });

        it('POLÍTICA CLÍNICA: não deve fazer LEFT JOIN em grants (anti-produto cartesiano) e deve omitir join de evoluções quando scope=none sem grants', async () => {
            const limitMock = vi.fn().mockResolvedValueOnce([]);
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const whereMock = vi.fn((_where?: unknown) => ({ orderBy: orderByMock }));
            const secondLeftJoinMock = vi.fn(() => ({ where: whereMock }));
            const firstLeftJoinMock = vi.fn(() => ({ leftJoin: secondLeftJoinMock, where: whereMock }));
            const fromMock = vi.fn(() => ({ leftJoin: firstLeftJoinMock }));
            selectMock.mockReturnValueOnce({ from: fromMock });

            await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                ['administrative', 'clinical'],
                20,
                undefined,
                undefined,
                {
                    canViewGeneralClinical: false,
                    evolutionScope: 'none',
                    actorId: VALID_ACTOR_UUID,
                    departmentIds: [],
                    grantedAuthorIds: [],
                    grantedDepartmentIds: [],
                },
            );

            // Apenas users LEFT JOIN; nenhum join em patient_clinical_evolutions ou grants
            expect(firstLeftJoinMock).toHaveBeenCalledOnce();
            expect(secondLeftJoinMock).not.toHaveBeenCalled();

            const cols = collectReferencedColumns(whereMock.mock.calls[0]?.[0]);
            expect(cols.has('patient_id')).toBe(true);
            expect(cols.has('visibility')).toBe(true);
        });

        it('POLÍTICA CLÍNICA: com scope=department + grants deve juntar patient_clinical_evolutions (sem grants) e filtrar por author_id/department_id', async () => {
            const limitMock = vi.fn().mockResolvedValueOnce([]);
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const whereMock = vi.fn((_where?: unknown) => ({ orderBy: orderByMock }));
            const secondLeftJoinMock = vi.fn((_table?: unknown) => ({ where: whereMock }));
            const firstLeftJoinMock = vi.fn((_table?: unknown) => ({ leftJoin: secondLeftJoinMock, where: whereMock }));
            const fromMock = vi.fn(() => ({ leftJoin: firstLeftJoinMock }));
            selectMock.mockReturnValueOnce({ from: fromMock });

            await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                ['administrative', 'clinical'],
                20,
                undefined,
                undefined,
                {
                    canViewGeneralClinical: true,
                    evolutionScope: 'department',
                    actorId: VALID_ACTOR_UUID,
                    departmentIds: ['770e8400-e29b-41d4-a716-446655440001'],
                    grantedAuthorIds: ['880e8400-e29b-41d4-a716-446655440002'],
                    grantedDepartmentIds: ['990e8400-e29b-41d4-a716-446655440003'],
                },
            );

            expect(firstLeftJoinMock).toHaveBeenCalledOnce();
            expect(secondLeftJoinMock).toHaveBeenCalledOnce();
            expect(secondLeftJoinMock.mock.calls[0]?.[0]).toMatchObject({});

            const whereCols = collectReferencedColumns(whereMock.mock.calls[0]?.[0]);
            expect(whereCols.has('author_id')).toBe(true);
            expect(whereCols.has('department_id')).toBe(true);
            expect(whereCols.has('entity_type')).toBe(true);
            expect(whereCols.has('grantee_user_id')).toBe(false);
        });
    });
});

import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzlePatientClinicalEvolutionsRepository } from '../clinical-evolutions/patient-clinical-evolutions.repository';
import {
    CreatePatientClinicalEvolutionPersistenceInput,
    PatientClinicalEvolutionRecord,
} from '../clinical-evolutions/patient-clinical-evolutions.types';

const VALID_PATIENT_UUID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_EVOLUTION_UUID = '660e8400-e29b-41d4-a716-446655440001';
const VALID_ACTOR_UUID = '770e8400-e29b-41d4-a716-446655440002';
const VALID_DEPT_UUID = '880e8400-e29b-41d4-a716-446655440003';
const GRANTED_AUTHOR_UUID = '990e8400-e29b-41d4-a716-446655440004';
const GRANTED_DEPT_UUID = 'aa0e8400-e29b-41d4-a716-446655440005';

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

function makeEvolutionRecord(overrides: Partial<PatientClinicalEvolutionRecord> = {}): PatientClinicalEvolutionRecord {
    const now = new Date('2026-12-16T10:00:00.000Z');
    return {
        id: VALID_EVOLUTION_UUID,
        patientId: VALID_PATIENT_UUID,
        authorId: VALID_ACTOR_UUID,
        authorName: 'Ana Cardoso',
        departmentId: VALID_DEPT_UUID,
        departmentName: 'Cardiologia',
        consultationType: 'consultation',
        occurredAt: now,
        chiefComplaint: 'Dor torácica',
        subjective: 'Relata desconforto leve.',
        objective: 'PA 120x80 mmHg.',
        assessment: 'Condição estável.',
        plan: 'Manter seguimento ambulatorial.',
        diagnoses: [{ code: 'R07.4', description: 'Dor torácica', isPrimary: true }],
        vitalSigns: null,
        updatedById: null,
        updatedByName: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

describe('[UNIT TEST]: DrizzlePatientClinicalEvolutionsRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let updateMock: ReturnType<typeof vi.fn>;
    let deleteMock: ReturnType<typeof vi.fn>;
    let transactionMock: ReturnType<typeof vi.fn>;
    let repository: DrizzlePatientClinicalEvolutionsRepository;

    beforeEach(() => {
        selectMock = vi.fn();
        insertMock = vi.fn();
        updateMock = vi.fn();
        deleteMock = vi.fn();
        transactionMock = vi.fn();

        const mockDb = {
            select: selectMock,
            insert: insertMock,
            update: updateMock,
            delete: deleteMock,
            transaction: transactionMock,
        } as unknown as DatabaseType;

        repository = new DrizzlePatientClinicalEvolutionsRepository(mockDb);
    });

    describe('[security]: guardas anti-22P02 para UUIDs inválidos', () => {
        it('não deve consultar PostgreSQL com IDs malformados', async () => {
            const fakeTx = { select: vi.fn() } as unknown as TransactionClient;

            expect(
                await repository.findManyByPatient('nao-uuid', { actorId: VALID_ACTOR_UUID, scope: 'all', departmentIds: [] }, 20),
            ).toEqual({ evolutions: [], hasMore: false });
            expect(await repository.findByIdAndPatientId('nao-uuid', VALID_PATIENT_UUID)).toBeNull();
            expect(await repository.findByIdAndPatientId(VALID_EVOLUTION_UUID, 'nao-uuid')).toBeNull();
            expect(await repository.findByIdAndPatientIdForUpdate('nao-uuid', VALID_PATIENT_UUID, fakeTx)).toBeNull();
            expect(await repository.update('nao-uuid', VALID_PATIENT_UUID, { plan: 'Teste', updatedById: VALID_ACTOR_UUID, updatedByName: 'Ana' })).toBeNull();
            expect(await repository.delete(VALID_EVOLUTION_UUID, 'nao-uuid')).toBe(false);

            expect(selectMock).not.toHaveBeenCalled();
            expect(fakeTx.select).not.toHaveBeenCalled();
            expect(updateMock).not.toHaveBeenCalled();
            expect(deleteMock).not.toHaveBeenCalled();
        });
    });

    describe('[method]: #findManyByPatient', () => {
        const setupListMock = (rows: unknown[] = []) => {
            const limitMock = vi.fn().mockResolvedValueOnce(rows);
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const whereMock = vi.fn((_where?: unknown) => ({ orderBy: orderByMock }));
            const leftJoin3 = vi.fn(() => ({ where: whereMock }));
            const leftJoin2 = vi.fn(() => ({ leftJoin: leftJoin3 }));
            const leftJoin1 = vi.fn(() => ({ leftJoin: leftJoin2 }));
            const fromMock = vi.fn(() => ({ leftJoin: leftJoin1 }));
            selectMock.mockReturnValueOnce({ from: fromMock });
            return { whereMock, limitMock };
        };

        it('deve falhar fechado quando scope=none e filters.onlyMine=true sem consultar o banco', async () => {
            const res = await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                { actorId: VALID_ACTOR_UUID, scope: 'none', departmentIds: [], grantedAuthorIds: [GRANTED_AUTHOR_UUID] },
                20,
                { onlyMine: true },
            );

            expect(res).toEqual({ evolutions: [], hasMore: false });
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve aplicar scope=none com e sem grants, own, department e all com paginação por cursor', async () => {
            // scope='none' sem grants (sql`false` não referência author_id/department_id)
            const { whereMock: noneWhere } = setupListMock();
            await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                { actorId: VALID_ACTOR_UUID, scope: 'none', departmentIds: [] },
                10,
            );
            const noneCols = collectReferencedColumns(noneWhere.mock.calls[0]?.[0]);
            expect(noneCols.has('author_id')).toBe(false);
            expect(noneCols.has('department_id')).toBe(false);

            // scope='none' com grants de autor e departamento -> inclui ambas colunas
            const { whereMock: grantWhere } = setupListMock();
            await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                {
                    actorId: VALID_ACTOR_UUID,
                    scope: 'none',
                    departmentIds: [],
                    grantedAuthorIds: [GRANTED_AUTHOR_UUID],
                    grantedDepartmentIds: [GRANTED_DEPT_UUID],
                },
                10,
            );
            const grantCols = collectReferencedColumns(grantWhere.mock.calls[0]?.[0]);
            expect(grantCols.has('author_id')).toBe(true);
            expect(grantCols.has('department_id')).toBe(true);

            // scope='department' -> inclui author_id e department_id
            const { whereMock: deptWhere } = setupListMock();
            await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                { actorId: VALID_ACTOR_UUID, scope: 'department', departmentIds: [VALID_DEPT_UUID] },
                10,
            );
            const deptCols = collectReferencedColumns(deptWhere.mock.calls[0]?.[0]);
            expect(deptCols.has('author_id')).toBe(true);
            expect(deptCols.has('department_id')).toBe(true);

            // scope='all' + cursor + hasMore=true (limit=1 com 2 rows)
            const ev1 = makeEvolutionRecord({ id: '11111111-1111-4111-8111-111111111111' });
            const ev2 = makeEvolutionRecord({ id: '22222222-2222-4222-8222-222222222222' });
            const { whereMock: allWhere, limitMock: allLimit } = setupListMock([
                {
                    evolution: ev1,
                    occurredAtRaw: '2026-12-16 10:00:00.123456+00',
                    authorFirstName: 'Ana',
                    authorLastName: 'Cardoso',
                    editorFirstName: null,
                    editorLastName: null,
                    liveDepartmentName: 'Cardiologia Executiva',
                },
                {
                    evolution: ev2,
                    occurredAtRaw: '2026-12-16 09:00:00.000000+00',
                    authorFirstName: null,
                    authorLastName: null,
                    editorFirstName: null,
                    editorLastName: null,
                    liveDepartmentName: null,
                },
            ]);

            const paged = await repository.findManyByPatient(
                VALID_PATIENT_UUID,
                { actorId: VALID_ACTOR_UUID, scope: 'all', departmentIds: [] },
                1,
                undefined,
                {
                    occurredAt: new Date('2026-12-16T11:00:00.000Z'),
                    occurredAtRaw: '2026-12-16 11:00:00.000000+00',
                    id: VALID_EVOLUTION_UUID,
                },
            );

            expect(allLimit).toHaveBeenCalledWith(2);
            const allCols = collectReferencedColumns(allWhere.mock.calls[0]?.[0]);
            expect(allCols.has('occurred_at')).toBe(true);
            expect(paged.hasMore).toBe(true);
            expect(paged.evolutions).toHaveLength(1);
            expect(paged.evolutions[0].department).toEqual({ id: VALID_DEPT_UUID, name: 'Cardiologia Executiva' });
            expect(paged.evolutions[0].occurredAtRaw).toBe('2026-12-16 10:00:00.123456+00');
        });
    });

    describe('[method]: #findByIdAndPatientIdForUpdate, #create, #update, #delete, #transaction', () => {
        it('findByIdAndPatientIdForUpdate deve aplicar SELECT ... FOR UPDATE na transação', async () => {
            const record = makeEvolutionRecord();
            const forMock = vi.fn().mockResolvedValueOnce([record]);
            const whereMock = vi.fn(() => ({ for: forMock }));
            const fromMock = vi.fn(() => ({ where: whereMock }));
            const txSelect = vi.fn(() => ({ from: fromMock }));
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            const result = await repository.findByIdAndPatientIdForUpdate(VALID_EVOLUTION_UUID, VALID_PATIENT_UUID, fakeTx);
            expect(forMock).toHaveBeenCalledWith('update');
            expect(result).toEqual(record);
        });

        it('create deve inserir usando db ou tx informado', async () => {
            const record = makeEvolutionRecord();
            const payload: CreatePatientClinicalEvolutionPersistenceInput = {
                patientId: VALID_PATIENT_UUID,
                authorId: VALID_ACTOR_UUID,
                authorName: 'Ana Cardoso',
                departmentId: VALID_DEPT_UUID,
                departmentName: 'Cardiologia',
                consultationType: 'consultation',
                occurredAt: record.occurredAt,
                chiefComplaint: record.chiefComplaint,
                subjective: record.subjective,
                objective: record.objective,
                assessment: record.assessment,
                plan: record.plan,
                diagnoses: record.diagnoses,
                vitalSigns: null,
                updatedById: null,
                updatedByName: null,
            };

            const returningMock = vi.fn().mockResolvedValueOnce([record]);
            const valuesMock = vi.fn(() => ({ returning: returningMock }));
            insertMock.mockReturnValueOnce({ values: valuesMock });

            expect(await repository.create(payload)).toEqual(record);
            expect(valuesMock).toHaveBeenCalledWith(payload);

            const txReturning = vi.fn().mockResolvedValueOnce([record]);
            const txValues = vi.fn(() => ({ returning: txReturning }));
            const txInsert = vi.fn(() => ({ values: txValues }));
            const fakeTx = { insert: txInsert } as unknown as TransactionClient;

            expect(await repository.create(payload, fakeTx)).toEqual(record);
            expect(txInsert).toHaveBeenCalledOnce();
        });

        it('update deve atualizar updatedAt via expressão SQL monotônica (não Date JS) em db ou tx', async () => {
            const updatedRecord = makeEvolutionRecord({ plan: 'Plano revisado.' });
            const returningMock = vi.fn().mockResolvedValueOnce([updatedRecord]);
            const whereMock = vi.fn(() => ({ returning: returningMock }));
            const setMock = vi.fn((_values?: Record<string, unknown>) => ({ where: whereMock }));
            updateMock.mockReturnValueOnce({ set: setMock });

            const res = await repository.update(VALID_EVOLUTION_UUID, VALID_PATIENT_UUID, {
                plan: 'Plano revisado.',
                updatedById: VALID_ACTOR_UUID,
                updatedByName: 'Ana Cardoso',
            });
            expect(res).toEqual(updatedRecord);
            const setArg = setMock.mock.calls[0]?.[0];
            expect(setArg?.plan).toBe('Plano revisado.');
            expect(setArg?.updatedAt).toBeDefined();
            expect(setArg?.updatedAt).not.toBeInstanceOf(Date);
        });

        it('delete e transaction devem executar com tx e delegar db.transaction', async () => {
            const txReturning = vi.fn().mockResolvedValueOnce([{ id: VALID_EVOLUTION_UUID }]);
            const txWhere = vi.fn(() => ({ returning: txReturning }));
            const txDelete = vi.fn(() => ({ where: txWhere }));
            const fakeTx = { delete: txDelete } as unknown as TransactionClient;

            expect(await repository.delete(VALID_EVOLUTION_UUID, VALID_PATIENT_UUID, fakeTx)).toBe(true);
            expect(deleteMock).not.toHaveBeenCalled();

            transactionMock.mockImplementationOnce(async (cb: (tx: TransactionClient) => Promise<string>) => cb(fakeTx));
            expect(await repository.transaction(async () => 'committed')).toBe('committed');
        });
    });
});

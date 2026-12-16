import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzlePatientClinicalProfileRepository } from '../clinical-profile/patient-clinical-profile.repository';
import { PatientClinicalProfileRecord, UpsertPatientClinicalProfilePersistenceInput } from '../clinical-profile/patient-clinical-profile.types';

const VALID_PATIENT_UUID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_ACTOR_UUID = '660e8400-e29b-41d4-a716-446655440000';

function makePersistencePayload(): UpsertPatientClinicalProfilePersistenceInput {
    return {
        patientId: VALID_PATIENT_UUID,
        bloodType: 'O+',
        hasKnownAllergies: false,
        allergies: [],
        clinicalAlerts: null,
        chronicConditions: [],
        continuousMedications: [],
        pastSurgeries: [],
        familyHistory: null,
        smokingStatus: 'never',
        alcoholUse: 'none',
        physicalActivity: 'active',
        generalClinicalNotes: null,
        updatedById: VALID_ACTOR_UUID,
        updatedByName: 'Helena Antiga',
    };
}

function makeStoredRecord(): PatientClinicalProfileRecord {
    const now = new Date('2026-12-15T15:00:00.000Z');
    return {
        id: '770e8400-e29b-41d4-a716-446655440000',
        ...makePersistencePayload(),
        createdAt: now,
        updatedAt: now,
    };
}

describe('[UNIT TEST]: DrizzlePatientClinicalProfileRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let updateMock: ReturnType<typeof vi.fn>;
    let transactionMock: ReturnType<typeof vi.fn>;
    let repository: DrizzlePatientClinicalProfileRepository;

    beforeEach(() => {
        selectMock = vi.fn();
        insertMock = vi.fn();
        updateMock = vi.fn();
        transactionMock = vi.fn();

        const mockDb = {
            select: selectMock,
            insert: insertMock,
            update: updateMock,
            transaction: transactionMock,
        } as unknown as DatabaseType;

        repository = new DrizzlePatientClinicalProfileRepository(mockDb);
    });

    describe('[method]: #findByPatientId', () => {
        it.each(['', 'nao-e-uuid', 'patient-123'])('SEGURANÇA (anti-22P02): deve retornar null sem consultar o PostgreSQL para patientId malformado (%s)', async (invalidId) => {
            const result = await repository.findByPatientId(invalidId);

            expect(result).toBeNull();
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve priorizar nome ativo do LEFT JOIN, preservar snapshot updatedByName quando usuário foi removido e retornar null se inexistente', async () => {
            const record = makeStoredRecord();

            // Usuário ativo -> prioriza nome vivo do LEFT JOIN
            const whereMock = vi.fn().mockResolvedValueOnce([
                {
                    profile: record,
                    actorFirstName: 'Helena',
                    actorLastName: 'Ferreira',
                },
            ]);
            selectMock.mockReturnValueOnce({
                from: vi.fn(() => ({ leftJoin: vi.fn(() => ({ where: whereMock })) })),
            });

            const found = await repository.findByPatientId(VALID_PATIENT_UUID);
            expect(found).toEqual({
                profile: record,
                updatedByName: 'Helena Ferreira',
            });

            // Usuário excluído (ON DELETE SET NULL) -> preserva snapshot histórico `updatedByName`
            const whereRemovedActor = vi.fn().mockResolvedValueOnce([
                {
                    profile: { ...record, updatedById: null, updatedByName: 'Dr. Carlos Mendes' },
                    actorFirstName: null,
                    actorLastName: null,
                },
            ]);
            selectMock.mockReturnValueOnce({
                from: vi.fn(() => ({ leftJoin: vi.fn(() => ({ where: whereRemovedActor })) })),
            });

            const foundWithSnapshot = await repository.findByPatientId(VALID_PATIENT_UUID);
            expect(foundWithSnapshot?.updatedByName).toBe('Dr. Carlos Mendes');

            // Registro sem autor e sem snapshot
            const whereNoAuthor = vi.fn().mockResolvedValueOnce([
                {
                    profile: { ...record, updatedById: null, updatedByName: null },
                    actorFirstName: null,
                    actorLastName: null,
                },
            ]);
            selectMock.mockReturnValueOnce({
                from: vi.fn(() => ({ leftJoin: vi.fn(() => ({ where: whereNoAuthor })) })),
            });

            expect((await repository.findByPatientId(VALID_PATIENT_UUID))?.updatedByName).toBeNull();

            // Perfil inexistente
            const whereEmpty = vi.fn().mockResolvedValueOnce([]);
            selectMock.mockReturnValueOnce({
                from: vi.fn(() => ({ leftJoin: vi.fn(() => ({ where: whereEmpty })) })),
            });

            expect(await repository.findByPatientId(VALID_PATIENT_UUID)).toBeNull();
        });
    });

    describe('[method]: #findByPatientIdForUpdate', () => {
        it('deve retornar null sem consultar o banco para UUID inválido e aplicar .for("update") na transação', async () => {
            const txSelect = vi.fn();
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            expect(await repository.findByPatientIdForUpdate('invalido', fakeTx)).toBeNull();
            expect(txSelect).not.toHaveBeenCalled();

            const record = makeStoredRecord();
            const forMock = vi.fn().mockResolvedValueOnce([record]);
            const whereMock = vi.fn(() => ({ for: forMock }));
            const fromMock = vi.fn(() => ({ where: whereMock }));
            txSelect.mockReturnValueOnce({ from: fromMock });

            const locked = await repository.findByPatientIdForUpdate(VALID_PATIENT_UUID, fakeTx);
            expect(forMock).toHaveBeenCalledWith('update');
            expect(locked).toEqual(record);
        });
    });

    describe('[method]: #create & #update & #transaction', () => {
        it('create: deve inserir com updatedByName no banco principal ou na transação quando tx for informado', async () => {
            const payload = makePersistencePayload();
            const createdRow = makeStoredRecord();

            const returningMock = vi.fn().mockResolvedValueOnce([createdRow]);
            const valuesMock = vi.fn((_values?: unknown) => ({ returning: returningMock }));
            insertMock.mockReturnValueOnce({ values: valuesMock });

            const created = await repository.create(payload);
            expect(valuesMock).toHaveBeenCalledWith(payload);
            expect(created).toEqual(createdRow);

            const txReturning = vi.fn().mockResolvedValueOnce([createdRow]);
            const txValues = vi.fn((_values?: unknown) => ({ returning: txReturning }));
            const txInsert = vi.fn(() => ({ values: txValues }));
            const fakeTx = { insert: txInsert } as unknown as TransactionClient;

            const createdInTx = await repository.create(payload, fakeTx);
            expect(txInsert).toHaveBeenCalledOnce();
            expect(createdInTx).toEqual(createdRow);
        });

        it('update: deve barrar UUID inválido, atualizar updatedAt e retornar registro atualizado ou null', async () => {
            const { patientId: _pid, ...updateData } = makePersistencePayload();

            expect(await repository.update('nao-e-uuid', updateData)).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();

            const updatedRow = makeStoredRecord();
            const returningMock = vi.fn().mockResolvedValueOnce([updatedRow]);
            const whereMock = vi.fn(() => ({ returning: returningMock }));
            const setMock = vi.fn((_values?: Record<string, unknown>) => ({ where: whereMock }));
            updateMock.mockReturnValueOnce({ set: setMock });

            const updated = await repository.update(VALID_PATIENT_UUID, updateData);
            expect(updated).toEqual(updatedRow);
            expect(setMock.mock.calls[0]?.[0]).toMatchObject(updateData);
            expect(setMock.mock.calls[0]?.[0]?.updatedAt).toBeDefined();
        });

        it('transaction: deve delegar execução para db.transaction', async () => {
            const fakeTx = {} as TransactionClient;
            transactionMock.mockImplementationOnce(async (cb: (tx: TransactionClient) => Promise<string>) => cb(fakeTx));

            const result = await repository.transaction(async () => 'ok');
            expect(transactionMock).toHaveBeenCalledOnce();
            expect(result).toBe('ok');
        });
    });
});

import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzlePatientsRepository } from '../registration/patients.repository';
import { makeCreatePatientPersistence } from './factories/patients.factory';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
const UPPER_UUID = '550E8400-E29B-41D4-A716-446655440000';

describe('[UNIT TEST]: DrizzlePatientsRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let updateMock: ReturnType<typeof vi.fn>;
    let deleteMock: ReturnType<typeof vi.fn>;
    let transactionMock: ReturnType<typeof vi.fn>;
    let repository: DrizzlePatientsRepository;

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

        repository = new DrizzlePatientsRepository(mockDb);
    });

    describe('[method]: #findById', () => {
        it.each(['', 'not-a-uuid', 'patient-123', '550e8400-e29b-41d4-a716-44665544000z'])(
            'SEGURANÇA (anti-22P02): deve retornar null para ID malformado (%s) sem consultar o PostgreSQL',
            async (invalidId) => {
                const result = await repository.findById(invalidId);

                expect(result).toBeNull();
                expect(selectMock).not.toHaveBeenCalled();
            },
        );

        it('deve consultar o banco e retornar o paciente quando o UUID for válido', async () => {
            const fakePatient = { id: VALID_UUID, fullName: 'Maria Clara Souza' };
            const whereMock = vi.fn().mockResolvedValueOnce([fakePatient]);
            const fromMock = vi.fn(() => ({ where: whereMock }));
            selectMock.mockReturnValueOnce({ from: fromMock });

            const result = await repository.findById(VALID_UUID);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(result).toEqual(fakePatient);
        });

        it('deve aceitar UUID em maiúsculas e retornar null quando nenhum registro for encontrado', async () => {
            const whereMock = vi.fn().mockResolvedValueOnce([]);
            const fromMock = vi.fn(() => ({ where: whereMock }));
            selectMock.mockReturnValueOnce({ from: fromMock });

            const result = await repository.findById(UPPER_UUID);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(result).toBeNull();
        });
    });

    describe('[method]: #findByIdForUpdate', () => {
        it('SEGURANÇA (anti-22P02): deve retornar null sem consultar a transação para UUID malformado', async () => {
            const txSelect = vi.fn();
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            const result = await repository.findByIdForUpdate('id-invalido', fakeTx);

            expect(result).toBeNull();
            expect(txSelect).not.toHaveBeenCalled();
        });

        it('deve consultar com lock pessimista FOR UPDATE na transação e retornar o paciente ou null', async () => {
            const fakePatient = { id: VALID_UUID, fullName: 'Maria Clara Souza' };
            const forMock = vi.fn().mockResolvedValueOnce([fakePatient]).mockResolvedValueOnce([]);
            const whereMock = vi.fn(() => ({ for: forMock }));
            const fromMock = vi.fn(() => ({ where: whereMock }));
            const txSelect = vi.fn(() => ({ from: fromMock }));
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            const found = await repository.findByIdForUpdate(VALID_UUID, fakeTx);
            expect(found).toEqual(fakePatient);
            expect(forMock).toHaveBeenCalledWith('update');

            const notFound = await repository.findByIdForUpdate(UPPER_UUID, fakeTx);
            expect(notFound).toBeNull();
            expect(txSelect).toHaveBeenCalledTimes(2);
        });
    });

    describe('[method]: #findMany', () => {
        it('PERFORMANCE: não deve disparar o segundo SELECT quando total for 0 ou offset >= total', async () => {
            const emptyCountWhere = vi.fn().mockResolvedValueOnce([{ count: 0 }]);
            selectMock.mockReturnValueOnce({ from: vi.fn(() => ({ where: emptyCountWhere })) });

            const emptyResult = await repository.findMany(1, 20);
            expect(emptyResult).toEqual({ patients: [], total: 0 });
            expect(selectMock).toHaveBeenCalledTimes(1);

            const beyondOffsetWhere = vi.fn().mockResolvedValueOnce([{ count: 5 }]);
            selectMock.mockReturnValueOnce({ from: vi.fn(() => ({ where: beyondOffsetWhere })) });

            const beyondResult = await repository.findMany(2, 20);
            expect(beyondResult).toEqual({ patients: [], total: 5 });
            expect(selectMock).toHaveBeenCalledTimes(2);
        });

        it.each([
            { label: 'CPF completo de 11 dígitos (B-tree)', search: '529.982.247-25' },
            { label: 'busca numérica parcial (trigramas cpf/phone)', search: '(79) 99568' },
            { label: 'busca textual pura (trigramas de nome/email/convênio)', search: 'Maria Clara' },
            { label: 'busca mista com dígitos (ex: texto + 3+ números)', search: 'Maria 529' },
        ])('deve executar COUNT e busca paginada com limit/offset para $label', async ({ search }) => {
            const fakeListItem = {
                id: VALID_UUID,
                fullName: 'Maria Clara Souza',
                cpf: '52998224725',
            };

            const countWhere = vi.fn().mockResolvedValueOnce([{ count: 25 }]);
            const offsetMock = vi.fn().mockResolvedValueOnce([fakeListItem]);
            const limitMock = vi.fn(() => ({ offset: offsetMock }));
            const orderByMock = vi.fn(() => ({ limit: limitMock }));
            const itemsWhere = vi.fn(() => ({ orderBy: orderByMock }));

            selectMock.mockReturnValueOnce({ from: vi.fn(() => ({ where: countWhere })) }).mockReturnValueOnce({ from: vi.fn(() => ({ where: itemsWhere })) });

            const result = await repository.findMany(2, 10, {
                search,
                coverageType: 'particular',
                startDate: new Date('2026-01-01T00:00:00.000Z'),
                endDate: new Date('2026-12-31T23:59:59.999Z'),
            });

            expect(selectMock).toHaveBeenCalledTimes(2);
            expect(limitMock).toHaveBeenCalledWith(10);
            expect(offsetMock).toHaveBeenCalledWith(10);
            expect(result).toEqual({
                patients: [fakeListItem],
                total: 25,
            });
            selectMock.mockClear();
        });
    });

    describe('[method]: #create', () => {
        it('deve inserir no banco principal por padrão ou na transação quando tx for informado', async () => {
            const payload = makeCreatePatientPersistence();
            const createdRow = { id: VALID_UUID, ...payload };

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

    describe('[method]: #update', () => {
        it('SEGURANÇA (anti-22P02): deve retornar null sem consultar o banco para UUID malformado', async () => {
            const result = await repository.update('id-invalido', { city: 'Estância' });

            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve atualizar usando db ou tx e retornar o registro atualizado ou null', async () => {
            const updatedRow = { id: VALID_UUID, city: 'Aracaju' };
            const returningMock = vi.fn().mockResolvedValueOnce([updatedRow]);
            const whereMock = vi.fn(() => ({ returning: returningMock }));
            const setMock = vi.fn(() => ({ where: whereMock }));
            updateMock.mockReturnValueOnce({ set: setMock });

            const result = await repository.update(VALID_UUID, { city: 'Aracaju' });
            expect(result).toEqual(updatedRow);
            expect(setMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    city: 'Aracaju',
                    updatedAt: expect.anything(),
                }),
            );

            const txReturning = vi.fn().mockResolvedValueOnce([]);
            const txWhere = vi.fn(() => ({ returning: txReturning }));
            const txSet = vi.fn(() => ({ where: txWhere }));
            const txUpdate = vi.fn(() => ({ set: txSet }));
            const fakeTx = { update: txUpdate } as unknown as TransactionClient;

            const notFoundInTx = await repository.update(VALID_UUID, { city: 'Aracaju' }, fakeTx);
            expect(txUpdate).toHaveBeenCalledOnce();
            expect(notFoundInTx).toBeNull();
        });
    });

    describe('[method]: #updateAvatar', () => {
        const VALID_ACTOR_ID = '11111111-1111-4111-8111-111111111111';
        const VALID_UPLOAD_ID = '22222222-2222-4222-8222-222222222222';

        it.each([
            { id: 'nao-e-uuid', avatarUploadId: VALID_UPLOAD_ID, actorId: VALID_ACTOR_ID },
            { id: VALID_UUID, avatarUploadId: 'nao-e-uuid', actorId: VALID_ACTOR_ID },
            { id: VALID_UUID, avatarUploadId: '   ', actorId: VALID_ACTOR_ID },
            { id: VALID_UUID, avatarUploadId: VALID_UPLOAD_ID, actorId: 'nao-e-uuid' },
        ])('SEGURANÇA (anti-22P02): deve retornar null sem consultar o banco para IDs inválidos ($id, $avatarUploadId, $actorId)', async ({ id, avatarUploadId, actorId }) => {
            const result = await repository.updateAvatar(id, avatarUploadId, actorId);

            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve atualizar avatarUploadId, updatedById e updatedAt usando db principal ou transação', async () => {
            const updatedRow = { id: VALID_UUID, avatarUploadId: VALID_UPLOAD_ID, updatedById: VALID_ACTOR_ID };
            const returning = vi.fn().mockResolvedValueOnce([updatedRow]);
            const where = vi.fn(() => ({ returning }));
            const set = vi.fn(() => ({ where }));
            updateMock.mockReturnValueOnce({ set });

            const result = await repository.updateAvatar(VALID_UUID, VALID_UPLOAD_ID, VALID_ACTOR_ID);
            expect(result).toEqual(updatedRow);
            expect(set).toHaveBeenCalledWith(
                expect.objectContaining({
                    avatarUploadId: VALID_UPLOAD_ID,
                    updatedById: VALID_ACTOR_ID,
                    updatedAt: expect.anything(),
                }),
            );

            const txReturningEmpty = vi.fn().mockResolvedValueOnce([]);
            const txWhere = vi.fn(() => ({ returning: txReturningEmpty }));
            const txSet = vi.fn(() => ({ where: txWhere }));
            const txUpdate = vi.fn(() => ({ set: txSet }));
            const fakeTx = { update: txUpdate } as unknown as TransactionClient;

            expect(await repository.updateAvatar(VALID_UUID, null, VALID_ACTOR_ID, fakeTx)).toBeNull();
            expect(txUpdate).toHaveBeenCalledOnce();
            expect(txSet).toHaveBeenCalledWith(
                expect.objectContaining({
                    avatarUploadId: null,
                    updatedById: VALID_ACTOR_ID,
                    updatedAt: expect.anything(),
                }),
            );
        });
    });

    describe('[method]: #hasClinicalRecords', () => {
        it('SEGURANÇA (anti-22P02): deve retornar false sem consultar o banco para UUID malformado', async () => {
            expect(await repository.hasClinicalRecords('nao-e-uuid')).toBe(false);
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve retornar true quando existir perfil clínico ou evolução clínica, e false quando ambos inexistirem (com db ou tx)', async () => {
            const limitProfile = vi.fn().mockResolvedValueOnce([{ id: 'profile-1' }]);
            const whereProfile = vi.fn(() => ({ limit: limitProfile }));
            const fromProfile = vi.fn(() => ({ where: whereProfile }));
            selectMock.mockReturnValueOnce({ from: fromProfile });

            expect(await repository.hasClinicalRecords(VALID_UUID)).toBe(true);
            expect(selectMock).toHaveBeenCalledTimes(1);

            const txSelect = vi.fn();
            const limitTx1 = vi.fn().mockResolvedValueOnce([]);
            const limitTx2 = vi.fn().mockResolvedValueOnce([{ id: 'evolution-1' }]);
            txSelect
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitTx1 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitTx2 })) })) });
            const fakeTx = { select: txSelect } as unknown as TransactionClient;

            expect(await repository.hasClinicalRecords(VALID_UUID, fakeTx)).toBe(true);
            expect(txSelect).toHaveBeenCalledTimes(2);

            const limitEmpty1 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty2 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty3 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty4 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty5 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty6 = vi.fn().mockResolvedValueOnce([]);
            const limitEmpty7 = vi.fn().mockResolvedValueOnce([]);
            selectMock
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty1 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty2 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty3 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty4 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty5 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty6 })) })) })
                .mockReturnValueOnce({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitEmpty7 })) })) });

            expect(await repository.hasClinicalRecords(VALID_UUID)).toBe(false);
        });
    });

    describe('[method]: #delete', () => {
        it('SEGURANÇA (anti-22P02): deve retornar false sem consultar o banco para UUID malformado', async () => {
            const result = await repository.delete('nao-e-uuid');

            expect(result).toBe(false);
            expect(deleteMock).not.toHaveBeenCalled();
        });

        it('deve retornar true quando a linha for removida e false quando não existir (inclusive com tx)', async () => {
            const returningDeleted = vi.fn().mockResolvedValueOnce([{ id: VALID_UUID }]);
            const whereDeleted = vi.fn(() => ({ returning: returningDeleted }));
            deleteMock.mockReturnValueOnce({ where: whereDeleted });

            expect(await repository.delete(VALID_UUID)).toBe(true);

            const txReturningEmpty = vi.fn().mockResolvedValueOnce([]);
            const txWhereEmpty = vi.fn(() => ({ returning: txReturningEmpty }));
            const txDelete = vi.fn(() => ({ where: txWhereEmpty }));
            const fakeTx = { delete: txDelete } as unknown as TransactionClient;

            expect(await repository.delete(VALID_UUID, fakeTx)).toBe(false);
            expect(txDelete).toHaveBeenCalledOnce();
        });
    });

    describe('[method]: #transaction', () => {
        it('deve delegar a execução do callback para db.transaction', async () => {
            const fakeTx = {} as TransactionClient;
            transactionMock.mockImplementationOnce(async (cb: (tx: TransactionClient) => Promise<string>) => cb(fakeTx));

            const result = await repository.transaction(async (tx) => {
                expect(tx).toBe(fakeTx);
                return 'committed';
            });

            expect(transactionMock).toHaveBeenCalledOnce();
            expect(result).toBe('committed');
        });
    });
});

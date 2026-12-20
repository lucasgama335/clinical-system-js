import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzleUploadsRepository } from '../repositories/uploads.repository';
import { ACTOR_UUID, makeUploadRecord, PATIENT_UUID, UPLOAD_UUID } from './factories/uploads.factory';

const INVALID_IDS = ['', 'not-a-uuid', '550e8400-e29b-41d4-a716-44665544000z', '123'];

function makeSelectChain<TRows>(rows: TRows[]) {
    const limit = vi.fn().mockResolvedValue(rows);
    const orderBy = vi.fn(() => ({ limit }));
    const where = vi.fn(() => ({ orderBy, limit }));
    const from = vi.fn(() => ({ where }));
    return { select: vi.fn(() => ({ from })), from, where, orderBy, limit };
}

function makeUpdateChain<TRows>(rows: TRows[]) {
    const returning = vi.fn().mockResolvedValue(rows);
    const where = vi.fn(() => ({ returning }));
    const set = vi.fn(() => ({ where }));
    const update = vi.fn(() => ({ set }));
    return { update, set, where, returning };
}

describe('[UNIT TEST]: DrizzleUploadsRepository', () => {
    let selectMock: ReturnType<typeof vi.fn>;
    let insertMock: ReturnType<typeof vi.fn>;
    let updateMock: ReturnType<typeof vi.fn>;
    let deleteMock: ReturnType<typeof vi.fn>;
    let repository: DrizzleUploadsRepository;

    beforeEach(() => {
        selectMock = vi.fn();
        insertMock = vi.fn();
        updateMock = vi.fn();
        deleteMock = vi.fn();

        const mockDb = {
            select: selectMock,
            insert: insertMock,
            update: updateMock,
            delete: deleteMock,
        } as unknown as DatabaseType;

        repository = new DrizzleUploadsRepository(mockDb);
    });

    describe('[method]: #create', () => {
        it('deve inserir registro pendente e retornar a linha criada', async () => {
            const input = {
                purpose: 'user_avatar' as const,
                storageDriver: 'local' as const,
                storageKey: 'user_avatar/2026/12/key.png',
                originalFilename: 'avatar.png',
                mimeType: 'image/png',
                sizeBytes: 123,
                uploadedById: ACTOR_UUID,
                expiresAt: new Date('2026-12-31T10:00:00.000Z'),
            };
            const created = makeUploadRecord({ ...input });
            const returning = vi.fn().mockResolvedValueOnce([created]);
            const values = vi.fn(() => ({ returning }));
            insertMock.mockReturnValueOnce({ values });

            const result = await repository.create(input);

            expect(insertMock).toHaveBeenCalledOnce();
            expect(values).toHaveBeenCalledWith({ ...input, status: 'pending' });
            expect(result).toEqual(created);
        });

        it('deve usar executor transacional quando tx for informado', async () => {
            const created = makeUploadRecord();
            const txReturning = vi.fn().mockResolvedValueOnce([created]);
            const txValues = vi.fn(() => ({ returning: txReturning }));
            const txInsert = vi.fn(() => ({ values: txValues }));
            const tx = { insert: txInsert } as unknown as TransactionClient;

            const result = await repository.create(
                {
                    purpose: 'user_avatar',
                    storageDriver: 'local',
                    storageKey: 'key.png',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes: 10,
                    uploadedById: ACTOR_UUID,
                    expiresAt: new Date(),
                },
                tx,
            );

            expect(txInsert).toHaveBeenCalledOnce();
            expect(insertMock).not.toHaveBeenCalled();
            expect(result).toEqual(created);
        });

        it('deve lançar erro quando insert não retornar linha', async () => {
            const returning = vi.fn().mockResolvedValueOnce([]);
            insertMock.mockReturnValueOnce({ values: vi.fn(() => ({ returning })) });

            await expect(
                repository.create({
                    purpose: 'user_avatar',
                    storageDriver: 'local',
                    storageKey: 'key.png',
                    originalFilename: 'avatar.png',
                    mimeType: 'image/png',
                    sizeBytes: 10,
                    uploadedById: ACTOR_UUID,
                    expiresAt: new Date(),
                }),
            ).rejects.toThrow('Falha ao persistir registro de upload.');
        });
    });

    describe('[method]: #findById', () => {
        it.each(INVALID_IDS)('SEGURANÇA (anti-22P02): retorna null sem consultar banco para ID %s', async (invalidId) => {
            const result = await repository.findById(invalidId);
            expect(result).toBeNull();
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve consultar com limit 1 e retornar registro ou null', async () => {
            const record = makeUploadRecord();
            const chain = makeSelectChain([record]);
            selectMock.mockReturnValueOnce({ from: chain.from });

            const found = await repository.findById(UPLOAD_UUID);
            expect(chain.limit).toHaveBeenCalledWith(1);
            expect(found).toEqual(record);

            const emptyChain = makeSelectChain([]);
            selectMock.mockReturnValueOnce({ from: emptyChain.from });
            const notFound = await repository.findById(UPLOAD_UUID);
            expect(notFound).toBeNull();
        });

        it('deve consultar via transação quando tx for informado', async () => {
            const record = makeUploadRecord();
            const chain = makeSelectChain([record]);
            const txSelect = vi.fn(() => ({ from: chain.from }));
            const tx = { select: txSelect } as unknown as TransactionClient;

            const found = await repository.findById(UPLOAD_UUID, tx);
            expect(txSelect).toHaveBeenCalledOnce();
            expect(selectMock).not.toHaveBeenCalled();
            expect(found).toEqual(record);
        });
    });

    describe('[method]: #markReady', () => {
        const params = {
            uploadId: UPLOAD_UUID,
            actorId: ACTOR_UUID,
            storageKey: 'user_avatar/2026/12/new.webp',
            mimeType: 'image/webp',
            sizeBytes: 456,
            sha256: 'abc123',
            expiresAt: new Date('2026-12-31T12:00:00.000Z'),
        };

        it.each([
            { ...params, uploadId: 'invalido' },
            { ...params, actorId: 'invalido' },
        ])('SEGURANÇA (anti-22P02): retorna null sem update quando UUID malformado', async (invalidParams) => {
            const result = await repository.markReady(invalidParams);
            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve atualizar para ready com metadados processados e usar now informado', async () => {
            const now = new Date('2026-12-20T10:00:00.000Z');
            const updated = makeUploadRecord({
                status: 'ready',
                storageKey: params.storageKey,
                mimeType: params.mimeType,
                sizeBytes: params.sizeBytes,
                sha256: params.sha256,
                expiresAt: params.expiresAt,
            });
            const chain = makeUpdateChain([updated]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.markReady({ ...params, now });

            expect(chain.set).toHaveBeenCalledWith({
                status: 'ready',
                storageKey: params.storageKey,
                mimeType: params.mimeType,
                sizeBytes: params.sizeBytes,
                sha256: params.sha256,
                expiresAt: params.expiresAt,
                updatedAt: now,
            });
            expect(chain.where).toHaveBeenCalledOnce();
            expect(result).toEqual(updated);
        });

        it('deve retornar null quando nenhuma linha pendente válida for atualizada', async () => {
            const chain = makeUpdateChain([]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.markReady(params);

            expect(result).toBeNull();
            expect(chain.set).toHaveBeenCalledWith(expect.objectContaining({ updatedAt: expect.any(Date) }));
        });
    });

    describe('[method]: #markPendingDeleted', () => {
        it.each([
            { uploadId: 'invalido', actorId: ACTOR_UUID },
            { uploadId: UPLOAD_UUID, actorId: 'invalido' },
        ])('SEGURANÇA (anti-22P02): retorna null sem update para UUID malformado', async (params) => {
            const result = await repository.markPendingDeleted(params);
            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve marcar como deleted retornando referência de storage', async () => {
            const now = new Date('2026-12-20T11:00:00.000Z');
            const ref = { id: UPLOAD_UUID, storageDriver: 'local' as const, storageKey: 'key.png' };
            const chain = makeUpdateChain([ref]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.markPendingDeleted({ uploadId: UPLOAD_UUID, actorId: ACTOR_UUID, now });

            expect(chain.set).toHaveBeenCalledWith({
                status: 'deleted',
                deletedAt: now,
                expiresAt: null,
                updatedAt: now,
            });
            expect(result).toEqual(ref);
        });

        it('deve retornar null quando nenhum registro pendente for atualizado', async () => {
            const chain = makeUpdateChain([]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.markPendingDeleted({ uploadId: UPLOAD_UUID, actorId: ACTOR_UUID });

            expect(result).toBeNull();
        });
    });

    describe('[method]: #claim', () => {
        const params = {
            uploadId: UPLOAD_UUID,
            actorId: ACTOR_UUID,
            expectedPurpose: 'patient_avatar' as const,
            ownerEntityType: 'patient' as const,
            ownerEntityId: PATIENT_UUID,
        };

        it.each([
            { ...params, uploadId: 'invalido' },
            { ...params, actorId: 'invalido' },
            { ...params, ownerEntityId: 'invalido' },
        ])('SEGURANÇA (anti-22P02): retorna null sem update para UUID malformado', async (invalidParams) => {
            const result = await repository.claim(invalidParams);
            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve atualizar para claimed vinculando entidade proprietária', async () => {
            const claimed = makeUploadRecord({
                status: 'claimed',
                purpose: 'patient_avatar',
                ownerEntityType: 'patient',
                ownerEntityId: PATIENT_UUID,
                expiresAt: null,
                claimedAt: new Date(),
            });
            const chain = makeUpdateChain([claimed]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.claim(params);

            expect(chain.set).toHaveBeenCalledWith({
                status: 'claimed',
                ownerEntityType: 'patient',
                ownerEntityId: PATIENT_UUID,
                claimedAt: expect.any(Date),
                expiresAt: null,
                updatedAt: expect.any(Date),
            });
            expect(result).toEqual(claimed);
        });

        it('deve retornar null quando o upload não estiver elegível', async () => {
            const chain = makeUpdateChain([]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            expect(await repository.claim(params)).toBeNull();
        });
    });

    describe('[method]: #release', () => {
        const params = {
            uploadId: UPLOAD_UUID,
            expectedOwnerEntityType: 'user' as const,
            expectedOwnerEntityId: ACTOR_UUID,
        };

        it.each([
            { ...params, uploadId: 'invalido' },
            { ...params, expectedOwnerEntityId: 'invalido' },
        ])('SEGURANÇA (anti-22P02): retorna null sem update para UUID malformado', async (invalidParams) => {
            const result = await repository.release(invalidParams);
            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve marcar upload claimed como deleted e retornar referência', async () => {
            const ref = { id: UPLOAD_UUID, storageDriver: 'local' as const, storageKey: 'key.png' };
            const chain = makeUpdateChain([ref]);
            updateMock.mockReturnValueOnce({ set: chain.set });

            const result = await repository.release(params);

            expect(chain.set).toHaveBeenCalledWith({
                status: 'deleted',
                deletedAt: expect.any(Date),
                expiresAt: null,
                updatedAt: expect.any(Date),
            });
            expect(result).toEqual(ref);
        });
    });

    describe('[method]: #markExpiredAsDeleted', () => {
        it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
            'deve rejeitar limite inválido %s sem consultar banco',
            async (limit) => {
                await expect(repository.markExpiredAsDeleted(new Date(), limit)).rejects.toThrow('Limite do lote de expiração inválido.');
                expect(selectMock).not.toHaveBeenCalled();
                expect(updateMock).not.toHaveBeenCalled();
            },
        );

        it('deve retornar array vazio sem update quando não houver expirados', async () => {
            const chain = makeSelectChain([]);
            selectMock.mockReturnValueOnce({ from: chain.from });

            const result = await repository.markExpiredAsDeleted(new Date(), 50);

            expect(chain.limit).toHaveBeenCalledWith(50);
            expect(chain.orderBy).toHaveBeenCalledOnce();
            expect(updateMock).not.toHaveBeenCalled();
            expect(result).toEqual([]);
        });

        it('deve selecionar expirados em lote e atualizá-los para deleted retornando refs', async () => {
            const now = new Date('2026-12-20T12:00:00.000Z');
            const selectChain = makeSelectChain([{ id: UPLOAD_UUID }, { id: PATIENT_UUID }]);
            selectMock.mockReturnValueOnce({ from: selectChain.from });
            const refs = [
                { id: UPLOAD_UUID, storageDriver: 'local' as const, storageKey: 'a.png' },
                { id: PATIENT_UUID, storageDriver: 's3' as const, storageKey: 'b.png' },
            ];
            const updateChain = makeUpdateChain(refs);
            updateMock.mockReturnValueOnce({ set: updateChain.set });

            const result = await repository.markExpiredAsDeleted(now, 100);

            expect(selectChain.limit).toHaveBeenCalledWith(100);
            expect(updateChain.set).toHaveBeenCalledWith({
                status: 'deleted',
                deletedAt: now,
                expiresAt: null,
                updatedAt: now,
            });
            expect(result).toEqual(refs);
        });
    });

    describe('[method]: #findDeletedForPurge', () => {
        it.each([0, -1, 2.5, Number.NaN])('deve rejeitar limite inválido %s sem consultar banco', async (limit) => {
            await expect(repository.findDeletedForPurge(new Date(), limit)).rejects.toThrow('Limite do lote de limpeza inválido.');
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve buscar registros deleted antes da data com ordenação e limite', async () => {
            const refs = [{ id: UPLOAD_UUID, storageDriver: 'local' as const, storageKey: 'a.png' }];
            const chain = makeSelectChain(refs);
            selectMock.mockReturnValueOnce({ from: chain.from });
            const deletedBefore = new Date('2026-12-01T00:00:00.000Z');

            const result = await repository.findDeletedForPurge(deletedBefore, 25);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(chain.orderBy).toHaveBeenCalledOnce();
            expect(chain.limit).toHaveBeenCalledWith(25);
            expect(result).toEqual(refs);
        });
    });

    describe('[method]: #deletePurgedById', () => {
        it.each(INVALID_IDS)('SEGURANÇA (anti-22P02): retorna false sem delete para ID %s', async (invalidId) => {
            const result = await repository.deletePurgedById(invalidId);
            expect(result).toBe(false);
            expect(deleteMock).not.toHaveBeenCalled();
        });

        it('deve retornar true quando deletar e false quando nenhuma linha for afetada', async () => {
            const returning = vi.fn().mockResolvedValueOnce([{ id: UPLOAD_UUID }]);
            const where = vi.fn(() => ({ returning }));
            deleteMock.mockReturnValueOnce({ where });

            expect(await repository.deletePurgedById(UPLOAD_UUID)).toBe(true);

            const emptyReturning = vi.fn().mockResolvedValueOnce([]);
            const emptyWhere = vi.fn(() => ({ returning: emptyReturning }));
            deleteMock.mockReturnValueOnce({ where: emptyWhere });

            expect(await repository.deletePurgedById(UPLOAD_UUID)).toBe(false);
        });

        it('deve delegar ao executor transacional quando tx for informado', async () => {
            const returning = vi.fn().mockResolvedValueOnce([{ id: UPLOAD_UUID }]);
            const txDelete = vi.fn(() => ({ where: vi.fn(() => ({ returning })) }));
            const tx = { delete: txDelete } as unknown as TransactionClient;

            const result = await repository.deletePurgedById(UPLOAD_UUID, tx);

            expect(result).toBe(true);
            expect(txDelete).toHaveBeenCalledOnce();
            expect(deleteMock).not.toHaveBeenCalled();
        });
    });
});

import { DatabaseType, TransactionClient } from '@/database';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrizzleUsersRepository } from '../repositories/users.repository';
import { User } from '../types/users.types';

describe('[UNIT TEST]: DrizzleUsersRepository', () => {
    let whereMock: ReturnType<typeof vi.fn<() => Promise<unknown[]>>>;
    let fromMock: ReturnType<typeof vi.fn>;
    let selectMock: ReturnType<typeof vi.fn>;
    let repository: DrizzleUsersRepository;

    beforeEach(() => {
        whereMock = vi.fn<() => Promise<unknown[]>>().mockResolvedValue([]);
        fromMock = vi.fn(() => ({ where: whereMock }));
        selectMock = vi.fn(() => ({ from: fromMock }));

        const mockDb = {
            select: selectMock,
        } as unknown as DatabaseType;

        repository = new DrizzleUsersRepository(mockDb);
    });

    describe('[method]: #findById', () => {
        it.each(['', 'not-a-uuid', 'user-12345', '550e8400-e29b-41d4-a716-44665544000z', '123'])(
            'deve retornar null para ID malformado (%s) sem disparar consulta SQL ao PostgreSQL',
            async (invalidId) => {
                const result = await repository.findById(invalidId);

                expect(result).toBeNull();
                expect(selectMock).not.toHaveBeenCalled();
            },
        );

        it('deve consultar o banco e retornar o usuário quando o ID for um UUID válido encontrado', async () => {
            const validId = '550e8400-e29b-41d4-a716-446655440000';
            const fakeUser: User = {
                id: validId,
                firstName: 'Ana',
                lastName: 'Silva',
                phone: null,
                birthDate: null,
                avatarUploadId: null,
                professionalCouncilDocumentUploadId: null,
                professionalCouncilType: null,
                professionalCouncilState: null,
                professionalCouncilNumber: null,
                professionalRqe: null,
                email: 'ana@vertice.dev',
                passwordHash: 'hashed',
                isEmailConfirmed: true,
                isSuperUser: false,
                isActive: true,
                defaultDashboard: 'professional',
                totpSecret: null,
                isTwoFactorEnabled: false,
                tokensRevokedAt: null,
                createdAt: new Date(),
                updatedAt: new Date(),
                lastLoginAt: null,
            };
            whereMock.mockResolvedValueOnce([fakeUser]);

            const result = await repository.findById(validId);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(result).toEqual(fakeUser);
        });

        it('deve aceitar UUID em maiúsculas e retornar null quando nenhum registro for encontrado', async () => {
            const upperUuid = '550E8400-E29B-41D4-A716-446655440000';
            whereMock.mockResolvedValueOnce([]);

            const result = await repository.findById(upperUuid);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(result).toBeNull();
        });
    });

    describe('[method]: #getAuthSecurityState', () => {
        it('deve retornar null para UUID malformado sem consultar o banco', async () => {
            const result = await repository.getAuthSecurityState('nao-e-uuid');

            expect(result).toBeNull();
            expect(selectMock).not.toHaveBeenCalled();
        });

        it('deve retornar isActive, tokensRevokedAt e isEmailConfirmed em uma única consulta SQL', async () => {
            const validId = '550e8400-e29b-41d4-a716-446655440000';
            const revokedAt = new Date('2026-05-01T00:00:00.000Z');
            whereMock.mockResolvedValueOnce([
                {
                    isActive: true,
                    tokensRevokedAt: revokedAt,
                    isEmailConfirmed: false,
                },
            ]);

            const result = await repository.getAuthSecurityState(validId);

            expect(selectMock).toHaveBeenCalledOnce();
            expect(result).toEqual({
                isActive: true,
                tokensRevokedAt: revokedAt,
                isEmailConfirmed: false,
            });
        });
    });

    describe('[method]: #setTokensRevokedAt', () => {
        function collectSqlText(node: unknown, out: string[] = []): string[] {
            if (typeof node === 'string') {
                out.push(node);
                return out;
            }
            if (!node || typeof node !== 'object') {
                return out;
            }
            if (Array.isArray(node)) {
                for (const item of node) {
                    collectSqlText(item, out);
                }
                return out;
            }
            const record = node as Record<string, unknown>;
            if (typeof record.name === 'string' && 'table' in record) {
                out.push(record.name);
            }
            if (typeof record.value === 'string') {
                out.push(record.value);
            } else if (Array.isArray(record.value)) {
                for (const chunk of record.value) {
                    collectSqlText(chunk, out);
                }
            }
            if (Array.isArray(record.queryChunks)) {
                collectSqlText(record.queryChunks, out);
            }
            return out;
        }

        const VALID_USER_ID = '550e8400-e29b-41d4-a716-446655440000';

        it('deve atualizar tokensRevokedAt com GREATEST/COALESCE para manter a revogação monotônica', async () => {
            const updateMock = vi.fn();
            const localRepository = new DrizzleUsersRepository({ update: updateMock } as unknown as DatabaseType);
            const where = vi.fn().mockResolvedValue(undefined);
            const set = vi.fn((_payload: Record<string, unknown>) => ({ where }));
            updateMock.mockReturnValueOnce({ set });
            const revokedAt = new Date('2026-12-20T12:30:00.000Z');

            await localRepository.setTokensRevokedAt(VALID_USER_ID, revokedAt);

            expect(updateMock).toHaveBeenCalledOnce();
            expect(set).toHaveBeenCalledOnce();
            expect(where).toHaveBeenCalledOnce();
            const setPayload = set.mock.calls[0][0] as Record<string, unknown>;
            const sqlText = collectSqlText(setPayload.tokensRevokedAt).join(' ');
            expect(sqlText).toContain('GREATEST');
            expect(sqlText).toContain('COALESCE');
            expect(sqlText).toContain('tokens_revoked_at');
        });

        it('deve usar a transação recebida quando tx for informado, sem chamar o db principal', async () => {
            const mainUpdate = vi.fn();
            const localRepository = new DrizzleUsersRepository({ update: mainUpdate } as unknown as DatabaseType);
            const txWhere = vi.fn().mockResolvedValue(undefined);
            const txSet = vi.fn(() => ({ where: txWhere }));
            const txUpdate = vi.fn(() => ({ set: txSet }));
            const fakeTx = { update: txUpdate } as unknown as TransactionClient;
            const revokedAt = new Date('2026-12-20T12:30:00.000Z');

            await localRepository.setTokensRevokedAt(VALID_USER_ID, revokedAt, fakeTx);

            expect(mainUpdate).not.toHaveBeenCalled();
            expect(txUpdate).toHaveBeenCalledOnce();
            expect(txWhere).toHaveBeenCalledOnce();
        });
    });

    describe('[method]: #updateAvatar', () => {
        const VALID_USER_ID = '550e8400-e29b-41d4-a716-446655440000';
        const VALID_UPLOAD_ID = '11111111-1111-4111-8111-111111111111';

        it.each([
            { userId: 'nao-e-uuid', avatarUploadId: VALID_UPLOAD_ID },
            { userId: '', avatarUploadId: VALID_UPLOAD_ID },
            { userId: VALID_USER_ID, avatarUploadId: 'nao-e-uuid' },
            { userId: VALID_USER_ID, avatarUploadId: '   ' },
        ])('SEGURANÇA (anti-22P02): deve retornar null sem consultar o banco para IDs inválidos ($userId, $avatarUploadId)', async ({ userId, avatarUploadId }) => {
            const updateMock = vi.fn();
            const localRepository = new DrizzleUsersRepository({ update: updateMock } as unknown as DatabaseType);

            const result = await localRepository.updateAvatar(userId, avatarUploadId);

            expect(result).toBeNull();
            expect(updateMock).not.toHaveBeenCalled();
        });

        it('deve atualizar avatarUploadId e updatedAt usando db principal ou transação e retornar o usuário atualizado', async () => {
            const updateMock = vi.fn();
            const localRepository = new DrizzleUsersRepository({ update: updateMock } as unknown as DatabaseType);
            const updatedUser = { id: VALID_USER_ID, avatarUploadId: VALID_UPLOAD_ID };

            const returning = vi.fn().mockResolvedValueOnce([updatedUser]);
            const where = vi.fn(() => ({ returning }));
            const set = vi.fn(() => ({ where }));
            updateMock.mockReturnValueOnce({ set });

            const result = await localRepository.updateAvatar(VALID_USER_ID, VALID_UPLOAD_ID);
            expect(result).toEqual(updatedUser);
            expect(set).toHaveBeenCalledWith({ avatarUploadId: VALID_UPLOAD_ID, updatedAt: expect.any(Date) });

            const txReturning = vi.fn().mockResolvedValueOnce([updatedUser]);
            const txWhere = vi.fn(() => ({ returning: txReturning }));
            const txSet = vi.fn(() => ({ where: txWhere }));
            const txUpdate = vi.fn(() => ({ set: txSet }));
            const fakeTx = { update: txUpdate } as unknown as TransactionClient;

            const removed = await localRepository.updateAvatar(VALID_USER_ID, null, fakeTx);
            expect(removed).toEqual(updatedUser);
            expect(txUpdate).toHaveBeenCalledOnce();
            expect(txSet).toHaveBeenCalledWith({ avatarUploadId: null, updatedAt: expect.any(Date) });

            const txEmptyReturning = vi.fn().mockResolvedValueOnce([]);
            txWhere.mockReturnValueOnce({ returning: txEmptyReturning });
            expect(await localRepository.updateAvatar(VALID_USER_ID, VALID_UPLOAD_ID, fakeTx)).toBeNull();
        });
    });
});

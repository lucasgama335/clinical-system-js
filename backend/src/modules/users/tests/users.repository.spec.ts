import { DatabaseType } from '@/database';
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
                email: 'ana@vertice.dev',
                passwordHash: 'hashed',
                isEmailConfirmed: true,
                isSuperUser: false,
                isActive: true,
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
});

import { describe, expect, it } from 'vitest';
import { authenticatedUserSchema } from '../authResponseSchemas';

const baseUser = {
    id: 'u1',
    firstName: 'Ana',
    lastName: 'Souza',
    phone: null,
    email: 'ana@clinica.com',
    isEmailConfirmed: true,
    isSuperUser: false,
    isActive: true,
    isTwoFactorEnabled: false,
    tokensRevokedAt: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    lastLoginAt: null,
};

describe('[UNIT TEST]: schemas de resposta de autenticação', () => {
    it('valida os dados de avatar do usuário autenticado', () => {
        const parsed = authenticatedUserSchema.parse({
            ...baseUser,
            avatarUploadId: '123e4567-e89b-12d3-a456-426614174000',
            avatarUrl: '/api/uploads/123e4567-e89b-12d3-a456-426614174000/content',
        });

        expect(parsed.avatarUploadId).toBe('123e4567-e89b-12d3-a456-426614174000');
        expect(parsed.avatarUrl).toBe('/api/uploads/123e4567-e89b-12d3-a456-426614174000/content');
    });

    it('normaliza campos de avatar ausentes ou nulos para null', () => {
        const legacy = authenticatedUserSchema.parse(baseUser);
        expect(legacy.avatarUploadId).toBeNull();
        expect(legacy.avatarUrl).toBeNull();
        expect(legacy.birthDate).toBeNull();

        const explicitNull = authenticatedUserSchema.parse({
            ...baseUser,
            avatarUploadId: null,
            avatarUrl: null,
            birthDate: null,
        });
        expect(explicitNull.avatarUploadId).toBeNull();
        expect(explicitNull.avatarUrl).toBeNull();
        expect(explicitNull.birthDate).toBeNull();

        const withBirthDate = authenticatedUserSchema.parse({
            ...baseUser,
            birthDate: '1990-05-20',
        });
        expect(withBirthDate.birthDate).toBe('1990-05-20');
    });
});

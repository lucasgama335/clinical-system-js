import { describe, expect, it } from 'vitest';
import { sanitizeBody } from '../sanitize-body';

describe('[UNIT TEST]: Util - Sanitize Body', () => {
    it('deve retornar o mesmo valor se a entrada não for um objeto ou array', () => {
        expect(sanitizeBody('simples string')).toBe('simples string');
        expect(sanitizeBody(123)).toBe(123);
        expect(sanitizeBody(null)).toBeNull();
        expect(sanitizeBody(undefined)).toBeUndefined();
    });

    it('deve retornar o objeto intacto se não houver propriedades sensíveis', () => {
        const payload = { name: 'John Doe', age: 30, isAdmin: true };
        const result = sanitizeBody(payload);

        expect(result).toEqual(payload);
    });

    it('deve substituir o valor de propriedades sensíveis e PII (LGPD) no primeiro nível por [REDACTED]', () => {
        const payload = {
            email: 'test@example.com',
            firstName: 'João',
            lastName: 'Silva',
            cpf: '123.456.789-00',
            phone: '11999999999',
            password: 'secretPassword123!',
            token: 'eyJhbGci...',
            role: 'member',
        };

        const result = sanitizeBody(payload);

        expect(result).toEqual({
            email: '[REDACTED]',
            firstName: '[REDACTED]',
            lastName: '[REDACTED]',
            cpf: '[REDACTED]',
            phone: '[REDACTED]',
            password: '[REDACTED]',
            token: '[REDACTED]',
            role: 'member',
        });
    });

    it('deve aplicar a sanitização recursivamente em objetos profundamente aninhados', () => {
        const payload = {
            user: {
                id: 1,
                passwordConfirmation: 'secretPassword123!',
                settings: { theme: 'dark', resetPasswordToken: 'xyz123' },
            },
        };

        const result = sanitizeBody(payload);

        expect(result).toEqual({
            user: {
                id: 1,
                passwordConfirmation: '[REDACTED]',
                settings: { theme: 'dark', resetPasswordToken: '[REDACTED]' },
            },
        });
    });

    it('deve aplicar a sanitização dentro de estruturas de array iterando corretamente', () => {
        const payload = [
            { id: 1, currentPassword: 'p1' },
            { id: 2, newPassword: 'p2' },
        ];

        const result = sanitizeBody(payload);

        expect(result).toEqual([
            { id: 1, currentPassword: '[REDACTED]' },
            { id: 2, newPassword: '[REDACTED]' },
        ]);
    });

    it('deve redigir o campo oldPassword (nome real usado em changePasswordUserSchema, não currentPassword)', () => {
        const payload = { oldPassword: 'senha-antiga-123', newPassword: 'senha-nova-456' };
        const result = sanitizeBody(payload);

        expect(result).toEqual({ oldPassword: '[REDACTED]', newPassword: '[REDACTED]' });
    });

    it('🔒 LGPD (Pacientes): deve redigir todos os campos PII e dados sensíveis (Art. 5º, II) preservando metadados operacionais não sensíveis', () => {
        const payload = {
            fullName: 'Maria Clara Souza',
            socialName: 'Clara Souza',
            cpf: '52998224725',
            birthDate: '1995-05-10',
            biologicalSex: 'female',
            genderIdentity: 'other',
            genderIdentityOther: 'Gênero Fluido',
            isIncapable: true,
            phone: '79995688563',
            email: 'maria@clinica.com.br',
            emergencyContactName: 'Ana Paula Souza',
            emergencyContactPhone: '79999990000',
            zipCode: '49200000',
            street: 'Rua Principal',
            streetNumber: '120',
            neighborhood: 'Centro',
            city: 'Estância',
            state: 'SE',
            insuranceCardNumber: '987654321',
            administrativeNotes: 'Prefere atendimento no térreo',
            spouseName: 'Carlos Souza',
            spouseCpf: '11144477735',
            spouseBirthDate: '1993-02-15',
            spousePhone: '79988887777',
            legalGuardianName: 'Fernanda Souza',
            legalGuardianCpf: '12345678909',
            legalGuardianBirthDate: '1970-08-20',
            legalGuardianPhone: '79977776666',
            coverageType: 'convenio',
            hasLegalGuardian: true,
            changedFields: ['phone', 'city'],
        };

        const result = sanitizeBody(payload);

        expect(result).toEqual({
            fullName: '[REDACTED]',
            socialName: '[REDACTED]',
            cpf: '[REDACTED]',
            birthDate: '[REDACTED]',
            biologicalSex: '[REDACTED]',
            genderIdentity: '[REDACTED]',
            genderIdentityOther: '[REDACTED]',
            isIncapable: '[REDACTED]',
            phone: '[REDACTED]',
            email: '[REDACTED]',
            emergencyContactName: '[REDACTED]',
            emergencyContactPhone: '[REDACTED]',
            zipCode: '[REDACTED]',
            street: '[REDACTED]',
            streetNumber: '[REDACTED]',
            neighborhood: '[REDACTED]',
            city: '[REDACTED]',
            state: '[REDACTED]',
            insuranceCardNumber: '[REDACTED]',
            administrativeNotes: '[REDACTED]',
            spouseName: '[REDACTED]',
            spouseCpf: '[REDACTED]',
            spouseBirthDate: '[REDACTED]',
            spousePhone: '[REDACTED]',
            legalGuardianName: '[REDACTED]',
            legalGuardianCpf: '[REDACTED]',
            legalGuardianBirthDate: '[REDACTED]',
            legalGuardianPhone: '[REDACTED]',
            coverageType: 'convenio',
            hasLegalGuardian: true,
            changedFields: ['phone', 'city'],
        });
    });
});

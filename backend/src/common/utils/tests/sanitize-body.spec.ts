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

    describe('[field]: new upload/avatar redaction', () => {
        it('deve redigir originalFilename, storageKey e uploadUrl preservando outros campos de upload', () => {
            const payload = {
                uploadId: '11111111-1111-4111-8111-111111111111',
                purpose: 'patient_avatar',
                mimeType: 'image/png',
                sizeBytes: 1024,
                originalFilename: 'prontuario-ana-silva.png',
                storageKey: 'patient_avatar/2026/12/secret.png',
                uploadUrl: 'https://s3.example.com/bucket/object?X-Amz-Signature=abc',
            };

            expect(sanitizeBody(payload)).toEqual({
                uploadId: '11111111-1111-4111-8111-111111111111',
                purpose: 'patient_avatar',
                mimeType: 'image/png',
                sizeBytes: 1024,
                originalFilename: '[REDACTED]',
                storageKey: '[REDACTED]',
                uploadUrl: '[REDACTED]',
            });
        });

        it('deve redigir os novos campos recursivamente em variações de caixa (OriginalFilename/StorageKey/UploadUrl)', () => {
            expect(
                sanitizeBody({
                    OriginalFilename: 'nome-real.png',
                    nested: { StorageKey: 'key', UploadUrl: 'https://signed' },
                }),
            ).toEqual({
                OriginalFilename: '[REDACTED]',
                nested: { StorageKey: '[REDACTED]', UploadUrl: '[REDACTED]' },
            });
        });
    });

    it('🔒 LGPD (Evoluções Clínicas SOAP): deve redigir chiefComplaint, subjective, objective, assessment, plan, diagnoses e vitalSigns preservando metadados operacionais', () => {
        const payload = {
            consultationType: 'consultation',
            departmentId: 'dept-1',
            chiefComplaint: 'Dor torácica',
            subjective: 'Relato clínico sigiloso',
            objective: 'Exame físico sigiloso',
            assessment: 'Hipótese diagnóstica',
            plan: 'Prescrição médica',
            diagnoses: [{ code: 'I10', description: 'Hipertensão', isPrimary: true }],
            vitalSigns: { systolicBp: 140, diastolicBp: 90 },
            diagnosesCount: 1,
        };
        expect(sanitizeBody(payload)).toEqual({
            consultationType: 'consultation',
            departmentId: 'dept-1',
            chiefComplaint: '[REDACTED]',
            subjective: '[REDACTED]',
            objective: '[REDACTED]',
            assessment: '[REDACTED]',
            plan: '[REDACTED]',
            diagnoses: '[REDACTED]',
            vitalSigns: '[REDACTED]',
            diagnosesCount: 1,
        });
    });
});

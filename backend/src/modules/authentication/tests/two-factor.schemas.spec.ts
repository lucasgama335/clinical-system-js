import { describe, expect, it } from 'vitest';
import { confirmTwoFactorSchema, disableTwoFactorSchema, regenerateBackupCodesSchema, verifyTwoFactorLoginSchema } from '../schemas/two-factor.schemas';

describe('[UNIT TEST]: Schemas de 2FA (two-factor.schemas)', () => {
    describe('confirmTwoFactorSchema', () => {
        it('deve aceitar senha atual e código numérico de 6 dígitos (fazendo trim no código)', () => {
            const parsed = confirmTwoFactorSchema.parse({ password: 'MyPassword@123', code: ' 123456 ' });
            expect(parsed).toEqual({ password: 'MyPassword@123', code: '123456' });
        });

        it('deve rejeitar quando password estiver ausente/vazia ou code for inválido', () => {
            expect(confirmTwoFactorSchema.safeParse({ code: '123456' }).success).toBe(false);
            expect(confirmTwoFactorSchema.safeParse({ password: '', code: '123456' }).success).toBe(false);
            expect(confirmTwoFactorSchema.safeParse({ password: 'MyPassword@123', code: '12345' }).success).toBe(false);
            expect(confirmTwoFactorSchema.safeParse({ password: 'MyPassword@123', code: '12345a' }).success).toBe(false);
        });
    });

    describe('regenerateBackupCodesSchema', () => {
        it('deve exigir senha atual e código TOTP de 6 dígitos (fazendo trim no código)', () => {
            const parsed = regenerateBackupCodesSchema.parse({ password: 'MyPassword@123', code: ' 654321 ' });
            expect(parsed).toEqual({ password: 'MyPassword@123', code: '654321' });
        });

        it('deve rejeitar quando faltar code, password estiver vazia/acima de 128 chars ou code for inválido', () => {
            expect(regenerateBackupCodesSchema.safeParse({ password: 'MyPassword@123' }).success).toBe(false);
            expect(regenerateBackupCodesSchema.safeParse({ password: '', code: '123456' }).success).toBe(false);
            expect(regenerateBackupCodesSchema.safeParse({ password: 'a'.repeat(129), code: '123456' }).success).toBe(false);
            expect(regenerateBackupCodesSchema.safeParse({ password: 'MyPassword@123', code: '12345' }).success).toBe(false);
            expect(regenerateBackupCodesSchema.safeParse({ password: 'MyPassword@123', code: 'abc123' }).success).toBe(false);
        });
    });

    describe('disableTwoFactorSchema', () => {
        it('deve aceitar senha atual + código TOTP de 6 dígitos (com recoveryCode vazio)', () => {
            const parsed = disableTwoFactorSchema.parse({
                password: 'MyPassword@123',
                code: ' 654321 ',
                recoveryCode: '',
            });

            expect(parsed).toEqual({
                password: 'MyPassword@123',
                code: '654321',
                recoveryCode: undefined,
            });
        });

        it('deve aceitar senha atual + código de recuperação (com code vazio)', () => {
            const parsed = disableTwoFactorSchema.parse({
                password: 'MyPassword@123',
                code: '   ',
                recoveryCode: 'ABCD-EFGH-23',
            });

            expect(parsed).toEqual({
                password: 'MyPassword@123',
                code: undefined,
                recoveryCode: 'ABCD-EFGH-23',
            });
        });

        it('deve rejeitar quando password estiver ausente, quando nenhum segundo fator for informado ou quando ambos forem enviados', () => {
            expect(disableTwoFactorSchema.safeParse({ code: '123456' }).success).toBe(false);
            expect(disableTwoFactorSchema.safeParse({ password: 'MyPassword@123' }).success).toBe(false);
            expect(disableTwoFactorSchema.safeParse({ password: 'MyPassword@123', code: '', recoveryCode: '' }).success).toBe(false);
            expect(
                disableTwoFactorSchema.safeParse({
                    password: 'MyPassword@123',
                    code: '123456',
                    recoveryCode: 'ABCD-EFGH-23',
                }).success,
            ).toBe(false);
        });
    });

    describe('verifyTwoFactorLoginSchema', () => {
        const validChallengeToken = 'c'.repeat(64);

        it('deve aceitar login com código TOTP de 6 dígitos (mesmo com recoveryCode enviado como string vazia)', () => {
            const parsed = verifyTwoFactorLoginSchema.parse({
                challengeToken: validChallengeToken,
                code: '654321',
                recoveryCode: '',
            });

            expect(parsed).toEqual({
                challengeToken: validChallengeToken,
                code: '654321',
                recoveryCode: undefined,
                trustDevice: false,
            });
        });

        it('deve aceitar login com código de recuperação (mesmo com code enviado como string vazia)', () => {
            const parsed = verifyTwoFactorLoginSchema.parse({
                challengeToken: validChallengeToken,
                code: '   ',
                recoveryCode: 'ABCD-EFGH-23',
                trustDevice: true,
            });

            expect(parsed).toEqual({
                challengeToken: validChallengeToken,
                code: undefined,
                recoveryCode: 'ABCD-EFGH-23',
                trustDevice: true,
            });
        });

        it('deve rejeitar quando nem code nem recoveryCode forem informados (ou ambos vazios)', () => {
            const emptyBoth = verifyTwoFactorLoginSchema.safeParse({
                challengeToken: validChallengeToken,
                code: '',
                recoveryCode: '',
            });
            expect(emptyBoth.success).toBe(false);

            const omittedBoth = verifyTwoFactorLoginSchema.safeParse({
                challengeToken: validChallengeToken,
            });
            expect(omittedBoth.success).toBe(false);
        });

        it('deve rejeitar quando code e recoveryCode forem enviados simultaneamente', () => {
            const bothProvided = verifyTwoFactorLoginSchema.safeParse({
                challengeToken: validChallengeToken,
                code: '123456',
                recoveryCode: 'ABCD-EFGH-23',
            });
            expect(bothProvided.success).toBe(false);
        });
    });
});

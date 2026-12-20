import { describe, expect, it } from 'vitest';
import {
    forgotPasswordSchema,
    loginSchema,
    resetPasswordSchema,
    twoFactorBackupSchema,
    twoFactorOtpSchema,
} from '../authSchemas';

describe('[UNIT TEST]: schemas de autenticação', () => {
    it('valida o formulário de login', () => {
        const result = loginSchema.safeParse({
            email: '  ana@clinica.com ',
            password: 'segredo123',
            rememberMe: true,
        });
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.email).toBe('ana@clinica.com');
        }
    });

    it('rejeita login com e-mail ou senha inválidos', () => {
        const empty = loginSchema.safeParse({ email: '', password: '', rememberMe: false });
        expect(empty.success).toBe(false);
        if (!empty.success) {
            const messages = empty.error.issues.map((issue) => issue.message);
            expect(messages).toContain('Informe seu e-mail corporativo.');
            expect(messages).toContain('Informe sua senha de acesso.');
        }

        const short = loginSchema.safeParse({
            email: 'invalido',
            password: '123',
            rememberMe: false,
        });
        expect(short.success).toBe(false);
        if (!short.success) {
            const messages = short.error.issues.map((issue) => issue.message);
            expect(messages).toContain('Digite um endereço de e-mail válido.');
            expect(messages).toContain('A senha deve conter no mínimo 6 caracteres.');
        }
    });

    it('valida o formulário de recuperação de senha', () => {
        expect(forgotPasswordSchema.safeParse({ email: 'ana@clinica.com' }).success).toBe(true);
        expect(forgotPasswordSchema.safeParse({ email: '' }).success).toBe(false);
        expect(forgotPasswordSchema.safeParse({ email: 'invalido' }).success).toBe(false);
    });

    it('valida redefinição de senha com confirmação', () => {
        expect(
            resetPasswordSchema.safeParse({
                password: 'Abcdef1!',
                confirmPassword: 'Abcdef1!',
            }).success,
        ).toBe(true);

        const mismatch = resetPasswordSchema.safeParse({
            password: 'Abcdef1!',
            confirmPassword: 'Abcdef2!',
        });
        expect(mismatch.success).toBe(false);
        if (!mismatch.success) {
            expect(mismatch.error.issues[0]).toMatchObject({
                path: ['confirmPassword'],
                message: 'As senhas informadas não coincidem.',
            });
        }

        expect(
            resetPasswordSchema.safeParse({
                password: 'fraca',
                confirmPassword: 'fraca',
            }).success,
        ).toBe(false);
    });

    it('valida o código OTP de dois fatores', () => {
        expect(twoFactorOtpSchema.safeParse({ code: ' 123456 ' }).success).toBe(true);
        expect(twoFactorOtpSchema.safeParse({ code: '123456', trustDevice: true }).success).toBe(
            true,
        );
        expect(twoFactorOtpSchema.safeParse({ code: '12345' }).success).toBe(false);
        expect(twoFactorOtpSchema.safeParse({ code: 'abcdef' }).success).toBe(false);
    });

    it('valida o código de recuperação de dois fatores', () => {
        expect(twoFactorBackupSchema.safeParse({ recoveryCode: ' VRT-8492-K9 ' }).success).toBe(
            true,
        );
        const invalid = twoFactorBackupSchema.safeParse({ recoveryCode: 'invalido' });
        expect(invalid.success).toBe(false);
        if (!invalid.success) {
            expect(invalid.error.issues[0].message).toContain('formato de código de recuperação');
        }
    });
});

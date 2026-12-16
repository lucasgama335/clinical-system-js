import {
    emailField,
    OTP_CODE_REGEX,
    RECOVERY_CODE_REGEX,
    strongPasswordSchema,
} from '@/shared/validations/primitives';
import { z } from 'zod';

export const loginSchema = z.object({
    email: emailField('Informe seu e-mail corporativo.'),
    password: z
        .string()
        .min(1, 'Informe sua senha de acesso.')
        .min(6, 'A senha deve conter no mínimo 6 caracteres.')
        .max(128, 'A senha deve ter no máximo 128 caracteres.'),
    rememberMe: z.boolean(),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
    email: emailField('Informe o e-mail vinculado à sua conta.'),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
    .object({
        password: strongPasswordSchema,
        confirmPassword: z.string().min(1, 'Confirme a nova senha.'),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: 'As senhas informadas não coincidem.',
        path: ['confirmPassword'],
    });

export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const twoFactorOtpSchema = z.object({
    code: z
        .string()
        .trim()
        .regex(OTP_CODE_REGEX, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
    trustDevice: z.boolean().optional(),
});

export type TwoFactorOtpValues = z.infer<typeof twoFactorOtpSchema>;

export const twoFactorBackupSchema = z.object({
    recoveryCode: z
        .string()
        .trim()
        .regex(RECOVERY_CODE_REGEX, 'Use o formato de código de recuperação (ex.: VRT-8492-K9).'),
});

export type TwoFactorBackupValues = z.infer<typeof twoFactorBackupSchema>;

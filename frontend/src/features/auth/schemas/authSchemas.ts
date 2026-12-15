import {
    currentPasswordField,
    emailField,
    strongPasswordSchema,
} from '@/shared/validations/primitives';
import { z } from 'zod';

const RECOVERY_CODE_REGEX = /^[A-Za-z0-9]{3,4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2,4}$/;
const OTP_CODE_REGEX = /^\d{6}$/;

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

export const changePasswordSchema = z
    .object({
        currentPassword: z.string().min(8, 'A senha atual deve ter pelo menos 8 caracteres.'),
        newPassword: strongPasswordSchema,
        confirmPassword: z.string().min(1, 'Confirme a nova senha.'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: 'A confirmação precisa ser igual à nova senha.',
        path: ['confirmPassword'],
    })
    .refine((data) => data.currentPassword !== data.newPassword, {
        message: 'A nova senha deve ser diferente da senha atual.',
        path: ['newPassword'],
    });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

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

export const confirmTwoFactorSchema = z.object({
    password: currentPasswordField,
    code: z
        .string()
        .trim()
        .regex(OTP_CODE_REGEX, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
});

export type ConfirmTwoFactorValues = z.infer<typeof confirmTwoFactorSchema>;

export const disableTwoFactorSchema = z
    .object({
        password: currentPasswordField,
        method: z.enum(['authenticator', 'backup']),
        code: z.string().trim(),
        recoveryCode: z.string().trim(),
    })
    .superRefine((data, ctx) => {
        if (data.method === 'authenticator') {
            if (!OTP_CODE_REGEX.test(data.code)) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['code'],
                    message: 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.',
                });
            }
            return;
        }

        if (!RECOVERY_CODE_REGEX.test(data.recoveryCode)) {
            ctx.addIssue({
                code: 'custom',
                path: ['recoveryCode'],
                message: 'Use o formato de código de recuperação (ex.: VRT-8492-K9).',
            });
        }
    });

export type DisableTwoFactorValues = z.infer<typeof disableTwoFactorSchema>;

export const regenerateBackupCodesSchema = z.object({
    password: currentPasswordField,
    code: z
        .string()
        .trim()
        .regex(OTP_CODE_REGEX, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
});

export type RegenerateBackupCodesValues = z.infer<typeof regenerateBackupCodesSchema>;
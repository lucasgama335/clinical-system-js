import {
    currentPasswordField,
    OTP_CODE_REGEX,
    RECOVERY_CODE_REGEX,
    strongPasswordSchema,
} from '@/shared/validations/primitives';
import { z } from 'zod';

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

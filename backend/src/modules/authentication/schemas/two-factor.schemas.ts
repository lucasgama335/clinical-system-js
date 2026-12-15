import z from 'zod';

const emptyStringToUndefined = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), schema.optional());

const currentPasswordField = z.string({ error: 'A senha atual é obrigatória.' }).min(1, 'A senha atual é obrigatória.').max(128, 'A senha deve ter no máximo 128 caracteres.');

const requiredTotpCodeField = z
    .string({ error: 'O código de 6 dígitos é obrigatório.' })
    .trim()
    .regex(/^\d{6}$/, 'O código deve conter exatamente 6 dígitos numéricos.');

const optionalTotpCodeField = emptyStringToUndefined(
    z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'O código deve conter exatamente 6 dígitos numéricos.'),
);

const optionalRecoveryCodeField = emptyStringToUndefined(z.string().trim().min(8, 'Código de recuperação inválido.').max(32, 'Código de recuperação inválido.'));

export const confirmTwoFactorSchema = z.object({
    password: currentPasswordField,
    code: requiredTotpCodeField,
});

export const regenerateBackupCodesSchema = z.object({
    password: currentPasswordField,
    code: requiredTotpCodeField,
});

export const disableTwoFactorSchema = z
    .object({
        password: currentPasswordField,
        code: optionalTotpCodeField,
        recoveryCode: optionalRecoveryCodeField,
    })
    .refine((data) => Boolean(data.code) !== Boolean(data.recoveryCode), {
        message: 'Informe o código de 6 dígitos ou um código de recuperação.',
        path: ['code'],
    });

export const verifyTwoFactorLoginSchema = z
    .object({
        challengeToken: z
            .string({ error: 'Token de verificação 2FA é obrigatório.' })
            .trim()
            .min(32, 'Token de verificação 2FA inválido.')
            .max(128, 'Token de verificação 2FA inválido.'),
        code: optionalTotpCodeField,
        recoveryCode: optionalRecoveryCodeField,
        trustDevice: z.boolean().default(false),
    })
    .refine((data) => Boolean(data.code) !== Boolean(data.recoveryCode), {
        message: 'Informe o código de 6 dígitos ou um código de recuperação.',
        path: ['code'],
    });

export type VerifyTwoFactorLoginDTO = z.infer<typeof verifyTwoFactorLoginSchema>;
export type ConfirmTwoFactorDTO = z.infer<typeof confirmTwoFactorSchema>;
export type RegenerateBackupCodesDTO = z.infer<typeof regenerateBackupCodesSchema>;
export type DisableTwoFactorDTO = z.infer<typeof disableTwoFactorSchema>;

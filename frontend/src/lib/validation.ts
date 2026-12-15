import { capitalizeWords } from '@/utils/capitalizeWords';
import { z } from 'zod';

const emailField = (emptyMessage: string) =>
    z
        .string()
        .trim()
        .min(1, emptyMessage)
        .max(254, 'O e-mail deve ter no máximo 254 caracteres.')
        .email('Digite um endereço de e-mail válido.');

const currentPasswordField = z
    .string()
    .min(1, 'Informe sua senha atual.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.');

const RECOVERY_CODE_REGEX = /^[A-Za-z0-9]{3,4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2,4}$/;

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

export const SPECIAL_CHAR_REGEX = /[!@#$%^&*(),.?":{}|<>]/;
export const strongPasswordSchema = z
    .string()
    .min(8, 'A senha deve ter pelo menos 8 caracteres.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.')
    .regex(/[A-Z]/, 'Inclua ao menos uma letra maiúscula.')
    .regex(/[0-9]/, 'Inclua ao menos um número.')
    .regex(SPECIAL_CHAR_REGEX, 'Inclua ao menos um símbolo especial (ex.: !@#$%&*).');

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
        .regex(/^\d{6}$/, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
    trustDevice: z.boolean().optional(),
});

export type TwoFactorOtpValues = z.infer<typeof twoFactorOtpSchema>;

export const confirmTwoFactorSchema = z.object({
    password: currentPasswordField,
    code: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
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
            if (!/^\d{6}$/.test(data.code)) {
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

export const twoFactorBackupSchema = z.object({
    recoveryCode: z
        .string()
        .trim()
        .regex(RECOVERY_CODE_REGEX, 'Use o formato de código de recuperação (ex.: VRT-8492-K9).'),
});

export type TwoFactorBackupValues = z.infer<typeof twoFactorBackupSchema>;

export const departmentSchema = z.object({
    name: z
        .string()
        .transform((val) => capitalizeWords(val))
        .pipe(
            z
                .string()
                .min(2, 'O nome do departamento deve ter no mínimo 2 caracteres.')
                .max(100, 'O nome do departamento deve ter no máximo 100 caracteres.'),
        ),
    description: z
        .string()
        .transform((val) => capitalizeWords(val))
        .pipe(z.string().max(500, 'A descrição deve ter no máximo 500 caracteres.')),
    permissions: z.array(z.uuid('Cada ID de permissão deve ser um UUID válido.')),
});

export type DepartmentFormValues = z.infer<typeof departmentSchema>;

const optionalPhoneField = z
    .string()
    .trim()
    .refine(
        (val) => val === '' || (val.length >= 8 && val.length <= 30 && /^[0-9+()\-\s]+$/.test(val)),
        'Informe um telefone válido (ex.: (11) 99999-9999) ou deixe em branco.',
    );

export const createUserSchema = z
    .object({
        firstName: z
            .string()
            .trim()
            .min(2, 'O nome deve ter no mínimo 2 caracteres.')
            .max(100, 'Use no máximo 100 caracteres.'),
        lastName: z
            .string()
            .trim()
            .min(2, 'O sobrenome deve ter no mínimo 2 caracteres.')
            .max(100, 'Use no máximo 100 caracteres.'),
        email: z
            .string()
            .trim()
            .toLowerCase()
            .max(254, 'O e-mail deve ter no máximo 254 caracteres.')
            .email('Informe um endereço de e-mail válido.'),
        phone: optionalPhoneField,
        password: strongPasswordSchema,
        passwordConfirmation: z.string().min(1, 'Confirme a senha.'),
        departments: z.array(z.uuid('Cada departamento deve ter um ID válido.')),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas informadas não coincidem.',
        path: ['passwordConfirmation'],
    });

export type CreateUserFormValues = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
    firstName: z
        .string()
        .trim()
        .min(2, 'O nome deve ter no mínimo 2 caracteres.')
        .max(100, 'Use no máximo 100 caracteres.'),
    lastName: z
        .string()
        .trim()
        .min(2, 'O sobrenome deve ter no mínimo 2 caracteres.')
        .max(100, 'Use no máximo 100 caracteres.'),
    email: z
        .string()
        .trim()
        .toLowerCase()
        .max(254, 'O e-mail deve ter no máximo 254 caracteres.')
        .email('Informe um endereço de e-mail válido.'),
    phone: optionalPhoneField,
});

export type UpdateUserFormValues = z.infer<typeof updateUserSchema>;

export const roleSchema = z.object({
    name: z
        .string()
        .trim()
        .min(3, 'O nome do perfil deve ter ao menos 3 caracteres.')
        .max(48, 'Use no máximo 48 caracteres.'),
    code: z
        .string()
        .trim()
        .toLowerCase()
        .regex(
            /^[a-z][a-z0-9_-]{2,24}$/,
            'Use letras minúsculas, números ou hífen (ex.: gestor-ti).',
        ),
    description: z
        .string()
        .trim()
        .min(8, 'Descreva brevemente o escopo deste perfil.')
        .max(180, 'Use no máximo 180 caracteres.'),
});

export type RoleFormValues = z.infer<typeof roleSchema>;

export const profileSchema = z.object({
    firstName: z
        .string()
        .trim()
        .min(2, 'Informe seu primeiro nome (mínimo 2 caracteres).')
        .max(100, 'Use no máximo 100 caracteres.'),
    lastName: z
        .string()
        .trim()
        .min(2, 'Informe seu último nome (mínimo 2 caracteres).')
        .max(100, 'Use no máximo 100 caracteres.'),
    phone: z
        .string()
        .trim()
        .refine(
            (val) =>
                val === '' || (val.length >= 8 && val.length <= 30 && /^[0-9+()\-\s]+$/.test(val)),
            'Informe um telefone válido (ex.: (11) 99999-9999) ou deixe em branco.',
        ),
});

export type ProfileFormValues = z.infer<typeof profileSchema>;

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

export const regenerateBackupCodesSchema = z.object({
    password: currentPasswordField,
    code: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Digite os 6 dígitos numéricos do seu aplicativo autenticador.'),
});

export type RegenerateBackupCodesValues = z.infer<typeof regenerateBackupCodesSchema>;

export interface PasswordStrengthResult {
    score: 0 | 1 | 2 | 3 | 4;
    label: 'Vazia' | 'Fraca' | 'Razoável' | 'Boa' | 'Forte';
    checks: {
        minLength: boolean;
        hasUppercase: boolean;
        hasNumber: boolean;
        hasSymbol: boolean;
    };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
    const checks = {
        minLength: password.length >= 8,
        hasUppercase: /[A-Z]/.test(password),
        hasNumber: /[0-9]/.test(password),
        hasSymbol: SPECIAL_CHAR_REGEX.test(password),
    };

    if (!password) {
        return { score: 0, label: 'Vazia', checks };
    }

    const passed = Object.values(checks).filter(Boolean).length as 0 | 1 | 2 | 3 | 4;
    const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
        0: 'Fraca',
        1: 'Fraca',
        2: 'Razoável',
        3: 'Boa',
        4: 'Forte',
    };

    return {
        score: passed,
        label: labels[passed],
        checks,
    };
}

export const permissionSchema = z.object({
    code: z
        .string()
        .trim()
        .toLowerCase()
        .regex(
            /^[a-z0-9-]+:[a-z0-9-]+$/,
            'Use o padrão recurso:ação em minúsculas (ex.: users:create).',
        ),
    description: z
        .string()
        .trim()
        .min(5, 'A descrição deve ter pelo menos 5 caracteres.')
        .max(255, 'Use no máximo 255 caracteres.'),
});

export type PermissionFormValues = z.infer<typeof permissionSchema>;
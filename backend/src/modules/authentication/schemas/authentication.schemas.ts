import { createJwtTokenSchema, emailSchema, strongPasswordSchema } from '@/common/schemas/common.schemas';
import z from 'zod';

export const authenticateUserSchema = z.object({
    email: emailSchema.nonoptional(),
    password: z.string().min(1, 'A senha é obrigatória').max(128, 'A senha deve ter no máximo 128 caracteres'),
    rememberMe: z.boolean().default(true),
});

export const forgotPasswordSchema = z.object({
    email: emailSchema.nonoptional(),
});

export const refreshTokenSchema = z.object({
    refreshToken: z.string({
        error: 'O refresh token é obrigatório.',
    }),
});

export const resetPasswordSchema = z
    .object({
        resetPasswordToken: createJwtTokenSchema(),
        password: strongPasswordSchema,
        passwordConfirmation: z.string({
            error: 'O campo de confirmação de senha é obrigatório, mas não foi encontrado',
        }),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas não coincidem',
        path: ['passwordConfirmation'],
    });

export const changePasswordUserSchema = z
    .object({
        oldPassword: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres').max(128, 'A senha deve ter no máximo 128 caracteres'),
        newPassword: strongPasswordSchema,
        passwordConfirmation: z.string({
            error: 'O campo de confirmação de senha é obrigatório, mas não foi encontrado',
        }),
    })
    .refine((data) => data.newPassword === data.passwordConfirmation, {
        message: 'As senhas não coincidem',
        path: ['passwordConfirmation'],
    })
    .refine((data) => data.oldPassword !== data.newPassword, {
        message: 'A nova senha não pode ser igual à senha atual',
        path: ['newPassword'],
    });

export const logoutAllDevicesSchema = z.object({
    keepCurrentSession: z.boolean().default(false),
});

// Gerando o tipo TypeScript a partir do Schema
export type AuthenticateUserDTO = z.input<typeof authenticateUserSchema>;
export type ForgotPasswordDTO = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordDTO = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordUserDTO = z.infer<typeof changePasswordUserSchema>;

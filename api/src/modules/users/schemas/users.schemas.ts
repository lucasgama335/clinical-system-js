import { createJwtTokenSchema, createPaginationSchema, emailSchema, strongPasswordSchema } from '@/common/schemas/common.schemas';
import z from 'zod';

const capitalize = (val: string) => val.charAt(0).toUpperCase() + val.slice(1);

const validPhoneString = z
    .string()
    .min(8, 'O telefone deve ter no mínimo 8 caracteres')
    .max(30, 'O telefone deve ter no máximo 30 caracteres')
    .regex(/^[0-9+()\-\s]+$/, 'Formato de telefone inválido');

const optionalPhoneSchema = z
    .union([
        z
            .string()
            .trim()
            .transform((val) => (val === '' ? null : val))
            .pipe(validPhoneString.nullable()),
        z.null(),
    ])
    .optional();

export const registerUserSchema = z
    .object({
        firstName: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100, 'O nome deve ter no máximo 100 caracteres').transform(capitalize),
        lastName: z.string().trim().min(2, 'O sobrenome deve ter no mínimo 2 caracteres').max(100, 'O sobrenome deve ter no máximo 100 caracteres').transform(capitalize),
        phone: optionalPhoneSchema,

        email: emailSchema.nonoptional(),

        password: strongPasswordSchema,

        passwordConfirmation: z.string({
            error: 'O campo de confirmação de senha é obrigatório, mas não foi encontrado',
        }),

        departments: z.array(z.uuid('O ID dos departamentos não são UUIDs válidos.')).max(100, 'Máximo de 100 departamentos permitidos.').optional(),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas não coincidem',
        path: ['passwordConfirmation'],
    });

export const updateOwnProfileSchema = z.object({
    firstName: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100, 'O nome deve ter no máximo 100 caracteres').transform(capitalize).optional(),
    lastName: z.string().trim().min(2, 'O sobrenome deve ter no mínimo 2 caracteres').max(100, 'O sobrenome deve ter no máximo 100 caracteres').transform(capitalize).optional(),
    phone: optionalPhoneSchema,
});

export const updateUserSchema = z.object({
    firstName: z.string().trim().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100, 'O nome deve ter no máximo 100 caracteres').transform(capitalize).optional(),
    lastName: z.string().trim().min(2, 'O sobrenome deve ter no mínimo 2 caracteres').max(100, 'O sobrenome deve ter no máximo 100 caracteres').transform(capitalize).optional(),
    email: emailSchema.optional(),
    phone: optionalPhoneSchema,
});

export const confirmEmailSchema = z.object({
    token: createJwtTokenSchema('O campo token é obrigatório.'),
});

export const updateUserStatusSchema = z.object({
    isActive: z.boolean({ error: 'O campo isActive é obrigatório e deve ser booleano.' }),
});

export const changeUserEmailSchema = z.object({
    email: emailSchema.nonoptional(),
});

export const usersListQuerySchema = createPaginationSchema().extend({
    search: z.string().trim().max(100).optional(),
    isEmailConfirmed: z
        .enum(['true', 'false'])
        .transform((val) => val === 'true')
        .optional(),
    isActive: z
        .enum(['true', 'false'])
        .transform((val) => val === 'true')
        .optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
});

export type UpdateUserStatusDTO = z.infer<typeof updateUserStatusSchema>;
export type ChangeUserEmailDTO = z.infer<typeof changeUserEmailSchema>;
export type RegisterUserDTO = z.infer<typeof registerUserSchema>;
export type ConfirmEmailDTO = z.infer<typeof confirmEmailSchema>;
export type UsersListQuery = z.infer<typeof usersListQuerySchema>;

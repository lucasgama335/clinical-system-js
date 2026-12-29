import { HEALTH_COUNCIL_CODES } from '@/common/constants/health-councils';
import { createJwtTokenSchema, createPaginationSchema, emailSchema, strongPasswordSchema } from '@/common/schemas/common.schemas';
import { capitalizeName } from '@/common/utils/capitalize-words';
import { BRAZILIAN_UFS, calculateAgeFromIsoDate } from '@/modules/patients/registration/patients.schemas';
import z from 'zod';

const firstNameSchema = z
    .string()
    .transform((val) => capitalizeName(val))
    .pipe(z.string().min(2, 'O nome deve ter no mínimo 2 caracteres').max(100, 'O nome deve ter no máximo 100 caracteres'));

const lastNameSchema = z
    .string()
    .transform((val) => capitalizeName(val))
    .pipe(z.string().min(2, 'O sobrenome deve ter no mínimo 2 caracteres').max(100, 'O sobrenome deve ter no máximo 100 caracteres'));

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

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalBirthDateSchema = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .refine((val) => calculateAgeFromIsoDate(val) !== null, 'Informe uma data de nascimento válida e não futura (YYYY-MM-DD).'),
            z.null(),
        ])
        .optional(),
);

const optionalCouncilTypeSchema = z.preprocess(emptyStringToNull, z.union([z.enum(HEALTH_COUNCIL_CODES, { error: 'Conselho profissional inválido.' }), z.null()]).optional());

const optionalCouncilStateSchema = z.preprocess(
    (val) => (typeof val === 'string' ? (val.trim() === '' ? null : val.trim().toUpperCase()) : val),
    z.union([z.enum(BRAZILIAN_UFS, { error: 'Estado de atuação (UF) inválido.' }), z.null()]).optional(),
);

const optionalCouncilNumberSchema = z.preprocess(
    emptyStringToNull,
    z
        .union([
            z
                .string()
                .trim()
                .min(2, 'O número de registro no conselho deve ter pelo menos 2 caracteres.')
                .max(30, 'O número de registro no conselho deve ter no máximo 30 caracteres.'),
            z.null(),
        ])
        .optional(),
);

const optionalRqeSchema = z.preprocess(
    emptyStringToNull,
    z.union([z.string().trim().min(2, 'O número de RQE deve ter pelo menos 2 caracteres.').max(30, 'O número de RQE deve ter no máximo 30 caracteres.'), z.null()]).optional(),
);

function validateCouncilConsistency(
    data: {
        professionalCouncilType?: string | null;
        professionalCouncilState?: string | null;
        professionalCouncilNumber?: string | null;
    },
    ctx: z.RefinementCtx,
) {
    const hasType = typeof data.professionalCouncilType === 'string' && data.professionalCouncilType.length > 0;
    const hasState = typeof data.professionalCouncilState === 'string' && data.professionalCouncilState.length > 0;
    const hasNumber = typeof data.professionalCouncilNumber === 'string' && data.professionalCouncilNumber.length > 0;
    if (!hasType && !hasState && !hasNumber) {
        return;
    }
    if (!hasType) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalCouncilType'],
            message: 'Selecione o conselho profissional.',
        });
    }
    if (!hasState) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalCouncilState'],
            message: 'Selecione o estado (UF) de atuação no conselho.',
        });
    }
    if (!hasNumber) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['professionalCouncilNumber'],
            message: 'Informe o número de registro no conselho.',
        });
    }
}

export const registerUserSchema = z
    .object({
        firstName: firstNameSchema,
        lastName: lastNameSchema,
        phone: optionalPhoneSchema,
        birthDate: optionalBirthDateSchema,
        email: emailSchema.nonoptional(),
        password: strongPasswordSchema,
        passwordConfirmation: z.string({
            error: 'O campo de confirmação de senha é obrigatório, mas não foi encontrado',
        }),
        departments: z.array(z.uuid('O ID dos departamentos não são UUIDs válidos.')).max(100, 'Máximo de 100 departamentos permitidos.').optional(),
        permissions: z.array(z.uuid('O ID das permissões não são UUIDs válidos.')).max(100, 'Máximo de 100 permissões permitidas.').optional(),
        professionalCouncilType: optionalCouncilTypeSchema,
        professionalCouncilState: optionalCouncilStateSchema,
        professionalCouncilNumber: optionalCouncilNumberSchema,
        professionalRqe: optionalRqeSchema,
        professionalCouncilDocumentUploadId: z.preprocess(
            emptyStringToNull,
            z.union([z.uuid('O ID do upload informado não é um UUID válido.'), z.null()]).optional(),
        ),
    })
    .refine((data) => data.password === data.passwordConfirmation, {
        message: 'As senhas não coincidem',
        path: ['passwordConfirmation'],
    })
    .superRefine(validateCouncilConsistency);

export const updateOwnProfileSchema = z
    .object({
        firstName: firstNameSchema.optional(),
        lastName: lastNameSchema.optional(),
        phone: optionalPhoneSchema,
        birthDate: optionalBirthDateSchema,
        professionalCouncilType: optionalCouncilTypeSchema,
        professionalCouncilState: optionalCouncilStateSchema,
        professionalCouncilNumber: optionalCouncilNumberSchema,
        professionalRqe: optionalRqeSchema,
        defaultDashboard: z.enum(['professional', 'administrative'], { error: 'Dashboard inicial inválida.' }).optional(),
    })
    .superRefine(validateCouncilConsistency);

export const updateUserSchema = z
    .object({
        firstName: firstNameSchema.optional(),
        lastName: lastNameSchema.optional(),
        email: emailSchema.optional(),
        phone: optionalPhoneSchema,
        birthDate: optionalBirthDateSchema,
        professionalCouncilType: optionalCouncilTypeSchema,
        professionalCouncilState: optionalCouncilStateSchema,
        professionalCouncilNumber: optionalCouncilNumberSchema,
        professionalRqe: optionalRqeSchema,
    })
    .superRefine(validateCouncilConsistency);

export const setUserAvatarSchema = z
    .object({
        uploadId: z.uuid('O ID do upload informado não é um UUID válido.'),
    })
    .strict();

export const setUserProfessionalCouncilDocumentSchema = z
    .object({
        uploadId: z.uuid('O ID do upload informado não é um UUID válido.'),
    })
    .strict();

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
export type SetUserAvatarDTO = z.infer<typeof setUserAvatarSchema>;
export type SetUserProfessionalCouncilDocumentDTO = z.infer<typeof setUserProfessionalCouncilDocumentSchema>;
export type UsersListQuery = z.infer<typeof usersListQuerySchema>;

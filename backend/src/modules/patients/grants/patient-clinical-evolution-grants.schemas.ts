import z from 'zod';
import { parseStrictIsoTimestamp } from '../registration/patients.schemas';

const MIN_EXPIRATION_SKEW_MS = 30 * 1000;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

const optionalNullableUuidSchema = z.preprocess(
    emptyStringToNull,
    z
        .union([z.uuid('O ID informado não é um UUID válido.'), z.null()])
        .optional()
        .default(null),
);

const optionalNullableExpiresAtSchema = z.preprocess(
    (val) => {
        if (val === undefined || val === null) {
            return null;
        }
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed === '') {
                return null;
            }
            const parsed = parseStrictIsoTimestamp(trimmed);
            return parsed ?? val;
        }
        return val;
    },
    z
        .union([
            z.null(),
            z
                .date({ error: 'expiresAt deve ser uma data ISO 8601 válida ou null.' })
                .refine((date) => !Number.isNaN(date.getTime()) && date.getTime() > Date.now() + MIN_EXPIRATION_SKEW_MS, {
                    message: 'A data de expiração deve estar no futuro.',
                }),
        ])
        .default(null),
);

export const grantIdParamSchema = z.object({
    grantId: z.uuid('O ID da autorização não é um UUID válido.'),
});

export const createClinicalEvolutionGrantSchema = z
    .object({
        granteeUserId: z.uuid('Informe um granteeUserId válido (UUID).'),
        patientId: optionalNullableUuidSchema,
        targetType: z.enum(['author', 'department'], {
            message: 'targetType inválido. Valores aceitos: author, department.',
        }),
        targetAuthorId: optionalNullableUuidSchema,
        targetDepartmentId: optionalNullableUuidSchema,
        expiresAt: optionalNullableExpiresAtSchema,
        reason: z.preprocess(
            emptyStringToNull,
            z
                .union([z.string().trim().min(3, 'O motivo deve ter no mínimo 3 caracteres.').max(300, 'O motivo deve ter no máximo 300 caracteres.'), z.null()])
                .optional()
                .default(null),
        ),
    })
    .superRefine((data, ctx) => {
        if (data.targetType === 'author') {
            if (!data.targetAuthorId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetAuthorId'],
                    message: 'targetAuthorId é obrigatório quando targetType for "author".',
                });
            }
            if (data.targetDepartmentId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetDepartmentId'],
                    message: 'Não informe targetDepartmentId quando targetType for "author".',
                });
            }
        }
        if (data.targetType === 'department') {
            if (!data.targetDepartmentId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetDepartmentId'],
                    message: 'targetDepartmentId é obrigatório quando targetType for "department".',
                });
            }
            if (data.targetAuthorId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['targetAuthorId'],
                    message: 'Não informe targetAuthorId quando targetType for "department".',
                });
            }
        }
        if (data.targetType === 'author' && data.targetAuthorId === data.granteeUserId) {
            ctx.addIssue({
                code: 'custom',
                path: ['targetAuthorId'],
                message: 'Não é necessário criar concessão de leitura das próprias evoluções para o mesmo usuário.',
            });
        }
    });

export const listClinicalEvolutionGrantsQuerySchema = z.object({
    granteeUserId: z.uuid('granteeUserId inválido.').optional(),
    patientId: z.uuid('patientId inválido.').optional(),
    includeExpired: z
        .enum(['true', 'false'])
        .transform((val) => val === 'true')
        .optional()
        .default(false),
    limit: z.coerce
        .number()
        .int('O limite por página deve ser um número inteiro.')
        .min(1, 'O limite mínimo por página é 1.')
        .max(200, 'O limite máximo por página é 200.')
        .default(100),
});

export type CreateClinicalEvolutionGrantDTO = z.infer<typeof createClinicalEvolutionGrantSchema>;
export type ListClinicalEvolutionGrantsQuery = z.infer<typeof listClinicalEvolutionGrantsQuerySchema>;

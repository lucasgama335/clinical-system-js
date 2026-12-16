import z from 'zod';
import { parseStrictIsoTimestamp } from '../registration/patients.schemas';

const MIN_EXPIRATION_SKEW_MS = 30 * 1000;

const emptyStringToNull = (val: unknown): unknown => {
    if (typeof val === 'string' && val.trim() === '') {
        return null;
    }
    return val;
};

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

export const patientAccessGrantIdParamSchema = z.object({
    grantId: z.uuid('O ID da autorização não é um UUID válido.'),
});

export const createPatientAccessGrantSchema = z.object({
    granteeUserId: z.uuid('Informe um granteeUserId válido (UUID).'),
    patientId: z.uuid('Informe um patientId válido (UUID).'),
    expiresAt: optionalNullableExpiresAtSchema,
    reason: z.preprocess(
        emptyStringToNull,
        z
            .union([z.string().trim().min(3, 'O motivo deve ter no mínimo 3 caracteres.').max(300, 'O motivo deve ter no máximo 300 caracteres.'), z.null()])
            .optional()
            .default(null),
    ),
});

export const listPatientAccessGrantsQuerySchema = z.object({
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

export type CreatePatientAccessGrantDTO = z.infer<typeof createPatientAccessGrantSchema>;
export type ListPatientAccessGrantsQuery = z.infer<typeof listPatientAccessGrantsQuerySchema>;

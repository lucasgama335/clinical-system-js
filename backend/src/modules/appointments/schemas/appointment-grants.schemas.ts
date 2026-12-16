import { parseStrictIsoTimestamp } from '@/modules/patients/registration/patients.schemas';
import z from 'zod';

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

export const appointmentGrantIdParamSchema = z.object({
    grantId: z.uuid('O ID da autorização não é um UUID válido.'),
});

export const createAppointmentGrantSchema = z
    .object({
        granteeUserId: z.uuid('Informe um granteeUserId válido (UUID).'),
        targetProfessionalId: z.uuid('Informe um targetProfessionalId válido (UUID).'),
        accessLevel: z
            .enum(['read', 'manage'], {
                message: 'accessLevel inválido. Valores aceitos: read, manage.',
            })
            .default('read'),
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
        if (data.granteeUserId === data.targetProfessionalId) {
            ctx.addIssue({
                code: 'custom',
                path: ['targetProfessionalId'],
                message: 'Não é necessário criar concessão de acesso à própria agenda.',
            });
        }
    });

export const listAppointmentGrantsQuerySchema = z.object({
    granteeUserId: z.uuid('granteeUserId inválido.').optional(),
    targetProfessionalId: z.uuid('targetProfessionalId inválido.').optional(),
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

export type CreateAppointmentGrantDTO = z.infer<typeof createAppointmentGrantSchema>;
export type ListAppointmentGrantsQuery = z.infer<typeof listAppointmentGrantsQuerySchema>;

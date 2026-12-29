import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { z } from 'zod';

const optionalTrimmedQuery = (max: number, label: string) =>
    z
        .string()
        .trim()
        .max(max, `${label} deve ter no máximo ${max} caracteres.`)
        .optional()
        .transform((value) => (value === '' ? undefined : value));

const optionalBooleanQuery = z.preprocess(
    (value) => {
        if (value === undefined || value === '') return undefined;
        if (value === true || value === 'true') return true;
        if (value === false || value === 'false') return false;
        return value;
    },
    z.boolean({ message: 'Valor booleano inválido.' }).optional(),
);

const noticeTitleSchema = z
    .string({ message: 'O título do aviso é obrigatório.' })
    .trim()
    .min(2, 'O título do aviso deve ter no mínimo 2 caracteres.')
    .max(150, 'O título do aviso deve ter no máximo 150 caracteres.');

const noticeMessageSchema = z
    .string({ message: 'A mensagem do aviso é obrigatória.' })
    .trim()
    .min(1, 'A mensagem do aviso é obrigatória.')
    .max(5000, 'A mensagem do aviso deve ter no máximo 5000 caracteres.');

const noticeAudienceTypeSchema = z.enum(['all', 'departments', 'users'], {
    message: 'Público do aviso inválido.',
});

const audienceIdsSchema = z
    .array(z.uuid('Cada ID de público deve ser um UUID válido.'), {
        message: 'Lista de IDs de público inválida.',
    })
    .max(500, 'Máximo de 500 destinatários por aviso.');

const expiresAtSchema = z
    .union([z.iso.datetime({ message: 'Informe uma data e hora de expiração válidas.' }), z.null()])
    .optional()
    .transform((value) => (typeof value === 'string' ? new Date(value) : value));

const assertAudienceIds = (data: { audienceType?: 'all' | 'departments' | 'users'; departmentIds?: string[]; userIds?: string[] }, ctx: z.RefinementCtx, isCreate: boolean) => {
    if (data.audienceType === 'departments' && (isCreate || data.departmentIds !== undefined) && (data.departmentIds?.length ?? 0) === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['departmentIds'],
            message: 'Selecione ao menos um departamento.',
        });
    }

    if (data.audienceType === 'users' && (isCreate || data.userIds !== undefined) && (data.userIds?.length ?? 0) === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['userIds'],
            message: 'Selecione ao menos um usuário.',
        });
    }
};

export const createNoticeSchema = z
    .object({
        title: noticeTitleSchema,
        message: noticeMessageSchema,
        audienceType: noticeAudienceTypeSchema.optional().default('all'),
        departmentIds: audienceIdsSchema.optional(),
        userIds: audienceIdsSchema.optional(),
        isBlocking: z.boolean({ message: 'Valor inválido para aviso bloqueante.' }).optional().default(false),
        isActive: z.boolean({ message: 'Valor inválido para status do aviso.' }).optional().default(true),
        expiresAt: expiresAtSchema,
    })
    .superRefine((data, ctx) => assertAudienceIds(data, ctx, true));

export const updateNoticeSchema = z
    .object({
        title: noticeTitleSchema.optional(),
        message: noticeMessageSchema.optional(),
        audienceType: noticeAudienceTypeSchema.optional(),
        departmentIds: audienceIdsSchema.optional(),
        userIds: audienceIdsSchema.optional(),
        isBlocking: z.boolean({ message: 'Valor inválido para aviso bloqueante.' }).optional(),
        isActive: z.boolean({ message: 'Valor inválido para status do aviso.' }).optional(),
        expiresAt: expiresAtSchema,
    })
    .superRefine((data, ctx) => {
        const hasField = Object.values(data).some((value) => value !== undefined);
        if (!hasField) {
            ctx.addIssue({
                code: 'custom',
                message: 'Nenhum campo foi enviado para atualização.',
            });
            return;
        }
        assertAudienceIds(data, ctx, false);
    });

export const noticesListQuerySchema = createPaginationSchema().extend({
    search: optionalTrimmedQuery(150, 'A busca'),
    isActive: optionalBooleanQuery,
    isBlocking: optionalBooleanQuery,
});

export type CreateNoticeSchema = z.infer<typeof createNoticeSchema>;
export type UpdateNoticeSchema = z.infer<typeof updateNoticeSchema>;
export type NoticesListQuery = z.infer<typeof noticesListQuerySchema>;

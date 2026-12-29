import { createPaginationSchema } from '@/common/schemas/common.schemas';
import { professionalPayoutStatus } from '@/database/schemas/financial.schema';
import { createQueryDateSchema, parseIsoCalendarDate, parseStrictIsoTimestamp } from '@/modules/patients/registration/patients.schemas';
import { z } from 'zod';
import { departmentIdsQuerySchema } from './financial-query.schemas';

const optionalTrimmedString = (maxLength: number) =>
    z.preprocess(
        (val) => {
            if (val === undefined) return undefined;
            if (val === null) return null;
            if (typeof val === 'string') {
                const trimmed = val.trim();
                return trimmed === '' ? null : trimmed;
            }
            return val;
        },
        z.string().max(maxLength, `O campo deve ter no máximo ${maxLength} caracteres.`).nullable().optional(),
    );

const calendarDateSchema = (label: string) =>
    z
        .string({ message: `${label} é obrigatória.` })
        .trim()
        .refine((val) => parseIsoCalendarDate(val) !== null, `${label} deve estar no formato YYYY-MM-DD válido.`);

const strictTimestampOptional = z.union([
    z.date(),
    z
        .string()
        .trim()
        .min(1)
        .refine((val) => parseStrictIsoTimestamp(val) !== null, 'Data de pagamento inválida.')
        .transform((val) => parseStrictIsoTimestamp(val)!),
]);

const MAX_STATEMENT_SPAN_MS = 366 * 24 * 60 * 60 * 1000;

export const payoutStatementQuerySchema = z
    .object({
        professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
        departmentIds: departmentIdsQuerySchema,
        startDate: createQueryDateSchema('start', 'A data inicial'),
        endDate: createQueryDateSchema('end', 'A data final'),
    })
    .superRefine((data, ctx) => {
        if (data.startDate && data.endDate && data.startDate.getTime() > data.endDate.getTime()) {
            ctx.addIssue({
                code: 'custom',
                path: ['endDate'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
        } else if (data.startDate && data.endDate && data.endDate.getTime() - data.startDate.getTime() > MAX_STATEMENT_SPAN_MS) {
            ctx.addIssue({
                code: 'custom',
                path: ['endDate'],
                message: 'O período do extrato não pode exceder 366 dias.',
            });
        }
    });

export const professionalPayoutsListQuerySchema = createPaginationSchema(20, 100, 500)
    .extend({
        professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
        departmentIds: departmentIdsQuerySchema,
        status: z.enum(professionalPayoutStatus.enumValues, { message: 'Situação do lote inválida.' }).optional(),
        startDate: createQueryDateSchema('start', 'A data inicial'),
        endDate: createQueryDateSchema('end', 'A data final'),
    })
    .superRefine((data, ctx) => {
        if (data.startDate && data.endDate && data.startDate.getTime() > data.endDate.getTime()) {
            ctx.addIssue({
                code: 'custom',
                path: ['endDate'],
                message: 'A data inicial não pode ser posterior à data final.',
            });
        }
    });

export const createProfessionalPayoutSchema = z
    .object({
        professionalId: z.uuid('Selecione um profissional válido.'),
        periodStart: calendarDateSchema('A data inicial do período'),
        periodEnd: calendarDateSchema('A data final do período'),
        itemIds: z.array(z.uuid('ID de item inválido.')).min(1, 'Selecione ao menos um item.').max(500, 'Máximo de 500 itens por lote.').optional(),
        paidAt: strictTimestampOptional.optional(),
        notes: optionalTrimmedString(500),
    })
    .superRefine((data, ctx) => {
        if (data.periodEnd < data.periodStart) {
            ctx.addIssue({
                code: 'custom',
                path: ['periodEnd'],
                message: 'A data final do período não pode ser anterior à data inicial.',
            });
            return;
        }
        const startMs = Date.parse(`${data.periodStart}T00:00:00Z`);
        const endMs = Date.parse(`${data.periodEnd}T00:00:00Z`);
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs - startMs > 366 * 86_400_000) {
            ctx.addIssue({
                code: 'custom',
                path: ['periodEnd'],
                message: 'O período de fechamento de repasse não pode ultrapassar 366 dias.',
            });
        }
    });

export const reopenProfessionalPayoutSchema = z.object({
    reason: z
        .string({ message: 'Informe o motivo do estorno.' })
        .trim()
        .min(3, 'O motivo do estorno deve ter ao menos 3 caracteres.')
        .max(300, 'O motivo do estorno deve ter no máximo 300 caracteres.'),
});

export type PayoutStatementQuery = z.infer<typeof payoutStatementQuerySchema>;
export type ProfessionalPayoutsListQuery = z.infer<typeof professionalPayoutsListQuerySchema>;

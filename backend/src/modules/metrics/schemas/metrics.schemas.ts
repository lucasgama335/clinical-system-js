import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const booleanQuerySchema = z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return value;
}, z.boolean());

const dateOnlyOptionalSchema = z
    .string()
    .trim()
    .regex(DATE_REGEX, 'Use uma data no formato YYYY-MM-DD.')
    .optional();

const datesRefine = (
    data: { startDate?: string; endDate?: string },
    ctx: z.RefinementCtx,
) => {
    if (!data.startDate || !data.endDate) return;
    const start = Date.parse(`${data.startDate}T00:00:00Z`);
    const end = Date.parse(`${data.endDate}T00:00:00Z`);
    if (Number.isNaN(start) || Number.isNaN(end)) return;
    if (start > end) {
        ctx.addIssue({
            code: 'custom',
            path: ['endDate'],
            message: 'A data final deve ser igual ou posterior à data inicial.',
        });
        return;
    }
    const days = Math.floor((end - start) / 86_400_000) + 1;
    if (days > 731) {
        ctx.addIssue({
            code: 'custom',
            path: ['endDate'],
            message: 'O intervalo máximo permitido é de 24 meses (731 dias).',
        });
    }
};

const commonMetricsFields = {
    startDate: dateOnlyOptionalSchema,
    endDate: dateOnlyOptionalSchema,
    departmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
    professionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    billingType: z.enum(['all', 'private', 'insurance']).default('all'),
    financialBasis: z.enum(['paid', 'all_active']).default('paid'),
    payoutBasis: z.enum(['accrual', 'cash']).default('accrual'),
    refresh: booleanQuerySchema.optional(),
};

export const metricsOverviewQuerySchema = z
    .object({
        ...commonMetricsFields,
        comparePrevious: booleanQuerySchema.default(true),
    })
    .superRefine(datesRefine);

export const metricsRankingQuerySchema = z
    .object({
        ...commonMetricsFields,
        sortBy: z
            .enum([
                'appointments',
                'completed',
                'evasionCount',
                'evasionRate',
                'clinicRevenue',
                'grossRevenue',
                'payoutsGenerated',
                'payoutsPaid',
            ])
            .default('appointments'),
        sortDir: z.enum(['desc', 'asc']).default('desc'),
        minAppointments: z.coerce
            .number()
            .int('minAppointments deve ser um número inteiro.')
            .min(0)
            .max(1_000_000)
            .optional(),
        limit: z.coerce
            .number()
            .int('O limite por página deve ser um número inteiro.')
            .min(1)
            .max(100)
            .default(20),
        page: z.coerce
            .number()
            .int('A página deve ser um número inteiro.')
            .min(1)
            .default(1),
    })
    .superRefine(datesRefine);

export const inactivePatientsBaseQuerySchema = z.object({
    preset: z.enum(['3m', '6m', '1y', 'custom']).default('3m'),
    inactiveDays: z.coerce
        .number()
        .int('inactiveDays deve ser um número inteiro.')
        .min(1)
        .max(3650)
        .optional(),
    inactiveSince: dateOnlyOptionalSchema,
    excludeWithFutureAppointment: booleanQuerySchema.default(true),
    activityScope: z.enum(['all', 'previously_attended', 'never_attended']).default('all'),
    lastDepartmentId: z.uuid('O ID do departamento não é um UUID válido.').optional(),
    lastProfessionalId: z.uuid('O ID do profissional não é um UUID válido.').optional(),
    coverageType: z.enum(['all', 'particular', 'convenio']).default('all'),
    search: z
        .string()
        .trim()
        .max(120, 'A busca deve ter no máximo 120 caracteres.')
        .optional()
        .transform((value) => (value === '' ? undefined : value)),
    refresh: booleanQuerySchema.optional(),
});

export const inactivePatientsSummaryQuerySchema = inactivePatientsBaseQuerySchema.superRefine(
    (data, ctx) => {
        if (data.preset === 'custom' && !data.inactiveDays && !data.inactiveSince) {
            ctx.addIssue({
                code: 'custom',
                path: ['inactiveDays'],
                message: 'Informe inactiveDays ou inactiveSince para o período customizado.',
            });
        }
    },
);

export const inactivePatientsListQuerySchema = inactivePatientsBaseQuerySchema
    .extend({
        sortBy: z.enum(['lastActivityAsc', 'lastActivityDesc', 'nameAsc']).default('lastActivityAsc'),
        limit: z.coerce
            .number()
            .int('O limite por página deve ser um número inteiro.')
            .min(1)
            .max(100)
            .default(20),
        page: z.coerce
            .number()
            .int('A página deve ser um número inteiro.')
            .min(1)
            .default(1),
    })
    .superRefine((data, ctx) => {
        if (data.preset === 'custom' && !data.inactiveDays && !data.inactiveSince) {
            ctx.addIssue({
                code: 'custom',
                path: ['inactiveDays'],
                message: 'Informe inactiveDays ou inactiveSince para o período customizado.',
            });
        }
    });

export const inactivePatientsExportQuerySchema = inactivePatientsBaseQuerySchema
    .extend({
        sortBy: z.enum(['lastActivityAsc', 'lastActivityDesc', 'nameAsc']).default('lastActivityAsc'),
    })
    .superRefine((data, ctx) => {
        if (data.preset === 'custom' && !data.inactiveDays && !data.inactiveSince) {
            ctx.addIssue({
                code: 'custom',
                path: ['inactiveDays'],
                message: 'Informe inactiveDays ou inactiveSince para o período customizado.',
            });
        }
    });

export type MetricsOverviewQuery = z.infer<typeof metricsOverviewQuerySchema>;
export type MetricsRankingQuery = z.infer<typeof metricsRankingQuerySchema>;
export type InactivePatientsSummaryQuery = z.infer<typeof inactivePatientsSummaryQuerySchema>;
export type InactivePatientsListQuery = z.infer<typeof inactivePatientsListQuerySchema>;
export type InactivePatientsExportQuery = z.infer<typeof inactivePatientsExportQuerySchema>;

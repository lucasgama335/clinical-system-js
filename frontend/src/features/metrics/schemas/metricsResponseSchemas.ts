import { paginationMetaSchema } from '@/shared/validations/apiSchemas';
import { z } from 'zod';

export const metricsMetricValueSchema = z.object({
    value: z.number(),
    previousValue: z.number().nullable(),
    deltaPct: z.number().nullable(),
});

export const metricsFinancialKpisSchema = z.object({
    grossRevenueCents: metricsMetricValueSchema,
    netRevenueCents: metricsMetricValueSchema,
    clinicRevenueCents: metricsMetricValueSchema,
    payoutsGeneratedCents: metricsMetricValueSchema,
    payoutsPaidCents: metricsMetricValueSchema,
    avgTicketCents: metricsMetricValueSchema,
});

export const metricsOverviewKpisSchema = z.object({
    totalAppointments: metricsMetricValueSchema,
    completedAppointments: metricsMetricValueSchema,
    attendanceRatePct: metricsMetricValueSchema,
    noShowCount: metricsMetricValueSchema,
    cancelledCount: metricsMetricValueSchema,
    evasionCount: metricsMetricValueSchema,
    evasionRatePct: metricsMetricValueSchema,
    avgAttendanceDurationSeconds: metricsMetricValueSchema,
    avgWaitSeconds: metricsMetricValueSchema,
    inactivePatients90dCount: metricsMetricValueSchema,
    financial: metricsFinancialKpisSchema.nullable(),
});

export const metricsOverviewSeriesPointSchema = z.object({
    period: z.string(),
    label: z.string(),
    appointments: z.number(),
    completed: z.number(),
    evasion: z.number(),
    clinicRevenueCents: z.number().optional(),
    payoutsGeneratedCents: z.number().optional(),
});

export const metricsOverviewResponseSchema = z.object({
    meta: z.object({
        startDate: z.string(),
        endDate: z.string(),
        previousStartDate: z.string(),
        previousEndDate: z.string(),
        granularity: z.enum(['day', 'week', 'month']),
        financialBasis: z.enum(['paid', 'all_active']),
        payoutBasis: z.enum(['accrual', 'cash']),
        canViewFinancial: z.boolean(),
        generatedAt: z.string(),
        cached: z.boolean(),
    }),
    kpis: metricsOverviewKpisSchema,
    series: z.array(metricsOverviewSeriesPointSchema),
});

export const metricsRankingFinancialSchema = z.object({
    grossRevenueCents: z.number(),
    netRevenueCents: z.number(),
    clinicRevenueCents: z.number(),
    payoutsGeneratedCents: z.number(),
    payoutsSettledCents: z.number(),
    payoutsPendingCents: z.number(),
    payoutsPaidInPeriodCents: z.number(),
    avgTicketCents: z.number(),
});

export const metricsRankingItemSchema = z.object({
    id: z.string(),
    name: z.string(),
    isUnassigned: z
        .boolean()
        .optional()
        .transform((value) => value ?? false),
    appointmentsCount: z.number(),
    completedCount: z.number(),
    attendanceRatePct: z.number(),
    noShowCount: z.number(),
    cancelledCount: z.number(),
    evasionCount: z.number(),
    evasionRatePct: z.number(),
    avgAttendanceDurationSeconds: z.number().nullable(),
    avgWaitSeconds: z.number().nullable(),
    financial: metricsRankingFinancialSchema.nullable(),
});

export const metricsRankingTotalsSchema = z.object({
    appointmentsCount: z.number(),
    completedCount: z.number(),
    noShowCount: z.number(),
    cancelledCount: z.number(),
    evasionCount: z.number(),
    grossRevenueCents: z.number(),
    netRevenueCents: z.number(),
    clinicRevenueCents: z.number(),
    payoutsGeneratedCents: z.number(),
    payoutsSettledCents: z.number(),
    payoutsPendingCents: z.number(),
    payoutsPaidInPeriodCents: z.number(),
});

export const metricsRankingSortBySchema = z.enum([
    'appointments',
    'completed',
    'evasionCount',
    'evasionRate',
    'clinicRevenue',
    'grossRevenue',
    'payoutsGenerated',
    'payoutsPaid',
]);

export const metricsRankingResponseSchema = z.object({
    items: z.array(metricsRankingItemSchema),
    totals: metricsRankingTotalsSchema,
    pagination: paginationMetaSchema,
    meta: z.object({
        startDate: z.string(),
        endDate: z.string(),
        sortBy: metricsRankingSortBySchema,
        sortDir: z.enum(['desc', 'asc']),
        minAppointments: z.number(),
        financialBasis: z.enum(['paid', 'all_active']),
        payoutBasis: z.enum(['accrual', 'cash']),
        canViewFinancial: z.boolean(),
        generatedAt: z.string(),
        cached: z.boolean(),
    }),
});

const inactiveSummaryFields = {
    totalMatching: z.number(),
    count3m: z.number(),
    count6m: z.number(),
    count1y: z.number(),
    cutoffDate: z.string(),
};

export const inactivePatientsSummaryResponseSchema = z.object({
    ...inactiveSummaryFields,
    cached: z
        .boolean()
        .optional()
        .transform((value) => value ?? false),
});

export const inactivePatientItemSchema = z.object({
    patientId: z.string(),
    fullName: z.string(),
    socialName: z.string().nullable(),
    phone: z.string(),
    email: z.string().nullable(),
    coverageType: z.enum(['particular', 'convenio']),
    insuranceName: z.string().nullable(),
    createdAt: z.string(),
    lastActivityAt: z.string().nullable(),
    lastActivityType: z.string().nullable(),
    lastCompletedAppointmentAt: z.string().nullable(),
    daysInactive: z.number(),
    lastDepartmentName: z.string().nullable(),
    lastProfessionalName: z.string().nullable(),
    hasFutureAppointment: z.boolean(),
});

export const inactivePatientsListResponseSchema = z.object({
    summary: z.object(inactiveSummaryFields),
    items: z.array(inactivePatientItemSchema),
    pagination: paginationMetaSchema,
    meta: z.object({
        preset: z.enum(['3m', '6m', '1y', 'custom']),
        excludeWithFutureAppointment: z.boolean(),
        activityScope: z.enum(['all', 'previously_attended', 'never_attended']),
        coverageType: z.enum(['all', 'particular', 'convenio']),
        sortBy: z.enum(['lastActivityAsc', 'lastActivityDesc', 'nameAsc']),
        generatedAt: z.string(),
    }),
});

export type MetricsOverviewResponse = z.infer<typeof metricsOverviewResponseSchema>;
export type MetricsRankingResponse = z.infer<typeof metricsRankingResponseSchema>;
export type MetricsRankingItem = z.infer<typeof metricsRankingItemSchema>;
export type MetricsRankingTotals = z.infer<typeof metricsRankingTotalsSchema>;
export type InactivePatientsSummaryResponse = z.infer<
    typeof inactivePatientsSummaryResponseSchema
>;
export type InactivePatientsListResponse = z.infer<typeof inactivePatientsListResponseSchema>;
export type InactivePatientItem = z.infer<typeof inactivePatientItemSchema>;

import { escapeLikePattern } from '@/common/utils/escape-like';
import { CLINIC_TIMEZONE } from '@/modules/patients/registration/patients.schemas';
import { DatabaseType, TransactionClient } from '@/database';
import { sql, type SQL } from 'drizzle-orm';
import type { InactivePatientItem, InactivePatientsFilters, MetricsAppointmentAggregate, MetricsFinancialAggregate, MetricsGranularity, MetricsPeriodFilters } from '../types';

function toNumber(value: unknown): number {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return 0;
}

function toNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const parsed = toNumber(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function extractRows<T>(result: unknown): T[] {
    if (Array.isArray(result)) return result as T[];
    const maybe = result as { rows?: T[] } | null;
    return maybe?.rows ?? [];
}

function toIsoString(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    return String(value);
}

function bucketExpression(granularity: MetricsGranularity, column: SQL): SQL {
    if (granularity === 'month') {
        return sql`to_char(date_trunc('month', ${column} AT TIME ZONE ${CLINIC_TIMEZONE}), 'YYYY-MM-01')`;
    }
    if (granularity === 'week') {
        return sql`to_char(date_trunc('week', ${column} AT TIME ZONE ${CLINIC_TIMEZONE}), 'YYYY-MM-DD')`;
    }
    return sql`to_char(${column} AT TIME ZONE ${CLINIC_TIMEZONE}, 'YYYY-MM-DD')`;
}

export interface AppointmentStatsRow {
    id: string;
    name: string;
    appointmentsCount: number;
    completedCount: number;
    noShowCount: number;
    cancelledCount: number;
    avgAttendanceDurationSeconds: number | null;
    avgWaitSeconds: number | null;
}

export interface FinancialStatsRow {
    id: string;
    name: string;
    ordersCount: number;
    grossRevenueCents: number;
    netRevenueCents: number;
    clinicRevenueCents: number;
    payoutsGeneratedCents: number;
    payoutsSettledCents: number;
    payoutsPendingCents: number;
}

export interface PayoutPaidStatsRow {
    id: string;
    payoutsPaidInPeriodCents: number;
}

export interface MetricsRepository {
    withReadOnlyTransaction?<T>(work: (tx: TransactionClient) => Promise<T>): Promise<T>;
    getAppointmentSummary(filters: MetricsPeriodFilters, tx?: TransactionClient): Promise<MetricsAppointmentAggregate>;
    getFinancialSummary(filters: MetricsPeriodFilters, tx?: TransactionClient): Promise<MetricsFinancialAggregate>;
    getAppointmentSeries(filters: MetricsPeriodFilters, granularity: MetricsGranularity, tx?: TransactionClient): Promise<{ period: string; appointments: number; completed: number; evasion: number }[]>;
    getFinancialSeries(filters: MetricsPeriodFilters, granularity: MetricsGranularity, tx?: TransactionClient): Promise<{ period: string; clinicRevenueCents: number; payoutsGeneratedCents: number }[]>;
    getProfessionalAppointmentStats(filters: MetricsPeriodFilters): Promise<AppointmentStatsRow[]>;
    getProfessionalFinancialStats(filters: MetricsPeriodFilters): Promise<FinancialStatsRow[]>;
    getProfessionalPaidPayoutStats(filters: MetricsPeriodFilters): Promise<PayoutPaidStatsRow[]>;
    getDepartmentAppointmentStats(filters: MetricsPeriodFilters): Promise<AppointmentStatsRow[]>;
    getDepartmentFinancialStats(filters: MetricsPeriodFilters): Promise<FinancialStatsRow[]>;
    getDepartmentPaidPayoutStats(filters: MetricsPeriodFilters): Promise<PayoutPaidStatsRow[]>;
    countInactivePatients(cutoffDate: Date, filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>, tx?: TransactionClient): Promise<number>;
    countInactivePatientsBatch?(
        cutoffs: { current: Date; m3: Date; m6: Date; m12: Date },
        filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>,
        tx?: TransactionClient,
    ): Promise<{ totalMatching: number; count3m: number; count6m: number; count1y: number }>;
    listInactivePatients(filters: InactivePatientsFilters, limit: number, offset: number): Promise<InactivePatientItem[]>;
}

export class DrizzleMetricsRepository implements MetricsRepository {
    constructor(private readonly db: DatabaseType) {}

    private async runReadOnly<T>(work: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.db.transaction(async (tx) => {
            await tx.execute(sql`SET TRANSACTION READ ONLY`);
            await tx.execute(sql`SET LOCAL statement_timeout = '8000ms'`);
            return work(tx);
        });
    }

    async withReadOnlyTransaction<T>(work: (tx: TransactionClient) => Promise<T>): Promise<T> {
        return this.runReadOnly(work);
    }

    private async executeReadOnly<T>(tx: TransactionClient | undefined, work: (executor: TransactionClient) => Promise<T>): Promise<T> {
        if (tx) {
            return work(tx);
        }
        return this.runReadOnly(work);
    }

    private appointmentWhere(filters: MetricsPeriodFilters, alias = 'a'): SQL {
        return sql`
            ${sql.raw(alias)}.starts_at >= ${filters.startDate}
            AND ${sql.raw(alias)}.starts_at <= ${filters.endDate}
            AND ${sql.raw(alias)}.status <> 'waitlist'
            AND (${filters.departmentId ?? null}::uuid IS NULL OR ${sql.raw(alias)}.department_id = ${filters.departmentId ?? null}::uuid)
            AND (${filters.professionalId ?? null}::uuid IS NULL OR ${sql.raw(alias)}.professional_id = ${filters.professionalId ?? null}::uuid)
        `;
    }

    private financialWhere(filters: MetricsPeriodFilters, orderAlias = 'fo', itemAlias = 'foi'): SQL {
        const statusCondition = filters.financialBasis === 'paid' ? sql`${sql.raw(orderAlias)}.status = 'paid'` : sql`${sql.raw(orderAlias)}.status <> 'cancelled'`;
        const billingCondition = filters.billingType === 'all' ? sql`TRUE` : sql`${sql.raw(orderAlias)}.billing_type = ${filters.billingType}`;
        return sql`
            ${sql.raw(orderAlias)}.occurred_at >= ${filters.startDate}
            AND ${sql.raw(orderAlias)}.occurred_at <= ${filters.endDate}
            AND ${statusCondition}
            AND ${billingCondition}
            AND (${filters.departmentId ?? null}::uuid IS NULL OR ${sql.raw(itemAlias)}.department_id = ${filters.departmentId ?? null}::uuid)
            AND (${filters.professionalId ?? null}::uuid IS NULL OR ${sql.raw(itemAlias)}.professional_id = ${filters.professionalId ?? null}::uuid)
        `;
    }

    async getAppointmentSummary(filters: MetricsPeriodFilters, tx?: TransactionClient): Promise<MetricsAppointmentAggregate> {
        const result = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT
                COUNT(*)::int AS total_appointments,
                COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed_count,
                COUNT(*) FILTER (WHERE a.status = 'no_show')::int AS no_show_count,
                COUNT(*) FILTER (WHERE a.status = 'cancelled')::int AS cancelled_count,
                AVG(a.attendance_duration_seconds) FILTER (
                    WHERE a.status = 'completed' AND a.attendance_duration_seconds IS NOT NULL
                ) AS avg_attendance_duration_seconds,
                AVG(EXTRACT(EPOCH FROM (a.in_progress_at - a.waiting_room_at))) FILTER (
                    WHERE a.waiting_room_at IS NOT NULL
                      AND a.in_progress_at IS NOT NULL
                      AND a.in_progress_at >= a.waiting_room_at
                ) AS avg_wait_seconds
            FROM appointments a
            WHERE ${this.appointmentWhere(filters, 'a')}
        `),
        );
        const row = extractRows<Record<string, unknown>>(result)[0] ?? {};
        return {
            totalAppointments: toNumber(row.total_appointments),
            completedCount: toNumber(row.completed_count),
            noShowCount: toNumber(row.no_show_count),
            cancelledCount: toNumber(row.cancelled_count),
            avgAttendanceDurationSeconds: toNullableNumber(row.avg_attendance_duration_seconds),
            avgWaitSeconds: toNullableNumber(row.avg_wait_seconds),
        };
    }

    async getFinancialSummary(filters: MetricsPeriodFilters, tx?: TransactionClient): Promise<MetricsFinancialAggregate> {
        const revenueResult = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT
                COUNT(DISTINCT fo.id)::int AS orders_count,
                COALESCE(SUM(foi.gross_amount_cents), 0)::bigint AS gross_revenue_cents,
                COALESCE(SUM(foi.net_amount_cents), 0)::bigint AS net_revenue_cents,
                COALESCE(SUM(foi.clinic_amount_cents), 0)::bigint AS clinic_revenue_cents,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_generated_cents
            FROM financial_order_items foi
            INNER JOIN financial_orders fo ON fo.id = foi.order_id
            WHERE ${this.financialWhere(filters, 'fo', 'foi')}
        `),
        );
        const revenue = extractRows<Record<string, unknown>>(revenueResult)[0] ?? {};

        const payoutResult = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_paid_cents
            FROM financial_order_items foi
            INNER JOIN professional_payouts pp ON pp.id = foi.payout_id
            WHERE pp.status = 'paid'
              AND pp.paid_at >= ${filters.startDate}
              AND pp.paid_at <= ${filters.endDate}
              AND (${filters.departmentId ?? null}::uuid IS NULL OR foi.department_id = ${filters.departmentId ?? null}::uuid)
              AND (${filters.professionalId ?? null}::uuid IS NULL OR foi.professional_id = ${filters.professionalId ?? null}::uuid)
        `),
        );
        const payout = extractRows<Record<string, unknown>>(payoutResult)[0] ?? {};

        return {
            ordersCount: toNumber(revenue.orders_count),
            grossRevenueCents: toNumber(revenue.gross_revenue_cents),
            netRevenueCents: toNumber(revenue.net_revenue_cents),
            clinicRevenueCents: toNumber(revenue.clinic_revenue_cents),
            payoutsGeneratedCents: toNumber(revenue.payouts_generated_cents),
            payoutsPaidCents: toNumber(payout.payouts_paid_cents),
        };
    }

    async getAppointmentSeries(
        filters: MetricsPeriodFilters,
        granularity: MetricsGranularity,
        tx?: TransactionClient,
    ): Promise<{ period: string; appointments: number; completed: number; evasion: number }[]> {
        const bucket = bucketExpression(granularity, sql`a.starts_at`);
        const result = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT
                ${bucket} AS period,
                COUNT(*)::int AS appointments,
                COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed,
                COUNT(*) FILTER (WHERE a.status IN ('no_show', 'cancelled'))::int AS evasion
            FROM appointments a
            WHERE ${this.appointmentWhere(filters, 'a')}
            GROUP BY 1
            ORDER BY 1
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            period: String(row.period ?? ''),
            appointments: toNumber(row.appointments),
            completed: toNumber(row.completed),
            evasion: toNumber(row.evasion),
        }));
    }

    async getFinancialSeries(
        filters: MetricsPeriodFilters,
        granularity: MetricsGranularity,
        tx?: TransactionClient,
    ): Promise<{ period: string; clinicRevenueCents: number; payoutsGeneratedCents: number }[]> {
        const bucket = bucketExpression(granularity, sql`fo.occurred_at`);
        const result = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT
                ${bucket} AS period,
                COALESCE(SUM(foi.clinic_amount_cents), 0)::bigint AS clinic_revenue_cents,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_generated_cents
            FROM financial_order_items foi
            INNER JOIN financial_orders fo ON fo.id = foi.order_id
            WHERE ${this.financialWhere(filters, 'fo', 'foi')}
            GROUP BY 1
            ORDER BY 1
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            period: String(row.period ?? ''),
            clinicRevenueCents: toNumber(row.clinic_revenue_cents),
            payoutsGeneratedCents: toNumber(row.payouts_generated_cents),
        }));
    }

    async getProfessionalAppointmentStats(filters: MetricsPeriodFilters): Promise<AppointmentStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                a.professional_id::text AS id,
                COALESCE(NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), ''), MAX(a.professional_name), 'Profissional') AS name,
                COUNT(*)::int AS appointments_count,
                COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed_count,
                COUNT(*) FILTER (WHERE a.status = 'no_show')::int AS no_show_count,
                COUNT(*) FILTER (WHERE a.status = 'cancelled')::int AS cancelled_count,
                AVG(a.attendance_duration_seconds) FILTER (
                    WHERE a.status = 'completed' AND a.attendance_duration_seconds IS NOT NULL
                ) AS avg_attendance_duration_seconds,
                AVG(EXTRACT(EPOCH FROM (a.in_progress_at - a.waiting_room_at))) FILTER (
                    WHERE a.waiting_room_at IS NOT NULL
                      AND a.in_progress_at IS NOT NULL
                      AND a.in_progress_at >= a.waiting_room_at
                ) AS avg_wait_seconds
            FROM appointments a
            LEFT JOIN users u ON u.id = a.professional_id
            WHERE ${this.appointmentWhere(filters, 'a')}
              AND a.professional_id IS NOT NULL
            GROUP BY a.professional_id, u.first_name, u.last_name
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            name: String(row.name ?? 'Profissional'),
            appointmentsCount: toNumber(row.appointments_count),
            completedCount: toNumber(row.completed_count),
            noShowCount: toNumber(row.no_show_count),
            cancelledCount: toNumber(row.cancelled_count),
            avgAttendanceDurationSeconds: toNullableNumber(row.avg_attendance_duration_seconds),
            avgWaitSeconds: toNullableNumber(row.avg_wait_seconds),
        }));
    }

    async getProfessionalFinancialStats(filters: MetricsPeriodFilters): Promise<FinancialStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                foi.professional_id::text AS id,
                COALESCE(NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), ''), MAX(foi.professional_name), 'Profissional') AS name,
                COUNT(DISTINCT fo.id)::int AS orders_count,
                COALESCE(SUM(foi.gross_amount_cents), 0)::bigint AS gross_revenue_cents,
                COALESCE(SUM(foi.net_amount_cents), 0)::bigint AS net_revenue_cents,
                COALESCE(SUM(foi.clinic_amount_cents), 0)::bigint AS clinic_revenue_cents,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_generated_cents,
                COALESCE(SUM(foi.professional_amount_cents) FILTER (WHERE foi.payout_id IS NOT NULL), 0)::bigint AS payouts_settled_cents,
                COALESCE(SUM(foi.professional_amount_cents) FILTER (WHERE foi.payout_id IS NULL), 0)::bigint AS payouts_pending_cents
            FROM financial_order_items foi
            INNER JOIN financial_orders fo ON fo.id = foi.order_id
            LEFT JOIN users u ON u.id = foi.professional_id
            WHERE ${this.financialWhere(filters, 'fo', 'foi')}
              AND foi.professional_id IS NOT NULL
            GROUP BY foi.professional_id, u.first_name, u.last_name
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            name: String(row.name ?? 'Profissional'),
            ordersCount: toNumber(row.orders_count),
            grossRevenueCents: toNumber(row.gross_revenue_cents),
            netRevenueCents: toNumber(row.net_revenue_cents),
            clinicRevenueCents: toNumber(row.clinic_revenue_cents),
            payoutsGeneratedCents: toNumber(row.payouts_generated_cents),
            payoutsSettledCents: toNumber(row.payouts_settled_cents),
            payoutsPendingCents: toNumber(row.payouts_pending_cents),
        }));
    }

    async getProfessionalPaidPayoutStats(filters: MetricsPeriodFilters): Promise<PayoutPaidStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                foi.professional_id::text AS id,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_paid_in_period_cents
            FROM professional_payouts pp
            INNER JOIN financial_order_items foi ON foi.payout_id = pp.id
            WHERE pp.status = 'paid'
              AND pp.paid_at >= ${filters.startDate}
              AND pp.paid_at <= ${filters.endDate}
              AND (${filters.departmentId ?? null}::uuid IS NULL OR foi.department_id = ${filters.departmentId ?? null}::uuid)
              AND (${filters.professionalId ?? null}::uuid IS NULL OR foi.professional_id = ${filters.professionalId ?? null}::uuid)
            GROUP BY foi.professional_id
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            payoutsPaidInPeriodCents: toNumber(row.payouts_paid_in_period_cents),
        }));
    }

    async getDepartmentAppointmentStats(filters: MetricsPeriodFilters): Promise<AppointmentStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                COALESCE(a.department_id::text, 'unassigned') AS id,
                COALESCE(MAX(d.name::text), MAX(a.department_name::text), 'Sem departamento') AS name,
                COUNT(*)::int AS appointments_count,
                COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed_count,
                COUNT(*) FILTER (WHERE a.status = 'no_show')::int AS no_show_count,
                COUNT(*) FILTER (WHERE a.status = 'cancelled')::int AS cancelled_count,
                AVG(a.attendance_duration_seconds) FILTER (
                    WHERE a.status = 'completed' AND a.attendance_duration_seconds IS NOT NULL
                ) AS avg_attendance_duration_seconds,
                AVG(EXTRACT(EPOCH FROM (a.in_progress_at - a.waiting_room_at))) FILTER (
                    WHERE a.waiting_room_at IS NOT NULL
                      AND a.in_progress_at IS NOT NULL
                      AND a.in_progress_at >= a.waiting_room_at
                ) AS avg_wait_seconds
            FROM appointments a
            LEFT JOIN departments d ON d.id = a.department_id
            WHERE ${this.appointmentWhere(filters, 'a')}
            GROUP BY COALESCE(a.department_id::text, 'unassigned')
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            name: String(row.name ?? 'Sem departamento'),
            appointmentsCount: toNumber(row.appointments_count),
            completedCount: toNumber(row.completed_count),
            noShowCount: toNumber(row.no_show_count),
            cancelledCount: toNumber(row.cancelled_count),
            avgAttendanceDurationSeconds: toNullableNumber(row.avg_attendance_duration_seconds),
            avgWaitSeconds: toNullableNumber(row.avg_wait_seconds),
        }));
    }

    async getDepartmentFinancialStats(filters: MetricsPeriodFilters): Promise<FinancialStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                COALESCE(foi.department_id::text, 'unassigned') AS id,
                COALESCE(MAX(d.name::text), MAX(foi.department_name::text), 'Sem departamento') AS name,
                COUNT(DISTINCT fo.id)::int AS orders_count,
                COALESCE(SUM(foi.gross_amount_cents), 0)::bigint AS gross_revenue_cents,
                COALESCE(SUM(foi.net_amount_cents), 0)::bigint AS net_revenue_cents,
                COALESCE(SUM(foi.clinic_amount_cents), 0)::bigint AS clinic_revenue_cents,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_generated_cents,
                COALESCE(SUM(foi.professional_amount_cents) FILTER (WHERE foi.payout_id IS NOT NULL), 0)::bigint AS payouts_settled_cents,
                COALESCE(SUM(foi.professional_amount_cents) FILTER (WHERE foi.payout_id IS NULL), 0)::bigint AS payouts_pending_cents
            FROM financial_order_items foi
            INNER JOIN financial_orders fo ON fo.id = foi.order_id
            LEFT JOIN departments d ON d.id = foi.department_id
            WHERE ${this.financialWhere(filters, 'fo', 'foi')}
            GROUP BY COALESCE(foi.department_id::text, 'unassigned')
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            name: String(row.name ?? 'Sem departamento'),
            ordersCount: toNumber(row.orders_count),
            grossRevenueCents: toNumber(row.gross_revenue_cents),
            netRevenueCents: toNumber(row.net_revenue_cents),
            clinicRevenueCents: toNumber(row.clinic_revenue_cents),
            payoutsGeneratedCents: toNumber(row.payouts_generated_cents),
            payoutsSettledCents: toNumber(row.payouts_settled_cents),
            payoutsPendingCents: toNumber(row.payouts_pending_cents),
        }));
    }

    async getDepartmentPaidPayoutStats(filters: MetricsPeriodFilters): Promise<PayoutPaidStatsRow[]> {
        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                COALESCE(foi.department_id::text, 'unassigned') AS id,
                COALESCE(SUM(foi.professional_amount_cents), 0)::bigint AS payouts_paid_in_period_cents
            FROM professional_payouts pp
            INNER JOIN financial_order_items foi ON foi.payout_id = pp.id
            WHERE pp.status = 'paid'
              AND pp.paid_at >= ${filters.startDate}
              AND pp.paid_at <= ${filters.endDate}
              AND (${filters.departmentId ?? null}::uuid IS NULL OR foi.department_id = ${filters.departmentId ?? null}::uuid)
              AND (${filters.professionalId ?? null}::uuid IS NULL OR foi.professional_id = ${filters.professionalId ?? null}::uuid)
            GROUP BY COALESCE(foi.department_id::text, 'unassigned')
        `),
        );
        return extractRows<Record<string, unknown>>(result).map((row) => ({
            id: String(row.id),
            payoutsPaidInPeriodCents: toNumber(row.payouts_paid_in_period_cents),
        }));
    }

    private buildInactiveBaseConditions(filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>): SQL {
        const conditions: SQL[] = [
            sql`(${filters.lastDepartmentId ?? null}::uuid IS NULL OR p.last_department_id = ${filters.lastDepartmentId ?? null}::uuid)`,
            sql`(${filters.lastProfessionalId ?? null}::uuid IS NULL OR p.last_professional_id = ${filters.lastProfessionalId ?? null}::uuid)`,
            filters.coverageType === 'all' ? sql`TRUE` : sql`p.coverage_type = ${filters.coverageType}`,
            filters.activityScope === 'previously_attended'
                ? sql`p.last_completed_appointment_at IS NOT NULL`
                : filters.activityScope === 'never_attended'
                  ? sql`p.last_completed_appointment_at IS NULL`
                  : sql`TRUE`,
            filters.excludeWithFutureAppointment
                ? sql`NOT EXISTS (
                    SELECT 1 FROM appointments a
                    WHERE a.patient_id = p.id
                      AND a.starts_at > NOW()
                      AND a.status IN ('scheduled', 'rescheduled', 'confirmed')
                  )`
                : sql`TRUE`,
        ];
        if (filters.search) {
            const pattern = `%${escapeLikePattern(filters.search.trim())}%`;
            conditions.push(sql`(
                p.full_name ILIKE ${pattern}
                OR COALESCE(p.social_name, '') ILIKE ${pattern}
                OR p.phone ILIKE ${pattern}
                OR p.cpf ILIKE ${pattern}
            )`);
        }
        return sql.join(conditions, sql` AND `);
    }

    private buildInactiveWhere(cutoffDate: Date, filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>): SQL {
        return sql`COALESCE(p.last_activity_at, p.created_at) <= ${cutoffDate} AND ${this.buildInactiveBaseConditions(filters)}`;
    }

    async countInactivePatients(cutoffDate: Date, filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>, tx?: TransactionClient): Promise<number> {
        const result = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT COUNT(*)::int AS total
            FROM patients p
            WHERE ${this.buildInactiveWhere(cutoffDate, filters)}
        `),
        );
        return toNumber(extractRows<Record<string, unknown>>(result)[0]?.total);
    }

    async countInactivePatientsBatch(
        cutoffs: { current: Date; m3: Date; m6: Date; m12: Date },
        filters: Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'>,
        tx?: TransactionClient,
    ): Promise<{ totalMatching: number; count3m: number; count6m: number; count1y: number }> {
        const maxCutoff = new Date(Math.max(cutoffs.current.getTime(), cutoffs.m3.getTime(), cutoffs.m6.getTime(), cutoffs.m12.getTime()));
        const result = await this.executeReadOnly(tx, (executor) =>
            executor.execute(sql`
            SELECT
                COUNT(*) FILTER (WHERE COALESCE(p.last_activity_at, p.created_at) <= ${cutoffs.current})::int AS total_matching,
                COUNT(*) FILTER (WHERE COALESCE(p.last_activity_at, p.created_at) <= ${cutoffs.m3})::int AS count_3m,
                COUNT(*) FILTER (WHERE COALESCE(p.last_activity_at, p.created_at) <= ${cutoffs.m6})::int AS count_6m,
                COUNT(*) FILTER (WHERE COALESCE(p.last_activity_at, p.created_at) <= ${cutoffs.m12})::int AS count_1y
            FROM patients p
            WHERE COALESCE(p.last_activity_at, p.created_at) <= ${maxCutoff}
              AND ${this.buildInactiveBaseConditions(filters)}
        `),
        );
        const row = extractRows<Record<string, unknown>>(result)[0] ?? {};
        return {
            totalMatching: toNumber(row.total_matching),
            count3m: toNumber(row.count_3m),
            count6m: toNumber(row.count_6m),
            count1y: toNumber(row.count_1y),
        };
    }

    async listInactivePatients(filters: InactivePatientsFilters, limit: number, offset: number): Promise<InactivePatientItem[]> {
        const orderBy =
            filters.sortBy === 'nameAsc'
                ? sql`lower(p.full_name) ASC, p.id ASC`
                : filters.sortBy === 'lastActivityDesc'
                  ? sql`COALESCE(p.last_activity_at, p.created_at) DESC, p.id DESC`
                  : sql`COALESCE(p.last_activity_at, p.created_at) ASC, p.id ASC`;

        const result = await this.runReadOnly((tx) =>
            tx.execute(sql`
            SELECT
                p.id AS patient_id,
                p.full_name,
                p.social_name,
                p.phone,
                p.email,
                p.coverage_type::text AS coverage_type,
                p.insurance_name,
                p.created_at,
                p.last_activity_at,
                p.last_activity_type,
                p.last_completed_appointment_at,
                GREATEST(
                    0,
                    FLOOR(EXTRACT(EPOCH FROM (NOW() - COALESCE(p.last_activity_at, p.created_at))) / 86400)
                )::int AS days_inactive,
                d.name AS last_department_name,
                COALESCE(NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), ''), NULL) AS last_professional_name,
                EXISTS (
                    SELECT 1 FROM appointments a
                    WHERE a.patient_id = p.id
                      AND a.starts_at > NOW()
                      AND a.status IN ('scheduled', 'rescheduled', 'confirmed')
                ) AS has_future_appointment
            FROM patients p
            LEFT JOIN departments d ON d.id = p.last_department_id
            LEFT JOIN users u ON u.id = p.last_professional_id
            WHERE ${this.buildInactiveWhere(filters.cutoffDate, filters)}
            ORDER BY ${orderBy}
            LIMIT ${limit} OFFSET ${offset}
        `),
        );

        return extractRows<Record<string, unknown>>(result).map((row) => ({
            patientId: String(row.patient_id),
            fullName: String(row.full_name ?? ''),
            socialName: row.social_name ? String(row.social_name) : null,
            phone: String(row.phone ?? ''),
            email: row.email ? String(row.email) : null,
            coverageType: row.coverage_type === 'convenio' ? 'convenio' : 'particular',
            insuranceName: row.insurance_name ? String(row.insurance_name) : null,
            createdAt: toIsoString(row.created_at) ?? new Date(0).toISOString(),
            lastActivityAt: toIsoString(row.last_activity_at),
            lastActivityType: row.last_activity_type ? String(row.last_activity_type) : null,
            lastCompletedAppointmentAt: toIsoString(row.last_completed_appointment_at),
            daysInactive: toNumber(row.days_inactive),
            lastDepartmentName: row.last_department_name ? String(row.last_department_name) : null,
            lastProfessionalName: row.last_professional_name ? String(row.last_professional_name) : null,
            hasFutureAppointment: Boolean(row.has_future_appointment),
        }));
    }
}

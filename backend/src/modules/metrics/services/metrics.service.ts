import { PERMISSIONS } from '@/common/constants/permissions';
import { AppError } from '@/common/exceptions/AppError';
import { clinicDateBoundaryToDate } from '@/modules/appointments/schemas/appointments.schemas';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientViewDedupeCache } from '@/modules/patients/shared/view-dedupe';
import { shouldAuditPatientView } from '@/modules/patients/shared/view-dedupe';
import { getTodayClinicIsoDate } from '@/modules/patients/registration/patients.schemas';
import type { IUserPermissionsProvider } from '@/modules/user-access/providers/user-access.provider';
import { createHash } from 'node:crypto';
import type { AppointmentStatsRow, FinancialStatsRow, MetricsRepository } from '../repositories/metrics.repository';
import type { InactivePatientsExportQuery, InactivePatientsListQuery, InactivePatientsSummaryQuery, MetricsOverviewQuery, MetricsRankingQuery } from '../schemas/metrics.schemas';
import type {
    InactivePatientItem,
    InactivePatientsActivityScope,
    InactivePatientsCoverageType,
    InactivePatientsFilters,
    InactivePatientsSortBy,
    MetricsBillingType,
    MetricsFinancialBasis,
    MetricsGranularity,
    MetricsPeriodFilters,
    MetricsPayoutBasis,
    MetricsRankingItem,
    MetricsRankingSortBy,
    MetricsRankingTotals,
} from '../types';
import type { MetricsCacheService } from '../utils/metrics-cache';

const METRICS_CACHE_TTL_SECONDS = 120;
const INACTIVE_SUMMARY_CACHE_TTL_SECONDS = 60;
const METRICS_VIEW_DEDUPE_TTL_SECONDS = 5 * 60;
const MAX_EXPORT_ROWS = 10_000;
const EXPORT_BATCH_SIZE = 500;

const FINANCIAL_SORT_FIELDS: ReadonlySet<MetricsRankingSortBy> = new Set(['clinicRevenue', 'grossRevenue', 'payoutsGenerated', 'payoutsPaid']);

const EXPORT_HEADERS = [
    'patientId',
    'fullName',
    'socialName',
    'phone',
    'email',
    'coverageType',
    'insuranceName',
    'createdAt',
    'lastActivityAt',
    'lastActivityType',
    'lastCompletedAppointmentAt',
    'daysInactive',
    'lastDepartmentName',
    'lastProfessionalName',
    'hasFutureAppointment',
];

export interface MetricsMetricValue {
    value: number;
    previousValue: number | null;
    deltaPct: number | null;
}

function roundPct(value: number): number {
    return Number(value.toFixed(1));
}

function calculateRate(numerator: number, denominator: number): number {
    if (denominator <= 0) return 0;
    return roundPct((numerator / denominator) * 100);
}

function calculateDeltaPct(current: number, previous: number | null): number | null {
    if (previous === null) return null;
    if (previous === 0) return current === 0 ? 0 : null;
    return roundPct(((current - previous) / previous) * 100);
}

function toMetricValue(current: number, previous: number | null): MetricsMetricValue {
    return {
        value: current,
        previousValue: previous,
        deltaPct: calculateDeltaPct(current, previous),
    };
}

function parseIsoDateUtc(iso: string): Date {
    return new Date(`${iso}T00:00:00.000Z`);
}

function formatIsoDateUtc(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
    const date = parseIsoDateUtc(iso);
    date.setUTCDate(date.getUTCDate() + days);
    return formatIsoDateUtc(date);
}

function diffDaysInclusive(startIso: string, endIso: string): number {
    const start = parseIsoDateUtc(startIso).getTime();
    const end = parseIsoDateUtc(endIso).getTime();
    return Math.floor((end - start) / 86_400_000) + 1;
}

function resolveGranularity(days: number): MetricsGranularity {
    if (days <= 92) return 'day';
    if (days <= 366) return 'week';
    return 'month';
}

function getWeekStartIso(iso: string): string {
    const date = parseIsoDateUtc(iso);
    const day = date.getUTCDay();
    const offset = day === 0 ? -6 : 1 - day;
    date.setUTCDate(date.getUTCDate() + offset);
    return formatIsoDateUtc(date);
}

function generateBucketKeys(startIso: string, endIso: string, granularity: MetricsGranularity): string[] {
    const keys: string[] = [];
    const endTime = parseIsoDateUtc(endIso).getTime();
    if (granularity === 'day') {
        let cursor = startIso;
        while (parseIsoDateUtc(cursor).getTime() <= endTime) {
            keys.push(cursor);
            cursor = addDaysIso(cursor, 1);
        }
        return keys;
    }
    if (granularity === 'week') {
        let cursor = getWeekStartIso(startIso);
        while (parseIsoDateUtc(cursor).getTime() <= endTime) {
            keys.push(cursor);
            cursor = addDaysIso(cursor, 7);
        }
        return keys;
    }
    let cursor = `${startIso.slice(0, 7)}-01`;
    while (parseIsoDateUtc(cursor).getTime() <= endTime) {
        keys.push(cursor);
        const date = parseIsoDateUtc(cursor);
        date.setUTCMonth(date.getUTCMonth() + 1);
        cursor = formatIsoDateUtc(date);
    }
    return keys;
}

function formatBucketLabel(key: string, granularity: MetricsGranularity): string {
    const [year, month, day] = key.split('-');
    if (granularity === 'month') return `${month}/${year}`;
    return `${day}/${month}`;
}

function hashParams(value: unknown): string {
    return createHash('sha1').update(JSON.stringify(value)).digest('hex');
}

function subtractMonths(date: Date, months: number): Date {
    const copy = new Date(date.getTime());
    copy.setMonth(copy.getMonth() - months);
    return copy;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    let text = value;
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    return `"${text.replaceAll('"', '""')}"`;
}

function resolveInactiveCutoff(query: { preset: '3m' | '6m' | '1y' | 'custom'; inactiveDays?: number; inactiveSince?: string }, now = new Date()): Date {
    if (query.preset === '3m') return subtractMonths(now, 3);
    if (query.preset === '6m') return subtractMonths(now, 6);
    if (query.preset === '1y') return subtractMonths(now, 12);
    if (query.inactiveSince) {
        return clinicDateBoundaryToDate(query.inactiveSince, 'end');
    }
    if (query.inactiveDays) {
        return new Date(now.getTime() - query.inactiveDays * 86_400_000);
    }
    return subtractMonths(now, 3);
}

function buildInactiveBaseFilters(query: InactivePatientsSummaryQuery): Omit<InactivePatientsFilters, 'cutoffDate' | 'sortBy'> {
    return {
        excludeWithFutureAppointment: query.excludeWithFutureAppointment,
        activityScope: query.activityScope as InactivePatientsActivityScope,
        lastDepartmentId: query.lastDepartmentId,
        lastProfessionalId: query.lastProfessionalId,
        coverageType: query.coverageType as InactivePatientsCoverageType,
        search: query.search,
    };
}

export class MetricsService {
    constructor(
        private readonly metricsRepository: MetricsRepository,
        private readonly userPermissionsProvider: IUserPermissionsProvider,
        private readonly auditLogger: IAuditLogger,
        private readonly viewDedupeCache: IPatientViewDedupeCache | undefined,
        private readonly metricsCache: MetricsCacheService,
    ) {}

    private async resolvePermissions(actorId: string): Promise<{
        permissions: string[];
        canViewFinancial: boolean;
    }> {
        const permissions = await this.userPermissionsProvider.getPermissions(actorId);
        const isAll = permissions.includes(PERMISSIONS.ALL);
        return {
            permissions,
            canViewFinancial: isAll || permissions.includes(PERMISSIONS.METRICS_FINANCIAL),
        };
    }

    private resolvePeriod(query: {
        startDate?: string;
        endDate?: string;
        departmentId?: string;
        professionalId?: string;
        billingType: MetricsBillingType;
        financialBasis: MetricsFinancialBasis;
        payoutBasis: MetricsPayoutBasis;
    }): {
        startDate: string;
        endDate: string;
        previousStartDate: string;
        previousEndDate: string;
        filters: MetricsPeriodFilters;
        previousFilters: MetricsPeriodFilters;
        granularity: MetricsGranularity;
    } {
        const today = getTodayClinicIsoDate(new Date());
        const endDate = query.endDate ?? today;
        const startDate = query.startDate ?? addDaysIso(endDate, -29);
        const spanDays = diffDaysInclusive(startDate, endDate);
        if (spanDays <= 0) {
            throw new AppError('A data final deve ser igual ou posterior à data inicial.', 400);
        }
        if (spanDays > 731) {
            throw new AppError('O intervalo máximo permitido é de 24 meses (731 dias).', 400);
        }
        const previousEndDate = addDaysIso(startDate, -1);
        const previousStartDate = addDaysIso(previousEndDate, -(spanDays - 1));
        const filters: MetricsPeriodFilters = {
            startDate: clinicDateBoundaryToDate(startDate, 'start'),
            endDate: clinicDateBoundaryToDate(endDate, 'end'),
            departmentId: query.departmentId,
            professionalId: query.professionalId,
            billingType: query.billingType,
            financialBasis: query.financialBasis,
            payoutBasis: query.payoutBasis,
        };
        const previousFilters: MetricsPeriodFilters = {
            ...filters,
            startDate: clinicDateBoundaryToDate(previousStartDate, 'start'),
            endDate: clinicDateBoundaryToDate(previousEndDate, 'end'),
        };
        return {
            startDate,
            endDate,
            previousStartDate,
            previousEndDate,
            filters,
            previousFilters,
            granularity: resolveGranularity(spanDays),
        };
    }

    private async getVersionToken(domains: readonly ('appointments' | 'financial' | 'patients')[]): Promise<string> {
        const versions = await Promise.all(domains.map((domain) => this.metricsCache.getVersion(domain)));
        return versions.join(':');
    }

    private async auditMetricsViewed(actorId: string, section: string, metadata: Record<string, unknown>): Promise<void> {
        const acquired = await shouldAuditPatientView(this.viewDedupeCache, `audit:metrics:viewed:${actorId}:${section}`, METRICS_VIEW_DEDUPE_TTL_SECONDS);
        if (!acquired) return;
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.METRICS_VIEWED,
            entityType: 'metrics',
            metadata: { section, ...metadata },
        });
    }

    async getOverview(query: MetricsOverviewQuery, actorId: string) {
        const { canViewFinancial } = await this.resolvePermissions(actorId);
        const period = this.resolvePeriod(query);
        const permScope = canViewFinancial ? 'fin:1' : 'fin:0';
        const paramsHash = hashParams({
            startDate: period.startDate,
            endDate: period.endDate,
            departmentId: query.departmentId,
            professionalId: query.professionalId,
            billingType: query.billingType,
            financialBasis: query.financialBasis,
            payoutBasis: query.payoutBasis,
            comparePrevious: query.comparePrevious,
        });
        const versions = await this.getVersionToken(canViewFinancial ? ['appointments', 'financial', 'patients'] : ['appointments', 'patients']);
        const cacheKey = `metrics:v1:overview:ver:${versions}:${permScope}:${paramsHash}`;

        if (!query.refresh) {
            const cached = await this.metricsCache.readJson<Record<string, unknown>>(cacheKey);
            if (cached) {
                const cachedMeta = cached.meta && typeof cached.meta === 'object' ? (cached.meta as Record<string, unknown>) : {};
                return { ...cached, meta: { ...cachedMeta, cached: true } };
            }
        }

        const now = new Date();
        const inactiveCutoff90 = new Date(now.getTime() - 90 * 86_400_000);
        const fetchOverview = async (tx?: Parameters<NonNullable<typeof this.metricsRepository.getAppointmentSummary>>[1]) => {
            if (tx) {
                const apptCurrent = await this.metricsRepository.getAppointmentSummary(period.filters, tx);
                const apptPrevious = query.comparePrevious ? await this.metricsRepository.getAppointmentSummary(period.previousFilters, tx) : null;
                const finCurrent = canViewFinancial ? await this.metricsRepository.getFinancialSummary(period.filters, tx) : null;
                const finPrevious = canViewFinancial && query.comparePrevious ? await this.metricsRepository.getFinancialSummary(period.previousFilters, tx) : null;
                const inactive90 = await this.metricsRepository.countInactivePatients(
                    inactiveCutoff90,
                    { excludeWithFutureAppointment: true, activityScope: 'all', coverageType: 'all' },
                    tx,
                );
                const apptSeries = await this.metricsRepository.getAppointmentSeries(period.filters, period.granularity, tx);
                const finSeries = canViewFinancial ? await this.metricsRepository.getFinancialSeries(period.filters, period.granularity, tx) : [];
                return [apptCurrent, apptPrevious, finCurrent, finPrevious, inactive90, apptSeries, finSeries] as const;
            }
            return Promise.all([
                this.metricsRepository.getAppointmentSummary(period.filters),
                query.comparePrevious ? this.metricsRepository.getAppointmentSummary(period.previousFilters) : Promise.resolve(null),
                canViewFinancial ? this.metricsRepository.getFinancialSummary(period.filters) : Promise.resolve(null),
                canViewFinancial && query.comparePrevious ? this.metricsRepository.getFinancialSummary(period.previousFilters) : Promise.resolve(null),
                this.metricsRepository.countInactivePatients(inactiveCutoff90, {
                    excludeWithFutureAppointment: true,
                    activityScope: 'all',
                    coverageType: 'all',
                }),
                this.metricsRepository.getAppointmentSeries(period.filters, period.granularity),
                canViewFinancial ? this.metricsRepository.getFinancialSeries(period.filters, period.granularity) : Promise.resolve([]),
            ]);
        };
        const [apptCurrent, apptPrevious, finCurrent, finPrevious, inactive90, apptSeries, finSeries] = this.metricsRepository.withReadOnlyTransaction
            ? await this.metricsRepository.withReadOnlyTransaction((tx) => fetchOverview(tx))
            : await fetchOverview();

        const prev = apptPrevious;
        const cur = apptCurrent;
        const curEvasion = cur.noShowCount + cur.cancelledCount;
        const prevEvasion = prev ? prev.noShowCount + prev.cancelledCount : null;
        const curAttendanceRate = calculateRate(cur.completedCount, cur.totalAppointments);
        const prevAttendanceRate = prev ? calculateRate(prev.completedCount, prev.totalAppointments) : null;
        const curEvasionRate = calculateRate(curEvasion, cur.totalAppointments);
        const prevEvasionRate = prev ? calculateRate(prevEvasion ?? 0, prev.totalAppointments) : null;

        const financial =
            canViewFinancial && finCurrent
                ? {
                      grossRevenueCents: toMetricValue(finCurrent.grossRevenueCents, finPrevious?.grossRevenueCents ?? null),
                      netRevenueCents: toMetricValue(finCurrent.netRevenueCents, finPrevious?.netRevenueCents ?? null),
                      clinicRevenueCents: toMetricValue(finCurrent.clinicRevenueCents, finPrevious?.clinicRevenueCents ?? null),
                      payoutsGeneratedCents: toMetricValue(finCurrent.payoutsGeneratedCents, finPrevious?.payoutsGeneratedCents ?? null),
                      payoutsPaidCents: toMetricValue(finCurrent.payoutsPaidCents, finPrevious?.payoutsPaidCents ?? null),
                      avgTicketCents: toMetricValue(
                          finCurrent.ordersCount > 0 ? Math.round(finCurrent.grossRevenueCents / finCurrent.ordersCount) : 0,
                          finPrevious && finPrevious.ordersCount > 0 ? Math.round(finPrevious.grossRevenueCents / finPrevious.ordersCount) : null,
                      ),
                  }
                : null;

        const bucketKeys = generateBucketKeys(period.startDate, period.endDate, period.granularity);
        const apptByPeriod = new Map(apptSeries.map((row) => [row.period, row]));
        const finByPeriod = new Map(finSeries.map((row) => [row.period, row]));
        const series = bucketKeys.map((periodKey) => {
            const appt = apptByPeriod.get(periodKey);
            const fin = finByPeriod.get(periodKey);
            return {
                period: periodKey,
                label: formatBucketLabel(periodKey, period.granularity),
                appointments: appt?.appointments ?? 0,
                completed: appt?.completed ?? 0,
                evasion: appt?.evasion ?? 0,
                ...(canViewFinancial
                    ? {
                          clinicRevenueCents: fin?.clinicRevenueCents ?? 0,
                          payoutsGeneratedCents: fin?.payoutsGeneratedCents ?? 0,
                      }
                    : {}),
            };
        });

        const response = {
            meta: {
                startDate: period.startDate,
                endDate: period.endDate,
                previousStartDate: period.previousStartDate,
                previousEndDate: period.previousEndDate,
                granularity: period.granularity,
                financialBasis: query.financialBasis,
                payoutBasis: query.payoutBasis,
                canViewFinancial,
                generatedAt: now.toISOString(),
                cached: false,
            },
            kpis: {
                totalAppointments: toMetricValue(cur.totalAppointments, prev?.totalAppointments ?? null),
                completedAppointments: toMetricValue(cur.completedCount, prev?.completedCount ?? null),
                attendanceRatePct: toMetricValue(curAttendanceRate, prevAttendanceRate),
                noShowCount: toMetricValue(cur.noShowCount, prev?.noShowCount ?? null),
                cancelledCount: toMetricValue(cur.cancelledCount, prev?.cancelledCount ?? null),
                evasionCount: toMetricValue(curEvasion, prevEvasion),
                evasionRatePct: toMetricValue(curEvasionRate, prevEvasionRate),
                avgAttendanceDurationSeconds: toMetricValue(cur.avgAttendanceDurationSeconds ?? 0, prev?.avgAttendanceDurationSeconds ?? null),
                avgWaitSeconds: toMetricValue(cur.avgWaitSeconds ?? 0, prev?.avgWaitSeconds ?? null),
                inactivePatients90dCount: toMetricValue(inactive90, null),
                financial,
            },
            series,
        };

        await this.metricsCache.writeJson(cacheKey, response, METRICS_CACHE_TTL_SECONDS);
        await this.auditMetricsViewed(actorId, 'overview', {
            startDate: period.startDate,
            endDate: period.endDate,
            financialBasis: query.financialBasis,
            canViewFinancial,
        });
        return response;
    }

    private assertCanSortFinancial(sortBy: MetricsRankingSortBy, canViewFinancial: boolean): void {
        if (FINANCIAL_SORT_FIELDS.has(sortBy) && !canViewFinancial) {
            throw new AppError('Acesso negado. A ordenação por indicadores financeiros exige a permissão metrics:financial.', 403);
        }
    }

    private mergeRankingRows(params: {
        kind: 'professionals' | 'departments';
        appointmentRows: AppointmentStatsRow[];
        financialRows: FinancialStatsRow[];
        paidPayoutRows: { id: string; payoutsPaidInPeriodCents: number }[];
        canViewFinancial: boolean;
    }): MetricsRankingItem[] {
        const merged = new Map<string, MetricsRankingItem>();
        for (const row of params.appointmentRows) {
            merged.set(row.id, {
                id: row.id,
                name: row.name,
                isUnassigned: false,
                appointmentsCount: row.appointmentsCount,
                completedCount: row.completedCount,
                attendanceRatePct: calculateRate(row.completedCount, row.appointmentsCount),
                noShowCount: row.noShowCount,
                cancelledCount: row.cancelledCount,
                evasionCount: row.noShowCount + row.cancelledCount,
                evasionRatePct: calculateRate(row.noShowCount + row.cancelledCount, row.appointmentsCount),
                avgAttendanceDurationSeconds: row.avgAttendanceDurationSeconds,
                avgWaitSeconds: row.avgWaitSeconds,
                financial: null,
            });
        }
        if (params.canViewFinancial) {
            const paidById = new Map(params.paidPayoutRows.map((row) => [row.id, row.payoutsPaidInPeriodCents]));
            for (const row of params.financialRows) {
                const existing = merged.get(row.id);
                const financial = {
                    grossRevenueCents: row.grossRevenueCents,
                    netRevenueCents: row.netRevenueCents,
                    clinicRevenueCents: row.clinicRevenueCents,
                    payoutsGeneratedCents: row.payoutsGeneratedCents,
                    payoutsSettledCents: row.payoutsSettledCents,
                    payoutsPendingCents: row.payoutsPendingCents,
                    payoutsPaidInPeriodCents: paidById.get(row.id) ?? 0,
                    avgTicketCents: row.ordersCount > 0 ? Math.round(row.grossRevenueCents / row.ordersCount) : 0,
                };
                if (existing) {
                    existing.financial = financial;
                    if (!existing.name || existing.name === 'Sem departamento') {
                        existing.name = row.name;
                    }
                } else {
                    const isUnassigned = params.kind === 'departments' && row.id === 'unassigned';
                    merged.set(row.id, {
                        id: row.id,
                        name: isUnassigned ? 'Sem departamento' : row.name,
                        isUnassigned,
                        appointmentsCount: 0,
                        completedCount: 0,
                        attendanceRatePct: 0,
                        noShowCount: 0,
                        cancelledCount: 0,
                        evasionCount: 0,
                        evasionRatePct: 0,
                        avgAttendanceDurationSeconds: null,
                        avgWaitSeconds: null,
                        financial,
                    });
                }
            }
        }
        if (params.kind === 'departments') {
            for (const item of merged.values()) {
                if (item.id === 'unassigned') {
                    item.isUnassigned = true;
                    item.name = 'Sem departamento';
                }
            }
        }
        return [...merged.values()];
    }

    private sortRankingRows(rows: MetricsRankingItem[], sortBy: MetricsRankingSortBy, sortDir: 'desc' | 'asc'): MetricsRankingItem[] {
        const getValue = (row: MetricsRankingItem): number => {
            switch (sortBy) {
                case 'appointments':
                    return row.appointmentsCount;
                case 'completed':
                    return row.completedCount;
                case 'evasionCount':
                    return row.evasionCount;
                case 'evasionRate':
                    return row.evasionRatePct;
                case 'clinicRevenue':
                    return row.financial?.clinicRevenueCents ?? 0;
                case 'grossRevenue':
                    return row.financial?.grossRevenueCents ?? 0;
                case 'payoutsGenerated':
                    return row.financial?.payoutsGeneratedCents ?? 0;
                case 'payoutsPaid':
                    return row.financial?.payoutsPaidInPeriodCents ?? 0;
            }
        };
        return [...rows].sort((a, b) => {
            const diff = getValue(a) - getValue(b);
            if (diff !== 0) return sortDir === 'desc' ? -diff : diff;
            return a.name.localeCompare(b.name, 'pt-BR');
        });
    }

    private computeRankingTotals(rows: MetricsRankingItem[]): MetricsRankingTotals {
        return rows.reduce<MetricsRankingTotals>(
            (acc, row) => ({
                appointmentsCount: acc.appointmentsCount + row.appointmentsCount,
                completedCount: acc.completedCount + row.completedCount,
                noShowCount: acc.noShowCount + row.noShowCount,
                cancelledCount: acc.cancelledCount + row.cancelledCount,
                evasionCount: acc.evasionCount + row.evasionCount,
                grossRevenueCents: acc.grossRevenueCents + (row.financial?.grossRevenueCents ?? 0),
                netRevenueCents: acc.netRevenueCents + (row.financial?.netRevenueCents ?? 0),
                clinicRevenueCents: acc.clinicRevenueCents + (row.financial?.clinicRevenueCents ?? 0),
                payoutsGeneratedCents: acc.payoutsGeneratedCents + (row.financial?.payoutsGeneratedCents ?? 0),
                payoutsSettledCents: acc.payoutsSettledCents + (row.financial?.payoutsSettledCents ?? 0),
                payoutsPendingCents: acc.payoutsPendingCents + (row.financial?.payoutsPendingCents ?? 0),
                payoutsPaidInPeriodCents: acc.payoutsPaidInPeriodCents + (row.financial?.payoutsPaidInPeriodCents ?? 0),
            }),
            {
                appointmentsCount: 0,
                completedCount: 0,
                noShowCount: 0,
                cancelledCount: 0,
                evasionCount: 0,
                grossRevenueCents: 0,
                netRevenueCents: 0,
                clinicRevenueCents: 0,
                payoutsGeneratedCents: 0,
                payoutsSettledCents: 0,
                payoutsPendingCents: 0,
                payoutsPaidInPeriodCents: 0,
            },
        );
    }

    async getRanking(kind: 'professionals' | 'departments', query: MetricsRankingQuery, actorId: string) {
        const { canViewFinancial } = await this.resolvePermissions(actorId);
        this.assertCanSortFinancial(query.sortBy, canViewFinancial);
        const period = this.resolvePeriod(query);
        const minAppointments = query.minAppointments ?? (query.sortBy === 'evasionRate' ? 5 : 0);
        const permScope = canViewFinancial ? 'fin:1' : 'fin:0';
        const paramsHash = hashParams({
            kind,
            startDate: period.startDate,
            endDate: period.endDate,
            departmentId: query.departmentId,
            professionalId: query.professionalId,
            billingType: query.billingType,
            financialBasis: query.financialBasis,
            payoutBasis: query.payoutBasis,
            sortBy: query.sortBy,
            sortDir: query.sortDir,
            minAppointments,
            limit: query.limit,
            page: query.page,
        });
        const versions = await this.getVersionToken(canViewFinancial ? ['appointments', 'financial'] : ['appointments']);
        const cacheKey = `metrics:v1:${kind}:ver:${versions}:${permScope}:${paramsHash}`;

        if (!query.refresh) {
            const cached = await this.metricsCache.readJson<Record<string, unknown>>(cacheKey);
            if (cached) {
                const cachedMeta = cached.meta && typeof cached.meta === 'object' ? (cached.meta as Record<string, unknown>) : {};
                return { ...cached, meta: { ...cachedMeta, cached: true } };
            }
        }

        const isProfessionals = kind === 'professionals';
        const [appointmentRows, financialRows, paidPayoutRows] = await Promise.all([
            isProfessionals ? this.metricsRepository.getProfessionalAppointmentStats(period.filters) : this.metricsRepository.getDepartmentAppointmentStats(period.filters),
            canViewFinancial
                ? isProfessionals
                    ? this.metricsRepository.getProfessionalFinancialStats(period.filters)
                    : this.metricsRepository.getDepartmentFinancialStats(period.filters)
                : Promise.resolve<FinancialStatsRow[]>([]),
            canViewFinancial
                ? isProfessionals
                    ? this.metricsRepository.getProfessionalPaidPayoutStats(period.filters)
                    : this.metricsRepository.getDepartmentPaidPayoutStats(period.filters)
                : Promise.resolve([]),
        ]);

        const merged = this.mergeRankingRows({
            kind,
            appointmentRows,
            financialRows,
            paidPayoutRows,
            canViewFinancial,
        }).filter((row) => row.appointmentsCount >= minAppointments);
        const sorted = this.sortRankingRows(merged, query.sortBy, query.sortDir);
        const totals = this.computeRankingTotals(sorted);
        const total = sorted.length;
        const totalPages = Math.ceil(total / query.limit) || 1;
        const offset = (query.page - 1) * query.limit;
        const items = sorted.slice(offset, offset + query.limit);

        const response = {
            items,
            totals,
            pagination: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages,
            },
            meta: {
                startDate: period.startDate,
                endDate: period.endDate,
                sortBy: query.sortBy,
                sortDir: query.sortDir,
                minAppointments,
                financialBasis: query.financialBasis,
                payoutBasis: query.payoutBasis,
                canViewFinancial,
                generatedAt: new Date().toISOString(),
                cached: false,
            },
        };
        await this.metricsCache.writeJson(cacheKey, response, METRICS_CACHE_TTL_SECONDS);
        await this.auditMetricsViewed(actorId, kind, {
            startDate: period.startDate,
            endDate: period.endDate,
            sortBy: query.sortBy,
            sortDir: query.sortDir,
            financialBasis: query.financialBasis,
            canViewFinancial,
        });
        return response;
    }

    private async getInactiveCounts(query: InactivePatientsSummaryQuery, cutoffDate: Date, now = new Date()) {
        const base = buildInactiveBaseFilters(query);
        if (this.metricsRepository.countInactivePatientsBatch) {
            return this.metricsRepository.countInactivePatientsBatch(
                {
                    current: cutoffDate,
                    m3: subtractMonths(now, 3),
                    m6: subtractMonths(now, 6),
                    m12: subtractMonths(now, 12),
                },
                base,
            );
        }
        const [totalMatching, count3m, count6m, count1y] = await Promise.all([
            this.metricsRepository.countInactivePatients(cutoffDate, base),
            this.metricsRepository.countInactivePatients(subtractMonths(now, 3), base),
            this.metricsRepository.countInactivePatients(subtractMonths(now, 6), base),
            this.metricsRepository.countInactivePatients(subtractMonths(now, 12), base),
        ]);
        return { totalMatching, count3m, count6m, count1y };
    }

    async getInactiveSummary(query: InactivePatientsSummaryQuery, actorId: string) {
        const now = new Date();
        const cutoffDate = resolveInactiveCutoff(query, now);
        const cutoffIso = cutoffDate.toISOString();
        const paramsHash = hashParams({
            preset: query.preset,
            inactiveDays: query.inactiveDays,
            inactiveSince: query.inactiveSince,
            excludeWithFutureAppointment: query.excludeWithFutureAppointment,
            activityScope: query.activityScope,
            lastDepartmentId: query.lastDepartmentId,
            lastProfessionalId: query.lastProfessionalId,
            coverageType: query.coverageType,
            search: query.search,
        });
        const version = await this.getVersionToken(['patients']);
        const cacheKey = `metrics:v1:inactive-summary:ver:${version}:${paramsHash}`;
        if (!query.refresh) {
            const cached = await this.metricsCache.readJson<Record<string, unknown>>(cacheKey);
            if (cached) {
                return { ...cached, cached: true };
            }
        }
        const counts = await this.getInactiveCounts(query, cutoffDate, now);
        const sanitized = {
            totalMatching: counts.totalMatching,
            count3m: counts.count3m,
            count6m: counts.count6m,
            count1y: counts.count1y,
            cutoffDate: cutoffIso,
        };
        await this.metricsCache.writeJson(cacheKey, sanitized, INACTIVE_SUMMARY_CACHE_TTL_SECONDS);
        await this.auditMetricsViewed(actorId, 'inactive_summary', {
            preset: query.preset,
            cutoffDate: cutoffIso,
            excludeWithFutureAppointment: query.excludeWithFutureAppointment,
            activityScope: query.activityScope,
            coverageType: query.coverageType,
        });
        return { ...sanitized, cached: false };
    }

    async listInactivePatients(query: InactivePatientsListQuery, actorId: string) {
        const now = new Date();
        const cutoffDate = resolveInactiveCutoff(query, now);
        const baseFilters = buildInactiveBaseFilters(query);
        const filters: InactivePatientsFilters = {
            ...baseFilters,
            cutoffDate,
            sortBy: query.sortBy as InactivePatientsSortBy,
        };
        const offset = (query.page - 1) * query.limit;
        const [items, counts] = await Promise.all([this.metricsRepository.listInactivePatients(filters, query.limit, offset), this.getInactiveCounts(query, cutoffDate, now)]);
        const totalPages = Math.ceil(counts.totalMatching / query.limit) || 1;
        const response = {
            summary: {
                totalMatching: counts.totalMatching,
                count3m: counts.count3m,
                count6m: counts.count6m,
                count1y: counts.count1y,
                cutoffDate: cutoffDate.toISOString(),
            },
            items,
            pagination: {
                page: query.page,
                limit: query.limit,
                total: counts.totalMatching,
                totalPages,
            },
            meta: {
                preset: query.preset,
                excludeWithFutureAppointment: query.excludeWithFutureAppointment,
                activityScope: query.activityScope,
                coverageType: query.coverageType,
                sortBy: query.sortBy,
                generatedAt: now.toISOString(),
            },
        };
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.METRICS_INACTIVE_PATIENTS_VIEWED,
            entityType: 'metrics',
            metadata: {
                preset: query.preset,
                cutoffDate: cutoffDate.toISOString(),
                excludedWithFutureAppointment: query.excludeWithFutureAppointment,
                activityScope: query.activityScope,
                coverageType: query.coverageType,
                lastDepartmentId: query.lastDepartmentId ?? null,
                lastProfessionalId: query.lastProfessionalId ?? null,
                searchApplied: Boolean(query.search),
                sortBy: query.sortBy,
                page: query.page,
                limit: query.limit,
                returnedCount: items.length,
                totalMatching: counts.totalMatching,
            },
        });
        return response;
    }

    async *streamInactivePatientsCsv(query: InactivePatientsExportQuery, actorId: string): AsyncGenerator<string> {
        const now = new Date();
        const cutoffDate = resolveInactiveCutoff(query, now);
        const baseFilters = buildInactiveBaseFilters(query);
        const filters: InactivePatientsFilters = {
            ...baseFilters,
            cutoffDate,
            sortBy: query.sortBy as InactivePatientsSortBy,
        };
        const totalMatching = await this.metricsRepository.countInactivePatients(cutoffDate, baseFilters);
        const totalToExport = Math.min(totalMatching, MAX_EXPORT_ROWS);

        yield `\uFEFF${EXPORT_HEADERS.join(',')}\r\n`;
        let offset = 0;
        let exported = 0;
        while (exported < totalToExport) {
            const batchLimit = Math.min(EXPORT_BATCH_SIZE, totalToExport - exported);
            const rows: InactivePatientItem[] = await this.metricsRepository.listInactivePatients(filters, batchLimit, offset);
            if (rows.length === 0) break;
            const lines = rows
                .map((row) =>
                    [
                        row.patientId,
                        row.fullName,
                        row.socialName,
                        row.phone,
                        row.email,
                        row.coverageType,
                        row.insuranceName,
                        row.createdAt,
                        row.lastActivityAt,
                        row.lastActivityType,
                        row.lastCompletedAppointmentAt,
                        row.daysInactive,
                        row.lastDepartmentName,
                        row.lastProfessionalName,
                        row.hasFutureAppointment,
                    ]
                        .map((value) => escapeCsvCell(value))
                        .join(','),
                )
                .join('\r\n');
            yield `${lines}\r\n`;
            exported += rows.length;
            offset += rows.length;
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.METRICS_EXPORTED,
            entityType: 'metrics',
            metadata: {
                reportType: 'inactive_patients',
                preset: query.preset,
                cutoffDate: cutoffDate.toISOString(),
                excludedWithFutureAppointment: query.excludeWithFutureAppointment,
                activityScope: query.activityScope,
                coverageType: query.coverageType,
                lastDepartmentId: query.lastDepartmentId ?? null,
                lastProfessionalId: query.lastProfessionalId ?? null,
                searchApplied: Boolean(query.search),
                sortBy: query.sortBy,
                totalRowsExported: exported,
                totalMatching,
                truncated: totalMatching > exported,
            },
        });
    }
}

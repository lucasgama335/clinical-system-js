import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { cn } from '@/shared/utils/cn';
import {
    AlertCircle,
    ArrowDown,
    ArrowUp,
    ChartNoAxesCombined,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Loader2,
} from 'lucide-react';
import { Fragment, Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMetricsRanking } from '../api/metricsApi';
import type {
    MetricsRankingItem,
    MetricsRankingParams,
    MetricsRankingResponse,
    MetricsRankingSortBy,
    MetricsSortDir,
} from '../types';
import {
    formatCentsToBrl,
    formatCompactCentsToBrl,
    formatDurationSeconds,
    formatInteger,
    formatPercent,
} from '../utils/metricsFormatters';
import { MetricsFilterBar, type MetricsFilterBarProps } from './MetricsFilterBar';

const RankingHorizontalBarChart = lazy(() =>
    import('./charts/RankingHorizontalBarChart').then((m) => ({
        default: m.RankingHorizontalBarChart,
    })),
);
const DepartmentShareBarChart = lazy(() =>
    import('./charts/DepartmentShareBarChart').then((m) => ({
        default: m.DepartmentShareBarChart,
    })),
);

const PAGE_LIMIT = 10;
const VALID_SORT_BY: readonly MetricsRankingSortBy[] = [
    'appointments',
    'completed',
    'evasionCount',
    'evasionRate',
    'clinicRevenue',
    'grossRevenue',
    'payoutsGenerated',
    'payoutsPaid',
];
const FINANCIAL_SORT_FIELDS: ReadonlySet<MetricsRankingSortBy> = new Set([
    'clinicRevenue',
    'grossRevenue',
    'payoutsGenerated',
    'payoutsPaid',
]);
const MIN_APPOINTMENTS_OPTIONS = [0, 5, 10, 20, 50] as const;

interface RankingMetricDescriptor {
    label: string;
    getValue: (item: MetricsRankingItem) => number;
    formatValue: (value: number) => string;
    tickFormatter: (value: number) => string;
}

function getRankingMetricDescriptor(sortBy: MetricsRankingSortBy): RankingMetricDescriptor {
    switch (sortBy) {
        case 'appointments':
            return {
                label: 'Agendamentos',
                getValue: (item) => item.appointmentsCount,
                formatValue: formatInteger,
                tickFormatter: formatInteger,
            };
        case 'completed':
            return {
                label: 'Atendimentos realizados',
                getValue: (item) => item.completedCount,
                formatValue: formatInteger,
                tickFormatter: formatInteger,
            };
        case 'evasionCount':
            return {
                label: 'Evasão (quantidade)',
                getValue: (item) => item.evasionCount,
                formatValue: formatInteger,
                tickFormatter: formatInteger,
            };
        case 'evasionRate':
            return {
                label: 'Taxa de evasão',
                getValue: (item) => item.evasionRatePct,
                formatValue: formatPercent,
                tickFormatter: (value) => `${Number.isInteger(value) ? value : value.toFixed(0)}%`,
            };
        case 'clinicRevenue':
            return {
                label: 'Receita clínica',
                getValue: (item) => item.financial?.clinicRevenueCents ?? 0,
                formatValue: formatCentsToBrl,
                tickFormatter: formatCompactCentsToBrl,
            };
        case 'grossRevenue':
            return {
                label: 'Faturamento bruto',
                getValue: (item) => item.financial?.grossRevenueCents ?? 0,
                formatValue: formatCentsToBrl,
                tickFormatter: formatCompactCentsToBrl,
            };
        case 'payoutsGenerated':
            return {
                label: 'Repasses gerados',
                getValue: (item) => item.financial?.payoutsGeneratedCents ?? 0,
                formatValue: formatCentsToBrl,
                tickFormatter: formatCompactCentsToBrl,
            };
        case 'payoutsPaid':
            return {
                label: 'Repasses pagos no período',
                getValue: (item) => item.financial?.payoutsPaidInPeriodCents ?? 0,
                formatValue: formatCentsToBrl,
                tickFormatter: formatCompactCentsToBrl,
            };
    }
}

interface ShareMetricDescriptor {
    label: string;
    getValue: (item: MetricsRankingItem) => number;
    getTotal: (totals: MetricsRankingResponse['totals']) => number;
    formatValue: (value: number) => string;
}

function getShareMetricDescriptor(sortBy: MetricsRankingSortBy): ShareMetricDescriptor {
    switch (sortBy) {
        case 'appointments':
            return {
                label: 'Agendamentos',
                getValue: (item) => item.appointmentsCount,
                getTotal: (totals) => totals.appointmentsCount,
                formatValue: formatInteger,
            };
        case 'evasionCount':
        case 'evasionRate':
            return {
                label: 'Evasão',
                getValue: (item) => item.evasionCount,
                getTotal: (totals) => totals.evasionCount,
                formatValue: formatInteger,
            };
        case 'clinicRevenue':
            return {
                label: 'Receita clínica',
                getValue: (item) => item.financial?.clinicRevenueCents ?? 0,
                getTotal: (totals) => totals.clinicRevenueCents,
                formatValue: formatCentsToBrl,
            };
        case 'grossRevenue':
            return {
                label: 'Faturamento bruto',
                getValue: (item) => item.financial?.grossRevenueCents ?? 0,
                getTotal: (totals) => totals.grossRevenueCents,
                formatValue: formatCentsToBrl,
            };
        case 'payoutsGenerated':
            return {
                label: 'Repasses gerados',
                getValue: (item) => item.financial?.payoutsGeneratedCents ?? 0,
                getTotal: (totals) => totals.payoutsGeneratedCents,
                formatValue: formatCentsToBrl,
            };
        case 'payoutsPaid':
            return {
                label: 'Repasses pagos no período',
                getValue: (item) => item.financial?.payoutsPaidInPeriodCents ?? 0,
                getTotal: (totals) => totals.payoutsPaidInPeriodCents,
                formatValue: formatCentsToBrl,
            };
        case 'completed':
        default:
            return {
                label: 'Atendimentos realizados',
                getValue: (item) => item.completedCount,
                getTotal: (totals) => totals.completedCount,
                formatValue: formatInteger,
            };
    }
}

function parseSortBy(raw: string | null, canViewFinancial: boolean): MetricsRankingSortBy {
    const parsed =
        raw && (VALID_SORT_BY as readonly string[]).includes(raw)
            ? (raw as MetricsRankingSortBy)
            : 'appointments';
    if (!canViewFinancial && FINANCIAL_SORT_FIELDS.has(parsed)) return 'appointments';
    return parsed;
}

function parseMinAppointments(raw: string | null): number | undefined {
    if (!raw) return undefined;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1_000_000) return undefined;
    return parsed;
}

function parsePage(raw: string | null): number {
    if (!raw) return 1;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1) return 1;
    return parsed;
}

export interface RankingMetricsViewProps {
    kind: 'professionals' | 'departments';
    filterBarProps: MetricsFilterBarProps;
    periodRange: { startDate: string; endDate: string };
    periodValid: boolean;
    enabled: boolean;
    canViewFinancial: boolean;
}

function ChartLoadingFallback() {
    return (
        <div className="flex h-64 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Carregando gráfico...</span>
        </div>
    );
}

function RankingLoadingSkeleton() {
    return (
        <div
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
            aria-busy="true"
            aria-label="Carregando ranking"
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2">
                    <div className="h-4 w-44 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
                <div className="h-8 w-28 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="mt-4 h-8 w-full max-w-lg animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
            <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
                <div className="h-72 animate-pulse rounded-xl bg-slate-100 xl:col-span-2 dark:bg-slate-800/60" />
                <div className="space-y-3 xl:col-span-3">
                    {Array.from({ length: 6 }).map((_, index) => (
                        <div
                            key={index}
                            className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60"
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}

function DetailMetric({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <dt className="text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="mt-0.5 text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                {value}
            </dd>
        </div>
    );
}

export function RankingMetricsView({
    kind,
    filterBarProps,
    periodRange,
    periodValid,
    enabled,
    canViewFinancial,
}: RankingMetricsViewProps) {
    const [searchParams, setSearchParams] = useSearchParams();
    const [refreshRequest, setRefreshRequest] = useState<{
        signature: string;
        nonce: number;
    } | null>(null);
    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

    const sortBy = parseSortBy(searchParams.get('sortBy'), canViewFinancial);
    const sortDir: MetricsSortDir = searchParams.get('sortDir') === 'asc' ? 'asc' : 'desc';
    const minAppointments = parseMinAppointments(searchParams.get('minAppointments'));
    const page = parsePage(searchParams.get('page'));

    const updateRankingParams = useCallback(
        (mutate: (params: URLSearchParams) => void, options?: { replace?: boolean }) => {
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev);
                mutate(next);
                return next;
            }, options);
        },
        [setSearchParams],
    );

    const baseParams = useMemo<MetricsRankingParams>(() => {
        return {
            ...(periodValid
                ? { startDate: periodRange.startDate, endDate: periodRange.endDate }
                : {}),
            ...(filterBarProps.departmentId ? { departmentId: filterBarProps.departmentId } : {}),
            ...(filterBarProps.professionalId
                ? { professionalId: filterBarProps.professionalId }
                : {}),
            billingType: filterBarProps.billingType,
            financialBasis: filterBarProps.financialBasis,
            payoutBasis: filterBarProps.payoutBasis,
        };
    }, [
        periodValid,
        periodRange.startDate,
        periodRange.endDate,
        filterBarProps.departmentId,
        filterBarProps.professionalId,
        filterBarProps.billingType,
        filterBarProps.financialBasis,
        filterBarProps.payoutBasis,
    ]);

    const tableParams = useMemo<MetricsRankingParams>(
        () => ({
            ...baseParams,
            sortBy,
            sortDir,
            ...(minAppointments !== undefined ? { minAppointments } : {}),
            limit: PAGE_LIMIT,
            page,
        }),
        [baseParams, sortBy, sortDir, minAppointments, page],
    );

    const chartParams = useMemo<MetricsRankingParams>(
        () => ({
            ...baseParams,
            sortBy,
            sortDir,
            ...(minAppointments !== undefined ? { minAppointments } : {}),
            limit: PAGE_LIMIT,
            page: 1,
        }),
        [baseParams, sortBy, sortDir, minAppointments],
    );

    const refreshSignature = JSON.stringify(tableParams);
    const refreshToken =
        refreshRequest && refreshRequest.signature === refreshSignature
            ? refreshRequest.nonce
            : 0;

    const queryEnabled = enabled && periodValid;
    const tableQuery = useMetricsRanking(kind, tableParams, queryEnabled, refreshToken);
    const chartQuery = useMetricsRanking(
        kind,
        chartParams,
        queryEnabled && page > 1,
        refreshToken,
    );

    const data = tableQuery.data;
    const chartData = page === 1 ? data : (chartQuery.data ?? data);
    const isFetching = tableQuery.isFetching || (page > 1 && chartQuery.isFetching);
    const descriptor = getRankingMetricDescriptor(sortBy);

    const perspectives = useMemo(
        () =>
            [
                { key: 'appointments', label: 'Agendamentos', sortBy: 'appointments' as const },
                { key: 'completed', label: 'Atendimentos', sortBy: 'completed' as const },
                { key: 'evasion', label: 'Evasão', sortBy: 'evasionRate' as const },
                {
                    key: 'clinicRevenue',
                    label: 'Receita clínica',
                    sortBy: 'clinicRevenue' as const,
                    financial: true,
                },
                {
                    key: 'payouts',
                    label: 'Repasses',
                    sortBy:
                        filterBarProps.payoutBasis === 'cash'
                            ? ('payoutsPaid' as const)
                            : ('payoutsGenerated' as const),
                    financial: true,
                },
            ].filter((perspective) => !perspective.financial || canViewFinancial),
        [canViewFinancial, filterBarProps.payoutBasis],
    );

    const handleSortByChange = (nextSortBy: MetricsRankingSortBy) => {
        setExpandedRowId(null);
        updateRankingParams((next) => {
            if (nextSortBy === 'appointments') next.delete('sortBy');
            else next.set('sortBy', nextSortBy);
            next.delete('minAppointments');
            next.delete('page');
        });
    };

    const handleSortDirToggle = () => {
        setExpandedRowId(null);
        const nextDir: MetricsSortDir = sortDir === 'desc' ? 'asc' : 'desc';
        updateRankingParams((next) => {
            if (nextDir === 'asc') next.set('sortDir', 'asc');
            else next.delete('sortDir');
            next.delete('page');
        });
    };

    const handleMinAppointmentsChange = (value: number) => {
        setExpandedRowId(null);
        updateRankingParams((next) => {
            if (value === 0 && sortBy !== 'evasionRate') next.delete('minAppointments');
            else next.set('minAppointments', String(value));
            next.delete('page');
        });
    };

    const handlePageChange = (nextPage: number) => {
        setExpandedRowId(null);
        updateRankingParams((next) => {
            if (nextPage <= 1) next.delete('page');
            else next.set('page', String(nextPage));
        });
    };

    const handleRefresh = () => {
        setRefreshRequest((prev) => ({
            signature: refreshSignature,
            nonce: prev && prev.signature === refreshSignature ? prev.nonce + 1 : 1,
        }));
    };

    const handleClearFilters = () => {
        setExpandedRowId(null);
        if (filterBarProps.onClearFilters) {
            filterBarProps.onClearFilters();
            return;
        }
        updateRankingParams((next) => {
            next.delete('departmentId');
            next.delete('professionalId');
            next.delete('billingType');
            next.delete('financialBasis');
            next.delete('payoutBasis');
            next.delete('page');
        });
    };

    const effectiveMinAppointments = minAppointments ?? (sortBy === 'evasionRate' ? 5 : 0);
    const minSelectOptions = (
        MIN_APPOINTMENTS_OPTIONS as readonly number[]
    ).includes(effectiveMinAppointments)
        ? [...MIN_APPOINTMENTS_OPTIONS]
        : [...MIN_APPOINTMENTS_OPTIONS, effectiveMinAppointments].sort((a, b) => a - b);

    const shareMetric = getShareMetricDescriptor(sortBy);
    const chartItems = (chartData?.items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        value: descriptor.getValue(item),
    }));
    const shareItems = (chartData?.items ?? []).map((item) => {
        const value = shareMetric.getValue(item);
        const total = chartData ? shareMetric.getTotal(chartData.totals) : 0;
        return {
            id: item.id,
            name: item.name,
            sharePct: total > 0 ? Number(((value / total) * 100).toFixed(1)) : 0,
            value,
            isUnassigned: item.isUnassigned,
        };
    });

    const entityLabel = kind === 'professionals' ? 'profissionais' : 'departamentos';
    const entitySingular = kind === 'professionals' ? 'Profissional' : 'Departamento';
    const totalColumns = canViewFinancial ? 7 : 6;
    const totalAttendanceRate =
        data && data.totals.appointmentsCount > 0
            ? (data.totals.completedCount / data.totals.appointmentsCount) * 100
            : 0;
    const totalEvasionRate =
        data && data.totals.appointmentsCount > 0
            ? (data.totals.evasionCount / data.totals.appointmentsCount) * 100
            : 0;

    return (
        <div className="space-y-4">
            <MetricsFilterBar
                {...filterBarProps}
                isFetching={isFetching}
                generatedAt={data?.meta.generatedAt}
                cached={data?.meta.cached}
                onRefresh={handleRefresh}
                onClearFilters={handleClearFilters}
            />

            {!periodValid ? (
                <div
                    role="alert"
                    className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-5 text-sm text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200"
                >
                    Ajuste o período personalizado para visualizar o ranking.
                </div>
            ) : tableQuery.isError && !data ? (
                <div
                    role="alert"
                    className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-10 text-center dark:border-red-900/70 dark:bg-red-950/20"
                >
                    <AlertCircle
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                    <div>
                        <p className="font-medium text-red-800 dark:text-red-200">
                            Não foi possível carregar o ranking.
                        </p>
                        <p className="mt-1 text-sm text-red-700 dark:text-red-300">
                            {getApiErrorMessage(tableQuery.error)}
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void tableQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                </div>
            ) : tableQuery.isLoading ? (
                <RankingLoadingSkeleton />
            ) : data ? (
                <>
                    {tableQuery.isError && (
                        <p
                            role="alert"
                            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            Não foi possível atualizar o ranking agora. Exibindo os últimos dados
                            disponíveis.
                        </p>
                    )}

                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <header className="space-y-4 border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
                            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                <div>
                                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                        Ranking de {entityLabel}
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                        {descriptor.label} ·{' '}
                                        {sortDir === 'desc'
                                            ? 'maior para menor'
                                            : 'menor para maior'}
                                        {` · ${formatInteger(data.pagination.total)} ${
                                            data.pagination.total === 1
                                                ? entitySingular.toLowerCase()
                                                : entityLabel
                                        }`}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {sortBy === 'evasionRate' && (
                                        <label className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                            <span>Mín. agendamentos</span>
                                            <select
                                                aria-label="Mínimo de agendamentos"
                                                value={effectiveMinAppointments}
                                                onChange={(event) =>
                                                    handleMinAppointmentsChange(
                                                        Number(event.target.value),
                                                    )
                                                }
                                                className="min-h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-brand-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                            >
                                                {minSelectOptions.map((option) => (
                                                    <option key={option} value={option}>
                                                        {option === 0 ? 'Qualquer' : `${option}+`}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="min-h-8 px-2.5 text-xs"
                                        onClick={handleSortDirToggle}
                                        leftIcon={
                                            sortDir === 'desc' ? (
                                                <ArrowDown
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <ArrowUp
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            )
                                        }
                                        title="Alternar direção da ordenação"
                                    >
                                        {sortDir === 'desc'
                                            ? 'Maior primeiro'
                                            : 'Menor primeiro'}
                                    </Button>
                                </div>
                            </div>

                            <div
                                className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
                                role="group"
                                aria-label="Perspectivas de ranking"
                            >
                                {perspectives.map((perspective) => {
                                    const active =
                                        perspective.key === 'payouts'
                                            ? sortBy === 'payoutsGenerated' ||
                                              sortBy === 'payoutsPaid'
                                            : sortBy === perspective.sortBy;
                                    return (
                                        <button
                                            key={perspective.key}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => handleSortByChange(perspective.sortBy)}
                                            className={cn(
                                                'min-h-8 shrink-0 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors',
                                                active
                                                    ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                            )}
                                        >
                                            {perspective.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </header>

                        {data.items.length === 0 ? (
                            <div className="p-4 sm:p-5">
                                <EmptyState
                                    icon={
                                        <ChartNoAxesCombined
                                            className="h-6 w-6 text-slate-500 dark:text-slate-400"
                                            aria-hidden="true"
                                        />
                                    }
                                    title="Nenhum resultado no período"
                                    description="Ajuste o período, os filtros ou o mínimo de agendamentos para ampliar a análise."
                                />
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 xl:grid-cols-5">
                                <div className="border-b border-slate-200 p-4 sm:p-5 xl:col-span-2 xl:border-b-0 xl:border-r dark:border-slate-800">
                                    <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                        Top 10 — {descriptor.label}
                                    </h3>
                                    <div className="mt-3">
                                        <Suspense fallback={<ChartLoadingFallback />}>
                                            <RankingHorizontalBarChart
                                                data={chartItems}
                                                metricLabel={descriptor.label}
                                                formatValue={descriptor.formatValue}
                                                tickFormatter={descriptor.tickFormatter}
                                                ariaLabel={`Gráfico de barras horizontais do Top 10 de ${entityLabel} por ${descriptor.label}`}
                                            />
                                        </Suspense>
                                    </div>

                                    {kind === 'departments' && (
                                        <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800/70">
                                            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                                Participação — {shareMetric.label}
                                            </h3>
                                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                Percentual sobre o total do recorte.
                                            </p>
                                            <div className="mt-3">
                                                <Suspense fallback={<ChartLoadingFallback />}>
                                                    <DepartmentShareBarChart
                                                        items={shareItems}
                                                        formatValue={shareMetric.formatValue}
                                                        ariaLabel={`Participação percentual dos departamentos em ${shareMetric.label}`}
                                                    />
                                                </Suspense>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="min-w-0 xl:col-span-3">
                                    <div className="overflow-x-auto">
                                        <table className="min-w-full text-sm">
                                            <thead>
                                                <tr className="border-b border-slate-200 dark:border-slate-800">
                                                    <th
                                                        scope="col"
                                                        className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                    >
                                                        {entitySingular}
                                                    </th>
                                                    <th
                                                        scope="col"
                                                        className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                    >
                                                        Agendados
                                                    </th>
                                                    <th
                                                        scope="col"
                                                        className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                    >
                                                        Atendidos
                                                    </th>
                                                    <th
                                                        scope="col"
                                                        className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                    >
                                                        Comparec.
                                                    </th>
                                                    <th
                                                        scope="col"
                                                        className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                    >
                                                        Evasão
                                                    </th>
                                                    {canViewFinancial && (
                                                        <th
                                                            scope="col"
                                                            className="whitespace-nowrap px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                                                        >
                                                            Receita clínica
                                                        </th>
                                                    )}
                                                    <th scope="col" className="w-10 px-3 py-2.5">
                                                        <span className="sr-only">Detalhes</span>
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {data.items.map((item, index) => {
                                                    const expanded = expandedRowId === item.id;
                                                    const rank =
                                                        (data.pagination.page - 1) *
                                                            data.pagination.limit +
                                                        index +
                                                        1;
                                                    return (
                                                        <Fragment key={item.id}>
                                                            <tr className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/60 dark:border-slate-800/60 dark:hover:bg-slate-800/30">
                                                                <td className="px-4 py-3">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-500 tabular-nums dark:bg-slate-800 dark:text-slate-400">
                                                                            {rank}
                                                                        </span>
                                                                        <span className="truncate font-medium text-slate-900 dark:text-white">
                                                                            {item.name}
                                                                        </span>
                                                                    </div>
                                                                </td>
                                                                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                                                                    {formatInteger(
                                                                        item.appointmentsCount,
                                                                    )}
                                                                </td>
                                                                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                                                                    {formatInteger(
                                                                        item.completedCount,
                                                                    )}
                                                                </td>
                                                                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                                                                    {formatPercent(
                                                                        item.attendanceRatePct,
                                                                    )}
                                                                </td>
                                                                <td
                                                                    className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200"
                                                                    title={`${formatInteger(item.evasionCount)} ocorrências`}
                                                                >
                                                                    {formatPercent(
                                                                        item.evasionRatePct,
                                                                    )}
                                                                </td>
                                                                {canViewFinancial && (
                                                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700 dark:text-slate-200">
                                                                        {item.financial
                                                                            ? formatCentsToBrl(
                                                                                  item.financial
                                                                                      .clinicRevenueCents,
                                                                              )
                                                                            : '—'}
                                                                    </td>
                                                                )}
                                                                <td className="px-3 py-3 text-right">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setExpandedRowId(
                                                                                expanded
                                                                                    ? null
                                                                                    : item.id,
                                                                            )
                                                                        }
                                                                        aria-expanded={expanded}
                                                                        aria-label={
                                                                            expanded
                                                                                ? `Ocultar detalhes de ${item.name}`
                                                                                : `Ver detalhes de ${item.name}`
                                                                        }
                                                                        title="Ver detalhes"
                                                                        className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                                                    >
                                                                        <ChevronDown
                                                                            className={cn(
                                                                                'h-4 w-4 transition-transform',
                                                                                expanded &&
                                                                                    'rotate-180',
                                                                            )}
                                                                            aria-hidden="true"
                                                                        />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                            {expanded && (
                                                                <tr className="border-b border-slate-100 bg-slate-50/70 last:border-0 dark:border-slate-800/60 dark:bg-slate-950/30">
                                                                    <td
                                                                        colSpan={totalColumns}
                                                                        className="px-4 py-4 sm:px-5"
                                                                    >
                                                                        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                                                                            <div className="xl:col-span-5">
                                                                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                                                    Operação
                                                                                </p>
                                                                                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                                                                                    <DetailMetric
                                                                                        label="Faltas"
                                                                                        value={formatInteger(
                                                                                            item.noShowCount,
                                                                                        )}
                                                                                    />
                                                                                    <DetailMetric
                                                                                        label="Cancelamentos"
                                                                                        value={formatInteger(
                                                                                            item.cancelledCount,
                                                                                        )}
                                                                                    />
                                                                                    <DetailMetric
                                                                                        label="Evasão"
                                                                                        value={`${formatInteger(item.evasionCount)} (${formatPercent(item.evasionRatePct)})`}
                                                                                    />
                                                                                    <DetailMetric
                                                                                        label="Duração média"
                                                                                        value={formatDurationSeconds(
                                                                                            item.avgAttendanceDurationSeconds,
                                                                                        )}
                                                                                    />
                                                                                    <DetailMetric
                                                                                        label="Espera média"
                                                                                        value={formatDurationSeconds(
                                                                                            item.avgWaitSeconds,
                                                                                        )}
                                                                                    />
                                                                                </dl>
                                                                            </div>
                                                                            {canViewFinancial && (
                                                                                <div className="xl:col-span-7">
                                                                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                                                        Financeiro
                                                                                    </p>
                                                                                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                                                                                        <DetailMetric
                                                                                            label="Faturamento bruto"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .grossRevenueCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Receita líquida"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .netRevenueCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Repasses gerados"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .payoutsGeneratedCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Em lote"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .payoutsSettledCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Pendentes"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .payoutsPendingCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Repasses pagos"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .payoutsPaidInPeriodCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                        <DetailMetric
                                                                                            label="Ticket médio"
                                                                                            value={
                                                                                                item.financial
                                                                                                    ? formatCentsToBrl(
                                                                                                          item
                                                                                                              .financial
                                                                                                              .avgTicketCents,
                                                                                                      )
                                                                                                    : '—'
                                                                                            }
                                                                                        />
                                                                                    </dl>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </Fragment>
                                                    );
                                                })}
                                            </tbody>
                                            <tfoot>
                                                <tr className="border-t border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200">
                                                    <td className="px-4 py-3">Total do recorte</td>
                                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                        {formatInteger(
                                                            data.totals.appointmentsCount,
                                                        )}
                                                    </td>
                                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                        {formatInteger(
                                                            data.totals.completedCount,
                                                        )}
                                                    </td>
                                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                        {formatPercent(totalAttendanceRate)}
                                                    </td>
                                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                        {formatPercent(totalEvasionRate)}
                                                    </td>
                                                    {canViewFinancial && (
                                                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                            {formatCentsToBrl(
                                                                data.totals.clinicRevenueCents,
                                                            )}
                                                        </td>
                                                    )}
                                                    <td />
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        )}

                        {data.pagination.totalPages > 1 && (
                            <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 sm:px-5 dark:border-slate-800">
                                <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                    Página {data.pagination.page} de{' '}
                                    {data.pagination.totalPages}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="min-h-8 px-2.5 text-xs"
                                        disabled={isFetching || data.pagination.page <= 1}
                                        onClick={() =>
                                            handlePageChange(
                                                Math.max(1, data.pagination.page - 1),
                                            )
                                        }
                                        leftIcon={
                                            <ChevronLeft
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        }
                                    >
                                        Anterior
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        className="min-h-8 px-2.5 text-xs"
                                        disabled={
                                            isFetching ||
                                            data.pagination.page >= data.pagination.totalPages
                                        }
                                        onClick={() =>
                                            handlePageChange(
                                                Math.min(
                                                    data.pagination.totalPages,
                                                    data.pagination.page + 1,
                                                ),
                                            )
                                        }
                                        rightIcon={
                                            <ChevronRight
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        }
                                    >
                                        Próxima
                                    </Button>
                                </div>
                            </div>
                        )}
                    </section>
                </>
            ) : null}
        </div>
    );
}

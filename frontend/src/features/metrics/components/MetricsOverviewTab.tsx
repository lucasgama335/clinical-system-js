import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import {
    AlertCircle,
    ArrowRight,
    ChevronDown,
    Loader2,
    Minus,
    RefreshCw,
    TrendingDown,
    TrendingUp,
} from 'lucide-react';
import { Suspense, lazy, useMemo, useState } from 'react';
import {
    useMetricsDepartments,
    useMetricsOverview,
    useMetricsProfessionals,
} from '../api/metricsApi';
import type {
    MetricsOverviewParams,
    MetricsRankingItem,
    MetricsRankingParams,
    MetricsRankingSortBy,
    MetricsTab,
} from '../types';
import {
    formatCentsToBrl,
    formatCompactCentsToBrl,
    formatDeltaPct,
    formatDurationSeconds,
    formatInteger,
    formatPercent,
} from '../utils/metricsFormatters';
import { MetricsFilterBar, type MetricsFilterBarProps } from './MetricsFilterBar';

const EvolutionAreaChart = lazy(() =>
    import('./charts/EvolutionAreaChart').then((m) => ({ default: m.EvolutionAreaChart })),
);

const TOP_LIMIT = 5;
const FINANCIAL_SORT_BY = 'clinicRevenue' as const;
const OPERATIONAL_SORT_BY = 'completed' as const;

type DeltaPolarity = 'positive-good' | 'positive-bad' | 'neutral';
type TopView = 'professionals' | 'departments';
type ChartMode = 'operational' | 'financial';

interface HighlightTileProps {
    label: string;
    value: string;
    subtitle?: string;
    deltaPct?: number | null;
    previousValueText?: string;
    deltaPolarity?: DeltaPolarity;
    onClick?: () => void;
    actionLabel?: string;
}

function resolveDeltaTone(deltaPct: number, polarity: DeltaPolarity): string {
    if (deltaPct === 0 || polarity === 'neutral') {
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
    const isGood = polarity === 'positive-good' ? deltaPct > 0 : deltaPct < 0;
    return isGood
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
        : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300';
}

function DeltaBadge({
    deltaPct,
    polarity,
    previousValueText,
}: {
    deltaPct: number;
    polarity: DeltaPolarity;
    previousValueText?: string;
}) {
    const Icon = deltaPct === 0 ? Minus : deltaPct > 0 ? TrendingUp : TrendingDown;
    return (
        <span
            title={
                previousValueText ? `Período anterior: ${previousValueText}` : 'Comparado ao período anterior'
            }
            className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                resolveDeltaTone(deltaPct, polarity),
            )}
        >
            <Icon className="h-3 w-3" aria-hidden="true" />
            {formatDeltaPct(deltaPct)}
        </span>
    );
}

function HighlightTile({
    label,
    value,
    subtitle,
    deltaPct = null,
    previousValueText,
    deltaPolarity = 'neutral',
    onClick,
    actionLabel,
}: HighlightTileProps) {
    const content = (
        <>
            <span className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {label}
                </span>
                {deltaPct !== null && (
                    <DeltaBadge
                        deltaPct={deltaPct}
                        polarity={deltaPolarity}
                        previousValueText={previousValueText}
                    />
                )}
            </span>
            <span className="block font-display text-2xl font-bold leading-tight tabular-nums text-slate-950 sm:text-[28px] dark:text-white">
                {value}
            </span>
            {subtitle && (
                <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">
                    {subtitle}
                </span>
            )}
            {actionLabel && (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                    {actionLabel}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
            )}
        </>
    );

    if (onClick) {
        return (
            <button
                type="button"
                onClick={onClick}
                className="flex h-full w-full cursor-pointer flex-col items-start gap-2 bg-white p-4 text-left transition-colors hover:bg-slate-50/80 dark:bg-slate-900 dark:hover:bg-slate-800/40 sm:p-5"
            >
                {content}
            </button>
        );
    }

    return (
        <div className="flex h-full flex-col gap-2 bg-white p-4 dark:bg-slate-900 sm:p-5">
            {content}
        </div>
    );
}

function OverviewSkeleton() {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Carregando visão geral">
            <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white xl:col-span-2 dark:border-slate-800 dark:bg-slate-900" />
                <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            </div>
        </div>
    );
}

function ChartLoadingFallback() {
    return (
        <div className="flex h-72 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Carregando gráfico...</span>
        </div>
    );
}

interface HighlightsCardProps {
    topView: TopView;
    onTopViewChange: (view: TopView) => void;
    items: MetricsRankingItem[];
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    onSeeAll: () => void;
    valueAccessor: (item: MetricsRankingItem) => number;
    formatValue: (value: number) => string;
    metricLabel: string;
}

function HighlightsCard({
    topView,
    onTopViewChange,
    items,
    isLoading,
    isError,
    onRetry,
    onSeeAll,
    valueAccessor,
    formatValue,
    metricLabel,
}: HighlightsCardProps) {
    const maxValue = items.reduce((max, item) => Math.max(max, valueAccessor(item)), 0);

    return (
        <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <header className="space-y-3">
                <div>
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                        Destaques
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Top 5 por {metricLabel.toLowerCase()}
                    </p>
                </div>
                <div
                    className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
                    role="group"
                    aria-label="Entidade dos destaques"
                >
                    {(
                        [
                            { id: 'professionals' as const, label: 'Profissionais' },
                            { id: 'departments' as const, label: 'Departamentos' },
                        ]
                    ).map((option) => {
                        const active = topView === option.id;
                        return (
                            <button
                                key={option.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onTopViewChange(option.id)}
                                className={cn(
                                    'min-h-7 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors',
                                    active
                                        ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                )}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>
            </header>

            <div className="mt-4 flex-1">
                {isLoading ? (
                    <div className="space-y-3">
                        {Array.from({ length: 5 }).map((_, index) => (
                            <div
                                key={index}
                                className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60"
                            />
                        ))}
                    </div>
                ) : isError ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">
                        <p>Não foi possível carregar os destaques.</p>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="mt-2 min-h-8 px-2.5 text-xs"
                            onClick={onRetry}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                ) : items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        Sem dados para o período selecionado.
                    </p>
                ) : (
                    <ol className="space-y-3.5">
                        {items.map((item, index) => {
                            const value = valueAccessor(item);
                            const widthPct = maxValue > 0 ? Math.max(4, (value / maxValue) * 100) : 0;
                            return (
                                <li key={item.id} className="flex items-start gap-3">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-500 tabular-nums dark:bg-slate-800 dark:text-slate-400">
                                        {index + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                                                {item.name}
                                            </span>
                                            <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-950 dark:text-white">
                                                {formatValue(value)}
                                            </span>
                                        </div>
                                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                            <div
                                                className="h-full rounded-full bg-brand-600 transition-all duration-300 dark:bg-brand-400"
                                                style={{ width: `${widthPct}%` }}
                                            />
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ol>
                )}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800/70">
                <button
                    type="button"
                    onClick={onSeeAll}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                >
                    Ver ranking completo
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
            </div>
        </section>
    );
}

export interface MetricsOverviewTabProps {
    filterBarProps: MetricsFilterBarProps;
    periodRange: { startDate: string; endDate: string };
    periodValid: boolean;
    enabled: boolean;
    canViewFinancial: boolean;
    canViewInactive: boolean;
    onNavigateTab: (tab: MetricsTab, options?: { sortBy?: MetricsRankingSortBy }) => void;
}

export function MetricsOverviewTab({
    filterBarProps,
    periodRange,
    periodValid,
    enabled,
    canViewFinancial,
    onNavigateTab,
}: MetricsOverviewTabProps) {
    const [refreshRequest, setRefreshRequest] = useState<{
        signature: string;
        nonce: number;
    } | null>(null);
    const [topView, setTopView] = useState<TopView>('professionals');
    const [chartMode, setChartMode] = useState<ChartMode>('operational');
    const [showOperationalDetails, setShowOperationalDetails] = useState(false);

    const filterSignature = [
        periodRange.startDate,
        periodRange.endDate,
        filterBarProps.departmentId,
        filterBarProps.professionalId,
        filterBarProps.billingType,
        filterBarProps.financialBasis,
        filterBarProps.payoutBasis,
        filterBarProps.comparePrevious ? '1' : '0',
        canViewFinancial ? '1' : '0',
    ].join('|');
    const refreshToken =
        refreshRequest && refreshRequest.signature === filterSignature
            ? refreshRequest.nonce
            : 0;

    const overviewParams = useMemo<MetricsOverviewParams>(
        () => ({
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
            comparePrevious: filterBarProps.comparePrevious,
        }),
        [
            periodValid,
            periodRange.startDate,
            periodRange.endDate,
            filterBarProps.departmentId,
            filterBarProps.professionalId,
            filterBarProps.billingType,
            filterBarProps.financialBasis,
            filterBarProps.payoutBasis,
            filterBarProps.comparePrevious,
        ],
    );

    const topRankingParams = useMemo<MetricsRankingParams>(
        () => ({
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
            sortBy: canViewFinancial ? FINANCIAL_SORT_BY : OPERATIONAL_SORT_BY,
            sortDir: 'desc',
            limit: TOP_LIMIT,
            page: 1,
        }),
        [
            periodValid,
            periodRange.startDate,
            periodRange.endDate,
            filterBarProps.departmentId,
            filterBarProps.professionalId,
            filterBarProps.billingType,
            filterBarProps.financialBasis,
            filterBarProps.payoutBasis,
            canViewFinancial,
        ],
    );

    const queryEnabled = enabled && periodValid;
    const overviewQuery = useMetricsOverview(overviewParams, queryEnabled, refreshToken);
    const topProfessionalsQuery = useMetricsProfessionals(
        topRankingParams,
        queryEnabled && topView === 'professionals',
        refreshToken,
    );
    const topDepartmentsQuery = useMetricsDepartments(
        topRankingParams,
        queryEnabled && topView === 'departments',
        refreshToken,
    );

    const data = overviewQuery.data;
    const activeTopQuery = topView === 'professionals' ? topProfessionalsQuery : topDepartmentsQuery;

    const handleRefresh = () => {
        setRefreshRequest((prev) => ({
            signature: filterSignature,
            nonce: prev && prev.signature === filterSignature ? prev.nonce + 1 : 1,
        }));
    };

    const handleClearFilters = () => {
        filterBarProps.onClearFilters?.();
    };

    const effectiveChartMode: ChartMode = canViewFinancial ? chartMode : 'operational';

    const granularityLabel =
        data?.meta.granularity === 'month'
            ? 'mensal'
            : data?.meta.granularity === 'week'
              ? 'semanal'
              : 'diário';

    const operationalSeries = useMemo(() => {
        return (data?.series ?? []).map<Record<string, string | number>>((point) => ({
            label: point.label,
            appointments: point.appointments,
            completed: point.completed,
            evasion: point.evasion,
        }));
    }, [data?.series]);

    const financialSeries = useMemo(() => {
        if (!canViewFinancial) return [];
        return (data?.series ?? []).map<Record<string, string | number>>((point) => ({
            label: point.label,
            clinicRevenueCents: point.clinicRevenueCents ?? 0,
            payoutsGeneratedCents: point.payoutsGeneratedCents ?? 0,
        }));
    }, [data?.series, canViewFinancial]);

    const hasFinancialSeriesValues = financialSeries.some(
        (point) =>
            Number(point.clinicRevenueCents) !== 0 || Number(point.payoutsGeneratedCents) !== 0,
    );

    const topMetricValueAccessor = canViewFinancial
        ? (item: MetricsRankingItem) => item.financial?.clinicRevenueCents ?? 0
        : (item: MetricsRankingItem) => item.completedCount;
    const topMetricFormatValue = canViewFinancial ? formatCentsToBrl : formatInteger;
    const topMetricLabel = canViewFinancial ? 'Receita clínica' : 'Atendimentos realizados';

    const highlightTiles: HighlightTileProps[] = [];
    if (data) {
        const { kpis } = data;
        const financial = canViewFinancial ? kpis.financial : null;

        const completedPrevious =
            kpis.completedAppointments.previousValue !== null
                ? formatInteger(kpis.completedAppointments.previousValue)
                : undefined;

        highlightTiles.push(
            {
                label: 'Atendimentos realizados',
                value: formatInteger(kpis.completedAppointments.value),
                subtitle: `De ${formatInteger(kpis.totalAppointments.value)} agendados · ${formatPercent(kpis.attendanceRatePct.value)} de comparecimento`,
                deltaPct: kpis.completedAppointments.deltaPct,
                previousValueText: completedPrevious,
                deltaPolarity: 'positive-good',
            },
            {
                label: 'Taxa de evasão',
                value: formatPercent(kpis.evasionRatePct.value),
                subtitle: `${formatInteger(kpis.noShowCount.value)} faltas · ${formatInteger(kpis.cancelledCount.value)} cancelamentos`,
                deltaPct: kpis.evasionRatePct.deltaPct,
                previousValueText:
                    kpis.evasionRatePct.previousValue !== null
                        ? formatPercent(kpis.evasionRatePct.previousValue)
                        : undefined,
                deltaPolarity: 'positive-bad',
            },
        );

        if (financial) {
            highlightTiles.push({
                label: 'Receita clínica',
                value: formatCentsToBrl(financial.clinicRevenueCents.value),
                subtitle: `Ticket médio ${formatCentsToBrl(financial.avgTicketCents.value)}`,
                deltaPct: financial.clinicRevenueCents.deltaPct,
                previousValueText:
                    financial.clinicRevenueCents.previousValue !== null
                        ? formatCentsToBrl(financial.clinicRevenueCents.previousValue)
                        : undefined,
                deltaPolarity: 'positive-good',
            });
        } else {
            highlightTiles.push({
                label: 'Duração média',
                value: formatDurationSeconds(kpis.avgAttendanceDurationSeconds.value),
                subtitle: `Espera média de ${formatDurationSeconds(kpis.avgWaitSeconds.value)}`,
                deltaPct: kpis.avgAttendanceDurationSeconds.deltaPct,
                previousValueText:
                    kpis.avgAttendanceDurationSeconds.previousValue !== null
                        ? formatDurationSeconds(kpis.avgAttendanceDurationSeconds.previousValue)
                        : undefined,
                deltaPolarity: 'neutral',
            });
        }

        highlightTiles.push({
            label: 'Pacientes inativos',
            value: formatInteger(kpis.inactivePatients90dCount.value),
            subtitle: 'Sem atividade nos últimos 90 dias',
            onClick: () => onNavigateTab('inactive'),
            actionLabel: 'Ver pacientes inativos',
            deltaPct: null,
        });
    }

    return (
        <div className="space-y-4">
            <MetricsFilterBar
                {...filterBarProps}
                isFetching={overviewQuery.isFetching}
                generatedAt={data?.meta.generatedAt}
                cached={data?.meta.cached}
                onRefresh={handleRefresh}
                onClearFilters={filterBarProps.onClearFilters ? handleClearFilters : undefined}
            />

            {!periodValid ? (
                <div
                    role="alert"
                    className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-5 text-sm text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200"
                >
                    Ajuste o período personalizado para visualizar os indicadores.
                </div>
            ) : overviewQuery.isError && !data ? (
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
                            Não foi possível carregar a visão geral.
                        </p>
                        <p className="mt-1 text-sm text-red-700 dark:text-red-300">
                            {getApiErrorMessage(overviewQuery.error)}
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void overviewQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                </div>
            ) : overviewQuery.isLoading ? (
                <OverviewSkeleton />
            ) : data ? (
                <>
                    {overviewQuery.isError && (
                        <p
                            role="alert"
                            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            Não foi possível atualizar os indicadores agora. Exibindo os últimos
                            dados disponíveis.
                        </p>
                    )}

                    <section
                        aria-label="Resumo do período"
                        className="overflow-hidden rounded-2xl bg-slate-200 dark:bg-slate-800"
                    >
                        <div className="grid grid-cols-1 gap-px sm:grid-cols-2 xl:grid-cols-4">
                            {highlightTiles.map((tile) => (
                                <HighlightTile key={tile.label} {...tile} />
                            ))}
                        </div>
                    </section>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                            <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                        Evolução no período
                                    </h2>
                                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                        {granularityLabel} ·{' '}
                                        {formatDateBr(data.meta.startDate)} a{' '}
                                        {formatDateBr(data.meta.endDate)}
                                    </p>
                                </div>
                                {canViewFinancial && (
                                    <div
                                        className="inline-flex shrink-0 items-center gap-0.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
                                        role="group"
                                        aria-label="Métrica do gráfico"
                                    >
                                        {(
                                            [
                                                { id: 'operational' as const, label: 'Operação' },
                                                { id: 'financial' as const, label: 'Financeiro' },
                                            ]
                                        ).map((option) => {
                                            const active = effectiveChartMode === option.id;
                                            return (
                                                <button
                                                    key={option.id}
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() => setChartMode(option.id)}
                                                    className={cn(
                                                        'min-h-7 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors',
                                                        active
                                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                                    )}
                                                >
                                                    {option.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </header>
                            <Suspense fallback={<ChartLoadingFallback />}>
                                {effectiveChartMode === 'operational' ? (
                                    <EvolutionAreaChart
                                        data={operationalSeries}
                                        series={[
                                            {
                                                key: 'appointments',
                                                name: 'Agendamentos',
                                                color: 'var(--color-brand-600, #264075)',
                                                formatValue: formatInteger,
                                            },
                                            {
                                                key: 'completed',
                                                name: 'Atendidos',
                                                color: '#0f766e',
                                                formatValue: formatInteger,
                                            },
                                            {
                                                key: 'evasion',
                                                name: 'Evasão',
                                                color: '#be123c',
                                                formatValue: formatInteger,
                                            },
                                        ]}
                                        yTickFormatter={formatInteger}
                                        ariaLabel="Gráfico de evolução de agendamentos, atendidos e evasão"
                                    />
                                ) : (
                                    <EvolutionAreaChart
                                        data={hasFinancialSeriesValues ? financialSeries : []}
                                        series={[
                                            {
                                                key: 'clinicRevenueCents',
                                                name: 'Receita clínica',
                                                color: 'var(--color-brand-600, #264075)',
                                                formatValue: formatCentsToBrl,
                                            },
                                            {
                                                key: 'payoutsGeneratedCents',
                                                name: 'Repasses gerados',
                                                color: '#7c3aed',
                                                formatValue: formatCentsToBrl,
                                            },
                                        ]}
                                        yTickFormatter={formatCompactCentsToBrl}
                                        ariaLabel="Gráfico de evolução de receita clínica e repasses gerados"
                                        emptyMessage="Sem valores financeiros para o período selecionado."
                                    />
                                )}
                            </Suspense>
                        </section>

                        <HighlightsCard
                            topView={topView}
                            onTopViewChange={setTopView}
                            items={activeTopQuery.data?.items ?? []}
                            isLoading={activeTopQuery.isLoading}
                            isError={activeTopQuery.isError}
                            onRetry={() => void activeTopQuery.refetch()}
                            onSeeAll={() =>
                                onNavigateTab(
                                    topView === 'professionals' ? 'professionals' : 'departments',
                                    {
                                        sortBy: canViewFinancial
                                            ? FINANCIAL_SORT_BY
                                            : OPERATIONAL_SORT_BY,
                                    },
                                )
                            }
                            valueAccessor={topMetricValueAccessor}
                            formatValue={topMetricFormatValue}
                            metricLabel={topMetricLabel}
                        />
                    </div>

                    {canViewFinancial && data.kpis.financial && (
                        <section
                            aria-label="Resumo financeiro"
                            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                        >
                            <header className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                    Financeiro do período
                                </h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {data.meta.financialBasis === 'paid'
                                        ? 'Comandas pagas'
                                        : 'Comandas ativas (exceto canceladas)'}{' '}
                                    · Repasses por{' '}
                                    {data.meta.payoutBasis === 'cash' ? 'caixa' : 'competência'}
                                </p>
                            </header>
                            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
                                {[
                                    {
                                        label: 'Receita clínica',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.clinicRevenueCents.value,
                                        ),
                                    },
                                    {
                                        label: 'Faturamento bruto',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.grossRevenueCents.value,
                                        ),
                                    },
                                    {
                                        label: 'Receita líquida',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.netRevenueCents.value,
                                        ),
                                    },
                                    {
                                        label: 'Repasses gerados',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.payoutsGeneratedCents.value,
                                        ),
                                    },
                                    {
                                        label: 'Repasses pagos em lote',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.payoutsPaidCents.value,
                                        ),
                                    },
                                    {
                                        label: 'Ticket médio',
                                        value: formatCentsToBrl(
                                            data.kpis.financial.avgTicketCents.value,
                                        ),
                                    },
                                ].map((item) => (
                                    <div key={item.label} className="min-w-0">
                                        <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                            {item.label}
                                        </dt>
                                        <dd className="mt-1 truncate font-display text-base font-bold tabular-nums text-slate-950 sm:text-lg dark:text-white">
                                            {item.value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    )}

                    <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <button
                            type="button"
                            onClick={() => setShowOperationalDetails((value) => !value)}
                            aria-expanded={showOperationalDetails}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left sm:px-5"
                        >
                            <span>
                                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                                    Mais indicadores operacionais
                                </span>
                                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                                    Faltas, cancelamentos, duração e espera média
                                </span>
                            </span>
                            <ChevronDown
                                className={cn(
                                    'h-4 w-4 shrink-0 text-slate-400 transition-transform',
                                    showOperationalDetails && 'rotate-180',
                                )}
                                aria-hidden="true"
                            />
                        </button>
                        {showOperationalDetails && (
                            <div className="grid grid-cols-2 gap-4 border-t border-slate-100 px-4 py-4 sm:grid-cols-4 sm:px-5 dark:border-slate-800/70">
                                {[
                                    {
                                        label: 'Faltas (no-show)',
                                        value: formatInteger(data.kpis.noShowCount.value),
                                        previousValueLabel:
                                            data.kpis.noShowCount.previousValue !== null
                                                ? formatInteger(
                                                      data.kpis.noShowCount.previousValue,
                                                  )
                                                : null,
                                    },
                                    {
                                        label: 'Cancelamentos',
                                        value: formatInteger(data.kpis.cancelledCount.value),
                                        previousValueLabel:
                                            data.kpis.cancelledCount.previousValue !== null
                                                ? formatInteger(
                                                      data.kpis.cancelledCount.previousValue,
                                                  )
                                                : null,
                                    },
                                    {
                                        label: 'Duração média',
                                        value: formatDurationSeconds(
                                            data.kpis.avgAttendanceDurationSeconds.value,
                                        ),
                                        previousValueLabel:
                                            data.kpis.avgAttendanceDurationSeconds.previousValue !==
                                            null
                                                ? formatDurationSeconds(
                                                      data.kpis.avgAttendanceDurationSeconds
                                                          .previousValue,
                                                  )
                                                : null,
                                    },
                                    {
                                        label: 'Espera média',
                                        value: formatDurationSeconds(
                                            data.kpis.avgWaitSeconds.value,
                                        ),
                                        previousValueLabel:
                                            data.kpis.avgWaitSeconds.previousValue !== null
                                                ? formatDurationSeconds(
                                                      data.kpis.avgWaitSeconds.previousValue,
                                                  )
                                                : null,
                                    },
                                ].map((item) => (
                                    <div key={item.label}>
                                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                            {item.label}
                                        </p>
                                        <p className="mt-1 font-display text-base font-bold tabular-nums text-slate-950 dark:text-white">
                                            {item.value}
                                        </p>
                                        {item.previousValueLabel && (
                                            <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                                                Anterior: {item.previousValueLabel}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            ) : null}
        </div>
    );
}

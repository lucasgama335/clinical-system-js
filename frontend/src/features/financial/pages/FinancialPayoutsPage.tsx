import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Pagination } from '@/shared/components/ui/Pagination';
import { formatProfessionalCouncilLabel } from '@/shared/constants/healthCouncils';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime, getTodayIsoDate } from '@/shared/utils/date';
import {
    Calendar,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Clock,
    FileCheck2,
    HandCoins,
    History,
    Loader2,
    Printer,
    RotateCcw,
    ShieldAlert,
    SlidersHorizontal,
    Stethoscope,
} from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import {
    fetchProfessionalPayoutDetail,
    useCreateProfessionalPayout,
    useFinancialCheckoutContext,
    useFinancialServiceDepartments,
    usePayoutStatement,
    useProfessionalPayoutsList,
} from '../api/financialApi';
import { DepartmentMultiSelect } from '../components/DepartmentMultiSelect';
import { ProfessionalPayoutDetailModal } from '../components/ProfessionalPayoutDetailModal';
import type { ApiProfessionalPayoutStatementEntry, ProfessionalPayoutStatus } from '../types';
import {
    FINANCIAL_ORDER_STATUS_LABELS,
    formatBpsToPercent,
    formatCentsToBRL,
} from '../utils/money';
import { printProfessionalPayout } from '../utils/printProfessionalPayout';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

type PayoutsSubTab = 'statement' | 'history';
function getFirstDayOfCurrentMonthIso(): string {
    return `${getTodayIsoDate().slice(0, 7)}-01`;
}
function getPreviousMonthRange(): { start: string; end: string } {
    const today = getTodayIsoDate();
    const [y, m] = today.split('-').map(Number);
    const firstOfPrev = new Date(Date.UTC(y, (m || 1) - 2, 1));
    const lastOfPrev = new Date(Date.UTC(y, (m || 1) - 1, 0));
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    return { start: toIso(firstOfPrev), end: toIso(lastOfPrev) };
}
function addDaysToIso(baseIso: string, deltaDays: number): string {
    const [y, m, d] = baseIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
    return dt.toISOString().slice(0, 10);
}
export function FinancialPayoutsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canAccessPayouts =
        can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_SHOW);
    const canViewAll =
        can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE) || can(PERMISSIONS.FINANCIAL_SHOW_ALL);
    const canManagePayouts = can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE);
    const [activeSubTab, setActiveSubTab] = useState<PayoutsSubTab>('statement');
    const [startDate, setStartDate] = useState(() => getFirstDayOfCurrentMonthIso());
    const [endDate, setEndDate] = useState(() => getTodayIsoDate());
    const [professionalFilter, setProfessionalFilter] = useState('');
    const [professionalSearch, setProfessionalSearch] = useState('');
    const [departmentFilter, setDepartmentFilter] = useState<string[]>([]);
    const [historyStatusFilter, setHistoryStatusFilter] = useState<'' | ProfessionalPayoutStatus>(
        '',
    );
    const [historyPage, setHistoryPage] = useState(1);
    const [showStatementFilters, setShowStatementFilters] = useState(false);
    const [expandedProfIds, setExpandedProfIds] = useState<Set<string>>(() => new Set());
    const [closingTarget, setClosingTarget] = useState<ApiProfessionalPayoutStatementEntry | null>(
        null,
    );
    const [closingNotes, setClosingNotes] = useState('');
    const [closeError, setCloseError] = useState<string | null>(null);
    const [detailPayoutId, setDetailPayoutId] = useState<string | null>(null);
    const [printingId, setPrintingId] = useState<string | null>(null);
    const closingBatchRef = useRef(false);
    const { data: professionals = [] } = useFinancialCheckoutContext(
        canAccessPayouts && canViewAll,
    );
    const { data: departments = [], isLoading: isLoadingDepartments } =
        useFinancialServiceDepartments(canAccessPayouts && canViewAll);

    const selectedProfessionalOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!professionalFilter) return null;
        const matched = professionals.find((p) => p.id === professionalFilter);
        if (!matched) return null;
        return {
            id: matched.id,
            label: matched.name,
            sublabel: matched.subtitle ?? undefined,
        };
    }, [professionalFilter, professionals]);

    const filteredProfessionalOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(professionalSearch);
        if (!needle) return [];
        return professionals
            .filter((p) => normalizeTextForSearch(`${p.name} ${p.subtitle ?? ''}`).includes(needle))
            .map((p) => ({
                id: p.id,
                label: p.name,
                sublabel: p.subtitle ?? undefined,
            }));
    }, [professionalSearch, professionals]);

    const {
        data: statementData,
        isLoading: isLoadingStatement,
        isError: isStatementError,
        error: statementError,
        refetch: refetchStatement,
    } = usePayoutStatement(
        {
            professionalId: canViewAll && professionalFilter ? professionalFilter : undefined,
            departmentIds:
                canViewAll && departmentFilter.length > 0 ? departmentFilter : undefined,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
        },
        canAccessPayouts && activeSubTab === 'statement',
    );
    const {
        data: historyData,
        isLoading: isLoadingHistory,
        isError: isHistoryError,
        error: historyError,
        refetch: refetchHistory,
    } = useProfessionalPayoutsList(
        {
            page: historyPage,
            limit: 15,
            professionalId: canViewAll && professionalFilter ? professionalFilter : undefined,
            departmentIds:
                canViewAll && departmentFilter.length > 0 ? departmentFilter : undefined,
            status: historyStatusFilter || undefined,
        },
        canAccessPayouts && activeSubTab === 'history',
    );
    const createPayoutMutation = useCreateProfessionalPayout();
    if (!canAccessPayouts) {
        return <Navigate to={APP_ROUTES.financialSettings} replace />;
    }
    const todayIso = getTodayIsoDate();
    const monthStartIso = getFirstDayOfCurrentMonthIso();
    const sevenDaysStartIso = addDaysToIso(todayIso, -6);
    const prevMonth = getPreviousMonthRange();
    const activePeriodPreset: 'month' | 'prev' | '7d' | 'custom' =
        startDate === monthStartIso && endDate === todayIso
            ? 'month'
            : startDate === prevMonth.start && endDate === prevMonth.end
              ? 'prev'
              : startDate === sevenDaysStartIso && endDate === todayIso
                ? '7d'
                : 'custom';
    const statementAdvancedFilterCount =
        (activePeriodPreset === 'custom' ? 1 : 0) +
        (canViewAll && professionalFilter ? 1 : 0) +
        (canViewAll && departmentFilter.length > 0 ? 1 : 0);
    const hasCustomizedStatementFilters =
        activePeriodPreset !== 'month' ||
        Boolean(canViewAll && professionalFilter) ||
        Boolean(canViewAll && departmentFilter.length > 0);
    const resetStatementFilters = () => {
        setStartDate(monthStartIso);
        setEndDate(todayIso);
        setProfessionalFilter('');
        setProfessionalSearch('');
        setDepartmentFilter([]);
    };
    const selectedProfessionalName = professionals.find((p) => p.id === professionalFilter)?.name;
    const selectedDepartmentNames = departmentFilter
        .map((departmentId) => departments.find((department) => department.id === departmentId)?.name)
        .filter((name): name is string => Boolean(name));
    const toggleExpand = (profId: string) => {
        setExpandedProfIds((prev) => {
            const next = new Set(prev);
            if (next.has(profId)) {
                next.delete(profId);
            } else {
                next.add(profId);
            }
            return next;
        });
    };
    const handleCloseBatch = async (event: FormEvent, printAfter: boolean) => {
        event.preventDefault();
        if (!closingTarget || closingBatchRef.current || createPayoutMutation.isPending) return;
        closingBatchRef.current = true;
        setCloseError(null);
        const resolvedStart = startDate || getFirstDayOfCurrentMonthIso();
        const resolvedEnd = endDate || getTodayIsoDate();
        try {
            const created = await createPayoutMutation.mutateAsync({
                professionalId: closingTarget.professional.id,
                periodStart: resolvedStart,
                periodEnd: resolvedEnd,
                itemIds: closingTarget.eligible.items.map((i) => i.itemId),
                notes: closingNotes.trim() || null,
            });
            addToast({
                variant: 'success',
                title: 'Lote de repasse fechado',
                description: `${created.itemsCount} atendimento(s) fechados para ${created.professionalName} (${formatCentsToBRL(created.professionalTotalCents)}).`,
            });
            setClosingTarget(null);
            setClosingNotes('');
            if (printAfter) {
                await printProfessionalPayout(created);
            }
        } catch (err) {
            setCloseError(getApiErrorMessage(err));
        } finally {
            closingBatchRef.current = false;
        }
    };
    const handleQuickPrint = async (payoutId: string) => {
        setPrintingId(payoutId);
        try {
            const detail = await fetchProfessionalPayoutDetail(payoutId);
            await printProfessionalPayout(detail);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Erro ao imprimir lote',
                description: getApiErrorMessage(err),
            });
        } finally {
            setPrintingId(null);
        }
    };
    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                    role="tablist"
                    aria-label="Visões de repasse"
                    className="inline-flex flex-wrap items-center gap-1 self-start lg:self-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeSubTab === 'statement'}
                        onClick={() => setActiveSubTab('statement')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                            activeSubTab === 'statement'
                                ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                        )}
                    >
                        <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Extrato e Fechamento</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeSubTab === 'history'}
                        onClick={() => setActiveSubTab('history')}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                            activeSubTab === 'history'
                                ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                        )}
                    >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Lotes Fechados</span>
                    </button>
                </div>
                {activeSubTab === 'statement' && (
                    <div
                        role="group"
                        aria-label="Atalhos de período de repasse"
                        className="inline-flex flex-wrap items-center gap-1 self-start lg:self-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                        {[
                            {
                                id: 'month' as const,
                                label: 'Mês atual',
                                start: monthStartIso,
                                end: todayIso,
                            },
                            {
                                id: 'prev' as const,
                                label: 'Mês anterior',
                                start: prevMonth.start,
                                end: prevMonth.end,
                            },
                            {
                                id: '7d' as const,
                                label: 'Últimos 7 dias',
                                start: sevenDaysStartIso,
                                end: todayIso,
                            },
                        ].map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                    setStartDate(preset.start);
                                    setEndDate(preset.end);
                                }}
                                className={cn(
                                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                                    activePeriodPreset === preset.id
                                        ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                )}
                            >
                                {preset.label}
                            </button>
                        ))}
                        {activePeriodPreset === 'custom' && (
                            <button
                                type="button"
                                onClick={() => setShowStatementFilters(true)}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs cursor-pointer"
                            >
                                <Calendar className="h-3 w-3" aria-hidden="true" />
                                <span>Personalizado</span>
                            </button>
                        )}
                    </div>
                )}
            </div>
            {activeSubTab === 'statement' ? (
                <>
                    {isLoadingStatement && !statementData ? (
                        <section
                            aria-label="Carregando resumo de repasses"
                            className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
                        >
                            {Array.from({ length: 3 }).map((_, idx) => (
                                <div
                                    key={idx}
                                    className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                                />
                            ))}
                        </section>
                    ) : (
                        statementData && (
                            <section
                                aria-label="Resumo de repasses do período"
                                className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
                            >
                                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800/70 dark:bg-emerald-950/25 flex flex-col justify-between gap-2.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                                                Elegível para repasse
                                            </span>
                                            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-950 dark:text-white">
                                                {formatCentsToBRL(
                                                    statementData.totals.eligibleProfessionalCents,
                                                )}
                                            </p>
                                        </div>
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-emerald-800/85 dark:text-emerald-300/85">
                                        {statementData.totals.eligibleItemsCount} item(ns) em contas
                                        quitadas
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-800/70 dark:bg-amber-950/20 flex flex-col justify-between gap-2.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                                                Aguardando quitação
                                            </span>
                                            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-950 dark:text-white">
                                                {formatCentsToBRL(
                                                    statementData.totals.awaitingProfessionalCents,
                                                )}
                                            </p>
                                        </div>
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                                            <Clock className="h-4 w-4" aria-hidden="true" />
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-amber-800/85 dark:text-amber-300/85">
                                        Previsão vinculada a contas pendentes ou parciais
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-2.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Já repassado no período
                                            </span>
                                            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                                                {formatCentsToBRL(
                                                    statementData.totals.paidOutProfessionalCents,
                                                )}
                                            </p>
                                        </div>
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                                            <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                        Itens já fechados em lotes anteriores
                                    </p>
                                </div>
                            </section>
                        )
                    )}
                    <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                                        Extrato por Profissional
                                    </h2>
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                        {startDate ? formatDateBr(startDate) : 'Início'} –{' '}
                                        {endDate ? formatDateBr(endDate) : 'Hoje'}
                                    </span>
                                    {selectedProfessionalName && (
                                        <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-800 dark:border-brand-800/70 dark:bg-brand-950/50 dark:text-brand-200">
                                            {selectedProfessionalName}
                                        </span>
                                    )}
                                    {showStatementFilters &&
                                        selectedDepartmentNames.map((departmentName) => (
                                            <span
                                                key={departmentName}
                                                className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200"
                                            >
                                                {departmentName}
                                            </span>
                                        ))}
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Somente atendimentos quitados pelo paciente ficam elegíveis para
                                    fechamento de lote.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    aria-expanded={showStatementFilters}
                                    onClick={() => setShowStatementFilters((prev) => !prev)}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                                        showStatementFilters || statementAdvancedFilterCount > 0
                                            ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-700 dark:bg-brand-950/40 dark:text-brand-200'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Filtros</span>
                                    {statementAdvancedFilterCount > 0 && (
                                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                                            {statementAdvancedFilterCount}
                                        </span>
                                    )}
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 transition-transform',
                                            showStatementFilters && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                </button>
                                {hasCustomizedStatementFilters && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        leftIcon={
                                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={resetStatementFilters}
                                    >
                                        Limpar
                                    </Button>
                                )}
                            </div>
                        </div>
                        {showStatementFilters && (
                            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
                                    <Input
                                        id="payout-start-date"
                                        label="Data inicial"
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                    />
                                    <Input
                                        id="payout-end-date"
                                        label="Data final"
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                    />
                                    {canViewAll && (
                                        <AsyncSearchCombobox
                                            label="Profissional"
                                            minSearchLength={1}
                                            searchValue={professionalSearch}
                                            onSearchChange={setProfessionalSearch}
                                            selectedOption={selectedProfessionalOption}
                                            onSelect={(option) =>
                                                setProfessionalFilter(option?.id ?? '')
                                            }
                                            options={filteredProfessionalOptions}
                                            placeholder="Digite o nome do profissional..."
                                            emptyMessage="Nenhum profissional encontrado."
                                            icon={
                                                <Stethoscope
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                        />
                                    )}
                                    {canViewAll && (
                                        <DepartmentMultiSelect
                                            departments={departments}
                                            selectedIds={departmentFilter}
                                            onChange={setDepartmentFilter}
                                            loading={isLoadingDepartments}
                                        />
                                    )}
                                </div>
                            </div>
                        )}
                    </section>
                    {isLoadingStatement ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-sm text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Calculando extrato de repasses...</span>
                        </div>
                    ) : isStatementError ? (
                        <EmptyState
                            icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                            title="Não foi possível carregar o extrato"
                            description={getApiErrorMessage(statementError)}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetchStatement()}
                                >
                                    Tentar novamente
                                </Button>
                            }
                        />
                    ) : !statementData || statementData.professionals.length === 0 ? (
                        <EmptyState
                            icon={<HandCoins className="h-6 w-6" aria-hidden="true" />}
                            title="Nenhum movimento no período"
                            description="Não há lançamentos para o período e profissional selecionados."
                        />
                    ) : (
                        <div className="space-y-4">
                            {statementData.professionals.map((entry) => {
                                const isExpanded = expandedProfIds.has(entry.professional.id);
                                const council = formatProfessionalCouncilLabel(entry.professional);
                                const allLines = [
                                    ...entry.eligible.items,
                                    ...entry.awaitingSettlement.items,
                                    ...entry.paidOut.items,
                                ];
                                return (
                                    <section
                                        key={entry.professional.id}
                                        className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
                                    >
                                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                                                        {entry.professional.name}
                                                    </h3>
                                                    {council && (
                                                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                            {council}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                    Elegível:{' '}
                                                    <strong className="font-mono text-slate-800 dark:text-slate-200">
                                                        {formatCentsToBRL(
                                                            entry.eligible.grossTotalCents,
                                                        )}
                                                    </strong>{' '}
                                                    bruto −{' '}
                                                    <span className="font-mono">
                                                        {formatCentsToBRL(
                                                            entry.eligible.feeTotalCents,
                                                        )}
                                                    </span>{' '}
                                                    taxas −{' '}
                                                    <span className="font-mono">
                                                        {formatCentsToBRL(
                                                            entry.eligible.materialCostTotalCents,
                                                        )}
                                                    </span>{' '}
                                                    material →{' '}
                                                    <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                                                        {formatCentsToBRL(
                                                            entry.eligible.professionalTotalCents,
                                                        )}
                                                    </strong>{' '}
                                                    ({entry.eligible.itemsCount} iten(s))
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    leftIcon={
                                                        isExpanded ? (
                                                            <ChevronUp
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        ) : (
                                                            <ChevronDown
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        )
                                                    }
                                                    onClick={() =>
                                                        toggleExpand(entry.professional.id)
                                                    }
                                                >
                                                    {isExpanded
                                                        ? 'Ocultar itens'
                                                        : `Ver ${allLines.length} iten(s)`}
                                                </Button>
                                                {canManagePayouts &&
                                                    entry.eligible.itemsCount > 0 && (
                                                        <Button
                                                            type="button"
                                                            variant="primary"
                                                            size="sm"
                                                            leftIcon={
                                                                <HandCoins
                                                                    className="h-4 w-4"
                                                                    aria-hidden="true"
                                                                />
                                                            }
                                                            onClick={() => {
                                                                setCloseError(null);
                                                                setClosingNotes('');
                                                                setClosingTarget(entry);
                                                            }}
                                                        >
                                                            Fechar lote (
                                                            {formatCentsToBRL(
                                                                entry.eligible
                                                                    .professionalTotalCents,
                                                            )}
                                                            )
                                                        </Button>
                                                    )}
                                            </div>
                                        </div>
                                        {isExpanded && (
                                            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                                                <table className="w-full text-left border-collapse text-xs">
                                                    <thead>
                                                        <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950 text-[11px] text-slate-500">
                                                            <th className="py-2 px-3">
                                                                Competência
                                                            </th>
                                                            <th className="py-2 px-3">
                                                                Paciente / Serviço
                                                            </th>
                                                            <th className="py-2 px-3">Status</th>
                                                            <th className="py-2 px-3 text-right">
                                                                Bruto
                                                            </th>
                                                            <th className="py-2 px-3 text-right">
                                                                Taxas
                                                            </th>
                                                            <th className="py-2 px-3 text-right">
                                                                Material
                                                            </th>
                                                            <th className="py-2 px-3 text-right">
                                                                Regra
                                                            </th>
                                                            <th className="py-2 px-3 text-right">
                                                                Repasse
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                                        {allLines.map((line) => {
                                                            const stateBadge = line.payoutId
                                                                ? {
                                                                      label: 'Já repassado',
                                                                      cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                                                  }
                                                                : line.orderStatus === 'paid'
                                                                  ? {
                                                                        label: 'Elegível',
                                                                        cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                                                                    }
                                                                  : {
                                                                        label: `Aguardando quitação (${FINANCIAL_ORDER_STATUS_LABELS[line.orderStatus]})`,
                                                                        cls: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
                                                                    };
                                                            return (
                                                                <tr key={line.itemId}>
                                                                    <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                                                                        {formatDateTime(
                                                                            line.occurredAt,
                                                                            { withSeconds: false },
                                                                        )}
                                                                    </td>
                                                                    <td className="py-2 px-3">
                                                                        <div className="font-medium text-slate-900 dark:text-white">
                                                                            {line.quantity}x{' '}
                                                                            {line.serviceName}
                                                                        </div>
                                                                        <div className="text-[11px] text-slate-500">
                                                                            {line.patientName}
                                                                            {line.materialCostNotes
                                                                                ? ` · ${line.materialCostNotes}`
                                                                                : ''}
                                                                        </div>
                                                                    </td>
                                                                    <td className="py-2 px-3">
                                                                        <span
                                                                            className={cn(
                                                                                'inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                                                                stateBadge.cls,
                                                                            )}
                                                                        >
                                                                            {stateBadge.label}
                                                                        </span>
                                                                    </td>
                                                                    <td className="py-2 px-3 text-right font-mono">
                                                                        {formatCentsToBRL(
                                                                            line.grossAmountCents,
                                                                        )}
                                                                    </td>
                                                                    <td className="py-2 px-3 text-right font-mono text-slate-500">
                                                                        {formatCentsToBRL(
                                                                            line.allocatedFeeCents,
                                                                        )}
                                                                    </td>
                                                                    <td className="py-2 px-3 text-right font-mono text-slate-500">
                                                                        {formatCentsToBRL(
                                                                            line.materialCostCents,
                                                                        )}
                                                                    </td>
                                                                    <td className="py-2 px-3 text-right font-mono">
                                                                        {formatBpsToPercent(
                                                                            line.professionalPercentageBps,
                                                                        )}{' '}
                                                                        (
                                                                        {line.commissionBase ===
                                                                        'net'
                                                                            ? 'Líq.'
                                                                            : 'Bruto'}
                                                                        )
                                                                    </td>
                                                                    <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                                                                        {formatCentsToBRL(
                                                                            line.professionalAmountCents,
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </>
            ) : (
                <div className="space-y-4">
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
                        {canViewAll && (
                            <AsyncSearchCombobox
                                label="Profissional"
                                minSearchLength={1}
                                searchValue={professionalSearch}
                                onSearchChange={setProfessionalSearch}
                                selectedOption={selectedProfessionalOption}
                                onSelect={(option) => {
                                    setProfessionalFilter(option?.id ?? '');
                                    setHistoryPage(1);
                                }}
                                options={filteredProfessionalOptions}
                                placeholder="Digite o nome do profissional..."
                                emptyMessage="Nenhum profissional encontrado."
                                icon={<Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
                            />
                        )}
                        {canViewAll && (
                            <DepartmentMultiSelect
                                departments={departments}
                                selectedIds={departmentFilter}
                                onChange={(ids) => {
                                    setDepartmentFilter(ids);
                                    setHistoryPage(1);
                                }}
                                loading={isLoadingDepartments}
                            />
                        )}
                        <Select
                            id="history-status-filter"
                            label="Situação do lote"
                            value={historyStatusFilter}
                            onChange={(e) => {
                                setHistoryStatusFilter(
                                    e.target.value as '' | ProfessionalPayoutStatus,
                                );
                                setHistoryPage(1);
                            }}
                        >
                            <option value="">Todos os lotes</option>
                            <option value="paid">Quitados</option>
                            <option value="cancelled">Estornados</option>
                        </Select>
                    </section>
                    {isLoadingHistory ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-sm text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando histórico de repasses...</span>
                        </div>
                    ) : isHistoryError ? (
                        <EmptyState
                            icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                            title="Não foi possível carregar o histórico"
                            description={getApiErrorMessage(historyError)}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetchHistory()}
                                >
                                    Tentar novamente
                                </Button>
                            }
                        />
                    ) : (historyData?.payouts.length ?? 0) === 0 ? (
                        <EmptyState
                            icon={<History className="h-6 w-6" aria-hidden="true" />}
                            title="Nenhum lote fechado encontrado"
                            description="Feche um lote na aba Extrato e Fechamento para gerar o demonstrativo."
                        />
                    ) : (
                        <>
                            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            <th className="py-3 px-4">Fechamento</th>
                                            <th className="py-3 px-4">Profissional</th>
                                            <th className="py-3 px-4">Período</th>
                                            <th className="py-3 px-4 text-right">Itens</th>
                                            <th className="py-3 px-4 text-right">
                                                Total Repassado
                                            </th>
                                            <th className="py-3 px-4">Situação</th>
                                            <th className="py-3 px-4 text-right">Ações</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                                        {(historyData?.payouts ?? []).map((payout) => (
                                            <tr
                                                key={payout.id}
                                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                            >
                                                <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600 dark:text-slate-300">
                                                    {formatDateTime(payout.paidAt, {
                                                        withSeconds: false,
                                                    })}
                                                </td>
                                                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                                                    {payout.professionalName}
                                                </td>
                                                <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                    {formatDateBr(payout.periodStart)} a{' '}
                                                    {formatDateBr(payout.periodEnd)}
                                                </td>
                                                <td className="py-3 px-4 text-right font-mono">
                                                    {payout.itemsCount}
                                                </td>
                                                <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                                                    {formatCentsToBRL(
                                                        payout.professionalTotalCents,
                                                    )}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <span
                                                        className={cn(
                                                            'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                                            payout.status === 'paid'
                                                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200',
                                                        )}
                                                    >
                                                        {payout.status === 'paid'
                                                            ? 'Quitado'
                                                            : 'Estornado'}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            loading={printingId === payout.id}
                                                            aria-label={`Imprimir PDF de ${payout.professionalName}`}
                                                            onClick={() =>
                                                                void handleQuickPrint(payout.id)
                                                            }
                                                        >
                                                            <Printer
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            size="sm"
                                                            onClick={() =>
                                                                setDetailPayoutId(payout.id)
                                                            }
                                                        >
                                                            Detalhes
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {historyData?.meta && (
                                <Pagination
                                    page={historyData.meta.page}
                                    totalPages={historyData.meta.totalPages}
                                    onPageChange={setHistoryPage}
                                />
                            )}
                        </>
                    )}
                </div>
            )}
            <Modal
                open={closingTarget !== null}
                onClose={() => setClosingTarget(null)}
                size="md"
                title="Fechar lote de repasse"
                description="Confirme os valores do período para registrar o pagamento ao profissional."
            >
                {closingTarget && (
                    <form onSubmit={(e) => void handleCloseBatch(e, false)} className="space-y-4">
                        {closeError && (
                            <div
                                role="alert"
                                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                            >
                                {closeError}
                            </div>
                        )}
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {closingTarget.professional.name}
                            </p>
                            <div className="flex justify-between text-slate-600 dark:text-slate-300">
                                <span>Período</span>
                                <span>
                                    {formatDateBr(startDate || monthStartIso)} a{' '}
                                    {formatDateBr(endDate || todayIso)}
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-600 dark:text-slate-300">
                                <span>Itens elegíveis</span>
                                <span className="font-mono">
                                    {closingTarget.eligible.itemsCount}
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-600 dark:text-slate-300">
                                <span>Bruto dos itens</span>
                                <span className="font-mono">
                                    {formatCentsToBRL(closingTarget.eligible.grossTotalCents)}
                                </span>
                            </div>
                            <div className="flex justify-between text-slate-600 dark:text-slate-300">
                                <span>Deduções (taxas + materiais)</span>
                                <span className="font-mono">
                                    -{' '}
                                    {formatCentsToBRL(
                                        closingTarget.eligible.feeTotalCents +
                                            closingTarget.eligible.materialCostTotalCents,
                                    )}
                                </span>
                            </div>
                            <div className="flex justify-between text-sm font-bold text-emerald-700 dark:text-emerald-300 pt-2 border-t border-slate-200 dark:border-slate-800">
                                <span>Valor total do repasse</span>
                                <span className="font-mono">
                                    {formatCentsToBRL(
                                        closingTarget.eligible.professionalTotalCents,
                                    )}
                                </span>
                            </div>
                        </div>
                        <Textarea
                            id="close-payout-notes"
                            label="Observações do pagamento (opcional)"
                            rows={2}
                            maxLength={500}
                            placeholder="Ex.: Transferência Pix efetuada em conta..."
                            value={closingNotes}
                            onChange={(e) => setClosingNotes(e.target.value)}
                        />
                        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                            <Button
                                type="button"
                                variant="ghost"
                                disabled={createPayoutMutation.isPending}
                                onClick={() => setClosingTarget(null)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                variant="secondary"
                                loading={createPayoutMutation.isPending}
                            >
                                Fechar lote
                            </Button>
                            <Button
                                type="button"
                                variant="primary"
                                loading={createPayoutMutation.isPending}
                                leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
                                onClick={(e) => void handleCloseBatch(e, true)}
                            >
                                Fechar e Imprimir PDF
                            </Button>
                        </div>
                    </form>
                )}
            </Modal>
            <ProfessionalPayoutDetailModal
                payoutId={detailPayoutId}
                onClose={() => setDetailPayoutId(null)}
            />
        </div>
    );
}

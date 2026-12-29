import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime, getTodayIsoDate } from '@/shared/utils/date';
import {
    Calendar,
    CheckCircle2,
    ChevronDown,
    CreditCard,
    Edit2,
    FileText,
    FlaskConical,
    HandCoins,
    Loader2,
    Lock,
    Percent,
    Plus,
    Receipt,
    RotateCcw,
    ShieldAlert,
    SlidersHorizontal,
    Stethoscope,
    Trash2,
    TrendingDown,
    TrendingUp,
    Wallet,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router';
import {
    useDeleteFinancialOrder,
    useFinancialCheckoutContext,
    useFinancialOrdersList,
    useFinancialServiceDepartments,
    usePaymentMethodsList,
} from '../api/financialApi';
import { DepartmentMultiSelect } from '../components/DepartmentMultiSelect';
import { FinancialCheckoutModal } from '../components/FinancialCheckoutModal';
import { useCashFlowSummary } from '../expenses/api/expensesApi';
import { formatPeriodLabel } from '../expenses/utils/expenses';
import type { ApiFinancialOrder, FinancialBillingType, FinancialOrderStatus } from '../types';
import {
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatCentsToBRL,
} from '../utils/money';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function getFirstDayOfCurrentMonthIso(): string {
    const today = getTodayIsoDate();
    return `${today.slice(0, 7)}-01`;
}
function addDaysToIso(baseIso: string, deltaDays: number): string {
    const [y, m, d] = baseIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}
function formatSharePercent(partCents: number, totalCents: number): string {
    if (totalCents <= 0) return '0%';
    const pct = (partCents / totalCents) * 100;
    return `${pct.toLocaleString('pt-BR', {
        minimumFractionDigits: pct >= 10 || Number.isInteger(pct) ? 0 : 1,
        maximumFractionDigits: 1,
    })}%`;
}
const STATUS_PILL_OPTIONS: Array<{
    value: '' | FinancialOrderStatus;
    label: string;
    activeClass: string;
}> = [
    {
        value: '',
        label: 'Todos',
        activeClass: 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white',
    },
    {
        value: 'paid',
        label: 'Pago',
        activeClass: 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950',
    },
    {
        value: 'partial',
        label: 'Parcial',
        activeClass: 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950',
    },
    {
        value: 'pending',
        label: 'Pendente',
        activeClass: 'bg-amber-500 text-white shadow-xs dark:bg-amber-400 dark:text-slate-950',
    },
];
export function FinancialCashierPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canAccessCashier =
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_CREATE) ||
        can(PERMISSIONS.FINANCIAL_UPDATE) ||
        can(PERMISSIONS.FINANCIAL_SHOW);
    const canReadAll =
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_CREATE) ||
        can(PERMISSIONS.FINANCIAL_UPDATE);
    const canCreate = can(PERMISSIONS.FINANCIAL_CREATE);
    const canUpdate = can(PERMISSIONS.FINANCIAL_UPDATE);
    const canDelete = can(PERMISSIONS.FINANCIAL_DELETE);
    const canViewPatients = can(PERMISSIONS.PATIENTS_SHOW) || can(PERMISSIONS.PATIENTS_SHOW_ALL);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search.trim(), 250);
    const [statusFilter, setStatusFilter] = useState<'' | FinancialOrderStatus>('');
    const [billingTypeFilter, setBillingTypeFilter] = useState<'' | FinancialBillingType>('');
    const [professionalFilter, setProfessionalFilter] = useState('');
    const [professionalSearch, setProfessionalSearch] = useState('');
    const [departmentFilter, setDepartmentFilter] = useState<string[]>([]);
    const [paymentMethodFilter, setPaymentMethodFilter] = useState('');
    const [startDate, setStartDate] = useState(() => getFirstDayOfCurrentMonthIso());
    const [endDate, setEndDate] = useState(() => getTodayIsoDate());
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [selectedOrder, setSelectedOrder] = useState<ApiFinancialOrder | null>(null);
    const [deletingOrder, setDeletingOrder] = useState<ApiFinancialOrder | null>(null);
    const { data: professionals = [] } = useFinancialCheckoutContext(
        canAccessCashier && canReadAll,
    );
    const { data: departments = [], isLoading: isLoadingDepartments } =
        useFinancialServiceDepartments(canAccessCashier && canReadAll);
    const { data: paymentMethods = [] } = usePaymentMethodsList(true, canAccessCashier);
    const { data: cashFlow } = useCashFlowSummary(
        {
            startDate: startDate || undefined,
            endDate: endDate || undefined,
        },
        canReadAll,
    );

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

    const { data, isLoading, isFetching, isError, error, refetch } = useFinancialOrdersList(
        {
            page,
            limit: 15,
            search: debouncedSearch || undefined,
            status: statusFilter || undefined,
            billingType: billingTypeFilter || undefined,
            professionalId: canReadAll && professionalFilter ? professionalFilter : undefined,
            departmentIds: canReadAll && departmentFilter.length > 0 ? departmentFilter : undefined,
            paymentMethodId: paymentMethodFilter || undefined,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
        },
        canAccessCashier,
    );
    const deleteMutation = useDeleteFinancialOrder();
    if (!canAccessCashier) {
        return (
            <Navigate
                to={
                    can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE)
                        ? APP_ROUTES.financialPayouts
                        : APP_ROUTES.financialSettings
                }
                replace
            />
        );
    }
    const orders = data?.orders ?? [];
    const summary = data?.summary;
    const meta = data?.meta;
    const todayIso = getTodayIsoDate();
    const monthStartIso = getFirstDayOfCurrentMonthIso();
    const sevenDaysStartIso = addDaysToIso(todayIso, -6);
    const activePreset: 'today' | '7d' | 'month' | 'all' | 'custom' =
        startDate === todayIso && endDate === todayIso
            ? 'today'
            : startDate === sevenDaysStartIso && endDate === todayIso
              ? '7d'
              : startDate === monthStartIso && endDate === todayIso
                ? 'month'
                : !startDate && !endDate
                  ? 'all'
                  : 'custom';
    const applyPeriodPreset = (nextStart: string, nextEnd: string) => {
        setStartDate(nextStart);
        setEndDate(nextEnd);
        setPage(1);
    };
    const advancedFilterCount =
        (activePreset === 'custom' ? 1 : 0) +
        (canReadAll && professionalFilter ? 1 : 0) +
        (canReadAll && departmentFilter.length > 0 ? 1 : 0) +
        (paymentMethodFilter ? 1 : 0) +
        (billingTypeFilter ? 1 : 0);
    const hasAnyFilter = Boolean(search.trim()) || Boolean(statusFilter) || advancedFilterCount > 0;
    const handleClearFilters = () => {
        setSearch('');
        setStatusFilter('');
        setProfessionalFilter('');
        setProfessionalSearch('');
        setDepartmentFilter([]);
        setPaymentMethodFilter('');
        setBillingTypeFilter('');
        setStartDate(monthStartIso);
        setEndDate(todayIso);
        setPage(1);
    };
    const selectedProfessionalName = professionals.find((p) => p.id === professionalFilter)?.name;
    const selectedPaymentMethodName = paymentMethods.find(
        (pm) => pm.id === paymentMethodFilter,
    )?.name;
    const activeChips: Array<{ id: string; label: string; onClear: () => void }> = [];
    if (statusFilter) {
        activeChips.push({
            id: 'status',
            label: `Situação: ${FINANCIAL_ORDER_STATUS_LABELS[statusFilter]}`,
            onClear: () => {
                setStatusFilter('');
                setPage(1);
            },
        });
    }
    if (activePreset === 'custom') {
        const rangeLabel =
            startDate && endDate
                ? `${formatDateBr(startDate)} – ${formatDateBr(endDate)}`
                : startDate
                  ? `A partir de ${formatDateBr(startDate)}`
                  : `Até ${formatDateBr(endDate)}`;
        activeChips.push({
            id: 'period',
            label: `Período: ${rangeLabel}`,
            onClear: () => applyPeriodPreset(monthStartIso, todayIso),
        });
    }
    if (canReadAll && professionalFilter) {
        activeChips.push({
            id: 'professional',
            label: `Profissional: ${selectedProfessionalName ?? 'Selecionado'}`,
            onClear: () => {
                setProfessionalFilter('');
                setPage(1);
            },
        });
    }
    if (canReadAll) {
        for (const departmentId of departmentFilter) {
            const departmentName = departments.find((d) => d.id === departmentId)?.name;
            activeChips.push({
                id: `department:${departmentId}`,
                label: `Departamento: ${departmentName ?? 'Selecionado'}`,
                onClear: () => {
                    setDepartmentFilter((current) => current.filter((id) => id !== departmentId));
                    setPage(1);
                },
            });
        }
    }
    if (paymentMethodFilter) {
        activeChips.push({
            id: 'payment-method',
            label: `Meio: ${selectedPaymentMethodName ?? 'Selecionado'}`,
            onClear: () => {
                setPaymentMethodFilter('');
                setPage(1);
            },
        });
    }
    if (billingTypeFilter) {
        activeChips.push({
            id: 'billing-type',
            label: `Faturamento: ${billingTypeFilter === 'insurance' ? 'Convênio' : 'Particular'}`,
            onClear: () => {
                setBillingTypeFilter('');
                setPage(1);
            },
        });
    }
    const receivedRatePct =
        summary && summary.grossBilledCents > 0
            ? Math.min(
                  100,
                  Math.max(
                      0,
                      Math.round((summary.receivedPaidCents / summary.grossBilledCents) * 100),
                  ),
              )
            : 0;
    const handleConfirmDelete = async () => {
        if (!deletingOrder) return;
        try {
            await deleteMutation.mutateAsync({
                orderId: deletingOrder.id,
                appointmentId: deletingOrder.appointmentId,
                patientId: deletingOrder.patientId,
            });
            addToast({
                variant: 'success',
                title: 'Lançamento excluído',
                description: `Comanda de ${deletingOrder.patientName} removida com auditoria.`,
            });
            setDeletingOrder(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o lançamento',
                description: getApiErrorMessage(err),
            });
        }
    };
    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                        Caixa e Lançamentos
                    </h2>
                    <span
                        className={cn(
                            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                            summary?.scope === 'own'
                                ? 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200'
                                : 'border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-800/70 dark:bg-brand-950/50 dark:text-brand-200',
                        )}
                    >
                        {summary?.scope === 'own'
                            ? 'Seus atendimentos'
                            : 'Visão completa da clínica'}
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                    <div
                        role="group"
                        aria-label="Atalhos de período"
                        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                        {[
                            { id: 'today' as const, label: 'Hoje', start: todayIso, end: todayIso },
                            {
                                id: '7d' as const,
                                label: '7 dias',
                                start: sevenDaysStartIso,
                                end: todayIso,
                            },
                            {
                                id: 'month' as const,
                                label: 'Mês atual',
                                start: monthStartIso,
                                end: todayIso,
                            },
                            { id: 'all' as const, label: 'Tudo', start: '', end: '' },
                        ].map((preset) => {
                            const isActive = activePreset === preset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => applyPeriodPreset(preset.start, preset.end)}
                                    className={cn(
                                        'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                                        isActive
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}
                        {activePreset === 'custom' && (
                            <button
                                type="button"
                                onClick={() => setShowAdvancedFilters(true)}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs cursor-pointer"
                            >
                                <Calendar className="h-3 w-3" aria-hidden="true" />
                                <span>Personalizado</span>
                            </button>
                        )}
                    </div>
                    {canCreate && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => {
                                setSelectedOrder(null);
                                setCheckoutOpen(true);
                            }}
                        >
                            Novo lançamento avulso
                        </Button>
                    )}
                </div>
            </div>
            {isLoading && !summary ? (
                <section
                    aria-label="Carregando indicadores financeiros"
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
                >
                    {Array.from({ length: 5 }).map((_, idx) => (
                        <div
                            key={idx}
                            className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="flex items-center justify-between">
                                <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800" />
                            </div>
                            <div className="mt-4 h-6 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                            <div className="mt-3 h-3 w-36 rounded bg-slate-100 dark:bg-slate-800" />
                        </div>
                    ))}
                </section>
            ) : (
                summary && (
                    <section
                        aria-label="Indicadores financeiros do período"
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5"
                    >
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-3">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Bruto no período
                                    </span>
                                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                                        {formatCentsToBRL(summary.grossBilledCents)}
                                    </p>
                                </div>
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                                    <Receipt className="h-4 w-4" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                    <div
                                        className="h-full rounded-full bg-emerald-500 transition-all"
                                        style={{ width: `${receivedRatePct}%` }}
                                    />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                    <span className="font-medium text-emerald-700 dark:text-emerald-300">
                                        Recebido: {formatCentsToBRL(summary.receivedPaidCents)}
                                    </span>
                                    {summary.pendingBalanceCents > 0 && (
                                        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                            Aberto: {formatCentsToBRL(summary.pendingBalanceCents)}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-3">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Taxas de meios
                                    </span>
                                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                                        {formatCentsToBRL(summary.totalFeeCents)}
                                    </p>
                                </div>
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                    <Percent className="h-4 w-4" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>
                                    {summary.grossBilledCents > 0
                                        ? `${formatSharePercent(summary.totalFeeCents, summary.grossBilledCents)} do bruto`
                                        : 'Sem faturamento'}
                                </span>
                                <span className="font-medium text-slate-600 dark:text-slate-300">
                                    {summary.ordersCount} comanda(s)
                                </span>
                            </div>
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-3">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Materiais / Lab
                                    </span>
                                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                                        {formatCentsToBRL(summary.totalMaterialCostCents)}
                                    </p>
                                </div>
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                                    <FlaskConical className="h-4 w-4" aria-hidden="true" />
                                </div>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Reposição deduzida da base de cálculo
                            </p>
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between gap-3">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Repasses
                                    </span>
                                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                                        {formatCentsToBRL(summary.professionalCommissionCents)}
                                    </p>
                                </div>
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                                    <HandCoins className="h-4 w-4" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>
                                    {summary.scope === 'own'
                                        ? 'Apurado para você'
                                        : 'Parcela dos profissionais'}
                                </span>
                                {summary.grossBilledCents > 0 && (
                                    <span className="font-semibold text-sky-700 dark:text-sky-300">
                                        {formatSharePercent(
                                            summary.professionalCommissionCents,
                                            summary.grossBilledCents,
                                        )}
                                    </span>
                                )}
                            </div>
                        </div>
                        {summary.scope === 'all' ? (
                            <div
                                className={cn(
                                    'rounded-2xl border p-4 flex flex-col justify-between gap-3',
                                    summary.clinicNetCents >= 0
                                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/25'
                                        : 'border-red-200 bg-red-50/70 dark:border-red-800/70 dark:bg-red-950/25',
                                )}
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <span
                                            className={cn(
                                                'text-[11px] font-semibold uppercase tracking-wider',
                                                summary.clinicNetCents >= 0
                                                    ? 'text-emerald-800 dark:text-emerald-300'
                                                    : 'text-red-800 dark:text-red-300',
                                            )}
                                        >
                                            Líquido Clínica
                                        </span>
                                        <p
                                            className={cn(
                                                'mt-1 font-mono text-xl font-bold tabular-nums',
                                                summary.clinicNetCents >= 0
                                                    ? 'text-emerald-900 dark:text-emerald-200'
                                                    : 'text-red-700 dark:text-red-300',
                                            )}
                                        >
                                            {formatCentsToBRL(summary.clinicNetCents)}
                                        </p>
                                    </div>
                                    <div
                                        className={cn(
                                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                                            summary.clinicNetCents >= 0
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                                : 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
                                        )}
                                    >
                                        <TrendingUp className="h-4 w-4" aria-hidden="true" />
                                    </div>
                                </div>
                                <div
                                    className={cn(
                                        'flex items-center justify-between gap-2 text-[11px]',
                                        summary.clinicNetCents >= 0
                                            ? 'text-emerald-800/85 dark:text-emerald-300/85'
                                            : 'text-red-800/85 dark:text-red-300/85',
                                    )}
                                >
                                    <span>Após taxas, material e repasses</span>
                                    {summary.grossBilledCents > 0 && (
                                        <span className="font-semibold">
                                            {formatSharePercent(
                                                summary.clinicNetCents,
                                                summary.grossBilledCents,
                                            )}
                                        </span>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800/70 dark:bg-emerald-950/25 flex flex-col justify-between gap-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                                            Comandas quitadas
                                        </span>
                                        <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
                                            {summary.paidOrdersCount} / {summary.ordersCount}
                                        </p>
                                    </div>
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                    </div>
                                </div>
                                <p className="text-[11px] text-emerald-800/85 dark:text-emerald-300/85">
                                    {summary.ordersCount - summary.paidOrdersCount > 0
                                        ? `${summary.ordersCount - summary.paidOrdersCount} aguardando quitação`
                                        : 'Todas elegíveis para repasse'}
                                </p>
                            </div>
                        )}
                    </section>
                )
            )}
            {canReadAll && cashFlow && (
                <section
                    aria-label="Fluxo de caixa do período"
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5"
                >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Fluxo de caixa do período
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatPeriodLabel(cashFlow.periodStart, cashFlow.periodEnd)} —
                                entradas recebidas menos saídas efetivamente pagas.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                Contas em aberto: {formatCentsToBRL(cashFlow.openPayablesCents)}
                            </span>
                            {cashFlow.overduePayablesCents > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                    Vencidas: {formatCentsToBRL(cashFlow.overduePayablesCents)}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/25">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                                Entradas recebidas
                            </span>
                            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
                                {formatCentsToBRL(cashFlow.incomeReceivedCents)}
                            </p>
                        </div>
                        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 dark:border-rose-800/60 dark:bg-rose-950/25">
                            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                                Saídas pagas
                            </span>
                            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-900 dark:text-rose-200">
                                {formatCentsToBRL(cashFlow.expensesPaidCents)}
                            </p>
                        </div>
                        <div
                            className={cn(
                                'rounded-xl border p-3.5',
                                cashFlow.netResultCents >= 0
                                    ? 'border-brand-200 bg-brand-50/60 dark:border-brand-800/60 dark:bg-brand-950/25'
                                    : 'border-red-200 bg-red-50/60 dark:border-red-800/60 dark:bg-red-950/25',
                            )}
                        >
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                Resultado do período
                            </span>
                            <p
                                className={cn(
                                    'mt-1 font-mono text-lg font-bold tabular-nums',
                                    cashFlow.netResultCents >= 0
                                        ? 'text-brand-900 dark:text-brand-200'
                                        : 'text-red-800 dark:text-red-300',
                                )}
                            >
                                {formatCentsToBRL(cashFlow.netResultCents)}
                            </p>
                        </div>
                    </div>
                </section>
            )}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-100 p-4 dark:border-slate-800 space-y-3">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-1 flex-wrap items-center gap-2.5">
                            <SearchInput
                                surface="subtle"
                                containerClassName="flex-1 min-w-[220px] max-w-sm"
                                className="min-h-10"
                                placeholder="Buscar paciente ou pagador..."
                                loading={isFetching && !isLoading}
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                            />
                            <div
                                role="group"
                                aria-label="Filtrar por situação"
                                className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                            >
                                {STATUS_PILL_OPTIONS.map((opt) => {
                                    const isActive = statusFilter === opt.value;
                                    return (
                                        <button
                                            key={opt.value || 'all'}
                                            type="button"
                                            onClick={() => {
                                                setStatusFilter(opt.value);
                                                setPage(1);
                                            }}
                                            className={cn(
                                                'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                                                isActive
                                                    ? opt.activeClass
                                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                            )}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {meta && (
                                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    {meta.total} {meta.total === 1 ? 'lançamento' : 'lançamentos'}
                                </span>
                            )}
                            <button
                                type="button"
                                aria-expanded={showAdvancedFilters}
                                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
                                    showAdvancedFilters || advancedFilterCount > 0
                                        ? 'border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-700 dark:bg-brand-950/40 dark:text-brand-200'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Filtros</span>
                                {advancedFilterCount > 0 && (
                                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                                        {advancedFilterCount}
                                    </span>
                                )}
                                <ChevronDown
                                    className={cn(
                                        'h-3.5 w-3.5 transition-transform',
                                        showAdvancedFilters && 'rotate-180',
                                    )}
                                    aria-hidden="true"
                                />
                            </button>
                            {hasAnyFilter && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={
                                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={handleClearFilters}
                                >
                                    Limpar
                                </Button>
                            )}
                        </div>
                    </div>
                    {showAdvancedFilters && (
                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                                <Input
                                    id="cashier-start-date"
                                    label="Data inicial"
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => {
                                        setStartDate(e.target.value);
                                        setPage(1);
                                    }}
                                />
                                <Input
                                    id="cashier-end-date"
                                    label="Data final"
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => {
                                        setEndDate(e.target.value);
                                        setPage(1);
                                    }}
                                />
                                {canReadAll && (
                                    <AsyncSearchCombobox
                                        label="Profissional"
                                        minSearchLength={1}
                                        searchValue={professionalSearch}
                                        onSearchChange={setProfessionalSearch}
                                        selectedOption={selectedProfessionalOption}
                                        onSelect={(option) => {
                                            setProfessionalFilter(option?.id ?? '');
                                            setPage(1);
                                        }}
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
                                {canReadAll && (
                                    <DepartmentMultiSelect
                                        departments={departments}
                                        selectedIds={departmentFilter}
                                        onChange={(ids) => {
                                            setDepartmentFilter(ids);
                                            setPage(1);
                                        }}
                                        loading={isLoadingDepartments}
                                    />
                                )}
                                <Select
                                    id="cashier-pm-filter"
                                    label="Meio de pagamento"
                                    value={paymentMethodFilter}
                                    onChange={(e) => {
                                        setPaymentMethodFilter(e.target.value);
                                        setPage(1);
                                    }}
                                >
                                    <option value="">Todos os meios</option>
                                    {paymentMethods.map((pm) => (
                                        <option key={pm.id} value={pm.id}>
                                            {pm.name}
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    id="cashier-billing-filter"
                                    label="Faturamento"
                                    value={billingTypeFilter}
                                    onChange={(e) => {
                                        setBillingTypeFilter(
                                            e.target.value as '' | FinancialBillingType,
                                        );
                                        setPage(1);
                                    }}
                                >
                                    <option value="">Todos</option>
                                    <option value="private">Particular</option>
                                    <option value="insurance">Convênio</option>
                                </Select>
                            </div>
                        </div>
                    )}
                    {activeChips.some(
                        (chip) => !chip.id.startsWith('department:') || showAdvancedFilters,
                    ) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-400 mr-1">
                                Ativos:
                            </span>
                            {activeChips
                                .filter(
                                    (chip) =>
                                        !chip.id.startsWith('department:') || showAdvancedFilters,
                                )
                                .map((chip) => (
                                    <span
                                        key={chip.id}
                                        className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-800 dark:border-brand-800/70 dark:bg-brand-950/50 dark:text-brand-200"
                                    >
                                        <span>{chip.label}</span>
                                        <button
                                            type="button"
                                            aria-label={`Remover filtro ${chip.label}`}
                                            onClick={chip.onClear}
                                            className="rounded-full p-0.5 hover:bg-brand-200/70 dark:hover:bg-brand-800 cursor-pointer"
                                        >
                                            <X className="h-3 w-3" aria-hidden="true" />
                                        </button>
                                    </span>
                                ))}
                        </div>
                    )}
                </div>
                {isLoading ? (
                    <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando lançamentos financeiros...</span>
                    </div>
                ) : isError ? (
                    <div className="p-6">
                        <EmptyState
                            icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                            title="Não foi possível carregar os lançamentos"
                            description={getApiErrorMessage(error)}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetch()}
                                >
                                    Tentar novamente
                                </Button>
                            }
                        />
                    </div>
                ) : orders.length === 0 ? (
                    <div className="p-6">
                        <EmptyState
                            icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
                            title="Nenhum lançamento encontrado no período"
                            description="Ajuste os filtros aplicados ou registre um novo lançamento avulso ou pela Agenda."
                            action={
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    {hasAnyFilter && (
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={handleClearFilters}
                                        >
                                            Limpar filtros
                                        </Button>
                                    )}
                                    {canCreate && (
                                        <Button
                                            type="button"
                                            variant="primary"
                                            size="sm"
                                            leftIcon={
                                                <Plus className="h-4 w-4" aria-hidden="true" />
                                            }
                                            onClick={() => {
                                                setSelectedOrder(null);
                                                setCheckoutOpen(true);
                                            }}
                                        >
                                            Novo lançamento avulso
                                        </Button>
                                    )}
                                </div>
                            }
                        />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <th className="py-3 px-4">Competência / Origem</th>
                                    <th className="py-3 px-4">Paciente / Pagador</th>
                                    <th className="py-3 px-4">Serviços e Profissionais</th>
                                    <th className="py-3 px-4">Pagamentos</th>
                                    <th className="py-3 px-4 text-right">Total / Pago</th>
                                    <th className="py-3 px-4">Situação</th>
                                    <th className="py-3 px-4 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                                {orders.map((order) => {
                                    const hasClosedPayout = order.items.some(
                                        (item) => item.payoutId !== null,
                                    );
                                    const professionalNames = Array.from(
                                        new Set(order.items.map((i) => i.professionalName)),
                                    ).join(', ');
                                    const openBalanceCents = Math.max(
                                        0,
                                        order.grossTotalCents - order.totalPaidCents,
                                    );
                                    return (
                                        <tr
                                            key={order.id}
                                            className={cn(
                                                'hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-[background-color,opacity]',
                                                hasClosedPayout && 'opacity-60 hover:opacity-80',
                                            )}
                                        >
                                            <td className="py-3.5 px-4 whitespace-nowrap">
                                                <div className="font-mono text-xs font-medium text-slate-900 dark:text-white">
                                                    {formatDateTime(order.occurredAt, {
                                                        withSeconds: false,
                                                    })}
                                                </div>
                                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                    {order.appointmentId ? (
                                                        <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300">
                                                            <Calendar
                                                                className="h-2.5 w-2.5"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Agenda</span>
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                            <FileText
                                                                className="h-2.5 w-2.5"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Avulso</span>
                                                        </span>
                                                    )}
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                                            order.billingType === 'insurance'
                                                                ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-300'
                                                                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
                                                        )}
                                                    >
                                                        {order.billingType === 'insurance'
                                                            ? 'Convênio'
                                                            : 'Particular'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4">
                                                {order.patientId && canViewPatients ? (
                                                    <Link
                                                        to={buildRoute('patientRecord', {
                                                            patientId: order.patientId,
                                                        })}
                                                        className="font-medium text-brand-700 hover:underline dark:text-brand-300"
                                                    >
                                                        {order.patientName}
                                                    </Link>
                                                ) : (
                                                    <span className="font-medium text-slate-900 dark:text-white">
                                                        {order.patientName}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 max-w-64">
                                                <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                                    {order.items
                                                        .map(
                                                            (i) =>
                                                                `${i.quantity}x ${i.serviceName}`,
                                                        )
                                                        .join(', ')}
                                                </div>
                                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                    {professionalNames}
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 max-w-56">
                                                {order.payments.length > 0 ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {order.payments.map((p) => (
                                                            <span
                                                                key={p.id}
                                                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
                                                            >
                                                                <CreditCard
                                                                    className="h-3 w-3 text-slate-400"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>
                                                                    {p.installments > 1
                                                                        ? `${p.paymentMethodName} ${p.installments}x`
                                                                        : p.paymentMethodName}
                                                                </span>
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <span className="text-xs italic text-slate-400 dark:text-slate-500">
                                                        Sem pagamento
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                <div className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                                                    {formatCentsToBRL(order.grossTotalCents)}
                                                </div>
                                                <div className="mt-0.5 flex items-center justify-end gap-1.5 font-mono text-[11px] tabular-nums">
                                                    <span className="text-emerald-700 dark:text-emerald-300">
                                                        Pago{' '}
                                                        {formatCentsToBRL(order.totalPaidCents)}
                                                    </span>
                                                    {openBalanceCents > 0 && (
                                                        <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                                            +{formatCentsToBRL(openBalanceCents)}{' '}
                                                            aberto
                                                        </span>
                                                    )}
                                                </div>
                                                {order.totalFeeCents > 0 && (
                                                    <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                                                        Taxa {formatCentsToBRL(order.totalFeeCents)}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3.5 px-4 whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <span
                                                        className={cn(
                                                            'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                                                            FINANCIAL_ORDER_STATUS_BADGE_CLASSES[
                                                                order.status
                                                            ],
                                                        )}
                                                    >
                                                        {
                                                            FINANCIAL_ORDER_STATUS_LABELS[
                                                                order.status
                                                            ]
                                                        }
                                                    </span>
                                                    {hasClosedPayout && (
                                                        <span
                                                            title="Vinculado a lote de repasse fechado"
                                                            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400"
                                                        >
                                                            <Lock
                                                                className="h-3 w-3"
                                                                aria-hidden="true"
                                                            />
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1">
                                                    <Button
                                                        type="button"
                                                        variant={
                                                            (order.status === 'pending' ||
                                                                order.status === 'partial') &&
                                                            (canCreate || canUpdate)
                                                                ? 'primary'
                                                                : 'secondary'
                                                        }
                                                        size="sm"
                                                        leftIcon={
                                                            <Edit2
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        }
                                                        onClick={() => {
                                                            setSelectedOrder(order);
                                                            setCheckoutOpen(true);
                                                        }}
                                                    >
                                                        {(order.status === 'pending' ||
                                                            order.status === 'partial') &&
                                                        (canCreate || canUpdate)
                                                            ? 'Receber'
                                                            : canUpdate && !hasClosedPayout
                                                              ? 'Editar'
                                                              : 'Detalhes'}
                                                    </Button>
                                                    {canDelete && !hasClosedPayout && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            aria-label={`Excluir lançamento de ${order.patientName}`}
                                                            className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                                            onClick={() => setDeletingOrder(order)}
                                                        >
                                                            <Trash2
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
            {meta && orders.length > 0 && (
                <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
            )}
            <FinancialCheckoutModal
                open={checkoutOpen}
                onClose={() => {
                    setCheckoutOpen(false);
                    setSelectedOrder(null);
                }}
                existingOrder={selectedOrder}
            />
            <ConfirmDialog
                open={deletingOrder !== null}
                onClose={() => setDeletingOrder(null)}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir lançamento financeiro?"
                description={`Tem certeza que deseja excluir o lançamento de ${deletingOrder?.patientName ?? ''} (${deletingOrder ? formatCentsToBRL(deletingOrder.grossTotalCents) : ''})?`}
                confirmLabel="Excluir lançamento"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}

import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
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
import { formatDateBr } from '@/shared/utils/date';
import {
    Ban,
    CalendarClock,
    CircleDollarSign,
    Clock,
    Eye,
    Loader2,
    Pencil,
    Plus,
    ReceiptText,
    ShieldAlert,
    Trash2,
    TrendingDown,
    TrendingUp,
    TriangleAlert,
    Wallet,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
    useCancelExpense,
    useCashFlowSummary,
    useDeleteFinancialExpense,
    useExpenseCategoryOptions,
    useExpenseOptions,
    useFinancialExpensesList,
    useFinancialPartnerOptions,
} from '../api/expensesApi';
import { ExpenseFormModal } from '../components/ExpenseFormModal';
import { ExpensePaymentModal } from '../components/ExpensePaymentModal';
import { RecurringExpensesSection } from '../components/RecurringExpensesSection';
import type { ApiFinancialExpense, FinancialExpenseStatusFilter } from '../types';
import {
    EXPENSE_STATUS_BADGE_CLASSES,
    EXPENSE_STATUS_LABELS,
    formatPeriodLabel,
    getCurrentMonthRange,
} from '../utils/expenses';
import { formatCentsToBRL } from '../../utils/money';

const PAGE_LIMIT = 20;

type ExpensesTab = 'payables' | 'all' | 'recurring';
type StatusFilterValue = '' | FinancialExpenseStatusFilter;

interface SummaryCardProps {
    label: string;
    value: string;
    subtitle?: string;
    icon: ReactNode;
    tone?: 'default' | 'danger' | 'success' | 'warning';
}

function SummaryCard({ label, value, subtitle, icon, tone = 'default' }: SummaryCardProps) {
    const toneClasses = {
        default: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
        danger: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
        success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
        warning: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
    } as const;

    return (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {label}
                    </span>
                    <p className="mt-1 truncate font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                        {value}
                    </p>
                </div>
                <div
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        toneClasses[tone],
                    )}
                >
                    {icon}
                </div>
            </div>
            {subtitle && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
        </div>
    );
}

function ExpenseStatusBadges({ expense }: { expense: ApiFinancialExpense }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <span
                className={cn(
                    'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                    EXPENSE_STATUS_BADGE_CLASSES[expense.status],
                )}
            >
                {EXPENSE_STATUS_LABELS[expense.status]}
            </span>
            {expense.isOverdue && (
                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                    <TriangleAlert className="h-3 w-3" aria-hidden="true" />
                    Atrasada
                </span>
            )}
            {expense.origin === 'recurring' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-300">
                    <CalendarClock className="h-3 w-3" aria-hidden="true" />
                    Recorrente
                </span>
            )}
        </div>
    );
}

export function FinancialExpensesPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();

    const canView =
        can(PERMISSIONS.FINANCIAL_EXPENSES_SHOW) || can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE);
    const canManage = can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE);

    const [tab, setTab] = useState<ExpensesTab>('payables');
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const search = useDebounce(searchInput.trim(), 350);
    const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('open');
    const [supplierId, setSupplierId] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [professionalId, setProfessionalId] = useState('');
    const [departmentId, setDepartmentId] = useState('');
    const [dueFrom, setDueFrom] = useState('');
    const [dueTo, setDueTo] = useState('');

    const [formOpen, setFormOpen] = useState(false);
    const [editingExpense, setEditingExpense] = useState<ApiFinancialExpense | null>(null);
    const [paymentModal, setPaymentModal] = useState<{ open: boolean; expenseId: string | null }>({
        open: false,
        expenseId: null,
    });
    const [deletingExpense, setDeletingExpense] = useState<ApiFinancialExpense | null>(null);
    const [cancellingExpense, setCancellingExpense] = useState<ApiFinancialExpense | null>(null);

    const monthRange = useMemo(() => getCurrentMonthRange(), []);

    const optionsQuery = useExpenseOptions(!loadingPermissions && canView);
    const partnersQuery = useFinancialPartnerOptions(!loadingPermissions && canView, {
        kind: 'supplier',
    });
    const categoriesQuery = useExpenseCategoryOptions(!loadingPermissions && canView);

    const { data: cashFlow, isLoading: loadingCashFlow } = useCashFlowSummary(
        { startDate: monthRange.start, endDate: monthRange.end },
        !loadingPermissions && canView,
    );

    const hasInvalidDueRange = Boolean(dueFrom && dueTo && dueFrom > dueTo);
    const validDueFrom = hasInvalidDueRange ? undefined : dueFrom || undefined;
    const validDueTo = hasInvalidDueRange ? undefined : dueTo || undefined;

    const expensesEnabled = !loadingPermissions && canView && tab !== 'recurring';
    const { data, isLoading, isFetching, isError, error, refetch } = useFinancialExpensesList(
        {
            page,
            limit: PAGE_LIMIT,
            search,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(supplierId ? { supplierId } : {}),
            ...(categoryId ? { categoryId } : {}),
            ...(professionalId ? { professionalId } : {}),
            ...(departmentId ? { departmentId } : {}),
            ...(validDueFrom ? { dueFrom: validDueFrom } : {}),
            ...(validDueTo ? { dueTo: validDueTo } : {}),
            orderBy: tab === 'payables' ? 'due_asc' : 'created_desc',
        },
        expensesEnabled,
    );

    const deleteMutation = useDeleteFinancialExpense();
    const cancelMutation = useCancelExpense();

    const expenses = data?.expenses ?? [];
    const meta = data?.meta;
    const hasFilters = Boolean(
        search ||
        statusFilter ||
        supplierId ||
        categoryId ||
        professionalId ||
        departmentId ||
        dueFrom ||
        dueTo,
    );

    const handleTabChange = (nextTab: ExpensesTab) => {
        setTab(nextTab);
        setPage(1);
        if (nextTab === 'payables') {
            setStatusFilter('open');
        } else if (nextTab === 'all') {
            setStatusFilter('');
        }
    };

    const clearFilters = () => {
        setSearchInput('');
        setStatusFilter(tab === 'payables' ? 'open' : '');
        setSupplierId('');
        setCategoryId('');
        setProfessionalId('');
        setDepartmentId('');
        setDueFrom('');
        setDueTo('');
        setPage(1);
    };

    const openCreate = () => {
        setEditingExpense(null);
        setFormOpen(true);
    };

    const openEdit = (expense: ApiFinancialExpense) => {
        setEditingExpense(expense);
        setFormOpen(true);
    };

    const openPayments = (expense: ApiFinancialExpense) => {
        setPaymentModal({ open: true, expenseId: expense.id });
    };

    const handleConfirmDelete = async () => {
        if (!deletingExpense) return;
        try {
            await deleteMutation.mutateAsync(deletingExpense.id);
            if (expenses.length === 1 && page > 1) setPage((prev) => prev - 1);
            addToast({
                variant: 'info',
                title: 'Despesa excluída',
                description: `${deletingExpense.description} foi removida.`,
            });
            setDeletingExpense(null);
        } catch (deleteError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a despesa',
                description: getApiErrorMessage(deleteError),
            });
        }
    };

    const handleConfirmCancel = async () => {
        if (!cancellingExpense) return;
        try {
            await cancelMutation.mutateAsync({ id: cancellingExpense.id });
            addToast({
                variant: 'info',
                title: 'Despesa cancelada',
                description: `${cancellingExpense.description} não entra mais nas contas a pagar.`,
            });
            setCancellingExpense(null);
        } catch (cancelError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível cancelar a despesa',
                description: getApiErrorMessage(cancelError),
            });
        }
    };

    if (loadingPermissions) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Verificando permissões de acesso...</span>
            </div>
        );
    }

    if (!canView) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui permissão para visualizar as despesas da clínica."
            />
        );
    }

    const statusOptions: { value: StatusFilterValue; label: string }[] =
        tab === 'payables'
            ? [
                  { value: 'open', label: 'Em aberto' },
                  { value: 'overdue', label: 'Vencidas' },
              ]
            : [
                  { value: '', label: 'Todas as situações' },
                  { value: 'pending', label: 'Pendentes' },
                  { value: 'partial', label: 'Pagamento parcial' },
                  { value: 'paid', label: 'Pagas' },
                  { value: 'overdue', label: 'Vencidas' },
                  { value: 'cancelled', label: 'Canceladas' },
              ];

    return (
        <div className="space-y-5">
            <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white sm:text-xl">
                        Despesas e Contas a Pagar
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Registre saídas da clínica, acompanhe vencimentos, pagamentos parciais e
                        custos recorrentes vinculados a fornecedores, profissionais e departamentos.
                    </p>
                </div>
                {canManage && (
                    <Button
                        size="sm"
                        onClick={openCreate}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                        Nova despesa
                    </Button>
                )}
            </section>

            <section
                aria-label="Resumo financeiro de despesas"
                className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
            >
                <SummaryCard
                    label="Contas em aberto"
                    value={cashFlow ? formatCentsToBRL(cashFlow.openPayablesCents) : 'R$ —'}
                    subtitle="Saldo pendente de despesas ativas"
                    icon={<Clock className="h-4 w-4" aria-hidden="true" />}
                    tone="warning"
                />
                <SummaryCard
                    label="Vencidas"
                    value={cashFlow ? formatCentsToBRL(cashFlow.overduePayablesCents) : 'R$ —'}
                    subtitle="Saldo em aberto já atrasado"
                    icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />}
                    tone={cashFlow && cashFlow.overduePayablesCents > 0 ? 'danger' : 'default'}
                />
                <SummaryCard
                    label="Pagas no mês"
                    value={cashFlow ? formatCentsToBRL(cashFlow.expensesPaidCents) : 'R$ —'}
                    subtitle={
                        cashFlow
                            ? formatPeriodLabel(cashFlow.periodStart, cashFlow.periodEnd)
                            : undefined
                    }
                    icon={<TrendingDown className="h-4 w-4" aria-hidden="true" />}
                />
                <SummaryCard
                    label="Recorrentes ativas/mês"
                    value={
                        cashFlow ? formatCentsToBRL(cashFlow.activeRecurringMonthlyCents) : 'R$ —'
                    }
                    subtitle="Custo mensal previsto dos modelos vigentes"
                    icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                />
                <SummaryCard
                    label="Resultado do mês"
                    value={cashFlow ? formatCentsToBRL(cashFlow.netResultCents) : 'R$ —'}
                    subtitle={
                        cashFlow
                            ? `Entradas ${formatCentsToBRL(cashFlow.incomeReceivedCents)} − Saídas ${formatCentsToBRL(cashFlow.expensesPaidCents)}`
                            : undefined
                    }
                    icon={
                        cashFlow && cashFlow.netResultCents >= 0 ? (
                            <TrendingUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                            <TrendingDown className="h-4 w-4" aria-hidden="true" />
                        )
                    }
                    tone={
                        cashFlow ? (cashFlow.netResultCents >= 0 ? 'success' : 'danger') : 'default'
                    }
                />
            </section>
            {loadingCashFlow && (
                <p className="text-xs text-slate-500 dark:text-slate-400">Atualizando resumo...</p>
            )}

            <nav role="tablist" aria-label="Visões de despesas" className="flex flex-wrap gap-2">
                {(
                    [
                        { id: 'payables', label: 'Contas a pagar', icon: Clock },
                        { id: 'all', label: 'Todas as saídas', icon: ReceiptText },
                        { id: 'recurring', label: 'Recorrentes', icon: CalendarClock },
                    ] as const
                ).map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleTabChange(item.id)}
                            className={cn(
                                'inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors',
                                active
                                    ? 'border-brand-600 bg-white text-brand-900 shadow-xs dark:border-brand-400 dark:bg-slate-900 dark:text-brand-200'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-white hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-200',
                            )}
                        >
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                        </button>
                    );
                })}
            </nav>

            {tab === 'recurring' ? (
                <RecurringExpensesSection canManage={canManage} />
            ) : (
                <>
                    <section
                        aria-label="Filtros de despesas"
                        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 xl:grid-cols-4"
                    >
                        <div className="space-y-1.5">
                            <label
                                htmlFor="expenses-search"
                                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                            >
                                Buscar
                            </label>
                            <SearchInput
                                id="expenses-search"
                                value={searchInput}
                                onChange={(event) => {
                                    setSearchInput(event.target.value);
                                    setPage(1);
                                }}
                                placeholder="Descrição ou fornecedor..."
                                aria-label="Buscar despesas por descrição ou fornecedor"
                            />
                        </div>
                        <Select
                            label="Situação"
                            value={statusFilter}
                            onChange={(event) => {
                                setStatusFilter(event.target.value as StatusFilterValue);
                                setPage(1);
                            }}
                        >
                            {statusOptions.map((option) => (
                                <option key={option.value || 'all'} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </Select>
                        <Select
                            label="Fornecedor"
                            value={supplierId}
                            onChange={(event) => {
                                setSupplierId(event.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">Todos os fornecedores</option>
                            {(partnersQuery.data ?? []).map((partner) => (
                                <option key={partner.id} value={partner.id}>
                                    {partner.name}
                                </option>
                            ))}
                        </Select>
                        <Select
                            label="Categoria"
                            value={categoryId}
                            onChange={(event) => {
                                setCategoryId(event.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">Todas as categorias</option>
                            {(categoriesQuery.data ?? [])
                                .filter((category) => category.isActive)
                                .map((category) => (
                                    <option key={category.id} value={category.id}>
                                        {category.name}
                                    </option>
                                ))}
                        </Select>
                        <Select
                            label="Profissional"
                            value={professionalId}
                            onChange={(event) => {
                                setProfessionalId(event.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">Todos os profissionais</option>
                            {(optionsQuery.data?.professionals ?? []).map((professional) => (
                                <option key={professional.id} value={professional.id}>
                                    {professional.name}
                                </option>
                            ))}
                        </Select>
                        <Select
                            label="Departamento"
                            value={departmentId}
                            onChange={(event) => {
                                setDepartmentId(event.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">Todos os departamentos</option>
                            {(optionsQuery.data?.departments ?? []).map((department) => (
                                <option key={department.id} value={department.id}>
                                    {department.name}
                                </option>
                            ))}
                        </Select>
                        <Input
                            id="expenses-due-from"
                            type="date"
                            label="Vencimento de"
                            value={dueFrom}
                            aria-invalid={hasInvalidDueRange || undefined}
                            aria-describedby={
                                hasInvalidDueRange ? 'expenses-due-range-error' : undefined
                            }
                            onChange={(event) => {
                                setDueFrom(event.target.value);
                                setPage(1);
                            }}
                        />
                        <div className="flex items-end gap-2">
                            <div className="min-w-0 flex-1">
                                <Input
                                    id="expenses-due-to"
                                    type="date"
                                    label="Vencimento até"
                                    value={dueTo}
                                    aria-invalid={hasInvalidDueRange || undefined}
                                    aria-describedby={
                                        hasInvalidDueRange ? 'expenses-due-range-error' : undefined
                                    }
                                    onChange={(event) => {
                                        setDueTo(event.target.value);
                                        setPage(1);
                                    }}
                                />
                            </div>
                            {hasFilters && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={clearFilters}
                                    className="mb-0.5 shrink-0"
                                >
                                    Limpar
                                </Button>
                            )}
                        </div>
                        {hasInvalidDueRange && (
                            <p
                                id="expenses-due-range-error"
                                role="alert"
                                className="text-xs font-medium text-red-600 dark:text-red-400 sm:col-span-2 xl:col-span-4"
                            >
                                A data inicial não pode ser posterior à data final.
                            </p>
                        )}
                    </section>

                    <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                            {isFetching && !isLoading && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            )}
                            {meta
                                ? `${meta.total} ${meta.total === 1 ? 'despesa' : 'despesas'}`
                                : 'Carregando...'}
                        </p>
                    </div>

                    {isLoading ? (
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                            <span>Carregando despesas...</span>
                        </div>
                    ) : isError ? (
                        <EmptyState
                            icon={
                                <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />
                            }
                            title="Não foi possível carregar as despesas"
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
                    ) : expenses.length === 0 ? (
                        <EmptyState
                            icon={
                                tab === 'payables' ? (
                                    <Wallet className="h-6 w-6" aria-hidden="true" />
                                ) : (
                                    <ReceiptText className="h-6 w-6" aria-hidden="true" />
                                )
                            }
                            title={
                                hasFilters
                                    ? 'Nenhuma despesa encontrada'
                                    : tab === 'payables'
                                      ? 'Nenhuma conta a pagar em aberto'
                                      : 'Nenhuma despesa cadastrada'
                            }
                            description={
                                hasFilters
                                    ? 'Nenhuma despesa corresponde aos filtros aplicados. Ajuste ou limpe os filtros.'
                                    : tab === 'payables'
                                      ? 'Tudo em dia! Novas despesas pendentes ou parciais aparecerão aqui.'
                                      : 'Cadastre as saídas da clínica para acompanhar o fluxo de caixa.'
                            }
                            action={
                                hasFilters ? (
                                    <Button variant="secondary" size="sm" onClick={clearFilters}>
                                        Limpar filtros
                                    </Button>
                                ) : canManage ? (
                                    <Button
                                        size="sm"
                                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                        onClick={openCreate}
                                    >
                                        Nova despesa
                                    </Button>
                                ) : undefined
                            }
                        />
                    ) : (
                        <>
                            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:block">
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Despesa
                                            </th>
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Fornecedor / Categoria
                                            </th>
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Vínculos
                                            </th>
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Vencimento
                                            </th>
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Valor
                                            </th>
                                            <th
                                                scope="col"
                                                className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                            >
                                                Status
                                            </th>
                                            {canManage && (
                                                <th
                                                    scope="col"
                                                    className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400"
                                                >
                                                    Ações
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                        {expenses.map((expense) => {
                                            const canPay =
                                                expense.status === 'pending' ||
                                                expense.status === 'partial';
                                            const canCancel =
                                                canManage && canPay && expense.paidTotalCents === 0;
                                            const canDelete =
                                                canManage &&
                                                expense.origin === 'one_off' &&
                                                expense.paidTotalCents === 0;
                                            return (
                                                <tr
                                                    key={expense.id}
                                                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                                >
                                                    <td className="px-4 py-3.5 align-middle">
                                                        <p className="font-medium text-slate-900 dark:text-white">
                                                            {expense.description}
                                                        </p>
                                                        {expense.notes && (
                                                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                                                                {expense.notes}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                                        <p>
                                                            {expense.supplierName ??
                                                                'Sem fornecedor'}
                                                        </p>
                                                        <p className="text-slate-500 dark:text-slate-400">
                                                            {expense.categoryName}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                                        <p>{expense.professionalName ?? '—'}</p>
                                                        <p className="text-slate-500 dark:text-slate-400">
                                                            {expense.departmentName ?? '—'}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3.5 align-middle text-xs whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                'font-mono tabular-nums',
                                                                expense.isOverdue
                                                                    ? 'font-semibold text-red-700 dark:text-red-300'
                                                                    : 'text-slate-700 dark:text-slate-200',
                                                            )}
                                                        >
                                                            {formatDateBr(expense.dueDate)}
                                                        </span>
                                                        {expense.isOverdue && (
                                                            <p className="mt-0.5 text-[11px] font-medium text-red-600 dark:text-red-300">
                                                                Atrasada
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3.5 text-right align-middle whitespace-nowrap">
                                                        <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                                                            {formatCentsToBRL(expense.amountCents)}
                                                        </p>
                                                        <p className="mt-0.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                                            {expense.paidTotalCents > 0
                                                                ? `Pago ${formatCentsToBRL(expense.paidTotalCents)} · Resta ${formatCentsToBRL(expense.remainingCents)}`
                                                                : 'Nenhum pagamento'}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3.5 align-middle">
                                                        <ExpenseStatusBadges expense={expense} />
                                                    </td>
                                                    {canManage && (
                                                        <td className="px-4 py-3.5 align-middle">
                                                            <div className="flex items-center justify-end gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        openPayments(expense)
                                                                    }
                                                                    aria-label={
                                                                        canPay
                                                                            ? `Registrar pagamento da despesa ${expense.description}`
                                                                            : `Ver pagamentos da despesa ${expense.description}`
                                                                    }
                                                                    title={
                                                                        canPay
                                                                            ? 'Registrar pagamento'
                                                                            : 'Ver pagamentos'
                                                                    }
                                                                    className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                                >
                                                                    {canPay ? (
                                                                        <CircleDollarSign
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    ) : (
                                                                        <Eye
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    )}
                                                                </button>
                                                                {canPay && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            openEdit(expense)
                                                                        }
                                                                        aria-label={`Editar despesa ${expense.description}`}
                                                                        title="Editar despesa"
                                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                                    >
                                                                        <Pencil
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </button>
                                                                )}
                                                                {canCancel && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setCancellingExpense(
                                                                                expense,
                                                                            )
                                                                        }
                                                                        aria-label={`Cancelar despesa ${expense.description}`}
                                                                        title="Cancelar despesa"
                                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-amber-50 hover:text-amber-800 dark:text-slate-400 dark:hover:bg-amber-950/40 dark:hover:text-amber-300"
                                                                    >
                                                                        <Ban
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </button>
                                                                )}
                                                                {canDelete && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setDeletingExpense(
                                                                                expense,
                                                                            )
                                                                        }
                                                                        aria-label={`Excluir despesa ${expense.description}`}
                                                                        title="Excluir despesa"
                                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                                                    >
                                                                        <Trash2
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div className="space-y-3 xl:hidden">
                                {expenses.map((expense) => {
                                    const canPay =
                                        expense.status === 'pending' ||
                                        expense.status === 'partial';
                                    const canCancel =
                                        canManage && canPay && expense.paidTotalCents === 0;
                                    const canDelete =
                                        canManage &&
                                        expense.origin === 'one_off' &&
                                        expense.paidTotalCents === 0;
                                    return (
                                        <article
                                            key={expense.id}
                                            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                                        {expense.description}
                                                    </h3>
                                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                        {expense.supplierName ?? 'Sem fornecedor'} ·{' '}
                                                        {expense.categoryName}
                                                    </p>
                                                </div>
                                                <p className="shrink-0 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                                                    {formatCentsToBRL(expense.amountCents)}
                                                </p>
                                            </div>

                                            <div className="mt-2.5">
                                                <ExpenseStatusBadges expense={expense} />
                                            </div>

                                            <dl className="mt-3 grid grid-cols-1 gap-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                                                <div>
                                                    <span className="text-slate-500 dark:text-slate-400">
                                                        Vencimento:{' '}
                                                    </span>
                                                    <span
                                                        className={
                                                            expense.isOverdue
                                                                ? 'font-semibold text-red-700 dark:text-red-300'
                                                                : ''
                                                        }
                                                    >
                                                        {formatDateBr(expense.dueDate)}
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-slate-500 dark:text-slate-400">
                                                        Pago:{' '}
                                                    </span>
                                                    {formatCentsToBRL(expense.paidTotalCents)} ·
                                                    Resta {formatCentsToBRL(expense.remainingCents)}
                                                </div>
                                                <div>
                                                    Profissional: {expense.professionalName ?? '—'}
                                                </div>
                                                <div>
                                                    Departamento: {expense.departmentName ?? '—'}
                                                </div>
                                                {expense.notes && (
                                                    <div className="sm:col-span-2">
                                                        Obs.: {expense.notes}
                                                    </div>
                                                )}
                                            </dl>

                                            {canManage && (
                                                <div className="mt-3 flex flex-wrap items-center justify-end gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                                                    <button
                                                        type="button"
                                                        onClick={() => openPayments(expense)}
                                                        aria-label={
                                                            canPay
                                                                ? `Registrar pagamento da despesa ${expense.description}`
                                                                : `Ver pagamentos da despesa ${expense.description}`
                                                        }
                                                        className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                                    >
                                                        {canPay ? (
                                                            <CircleDollarSign
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        ) : (
                                                            <Eye
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                    </button>
                                                    {canPay && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openEdit(expense)}
                                                            aria-label={`Editar despesa ${expense.description}`}
                                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                                        >
                                                            <Pencil
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    )}
                                                    {canCancel && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setCancellingExpense(expense)
                                                            }
                                                            aria-label={`Cancelar despesa ${expense.description}`}
                                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-amber-50 hover:text-amber-800 dark:text-slate-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-300"
                                                        >
                                                            <Ban
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    )}
                                                    {canDelete && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setDeletingExpense(expense)
                                                            }
                                                            aria-label={`Excluir despesa ${expense.description}`}
                                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                                        >
                                                            <Trash2
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </article>
                                    );
                                })}
                            </div>

                            {meta && meta.totalPages > 1 && (
                                <Pagination
                                    page={meta.page}
                                    totalPages={meta.totalPages}
                                    onPageChange={setPage}
                                    ariaLabel="Paginação de despesas"
                                />
                            )}
                        </>
                    )}
                </>
            )}

            <ExpenseFormModal
                open={formOpen}
                expense={editingExpense}
                onClose={() => {
                    setFormOpen(false);
                    setEditingExpense(null);
                }}
            />

            <ExpensePaymentModal
                open={paymentModal.open}
                expenseId={paymentModal.expenseId}
                onClose={() => setPaymentModal({ open: false, expenseId: null })}
            />

            <ConfirmDialog
                open={Boolean(deletingExpense)}
                onClose={() => setDeletingExpense(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir despesa"
                description="A despesa pendente será removida definitivamente. Despesas recorrentes geradas devem ser canceladas em vez de excluídas."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingExpense?.description}
                    </strong>{' '}
                    ({deletingExpense ? formatCentsToBRL(deletingExpense.amountCents) : ''})?
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(cancellingExpense)}
                onClose={() => setCancellingExpense(null)}
                onConfirm={handleConfirmCancel}
                title="Cancelar despesa"
                description="A despesa deixará de aparecer nas contas a pagar e não poderá ser editada ou paga."
                confirmLabel="Cancelar despesa"
                cancelLabel="Voltar"
                variant="danger"
                loading={cancelMutation.isPending}
            >
                <p>
                    Deseja cancelar{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {cancellingExpense?.description}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </div>
    );
}

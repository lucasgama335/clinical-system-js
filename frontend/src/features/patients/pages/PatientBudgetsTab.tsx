import { buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { formatCentsToBRL } from '@/features/financial/utils/money';
import {
    fetchPatientBudgetDetail,
    useApprovePatientBudget,
    useDeletePatientBudget,
    useDuplicatePatientBudget,
    usePatientBudget,
    usePatientBudgets,
    useRejectPatientBudget,
    useRestorePatientBudget,
} from '@/features/patients/api/budgetsApi';
import { useCreatePatientOdontogram } from '@/features/patients/api/patientOdontogramApi';
import { BudgetContractModal } from '@/features/patients/components/budgets/BudgetContractModal';
import { BudgetFormModal } from '@/features/patients/components/budgets/BudgetFormModal';
import { BudgetPaymentModal } from '@/features/patients/components/budgets/BudgetPaymentModal';
import { BudgetPrintModal } from '@/features/patients/components/budgets/BudgetPrintModal';
import { PatientRecordPageHeader } from '@/features/patients/components/PatientRecordPageHeader';
import type {
    ApiPatientBudgetDetail,
    ApiPatientBudgetSummary,
    PatientBudgetStatus,
} from '@/features/patients/types/budgets';
import {
    BUDGET_STATUS_BADGE_CLASSES,
    BUDGET_STATUS_LABELS,
    formatBudgetDate,
    getBudgetSummaryCounts,
    hasSignedContract,
    isBudgetFinanciallyPending,
    isBudgetFinanciallySettled,
} from '@/features/patients/utils/budgets';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    CheckCircle2,
    Copy,
    EllipsisVertical,
    Eye,
    FileSignature,
    FileText,
    Loader2,
    Lock,
    Pencil,
    Plus,
    Printer,
    ReceiptText,
    RefreshCw,
    RotateCcw,
    Smile,
    Trash2,
    Wallet,
    XCircle,
} from 'lucide-react';
import {
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { usePatientRecordContext } from './patientRecordContext';

type StatusFilter = 'all' | PatientBudgetStatus;
type FinancialFilter = 'all' | 'pending' | 'settled';

const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'Todos' },
    { value: 'pending', label: 'Em aberto' },
    { value: 'approved', label: 'Aprovados' },
    { value: 'rejected', label: 'Reprovados' },
];

const FINANCIAL_FILTERS: readonly {
    value: FinancialFilter;
    label: string;
    activeClass: string;
}[] = [
    {
        value: 'all',
        label: 'Todos',
        activeClass:
            'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200',
    },
    {
        value: 'pending',
        label: 'Com pendência',
        activeClass:
            'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200',
    },
    {
        value: 'settled',
        label: 'Quitados',
        activeClass:
            'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-200',
    },
];

interface BudgetMenuAction {
    key: string;
    label: string;
    icon: ReactNode;
    onClick: () => void;
    tone?: 'default' | 'danger';
    loading?: boolean;
}

const BUDGET_ACTIONS_MENU_WIDTH = 224;
const BUDGET_ACTIONS_MENU_GAP = 6;
const BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN = 8;

export function BudgetActionsMenu({
    budgetNumber,
    actions,
    disabled,
    busy,
}: {
    budgetNumber: number;
    actions: readonly BudgetMenuAction[];
    disabled: boolean;
    busy: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuId = useId();

    const computePosition = (measuredHeight?: number): { top: number; left: number } | null => {
        const trigger = triggerRef.current;
        if (!trigger) return null;
        const rect = trigger.getBoundingClientRect();
        const menuHeight = measuredHeight ?? actions.length * 36 + 16;
        const spaceBelow =
            window.innerHeight -
            rect.bottom -
            BUDGET_ACTIONS_MENU_GAP -
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN;
        const spaceAbove = rect.top - BUDGET_ACTIONS_MENU_GAP - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN;
        const openAbove = spaceBelow < menuHeight && spaceAbove > spaceBelow;
        const preferredTop = openAbove
            ? rect.top - menuHeight - BUDGET_ACTIONS_MENU_GAP
            : rect.bottom + BUDGET_ACTIONS_MENU_GAP;
        const maxTop = Math.max(
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            window.innerHeight - menuHeight - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
        );
        const top = Math.min(Math.max(BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN, preferredTop), maxTop);
        const left = Math.max(
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            Math.min(
                rect.right - BUDGET_ACTIONS_MENU_WIDTH,
                window.innerWidth - BUDGET_ACTIONS_MENU_WIDTH - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            ),
        );
        return { top, left };
    };

    const updatePosition = (measuredHeight?: number) => {
        const next = computePosition(measuredHeight);
        if (!next) return;
        setPosition((current) =>
            current && current.top === next.top && current.left === next.left ? current : next,
        );
    };

    useLayoutEffect(() => {
        if (!open) return;
        updatePosition(menuRef.current?.offsetHeight);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, actions.length]);

    useEffect(() => {
        if (!open) return;
        const handlePointerDown = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node | null;
            if (
                target &&
                (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
            ) {
                return;
            }
            setOpen(false);
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
                triggerRef.current?.focus();
                return;
            }
            if (!menuRef.current) return;
            if (
                event.key === 'ArrowDown' ||
                event.key === 'ArrowUp' ||
                event.key === 'Home' ||
                event.key === 'End'
            ) {
                const items = Array.from(
                    menuRef.current.querySelectorAll<HTMLButtonElement>(
                        '[role="menuitem"]:not(:disabled)',
                    ),
                );
                if (items.length === 0) return;
                event.preventDefault();
                const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
                let nextIndex = 0;
                if (event.key === 'ArrowDown') {
                    nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
                } else if (event.key === 'ArrowUp') {
                    nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
                } else if (event.key === 'End') {
                    nextIndex = items.length - 1;
                }
                items[nextIndex]?.focus();
            }
        };
        const handleViewportChange = () => updatePosition(menuRef.current?.offsetHeight);
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('touchstart', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', handleViewportChange);
        window.addEventListener('scroll', handleViewportChange, true);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('touchstart', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', handleViewportChange);
            window.removeEventListener('scroll', handleViewportChange, true);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        if (!open || !position) return;
        const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
            '[role="menuitem"]:not(:disabled)',
        );
        firstItem?.focus({ preventScroll: true });
    }, [open, position]);

    const handleToggle = () => {
        if (disabled) return;
        if (open) {
            setOpen(false);
            setPosition(null);
            return;
        }
        setPosition(computePosition());
        setOpen(true);
    };

    const safeNumber = budgetNumber;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={`Ações do orçamento nº ${safeNumber}`}
                title="Ações do orçamento"
                disabled={disabled}
                onClick={handleToggle}
                className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer',
                    open
                        ? 'border-brand-400 ring-2 ring-brand-500/20 dark:border-brand-500'
                        : 'border-slate-200 dark:border-slate-700',
                )}
            >
                {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                    <EllipsisVertical className="h-4 w-4" aria-hidden="true" />
                )}
            </button>
            {open &&
                position &&
                createPortal(
                    <div
                        ref={menuRef}
                        id={menuId}
                        role="menu"
                        aria-label={`Ações do orçamento nº ${safeNumber}`}
                        style={{ top: `${position.top}px`, left: `${position.left}px` }}
                        className="fixed z-80 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-black/30"
                    >
                        {actions.map((action) => {
                            const previous = actions[actions.indexOf(action) - 1];
                            const startsDangerGroup =
                                action.tone === 'danger' && previous && previous.tone !== 'danger';
                            return (
                                <div key={action.key}>
                                    {startsDangerGroup && (
                                        <div
                                            role="separator"
                                            className="my-1 border-t border-slate-200 dark:border-slate-700"
                                        />
                                    )}
                                    <button
                                        type="button"
                                        role="menuitem"
                                        disabled={disabled}
                                        onClick={() => {
                                            setOpen(false);
                                            setPosition(null);
                                            action.onClick();
                                        }}
                                        className={cn(
                                            'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50',
                                            action.tone === 'danger'
                                                ? 'text-red-600 hover:bg-red-50 focus:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 dark:focus:bg-red-950/40'
                                                : 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:bg-slate-800',
                                        )}
                                    >
                                        {action.loading ? (
                                            <Loader2
                                                className="h-3.5 w-3.5 shrink-0 animate-spin"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <span className="shrink-0">{action.icon}</span>
                                        )}
                                        <span>{action.label}</span>
                                    </button>
                                </div>
                            );
                        })}
                    </div>,
                    document.body,
                )}
        </>
    );
}

function BudgetSummaryCard({
    budget,
    onEdit,
    onPrint,
    onDuplicate,
    onDelete,
    onApprove,
    onReject,
    onRestore,
    onContract,
    onView,
    onRegisterPayment,
    onOpenOdontogram,
    onCreateOdontogram,
    canRegisterPayments,
    canViewClinical,
    canUpdateClinical,
    busyAction,
}: {
    budget: ApiPatientBudgetSummary;
    onEdit: () => void;
    onPrint: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
    onApprove: () => void;
    onReject: () => void;
    onRestore: () => void;
    onContract: () => void;
    onView: () => void;
    onRegisterPayment: () => void;
    onOpenOdontogram: () => void;
    onCreateOdontogram: () => void;
    canRegisterPayments: boolean;
    canViewClinical: boolean;
    canUpdateClinical: boolean;
    busyAction: string | null;
}) {
    const canManage = budget.capabilities.canManage;
    const isPending = budget.status === 'pending';
    const isApproved = budget.status === 'approved';
    const isRejected = budget.status === 'rejected';
    const anyBusy = busyAction !== null;
    const contractSignature = budget.contract?.signature ?? null;
    const signedContract = hasSignedContract(budget);
    const financiallyPending = isBudgetFinanciallyPending(budget);

    const actions: BudgetMenuAction[] = [
        {
            key: 'view',
            label: 'Visualizar',
            icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onView,
        },
    ];
    if (canManage && isPending) {
        actions.push({
            key: 'approve',
            label: 'Aprovar',
            icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onApprove,
            loading: busyAction === 'approve',
        });
        actions.push({
            key: 'reject',
            label: 'Reprovar',
            icon: <XCircle className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onReject,
            loading: busyAction === 'reject',
        });
    }
    if (canManage && isRejected) {
        actions.push({
            key: 'restore',
            label: 'Restaurar',
            icon: <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onRestore,
            loading: busyAction === 'restore',
        });
    }
    if (canManage && isPending) {
        actions.push({
            key: 'edit',
            label: 'Editar',
            icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onEdit,
        });
    }
    if (canManage && isApproved) {
        actions.push({
            key: 'contract',
            label: budget.contract ? 'Editar contrato' : 'Gerar contrato',
            icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onContract,
        });
    }
    if (budget.contract && (!canManage || !isApproved)) {
        actions.push({
            key: 'view-contract',
            label: 'Ver contrato',
            icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onContract,
        });
    }
    if (financiallyPending && canRegisterPayments) {
        actions.push({
            key: 'payment',
            label: 'Registrar pagamento',
            icon: <Wallet className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onRegisterPayment,
        });
    }
    if (budget.hasDentalItems) {
        if (budget.odontogramId && canViewClinical) {
            actions.push({
                key: 'open-odontogram',
                label: 'Abrir odontograma',
                icon: <Smile className="h-3.5 w-3.5" aria-hidden="true" />,
                onClick: onOpenOdontogram,
            });
        } else if (
            budget.status === 'approved' &&
            !budget.odontogramId &&
            canViewClinical &&
            canUpdateClinical
        ) {
            actions.push({
                key: 'create-odontogram',
                label: 'Criar odontograma',
                icon: <Smile className="h-3.5 w-3.5" aria-hidden="true" />,
                onClick: onCreateOdontogram,
                loading: busyAction === 'odontogram',
            });
        }
    }
    actions.push({
        key: 'print',
        label: 'Imprimir',
        icon: <Printer className="h-3.5 w-3.5" aria-hidden="true" />,
        onClick: onPrint,
        loading: busyAction === 'print',
    });
    if (canManage) {
        actions.push({
            key: 'duplicate',
            label: 'Duplicar',
            icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onDuplicate,
            loading: busyAction === 'duplicate',
        });
        actions.push({
            key: 'delete',
            label: 'Excluir',
            icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
            onClick: onDelete,
            tone: 'danger',
        });
    }

    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                            Orçamento #{budget.number}
                        </span>
                        <span
                            className={cn(
                                'inline-flex items-center rounded-lg border px-2 py-0.5 text-[11px] font-semibold',
                                BUDGET_STATUS_BADGE_CLASSES[budget.status],
                            )}
                        >
                            {BUDGET_STATUS_LABELS[budget.status]}
                        </span>
                        {isApproved && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Bloqueado para edição
                            </span>
                        )}
                        {!canManage && (
                            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                Somente visualização
                            </span>
                        )}
                        {signedContract && (
                            <span
                                title="Contrato assinado digitalmente"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200"
                            >
                                <FileSignature className="h-3 w-3" aria-hidden="true" />
                                Contrato assinado digitalmente
                            </span>
                        )}
                    </div>

                    <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                            {budget.description}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Data {formatBudgetDate(budget.issueDate)}
                            {budget.dueDate
                                ? ` · Vencimento ${formatBudgetDate(budget.dueDate)}`
                                : ''}{' '}
                            · {budget.itemsCount} {budget.itemsCount === 1 ? 'serviço' : 'serviços'}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">
                                Profissional responsável:{' '}
                            </span>
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                                {budget.responsibleProfessional.name}
                            </span>
                        </div>
                        <div>
                            <span className="text-slate-500 dark:text-slate-400">Criado por: </span>
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                                {budget.createdByName ??
                                    (budget.createdById ? 'Usuário removido' : 'Não informado')}
                            </span>
                        </div>
                        {budget.financialOrder && (
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">
                                    Lançamento financeiro:{' '}
                                </span>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                    {budget.financialOrder.status === 'paid'
                                        ? 'Quitado'
                                        : budget.financialOrder.status === 'partial'
                                          ? 'Pagamento parcial'
                                          : budget.financialOrder.status === 'cancelled'
                                            ? 'Cancelado'
                                            : 'Pendente'}
                                    {' · '}
                                    {formatCentsToBRL(budget.financialOrder.totalPaidCents)} de{' '}
                                    {formatCentsToBRL(budget.financialOrder.grossTotalCents)}
                                </span>
                            </div>
                        )}
                        {budget.contract && (
                            <div>
                                <span className="text-slate-500 dark:text-slate-400">
                                    Contrato:{' '}
                                </span>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                    Gerado em{' '}
                                    {formatDateTime(budget.contract.generatedAt, {
                                        withSeconds: false,
                                    })}
                                    {contractSignature
                                        ? ` · ${contractSignature.status === 'signed' ? 'assinado' : contractSignature.status === 'rejected' ? 'assinatura recusada' : contractSignature.status === 'cancelled' ? 'assinatura cancelada' : 'assinatura em andamento'}`
                                        : ' · sem assinatura digital'}
                                </span>
                            </div>
                        )}
                    </div>

                    {isRejected && (
                        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                            <AlertTriangle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>
                                Orçamento reprovado, somente visualização. Pode ser restaurado para
                                voltar a editar.
                                {budget.rejectionReason ? ` Motivo: ${budget.rejectionReason}` : ''}
                            </span>
                        </div>
                    )}
                    {isApproved && budget.approvedAt && (
                        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200">
                            <CheckCircle2
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>
                                Aprovado em{' '}
                                {formatDateTime(budget.approvedAt, { withSeconds: false })}
                                {budget.approvedBy?.name ? ` por ${budget.approvedBy.name}` : ''}.
                                Orçamento bloqueado; pode ser duplicado, impresso, usado no contrato
                                ou excluído conforme regras financeiras.
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex shrink-0 flex-row items-start gap-2 lg:flex-col lg:items-end">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-right dark:border-slate-800 dark:bg-slate-950/40">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Valor total
                        </p>
                        <p className="font-mono text-xl font-bold text-slate-900 dark:text-white">
                            {formatCentsToBRL(budget.totalCents)}
                        </p>
                        {budget.discountCents > 0 && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Subtotal {formatCentsToBRL(budget.subtotalCents)} · Desconto{' '}
                                {formatCentsToBRL(budget.discountCents)}
                            </p>
                        )}
                    </div>

                    <BudgetActionsMenu
                        budgetNumber={budget.number}
                        actions={actions}
                        disabled={anyBusy}
                        busy={anyBusy}
                    />
                </div>
            </div>
        </article>
    );
}

export function PatientBudgetsTab() {
    const addToast = useAppStore((s) => s.addToast);
    const navigate = useNavigate();
    const { patient, canViewClinical, canUpdateClinical } = usePatientRecordContext();
    const { can, canAny } = useMyPermissions();
    const canCreate = can(PERMISSIONS.BUDGETS_MANAGE) || can(PERMISSIONS.BUDGETS_MANAGE_ALL);
    const canRegisterPayments = canAny([
        PERMISSIONS.FINANCIAL_CREATE,
        PERMISSIONS.FINANCIAL_UPDATE,
    ]);
    const patientName = getPatientDisplayName(patient);

    const {
        data: budgets = [],
        isLoading,
        isFetching,
        isError,
        error,
        refetch,
    } = usePatientBudgets(patient.id);
    const approveMutation = useApprovePatientBudget(patient.id);
    const rejectMutation = useRejectPatientBudget(patient.id);
    const restoreMutation = useRestorePatientBudget(patient.id);
    const deleteMutation = useDeletePatientBudget(patient.id);
    const duplicateMutation = useDuplicatePatientBudget(patient.id);
    const createOdontogramMutation = useCreatePatientOdontogram(patient.id);

    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [financialFilter, setFinancialFilter] = useState<FinancialFilter>('all');
    const [busyAction, setBusyAction] = useState<{ budgetId: string; action: string } | null>(null);
    const actionInFlightRef = useRef(false);
    const [paymentTarget, setPaymentTarget] = useState<{
        orderId: string;
        budgetNumber: number;
    } | null>(null);
    const [printBudget, setPrintBudget] = useState<ApiPatientBudgetDetail | null>(null);
    const [formState, setFormState] = useState<
        { mode: 'create' } | { mode: 'edit'; budgetId: string } | null
    >(null);
    const [contractBudgetId, setContractBudgetId] = useState<string | null>(null);
    const [approvingBudget, setApprovingBudget] = useState<ApiPatientBudgetSummary | null>(null);
    const [approvalResult, setApprovalResult] = useState<ApiPatientBudgetDetail | null>(null);
    const [rejectingBudget, setRejectingBudget] = useState<ApiPatientBudgetSummary | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [restoringBudget, setRestoringBudget] = useState<ApiPatientBudgetSummary | null>(null);
    const [deletingBudget, setDeletingBudget] = useState<ApiPatientBudgetSummary | null>(null);

    const editBudgetId = formState?.mode === 'edit' ? formState.budgetId : null;
    const editBudgetQuery = usePatientBudget(patient.id, editBudgetId, Boolean(editBudgetId));
    const contractBudgetQuery = usePatientBudget(
        patient.id,
        contractBudgetId,
        Boolean(contractBudgetId),
    );

    const counts = useMemo(() => getBudgetSummaryCounts(budgets), [budgets]);
    const financialCounts = useMemo(
        () => ({
            all: budgets.length,
            pending: budgets.filter(isBudgetFinanciallyPending).length,
            settled: budgets.filter(isBudgetFinanciallySettled).length,
        }),
        [budgets],
    );
    const visibleBudgets = useMemo(
        () =>
            budgets.filter((budget) => {
                if (statusFilter !== 'all' && budget.status !== statusFilter) return false;
                if (financialFilter === 'pending') return isBudgetFinanciallyPending(budget);
                if (financialFilter === 'settled') return isBudgetFinanciallySettled(budget);
                return true;
            }),
        [budgets, statusFilter, financialFilter],
    );

    const setAction = (budgetId: string, action: string) => setBusyAction({ budgetId, action });
    const clearAction = () => setBusyAction(null);

    const openOdontogram = (odontogramId: string) => {
        const base = buildRoute('patientRecordOdontogram', { patientId: patient.id });
        void navigate(`${base}?odontogramId=${encodeURIComponent(odontogramId)}`);
    };

    const handlePrint = async (budget: ApiPatientBudgetSummary) => {
        if (busyAction) return;
        setAction(budget.id, 'print');
        try {
            const detail = await fetchPatientBudgetDetail(patient.id, budget.id);
            setPrintBudget(detail);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível preparar a impressão do orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            clearAction();
        }
    };

    const handleCreateOdontogram = async (budget: ApiPatientBudgetSummary) => {
        if (busyAction) return;
        setAction(budget.id, 'odontogram');
        try {
            const created = await createOdontogramMutation.mutateAsync({
                budgetId: budget.id,
                teeth: {},
                generalNotes: null,
            });
            addToast({
                variant: 'success',
                title: 'Odontograma criado',
                description: `Odontograma vinculado ao orçamento nº ${budget.number}.`,
            });
            openOdontogram(created.id);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível criar o odontograma',
                description: getApiErrorMessage(err),
            });
        } finally {
            clearAction();
        }
    };

    const handleDuplicate = async (budget: ApiPatientBudgetSummary) => {
        if (busyAction) return;
        setAction(budget.id, 'duplicate');
        try {
            const duplicated = await duplicateMutation.mutateAsync(budget.id);
            addToast({
                variant: 'success',
                title: 'Orçamento duplicado',
                description: `Novo orçamento nº ${duplicated.number} criado em aberto.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível duplicar o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            clearAction();
        }
    };

    const handleConfirmApprove = async () => {
        if (!approvingBudget || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        const target = approvingBudget;
        setAction(target.id, 'approve');
        try {
            const approved = await approveMutation.mutateAsync(target.id);
            setApprovingBudget(null);
            setApprovalResult(approved);
            addToast({
                variant: 'success',
                title: 'Orçamento aprovado',
                description: `Orçamento nº ${target.number} aprovado e lançamento financeiro criado.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível aprovar o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            actionInFlightRef.current = false;
            clearAction();
        }
    };

    const handleConfirmReject = async () => {
        if (!rejectingBudget || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        const target = rejectingBudget;
        setAction(target.id, 'reject');
        try {
            await rejectMutation.mutateAsync({
                budgetId: target.id,
                reason: rejectReason.trim() || null,
            });
            setRejectingBudget(null);
            setRejectReason('');
            addToast({
                variant: 'info',
                title: 'Orçamento reprovado',
                description: `Orçamento nº ${target.number} ficou bloqueado para visualização.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível reprovar o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            actionInFlightRef.current = false;
            clearAction();
        }
    };

    const handleConfirmRestore = async () => {
        if (!restoringBudget || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        const target = restoringBudget;
        setAction(target.id, 'restore');
        try {
            await restoreMutation.mutateAsync(target.id);
            setRestoringBudget(null);
            addToast({
                variant: 'success',
                title: 'Orçamento restaurado',
                description: `Orçamento nº ${target.number} voltou para em aberto e pode ser editado.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível restaurar o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            actionInFlightRef.current = false;
            clearAction();
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingBudget || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        const target = deletingBudget;
        setAction(target.id, 'delete');
        try {
            await deleteMutation.mutateAsync(target.id);
            setDeletingBudget(null);
            addToast({
                variant: 'info',
                title: 'Orçamento excluído',
                description: `Orçamento nº ${target.number} foi removido do prontuário.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o orçamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            actionInFlightRef.current = false;
            clearAction();
        }
    };

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={Wallet}
                title="Orçamentos"
                countLabel={
                    visibleBudgets.length > 0
                        ? `${visibleBudgets.length} ${visibleBudgets.length === 1 ? 'orçamento' : 'orçamentos'}`
                        : undefined
                }
                description="Orçamentos de serviços clínicos, odontológicos e contratos de adesão do paciente."
                titleAdornment={
                    isFetching && !isLoading ? (
                        <Loader2
                            className="h-4 w-4 animate-spin text-brand-500"
                            aria-label="Atualizando orçamentos"
                        />
                    ) : undefined
                }
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isFetching}
                            leftIcon={
                                <RefreshCw
                                    className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
                                    aria-hidden="true"
                                />
                            }
                            onClick={() => void refetch()}
                        >
                            Atualizar
                        </Button>
                        {canCreate && (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setFormState({ mode: 'create' })}
                            >
                                Novo orçamento
                            </Button>
                        )}
                    </>
                }
            />

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Carregando orçamentos...
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar os orçamentos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : budgets.length === 0 ? (
                <EmptyState
                    icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum orçamento visível para você"
                    description="Os orçamentos aparecem para o profissional responsável, para os profissionais realizantes de algum serviço, para quem criou o orçamento e para usuários com permissão mestre. Crie o primeiro orçamento para começar."
                    action={
                        canCreate ? (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setFormState({ mode: 'create' })}
                            >
                                Novo orçamento
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center gap-3">
                            <div
                                role="tablist"
                                aria-label="Filtrar orçamentos por status"
                                className="flex flex-wrap gap-1.5"
                            >
                                {STATUS_FILTERS.map((filter) => {
                                    const count =
                                        filter.value === 'all'
                                            ? counts.total
                                            : counts[filter.value];
                                    const active = statusFilter === filter.value;
                                    return (
                                        <button
                                            key={filter.value}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => setStatusFilter(filter.value)}
                                            className={cn(
                                                'inline-flex min-h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                                                active
                                                    ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            <span>{filter.label}</span>
                                            <span
                                                className={cn(
                                                    'rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                                    active
                                                        ? 'bg-brand-700 text-white dark:bg-brand-500'
                                                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700',
                                                )}
                                            >
                                                {count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                            <span
                                aria-hidden="true"
                                className="hidden h-6 w-px bg-slate-200 dark:bg-slate-700 lg:block"
                            />
                            <div
                                role="group"
                                aria-label="Filtrar por situação financeira"
                                className="flex flex-wrap items-center gap-1.5"
                            >
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    Financeiro
                                </span>
                                {FINANCIAL_FILTERS.map((filter) => {
                                    const active = financialFilter === filter.value;
                                    return (
                                        <button
                                            key={filter.value}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setFinancialFilter(filter.value)}
                                            className={cn(
                                                'inline-flex min-h-8 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                                                active
                                                    ? filter.activeClass
                                                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            <span>{filter.label}</span>
                                            <span className="font-mono text-[10px] tabular-nums opacity-75">
                                                {financialCounts[filter.value]}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                            Exibindo {visibleBudgets.length} de {counts.total}{' '}
                            {counts.total === 1 ? 'orçamento' : 'orçamentos'}
                        </span>
                    </div>

                    <section className="space-y-3">
                        {visibleBudgets.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-400">
                                Nenhum orçamento com os filtros selecionados.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {visibleBudgets.map((budget) => (
                                    <BudgetSummaryCard
                                        key={budget.id}
                                        budget={budget}
                                        busyAction={
                                            busyAction?.budgetId === budget.id
                                                ? busyAction.action
                                                : null
                                        }
                                        onEdit={() =>
                                            setFormState({ mode: 'edit', budgetId: budget.id })
                                        }
                                        onPrint={() => void handlePrint(budget)}
                                        onDuplicate={() => void handleDuplicate(budget)}
                                        onDelete={() => setDeletingBudget(budget)}
                                        onApprove={() => setApprovingBudget(budget)}
                                        onReject={() => {
                                            setRejectReason('');
                                            setRejectingBudget(budget);
                                        }}
                                        onRestore={() => setRestoringBudget(budget)}
                                        onContract={() => setContractBudgetId(budget.id)}
                                        onView={() =>
                                            void navigate(
                                                buildRoute('patientRecordBudgetDetail', {
                                                    patientId: patient.id,
                                                    budgetId: budget.id,
                                                }),
                                            )
                                        }
                                        onRegisterPayment={() => {
                                            if (!budget.financialOrder) return;
                                            setPaymentTarget({
                                                orderId: budget.financialOrder.id,
                                                budgetNumber: budget.number,
                                            });
                                        }}
                                        onOpenOdontogram={() => {
                                            if (budget.odontogramId)
                                                openOdontogram(budget.odontogramId);
                                        }}
                                        onCreateOdontogram={() =>
                                            void handleCreateOdontogram(budget)
                                        }
                                        canRegisterPayments={canRegisterPayments}
                                        canViewClinical={canViewClinical}
                                        canUpdateClinical={canUpdateClinical}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}

            {formState?.mode === 'create' && (
                <BudgetFormModal
                    open
                    onClose={() => setFormState(null)}
                    patientId={patient.id}
                    patientName={patientName}
                    editingBudget={null}
                />
            )}
            {formState?.mode === 'edit' && editBudgetId && editBudgetQuery.data && (
                <BudgetFormModal
                    open
                    onClose={() => setFormState(null)}
                    patientId={patient.id}
                    patientName={patientName}
                    editingBudget={editBudgetQuery.data}
                />
            )}
            {formState?.mode === 'edit' && editBudgetQuery.isError && (
                <ConfirmDialog
                    open
                    onClose={() => setFormState(null)}
                    onConfirm={() => setFormState(null)}
                    title="Não foi possível abrir o orçamento"
                    description={getApiErrorMessage(editBudgetQuery.error)}
                    confirmLabel="Fechar"
                    variant="primary"
                />
            )}

            {contractBudgetId && contractBudgetQuery.data && (
                <BudgetContractModal
                    open
                    onClose={() => setContractBudgetId(null)}
                    patient={patient}
                    budget={contractBudgetQuery.data}
                    canManage={contractBudgetQuery.data.capabilities.canManage}
                />
            )}
            {contractBudgetId && contractBudgetQuery.isError && (
                <ConfirmDialog
                    open
                    onClose={() => setContractBudgetId(null)}
                    onConfirm={() => setContractBudgetId(null)}
                    title="Não foi possível abrir o contrato"
                    description={getApiErrorMessage(contractBudgetQuery.error)}
                    confirmLabel="Fechar"
                    variant="primary"
                />
            )}

            <BudgetPaymentModal
                open={Boolean(paymentTarget)}
                orderId={paymentTarget?.orderId ?? null}
                patientId={patient.id}
                onClose={() => setPaymentTarget(null)}
            />

            {printBudget && (
                <BudgetPrintModal
                    open
                    onClose={() => setPrintBudget(null)}
                    patient={patient}
                    budget={printBudget}
                />
            )}

            <ConfirmDialog
                open={Boolean(approvingBudget)}
                onClose={() => {
                    if (busyAction?.action !== 'approve') setApprovingBudget(null);
                }}
                onConfirm={() => void handleConfirmApprove()}
                title="Aprovar orçamento"
                description={
                    approvingBudget
                        ? `Confirma a aprovação do orçamento nº ${approvingBudget.number} no valor total de ${formatCentsToBRL(approvingBudget.totalCents)}?`
                        : undefined
                }
                confirmLabel="Aprovar orçamento"
                variant="primary"
                loading={busyAction?.action === 'approve'}
            >
                {approvingBudget && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                        <p>
                            Ao aprovar, o orçamento será <strong>bloqueado para edição</strong> e um{' '}
                            <strong>lançamento financeiro pendente</strong> será criado
                            automaticamente no módulo Financeiro, vinculado a este orçamento.
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                            Serviços: {approvingBudget.itemsCount} · Subtotal{' '}
                            {formatCentsToBRL(approvingBudget.subtotalCents)} · Desconto{' '}
                            {formatCentsToBRL(approvingBudget.discountCents)} · Total{' '}
                            <strong>{formatCentsToBRL(approvingBudget.totalCents)}</strong>
                        </p>
                    </div>
                )}
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(approvalResult)}
                onClose={() => setApprovalResult(null)}
                onConfirm={() => {
                    const approved = approvalResult;
                    setApprovalResult(null);
                    if (approved) setContractBudgetId(approved.id);
                }}
                title="Orçamento aprovado com sucesso"
                description={
                    approvalResult
                        ? `Orçamento nº ${approvalResult.number} aprovado no valor total de ${formatCentsToBRL(approvalResult.totalCents)}.`
                        : undefined
                }
                confirmLabel="Gerar contrato agora"
                cancelLabel="Deixar para depois"
                variant="primary"
            >
                {approvalResult && (
                    <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <p>
                            O lançamento financeiro vinculado já está disponível no módulo
                            Financeiro para receber pagamentos.
                        </p>
                        <p>
                            Deseja gerar o contrato agora? Se preferir, você pode gerar depois pelo
                            botão <strong>Gerar contrato</strong> no card do orçamento.
                        </p>
                    </div>
                )}
            </ConfirmDialog>

            <Modal
                open={Boolean(rejectingBudget)}
                onClose={() => {
                    if (busyAction?.action !== 'reject') {
                        setRejectingBudget(null);
                        setRejectReason('');
                    }
                }}
                title="Reprovar orçamento"
                description={
                    rejectingBudget
                        ? `Orçamento nº ${rejectingBudget.number} — ${rejectingBudget.description}`
                        : undefined
                }
                size="md"
                dismissible={busyAction?.action !== 'reject'}
            >
                <div className="space-y-4">
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                        Após reprovar, o orçamento fica em <strong>somente visualização</strong>:
                        não será possível editá-lo nem alterar seu status até restaurá-lo.
                    </div>
                    <Textarea
                        label="Motivo da reprovação (opcional)"
                        rows={3}
                        maxLength={500}
                        placeholder="Ex.: Paciente optou por não seguir com o tratamento neste momento."
                        value={rejectReason}
                        onChange={(event) => setRejectReason(event.target.value)}
                    />
                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={busyAction?.action === 'reject'}
                            onClick={() => {
                                setRejectingBudget(null);
                                setRejectReason('');
                            }}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            loading={busyAction?.action === 'reject'}
                            leftIcon={<XCircle className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => void handleConfirmReject()}
                        >
                            Reprovar orçamento
                        </Button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(restoringBudget)}
                onClose={() => {
                    if (busyAction?.action !== 'restore') setRestoringBudget(null);
                }}
                onConfirm={() => void handleConfirmRestore()}
                title="Restaurar orçamento"
                description={
                    restoringBudget
                        ? `Restaurar o orçamento nº ${restoringBudget.number} para em aberto?`
                        : undefined
                }
                confirmLabel="Restaurar orçamento"
                variant="primary"
                loading={busyAction?.action === 'restore'}
            >
                <p>
                    O orçamento voltará ao status <strong>Em aberto</strong>, o motivo da reprovação
                    será removido e ele poderá ser editado e aprovado novamente.
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(deletingBudget)}
                onClose={() => {
                    if (busyAction?.action !== 'delete') setDeletingBudget(null);
                }}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir orçamento"
                description={
                    deletingBudget
                        ? `Excluir definitivamente o orçamento nº ${deletingBudget.number} — ${deletingBudget.description}?`
                        : undefined
                }
                confirmLabel="Excluir orçamento"
                variant="danger"
                loading={busyAction?.action === 'delete'}
            >
                {deletingBudget && (
                    <div className="space-y-2 text-xs">
                        <p>
                            Esta ação remove o orçamento do prontuário. O lançamento financeiro
                            vinculado e o odontograma vinculado também serão excluídos, quando
                            existirem. Se o lançamento tiver pagamentos ou repasses fechados, a
                            exclusão exige permissão financeira para excluir lançamentos.
                        </p>
                        {deletingBudget.contract && (
                            <p className="font-medium text-rose-700 dark:text-rose-300">
                                O contrato e o PDF vinculados também serão excluídos. Se houver
                                assinatura digital registrada ou pendente, a exclusão exige a
                                permissão específica para excluir documentos assinados.
                            </p>
                        )}
                    </div>
                )}
            </ConfirmDialog>
        </div>
    );
}

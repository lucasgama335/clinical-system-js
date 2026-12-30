import { formatCentsToBRL } from '@/features/financial/utils/money';
import type { ApiPatientBudgetSummary } from '@/features/patients/types/budgets';
import {
    BUDGET_STATUS_BADGE_CLASSES,
    BUDGET_STATUS_LABELS,
    formatBudgetDate,
    hasSignedContract,
    isBudgetFinanciallyPending,
} from '@/features/patients/utils/budgets';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    CheckCircle2,
    Copy,
    Eye,
    FileSignature,
    FileText,
    Lock,
    Pencil,
    Printer,
    ReceiptText,
    RotateCcw,
    Smile,
    Trash2,
    Wallet,
    XCircle,
} from 'lucide-react';
import { BudgetActionsMenu, type BudgetMenuAction } from './BudgetActionsMenu';

interface BudgetSummaryCardProps {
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
}

export function BudgetSummaryCard({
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
}: BudgetSummaryCardProps) {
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

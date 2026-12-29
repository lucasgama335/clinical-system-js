import { formatCentsToBRL } from '@/features/financial/utils/money';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import {
    ChevronDown,
    Loader2,
    Plus,
    ReceiptText,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { useState } from 'react';
import {
    useDentalFollowupUnapprovedBudgets,
    useSendBudgetToDentalFollowup,
} from '../api/dentalFollowupsApi';
import type { UnapprovedDentalBudget } from '../types';

const PAGE_LIMIT = 5;

interface UnapprovedBudgetsCardProps {
    patient?: string;
    treatment?: string;
    pausedByUnsupportedFilters: boolean;
    canManageFollowups: boolean;
    page: number;
    onPageChange: (page: number) => void;
}

function formatDentalLocations(item: UnapprovedDentalBudget['dentalItems'][number]): string | null {
    const parts: string[] = [];
    if (item.toothCodes.length > 0) parts.push(`Dentes: ${item.toothCodes.join(', ')}`);
    if (item.regions.length > 0) parts.push(`Regiões: ${item.regions.join(', ')}`);
    return parts.length > 0 ? parts.join(' • ') : null;
}

export function UnapprovedBudgetsCard({
    patient,
    treatment,
    pausedByUnsupportedFilters,
    canManageFollowups,
    page,
    onPageChange,
}: UnapprovedBudgetsCardProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [expanded, setExpanded] = useState(false);
    const [budgetToConfirm, setBudgetToConfirm] = useState<UnapprovedDentalBudget | null>(null);
    const sendMutation = useSendBudgetToDentalFollowup();

    const query = useDentalFollowupUnapprovedBudgets(
        {
            page,
            limit: PAGE_LIMIT,
            patient,
            treatment,
        },
        !pausedByUnsupportedFilters,
    );
    const budgets = query.data?.budgets ?? [];
    const meta = query.data?.meta;
    const countLabel = pausedByUnsupportedFilters
        ? '—'
        : query.isLoading && !query.data
          ? '…'
          : String(meta?.total ?? 0);
    const hasSearchFilters = Boolean(patient?.trim() || treatment?.trim());

    const handleConfirm = async () => {
        if (!budgetToConfirm || sendMutation.isPending) return;
        const target = budgetToConfirm;
        try {
            const result = await sendMutation.mutateAsync({
                patientId: target.patientId,
                budgetId: target.id,
            });
            const addedLabel =
                result.createdCount === 1
                    ? '1 serviço adicionado ao FollowUp Odontológico.'
                    : `${result.createdCount} serviços adicionados ao FollowUp Odontológico.`;
            addToast({
                variant: 'success',
                title: result.approvedNow
                    ? 'Orçamento aprovado e enviado ao FollowUp'
                    : 'Orçamento enviado ao FollowUp',
                description:
                    result.createdCount > 0
                        ? `Orçamento #${target.number} • ${addedLabel}`
                        : `Orçamento #${target.number} • os serviços odontológicos já estavam no FollowUp.`,
            });
            setBudgetToConfirm(null);
            if (budgets.length === 1 && page > 1) {
                onPageChange(page - 1);
            }
        } catch (error) {
            setBudgetToConfirm(null);
            addToast({
                variant: 'error',
                title: 'Não foi possível adicionar o orçamento ao FollowUp',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <button
                type="button"
                onClick={() => setExpanded((current) => !current)}
                aria-expanded={expanded}
                aria-controls="unapproved-dental-budgets-panel"
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-4 text-left sm:px-5"
            >
                <span className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                        <ReceiptText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Orçamentos Ainda Não Aprovados ({countLabel})
                    </span>
                </span>
                <ChevronDown
                    className={cn(
                        'h-5 w-5 shrink-0 text-slate-400 transition-transform',
                        expanded && 'rotate-180',
                    )}
                    aria-hidden="true"
                />
            </button>

            {expanded && (
                <div
                    id="unapproved-dental-budgets-panel"
                    className="space-y-4 border-t border-slate-200 px-4 py-4 dark:border-slate-800 sm:px-5"
                >
                    {pausedByUnsupportedFilters ? (
                        <p
                            role="status"
                            className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200"
                        >
                            A lista de orçamentos não se aplica aos filtros de Laboratório ou Prazo.
                            Limpe esses filtros para visualizar os orçamentos em aberto com serviços
                            de odontologia.
                        </p>
                    ) : query.isLoading && !query.data ? (
                        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 py-10 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando orçamentos em aberto...</span>
                        </div>
                    ) : query.isError ? (
                        <div
                            role="alert"
                            className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                        >
                            <span>
                                Não foi possível carregar os orçamentos:{' '}
                                {getApiErrorMessage(query.error)}
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => void query.refetch()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    ) : budgets.length === 0 ? (
                        <EmptyState
                            icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                            title="Nenhum orçamento em aberto com odontologia"
                            description={
                                hasSearchFilters
                                    ? 'Nenhum orçamento em aberto com serviços de odontologia corresponde aos filtros de paciente e tratamento.'
                                    : 'Não há orçamentos em aberto com serviços de odontologia no momento.'
                            }
                        />
                    ) : (
                        <>
                            <div className="space-y-3">
                                {budgets.map((budget) => {
                                    const canSend =
                                        canManageFollowups &&
                                        budget.capabilities.canManage &&
                                        budget.canApprove;
                                    return (
                                        <article
                                            key={budget.id}
                                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/30"
                                        >
                                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                                <div className="min-w-0 space-y-1.5">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                                            Orçamento #{budget.number}
                                                        </span>
                                                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                            {budget.patientName}
                                                        </span>
                                                    </div>
                                                    <p className="text-sm text-slate-700 dark:text-slate-200">
                                                        {budget.description}
                                                    </p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                                        {formatDateBr(budget.issueDate)} • Profissional:{' '}
                                                        {budget.responsibleProfessionalName} •{' '}
                                                        {budget.itemsCount}{' '}
                                                        {budget.itemsCount === 1
                                                            ? 'serviço'
                                                            : 'serviços'}{' '}
                                                        ({budget.dentalItemsCount} de odontologia)
                                                    </p>
                                                </div>
                                                <div className="shrink-0 sm:text-right">
                                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                        Total
                                                    </p>
                                                    <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                                                        {formatCentsToBRL(budget.totalCents)}
                                                    </p>
                                                </div>
                                            </div>

                                            <ul className="mt-3 space-y-1.5">
                                                {budget.dentalItems.map((item) => {
                                                    const locations = formatDentalLocations(item);
                                                    return (
                                                        <li
                                                            key={item.id}
                                                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                                                        >
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                                                    {item.serviceName}
                                                                </span>
                                                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                    {item.professionalName}
                                                                </span>
                                                            </div>
                                                            {locations && (
                                                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                                                    {locations}
                                                                </p>
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                            </ul>

                                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    Ao adicionar, o orçamento será aprovado
                                                    automaticamente e cada serviço odontológico será
                                                    criado no FollowUp.
                                                </p>
                                                {canManageFollowups && (
                                                    <span
                                                        title={
                                                            canSend
                                                                ? undefined
                                                                : 'Requer permissão para gerenciar este orçamento e aprovar descontos quando houver.'
                                                        }
                                                    >
                                                        <Button
                                                            type="button"
                                                            variant="primary"
                                                            size="sm"
                                                            disabled={
                                                                !canSend ||
                                                                sendMutation.isPending
                                                            }
                                                            loading={
                                                                sendMutation.isPending &&
                                                                budgetToConfirm?.id === budget.id
                                                            }
                                                            leftIcon={
                                                                <Plus
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                            }
                                                            onClick={() =>
                                                                setBudgetToConfirm(budget)
                                                            }
                                                        >
                                                            Adicionar ao FollowUp Odontológico
                                                        </Button>
                                                    </span>
                                                )}
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>

                            {meta && meta.totalPages > 1 && (
                                <Pagination
                                    page={meta.page}
                                    totalPages={meta.totalPages}
                                    onPageChange={onPageChange}
                                    disabled={query.isFetching}
                                    ariaLabel="Paginação dos orçamentos não aprovados"
                                />
                            )}
                        </>
                    )}
                </div>
            )}

            <ConfirmDialog
                open={budgetToConfirm !== null}
                onClose={() => {
                    if (!sendMutation.isPending) setBudgetToConfirm(null);
                }}
                onConfirm={() => void handleConfirm()}
                title="Adicionar orçamento ao FollowUp Odontológico?"
                description={
                    budgetToConfirm
                        ? `O orçamento #${budgetToConfirm.number} de ${budgetToConfirm.patientName} será aprovado automaticamente, gerará o lançamento financeiro e cada serviço odontológico será adicionado ao FollowUp.`
                        : undefined
                }
                confirmLabel="Aprovar e adicionar"
                loading={sendMutation.isPending}
                variant="primary"
            />
        </section>
    );
}

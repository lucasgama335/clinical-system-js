import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import {
    CalendarClock,
    CalendarPlus,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    ShieldAlert,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
    useDeleteRecurringExpense,
    useGenerateRecurringExpense,
    useRecurringExpensesList,
} from '../api/expensesApi';
import type { ApiRecurringExpense } from '../types';
import { formatCompetenceMonthLabel, getCurrentCompetenceMonth } from '../utils/expenses';
import { formatCentsToBRL } from '../../utils/money';
import { RecurringExpenseFormModal } from './RecurringExpenseFormModal';

interface RecurringExpensesSectionProps {
    canManage: boolean;
}

const PAGE_LIMIT = 20;

export function RecurringExpensesSection({ canManage }: RecurringExpensesSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [formOpen, setFormOpen] = useState(false);
    const [editingRecurring, setEditingRecurring] = useState<ApiRecurringExpense | null>(null);
    const [deletingRecurring, setDeletingRecurring] = useState<ApiRecurringExpense | null>(null);
    const [generatingRecurring, setGeneratingRecurring] = useState<ApiRecurringExpense | null>(
        null,
    );
    const [competenceMonth, setCompetenceMonth] = useState(getCurrentCompetenceMonth());
    const search = useDebounce(searchInput.trim(), 300);

    const { data, isLoading, isFetching, isError, error, refetch } = useRecurringExpensesList({
        page,
        limit: PAGE_LIMIT,
        search,
    });
    const deleteMutation = useDeleteRecurringExpense();
    const generateMutation = useGenerateRecurringExpense();

    const items = data?.items ?? [];
    const meta = data?.meta;

    const openCreate = () => {
        setEditingRecurring(null);
        setFormOpen(true);
    };

    const handleConfirmDelete = async () => {
        if (!deletingRecurring) return;
        try {
            await deleteMutation.mutateAsync(deletingRecurring.id);
            if (items.length === 1 && page > 1) setPage((prev) => prev - 1);
            addToast({
                variant: 'info',
                title: 'Despesa recorrente removida',
                description: `${deletingRecurring.description} foi excluída. As contas já geradas foram mantidas.`,
            });
            setDeletingRecurring(null);
        } catch (deleteError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a despesa recorrente',
                description: getApiErrorMessage(deleteError),
            });
        }
    };

    const handleGenerate = async () => {
        if (!generatingRecurring) return;
        try {
            const result = await generateMutation.mutateAsync({
                id: generatingRecurring.id,
                competenceMonth,
            });
            addToast({
                variant: result.created ? 'success' : 'info',
                title: result.created ? 'Competência gerada' : 'Competência já existente',
                description: result.created
                    ? `Conta a pagar criada para ${formatCompetenceMonthLabel(competenceMonth)} com vencimento em ${formatDateBr(result.dueDate)}.`
                    : `A competência ${formatCompetenceMonthLabel(competenceMonth)} já possuía uma conta gerada.`,
            });
            setGeneratingRecurring(null);
        } catch (generateError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível gerar a competência',
                description: getApiErrorMessage(generateError),
            });
        }
    };

    return (
        <section className="space-y-4" aria-label="Despesas recorrentes">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Despesas recorrentes
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Custos mensais da clínica. O sistema gera automaticamente uma conta a pagar
                        editável para cada competência enquanto o modelo estiver ativo e vigente.
                    </p>
                </div>
                {canManage && (
                    <Button
                        size="sm"
                        onClick={openCreate}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                        Nova recorrente
                    </Button>
                )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={searchInput}
                    onChange={(event) => {
                        setSearchInput(event.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar recorrente por descrição ou fornecedor..."
                    aria-label="Buscar despesas recorrentes"
                    containerClassName="sm:max-w-md sm:flex-1"
                />
                <p className="flex items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {isFetching && !isLoading && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {meta
                        ? `${meta.total} ${meta.total === 1 ? 'modelo' : 'modelos'}`
                        : 'Carregando...'}
                </p>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando despesas recorrentes...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar as despesas recorrentes"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : items.length === 0 ? (
                <EmptyState
                    icon={<CalendarClock className="h-6 w-6" aria-hidden="true" />}
                    title={
                        search
                            ? 'Nenhuma recorrente encontrada'
                            : 'Nenhuma despesa recorrente cadastrada'
                    }
                    description={
                        search
                            ? 'Nenhum modelo corresponde à busca informada.'
                            : 'Cadastre custos mensais como aluguel, energia e folha para gerar contas a pagar automaticamente.'
                    }
                    action={
                        search ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setSearchInput('')}
                            >
                                Limpar busca
                            </Button>
                        ) : canManage ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={openCreate}
                            >
                                Nova recorrente
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:block">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Descrição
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
                                        Vencimento mensal
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Vigência
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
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
                                {items.map((recurring) => (
                                    <tr
                                        key={recurring.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                    >
                                        <td className="px-4 py-3.5 align-middle">
                                            <p className="font-medium text-slate-900 dark:text-white">
                                                {recurring.description}
                                            </p>
                                            {recurring.notes && (
                                                <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                                                    {recurring.notes}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                            <p>{recurring.supplierName ?? 'Sem fornecedor'}</p>
                                            <p className="text-slate-500 dark:text-slate-400">
                                                {recurring.categoryName}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                            <p>{recurring.professionalName ?? '—'}</p>
                                            <p className="text-slate-500 dark:text-slate-400">
                                                {recurring.departmentName ?? '—'}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                            Todo dia {recurring.dayOfMonth}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-xs text-slate-600 dark:text-slate-300">
                                            <p>Início: {formatDateBr(recurring.startDate)}</p>
                                            {recurring.endDate && (
                                                <p className="text-slate-500 dark:text-slate-400">
                                                    Fim: {formatDateBr(recurring.endDate)}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                                            {formatCentsToBRL(recurring.amountCents)}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <span
                                                className={cn(
                                                    'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    recurring.isActive
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                                )}
                                            >
                                                {recurring.isActive ? 'Ativa' : 'Inativa'}
                                            </span>
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingRecurring(recurring);
                                                            setFormOpen(true);
                                                        }}
                                                        aria-label={`Editar despesa recorrente ${recurring.description}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setCompetenceMonth(
                                                                getCurrentCompetenceMonth(),
                                                            );
                                                            setGeneratingRecurring(recurring);
                                                        }}
                                                        aria-label={`Gerar competência para ${recurring.description}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <CalendarPlus
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setDeletingRecurring(recurring)
                                                        }
                                                        aria-label={`Excluir despesa recorrente ${recurring.description}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                                    >
                                                        <Trash2
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="space-y-3 md:hidden">
                        {items.map((recurring) => (
                            <article
                                key={recurring.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <h3 className="font-semibold text-slate-900 dark:text-white">
                                        {recurring.description}
                                    </h3>
                                    <span
                                        className={cn(
                                            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                            recurring.isActive
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                        )}
                                    >
                                        {recurring.isActive ? 'Ativa' : 'Inativa'}
                                    </span>
                                </div>
                                <dl className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                                    <div>
                                        Valor: {formatCentsToBRL(recurring.amountCents)} · todo dia{' '}
                                        {recurring.dayOfMonth}
                                    </div>
                                    <div>
                                        Fornecedor: {recurring.supplierName ?? 'Sem fornecedor'}
                                    </div>
                                    <div>Categoria: {recurring.categoryName}</div>
                                    <div>Profissional: {recurring.professionalName ?? '—'}</div>
                                    <div>Departamento: {recurring.departmentName ?? '—'}</div>
                                    <div>
                                        Vigência: {formatDateBr(recurring.startDate)}
                                        {recurring.endDate
                                            ? ` até ${formatDateBr(recurring.endDate)}`
                                            : ' (sem término)'}
                                    </div>
                                </dl>
                                {canManage && (
                                    <div className="mt-3 flex justify-end gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditingRecurring(recurring);
                                                setFormOpen(true);
                                            }}
                                            aria-label={`Editar despesa recorrente ${recurring.description}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setCompetenceMonth(getCurrentCompetenceMonth());
                                                setGeneratingRecurring(recurring);
                                            }}
                                            aria-label={`Gerar competência para ${recurring.description}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingRecurring(recurring)}
                                            aria-label={`Excluir despesa recorrente ${recurring.description}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    {meta && meta.totalPages > 1 && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de despesas recorrentes"
                        />
                    )}
                </>
            )}

            <RecurringExpenseFormModal
                open={formOpen}
                recurring={editingRecurring}
                onClose={() => {
                    setFormOpen(false);
                    setEditingRecurring(null);
                }}
            />

            <Modal
                open={Boolean(generatingRecurring)}
                onClose={() => {
                    if (!generateMutation.isPending) setGeneratingRecurring(null);
                }}
                title="Gerar competência"
                description={
                    generatingRecurring
                        ? `Gera uma conta a pagar para "${generatingRecurring.description}" na competência escolhida.`
                        : undefined
                }
                size="sm"
                dismissible={!generateMutation.isPending}
            >
                <div className="space-y-4">
                    <Input
                        type="month"
                        label="Competência"
                        value={competenceMonth}
                        onChange={(event) => setCompetenceMonth(event.target.value)}
                        helperText="Precisa estar dentro da vigência do modelo. Se a competência já existir, nada será duplicado."
                    />
                    <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={generateMutation.isPending}
                            onClick={() => setGeneratingRecurring(null)}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            loading={generateMutation.isPending}
                            disabled={!competenceMonth}
                            onClick={() => void handleGenerate()}
                            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        >
                            Gerar competência
                        </Button>
                    </div>
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(deletingRecurring)}
                onClose={() => setDeletingRecurring(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir despesa recorrente"
                description="Novas competências deixarão de ser geradas. As despesas já geradas permanecem no histórico."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir o modelo{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingRecurring?.description}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </section>
    );
}

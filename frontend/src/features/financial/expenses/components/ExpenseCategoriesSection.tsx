import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Loader2, Pencil, Plus, ShieldAlert, Tags, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useDeleteExpenseCategory, useExpenseCategoriesList } from '../api/expensesApi';
import type { ApiExpenseCategory } from '../types';
import { ExpenseCategoryFormModal } from './ExpenseCategoryFormModal';

interface ExpenseCategoriesSectionProps {
    canManage: boolean;
}

const PAGE_LIMIT = 20;

export function ExpenseCategoriesSection({ canManage }: ExpenseCategoriesSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [formOpen, setFormOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState<ApiExpenseCategory | null>(null);
    const [deletingCategory, setDeletingCategory] = useState<ApiExpenseCategory | null>(null);
    const search = useDebounce(searchInput.trim(), 300);

    const { data, isLoading, isFetching, isError, error, refetch } = useExpenseCategoriesList({
        page,
        limit: PAGE_LIMIT,
        search,
    });
    const deleteMutation = useDeleteExpenseCategory();

    const categories = data?.categories ?? [];
    const meta = data?.meta;

    const handleConfirmDelete = async () => {
        if (!deletingCategory) return;
        try {
            await deleteMutation.mutateAsync(deletingCategory.id);
            if (categories.length === 1 && page > 1) setPage((prev) => prev - 1);
            addToast({
                variant: 'info',
                title: 'Categoria removida',
                description: `${deletingCategory.name} foi excluída.`,
            });
            setDeletingCategory(null);
        } catch (deleteError) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a categoria',
                description: getApiErrorMessage(deleteError),
            });
        }
    };

    return (
        <section className="space-y-4" aria-label="Categorias de despesa">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Categorias de Despesa
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Classifique as saídas da clínica para organizar o contas a pagar e os
                        relatórios.
                    </p>
                </div>
                {canManage && (
                    <Button
                        size="sm"
                        onClick={() => {
                            setEditingCategory(null);
                            setFormOpen(true);
                        }}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    >
                        Nova categoria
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
                    placeholder="Buscar categoria por nome..."
                    aria-label="Buscar categorias de despesa"
                    containerClassName="sm:max-w-md sm:flex-1"
                />
                <p className="flex items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {isFetching && !isLoading && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    {meta
                        ? `${meta.total} ${meta.total === 1 ? 'categoria' : 'categorias'}`
                        : 'Carregando...'}
                </p>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando categorias...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar as categorias"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : categories.length === 0 ? (
                <EmptyState
                    icon={<Tags className="h-6 w-6" aria-hidden="true" />}
                    title={search ? 'Nenhuma categoria encontrada' : 'Nenhuma categoria cadastrada'}
                    description={
                        search
                            ? 'Nenhuma categoria corresponde à busca informada.'
                            : 'Cadastre categorias para classificar as despesas da clínica.'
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
                                onClick={() => {
                                    setEditingCategory(null);
                                    setFormOpen(true);
                                }}
                            >
                                Nova categoria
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
                                        Categoria
                                    </th>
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
                                {categories.map((category) => (
                                    <tr
                                        key={category.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                    >
                                        <td className="px-4 py-3.5 align-middle">
                                            <div className="flex items-center gap-2.5">
                                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                                    <Tags className="h-4 w-4" aria-hidden="true" />
                                                </span>
                                                <span className="font-medium text-slate-900 dark:text-white">
                                                    {category.name}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="max-w-md px-4 py-3.5 align-middle text-sm text-slate-600 dark:text-slate-300">
                                            {category.description || (
                                                <span className="italic text-slate-400 dark:text-slate-500">
                                                    Sem descrição
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle">
                                            <span
                                                className={cn(
                                                    'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    category.isActive
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                                )}
                                            >
                                                {category.isActive ? 'Ativa' : 'Inativa'}
                                            </span>
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingCategory(category);
                                                            setFormOpen(true);
                                                        }}
                                                        aria-label={`Editar categoria ${category.name}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setDeletingCategory(category)
                                                        }
                                                        aria-label={`Excluir categoria ${category.name}`}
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
                        {categories.map((category) => (
                            <article
                                key={category.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <h3 className="font-semibold text-slate-900 dark:text-white">
                                        {category.name}
                                    </h3>
                                    <span
                                        className={cn(
                                            'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                            category.isActive
                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                                        )}
                                    >
                                        {category.isActive ? 'Ativa' : 'Inativa'}
                                    </span>
                                </div>
                                {category.description && (
                                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                                        {category.description}
                                    </p>
                                )}
                                {canManage && (
                                    <div className="mt-3 flex justify-end gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditingCategory(category);
                                                setFormOpen(true);
                                            }}
                                            aria-label={`Editar categoria ${category.name}`}
                                            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingCategory(category)}
                                            aria-label={`Excluir categoria ${category.name}`}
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
                            ariaLabel="Paginação de categorias de despesa"
                        />
                    )}
                </>
            )}

            <ExpenseCategoryFormModal
                open={formOpen}
                category={editingCategory}
                onClose={() => {
                    setFormOpen(false);
                    setEditingCategory(null);
                }}
            />

            <ConfirmDialog
                open={Boolean(deletingCategory)}
                onClose={() => setDeletingCategory(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir categoria"
                description="Categorias vinculadas a despesas ou despesas recorrentes não podem ser excluídas; nesse caso, inative o cadastro."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingCategory?.name}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </section>
    );
}

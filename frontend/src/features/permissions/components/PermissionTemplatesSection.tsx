import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDate } from '@/shared/utils/date';
import { ListChecks, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
    useDeletePermissionTemplate,
    usePermissionTemplates,
} from '../api/permissionsQueries';
import type { ApiPermissionTemplateSummary } from '../types';
import { PermissionTemplateFormModal } from './PermissionTemplateFormModal';

const PAGE_LIMIT = 20;

interface PermissionTemplatesSectionProps {
    canManage: boolean;
}

export function PermissionTemplatesSection({ canManage }: PermissionTemplatesSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const debouncedSearch = useDebounce(searchInput.trim(), 300);
    const [formOpen, setFormOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<ApiPermissionTemplateSummary | null>(
        null,
    );
    const [deletingTemplate, setDeletingTemplate] =
        useState<ApiPermissionTemplateSummary | null>(null);

    const {
        data,
        isLoading,
        isFetching,
        isError,
        error,
        refetch,
    } = usePermissionTemplates({ page, limit: PAGE_LIMIT, search: debouncedSearch });

    const deleteMutation = useDeletePermissionTemplate();

    const templates = data?.templates ?? [];
    const meta = data?.meta;
    const hasSearch = debouncedSearch.length > 0;

    const openCreate = () => {
        setEditingTemplate(null);
        setFormOpen(true);
    };

    const openEdit = (template: ApiPermissionTemplateSummary) => {
        setEditingTemplate(template);
        setFormOpen(true);
    };

    const closeForm = () => {
        setFormOpen(false);
        setEditingTemplate(null);
    };

    const handleDelete = async () => {
        if (!deletingTemplate) return;
        try {
            await deleteMutation.mutateAsync(deletingTemplate.id);
            if (templates.length === 1 && page > 1) {
                setPage((current) => current - 1);
            }
            addToast({
                variant: 'info',
                title: 'Modelo excluído',
                description: `${deletingTemplate.name} foi removido. Permissões já copiadas não foram alteradas.`,
            });
            setDeletingTemplate(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o modelo',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
                        <ListChecks className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Modelos de permissões
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Conjuntos nomeados de permissões para copiar ao criar ou atualizar
                            departamentos e usuários. Aplicar um modelo não cria herança.
                        </p>
                    </div>
                </div>

                {canManage && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={openCreate}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Novo modelo
                    </Button>
                )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={searchInput}
                    onChange={(event) => {
                        setSearchInput(event.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar modelo por nome ou descrição..."
                    aria-label="Buscar modelos de permissões"
                    containerClassName="flex-1 sm:max-w-md"
                />
                {meta && (
                    <p className="flex items-center gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {isFetching && !isLoading && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {meta.total} modelo{meta.total === 1 ? '' : 's'} cadastrado
                            {meta.total === 1 ? '' : 's'}
                        </span>
                    </p>
                )}
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando modelos...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ListChecks className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar os modelos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : templates.length === 0 ? (
                <EmptyState
                    icon={<ListChecks className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasSearch
                            ? 'Nenhum modelo encontrado'
                            : 'Nenhum modelo de permissões cadastrado'
                    }
                    description={
                        hasSearch
                            ? 'Nenhum modelo corresponde à busca informada.'
                            : 'Crie modelos para agilizar a configuração de permissões de departamentos e usuários.'
                    }
                    action={
                        hasSearch ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchInput('');
                                    setPage(1);
                                }}
                            >
                                Limpar busca
                            </Button>
                        ) : canManage ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={openCreate}
                            >
                                Novo modelo
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Modelo
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Permissões
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Atualizado em
                                    </th>
                                    {canManage && (
                                        <th
                                            scope="col"
                                            className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                        >
                                            Ações
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {templates.map((template) => (
                                    <tr
                                        key={template.id}
                                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                                    >
                                        <td className="px-4 py-3.5 align-middle">
                                            <p className="font-medium text-slate-900 dark:text-white">
                                                {template.name}
                                            </p>
                                            {template.description && (
                                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                    {template.description}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                            {template.permissionCount}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDate(template.updatedAt)}
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(template)}
                                                        aria-label={`Editar modelo ${template.name}`}
                                                        className="flex min-h-9.5 min-w-9.5 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingTemplate(template)}
                                                        aria-label={`Excluir modelo ${template.name}`}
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
                        {templates.map((template) => (
                            <article
                                key={template.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="font-medium text-slate-900 dark:text-white">
                                            {template.name}
                                        </p>
                                        {template.description && (
                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                {template.description}
                                            </p>
                                        )}
                                    </div>
                                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                        {template.permissionCount}
                                    </span>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    <span>{formatDate(template.updatedAt)}</span>
                                    {canManage && (
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => openEdit(template)}
                                                aria-label={`Editar modelo ${template.name}`}
                                                className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                            >
                                                <Pencil className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeletingTemplate(template)}
                                                aria-label={`Excluir modelo ${template.name}`}
                                                className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </article>
                        ))}
                    </div>

                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de modelos de permissões"
                        />
                    )}
                </>
            )}

            {formOpen && (
                <PermissionTemplateFormModal
                    template={editingTemplate}
                    onClose={closeForm}
                />
            )}

            <ConfirmDialog
                open={Boolean(deletingTemplate)}
                onClose={() => setDeletingTemplate(null)}
                onConfirm={() => void handleDelete()}
                title="Excluir modelo de permissões"
                description="O modelo será removido. Departamentos e usuários que já copiaram estas permissões não serão alterados."
                confirmLabel="Excluir modelo"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir o modelo{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingTemplate?.name}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </section>
    );
}

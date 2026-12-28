import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDate } from '@/shared/utils/date';
import {
    ListChecks,
    Loader2,
    Lock,
    Pencil,
    Plus,
    ShieldAlert,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useDeletePermission, usePermissionsList } from '../api/permissionsQueries';
import { PermissionFormModal } from '../components/PermissionFormModal';
import { PermissionTemplatesSection } from '../components/PermissionTemplatesSection';
import type { ApiPermission } from '../types';
import { extractPermissionResource } from '../utils/permissionUtils';

const PAGE_LIMIT = 20;

export function PermissionsPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can(PERMISSIONS.PERMISSIONS_SHOW);
    const canManage = Boolean(myPermissions?.isSuperUser || can(PERMISSIONS.ALL));
    const canManageTemplates = can(PERMISSIONS.PERMISSION_TEMPLATES_MANAGE);

    const [activeTab, setActiveTab] = useState<'catalog' | 'templates'>('catalog');
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const debouncedCode = useDebounce(searchInput.trim(), 300);

    const [formModalOpen, setFormModalOpen] = useState(false);
    const [editingPermission, setEditingPermission] = useState<ApiPermission | null>(null);
    const [deletingPermission, setDeletingPermission] = useState<ApiPermission | null>(null);

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = usePermissionsList(
        { page, limit: PAGE_LIMIT, code: debouncedCode },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeletePermission();

    const permissions = data?.permissions ?? [];
    const meta = data?.meta;
    const hasSearch = debouncedCode.length > 0;

    const openCreateModal = () => {
        setEditingPermission(null);
        setFormModalOpen(true);
    };

    const openEditModal = (permission: ApiPermission) => {
        setEditingPermission(permission);
        setFormModalOpen(true);
    };

    const closeFormModal = () => {
        setFormModalOpen(false);
        setEditingPermission(null);
    };

    const handleConfirmDelete = async () => {
        if (!deletingPermission) return;
        try {
            await deleteMutation.mutateAsync(deletingPermission.id);
            if (permissions.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Permissão removida',
                description: `${deletingPermission.code} foi excluída do catálogo.`,
            });
            setDeletingPermission(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir permissão',
                description: getApiErrorMessage(err),
            });
        }
    };

    if (loadingMyPermissions) {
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
                description="Você não possui a permissão permissions:show necessária para visualizar o catálogo de permissões."
                action={
                    <Link to={APP_ROUTES.home}>
                        <Button variant="secondary" size="sm">
                            Voltar ao início
                        </Button>
                    </Link>
                }
            />
        );
    }

    return (
        <div className="space-y-6">
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Permissões
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Catálogo de códigos granulares (
                        <span className="font-mono">recurso:ação</span>) e modelos reutilizáveis
                        de permissões para departamentos e usuários.
                    </p>
                </div>

                {activeTab === 'catalog' && canManage && (
                    <Button
                        onClick={openCreateModal}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Nova permissão
                    </Button>
                )}
            </section>

            <nav
                role="tablist"
                aria-label="Seções de permissões"
                className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'catalog'}
                    onClick={() => setActiveTab('catalog')}
                    className={
                        activeTab === 'catalog'
                            ? 'inline-flex min-h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-brand-700 px-3.5 text-xs font-semibold text-brand-fg shadow-xs dark:bg-brand-600 dark:text-white'
                            : 'inline-flex min-h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }
                >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Catálogo de permissões
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'templates'}
                    onClick={() => setActiveTab('templates')}
                    className={
                        activeTab === 'templates'
                            ? 'inline-flex min-h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-brand-700 px-3.5 text-xs font-semibold text-brand-fg shadow-xs dark:bg-brand-600 dark:text-white'
                            : 'inline-flex min-h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }
                >
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                    Modelos de permissões
                </button>
            </nav>

            {activeTab === 'templates' ? (
                <PermissionTemplatesSection canManage={canManageTemplates} />
            ) : (
                <>
            {!canManage && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                    <span>
                        Visualização somente leitura. Apenas Super Administradores podem criar,
                        alterar ou remover itens do catálogo de permissões.
                    </span>
                </div>
            )}

            <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={searchInput}
                    onChange={(e) => {
                        setSearchInput(e.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar por código (ex.: users:create, departments)..."
                    aria-label="Buscar permissões por código"
                    containerClassName="flex-1 sm:max-w-md"
                />

                {meta && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-2">
                        {isFetching && !loadingList && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {meta.total} {meta.total === 1 ? 'permissão' : 'permissões'} no catálogo
                        </span>
                    </p>
                )}
            </section>

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando permissões...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar as permissões"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : permissions.length === 0 ? (
                <EmptyState
                    icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasSearch ? 'Nenhuma permissão encontrada' : 'Nenhuma permissão cadastrada'
                    }
                    description={
                        hasSearch
                            ? 'Nenhum código corresponde ao filtro informado. Ajuste ou limpe a busca.'
                            : 'Cadastre os códigos de permissão que serão vinculados aos departamentos.'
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
                                onClick={openCreateModal}
                            >
                                Nova permissão
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    {/* Tabela Desktop */}
                    <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Código
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Recurso
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400"
                                    >
                                        Descrição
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
                                {permissions.map((perm) => (
                                    <tr
                                        key={perm.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <code className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                                                {perm.code}
                                            </code>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <span className="font-mono text-xs text-brand-700 dark:text-brand-300">
                                                {extractPermissionResource(perm.code)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-slate-700 dark:text-slate-300">
                                            {perm.description}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDate(perm.updatedAt)}
                                        </td>
                                        {canManage && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(perm)}
                                                        aria-label={`Editar permissão ${perm.code}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingPermission(perm)}
                                                        aria-label={`Excluir permissão ${perm.code}`}
                                                        className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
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

                    {/* Cards Mobile */}
                    <div className="space-y-3 md:hidden">
                        {permissions.map((perm) => (
                            <article
                                key={perm.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <code className="inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                                            {perm.code}
                                        </code>
                                        <p className="mt-1 text-xs font-mono text-brand-700 dark:text-brand-300">
                                            Recurso: {extractPermissionResource(perm.code)}
                                        </p>
                                    </div>
                                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                        {formatDate(perm.updatedAt)}
                                    </span>
                                </div>

                                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                                    {perm.description}
                                </p>

                                {canManage && (
                                    <div className="mt-3 flex items-center justify-end gap-1 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <button
                                            type="button"
                                            onClick={() => openEditModal(perm)}
                                            aria-label={`Editar permissão ${perm.code}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                            <Pencil className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDeletingPermission(perm)}
                                            aria-label={`Excluir permissão ${perm.code}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de permissões"
                        />
                    )}
                </>
            )}
                </>
            )}

            <PermissionFormModal
                open={formModalOpen}
                permission={editingPermission}
                onClose={closeFormModal}
                onCreated={() => setPage(1)}
            />

            <ConfirmDialog
                open={Boolean(deletingPermission)}
                onClose={() => setDeletingPermission(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir permissão"
                description="Esta ação remove a permissão do catálogo e revoga seus vínculos em departamentos e usuários."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-800 dark:text-white">
                        {deletingPermission?.code}
                    </code>
                    ?
                </p>
            </ConfirmDialog>
        </div>
    );
}

import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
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
import { Building2, Loader2, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDeleteDepartment, useDepartmentsList } from '../api/departmentsQueries';
import type { ApiDepartment } from '../types';

const PAGE_LIMIT = 20;

export function DepartmentsPage() {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can(PERMISSIONS.DEPARTMENTS_SHOW);
    const canCreate = can(PERMISSIONS.DEPARTMENTS_CREATE);
    const canUpdate = can(PERMISSIONS.DEPARTMENTS_UPDATE);
    const canDelete = can(PERMISSIONS.DEPARTMENTS_DELETE);
    const hasRowActions = canUpdate || canDelete;

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const debouncedName = useDebounce(searchInput.trim(), 300);
    const [deletingDept, setDeletingDept] = useState<ApiDepartment | null>(null);

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = useDepartmentsList(
        { page, limit: PAGE_LIMIT, name: debouncedName },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeleteDepartment();

    const departments = data?.departments ?? [];
    const meta = data?.meta;
    const hasSearch = debouncedName.length > 0;

    const handleConfirmDelete = async () => {
        if (!deletingDept) return;
        try {
            await deleteMutation.mutateAsync(deletingDept.id);
            if (departments.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Departamento removido',
                description: `${deletingDept.name} foi excluído da estrutura.`,
            });
            setDeletingDept(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir departamento',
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
                description="Você não possui a permissão departments:show necessária para visualizar os departamentos."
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
                        Departamentos
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Organize áreas internas e defina o conjunto de permissões herdadas pelos
                        usuários de cada equipe.
                    </p>
                </div>

                {canCreate && (
                    <Button
                        onClick={() => navigate(APP_ROUTES.departmentsNew)}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Novo departamento
                    </Button>
                )}
            </section>

            <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={searchInput}
                    onChange={(e) => {
                        setSearchInput(e.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar departamento por nome..."
                    aria-label="Buscar departamentos por nome"
                    containerClassName="flex-1 sm:max-w-md"
                />

                {meta && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-2">
                        {isFetching && !loadingList && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {meta.total} {meta.total === 1 ? 'departamento' : 'departamentos'}
                        </span>
                    </p>
                )}
            </section>

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando departamentos...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os departamentos"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : departments.length === 0 ? (
                <EmptyState
                    icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasSearch
                            ? 'Nenhum departamento encontrado'
                            : 'Nenhum departamento cadastrado'
                    }
                    description={
                        hasSearch
                            ? 'Nenhum departamento corresponde ao termo buscado. Ajuste ou limpe a busca.'
                            : 'Comece estruturando o primeiro departamento e vinculando suas permissões.'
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
                        ) : canCreate ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate(APP_ROUTES.departmentsNew)}
                            >
                                Novo departamento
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
                                        Departamento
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
                                        Criado em
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Atualizado em
                                    </th>
                                    {hasRowActions && (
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
                                {departments.map((dept) => (
                                    <tr
                                        key={dept.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                            <div className="flex items-center gap-2.5">
                                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                                                    <Building2
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </span>
                                                <span className="font-medium text-slate-900 dark:text-white">
                                                    {dept.name}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle text-slate-600 dark:text-slate-300 max-w-md">
                                            <p className="line-clamp-2">
                                                {dept.description || (
                                                    <span className="text-slate-400 dark:text-slate-500 italic">
                                                        Sem descrição
                                                    </span>
                                                )}
                                            </p>
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDate(dept.createdAt)}
                                        </td>
                                        <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                            {formatDate(dept.updatedAt)}
                                        </td>
                                        {hasRowActions && (
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    {canUpdate && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                navigate(
                                                                    buildRoute('departmentEdit', {
                                                                        departmentId: dept.id,
                                                                    }),
                                                                )
                                                            }
                                                            aria-label={`Editar departamento ${dept.name}`}
                                                            className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                                        >
                                                            <Pencil
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    )}
                                                    {canDelete && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeletingDept(dept)}
                                                            aria-label={`Excluir departamento ${dept.name}`}
                                                            className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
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
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Cards Mobile */}
                    <div className="space-y-3 md:hidden">
                        {departments.map((dept) => (
                            <article
                                key={dept.id}
                                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                                            <Building2 className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                                            {dept.name}
                                        </h2>
                                    </div>
                                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                        {formatDate(dept.updatedAt)}
                                    </span>
                                </div>

                                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                                    {dept.description || (
                                        <span className="text-slate-400 dark:text-slate-500 italic">
                                            Sem descrição
                                        </span>
                                    )}
                                </p>

                                {hasRowActions && (
                                    <div className="mt-3 flex items-center justify-end gap-1 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        {canUpdate && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navigate(
                                                        buildRoute('departmentEdit', {
                                                            departmentId: dept.id,
                                                        }),
                                                    )
                                                }
                                                aria-label={`Editar departamento ${dept.name}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                            >
                                                <Pencil className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        )}
                                        {canDelete && (
                                            <button
                                                type="button"
                                                onClick={() => setDeletingDept(dept)}
                                                aria-label={`Excluir departamento ${dept.name}`}
                                                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                        )}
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
                            ariaLabel="Paginação de departamentos"
                        />
                    )}
                </>
            )}

            <ConfirmDialog
                open={Boolean(deletingDept)}
                onClose={() => setDeletingDept(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir departamento"
                description="Os usuários vinculados perderão automaticamente as permissões herdadas deste departamento."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingDept?.name}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </div>
    );
}

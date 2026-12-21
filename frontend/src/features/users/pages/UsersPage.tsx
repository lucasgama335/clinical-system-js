import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { Loader2, Plus, ShieldAlert, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { UserActionConfirmDialogs } from '../components/UserActionConfirmDialogs';
import { UsersFiltersBar } from '../components/UsersFiltersBar';
import { UsersTable } from '../components/UsersTable';
import { useUsersPage } from '../hooks/useUsersPage';

export function UsersPage() {
    const navigate = useNavigate();
    const {
        loadingMyPermissions,
        canView,
        canCreate,
        canUpdate,
        canEditOrViewAccess,
        canDelete,
        hasRowActions,
        setPage,
        searchInput,
        confirmFilter,
        statusFilter,
        pendingAction,
        setPendingAction,
        users,
        meta,
        hasActiveFilters,
        loadingList,
        isFetching,
        isError,
        error,
        refetch,
        isUpdatingStatus,
        isRevokingSessions,
        isDeletingUser,
        canDeleteTarget,
        canManageTargetAccount,
        getDisabledActionTooltip,
        handleConfirmDelete,
        handleConfirmToggleStatus,
        handleConfirmRevokeSessions,
        handleSearchChange,
        handleStatusFilterChange,
        handleConfirmFilterChange,
        resetFilters,
    } = useUsersPage();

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
                description="Você não possui a permissão users:show necessária para visualizar os usuários."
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
                        Usuários
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Gerencie contas corporativas, vínculos com departamentos e exceções de
                        permissão.
                    </p>
                </div>

                {canCreate && (
                    <Button
                        onClick={() => navigate(APP_ROUTES.usersNew)}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Novo usuário
                    </Button>
                )}
            </section>

            <UsersFiltersBar
                searchInput={searchInput}
                statusFilter={statusFilter}
                confirmFilter={confirmFilter}
                onSearchChange={handleSearchChange}
                onStatusFilterChange={handleStatusFilterChange}
                onConfirmFilterChange={handleConfirmFilterChange}
            />

            {meta && (
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-2">
                    {isFetching && !loadingList && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                        {meta.total}{' '}
                        {meta.total === 1 ? 'usuário encontrado' : 'usuários encontrados'}
                    </span>
                </p>
            )}

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando usuários...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os usuários"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : users.length === 0 ? (
                <EmptyState
                    icon={<Users className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasActiveFilters ? 'Nenhum usuário encontrado' : 'Nenhum usuário cadastrado'
                    }
                    description={
                        hasActiveFilters
                            ? 'Ajuste os termos de busca ou limpe os filtros para visualizar todas as contas.'
                            : 'Cadastre o primeiro usuário da organização.'
                    }
                    action={
                        hasActiveFilters ? (
                            <Button variant="secondary" size="sm" onClick={resetFilters}>
                                Limpar filtros
                            </Button>
                        ) : canCreate ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate(APP_ROUTES.usersNew)}
                            >
                                Novo usuário
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <UsersTable
                        users={users}
                        hasRowActions={hasRowActions}
                        canEditOrViewAccess={canEditOrViewAccess}
                        canUpdate={canUpdate}
                        canDelete={canDelete}
                        canDeleteTarget={canDeleteTarget}
                        canManageTargetAccount={canManageTargetAccount}
                        getDisabledActionTooltip={getDisabledActionTooltip}
                        onEdit={(userId) => navigate(buildRoute('userEdit', { userId: userId }))}
                        onAction={setPendingAction}
                    />

                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de usuários"
                        />
                    )}
                </>
            )}

            <UserActionConfirmDialogs
                pendingAction={pendingAction}
                isUpdatingStatus={isUpdatingStatus}
                isRevokingSessions={isRevokingSessions}
                isDeletingUser={isDeletingUser}
                onClose={() => setPendingAction(null)}
                onConfirmToggleStatus={handleConfirmToggleStatus}
                onConfirmRevokeSessions={handleConfirmRevokeSessions}
                onConfirmDelete={handleConfirmDelete}
            />
        </div>
    );
}

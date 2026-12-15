import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { TwoFactorStatusText } from '@/shared/components/ui/StatusIndicator';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Ban,
    CheckCircle2,
    Clock,
    Loader2,
    LogOut,
    Pencil,
    Plus,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    UserCheck,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
    useDeleteUser,
    useRevokeUserSessions,
    useUpdateUserStatus,
    useUsersList,
} from '../api/usersQueries';
import type { ApiUser } from '../types';
import { formatUserFullName } from '../utils/userHelpers';

const PAGE_LIMIT = 20;

type ConfirmationFilter = 'all' | 'confirmed' | 'pending';
type AccountStatusFilter = 'all' | 'active' | 'inactive';

type PendingUserAction =
    | { type: 'toggle-status'; user: ApiUser }
    | { type: 'revoke-sessions'; user: ApiUser }
    | { type: 'delete'; user: ApiUser };

const CONFIRMATION_TABS: readonly { id: ConfirmationFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'confirmed', label: 'Confirmados' },
    { id: 'pending', label: 'Pendentes' },
];

function formatLastLogin(iso: string | null): string {
    if (!iso) return 'Nunca acessou';
    return formatDateTime(iso);
}

export function UsersPage() {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can('*'));
    const canView = can('users:show');
    const canCreate = can('users:create');
    const canUpdate = can('users:update');
    const canEditOrViewAccess = canUpdate || can('user-access:show');
    const canDelete = can('users:delete');
    const hasRowActions = canEditOrViewAccess || canDelete;

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const debouncedSearch = useDebounce(searchInput.trim(), 300);
    const [confirmFilter, setConfirmFilter] = useState<ConfirmationFilter>('all');
    const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
    const [pendingAction, setPendingAction] = useState<PendingUserAction | null>(null);

    const isEmailConfirmedParam =
        confirmFilter === 'all' ? undefined : confirmFilter === 'confirmed';
    const isActiveParam = statusFilter === 'all' ? undefined : statusFilter === 'active';

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isError,
        error,
        refetch,
    } = useUsersList(
        {
            page,
            limit: PAGE_LIMIT,
            search: debouncedSearch,
            isEmailConfirmed: isEmailConfirmedParam,
            isActive: isActiveParam,
        },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeleteUser();
    const updateStatusMutation = useUpdateUserStatus();
    const revokeSessionsMutation = useRevokeUserSessions();

    const users = data?.users ?? [];
    const meta = data?.meta;
    const hasActiveFilters =
        debouncedSearch.length > 0 || confirmFilter !== 'all' || statusFilter !== 'all';

    const canDeleteTarget = (target: ApiUser): boolean => {
        if (!canDelete) return false;
        if (target.id === currentUser?.id) return false;
        if (target.isSuperUser && !isActorSuperAdmin) return false;
        return true;
    };

    const canManageTargetAccount = (target: ApiUser): boolean => {
        if (!canUpdate) return false;
        if (target.id === currentUser?.id) return false;
        if (target.isSuperUser && !isActorSuperAdmin) return false;
        return true;
    };

    const getDisabledActionTooltip = (target: ApiUser, action: 'delete' | 'manage'): string => {
        if (target.id === currentUser?.id) {
            return action === 'delete'
                ? 'Você não pode excluir sua própria conta'
                : 'Você não pode executar esta ação na sua própria conta';
        }
        return action === 'delete'
            ? 'Apenas Super Admins podem excluir outro Super Admin'
            : 'Apenas Super Admins podem gerenciar a conta de outro Super Admin';
    };

    const handleConfirmDelete = async () => {
        if (pendingAction?.type !== 'delete') return;
        const target = pendingAction.user;
        try {
            await deleteMutation.mutateAsync(target.id);
            if (users.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Usuário removido',
                description: `${formatUserFullName(target)} foi excluído e seus acessos revogados.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir usuário',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmToggleStatus = async () => {
        if (pendingAction?.type !== 'toggle-status') return;
        const target = pendingAction.user;
        const nextActive = !target.isActive;
        try {
            await updateStatusMutation.mutateAsync({
                id: target.id,
                isActive: nextActive,
            });
            addToast({
                variant: nextActive ? 'success' : 'info',
                title: nextActive ? 'Conta reativada' : 'Conta suspensa',
                description: nextActive
                    ? `${formatUserFullName(target)} já pode acessar o sistema novamente.`
                    : `${formatUserFullName(target)} foi suspenso e todas as sessões foram encerradas.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: nextActive ? 'Falha ao reativar conta' : 'Falha ao suspender conta',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleConfirmRevokeSessions = async () => {
        if (pendingAction?.type !== 'revoke-sessions') return;
        const target = pendingAction.user;
        try {
            await revokeSessionsMutation.mutateAsync(target.id);
            addToast({
                variant: 'info',
                title: 'Sessões encerradas',
                description: `Todas as sessões e dispositivos confiáveis de ${formatUserFullName(target)} foram revogados.`,
            });
            setPendingAction(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao encerrar sessões',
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
                description="Você não possui a permissão users:show necessária para visualizar os usuários."
                action={
                    <Link to="/app">
                        <Button variant="secondary" size="sm">
                            Voltar ao início
                        </Button>
                    </Link>
                }
            />
        );
    }

    const togglingUser = pendingAction?.type === 'toggle-status' ? pendingAction.user : null;
    const revokingUser = pendingAction?.type === 'revoke-sessions' ? pendingAction.user : null;
    const deletingUser = pendingAction?.type === 'delete' ? pendingAction.user : null;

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
                        onClick={() => navigate('/app/usuarios/novo')}
                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        className="self-start sm:self-auto"
                    >
                        Novo usuário
                    </Button>
                )}
            </section>

            {/* Barra de busca e filtros */}
            <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <SearchInput
                    value={searchInput}
                    onChange={(e) => {
                        setSearchInput(e.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar por nome ou e-mail..."
                    aria-label="Buscar usuários"
                    containerClassName="flex-1 lg:max-w-md"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value as AccountStatusFilter);
                            setPage(1);
                        }}
                        aria-label="Filtrar usuários por status da conta"
                        className="min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 focus:border-brand-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                    >
                        <option value="all">Status: Todos</option>
                        <option value="active">Apenas ativos</option>
                        <option value="inactive">Apenas suspensos</option>
                    </select>

                    <div
                        role="group"
                        aria-label="Filtrar usuários por confirmação de e-mail"
                        className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800"
                    >
                        {CONFIRMATION_TABS.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                aria-pressed={confirmFilter === tab.id}
                                onClick={() => {
                                    setConfirmFilter(tab.id);
                                    setPage(1);
                                }}
                                className={cn(
                                    'min-h-9.5 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                    confirmFilter === tab.id
                                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                )}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
            </section>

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
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchInput('');
                                    setConfirmFilter('all');
                                    setStatusFilter('all');
                                    setPage(1);
                                }}
                            >
                                Limpar filtros
                            </Button>
                        ) : canCreate ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate('/app/usuarios/novo')}
                            >
                                Novo usuário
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
                                        Usuário
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        E-mail
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Segurança
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Último acesso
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
                                {users.map((user) => {
                                    const fullName = formatUserFullName(user);
                                    const deletable = canDeleteTarget(user);
                                    const manageable = canManageTargetAccount(user);

                                    return (
                                        <tr
                                            key={user.id}
                                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                        >
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Avatar name={fullName} size="md" />
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <p className="font-medium text-slate-900 dark:text-white truncate">
                                                                {fullName}
                                                            </p>
                                                            {user.isSuperUser && (
                                                                <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                                                                    <ShieldCheck
                                                                        className="h-3 w-3"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Super Admin
                                                                </span>
                                                            )}
                                                            {!user.isActive && (
                                                                <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-400 shrink-0">
                                                                    <Ban
                                                                        className="h-3 w-3"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Suspenso
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                            {user.email}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                                {user.isEmailConfirmed ? (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                                        <CheckCircle2
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        Confirmado
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                                                        <Clock
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        Pendente
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                                                <TwoFactorStatusText
                                                    enabled={user.isTwoFactorEnabled}
                                                />
                                            </td>
                                            <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                                {formatLastLogin(user.lastLoginAt)}
                                            </td>
                                            {hasRowActions && (
                                                <td className="px-4 py-3.5 align-middle">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {canEditOrViewAccess && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    navigate(
                                                                        `/app/usuarios/${user.id}/editar`,
                                                                    )
                                                                }
                                                                aria-label={`Gerenciar usuário ${fullName}`}
                                                                className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                                            >
                                                                <Pencil
                                                                    className="h-4 w-4"
                                                                    aria-hidden="true"
                                                                />
                                                            </button>
                                                        )}
                                                        {canUpdate && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    disabled={!manageable}
                                                                    onClick={() =>
                                                                        setPendingAction({
                                                                            type: 'revoke-sessions',
                                                                            user,
                                                                        })
                                                                    }
                                                                    title={
                                                                        manageable
                                                                            ? 'Encerrar todas as sessões ativas'
                                                                            : getDisabledActionTooltip(
                                                                                  user,
                                                                                  'manage',
                                                                              )
                                                                    }
                                                                    aria-label={`Encerrar sessões de ${fullName}`}
                                                                    className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                                                >
                                                                    <LogOut
                                                                        className="h-4 w-4"
                                                                        aria-hidden="true"
                                                                    />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={!manageable}
                                                                    onClick={() =>
                                                                        setPendingAction({
                                                                            type: 'toggle-status',
                                                                            user,
                                                                        })
                                                                    }
                                                                    title={
                                                                        !manageable
                                                                            ? getDisabledActionTooltip(
                                                                                  user,
                                                                                  'manage',
                                                                              )
                                                                            : user.isActive
                                                                              ? 'Suspender conta'
                                                                              : 'Reativar conta'
                                                                    }
                                                                    aria-label={
                                                                        user.isActive
                                                                            ? `Suspender usuário ${fullName}`
                                                                            : `Reativar usuário ${fullName}`
                                                                    }
                                                                    className={cn(
                                                                        'flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer',
                                                                        user.isActive
                                                                            ? 'text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-amber-950/40 dark:hover:text-amber-400'
                                                                            : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40',
                                                                    )}
                                                                >
                                                                    {user.isActive ? (
                                                                        <Ban
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    ) : (
                                                                        <UserCheck
                                                                            className="h-4 w-4"
                                                                            aria-hidden="true"
                                                                        />
                                                                    )}
                                                                </button>
                                                            </>
                                                        )}
                                                        {canDelete && (
                                                            <button
                                                                type="button"
                                                                disabled={!deletable}
                                                                onClick={() =>
                                                                    setPendingAction({
                                                                        type: 'delete',
                                                                        user,
                                                                    })
                                                                }
                                                                title={
                                                                    !deletable
                                                                        ? getDisabledActionTooltip(
                                                                              user,
                                                                              'delete',
                                                                          )
                                                                        : undefined
                                                                }
                                                                aria-label={`Excluir usuário ${fullName}`}
                                                                className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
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

                    {/* Cards Mobile */}
                    <div className="space-y-3 md:hidden">
                        {users.map((user) => {
                            const fullName = formatUserFullName(user);
                            const deletable = canDeleteTarget(user);
                            const manageable = canManageTargetAccount(user);

                            return (
                                <article
                                    key={user.id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                                >
                                    <div className="flex items-start gap-3">
                                        <Avatar name={fullName} size="md" />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                                                    {fullName}
                                                </h2>
                                                {user.isSuperUser && (
                                                    <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
                                                        Super Admin
                                                    </span>
                                                )}
                                                {!user.isActive && (
                                                    <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-400">
                                                        Suspenso
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                {user.email}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                                        {user.isEmailConfirmed ? (
                                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                                <CheckCircle2
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Confirmado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                                Pendente
                                            </span>
                                        )}
                                        <TwoFactorStatusText enabled={user.isTwoFactorEnabled} />
                                    </div>

                                    <div className="mt-3 flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                            {formatLastLogin(user.lastLoginAt)}
                                        </span>
                                        {hasRowActions && (
                                            <div className="flex items-center gap-1">
                                                {canEditOrViewAccess && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigate(
                                                                `/app/usuarios/${user.id}/editar`,
                                                            )
                                                        }
                                                        aria-label={`Gerenciar usuário ${fullName}`}
                                                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                                    >
                                                        <Pencil
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                )}
                                                {canUpdate && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled={!manageable}
                                                            onClick={() =>
                                                                setPendingAction({
                                                                    type: 'revoke-sessions',
                                                                    user,
                                                                })
                                                            }
                                                            aria-label={`Encerrar sessões de ${fullName}`}
                                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                                        >
                                                            <LogOut
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={!manageable}
                                                            onClick={() =>
                                                                setPendingAction({
                                                                    type: 'toggle-status',
                                                                    user,
                                                                })
                                                            }
                                                            aria-label={
                                                                user.isActive
                                                                    ? `Suspender usuário ${fullName}`
                                                                    : `Reativar usuário ${fullName}`
                                                            }
                                                            className={cn(
                                                                'flex min-h-11 min-w-11 items-center justify-center rounded-lg disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer',
                                                                user.isActive
                                                                    ? 'text-slate-600 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-400'
                                                                    : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40',
                                                            )}
                                                        >
                                                            {user.isActive ? (
                                                                <Ban
                                                                    className="h-4 w-4"
                                                                    aria-hidden="true"
                                                                />
                                                            ) : (
                                                                <UserCheck
                                                                    className="h-4 w-4"
                                                                    aria-hidden="true"
                                                                />
                                                            )}
                                                        </button>
                                                    </>
                                                )}
                                                {canDelete && (
                                                    <button
                                                        type="button"
                                                        disabled={!deletable}
                                                        onClick={() =>
                                                            setPendingAction({
                                                                type: 'delete',
                                                                user,
                                                            })
                                                        }
                                                        aria-label={`Excluir usuário ${fullName}`}
                                                        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                                    >
                                                        <Trash2
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>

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

            <ConfirmDialog
                open={Boolean(togglingUser)}
                onClose={() => setPendingAction(null)}
                onConfirm={handleConfirmToggleStatus}
                title={togglingUser?.isActive ? 'Suspender conta' : 'Reativar conta'}
                description={
                    togglingUser?.isActive
                        ? 'O usuário será desconectado imediatamente de todos os dispositivos e impedido de fazer login.'
                        : 'O usuário voltará a ter permissão para autenticar normalmente na plataforma.'
                }
                confirmLabel={
                    togglingUser?.isActive ? 'Confirmar suspensão' : 'Confirmar reativação'
                }
                variant={togglingUser?.isActive ? 'danger' : 'primary'}
                loading={updateStatusMutation.isPending}
            >
                <p>
                    Tem certeza que deseja {togglingUser?.isActive ? 'suspender' : 'reativar'}{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {togglingUser ? formatUserFullName(togglingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(revokingUser)}
                onClose={() => setPendingAction(null)}
                onConfirm={handleConfirmRevokeSessions}
                title="Encerrar sessões do usuário"
                description="Todos os tokens de acesso, refresh tokens e dispositivos confiáveis 2FA serão revogados imediatamente."
                confirmLabel="Encerrar sessões"
                variant="danger"
                loading={revokeSessionsMutation.isPending}
            >
                <p>
                    Deseja desconectar todos os dispositivos ativos de{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {revokingUser ? formatUserFullName(revokingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>

            <ConfirmDialog
                open={Boolean(deletingUser)}
                onClose={() => setPendingAction(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir usuário"
                description="Todas as sessões serão revogadas imediatamente e o histórico de tentativas de login será anonimizado (LGPD)."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Tem certeza que deseja excluir{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingUser ? formatUserFullName(deletingUser) : ''}
                    </strong>
                    ?
                </p>
            </ConfirmDialog>
        </div>
    );
}

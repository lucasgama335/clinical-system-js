import { useCurrentUser, useMyPermissions } from '@/hooks/useAuthQueries';
import { useDepartmentsList } from '@/hooks/useDepartmentsQueries';
import { usePermissionsList } from '@/hooks/usePermissionsQueries';
import { useUsersList } from '@/hooks/useUsersQueries';
import {
    ArrowRight,
    Building2,
    CheckCircle2,
    Clock,
    Loader2,
    Plus,
    ShieldCheck,
    UserCircle2,
    Users,
} from 'lucide-react';
import { Link } from 'react-router';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { TwoFactorStatusText } from '../../components/ui/StatusIndicator';

function formatShortDate(iso: string): string {
    return new Date(iso).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

export function HomePage() {
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canUsersShow = can('users:show');
    const canUsersCreate = can('users:create');
    const canManageUsers = can('users:update') || can('user-access:show');
    const canDepartmentsShow = can('departments:show');
    const canDepartmentsCreate = can('departments:create');
    const canDepartmentsUpdate = can('departments:update');
    const canPermissionsShow = can('permissions:show');

    const recentUsersQuery = useUsersList(
        { page: 1, limit: 100 },
        !loadingMyPermissions && canUsersShow,
    );
    const confirmedUsersCountQuery = useUsersList(
        { page: 1, limit: 1, isEmailConfirmed: true },
        !loadingMyPermissions && canUsersShow,
    );
    const departmentsQuery = useDepartmentsList(
        { page: 1, limit: 5 },
        !loadingMyPermissions && canDepartmentsShow,
    );
    const permissionsQuery = usePermissionsList(
        { page: 1, limit: 1 },
        !loadingMyPermissions && canPermissionsShow,
    );

    const firstName = currentUser?.firstName || '';

    const totalUsers = recentUsersQuery.data?.meta.total ?? 0;
    const confirmedUsers = confirmedUsersCountQuery.data?.meta.total ?? 0;
    const pendingUsers = Math.max(totalUsers - confirmedUsers, 0);

    const sampledUsers = recentUsersQuery.data?.users ?? [];
    const twoFactorActiveCount = sampledUsers.filter((u) => u.isTwoFactorEnabled).length;
    const twoFactorAdoptionPercent =
        sampledUsers.length > 0
            ? Math.round((twoFactorActiveCount / sampledUsers.length) * 100)
            : 0;

    const totalDepartments = departmentsQuery.data?.meta.total ?? 0;
    const recentDepartments = departmentsQuery.data?.departments ?? [];
    const totalPermissions = permissionsQuery.data?.meta.total ?? 0;

    const myPermissionCount = myPermissions?.isSuperUser
        ? 'Acesso total (*)'
        : `${myPermissions?.permissions.length ?? 0} permissões ativas`;

    return (
        <div className="space-y-8">
            {/* Header & primary action */}
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {firstName ? `Olá, ${firstName}` : 'Visão geral'}
                    </h1>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                        Visão geral da estrutura de acessos, departamentos e contas corporativas da
                        organização.
                    </p>
                </div>

                {canUsersCreate ? (
                    <Link to="/app/usuarios/novo" className="self-start sm:self-auto">
                        <Button
                            size="md"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        >
                            Novo usuário
                        </Button>
                    </Link>
                ) : canDepartmentsCreate ? (
                    <Link to="/app/departamentos/novo" className="self-start sm:self-auto">
                        <Button
                            size="md"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        >
                            Novo departamento
                        </Button>
                    </Link>
                ) : null}
            </section>

            {/* Unified hairline-divided KPI strip */}
            <section aria-label="Indicadores principais">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                    <div className="p-5 sm:p-6">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {canUsersShow ? 'Usuários cadastrados' : 'Status da sua conta'}
                        </p>
                        {canUsersShow ? (
                            <>
                                <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                    {recentUsersQuery.isLoading ? '—' : totalUsers}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                    {recentUsersQuery.isLoading ||
                                    confirmedUsersCountQuery.isLoading
                                        ? 'Carregando indicadores...'
                                        : `${confirmedUsers} confirmado${confirmedUsers === 1 ? '' : 's'} · ${pendingUsers} pendente${pendingUsers === 1 ? '' : 's'}`}
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="mt-2 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                                    {currentUser?.isEmailConfirmed ? 'Verificada' : 'Pendente'}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    {currentUser?.email || 'Conta corporativa'}
                                </p>
                            </>
                        )}
                    </div>

                    <div className="p-5 sm:p-6">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Departamentos
                        </p>
                        {canDepartmentsShow ? (
                            <>
                                <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                    {departmentsQuery.isLoading ? '—' : totalDepartments}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    Agrupadores de permissão ativos
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="mt-2 font-display text-xl font-semibold text-slate-400 dark:text-slate-500">
                                    Restrito
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    Sem permissão de visualização
                                </p>
                            </>
                        )}
                    </div>

                    <div className="p-5 sm:p-6">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {canPermissionsShow ? 'Permissões no catálogo' : 'Seu escopo RBAC'}
                        </p>
                        {canPermissionsShow ? (
                            <>
                                <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                    {permissionsQuery.isLoading ? '—' : totalPermissions}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    Regras atômicas (<span className="font-mono">recurso:ação</span>
                                    )
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-white">
                                    {loadingMyPermissions ? '—' : myPermissionCount}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    Permissões efetivas na sessão
                                </p>
                            </>
                        )}
                    </div>

                    <div className="p-5 sm:p-6">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            {canUsersShow ? 'Adoção de 2FA' : 'Seu segundo fator (2FA)'}
                        </p>
                        {canUsersShow ? (
                            <>
                                <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-brand-700 dark:text-brand-400">
                                    {recentUsersQuery.isLoading
                                        ? '—'
                                        : `${twoFactorAdoptionPercent}%`}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                    {recentUsersQuery.isLoading
                                        ? 'Calculando...'
                                        : `${twoFactorActiveCount} de ${sampledUsers.length} conta${sampledUsers.length === 1 ? '' : 's'} protegida${twoFactorActiveCount === 1 ? '' : 's'}`}
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="mt-2 font-display text-xl font-bold text-brand-700 dark:text-brand-400">
                                    {currentUser?.isTwoFactorEnabled ? 'Ativo' : 'Desativado'}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    <Link
                                        to="/app/perfil"
                                        className="font-medium text-brand-700 hover:underline dark:text-brand-400"
                                    >
                                        Gerenciar em Perfil
                                    </Link>
                                </p>
                            </>
                        )}
                    </div>
                </div>
            </section>

            {/* Main 2-column overview */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
                {/* Left Column: Recent Users (or Account Security Overview if no users:show) */}
                <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                    {canUsersShow ? (
                        <>
                            <div>
                                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                                    <div>
                                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                            Contas recentes
                                        </h2>
                                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                            Últimos usuários registrados e estado de verificação.
                                        </p>
                                    </div>
                                    <Link
                                        to="/app/usuarios"
                                        className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 whitespace-nowrap"
                                    >
                                        <span>Ver todos</span>
                                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Link>
                                </div>

                                {recentUsersQuery.isLoading ? (
                                    <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
                                        <Loader2
                                            className="h-4 w-4 animate-spin"
                                            aria-hidden="true"
                                        />
                                        <span>Carregando contas recentes...</span>
                                    </div>
                                ) : sampledUsers.length === 0 ? (
                                    <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                                        Nenhum usuário cadastrado no sistema.
                                    </p>
                                ) : (
                                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                        {sampledUsers.slice(0, 5).map((user) => {
                                            const fullName =
                                                `${user.firstName} ${user.lastName}`.trim();
                                            return (
                                                <li
                                                    key={user.id}
                                                    className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <Avatar name={fullName} size="sm" />
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                {canManageUsers ? (
                                                                    <Link
                                                                        to={`/app/usuarios/${user.id}/editar`}
                                                                        className="text-sm font-medium text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-300 truncate"
                                                                    >
                                                                        {fullName}
                                                                    </Link>
                                                                ) : (
                                                                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                                                        {fullName}
                                                                    </span>
                                                                )}
                                                                {user.isSuperUser && (
                                                                    <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                                                                        Super Admin
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                                {user.email}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-3 shrink-0 pl-11 sm:pl-0">
                                                        {user.isEmailConfirmed ? (
                                                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                                                <CheckCircle2
                                                                    className="h-3.5 w-3.5 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                Confirmado
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                                                                <Clock
                                                                    className="h-3.5 w-3.5 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                Pendente
                                                            </span>
                                                        )}
                                                        <TwoFactorStatusText
                                                            enabled={user.isTwoFactorEnabled}
                                                        />
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="space-y-4">
                            <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Segurança da sua conta
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    Mantenha suas credenciais, segundo fator e sessões ativas sob
                                    controle.
                                </p>
                            </div>

                            <dl className="space-y-3 text-sm">
                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        E-mail corporativo
                                    </dt>
                                    <dd className="font-medium text-slate-900 dark:text-white">
                                        {currentUser?.email || '—'}
                                    </dd>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Autenticação em dois fatores
                                    </dt>
                                    <dd>
                                        <TwoFactorStatusText
                                            enabled={Boolean(currentUser?.isTwoFactorEnabled)}
                                        />
                                    </dd>
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Escopo de acesso
                                    </dt>
                                    <dd className="font-mono text-xs text-slate-800 dark:text-slate-200">
                                        {myPermissionCount}
                                    </dd>
                                </div>
                            </dl>

                            <div className="pt-3">
                                <Link to="/app/perfil">
                                    <Button variant="secondary" size="sm">
                                        Configurar segurança e perfil
                                    </Button>
                                </Link>
                            </div>
                        </div>
                    )}
                </div>

                {/* Right Column: Departments + Quick Navigation */}
                <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                            <div>
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    Departamentos
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    Áreas cadastradas na estrutura organizacional.
                                </p>
                            </div>
                            {canDepartmentsShow && (
                                <Link
                                    to="/app/departamentos"
                                    className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 whitespace-nowrap"
                                >
                                    Gerenciar
                                </Link>
                            )}
                        </div>

                        {!canDepartmentsShow ? (
                            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                                Você não possui permissão para listar departamentos.
                            </p>
                        ) : departmentsQuery.isLoading ? (
                            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>Carregando departamentos...</span>
                            </div>
                        ) : recentDepartments.length === 0 ? (
                            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                                Nenhum departamento cadastrado.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {recentDepartments.map((dept) => (
                                    <li
                                        key={dept.id}
                                        className="flex items-center justify-between gap-3 py-3"
                                    >
                                        <div className="min-w-0">
                                            {canDepartmentsUpdate ? (
                                                <Link
                                                    to={`/app/departamentos/${dept.id}/editar`}
                                                    className="text-sm font-medium text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-300 truncate block"
                                                >
                                                    {dept.name}
                                                </Link>
                                            ) : (
                                                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                                    {dept.name}
                                                </p>
                                            )}
                                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                {dept.description || 'Sem descrição'}
                                            </p>
                                        </div>
                                        <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                                            {formatShortDate(dept.createdAt)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {canDepartmentsShow && (
                            <Link
                                to="/app/departamentos"
                                className="flex min-h-11 flex-col items-start justify-center rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                                <Building2
                                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                                    aria-hidden="true"
                                />
                                <span className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                                    Deptos
                                </span>
                            </Link>
                        )}
                        {canPermissionsShow && (
                            <Link
                                to="/app/permissoes"
                                className="flex min-h-11 flex-col items-start justify-center rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                                <ShieldCheck
                                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                                    aria-hidden="true"
                                />
                                <span className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                                    Permissões
                                </span>
                            </Link>
                        )}
                        {canUsersShow && (
                            <Link
                                to="/app/usuarios"
                                className="flex min-h-11 flex-col items-start justify-center rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                                <Users
                                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                                    aria-hidden="true"
                                />
                                <span className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                                    Usuários
                                </span>
                            </Link>
                        )}
                        <Link
                            to="/app/perfil"
                            className="flex min-h-11 flex-col items-start justify-center rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                            <UserCircle2
                                className="h-4 w-4 text-brand-700 dark:text-brand-400"
                                aria-hidden="true"
                            />
                            <span className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                                Meu perfil
                            </span>
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    );
}

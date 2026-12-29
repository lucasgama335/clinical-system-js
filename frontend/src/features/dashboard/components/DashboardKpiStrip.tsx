import { APP_ROUTES } from '@/app/router/routeMeta';
import type { AuthenticatedUser } from '@/features/auth/types';
import { Link } from 'react-router';

interface DashboardKpiStripProps {
    currentUser: AuthenticatedUser | undefined;
    canUsersShow: boolean;
    canDepartmentsShow: boolean;
    canPatientsShow: boolean;
    loadingUsers: boolean;
    usersError: boolean;
    totalUsers: number;
    loadingConfirmedCount: boolean;
    confirmedUsers: number;
    pendingUsers: number;
    sampledUsersCount: number;
    twoFactorActiveCount: number;
    twoFactorAdoptionPercent: number;
    loadingDepartments: boolean;
    departmentsError: boolean;
    totalDepartments: number;
    loadingPatients: boolean;
    patientsError: boolean;
    totalPatients: number;
    patientsVisibilityScope?: 'all' | 'scoped';
}

export function DashboardKpiStrip({
    currentUser,
    canUsersShow,
    canDepartmentsShow,
    canPatientsShow,
    loadingUsers,
    usersError,
    totalUsers,
    loadingConfirmedCount,
    confirmedUsers,
    pendingUsers,
    sampledUsersCount,
    twoFactorActiveCount,
    twoFactorAdoptionPercent,
    loadingDepartments,
    departmentsError,
    totalDepartments,
    loadingPatients,
    patientsError,
    totalPatients,
    patientsVisibilityScope,
}: DashboardKpiStripProps) {
    return (
        <section aria-label="Indicadores principais">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
                {/* KPI 1: Usuários ou status da própria conta */}
                <div className="p-5 sm:p-6">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {canUsersShow ? 'Usuários cadastrados' : 'Status da sua conta'}
                    </p>
                    {canUsersShow ? (
                        <>
                            <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                {loadingUsers || usersError ? '—' : totalUsers}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {usersError
                                    ? 'Não foi possível carregar'
                                    : loadingUsers || loadingConfirmedCount
                                      ? 'Carregando indicadores...'
                                      : `${confirmedUsers} confirmado${confirmedUsers === 1 ? '' : 's'} · ${pendingUsers} pendente${pendingUsers === 1 ? '' : 's'}`}
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="mt-2 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                                {currentUser?.isEmailConfirmed ? 'Verificada' : 'Pendente'}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                                {currentUser?.email || 'Conta corporativa'}
                            </p>
                        </>
                    )}
                </div>

                {/* KPI 2: Departamentos */}
                <div className="p-5 sm:p-6">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Departamentos
                    </p>
                    {canDepartmentsShow ? (
                        <>
                            <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                {loadingDepartments || departmentsError ? '—' : totalDepartments}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                {departmentsError
                                    ? 'Não foi possível carregar'
                                    : 'Agrupadores de permissão ativos'}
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

                {/* KPI 3: Pacientes cadastrados */}
                <div className="p-5 sm:p-6">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Pacientes cadastrados
                    </p>
                    {canPatientsShow ? (
                        <>
                            <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                                {loadingPatients || patientsError ? '—' : totalPatients}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                {patientsError
                                    ? 'Não foi possível carregar'
                                    : loadingPatients
                                      ? 'Carregando indicadores...'
                                      : patientsVisibilityScope === 'scoped'
                                        ? 'Pacientes acessíveis ao seu perfil'
                                        : 'Total de pacientes cadastrados'}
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

                {/* KPI 4: Adoção de 2FA */}
                <div className="p-5 sm:p-6">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {canUsersShow ? 'Adoção de 2FA' : 'Seu segundo fator (2FA)'}
                    </p>
                    {canUsersShow ? (
                        <>
                            <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tabular-nums text-brand-700 dark:text-brand-400">
                                {loadingUsers || usersError ? '—' : `${twoFactorAdoptionPercent}%`}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {usersError
                                    ? 'Não foi possível calcular'
                                    : loadingUsers
                                      ? 'Calculando...'
                                      : `${twoFactorActiveCount} de ${sampledUsersCount} conta${sampledUsersCount === 1 ? '' : 's'} protegida${twoFactorActiveCount === 1 ? '' : 's'}`}
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="mt-2 font-display text-xl font-bold text-brand-700 dark:text-brand-400">
                                {currentUser?.isTwoFactorEnabled ? 'Ativo' : 'Desativado'}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <Link
                                    to={APP_ROUTES.profile}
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
    );
}

import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import type { ApiDepartment } from '@/features/departments/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { formatDate } from '@/shared/utils/date';
import { Building2, Loader2, ShieldAlert, ShieldCheck, UserCircle2, Users } from 'lucide-react';
import { Link } from 'react-router';

interface DepartmentsOverviewCardProps {
    canDepartmentsShow: boolean;
    canDepartmentsUpdate: boolean;
    canPermissionsShow: boolean;
    canUsersShow: boolean;
    departments: readonly ApiDepartment[];
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
}

export function DepartmentsOverviewCard({
    canDepartmentsShow,
    canDepartmentsUpdate,
    canPermissionsShow,
    canUsersShow,
    departments,
    isLoading,
    isError,
    error,
    onRetry,
}: DepartmentsOverviewCardProps) {
    return (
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
                            to={APP_ROUTES.departments}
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
                ) : isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando departamentos...</span>
                    </div>
                ) : isError ? (
                    <div className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                        <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Não foi possível carregar os departamentos</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            {getApiErrorMessage(error)}
                        </p>
                        <Button variant="secondary" size="sm" onClick={onRetry}>
                            Tentar novamente
                        </Button>
                    </div>
                ) : departments.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        Nenhum departamento cadastrado.
                    </p>
                ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {departments.map((dept) => (
                            <li
                                key={dept.id}
                                className="flex items-center justify-between gap-3 py-3"
                            >
                                <div className="min-w-0">
                                    {canDepartmentsUpdate ? (
                                        <Link
                                            to={buildRoute('departmentEdit', {
                                                departmentId: dept.id,
                                            })}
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
                                    {formatDate(dept.createdAt)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {canDepartmentsShow && (
                    <Link
                        to={APP_ROUTES.departments}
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
                        to={APP_ROUTES.permissions}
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
                        to={APP_ROUTES.users}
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
                    to={APP_ROUTES.profile}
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
    );
}

import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import type { AuthenticatedUser } from '@/features/auth/types';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { TwoFactorStatusText } from '@/shared/components/ui/StatusIndicator';
import { ArrowRight, CheckCircle2, Clock, Loader2, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';

interface RecentUsersCardProps {
    canUsersShow: boolean;
    canManageUsers: boolean;
    users: readonly AuthenticatedUser[];
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
    currentUser: AuthenticatedUser | undefined;
    myPermissionCount: string;
}

export function RecentUsersCard({
    canUsersShow,
    canManageUsers,
    users,
    isLoading,
    isError,
    error,
    onRetry,
    currentUser,
    myPermissionCount,
}: RecentUsersCardProps) {
    if (!canUsersShow) {
        return (
            <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="space-y-4">
                    <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Segurança da sua conta
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Mantenha suas credenciais, segundo fator e sessões ativas sob controle.
                        </p>
                    </div>

                    <dl className="space-y-3 text-sm">
                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-slate-500 dark:text-slate-400">
                                E-mail corporativo
                            </dt>
                            <dd className="font-medium text-slate-900 dark:text-white truncate">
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
                            <dt className="text-slate-500 dark:text-slate-400">Escopo de acesso</dt>
                            <dd className="font-mono text-xs text-slate-800 dark:text-slate-200">
                                {myPermissionCount}
                            </dd>
                        </div>
                    </dl>

                    <div className="pt-3">
                        <Link to={APP_ROUTES.profile}>
                            <Button variant="secondary" size="sm">
                                Configurar segurança e perfil
                            </Button>
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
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
                        to={APP_ROUTES.users}
                        className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 whitespace-nowrap"
                    >
                        <span>Ver todos</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando contas recentes...</span>
                    </div>
                ) : isError ? (
                    <div className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/60 dark:bg-red-950/30">
                        <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Não foi possível carregar as contas recentes</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            {getApiErrorMessage(error)}
                        </p>
                        <Button variant="secondary" size="sm" onClick={onRetry}>
                            Tentar novamente
                        </Button>
                    </div>
                ) : users.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        Nenhum usuário cadastrado no sistema.
                    </p>
                ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {users.slice(0, 5).map((user) => {
                            const fullName = `${user.firstName} ${user.lastName}`.trim();
                            return (
                                <li
                                    key={user.id}
                                    className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <Avatar name={fullName} src={user.avatarUrl} size="sm" />
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                {canManageUsers ? (
                                                    <Link
                                                        to={buildRoute('userEdit', {
                                                            userId: user.id,
                                                        })}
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
                                        <TwoFactorStatusText enabled={user.isTwoFactorEnabled} />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}

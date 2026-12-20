import { Avatar } from '@/shared/components/ui/Avatar';
import { TwoFactorStatusText } from '@/shared/components/ui/StatusIndicator';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Ban,
    Building2,
    CheckCircle2,
    Clock,
    LogOut,
    Pencil,
    ShieldCheck,
    Trash2,
    UserCheck,
} from 'lucide-react';
import type { PendingUserAction } from '../hooks/useUsersPage';
import type { ApiUser, ApiUserDepartmentSummary, ApiUserListItem } from '../types';
import { formatUserFullName } from '../utils/userHelpers';

const MAX_VISIBLE_DEPARTMENTS = 2;

function formatLastLogin(iso: string | null): string {
    if (!iso) return 'Nunca acessou';
    return formatDateTime(iso);
}

function UserDepartmentsBadges({
    departments,
}: {
    departments: readonly ApiUserDepartmentSummary[];
}) {
    if (departments.length === 0) {
        return <span className="text-xs text-slate-400 dark:text-slate-500">Sem departamento</span>;
    }

    const visible = departments.slice(0, MAX_VISIBLE_DEPARTMENTS);
    const remaining = departments.slice(MAX_VISIBLE_DEPARTMENTS);

    return (
        <div className="flex flex-wrap items-center gap-1">
            {visible.map((dept) => (
                <span
                    key={dept.id}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                    <Building2
                        className="h-3 w-3 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="truncate max-w-36">{dept.name}</span>
                </span>
            ))}
            {remaining.length > 0 && (
                <span
                    title={remaining.map((dept) => dept.name).join(', ')}
                    className="inline-flex items-center rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-brand-700 dark:bg-brand-500/20 dark:text-brand-300"
                >
                    +{remaining.length}
                </span>
            )}
        </div>
    );
}

interface UserRowActionsProps {
    user: ApiUser;
    fullName: string;
    manageable: boolean;
    deletable: boolean;
    canEditOrViewAccess: boolean;
    canUpdate: boolean;
    canDelete: boolean;
    variant: 'desktop' | 'mobile';
    getDisabledActionTooltip: (target: ApiUser, action: 'delete' | 'manage') => string;
    onEdit: (userId: string) => void;
    onAction: (action: PendingUserAction) => void;
}
function UserRowActions({
    user,
    fullName,
    manageable,
    deletable,
    canEditOrViewAccess,
    canUpdate,
    canDelete,
    variant,
    getDisabledActionTooltip,
    onEdit,
    onAction,
}: UserRowActionsProps) {
    const isDesktop = variant === 'desktop';
    const baseSize = isDesktop ? 'min-h-9.5 min-w-9.5' : 'min-h-11 min-w-11';
    const neutralColor = isDesktop
        ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
    return (
        <div className={cn('flex items-center gap-1', isDesktop && 'justify-end')}>
            {canEditOrViewAccess && (
                <button
                    type="button"
                    onClick={() => onEdit(user.id)}
                    aria-label={`Gerenciar usuário ${fullName}`}
                    className={cn(
                        'flex items-center justify-center rounded-lg cursor-pointer',
                        baseSize,
                        neutralColor,
                    )}
                >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
            {canUpdate && (
                <>
                    <button
                        type="button"
                        disabled={!manageable}
                        onClick={() => onAction({ type: 'revoke-sessions', user })}
                        title={
                            isDesktop
                                ? manageable
                                    ? 'Encerrar todas as sessões ativas'
                                    : getDisabledActionTooltip(user, 'manage')
                                : undefined
                        }
                        aria-label={`Encerrar sessões de ${fullName}`}
                        className={cn(
                            'flex items-center justify-center rounded-lg disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer',
                            baseSize,
                            neutralColor,
                        )}
                    >
                        <LogOut className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        disabled={!manageable}
                        onClick={() => onAction({ type: 'toggle-status', user })}
                        title={
                            isDesktop
                                ? !manageable
                                    ? getDisabledActionTooltip(user, 'manage')
                                    : user.isActive
                                      ? 'Suspender conta'
                                      : 'Reativar conta'
                                : undefined
                        }
                        aria-label={
                            user.isActive
                                ? `Suspender usuário ${fullName}`
                                : `Reativar usuário ${fullName}`
                        }
                        className={cn(
                            'flex items-center justify-center rounded-lg disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer',
                            baseSize,
                            user.isActive
                                ? isDesktop
                                    ? 'text-slate-500 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-amber-950/40 dark:hover:text-amber-400'
                                    : 'text-slate-600 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-400'
                                : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40',
                        )}
                    >
                        {user.isActive ? (
                            <Ban className="h-4 w-4" aria-hidden="true" />
                        ) : (
                            <UserCheck className="h-4 w-4" aria-hidden="true" />
                        )}
                    </button>
                </>
            )}
            {canDelete && (
                <button
                    type="button"
                    disabled={!deletable}
                    onClick={() => onAction({ type: 'delete', user })}
                    title={
                        isDesktop && !deletable
                            ? getDisabledActionTooltip(user, 'delete')
                            : undefined
                    }
                    aria-label={`Excluir usuário ${fullName}`}
                    className={cn(
                        'flex items-center justify-center rounded-lg disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer',
                        baseSize,
                        isDesktop
                            ? 'text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400'
                            : 'text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400',
                    )}
                >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}
interface UsersTableProps {
    users: readonly ApiUserListItem[];
    hasRowActions: boolean;
    canEditOrViewAccess: boolean;
    canUpdate: boolean;
    canDelete: boolean;
    canDeleteTarget: (target: ApiUser) => boolean;
    canManageTargetAccount: (target: ApiUser) => boolean;
    getDisabledActionTooltip: (target: ApiUser, action: 'delete' | 'manage') => string;
    onEdit: (userId: string) => void;
    onAction: (action: PendingUserAction) => void;
}
export function UsersTable({
    users,
    hasRowActions,
    canEditOrViewAccess,
    canUpdate,
    canDelete,
    canDeleteTarget,
    canManageTargetAccount,
    getDisabledActionTooltip,
    onEdit,
    onAction,
}: UsersTableProps) {
    return (
        <>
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
                                Departamentos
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
                                            <Avatar
                                                name={fullName}
                                                src={user.avatarUrl}
                                                size="md"
                                            />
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
                                    <td className="px-4 py-3.5 align-middle">
                                        <UserDepartmentsBadges departments={user.departments} />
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
                                        <TwoFactorStatusText enabled={user.isTwoFactorEnabled} />
                                    </td>
                                    <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                        {formatLastLogin(user.lastLoginAt)}
                                    </td>
                                    {hasRowActions && (
                                        <td className="px-4 py-3.5 align-middle">
                                            <UserRowActions
                                                user={user}
                                                fullName={fullName}
                                                manageable={manageable}
                                                deletable={deletable}
                                                canEditOrViewAccess={canEditOrViewAccess}
                                                canUpdate={canUpdate}
                                                canDelete={canDelete}
                                                variant="desktop"
                                                getDisabledActionTooltip={getDisabledActionTooltip}
                                                onEdit={onEdit}
                                                onAction={onAction}
                                            />
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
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
                                <Avatar name={fullName} src={user.avatarUrl} size="md" />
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
                            <div className="mt-3">
                                <UserDepartmentsBadges departments={user.departments} />
                            </div>
                            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                                {user.isEmailConfirmed ? (
                                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                                    <UserRowActions
                                        user={user}
                                        fullName={fullName}
                                        manageable={manageable}
                                        deletable={deletable}
                                        canEditOrViewAccess={canEditOrViewAccess}
                                        canUpdate={canUpdate}
                                        canDelete={canDelete}
                                        variant="mobile"
                                        getDisabledActionTooltip={getDisabledActionTooltip}
                                        onEdit={onEdit}
                                        onAction={onAction}
                                    />
                                )}
                            </div>
                        </article>
                    );
                })}
            </div>
        </>
    );
}

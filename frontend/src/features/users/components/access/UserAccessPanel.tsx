import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { Loader2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useUserAccess } from '@/features/users/api/usersQueries';
import { UserDepartmentsCard } from './UserDepartmentsCard';
import { UserPermissionOverridesCard } from './UserPermissionOverridesCard';

interface UserAccessPanelProps {
    userId: string;
}

export function UserAccessPanel({ userId }: UserAccessPanelProps) {
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can(PERMISSIONS.ALL));
    const canViewAccess = can(PERMISSIONS.USER_ACCESS_SHOW);
    const canViewDepartments = can(PERMISSIONS.DEPARTMENTS_SHOW);
    const canViewPermissions = can(PERMISSIONS.PERMISSIONS_SHOW);

    const {
        data: access,
        isLoading: loadingAccess,
        isError: accessError,
        error: accessErrorObj,
        refetch,
    } = useUserAccess(userId, canViewAccess);

    if (!canViewAccess) return null;

    if (loadingAccess) {
        return (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando departamentos e permissões do usuário...</span>
                </div>
            </section>
        );
    }

    if (accessError || !access) {
        return (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Não foi possível carregar o controle de acessos</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                    {getApiErrorMessage(accessErrorObj)}
                </p>
                <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    Tentar novamente
                </Button>
            </section>
        );
    }

    const isSelf = currentUser?.id === userId;
    const isTargetSuperAdmin = Boolean(access.isSuperUser);
    const canManageTarget =
        can(PERMISSIONS.USER_ACCESS_MANAGE) &&
        (!isSelf || isActorSuperAdmin) &&
        (!isTargetSuperAdmin || isActorSuperAdmin);

    const restrictionReason = !can(PERMISSIONS.USER_ACCESS_MANAGE)
        ? isTargetSuperAdmin
            ? 'Visualização somente leitura. Você precisa da permissão user-access:manage para alterar os departamentos vinculados.'
            : 'Visualização somente leitura. Você precisa da permissão user-access:manage para alterar vínculos e exceções.'
        : isSelf && !isActorSuperAdmin
          ? 'Por segurança, você não pode alterar seus próprios departamentos ou permissões.'
          : isTargetSuperAdmin && !isActorSuperAdmin
            ? 'Apenas Super Administradores podem alterar os acessos de outro Super Admin.'
            : null;

    return (
        <div className="space-y-6">
            {isTargetSuperAdmin && (
                <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-3 text-xs text-brand-900 dark:border-brand-800/70 dark:bg-brand-950/40 dark:text-brand-200">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                        Esta conta possui privilégio de <strong>Super Administrador (*)</strong> e
                        tem acesso irrestrito a todas as rotas, independentemente de departamentos
                        ou bloqueios individuais. Por isso, o controle de permissões individuais não
                        se aplica a este perfil.
                    </span>
                </div>
            )}

            {restrictionReason && (
                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Lock className="h-4 w-4 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                    <span>{restrictionReason}</span>
                </div>
            )}

            <UserDepartmentsCard
                userId={userId}
                assignedDepartments={access.departments}
                canManageTarget={canManageTarget}
                canViewDepartments={canViewDepartments}
            />

            {!isTargetSuperAdmin && (
                <UserPermissionOverridesCard
                    userId={userId}
                    access={access}
                    canManageTarget={canManageTarget}
                    canViewPermissions={canViewPermissions}
                    isTargetSuperAdmin={isTargetSuperAdmin}
                    can={can}
                />
            )}
        </div>
    );
}

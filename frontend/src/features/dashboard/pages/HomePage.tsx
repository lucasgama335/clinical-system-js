import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useDepartmentsList } from '@/features/departments/api/departmentsQueries';
import { usePermissionsList } from '@/features/permissions/api/permissionsQueries';
import { useUsersList } from '@/features/users/api/usersQueries';
import { Button } from '@/shared/components/ui/Button';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { DashboardKpiStrip } from '../components/DashboardKpiStrip';
import { DepartmentsOverviewCard } from '../components/DepartmentsOverviewCard';
import { RecentUsersCard } from '../components/RecentUsersCard';

export function HomePage() {
    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canUsersShow = can(PERMISSIONS.USERS_SHOW);
    const canUsersCreate = can(PERMISSIONS.USERS_CREATE);
    const canManageUsers = can(PERMISSIONS.USERS_UPDATE) || can(PERMISSIONS.USER_ACCESS_SHOW);
    const canDepartmentsShow = can(PERMISSIONS.DEPARTMENTS_SHOW);
    const canDepartmentsCreate = can(PERMISSIONS.DEPARTMENTS_CREATE);
    const canDepartmentsUpdate = can(PERMISSIONS.DEPARTMENTS_UPDATE);
    const canPermissionsShow = can(PERMISSIONS.PERMISSIONS_SHOW);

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

            <DashboardKpiStrip
                currentUser={currentUser}
                canUsersShow={canUsersShow}
                canDepartmentsShow={canDepartmentsShow}
                canPermissionsShow={canPermissionsShow}
                loadingUsers={recentUsersQuery.isLoading}
                usersError={recentUsersQuery.isError}
                totalUsers={totalUsers}
                loadingConfirmedCount={confirmedUsersCountQuery.isLoading}
                confirmedUsers={confirmedUsers}
                pendingUsers={pendingUsers}
                sampledUsersCount={sampledUsers.length}
                twoFactorActiveCount={twoFactorActiveCount}
                twoFactorAdoptionPercent={twoFactorAdoptionPercent}
                loadingDepartments={departmentsQuery.isLoading}
                departmentsError={departmentsQuery.isError}
                totalDepartments={totalDepartments}
                loadingPermissions={permissionsQuery.isLoading}
                permissionsError={permissionsQuery.isError}
                totalPermissions={totalPermissions}
                loadingMyPermissions={loadingMyPermissions}
                myPermissionCount={myPermissionCount}
            />

            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
                <RecentUsersCard
                    canUsersShow={canUsersShow}
                    canManageUsers={canManageUsers}
                    users={sampledUsers}
                    isLoading={recentUsersQuery.isLoading}
                    isError={recentUsersQuery.isError}
                    error={recentUsersQuery.error}
                    onRetry={() => void recentUsersQuery.refetch()}
                    currentUser={currentUser}
                    myPermissionCount={myPermissionCount}
                />

                <DepartmentsOverviewCard
                    canDepartmentsShow={canDepartmentsShow}
                    canDepartmentsUpdate={canDepartmentsUpdate}
                    canPermissionsShow={canPermissionsShow}
                    canUsersShow={canUsersShow}
                    departments={recentDepartments}
                    isLoading={departmentsQuery.isLoading}
                    isError={departmentsQuery.isError}
                    error={departmentsQuery.error}
                    onRetry={() => void departmentsQuery.refetch()}
                />
            </section>
        </div>
    );
}

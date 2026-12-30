import { MobileInstallAppCard } from '@/app/layout/MobileInstallAppCard';
import { APP_ROUTES } from '@/app/router/routeMeta';
import { useAppointmentsSummary } from '@/features/appointments/api/appointmentsApi';
import { getTodayIsoDate } from '@/features/appointments/utils/scheduleUtils';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useDepartmentsList } from '@/features/departments/api/departmentsQueries';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import { useUsersList } from '@/features/users/api/usersQueries';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { CalendarDays, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { BirthdaysCard } from '../components/BirthdaysCard';
import { DashboardKpiStrip } from '../components/DashboardKpiStrip';
import { DashboardViewSwitcher } from '../components/DashboardViewSwitcher';
import { DepartmentsOverviewCard } from '../components/DepartmentsOverviewCard';
import { RecentUsersCard } from '../components/RecentUsersCard';
import { WelcomeHeroCard } from '../components/welcome-card/WelcomeHeroCard';
import { WhatsAppConnectionAlert } from '../components/WhatsAppConnectionAlert';

export function AdminDashboardPage() {
    const { data: currentUser } = useCurrentUser();
    const {
        data: myPermissions,
        isLoading: loadingMyPermissions,
        can,
        canAny,
    } = useMyPermissions();
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useAppStore((s) => s.seasonalPreviewOverride);
    const reducedMotion = useAppStore((s) => s.reducedMotion);

    const canUsersShow = can(PERMISSIONS.USERS_SHOW);
    const canUsersCreate = can(PERMISSIONS.USERS_CREATE);
    const canManageUsers = can(PERMISSIONS.USERS_UPDATE) || can(PERMISSIONS.USER_ACCESS_SHOW);
    const canDepartmentsShow = can(PERMISSIONS.DEPARTMENTS_SHOW);
    const canDepartmentsCreate = can(PERMISSIONS.DEPARTMENTS_CREATE);
    const canDepartmentsUpdate = can(PERMISSIONS.DEPARTMENTS_UPDATE);
    const canPermissionsShow = can(PERMISSIONS.PERMISSIONS_SHOW);
    const canPatientsShow =
        can(PERMISSIONS.PATIENTS_SHOW) || can(PERMISSIONS.PATIENTS_SHOW_ALL);
    const canViewSchedule = canAny([
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_SHOW_ALL,
    ]);

    const todayIso = getTodayIsoDate();

    const todaySummaryQuery = useAppointmentsSummary(
        {
            startDate: todayIso,
            endDate: todayIso,
            calendarStartDate: todayIso,
            calendarEndDate: todayIso,
            selectedDate: todayIso,
            professionalId: currentUser?.id,
        },
        !loadingMyPermissions && canViewSchedule && Boolean(currentUser?.id),
    );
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
    const patientsQuery = usePatientsList(
        { page: 1, limit: 1 },
        !loadingMyPermissions && canPatientsShow,
    );

    const firstName = currentUser?.firstName || '';
    const todayAppointmentsCount = todaySummaryQuery.data?.dailySummary.totalActive ?? 0;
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
    const totalPatients = patientsQuery.data?.meta.total ?? 0;
    const patientsVisibilityScope = patientsQuery.data?.meta.visibilityScope;
    const myPermissionCount = myPermissions?.isSuperUser
        ? 'Acesso total (*)'
        : `${myPermissions?.permissions.length ?? 0} permissões ativas`;

    const heroActions =
        canViewSchedule || canUsersCreate || canDepartmentsCreate ? (
            <>
                {canViewSchedule && (
                    <Link
                        to={APP_ROUTES.appointments}
                        className={buttonVariants({
                            variant: 'primary',
                            size: 'md',
                        })}
                    >
                        <CalendarDays className="h-4 w-4" aria-hidden="true" />
                        <span>Abrir agenda de hoje</span>
                    </Link>
                )}
                {canUsersCreate ? (
                    <Link
                        to={APP_ROUTES.usersNew}
                        className={buttonVariants({
                            variant: canViewSchedule ? 'secondary' : 'primary',
                            size: 'md',
                        })}
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Novo usuário</span>
                    </Link>
                ) : canDepartmentsCreate ? (
                    <Link
                        to={APP_ROUTES.departmentsNew}
                        className={buttonVariants({
                            variant: canViewSchedule ? 'secondary' : 'primary',
                            size: 'md',
                        })}
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Novo departamento</span>
                    </Link>
                ) : null}
            </>
        ) : undefined;

    return (
        <div className="space-y-6">
            <DashboardViewSwitcher current="administrative" />
            <MobileInstallAppCard />
            <WhatsAppConnectionAlert />
            <WelcomeHeroCard
                userName={firstName}
                todayCount={todayAppointmentsCount}
                seasonalEnabled={seasonalEffectsEnabled}
                seasonalOverride={seasonalPreviewOverride}
                reducedMotion={reducedMotion}
                actions={heroActions}
            />
            <DashboardKpiStrip
                currentUser={currentUser}
                canUsersShow={canUsersShow}
                canDepartmentsShow={canDepartmentsShow}
                canPatientsShow={canPatientsShow}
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
                loadingPatients={patientsQuery.isLoading}
                patientsError={patientsQuery.isError}
                totalPatients={totalPatients}
                patientsVisibilityScope={patientsVisibilityScope}
            />
            <BirthdaysCard />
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

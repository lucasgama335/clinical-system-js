import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { Navigate } from 'react-router';

export function DashboardEntryPage() {
    const { data: currentUser, isLoading: loadingUser } = useCurrentUser();
    const { can, isLoading: loadingPermissions } = useMyPermissions();

    if (loadingUser || loadingPermissions) {
        return <FullScreenSpinner />;
    }

    const preferAdministrative =
        currentUser?.defaultDashboard === 'administrative' && can(PERMISSIONS.DASHBOARD_ADMIN);

    return (
        <Navigate
            to={preferAdministrative ? APP_ROUTES.dashboardAdmin : APP_ROUTES.dashboardProfessional}
            replace
        />
    );
}

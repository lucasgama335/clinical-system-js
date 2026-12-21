import { APP_ROUTES } from '@/app/router/routeMeta';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import { Navigate } from 'react-router';

export function RootEntry() {
    const status = useAuthStore((s) => s.status);

    if (status === 'loading') return <FullScreenSpinner />;

    return (
        <Navigate
            to={status === 'authenticated' ? APP_ROUTES.home : APP_ROUTES.login}
            replace
        />
    );
}
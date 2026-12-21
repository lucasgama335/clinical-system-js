import { APP_ROUTES } from '@/app/router/routeMeta';
import { clearAvatarObjectUrlCache } from '@/features/uploads/utils/avatarObjectUrlCache';
import { queryClient } from '@/shared/api/queryClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

export function SessionCacheSynchronizer() {
    const status = useAuthStore((s) => s.status);

    useEffect(() => {
        if (status === 'unauthenticated') {
            clearAvatarObjectUrlCache();
            queryClient.clear();
        }
    }, [status]);

    return null;
}

export function SessionCrossTabRedirector() {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();
    const navigate = useNavigate();
    const prevStatusRef = useRef(status);

    useEffect(() => {
        const wasAuthenticated = prevStatusRef.current === 'authenticated';
        prevStatusRef.current = status;

        if (wasAuthenticated && status === 'unauthenticated') {
            const isInsideApp =
                location.pathname === APP_ROUTES.home ||
                location.pathname.startsWith(`${APP_ROUTES.home}/`);
            if (isInsideApp) {
                navigate(APP_ROUTES.login, { replace: true, state: { from: location } });
            }
        }
    }, [status, location, navigate]);

    return null;
}

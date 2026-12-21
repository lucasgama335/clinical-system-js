import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyConsents } from '@/features/consents/api/consentsQueries';
import { getApiErrorStatus } from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

export function ProtectedRoute({ children }: { children: ReactNode }) {
    const status = useAuthStore((s) => s.status);
    const location = useLocation();
    const { data: currentUser, isLoading, isError, error } = useCurrentUser();
    const {
        data: myConsents,
        isLoading: isLoadingConsents,
        isError: isConsentsError,
        error: consentsError,
    } = useMyConsents(Boolean(currentUser?.isEmailConfirmed));

    if (status === 'loading') return <FullScreenSpinner />;
    if (status === 'unauthenticated') {
        return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
    }
    if (isLoading) return <FullScreenSpinner />;
    if (isError || !currentUser) {
        const httpStatus = getApiErrorStatus(error);
        if (httpStatus === 401) {
            return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
        }
        return <Navigate to={buildRoute('errorPage', { code: '503' })} replace />;
    }
    if (!currentUser.isEmailConfirmed) {
        return <Navigate to={APP_ROUTES.confirmEmail} replace />;
    }
    if (isLoadingConsents) return <FullScreenSpinner />;
    if (isConsentsError || !myConsents) {
        const httpStatus = getApiErrorStatus(consentsError);
        if (httpStatus === 401) {
            return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
        }
        return <Navigate to={buildRoute('errorPage', { code: '503' })} replace />;
    }
    if (!myConsents.isCompliant) {
        return <Navigate to={APP_ROUTES.acceptConsents} replace />;
    }

    return <>{children}</>;
}
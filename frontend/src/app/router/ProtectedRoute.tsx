import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyConsents } from '@/features/consents/api/consentsQueries';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import axios from 'axios';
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
        return <Navigate to="/login" replace state={{ from: location }} />;
    }
    if (isLoading) return <FullScreenSpinner />;
    if (isError || !currentUser) {
        const httpStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (httpStatus === 401) {
            return <Navigate to="/login" replace state={{ from: location }} />;
        }
        return <Navigate to="/erro/503" replace />;
    }
    if (!currentUser.isEmailConfirmed) {
        return <Navigate to="/confirmar-email" replace />;
    }
    if (isLoadingConsents) return <FullScreenSpinner />;
    if (isConsentsError || !myConsents) {
        const httpStatus = axios.isAxiosError(consentsError)
            ? consentsError.response?.status
            : undefined;
        if (httpStatus === 401) {
            return <Navigate to="/login" replace state={{ from: location }} />;
        }
        return <Navigate to="/erro/503" replace />;
    }
    if (!myConsents.isCompliant) {
        return <Navigate to="/aceitar-termos" replace />;
    }

    return <>{children}</>;
}
import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyConsents } from '@/features/consents/api/consentsQueries';
import { useMyNotices } from '@/features/notices/api/noticesQueries';
import { BlockingNoticeScreen } from '@/features/notices/components/BlockingNoticeScreen';
import { splitUserNotices } from '@/features/notices/utils/notices';
import {
    BLOCKING_NOTICE_PENDING_EVENT,
    CONSENTS_COMPLIANCE_REQUIRED_EVENT,
    getApiErrorStatus,
} from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { useAuthStore } from '@/shared/stores/authStore';
import { useEffect, type ReactNode } from 'react';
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
        refetch: refetchConsents,
    } = useMyConsents(Boolean(currentUser?.isEmailConfirmed));
    const {
        data: myNotices,
        isLoading: isLoadingNotices,
        isError: isNoticesError,
        error: noticesError,
        refetch: refetchNotices,
    } = useMyNotices(myConsents?.isCompliant === true);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleConsentsComplianceRequired = () => {
            void refetchConsents();
        };

        window.addEventListener(
            CONSENTS_COMPLIANCE_REQUIRED_EVENT,
            handleConsentsComplianceRequired,
        );
        return () => {
            window.removeEventListener(
                CONSENTS_COMPLIANCE_REQUIRED_EVENT,
                handleConsentsComplianceRequired,
            );
        };
    }, [refetchConsents]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleBlockingNoticePending = () => {
            void refetchNotices();
        };

        window.addEventListener(BLOCKING_NOTICE_PENDING_EVENT, handleBlockingNoticePending);
        return () => {
            window.removeEventListener(BLOCKING_NOTICE_PENDING_EVENT, handleBlockingNoticePending);
        };
    }, [refetchNotices]);

    if (status === 'loading') return <FullScreenSpinner />;
    if (status === 'unauthenticated') {
        return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
    }
    if (isLoading) return <FullScreenSpinner />;
    if (isError && getApiErrorStatus(error) === 401) {
        return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
    }
    if (!currentUser) {
        return <Navigate to={buildRoute('errorPage', { code: '503' })} replace />;
    }
    if (!currentUser.isEmailConfirmed) {
        return <Navigate to={APP_ROUTES.confirmEmail} replace />;
    }
    if (isLoadingConsents) return <FullScreenSpinner />;
    if (isConsentsError && getApiErrorStatus(consentsError) === 401) {
        return <Navigate to={APP_ROUTES.login} replace state={{ from: location }} />;
    }
    if (!myConsents) {
        return <Navigate to={buildRoute('errorPage', { code: '503' })} replace />;
    }
    if (!myConsents.isCompliant) {
        return <Navigate to={APP_ROUTES.acceptConsents} replace />;
    }
    if (isLoadingNotices) return <FullScreenSpinner />;
    if (isNoticesError && getApiErrorStatus(noticesError) === 401) {
        return <Navigate to={APP_ROUTES.login} replace />;
    }
    if (!myNotices) {
        return <Navigate to={buildRoute('errorPage', { code: '503' })} replace />;
    }
    const pendingBlockingNotice = splitUserNotices(myNotices).pendingBlocking[0];
    if (pendingBlockingNotice) {
        return <BlockingNoticeScreen notice={pendingBlockingNotice} />;
    }

    return <>{children}</>;
}

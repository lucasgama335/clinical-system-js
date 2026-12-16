import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorStatus } from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import type { PermissionCode } from '@/shared/constants/permissions';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';

interface PermissionRouteProps {
    requiredPermissions: readonly PermissionCode[];
    mode?: 'all' | 'any';
    redirectTo?: string;
    children: ReactNode;
}

export function PermissionRoute({
    requiredPermissions,
    mode = 'all',
    redirectTo = '/erro/403',
    children,
}: PermissionRouteProps) {
    const { isLoading, isError, error, can } = useMyPermissions();

    if (isLoading) return <FullScreenSpinner />;

    if (isError) {
        const status = getApiErrorStatus(error);
        if (status === 403) {
            return <Navigate to={redirectTo} replace />;
        }
        if (status === 401) {
            return <Navigate to="/login" replace />;
        }
        return <Navigate to="/erro/503" replace />;
    }

    const hasAccess =
        mode === 'any'
            ? requiredPermissions.some((perm) => can(perm))
            : requiredPermissions.every((perm) => can(perm));

    if (!hasAccess) {
        return <Navigate to={redirectTo} replace />;
    }

    return <>{children}</>;
}
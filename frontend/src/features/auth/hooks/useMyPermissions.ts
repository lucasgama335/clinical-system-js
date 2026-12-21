import { useMyConsents } from '@/features/consents/api/consentsQueries';
import type { PermissionCode } from '@/shared/constants/permissions';
import { useAuthStore } from '@/shared/stores/authStore';
import { useQuery } from '@tanstack/react-query';
import { authKeys } from '../api/authKeys';
import { fetchMyPermissions, useCurrentUser } from '../api/authQueries';
import type { UserPermissionsResponse } from '../types';

export function useMyPermissions() {
    const status = useAuthStore((s) => s.status);
    const { data: currentUser } = useCurrentUser();
    const { data: myConsents, isLoading: isLoadingConsents } = useMyConsents(
        Boolean(currentUser?.isEmailConfirmed),
    );

    const permissionsEnabled =
        status === 'authenticated' &&
        currentUser?.isEmailConfirmed === true &&
        myConsents?.isCompliant === true;

    const query = useQuery<UserPermissionsResponse>({
        queryKey: authKeys.permissions(),
        queryFn: fetchMyPermissions,
        enabled: permissionsEnabled,
        staleTime: 60 * 1000,
    });

    const can = (permissionCode: PermissionCode | (string & {})): boolean => {
        if (!query.data) return false;
        return (
            query.data.isSuperUser ||
            query.data.permissions.includes('*') ||
            query.data.permissions.includes(permissionCode)
        );
    };

    const canAll = (codes: readonly (PermissionCode | (string & {}))[]): boolean =>
        codes.every((code) => can(code));
    const canAny = (codes: readonly (PermissionCode | (string & {}))[]): boolean =>
        codes.some((code) => can(code));

    return {
        ...query,
        isLoading: query.isLoading || (permissionsEnabled && isLoadingConsents),
        can,
        canAll,
        canAny,
    };
}

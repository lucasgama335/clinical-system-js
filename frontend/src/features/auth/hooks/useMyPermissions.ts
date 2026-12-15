import { useMyConsents } from '@/features/consents/api/consentsQueries';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useQuery } from '@tanstack/react-query';
import { authKeys } from '../api/authKeys';
import { useCurrentUser } from '../api/authQueries';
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

    const query = useQuery({
        queryKey: authKeys.permissions(),
        queryFn: async () => {
            const { data } = await apiClient.get<UserPermissionsResponse>('/users/me/permission');
            return data;
        },
        enabled: permissionsEnabled,
        staleTime: 60 * 1000,
    });

    const can = (permissionCode: string): boolean => {
        if (!query.data) return false;
        return (
            query.data.isSuperUser ||
            query.data.permissions.includes('*') ||
            query.data.permissions.includes(permissionCode)
        );
    };

    const canAll = (codes: string[]): boolean => codes.every((code) => can(code));
    const canAny = (codes: string[]): boolean => codes.some((code) => can(code));

    return {
        ...query,
        isLoading: query.isLoading || (permissionsEnabled && isLoadingConsents),
        can,
        canAll,
        canAny,
    };
}
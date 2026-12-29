import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useMemo } from 'react';
import { useClinicalServiceOptions } from '../api/financialApi';

export interface UseClinicalServiceSelectionOptionsParams {
    forProfessionalId?: string;
    forDepartmentId?: string;
    limit?: number;
    enabled?: boolean;
}

export function useClinicalServiceSelectionOptions({
    forProfessionalId,
    forDepartmentId,
    limit = 200,
    enabled = true,
}: UseClinicalServiceSelectionOptionsParams = {}) {
    const { can } = useMyPermissions();
    const canSeeAllCatalogServices = can(PERMISSIONS.SERVICES_SHOW_ALL);

    const query = useClinicalServiceOptions(
        {
            page: 1,
            limit,
            ...(canSeeAllCatalogServices
                ? {}
                : {
                      forProfessionalId: forProfessionalId || undefined,
                      forDepartmentId: forDepartmentId || undefined,
                  }),
        },
        enabled,
    );

    const services = useMemo(() => query.data?.services ?? [], [query.data?.services]);

    return {
        ...query,
        services,
        isLoading: query.isLoading,
        canSeeAllCatalogServices,
    };
}

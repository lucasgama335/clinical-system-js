import { authKeys } from '@/features/auth/api/authKeys';
import { authenticatedUserSchema } from '@/features/auth/schemas/authResponseSchemas';
import type { DefaultDashboard } from '@/features/auth/types';
import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dashboardBirthdaysResponseSchema } from '../schemas/dashboardResponseSchemas';
import { dashboardKeys } from './dashboardKeys';

export function useDashboardBirthdays(enabled = true) {
    const status = useAuthStore((s) => s.status);

    return useQuery({
        queryKey: dashboardKeys.birthdays(),
        queryFn: async () => {
            const { data } = await apiClient.get<unknown>('/dashboard/birthdays');
            return dashboardBirthdaysResponseSchema.parse(data);
        },
        enabled: status === 'authenticated' && enabled,
        staleTime: 5 * 60 * 1000,
    });
}

export function useUpdateDefaultDashboard() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (defaultDashboard: DefaultDashboard) => {
            const { data } = await apiClient.patch<unknown>('/users/me', { defaultDashboard });
            return authenticatedUserSchema.parse(data);
        },
        onSuccess: (user) => {
            queryClient.setQueryData(authKeys.me(), user);
        },
    });
}

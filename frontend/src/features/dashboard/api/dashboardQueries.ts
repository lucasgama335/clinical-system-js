import { apiClient } from '@/shared/api/httpClient';
import { useAuthStore } from '@/shared/stores/authStore';
import { useQuery } from '@tanstack/react-query';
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

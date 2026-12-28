import { getApiErrorStatus, registerSessionCacheReset } from '@/shared/api/httpClient';
import { QueryClient } from '@tanstack/react-query';

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
    const status = getApiErrorStatus(error);
    if (status !== undefined && status >= 400 && status < 500) {
        return false;
    }
    return failureCount < 2;
}

export function createAppQueryClient(): QueryClient {
    return new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 30_000,
                refetchOnWindowFocus: false,
                retry: shouldRetryQuery,
            },
        },
    });
}

export const queryClient = createAppQueryClient();
registerSessionCacheReset(() => queryClient.clear());

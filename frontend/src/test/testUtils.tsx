import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { DEFAULT_PRIMARY_COLOR } from '@/shared/utils/themeColor';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

export function createTestQueryClient(): QueryClient {
    return new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: 0, staleTime: 0 },
            mutations: { retry: false },
        },
    });
}

interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
    route?: string;
    queryClient?: QueryClient;
}

export function renderWithProviders(
    ui: ReactElement,
    { route = '/', queryClient, ...options }: RenderWithProvidersOptions = {},
) {
    const client = queryClient ?? createTestQueryClient();

    function Wrapper({ children }: { children: ReactNode }) {
        return (
            <QueryClientProvider client={client}>
                <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
            </QueryClientProvider>
        );
    }

    return {
        queryClient: client,
        ...render(ui, { wrapper: Wrapper, ...options }),
    };
}

/**
 * Devolve os stores globais ao estado inicial entre testes.
 */
export function resetGlobalStores(): void {
    useAuthStore.setState({ accessToken: null, status: 'loading' });
    useAppStore.setState({
        theme: 'light',
        primaryColor: DEFAULT_PRIMARY_COLOR,
        reducedMotion: false,
        seasonalEffectsEnabled: true,
        seasonalPreviewOverride: 'auto',
        sidebarCollapsed: false,
        sidebarVariant: 'floating',
        sidebarColorScheme: 'primary',
        toasts: [],
    });
}

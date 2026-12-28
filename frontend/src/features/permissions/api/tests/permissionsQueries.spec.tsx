import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionKeys } from '../permissionKeys';
import { usePermissionCatalog } from '../permissionsQueries';

const server = setupServer();

const CATALOG_RESPONSE = {
    permissions: [
        {
            id: 'perm-1',
            code: 'users:show',
            description: 'Visualizar usuários',
            createdAt: '2026-01-01T10:00:00.000Z',
            updatedAt: '2026-01-01T10:00:00.000Z',
        },
    ],
    meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
    resources: [{ resource: 'users', total: 1 }],
};

function createWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
        },
    });

    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    return { queryClient, wrapper: Wrapper };
}

describe('[INTEGRATION TEST]: Hook usePermissionCatalog', () => {
    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
    });

    beforeEach(() => {
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
    });

    afterEach(() => {
        server.resetHandlers();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
        vi.restoreAllMocks();
    });

    afterAll(() => {
        server.close();
    });

    it('busca a primeira página com limite padrão 25 e valida a resposta', async () => {
        let capturedUrl = '';
        server.use(
            http.get('*/permissions/catalog', ({ request }) => {
                capturedUrl = request.url;
                return HttpResponse.json(CATALOG_RESPONSE);
            }),
        );
        const { queryClient, wrapper } = createWrapper();

        const { result } = renderHook(() => usePermissionCatalog(), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        const url = new URL(capturedUrl);
        expect(url.pathname).toBe('/api/permissions/catalog');
        expect(url.searchParams.get('page')).toBe('1');
        expect(url.searchParams.get('limit')).toBe('25');
        expect(url.searchParams.has('search')).toBe(false);
        expect(url.searchParams.has('resource')).toBe(false);
        expect(result.current.data).toEqual(CATALOG_RESPONSE);
        expect(
            queryClient.getQueryData(
                permissionKeys.catalog({ page: 1, limit: 25, search: '', resource: '' }),
            ),
        ).toEqual(CATALOG_RESPONSE);
    });

    it('envia paginação, busca e recurso informados', async () => {
        let capturedUrl = '';
        server.use(
            http.get('*/permissions/catalog', ({ request }) => {
                capturedUrl = request.url;
                return HttpResponse.json(CATALOG_RESPONSE);
            }),
        );
        const { wrapper } = createWrapper();

        const { result } = renderHook(
            () =>
                usePermissionCatalog({
                    page: 2,
                    limit: 50,
                    search: '  financeiro  ',
                    resource: 'financial',
                }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        const url = new URL(capturedUrl);
        expect(url.searchParams.get('page')).toBe('2');
        expect(url.searchParams.get('limit')).toBe('50');
        expect(url.searchParams.get('search')).toBe('financeiro');
        expect(url.searchParams.get('resource')).toBe('financial');
    });

    it('não busca quando desabilitado', async () => {
        const handler = vi.fn(() => HttpResponse.json(CATALOG_RESPONSE));
        server.use(http.get('*/permissions/catalog', handler));
        const { wrapper } = createWrapper();

        const { result } = renderHook(() => usePermissionCatalog({}, false), { wrapper });

        await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
        expect(handler).not.toHaveBeenCalled();
    });

    it('entra em erro quando a resposta não segue o contrato', async () => {
        server.use(
            http.get('*/permissions/catalog', () =>
                HttpResponse.json({ permissions: [], meta: { page: 1 } }),
            ),
        );
        const { wrapper } = createWrapper();

        const { result } = renderHook(() => usePermissionCatalog(), { wrapper });

        await waitFor(() => expect(result.current.isError).toBe(true));
    });
});

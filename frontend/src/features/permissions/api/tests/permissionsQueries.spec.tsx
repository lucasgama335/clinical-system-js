import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionKeys } from '../permissionKeys';
import {
    useCreatePermissionTemplate,
    usePermissionCatalog,
    usePermissionTemplates,
} from '../permissionsQueries';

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

    it('lista modelos de permissões com busca e paginação', async () => {
        let capturedUrl = '';
        const response = {
            templates: [
                {
                    id: 'tpl-1',
                    name: 'Recepção',
                    description: 'Modelo',
                    permissionCount: 3,
                    createdAt: '2026-01-01T10:00:00.000Z',
                    updatedAt: '2026-01-01T10:00:00.000Z',
                },
            ],
            meta: { page: 2, limit: 10, total: 1, totalPages: 1 },
        };
        server.use(
            http.get('*/permissions/templates', ({ request }) => {
                capturedUrl = request.url;
                return HttpResponse.json(response);
            }),
        );
        const { wrapper } = createWrapper();

        const { result } = renderHook(
            () => usePermissionTemplates({ page: 2, limit: 10, search: '  recepcao  ' }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        const url = new URL(capturedUrl);
        expect(url.pathname).toBe('/api/permissions/templates');
        expect(url.searchParams.get('page')).toBe('2');
        expect(url.searchParams.get('limit')).toBe('10');
        expect(url.searchParams.get('search')).toBe('recepcao');
        expect(result.current.data).toEqual(response);
    });

    it('cria modelo de permissões enviando o payload esperado', async () => {
        let capturedBody: unknown;
        const template = {
            id: 'tpl-1',
            name: 'Recepção',
            description: 'Modelo',
            permissions: [
                {
                    id: 'perm-1',
                    code: 'users:show',
                    description: 'Visualizar usuários',
                    createdAt: '2026-01-01T10:00:00.000Z',
                    updatedAt: '2026-01-01T10:00:00.000Z',
                },
            ],
            createdAt: '2026-01-01T10:00:00.000Z',
            updatedAt: '2026-01-01T10:00:00.000Z',
        };
        server.use(
            http.post('*/permissions/templates', async ({ request }) => {
                capturedBody = await request.json();
                return HttpResponse.json({ template }, { status: 201 });
            }),
        );
        const { wrapper } = createWrapper();

        const { result } = renderHook(() => useCreatePermissionTemplate(), { wrapper });

        await act(async () => {
            const created = await result.current.mutateAsync({
                name: 'Recepção',
                description: 'Modelo',
                permissionIds: ['perm-1'],
            });
            expect(created.id).toBe('tpl-1');
        });
        expect(capturedBody).toEqual({
            name: 'Recepção',
            description: 'Modelo',
            permissionIds: ['perm-1'],
        });
    });
});

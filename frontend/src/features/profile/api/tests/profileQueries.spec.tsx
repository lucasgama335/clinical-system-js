import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateLocalSession } from '@/shared/api/httpClient';
import { useDisableTwoFactor } from '../profileQueries';

vi.mock('@/shared/api/httpClient', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/shared/api/httpClient')>();
    return {
        ...actual,
        invalidateLocalSession: vi.fn((broadcast = true) => actual.invalidateLocalSession(broadcast)),
    };
});

const server = setupServer();

function createWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { retry: false },
        },
    });

    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    return { queryClient, wrapper: Wrapper };
}

describe('[INTEGRATION TEST]: useDisableTwoFactor', () => {
    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
    });

    beforeEach(() => {
        vi.clearAllMocks();
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
    });

    afterEach(() => {
        server.resetHandlers();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    afterAll(() => {
        server.close();
    });

    it('POST /auth/2fa/disable com payload e, no sucesso, cancela/limpa queries e encerra a sessão local', async () => {
        let requestBody: unknown = null;
        server.use(
            http.post('*/auth/2fa/disable', async ({ request }) => {
                requestBody = await request.json();
                return new HttpResponse(null, { status: 204 });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(['any-query'], { value: 1 });
        const cancelSpy = vi.spyOn(queryClient, 'cancelQueries');
        const clearSpy = vi.spyOn(queryClient, 'clear');

        const { result } = renderHook(() => useDisableTwoFactor(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ password: 'Password@123', code: '123456' });
        });

        expect(requestBody).toEqual({ password: 'Password@123', code: '123456' });
        expect(cancelSpy).toHaveBeenCalled();
        expect(clearSpy).toHaveBeenCalled();
        expect(invalidateLocalSession).toHaveBeenCalledWith(true);
        expect(useAuthStore.getState().accessToken).toBeNull();
        expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    });

    it('em falha da API não encerra a sessão nem limpa o cache de queries', async () => {
        server.use(
            http.post('*/auth/2fa/disable', () =>
                HttpResponse.json(
                    { message: 'Código de verificação inválido.' },
                    { status: 400 },
                ),
            ),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(['any-query'], { value: 1 });
        const cancelSpy = vi.spyOn(queryClient, 'cancelQueries');
        const clearSpy = vi.spyOn(queryClient, 'clear');

        const { result } = renderHook(() => useDisableTwoFactor(), { wrapper });
        await act(async () => {
            await expect(
                result.current.mutateAsync({ password: 'Password@123', code: '000000' }),
            ).rejects.toThrow();
        });

        expect(invalidateLocalSession).not.toHaveBeenCalled();
        expect(useAuthStore.getState().accessToken).toBe('token');
        expect(cancelSpy).not.toHaveBeenCalled();
        expect(clearSpy).not.toHaveBeenCalled();
        expect(queryClient.getQueryData(['any-query'])).toEqual({ value: 1 });
    });
});

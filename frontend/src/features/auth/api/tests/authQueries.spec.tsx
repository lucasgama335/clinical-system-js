import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { authKeys } from '../authKeys';
import { useCurrentUser, useLogin, useResetPassword, useVerifyTwoFactor } from '../authQueries';

const server = setupServer();

const USER = {
    id: 'u1',
    avatarUploadId: null,
    avatarUrl: null,
    professionalCouncilDocumentUploadId: null,
    professionalCouncilDocumentUrl: null,
    firstName: 'Ana',
    lastName: 'Souza',
    phone: null,
    birthDate: null,
    professionalCouncilType: null,
    professionalCouncilState: null,
    professionalCouncilNumber: null,
    professionalRqe: null,
    email: 'ana@clinica.com',
    isEmailConfirmed: true,
    isSuperUser: false,
    isActive: true,
    defaultDashboard: 'professional',
    isTwoFactorEnabled: false,
    tokensRevokedAt: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    lastLoginAt: null,
};

function createWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: 0 },
            mutations: { retry: false },
        },
    });

    function Wrapper({ children }: { children: ReactNode }) {
        return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    }

    return { queryClient, wrapper: Wrapper };
}

describe('[INTEGRATION TEST]: queries de autenticação', () => {
    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
    });

    afterEach(() => {
        server.resetHandlers();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    afterAll(() => {
        server.close();
    });

    it('não busca o usuário atual quando a sessão não está autenticada', async () => {
        let calls = 0;
        server.use(
            http.get('*/users/me', () => {
                calls += 1;
                return HttpResponse.json(USER);
            }),
        );
        useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useCurrentUser(), { wrapper });

        await waitFor(() => {
            expect(result.current.fetchStatus).toBe('idle');
        });
        expect(calls).toBe(0);
        expect(result.current.data).toBeUndefined();
    });

    it('busca e valida o usuário atual autenticado', async () => {
        let authorization: string | null = null;
        server.use(
            http.get('*/users/me', ({ request }) => {
                authorization = request.headers.get('authorization');
                return HttpResponse.json(USER);
            }),
        );
        useAuthStore.setState({ accessToken: 'token-abc', status: 'authenticated' });

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useCurrentUser(), { wrapper });

        await waitFor(() => {
            expect(result.current.data).toEqual(USER);
        });
        expect(authorization).toBe('Bearer token-abc');
    });

    it('faz login, salva o token e popula o cache do usuário', async () => {
        let body: unknown = null;
        server.use(
            http.post('*/auth/login', async ({ request }) => {
                body = await request.json();
                return HttpResponse.json({
                    requiresTwoFactor: false,
                    user: USER,
                    accessToken: 'token-login',
                });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        const { result } = renderHook(() => useLogin(), { wrapper });

        await act(async () => {
            const data = await result.current.mutateAsync({
                email: 'ana@clinica.com',
                password: 'segredo123',
                rememberMe: true,
            });
            expect(data).toMatchObject({ user: USER, accessToken: 'token-login' });
        });

        expect(body).toEqual({
            email: 'ana@clinica.com',
            password: 'segredo123',
            rememberMe: true,
        });
        expect(useAuthStore.getState()).toMatchObject({
            accessToken: 'token-login',
            status: 'authenticated',
        });
        expect(queryClient.getQueryData(authKeys.me())).toEqual(USER);
    });

    it('não persiste token quando o login exige dois fatores', async () => {
        server.use(
            http.post('*/auth/login', () =>
                HttpResponse.json({
                    requiresTwoFactor: true,
                    challengeToken: 'desafio-1',
                }),
            ),
        );

        const { queryClient, wrapper } = createWrapper();
        const { result } = renderHook(() => useLogin(), { wrapper });

        await act(async () => {
            const data = await result.current.mutateAsync({
                email: 'ana@clinica.com',
                password: 'segredo123',
                rememberMe: false,
            });
            expect(data).toEqual({
                requiresTwoFactor: true,
                challengeToken: 'desafio-1',
            });
        });

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: null,
            status: 'loading',
        });
        expect(queryClient.getQueryData(authKeys.me())).toBeUndefined();
    });

    it('propaga erro de credenciais sem autenticar', async () => {
        server.use(
            http.post('*/auth/login', () =>
                HttpResponse.json({ message: 'Credenciais inválidas.' }, { status: 401 }),
            ),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useLogin(), { wrapper });

        await act(async () => {
            await expect(
                result.current.mutateAsync({
                    email: 'ana@clinica.com',
                    password: 'errada',
                    rememberMe: true,
                }),
            ).rejects.toBeTruthy();
        });

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: null,
            status: 'loading',
        });
    });

    it('conclui a verificação de dois fatores e autentica a sessão', async () => {
        server.use(
            http.post('*/auth/2fa/verify', () =>
                HttpResponse.json({ user: USER, accessToken: 'token-2fa' }),
            ),
        );

        const { queryClient, wrapper } = createWrapper();
        const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper });

        await act(async () => {
            const data = await result.current.mutateAsync({
                challengeToken: 'desafio-1',
                code: '123456',
                trustDevice: true,
            });
            expect(data).toEqual({ user: USER, accessToken: 'token-2fa' });
        });

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: 'token-2fa',
            status: 'authenticated',
        });
        expect(queryClient.getQueryData(authKeys.me())).toEqual(USER);
    });

    it('encerra a sessão e limpa o cache após redefinir a senha', async () => {
        server.use(
            http.post('*/auth/reset-password', () => new HttpResponse(null, { status: 204 })),
        );
        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(['dados'], { valor: 1 });
        const { result } = renderHook(() => useResetPassword(), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({
                resetPasswordToken: 'reset-token',
                password: 'Abcdef1!',
                passwordConfirmation: 'Abcdef1!',
            });
        });

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: null,
            status: 'unauthenticated',
        });
        expect(queryClient.getQueryData(['dados'])).toBeUndefined();
    });
});

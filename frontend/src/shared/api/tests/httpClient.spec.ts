import { useAuthStore } from '@/shared/stores/authStore';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    clearAvatarObjectUrlCache,
    getCachedAvatarObjectUrl,
    getOrFetchAvatarObjectUrl,
} from '@/features/uploads/utils/avatarObjectUrlCache';
import {
    apiClient,
    getApiErrorCode,
    getApiErrorMessage,
    getApiErrorStatus,
    getApiValidationErrors,
    invalidateLocalSession,
    isApiErrorStatus,
    refreshAccessToken,
    syncAccessToken,
} from '../httpClient';

const server = setupServer();

describe('[INTEGRATION TEST]: httpClient e fluxo de autenticação', () => {
    beforeAll(() => {
        server.listen({ onUnhandledRequest: 'error' });
    });

    afterEach(() => {
        server.resetHandlers();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    afterAll(() => {
        server.close();
    });

    beforeEach(() => {
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    it('anexa o token de acesso às requisições autenticadas', async () => {
        let receivedAuthorization: string | null = null;
        server.use(
            http.get('*/users/me', ({ request }) => {
                receivedAuthorization = request.headers.get('authorization');
                return HttpResponse.json({ id: 'u1' });
            }),
        );

        syncAccessToken('token-abc', false);
        const response = await apiClient.get('/users/me');

        expect(response.data).toEqual({ id: 'u1' });
        expect(receivedAuthorization).toBe('Bearer token-abc');
    });

    it('renova o token ao receber 401 e repete a requisição original', async () => {
        let meCalls = 0;
        let refreshCalls = 0;

        server.use(
            http.get('*/users/me', ({ request }) => {
                meCalls += 1;
                if (request.headers.get('authorization') === 'Bearer token-novo') {
                    return HttpResponse.json({ id: 'u1' });
                }
                return new HttpResponse(null, { status: 401 });
            }),
            http.post('*/auth/refresh', () => {
                refreshCalls += 1;
                return HttpResponse.json({ accessToken: 'token-novo' });
            }),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        const response = await apiClient.get('/users/me');

        expect(response.data).toEqual({ id: 'u1' });
        expect(meCalls).toBe(2);
        expect(refreshCalls).toBe(1);
        expect(useAuthStore.getState()).toMatchObject({
            accessToken: 'token-novo',
            status: 'authenticated',
        });
    });

    it('compartilha uma única renovação entre requisições concorrentes', async () => {
        let refreshCalls = 0;

        server.use(
            http.get('*/users/me', ({ request }) => {
                if (request.headers.get('authorization') === 'Bearer token-novo') {
                    return HttpResponse.json({ id: 'u1' });
                }
                return new HttpResponse(null, { status: 401 });
            }),
            http.post('*/auth/refresh', async () => {
                refreshCalls += 1;
                await new Promise((resolve) => setTimeout(resolve, 20));
                return HttpResponse.json({ accessToken: 'token-novo' });
            }),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        const [first, second] = await Promise.all([
            apiClient.get('/users/me'),
            apiClient.get('/users/me'),
        ]);

        expect(first.data).toEqual({ id: 'u1' });
        expect(second.data).toEqual({ id: 'u1' });
        expect(refreshCalls).toBe(1);
    });

    it('não entra em loop quando a requisição repetida continua retornando 401', async () => {
        let meCalls = 0;
        let refreshCalls = 0;

        server.use(
            http.get('*/users/me', () => {
                meCalls += 1;
                return new HttpResponse(null, { status: 401 });
            }),
            http.post('*/auth/refresh', () => {
                refreshCalls += 1;
                return HttpResponse.json({ accessToken: 'token-novo' });
            }),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        await expect(apiClient.get('/users/me')).rejects.toBeTruthy();

        expect(meCalls).toBe(2);
        expect(refreshCalls).toBe(1);
    });

    it('não tenta renovar token em rotas públicas de autenticação', async () => {
        let refreshCalls = 0;

        server.use(
            http.post('*/auth/login', () => new HttpResponse(null, { status: 401 })),
            http.post('*/auth/refresh', () => {
                refreshCalls += 1;
                return HttpResponse.json({ accessToken: 'token-novo' });
            }),
        );

        await expect(apiClient.post('/auth/login', {})).rejects.toBeTruthy();
        expect(refreshCalls).toBe(0);
    });

    it('encerra a sessão quando a renovação é rejeitada definitivamente', async () => {
        server.use(
            http.get('*/users/me', () => new HttpResponse(null, { status: 401 })),
            http.post('*/auth/refresh', () => new HttpResponse(null, { status: 401 })),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        await expect(apiClient.get('/users/me')).rejects.toBeTruthy();

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: null,
            status: 'unauthenticated',
        });
    });

    it('mantém a sessão em falhas transitórias na renovação', async () => {
        server.use(
            http.get('*/users/me', () => new HttpResponse(null, { status: 401 })),
            http.post('*/auth/refresh', () => new HttpResponse(null, { status: 503 })),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        await expect(apiClient.get('/users/me')).rejects.toBeTruthy();

        expect(useAuthStore.getState()).toMatchObject({
            accessToken: 'token-antigo',
            status: 'authenticated',
        });
    });

    it('rejeita quando a resposta do refresh não contém accessToken', async () => {
        server.use(
            http.get('*/users/me', () => new HttpResponse(null, { status: 401 })),
            http.post('*/auth/refresh', () => HttpResponse.json({ token: 'formato-errado' })),
        );

        useAuthStore.setState({ accessToken: 'token-antigo', status: 'authenticated' });
        await expect(refreshAccessToken()).rejects.toBeTruthy();
    });

    it('invalida e sincroniza o token localmente', () => {
        syncAccessToken('token-abc', false);
        expect(useAuthStore.getState().accessToken).toBe('token-abc');

        invalidateLocalSession(false);
        expect(useAuthStore.getState()).toMatchObject({
            accessToken: null,
            status: 'unauthenticated',
        });
    });

    it('limpa e revoga os avatares em cache ao invalidar a sessão', async () => {
        const revokeObjectURL = vi.fn();
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            writable: true,
            value: vi.fn(() => 'blob:avatar-sessao'),
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: revokeObjectURL,
        });
        await getOrFetchAvatarObjectUrl(
            '/api/uploads/sessao/content',
            async () => new Blob(['imagem'], { type: 'image/png' }),
        );
        expect(getCachedAvatarObjectUrl('/api/uploads/sessao/content')).toBe('blob:avatar-sessao');

        invalidateLocalSession(false);

        expect(getCachedAvatarObjectUrl('/api/uploads/sessao/content')).toBeNull();
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:avatar-sessao');
        expect(useAuthStore.getState().status).toBe('unauthenticated');
        clearAvatarObjectUrlCache();
    });

    it('extrai código e status de erros da API', () => {
        const error = {
            isAxiosError: true,
            response: {
                status: 422,
                data: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', errors: [] },
                headers: {},
            },
        };

        expect(getApiErrorCode(error)).toBe('VALIDATION_ERROR');
        expect(getApiErrorStatus(error)).toBe(422);
        expect(isApiErrorStatus(error, 422)).toBe(true);
        expect(isApiErrorStatus(error, 401)).toBe(false);
        expect(getApiErrorCode(new Error('comum'))).toBeUndefined();
        expect(getApiErrorStatus(new Error('comum'))).toBeUndefined();
        expect(getApiErrorStatus({ isAxiosError: true })).toBeUndefined();
    });

    it('extrai erros de validação por campo', () => {
        const error = {
            isAxiosError: true,
            response: {
                status: 400,
                data: {
                    errors: [
                        { field: 'email', message: 'E-mail inválido.' },
                        { field: 'password', message: 'Senha curta.' },
                    ],
                },
                headers: {},
            },
        };

        expect(getApiValidationErrors(error)).toHaveLength(2);
        expect(getApiValidationErrors(new Error('comum'))).toEqual([]);
        expect(
            getApiValidationErrors({
                isAxiosError: true,
                response: { status: 400, data: { errors: 'invalido' }, headers: {} },
            }),
        ).toEqual([]);
    });

    it('formata mensagens de erro amigáveis', () => {
        const withMessage = {
            isAxiosError: true,
            response: {
                status: 400,
                data: { message: 'Credenciais inválidas.' },
                headers: {},
            },
        };
        expect(getApiErrorMessage(withMessage)).toBe('Credenciais inválidas.');

        const rateLimited = {
            isAxiosError: true,
            response: {
                status: 429,
                data: {},
                headers: { 'retry-after': '12' },
            },
        };
        expect(getApiErrorMessage(rateLimited)).toBe(
            'Muitas requisições. Aguarde 12s antes de tentar novamente.',
        );

        const rateLimitedWithoutHeader = {
            isAxiosError: true,
            response: { status: 429, data: {}, headers: {} },
        };
        expect(getApiErrorMessage(rateLimitedWithoutHeader)).toBe(
            'Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.',
        );

        const networkError = { isAxiosError: true, response: undefined };
        expect(getApiErrorMessage(networkError)).toBe(
            'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.',
        );

        const serverError = {
            isAxiosError: true,
            response: { status: 500, data: {}, headers: {} },
        };
        expect(getApiErrorMessage(serverError, 'Falha padrão.')).toBe('Falha padrão.');
        expect(getApiErrorMessage(new Error('comum'), 'Fallback.')).toBe('Fallback.');
    });
});

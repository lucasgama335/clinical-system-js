import { useAuthStore } from '@/shared/stores/authStore';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAvatarObjectUrl } from '../../api/uploadsApi';
import {
    clearAvatarObjectUrlCache,
    getOrFetchAvatarObjectUrl,
} from '../../utils/avatarObjectUrlCache';
import { useAuthenticatedAvatarSrc } from '../useAuthenticatedAvatarSrc';

vi.mock('../../api/uploadsApi', () => ({
    resolveAvatarObjectUrl: vi.fn(),
}));

const resolveAvatarMock = vi.mocked(resolveAvatarObjectUrl);
const createObjectURLMock = vi.fn(() => 'blob:cached');

function makeImageBlob() {
    return new Blob(['imagem'], { type: 'image/png' });
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

function mockResolveIntoCache(src: string, objectUrl: string) {
    createObjectURLMock.mockReturnValueOnce(objectUrl);
    resolveAvatarMock.mockImplementationOnce((url) =>
        getOrFetchAvatarObjectUrl(url, async () => makeImageBlob()),
    );
    return src;
}

describe('[UNIT TEST]: hook de avatar autenticado', () => {
    beforeEach(() => {
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
        resolveAvatarMock.mockReset();
        createObjectURLMock.mockReset();
        createObjectURLMock.mockReturnValue('blob:cached');
        Object.defineProperty(URL, 'createObjectURL', {
            configurable: true,
            writable: true,
            value: createObjectURLMock,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: vi.fn(),
        });
    });

    afterEach(() => {
        clearAvatarObjectUrlCache();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    it('retorna nulo para valores vazios', () => {
        const { result, rerender } = renderHook(
            ({ src }: { src: string | null | undefined }) => useAuthenticatedAvatarSrc(src),
            { initialProps: { src: null as string | null | undefined } },
        );
        expect(result.current).toBeNull();

        rerender({ src: '   ' });
        expect(result.current).toBeNull();
        expect(resolveAvatarMock).not.toHaveBeenCalled();
    });

    it('retorna URLs públicas diretamente sem depender da sessão', () => {
        useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
        const { result, rerender } = renderHook(
            ({ src }: { src: string }) => useAuthenticatedAvatarSrc(src),
            { initialProps: { src: '  https://cdn.exemplo.com/foto.png  ' } },
        );

        expect(result.current).toBe('https://cdn.exemplo.com/foto.png');
        rerender({ src: 'blob:local-preview' });
        expect(result.current).toBe('blob:local-preview');
        expect(resolveAvatarMock).not.toHaveBeenCalled();
    });

    it('não resolve URL protegida enquanto o usuário não está autenticado', () => {
        useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
        const { result } = renderHook(() => useAuthenticatedAvatarSrc('/api/uploads/a/content'));

        expect(result.current).toBeNull();
        expect(resolveAvatarMock).not.toHaveBeenCalled();
    });

    it('expõe a URL protegida depois que a resolução popula o cache', async () => {
        const request = deferred<Blob>();
        createObjectURLMock.mockReturnValueOnce('blob:resolved');
        resolveAvatarMock.mockImplementationOnce((url) =>
            getOrFetchAvatarObjectUrl(url, () => request.promise),
        );

        const { result } = renderHook(() => useAuthenticatedAvatarSrc('/api/uploads/a/content'));
        expect(result.current).toBeNull();
        expect(resolveAvatarMock).toHaveBeenCalledWith('/api/uploads/a/content');

        await act(async () => {
            request.resolve(makeImageBlob());
        });

        await waitFor(() => {
            expect(result.current).toBe('blob:resolved');
        });
        expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    });

    it('dispara a busca ao passar de carregando para autenticado', async () => {
        useAuthStore.setState({ accessToken: 'token', status: 'loading' });
        createObjectURLMock.mockReturnValueOnce('blob:after-login');
        resolveAvatarMock.mockImplementationOnce((url) =>
            getOrFetchAvatarObjectUrl(url, async () => makeImageBlob()),
        );

        const { result } = renderHook(() =>
            useAuthenticatedAvatarSrc('/api/uploads/login/content'),
        );
        expect(result.current).toBeNull();
        expect(resolveAvatarMock).not.toHaveBeenCalled();

        act(() => {
            useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
        });

        await waitFor(() => {
            expect(result.current).toBe('blob:after-login');
        });
        expect(resolveAvatarMock).toHaveBeenCalledTimes(1);
    });

    it('retorna a URL em cache de forma síncrona sem buscar novamente', async () => {
        await getOrFetchAvatarObjectUrl('/api/uploads/cached/content', async () => makeImageBlob());

        const { result } = renderHook(() =>
            useAuthenticatedAvatarSrc('/api/uploads/cached/content'),
        );

        expect(result.current).toBe('blob:cached');
        expect(resolveAvatarMock).not.toHaveBeenCalled();
    });

    it('descarta resolução antiga quando a URL de origem muda', async () => {
        const firstBlob = deferred<Blob>();
        const secondBlob = deferred<Blob>();
        createObjectURLMock.mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
        resolveAvatarMock.mockImplementation((url) => {
            if (url.includes('first')) {
                return getOrFetchAvatarObjectUrl(url, () => firstBlob.promise);
            }
            return getOrFetchAvatarObjectUrl(url, () => secondBlob.promise);
        });

        const { result, rerender } = renderHook(
            ({ src }: { src: string }) => useAuthenticatedAvatarSrc(src),
            { initialProps: { src: '/api/uploads/first/content' } },
        );

        rerender({ src: '/api/uploads/second/content' });

        await act(async () => {
            firstBlob.resolve(makeImageBlob());
            await Promise.resolve();
        });
        expect(result.current).toBeNull();

        await act(async () => {
            secondBlob.resolve(makeImageBlob());
        });
        await waitFor(() => {
            expect(result.current).toBe('blob:second');
        });
    });

    it('oculta a imagem protegida se a sessão encerrar', async () => {
        mockResolveIntoCache('/api/uploads/a/content', 'blob:resolved');

        const { result } = renderHook(() => useAuthenticatedAvatarSrc('/api/uploads/a/content'));
        await waitFor(() => {
            expect(result.current).toBe('blob:resolved');
        });

        act(() => {
            clearAvatarObjectUrlCache();
            useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
        });
        expect(result.current).toBeNull();
    });

    it('descarta a resolução da sessão anterior ao autenticar novamente', async () => {
        mockResolveIntoCache('/api/uploads/a/content', 'blob:sessao-antiga');

        const { result } = renderHook(() => useAuthenticatedAvatarSrc('/api/uploads/a/content'));
        await waitFor(() => {
            expect(result.current).toBe('blob:sessao-antiga');
        });

        act(() => {
            clearAvatarObjectUrlCache();
            useAuthStore.setState({ accessToken: null, status: 'unauthenticated' });
        });
        expect(result.current).toBeNull();

        const secondBlob = deferred<Blob>();
        createObjectURLMock.mockReturnValueOnce('blob:sessao-nova');
        resolveAvatarMock.mockImplementationOnce((url) =>
            getOrFetchAvatarObjectUrl(url, () => secondBlob.promise),
        );

        act(() => {
            useAuthStore.setState({ accessToken: 'token-novo', status: 'authenticated' });
        });
        expect(result.current).toBeNull();

        await act(async () => {
            secondBlob.resolve(makeImageBlob());
        });
        await waitFor(() => {
            expect(result.current).toBe('blob:sessao-nova');
        });
        expect(resolveAvatarMock).toHaveBeenCalledTimes(2);
    });

    it('mantém nulo quando a resolução não produz URL em cache', async () => {
        resolveAvatarMock.mockResolvedValue(null);

        const { result } = renderHook(() =>
            useAuthenticatedAvatarSrc('/api/uploads/falha/content'),
        );

        await waitFor(() => {
            expect(resolveAvatarMock).toHaveBeenCalledWith('/api/uploads/falha/content');
        });
        expect(result.current).toBeNull();
    });
});

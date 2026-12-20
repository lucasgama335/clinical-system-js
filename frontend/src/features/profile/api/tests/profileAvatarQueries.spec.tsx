import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import { authKeys } from '@/features/auth/api/authKeys';
import {
    clearAvatarObjectUrlCache,
    getCachedAvatarObjectUrl,
    getOrFetchAvatarObjectUrl,
} from '@/features/uploads/utils/avatarObjectUrlCache';
import { userKeys } from '@/features/users/api/userKeys';
import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRemoveMyAvatar, useUpdateMyAvatar } from '../profileQueries';

const server = setupServer();

const BASE_USER = {
    id: 'u1',
    avatarUploadId: null as string | null,
    avatarUrl: null as string | null,
    firstName: 'Ana',
    lastName: 'Souza',
    phone: null,
    professionalCouncilType: null,
    professionalCouncilState: null,
    professionalCouncilNumber: null,
    professionalRqe: null,
    email: 'ana@clinica.com',
    isEmailConfirmed: true,
    isSuperUser: false,
    isActive: true,
    isTwoFactorEnabled: false,
    tokensRevokedAt: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    lastLoginAt: null,
};

const PREVIOUS_AVATAR_URL = '/api/uploads/old/content';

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

async function seedAvatarCache(url: string) {
    const createObjectURL = vi.fn(() => 'blob:old-avatar');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeObjectURL,
    });
    await getOrFetchAvatarObjectUrl(url, async () => new Blob(['imagem'], { type: 'image/png' }));
    return { createObjectURL, revokeObjectURL };
}

describe('[INTEGRATION TEST]: mutações de avatar do próprio perfil', () => {
    beforeAll(() => {
        server.listen({ onUnhandledRequest: 'error' });
    });

    beforeEach(() => {
        useAuthStore.setState({ accessToken: 'token', status: 'authenticated' });
    });

    afterEach(() => {
        server.resetHandlers();
        clearAvatarObjectUrlCache();
        useAuthStore.setState({ accessToken: null, status: 'loading' });
        vi.restoreAllMocks();
    });

    afterAll(() => {
        server.close();
    });

    it('atualiza o avatar, sincroniza o cache do usuário e invalida consultas dependentes', async () => {
        let requestBody: unknown = null;
        let requestUrl = '';
        const updatedUser = {
            ...BASE_USER,
            avatarUploadId: 'upload-1',
            avatarUrl: '/api/uploads/upload-1/content',
        };
        server.use(
            http.put('*/users/me/avatar', async ({ request }) => {
                requestUrl = new URL(request.url).pathname;
                requestBody = await request.json();
                return HttpResponse.json(updatedUser);
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), {
            ...BASE_USER,
            avatarUrl: PREVIOUS_AVATAR_URL,
        });
        await seedAvatarCache(PREVIOUS_AVATAR_URL);
        expect(getCachedAvatarObjectUrl(PREVIOUS_AVATAR_URL)).toBe('blob:old-avatar');
        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

        const { result } = renderHook(() => useUpdateMyAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync('upload-1');
            expect(data).toEqual(updatedUser);
        });

        expect(requestUrl).toMatch(/\/users\/me\/avatar$/);
        expect(requestBody).toEqual({ uploadId: 'upload-1' });
        expect(queryClient.getQueryData(authKeys.me())).toEqual(updatedUser);
        expect(getCachedAvatarObjectUrl(PREVIOUS_AVATAR_URL)).toBeNull();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.detail('u1') });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.professionals() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.summaries() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.details() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.waitingQueue() });
        expect(invalidateSpy).toHaveBeenCalledWith({
            queryKey: appointmentKeys.activeAttendance(),
        });
    });

    it('remove o avatar, limpa o cache do objeto anterior e atualiza o usuário', async () => {
        let method = '';
        server.use(
            http.delete('*/users/me/avatar', ({ request }) => {
                method = request.method;
                return HttpResponse.json({ ...BASE_USER, avatarUrl: null });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), {
            ...BASE_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: PREVIOUS_AVATAR_URL,
        });
        await seedAvatarCache(PREVIOUS_AVATAR_URL);

        const { result } = renderHook(() => useRemoveMyAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync();
            expect(data.avatarUrl).toBeNull();
        });

        expect(method).toBe('DELETE');
        expect(queryClient.getQueryData(authKeys.me())).toMatchObject({
            id: 'u1',
            avatarUploadId: null,
            avatarUrl: null,
        });
        expect(getCachedAvatarObjectUrl(PREVIOUS_AVATAR_URL)).toBeNull();
    });

    it('mantém o cache do objeto quando a URL do avatar não mudou', async () => {
        const updatedUser = {
            ...BASE_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: PREVIOUS_AVATAR_URL,
        };
        server.use(http.put('*/users/me/avatar', () => HttpResponse.json(updatedUser)));

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), updatedUser);
        await seedAvatarCache(PREVIOUS_AVATAR_URL);

        const { result } = renderHook(() => useUpdateMyAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync('upload-old');
        });

        expect(getCachedAvatarObjectUrl(PREVIOUS_AVATAR_URL)).toBe('blob:old-avatar');
    });

    it('rejeita resposta de atualização em formato inválido', async () => {
        server.use(
            http.put('*/users/me/avatar', () =>
                HttpResponse.json({ ...BASE_USER, email: undefined }),
            ),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useUpdateMyAvatar(), { wrapper });

        await act(async () => {
            await expect(result.current.mutateAsync('upload-1')).rejects.toThrow();
        });
        await waitFor(() => {
            expect(result.current.isError).toBe(true);
        });
    });
});

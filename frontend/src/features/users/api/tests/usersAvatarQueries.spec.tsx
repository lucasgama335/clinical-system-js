import { appointmentKeys } from '@/features/appointments/api/appointmentKeys';
import { authKeys } from '@/features/auth/api/authKeys';
import {
    clearAvatarObjectUrlCache,
    getCachedAvatarObjectUrl,
    getOrFetchAvatarObjectUrl,
} from '@/features/uploads/utils/avatarObjectUrlCache';
import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { userKeys } from '../userKeys';
import { useRemoveUserAvatar, useUpdateUserAvatar } from '../usersQueries';

const server = setupServer();

const CURRENT_USER = {
    id: 'u1',
    avatarUploadId: null as string | null,
    avatarUrl: null as string | null,
    professionalCouncilDocumentUploadId: null as string | null,
    professionalCouncilDocumentUrl: null as string | null,
    firstName: 'Ana',
    lastName: 'Souza',
    phone: null,
    birthDate: null as string | null,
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

const TARGET_USER = {
    ...CURRENT_USER,
    id: 'u2',
    firstName: 'Bruno',
    lastName: 'Lima',
    email: 'bruno@clinica.com',
};

const OLD_AVATAR_URL = '/api/uploads/old/content';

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

async function seedAvatarCache() {
    Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:old-avatar'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
    });
    await getOrFetchAvatarObjectUrl(
        OLD_AVATAR_URL,
        async () => new Blob(['imagem'], { type: 'image/png' }),
    );
}

describe('[INTEGRATION TEST]: mutações de avatar de usuários', () => {
    beforeAll(() => {
        server.listen({ onUnhandledFrame: 'error' });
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

    it('atualiza o avatar de outro usuário pelo endpoint administrativo', async () => {
        let requestPath = '';
        let requestBody: unknown = null;
        const updatedUser = {
            ...TARGET_USER,
            avatarUploadId: 'upload-u2',
            avatarUrl: '/api/uploads/upload-u2/content',
        };
        server.use(
            http.put('*/users/:id/avatar', async ({ request, params }) => {
                requestPath = new URL(request.url).pathname;
                requestBody = { id: params.id, body: await request.json() };
                return HttpResponse.json(updatedUser);
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u2'), {
            ...TARGET_USER,
            avatarUrl: OLD_AVATAR_URL,
        });
        queryClient.setQueryData(authKeys.me(), {
            ...CURRENT_USER,
            avatarUrl: '/api/uploads/me/content',
        });
        await seedAvatarCache();
        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

        const { result } = renderHook(() => useUpdateUserAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync({ id: 'u2', uploadId: 'upload-u2' });
            expect(data).toEqual(updatedUser);
        });

        expect(requestPath).toMatch(/\/users\/u2\/avatar$/);
        expect(requestBody).toEqual({ id: 'u2', body: { uploadId: 'upload-u2' } });
        expect(queryClient.getQueryData(userKeys.detail('u2'))).toEqual(updatedUser);
        expect(queryClient.getQueryData(authKeys.me())).toMatchObject({
            id: 'u1',
            avatarUrl: '/api/uploads/me/content',
        });
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.access('u2') });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.professionals() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.summaries() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.details() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: appointmentKeys.waitingQueue() });
        expect(invalidateSpy).toHaveBeenCalledWith({
            queryKey: appointmentKeys.activeAttendance(),
        });
    });

    it('atualiza o próprio avatar usando o endpoint /users/me/avatar', async () => {
        let requestPath = '';
        const updatedSelf = {
            ...CURRENT_USER,
            avatarUploadId: 'upload-me',
            avatarUrl: '/api/uploads/upload-me/content',
        };
        server.use(
            http.put('*/users/me/avatar', async ({ request }) => {
                requestPath = new URL(request.url).pathname;
                expect(await request.json()).toEqual({ uploadId: 'upload-me' });
                return HttpResponse.json(updatedSelf);
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u1'), {
            ...CURRENT_USER,
            avatarUrl: OLD_AVATAR_URL,
        });
        queryClient.setQueryData(authKeys.me(), { ...CURRENT_USER, avatarUrl: OLD_AVATAR_URL });
        await seedAvatarCache();

        const { result } = renderHook(() => useUpdateUserAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ id: 'u1', uploadId: 'upload-me', isSelf: true });
        });

        expect(requestPath).toMatch(/\/users\/me\/avatar$/);
        expect(queryClient.getQueryData(userKeys.detail('u1'))).toEqual(updatedSelf);
        expect(queryClient.getQueryData(authKeys.me())).toEqual(updatedSelf);
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
    });

    it('remove o avatar de outro usuário e limpa o objeto em cache', async () => {
        let method = '';
        server.use(
            http.delete('*/users/:id/avatar', ({ request }) => {
                method = request.method;
                return HttpResponse.json({ ...TARGET_USER, avatarUrl: null });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u2'), {
            ...TARGET_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: OLD_AVATAR_URL,
        });
        await seedAvatarCache();

        const { result } = renderHook(() => useRemoveUserAvatar(), { wrapper });
        await act(async () => {
            const data = await result.current.mutateAsync({ id: 'u2' });
            expect(data.avatarUrl).toBeNull();
        });

        expect(method).toBe('DELETE');
        expect(queryClient.getQueryData(userKeys.detail('u2'))).toMatchObject({
            id: 'u2',
            avatarUrl: null,
        });
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
    });

    it('remove o próprio avatar usando /users/me/avatar e sincroniza o usuário atual', async () => {
        let requestPath = '';
        server.use(
            http.delete('*/users/me/avatar', ({ request }) => {
                requestPath = new URL(request.url).pathname;
                return HttpResponse.json({ ...CURRENT_USER, avatarUrl: null });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        const previousSelf = {
            ...CURRENT_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: OLD_AVATAR_URL,
        };
        queryClient.setQueryData(userKeys.detail('u1'), previousSelf);
        queryClient.setQueryData(authKeys.me(), previousSelf);
        await seedAvatarCache();

        const { result } = renderHook(() => useRemoveUserAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ id: 'u1', isSelf: true });
        });

        expect(requestPath).toMatch(/\/users\/me\/avatar$/);
        expect(queryClient.getQueryData(authKeys.me())).toMatchObject({
            id: 'u1',
            avatarUrl: null,
        });
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
    });

    it('mantém o cache do objeto quando a URL do avatar não mudou', async () => {
        const updatedUser = {
            ...CURRENT_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: OLD_AVATAR_URL,
        };
        server.use(http.put('*/users/:id/avatar', () => HttpResponse.json(updatedUser)));

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u1'), updatedUser);
        await seedAvatarCache();
        const revokeSpy = vi.fn();
        Object.defineProperty(URL, 'revokeObjectURL', {
            configurable: true,
            writable: true,
            value: revokeSpy,
        });

        const { result } = renderHook(() => useUpdateUserAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ id: 'u1', uploadId: 'upload-old' });
        });

        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBe('blob:old-avatar');
        expect(revokeSpy).not.toHaveBeenCalled();
    });

    it('rejeita resposta de atualização em formato inválido sem alterar caches', async () => {
        server.use(
            http.put('*/users/:id/avatar', () =>
                HttpResponse.json({ ...TARGET_USER, email: undefined }),
            ),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u2'), TARGET_USER);
        const { result } = renderHook(() => useUpdateUserAvatar(), { wrapper });

        await act(async () => {
            await expect(
                result.current.mutateAsync({ id: 'u2', uploadId: 'upload-1' }),
            ).rejects.toThrow();
        });
        await waitFor(() => {
            expect(result.current.isError).toBe(true);
        });
        expect(queryClient.getQueryData(userKeys.detail('u2'))).toEqual(TARGET_USER);
    });

    it('rejeita resposta de remoção em formato inválido sem alterar caches', async () => {
        server.use(
            http.delete('*/users/:id/avatar', () =>
                HttpResponse.json({ ...TARGET_USER, id: undefined }),
            ),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u2'), TARGET_USER);
        const { result } = renderHook(() => useRemoveUserAvatar(), { wrapper });

        await act(async () => {
            await expect(result.current.mutateAsync({ id: 'u2' })).rejects.toThrow();
        });
        await waitFor(() => {
            expect(result.current.isError).toBe(true);
        });
        expect(queryClient.getQueryData(userKeys.detail('u2'))).toEqual(TARGET_USER);
    });

    it('sincroniza e limpa o cache do objeto do próprio avatar usando authKeys.me quando o detalhe não está em cache', async () => {
        const updatedSelf = {
            ...CURRENT_USER,
            avatarUploadId: 'upload-me-2',
            avatarUrl: '/api/uploads/upload-me-2/content',
        };
        server.use(http.put('*/users/me/avatar', () => HttpResponse.json(updatedSelf)));

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), {
            ...CURRENT_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: OLD_AVATAR_URL,
        });
        await seedAvatarCache();

        const { result } = renderHook(() => useUpdateUserAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ id: 'u1', uploadId: 'upload-me-2', isSelf: true });
        });

        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
        expect(queryClient.getQueryData(authKeys.me())).toEqual(updatedSelf);
        expect(queryClient.getQueryData(userKeys.detail('u1'))).toEqual(updatedSelf);
    });

    it('remove o próprio avatar quando apenas authKeys.me está em cache e limpa o objeto antigo', async () => {
        let requestPath = '';
        server.use(
            http.delete('*/users/me/avatar', ({ request }) => {
                requestPath = new URL(request.url).pathname;
                return HttpResponse.json({ ...CURRENT_USER, avatarUrl: null });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), {
            ...CURRENT_USER,
            avatarUploadId: 'upload-old',
            avatarUrl: OLD_AVATAR_URL,
        });
        await seedAvatarCache();

        const { result } = renderHook(() => useRemoveUserAvatar(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ id: 'u1', isSelf: true });
        });

        expect(requestPath).toMatch(/\/users\/me\/avatar$/);
        expect(getCachedAvatarObjectUrl(OLD_AVATAR_URL)).toBeNull();
        expect(queryClient.getQueryData(authKeys.me())).toMatchObject({
            id: 'u1',
            avatarUrl: null,
        });
    });
});

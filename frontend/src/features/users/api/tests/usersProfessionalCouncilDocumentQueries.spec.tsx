import { authKeys } from '@/features/auth/api/authKeys';
import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { userKeys } from '../userKeys';
import {
    useRemoveUserProfessionalCouncilDocument,
    useUpdateUserProfessionalCouncilDocument,
} from '../usersQueries';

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

describe('[INTEGRATION TEST]: mutações do documento do conselho profissional', () => {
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

    it('vincula o documento de outro usuário e atualiza caches', async () => {
        let requestPath = '';
        let requestBody: unknown = null;
        const updatedUser = {
            ...TARGET_USER,
            professionalCouncilDocumentUploadId: 'upload-u2',
            professionalCouncilDocumentUrl: '/api/uploads/upload-u2/content',
        };
        server.use(
            http.put('*/users/:id/professional-council-document', async ({ request, params }) => {
                requestPath = new URL(request.url).pathname;
                requestBody = { id: params.id, body: await request.json() };
                return HttpResponse.json(updatedUser);
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(userKeys.detail('u2'), TARGET_USER);
        queryClient.setQueryData(authKeys.me(), CURRENT_USER);
        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

        const { result } = renderHook(() => useUpdateUserProfessionalCouncilDocument(), {
            wrapper,
        });
        await act(async () => {
            const data = await result.current.mutateAsync({ id: 'u2', uploadId: 'upload-u2' });
            expect(data).toEqual(updatedUser);
        });

        expect(requestPath).toMatch(/\/users\/u2\/professional-council-document$/);
        expect(requestBody).toEqual({ id: 'u2', body: { uploadId: 'upload-u2' } });
        expect(queryClient.getQueryData(userKeys.detail('u2'))).toEqual(updatedUser);
        expect(queryClient.getQueryData(authKeys.me())).toEqual(CURRENT_USER);
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.lists() });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: userKeys.access('u2') });
    });

    it('remove o documento e sincroniza o próprio usuário quando aplicável', async () => {
        let requestPath = '';
        const updatedSelf = {
            ...CURRENT_USER,
            professionalCouncilDocumentUploadId: null,
            professionalCouncilDocumentUrl: null,
        };
        server.use(
            http.delete('*/users/:id/professional-council-document', ({ request }) => {
                requestPath = new URL(request.url).pathname;
                return HttpResponse.json(updatedSelf);
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        queryClient.setQueryData(authKeys.me(), {
            ...CURRENT_USER,
            professionalCouncilDocumentUploadId: 'upload-old',
            professionalCouncilDocumentUrl: '/api/uploads/upload-old/content',
        });

        const { result } = renderHook(() => useRemoveUserProfessionalCouncilDocument(), {
            wrapper,
        });
        await act(async () => {
            const data = await result.current.mutateAsync({ id: 'u1' });
            expect(data.professionalCouncilDocumentUrl).toBeNull();
        });

        expect(requestPath).toMatch(/\/users\/u1\/professional-council-document$/);
        expect(queryClient.getQueryData(authKeys.me())).toEqual(updatedSelf);
    });
});

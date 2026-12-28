import { useAuthStore } from '@/shared/stores/authStore';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    useClinicalEvolutionAiLimit,
    useImproveClinicalEvolutionText,
} from '../clinicalEvolutionsApi';
import { patientKeys } from '../patientKeys';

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

describe('[INTEGRATION TEST]: API de melhoria de texto com IA em evoluções', () => {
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

    it('carrega e valida o limite de melhorias do usuário autenticado', async () => {
        const expected = {
            limit: 30,
            windowSeconds: 900,
            used: 7,
            remaining: 23,
            resetAt: '2026-12-27T21:45:00.000Z',
        };
        let requestMethod = '';
        let requestPath = '';
        server.use(
            http.get('*/patients/evolutions/improve-text/limit', ({ request }) => {
                requestMethod = request.method;
                requestPath = new URL(request.url).pathname;
                return HttpResponse.json(expected);
            }),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useClinicalEvolutionAiLimit(), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data).toEqual(expected);
        expect(requestMethod).toBe('GET');
        expect(requestPath).toBe('/api/patients/evolutions/improve-text/limit');
    });

    it('não busca o limite quando a consulta está desabilitada', async () => {
        const handler = vi.fn(() => HttpResponse.json({ limit: 30, windowSeconds: 900, used: 0, remaining: 30, resetAt: null }));
        server.use(http.get('*/patients/evolutions/improve-text/limit', handler));

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useClinicalEvolutionAiLimit(false), { wrapper });

        await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
        expect(handler).not.toHaveBeenCalled();
    });

    it('marca erro de validação quando a API retorna limite em formato inválido', async () => {
        server.use(
            http.get('*/patients/evolutions/improve-text/limit', () =>
                HttpResponse.json({ limit: 'trinta', remaining: null }),
            ),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useClinicalEvolutionAiLimit(), { wrapper });

        await waitFor(() => expect(result.current.isError).toBe(true));
    });

    it('envia campo e texto, valida a resposta e invalida a consulta de limite após a melhoria', async () => {
        let requestBody: unknown = null;
        let requestPath = '';
        server.use(
            http.post('*/patients/:patientId/evolutions/improve-text', async ({ request, params }) => {
                requestBody = await request.json();
                requestPath = `/patients/${params.patientId}/evolutions/improve-text`;
                return HttpResponse.json({ improvedText: 'Paciente relata cefaleia há três dias.' });
            }),
        );

        const { queryClient, wrapper } = createWrapper();
        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
        const { result } = renderHook(() => useImproveClinicalEvolutionText(), { wrapper });

        const response = await result.current.mutateAsync({
            patientId: 'patient-1',
            field: 'subjective',
            text: 'dor de cabeça há 3 dias',
        });

        expect(response).toEqual({ improvedText: 'Paciente relata cefaleia há três dias.' });
        expect(requestPath).toBe('/patients/patient-1/evolutions/improve-text');
        expect(requestBody).toEqual({
            field: 'subjective',
            text: 'dor de cabeça há 3 dias',
        });
        await waitFor(() =>
            expect(invalidateSpy).toHaveBeenCalledWith({
                queryKey: patientKeys.evolutionAiLimit(),
            }),
        );
    });

    it('rejeita resposta de melhoria fora do contrato', async () => {
        server.use(
            http.post('*/patients/:patientId/evolutions/improve-text', () =>
                HttpResponse.json({ improvedText: '   ' }),
            ),
        );

        const { wrapper } = createWrapper();
        const { result } = renderHook(() => useImproveClinicalEvolutionText(), { wrapper });

        await expect(
            result.current.mutateAsync({
                patientId: 'patient-1',
                field: 'plan',
                text: 'Plano inicial',
            }),
        ).rejects.toBeInstanceOf(Error);
    });
});

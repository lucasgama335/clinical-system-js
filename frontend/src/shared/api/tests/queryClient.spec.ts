import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { createAppQueryClient, shouldRetryQuery } from '../queryClient';

function axiosLikeError(status?: number) {
    return { isAxiosError: true, response: status === undefined ? undefined : { status } };
}

describe('[UNIT TEST]: configuração do QueryClient', () => {
    it('não repete requisições com erro 4xx nem falhas determinísticas de schema (ZodError)', () => {
        expect(shouldRetryQuery(0, new ZodError([]))).toBe(false);
        expect(shouldRetryQuery(0, axiosLikeError(400))).toBe(false);
        expect(shouldRetryQuery(0, axiosLikeError(401))).toBe(false);
        expect(shouldRetryQuery(0, axiosLikeError(404))).toBe(false);
        expect(shouldRetryQuery(0, axiosLikeError(429))).toBe(false);
    });

    it('repete erros 5xx e de rede até duas vezes', () => {
        expect(shouldRetryQuery(0, axiosLikeError(500))).toBe(true);
        expect(shouldRetryQuery(1, axiosLikeError(503))).toBe(true);
        expect(shouldRetryQuery(2, axiosLikeError(500))).toBe(false);
        expect(shouldRetryQuery(0, new Error('network'))).toBe(true);
        expect(shouldRetryQuery(2, new Error('network'))).toBe(false);
    });

    it('cria um QueryClient com as opções padrão da aplicação', () => {
        const client = createAppQueryClient();
        const defaults = client.getDefaultOptions();
        expect(defaults.queries?.staleTime).toBe(30_000);
        expect(defaults.queries?.refetchOnWindowFocus).toBe(false);
        expect(defaults.queries?.retry).toBe(shouldRetryQuery);
    });
});

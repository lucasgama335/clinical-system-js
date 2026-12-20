import { useAuthStore } from '@/shared/stores/authStore';
import { beforeEach, describe, expect, it } from 'vitest';

describe('[UNIT TEST]: store de autenticação', () => {
    beforeEach(() => {
        useAuthStore.setState({ accessToken: null, status: 'loading' });
    });

    it('inicia em estado de carregamento sem token', () => {
        const state = useAuthStore.getState();
        expect(state.accessToken).toBeNull();
        expect(state.status).toBe('loading');
    });

    it('marca como autenticado ao definir o token', () => {
        useAuthStore.getState().setAccessToken('token-123');
        expect(useAuthStore.getState().accessToken).toBe('token-123');
        expect(useAuthStore.getState().status).toBe('authenticated');
    });

    it('marca como não autenticado ao limpar o token', () => {
        useAuthStore.getState().setAccessToken('token-123');
        useAuthStore.getState().clearAccessToken();
        expect(useAuthStore.getState().accessToken).toBeNull();
        expect(useAuthStore.getState().status).toBe('unauthenticated');
    });
});

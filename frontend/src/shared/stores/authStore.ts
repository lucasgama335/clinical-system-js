import { create } from 'zustand';

export type AuthStatus = 'authenticated' | 'unauthenticated' | 'loading';

interface AuthState {
    accessToken: string | null;
    status: AuthStatus;
    setAccessToken: (token: string) => void;
    clearAccessToken: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
    accessToken: null,
    status: 'loading', // Até o bootstrap via cookie responder, o estado da sessão é indefinido
    setAccessToken: (accessToken) => set({ accessToken, status: 'authenticated' }),
    clearAccessToken: () => set({ accessToken: null, status: 'unauthenticated' }),
}));

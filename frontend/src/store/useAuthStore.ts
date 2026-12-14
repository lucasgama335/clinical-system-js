import { create } from 'zustand';

type AuthStatus = 'authenticated' | 'unauthenticated' | 'loading';

interface AuthState {
    accessToken: string | null;
    status: AuthStatus;
    setAccessToken: (token: string) => void;
    clearAccessToken: () => void;
}
export const useAuthStore = create<AuthState>()((set) => ({
    accessToken: null,
    status: 'loading', // até o bootstrap responder, não sabemos se há sessão
    setAccessToken: (accessToken) => set({ accessToken, status: 'authenticated' }),
    clearAccessToken: () => set({ accessToken: null, status: 'unauthenticated' }),
}));

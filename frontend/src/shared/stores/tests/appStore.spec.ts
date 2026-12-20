import {
    DEFAULT_SIDEBAR_COLOR_SCHEME,
    DEFAULT_SIDEBAR_VARIANT,
    useAppStore,
} from '@/shared/stores/appStore';
import { DEFAULT_PRIMARY_COLOR } from '@/shared/utils/themeColor';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function resetAppStore() {
    useAppStore.setState({
        theme: 'light',
        primaryColor: DEFAULT_PRIMARY_COLOR,
        reducedMotion: false,
        seasonalEffectsEnabled: true,
        seasonalPreviewOverride: 'auto',
        sidebarCollapsed: false,
        sidebarVariant: DEFAULT_SIDEBAR_VARIANT,
        sidebarColorScheme: DEFAULT_SIDEBAR_COLOR_SCHEME,
        toasts: [],
    });
}

describe('[UNIT TEST]: store de preferências da aplicação', () => {
    beforeEach(() => {
        resetAppStore();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('atualiza o tema', () => {
        useAppStore.getState().setTheme('dark');
        expect(useAppStore.getState().theme).toBe('dark');
        useAppStore.getState().setTheme('system');
        expect(useAppStore.getState().theme).toBe('system');
    });

    it('normaliza a cor primária e ignora valores inválidos', () => {
        useAppStore.getState().setPrimaryColor('#ABC');
        expect(useAppStore.getState().primaryColor).toBe('#aabbcc');

        useAppStore.getState().setPrimaryColor('invalida');
        expect(useAppStore.getState().primaryColor).toBe('#aabbcc');

        useAppStore.getState().resetPrimaryColor();
        expect(useAppStore.getState().primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
    });

    it('atualiza preferências de movimento e sazonais', () => {
        useAppStore.getState().setReducedMotion(true);
        useAppStore.getState().setSeasonalEffectsEnabled(false);
        useAppStore.getState().setSeasonalPreviewOverride('christmas');

        const state = useAppStore.getState();
        expect(state.reducedMotion).toBe(true);
        expect(state.seasonalEffectsEnabled).toBe(false);
        expect(state.seasonalPreviewOverride).toBe('christmas');
    });

    it('alterna e redefine o estilo da barra lateral', () => {
        useAppStore.getState().toggleSidebar();
        expect(useAppStore.getState().sidebarCollapsed).toBe(true);
        useAppStore.getState().toggleSidebar();
        expect(useAppStore.getState().sidebarCollapsed).toBe(false);

        useAppStore.getState().setSidebarVariant('docked');
        useAppStore.getState().setSidebarColorScheme('neutral');
        useAppStore.getState().resetSidebarStyle();

        expect(useAppStore.getState().sidebarVariant).toBe(DEFAULT_SIDEBAR_VARIANT);
        expect(useAppStore.getState().sidebarColorScheme).toBe(DEFAULT_SIDEBAR_COLOR_SCHEME);
    });

    it('persiste apenas as preferências de UI no localStorage', () => {
        useAppStore.getState().setTheme('dark');
        useAppStore.getState().addToast({ title: 'Teste', variant: 'info' });

        const raw = window.localStorage.getItem('vertice-preferences');
        expect(raw).not.toBeNull();
        const persisted = JSON.parse(raw as string) as {
            state: Record<string, unknown>;
        };
        expect(persisted.state.theme).toBe('dark');
        expect(persisted.state).not.toHaveProperty('toasts');
    });

    it('adiciona e remove toasts', () => {
        useAppStore.getState().addToast({ title: 'Salvo', variant: 'success' });
        const [toast] = useAppStore.getState().toasts;
        expect(toast.title).toBe('Salvo');
        expect(toast.id).toBeTruthy();

        useAppStore.getState().dismissToast(toast.id);
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });

    it('mantém no máximo três toasts visíveis', () => {
        for (let i = 0; i < 5; i += 1) {
            useAppStore.getState().addToast({ title: `Toast ${i}`, variant: 'info' });
        }

        const toasts = useAppStore.getState().toasts;
        expect(toasts).toHaveLength(3);
        expect(toasts.map((toast) => toast.title)).toEqual(['Toast 2', 'Toast 3', 'Toast 4']);
    });

    it('remove o toast automaticamente após o tempo configurado', () => {
        vi.useFakeTimers();
        useAppStore.getState().addToast({ title: 'Temporário', variant: 'info' });
        expect(useAppStore.getState().toasts).toHaveLength(1);

        vi.advanceTimersByTime(4200);
        expect(useAppStore.getState().toasts).toHaveLength(0);
    });
});

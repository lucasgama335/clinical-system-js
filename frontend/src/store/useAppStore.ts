import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SeasonalOverrideMode, SidebarVariant, ThemeMode, ToastItem } from '../types';
import { DEFAULT_PRIMARY_COLOR, normalizeHex } from '../utils/themeColor';

interface PersistedUiPreferences {
    theme: ThemeMode;
    primaryColor: string;
    reducedMotion: boolean;
    seasonalEffectsEnabled: boolean;
    seasonalPreviewOverride: SeasonalOverrideMode;
    sidebarCollapsed: boolean;
    sidebarVariant: SidebarVariant;
}

interface AppState extends PersistedUiPreferences {
    // Ephemeral UI notifications (in-memory only)
    toasts: ToastItem[];

    // Theme, Layout & Accessibility actions
    setTheme: (theme: ThemeMode) => void;
    setPrimaryColor: (hex: string) => void;
    resetPrimaryColor: () => void;
    setReducedMotion: (enabled: boolean) => void;
    setSeasonalEffectsEnabled: (enabled: boolean) => void;
    setSeasonalPreviewOverride: (mode: SeasonalOverrideMode) => void;
    toggleSidebar: () => void;
    setSidebarCollapsed: (collapsed: boolean) => void;
    setSidebarVariant: (variant: SidebarVariant) => void;

    // Toast actions
    addToast: (toast: Omit<ToastItem, 'id'>) => void;
    dismissToast: (id: string) => void;
}

function createToastId(): string {
    return `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const useAppStore = create<AppState>()(
    persist(
        (set, get) => ({
            theme: 'light',
            primaryColor: DEFAULT_PRIMARY_COLOR,
            reducedMotion: false,
            seasonalEffectsEnabled: true,
            seasonalPreviewOverride: 'auto',
            sidebarCollapsed: false,
            sidebarVariant: 'floating',
            toasts: [],

            setTheme: (theme) => set({ theme }),
            setPrimaryColor: (hex) => {
                const normalized = normalizeHex(hex);
                if (normalized) {
                    set({ primaryColor: normalized });
                }
            },
            resetPrimaryColor: () => set({ primaryColor: DEFAULT_PRIMARY_COLOR }),
            setReducedMotion: (reducedMotion) => set({ reducedMotion }),
            setSeasonalEffectsEnabled: (seasonalEffectsEnabled) => set({ seasonalEffectsEnabled }),
            setSeasonalPreviewOverride: (seasonalPreviewOverride) =>
                set({ seasonalPreviewOverride }),
            toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
            setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
            setSidebarVariant: (sidebarVariant) => set({ sidebarVariant }),

            addToast: (toast) => {
                const id = createToastId();
                set((state) => ({
                    toasts: [...state.toasts, { ...toast, id }].slice(-3),
                }));
                setTimeout(() => {
                    get().dismissToast(id);
                }, 4200);
            },

            dismissToast: (id) =>
                set((state) => ({
                    toasts: state.toasts.filter((t) => t.id !== id),
                })),
        }),
        {
            name: 'vertice-preferences',
            partialize: (state): PersistedUiPreferences => ({
                theme: state.theme,
                primaryColor: state.primaryColor,
                reducedMotion: state.reducedMotion,
                seasonalEffectsEnabled: state.seasonalEffectsEnabled,
                seasonalPreviewOverride: state.seasonalPreviewOverride,
                sidebarCollapsed: state.sidebarCollapsed,
                sidebarVariant: state.sidebarVariant,
            }),
        },
    ),
);

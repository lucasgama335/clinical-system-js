import type {
    SeasonalOverrideMode,
    SidebarColorScheme,
    SidebarVariant,
    ThemeMode,
    ToastItem,
} from '@/shared/types/ui';
import { DEFAULT_PRIMARY_COLOR, normalizeHex } from '@/shared/utils/themeColor';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const DEFAULT_SIDEBAR_VARIANT: SidebarVariant = 'floating';
export const DEFAULT_SIDEBAR_COLOR_SCHEME: SidebarColorScheme = 'primary';

interface PersistedUiPreferences {
    theme: ThemeMode;
    primaryColor: string;
    reducedMotion: boolean;
    seasonalEffectsEnabled: boolean;
    seasonalPreviewOverride: SeasonalOverrideMode;
    sidebarCollapsed: boolean;
    sidebarVariant: SidebarVariant;
    sidebarColorScheme: SidebarColorScheme;
}

interface AppState extends PersistedUiPreferences {
    toasts: ToastItem[];
    setTheme: (theme: ThemeMode) => void;
    setPrimaryColor: (hex: string) => void;
    resetPrimaryColor: () => void;
    setReducedMotion: (enabled: boolean) => void;
    setSeasonalEffectsEnabled: (enabled: boolean) => void;
    setSeasonalPreviewOverride: (mode: SeasonalOverrideMode) => void;
    toggleSidebar: () => void;
    setSidebarCollapsed: (collapsed: boolean) => void;
    setSidebarVariant: (variant: SidebarVariant) => void;
    setSidebarColorScheme: (scheme: SidebarColorScheme) => void;
    resetSidebarStyle: () => void;
    addToast: (toast: Omit<ToastItem, 'id'>) => void;
    dismissToast: (id: string) => void;
}

const TOAST_DURATION_MS = 4200;
const MAX_VISIBLE_TOASTS = 3;
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function createToastId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function clearToastTimer(id: string): void {
    const timer = toastTimers.get(id);
    if (timer !== undefined) {
        clearTimeout(timer);
        toastTimers.delete(id);
    }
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
            sidebarVariant: DEFAULT_SIDEBAR_VARIANT,
            sidebarColorScheme: DEFAULT_SIDEBAR_COLOR_SCHEME,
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
            setSidebarColorScheme: (sidebarColorScheme) => set({ sidebarColorScheme }),
            resetSidebarStyle: () =>
                set({
                    sidebarVariant: DEFAULT_SIDEBAR_VARIANT,
                    sidebarColorScheme: DEFAULT_SIDEBAR_COLOR_SCHEME,
                }),
            addToast: (toast) => {
                const id = createToastId();
                set((state) => {
                    const nextToasts = [...state.toasts, { ...toast, id }];
                    const overflowCount = Math.max(0, nextToasts.length - MAX_VISIBLE_TOASTS);
                    for (let i = 0; i < overflowCount; i += 1) {
                        clearToastTimer(nextToasts[i].id);
                    }
                    return { toasts: nextToasts.slice(-MAX_VISIBLE_TOASTS) };
                });
                const timer = setTimeout(() => {
                    toastTimers.delete(id);
                    get().dismissToast(id);
                }, TOAST_DURATION_MS);
                toastTimers.set(id, timer);
            },
            dismissToast: (id) => {
                clearToastTimer(id);
                set((state) => ({
                    toasts: state.toasts.filter((t) => t.id !== id),
                }));
            },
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
                sidebarColorScheme: state.sidebarColorScheme,
            }),
        },
    ),
);

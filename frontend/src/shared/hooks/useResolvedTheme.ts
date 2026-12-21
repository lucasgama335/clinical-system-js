import { useAppStore } from '@/shared/stores/appStore';
import { useSyncExternalStore } from 'react';

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)';

function subscribeSystemDarkMode(callback: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const media = window.matchMedia(DARK_MEDIA_QUERY);
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
}

function getSystemDarkModeSnapshot(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(DARK_MEDIA_QUERY).matches;
}

function getServerSnapshot(): boolean {
    return false;
}

export function useResolvedTheme() {
    const theme = useAppStore((s) => s.theme);
    const setTheme = useAppStore((s) => s.setTheme);
    const systemPrefersDark = useSyncExternalStore(
        subscribeSystemDarkMode,
        getSystemDarkModeSnapshot,
        getServerSnapshot,
    );

    const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark);

    const toggleTheme = () => {
        setTheme(isDark ? 'light' : 'dark');
    };

    return { theme, isDark, setTheme, toggleTheme };
}

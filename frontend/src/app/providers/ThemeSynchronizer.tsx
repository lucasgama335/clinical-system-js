import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import { useAppStore } from '@/shared/stores/appStore';
import { applyPrimaryColorToDocument, DEFAULT_PRIMARY_COLOR } from '@/shared/utils/themeColor';
import { useEffect } from 'react';

export function ThemeSynchronizer() {
    const { isDark } = useResolvedTheme();
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;

    useEffect(() => {
        document.documentElement.classList.toggle('dark', isDark);
    }, [isDark]);

    useEffect(() => {
        applyPrimaryColorToDocument(primaryColor);
    }, [primaryColor]);

    return null;
}

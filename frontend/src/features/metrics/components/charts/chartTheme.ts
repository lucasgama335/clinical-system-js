import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import type { CSSProperties } from 'react';

export function useChartTheme() {
    const { isDark } = useResolvedTheme();

    const tooltipStyle: CSSProperties = {
        borderRadius: 12,
        border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`,
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 12,
        boxShadow: isDark
            ? '0 10px 30px rgba(0, 0, 0, 0.35)'
            : '0 10px 30px rgba(15, 23, 42, 0.08)',
    };

    return {
        isDark,
        axisColor: isDark ? '#94a3b8' : '#64748b',
        gridColor: isDark ? '#1e293b' : '#e2e8f0',
        tooltipStyle,
        tooltipItemStyle: {
            color: isDark ? '#e2e8f0' : '#0f172a',
            fontSize: 12,
        } satisfies CSSProperties,
        tooltipLabelStyle: {
            color: isDark ? '#cbd5e1' : '#475569',
            fontWeight: 600,
            marginBottom: 4,
        } satisfies CSSProperties,
    };
}

export const METRICS_CHART_PALETTE = [
    'var(--color-brand-600, #264075)',
    '#2563eb',
    '#0f766e',
    '#7c3aed',
    '#b45309',
    '#be123c',
    '#0891b2',
    '#475569',
    '#65a30d',
    '#c026d3',
] as const;

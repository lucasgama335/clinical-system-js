import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useEffectiveSeasonalOverride } from '../hooks/useEffectiveSeasonalOverride';
import { resolveActiveSeasonalTheme } from '../utils/seasonal';

const NewYearScene = lazy(() =>
    import('./scenes/NewYearScene').then((m) => ({ default: m.NewYearScene })),
);
const CarnivalScene = lazy(() =>
    import('./scenes/CarnivalScene').then((m) => ({ default: m.CarnivalScene })),
);
const EasterScene = lazy(() =>
    import('./scenes/EasterScene').then((m) => ({ default: m.EasterScene })),
);
const SaoJoaoScene = lazy(() =>
    import('./scenes/SaoJoaoScene').then((m) => ({ default: m.SaoJoaoScene })),
);
const HalloweenScene = lazy(() =>
    import('./scenes/HalloweenScene').then((m) => ({ default: m.HalloweenScene })),
);
const ChristmasScene = lazy(() =>
    import('./scenes/ChristmasScene').then((m) => ({ default: m.ChristmasScene })),
);

export function SeasonalEffects() {
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useEffectiveSeasonalOverride();
    const reducedMotion = useAppStore((s) => s.reducedMotion);

    const activeTheme = resolveActiveSeasonalTheme(seasonalEffectsEnabled, seasonalPreviewOverride);

    const [isTabHidden, setIsTabHidden] = useState(() =>
        typeof document !== 'undefined' ? document.hidden : false,
    );

    useEffect(() => {
        if (!activeTheme) return;

        const handleVisibilityChange = () => {
            setIsTabHidden(document.hidden);
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [activeTheme]);

    if (!activeTheme) return null;

    return (
        <div
            data-testid="seasonal-effects"
            data-seasonal-theme={activeTheme}
            data-reduced-motion={reducedMotion ? 'true' : 'false'}
            data-paused={isTabHidden ? 'true' : 'false'}
            aria-hidden="true"
            className={cn(
                'pointer-events-none fixed inset-0 z-40 overflow-hidden select-none',
                isTabHidden && 'seasonal-paused',
            )}
        >
            <Suspense fallback={null}>
                {activeTheme === 'new-year' && <NewYearScene reducedMotion={reducedMotion} />}
                {activeTheme === 'carnival' && <CarnivalScene reducedMotion={reducedMotion} />}
                {activeTheme === 'easter' && <EasterScene reducedMotion={reducedMotion} />}
                {activeTheme === 'sao-joao' && <SaoJoaoScene reducedMotion={reducedMotion} />}
                {activeTheme === 'halloween' && <HalloweenScene reducedMotion={reducedMotion} />}
                {activeTheme === 'christmas' && <ChristmasScene reducedMotion={reducedMotion} />}
            </Suspense>
        </div>
    );
}

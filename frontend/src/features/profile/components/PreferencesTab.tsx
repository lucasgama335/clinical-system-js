import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import type { DefaultDashboard } from '@/features/auth/types';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import { getActiveSeasonalThemeForDate, SEASONAL_THEMES } from '@/features/seasonal/utils/seasonal';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import {
    DEFAULT_SIDEBAR_COLOR_SCHEME,
    DEFAULT_SIDEBAR_VARIANT,
    useAppStore,
} from '@/shared/stores/appStore';
import type { ThemeMode } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import {
    DEFAULT_PRIMARY_COLOR,
    normalizeHex,
    PRIMARY_COLOR_PRESETS,
} from '@/shared/utils/themeColor';
import {
    Accessibility,
    Monitor,
    Moon,
    PanelLeft,
    SlidersHorizontal,
    Sparkles,
    Sun,
    type LucideIcon,
} from 'lucide-react';
import { AccessibilitySection } from './preferences/AccessibilitySection';
import { AppearanceSection } from './preferences/AppearanceSection';
import { DefaultDashboardSection } from './preferences/DefaultDashboardSection';
import { PrimaryColorSection } from './preferences/PrimaryColorSection';
import { SeasonalPreferencesSection } from './preferences/SeasonalPreferencesSection';
import { SidebarPreferencesSection } from './preferences/SidebarPreferencesSection';

const THEME_SUMMARY: Record<ThemeMode, { label: string; icon: LucideIcon }> = {
    light: { label: 'Claro', icon: Sun },
    dark: { label: 'Escuro', icon: Moon },
    system: { label: 'Sistema', icon: Monitor },
};

function SummaryItem({
    icon: Icon,
    swatchHex,
    label,
    value,
    className,
}: {
    icon?: LucideIcon;
    swatchHex?: string;
    label: string;
    value: string;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 shadow-xs dark:border-slate-700/70 dark:bg-slate-900/70',
                className,
            )}
        >
            {swatchHex ? (
                <span
                    aria-hidden="true"
                    style={{ backgroundColor: swatchHex }}
                    className="h-7 w-7 shrink-0 rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                />
            ) : (
                Icon && (
                    <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200"
                    >
                        <Icon className="h-3.5 w-3.5" />
                    </span>
                )
            )}
            <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {label}
                </dt>
                <dd
                    className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100"
                    title={value}
                >
                    {value}
                </dd>
            </div>
        </div>
    );
}

export function PreferencesTab() {
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const { data: currentUser } = useCurrentUser();
    const canAccessAdministrative = !loadingPermissions && can(PERMISSIONS.DASHBOARD_ADMIN);
    const defaultDashboard: DefaultDashboard = currentUser?.defaultDashboard ?? 'professional';
    const { isDark } = useResolvedTheme();
    const theme = useAppStore((s) => s.theme);
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || DEFAULT_SIDEBAR_VARIANT;
    const sidebarColorScheme =
        useAppStore((s) => s.sidebarColorScheme) || DEFAULT_SIDEBAR_COLOR_SCHEME;
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const effectiveSeasonalOverride = useEffectiveSeasonalOverride();

    const currentHex = normalizeHex(primaryColor) ?? DEFAULT_PRIMARY_COLOR;
    const themeSummary = THEME_SUMMARY[theme] ?? THEME_SUMMARY.light;
    const preset = PRIMARY_COLOR_PRESETS.find((item) => item.hex.toLowerCase() === currentHex);
    const colorSummary = preset ? preset.name : 'Personalizada';
    const effectiveSidebarColorScheme = isDark ? 'neutral' : sidebarColorScheme;
    const sidebarSummary = `${sidebarVariant === 'docked' ? 'Acoplada' : 'Flutuante'} · ${
        effectiveSidebarColorScheme === 'primary' ? 'Cor primária' : 'Neutra'
    }`;
    const naturalTheme = getActiveSeasonalThemeForDate();
    const seasonalSummary = !seasonalEffectsEnabled
        ? 'Desativados'
        : effectiveSeasonalOverride !== 'auto'
          ? `Teste · ${SEASONAL_THEMES[effectiveSeasonalOverride].label}`
          : naturalTheme
            ? `Automático · ${SEASONAL_THEMES[naturalTheme].label}`
            : 'Automático';

    return (
        <div
            role="tabpanel"
            id="profile-panel-preferences"
            aria-labelledby="profile-tab-preferences"
            className="space-y-5"
        >
            <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-linear-to-r from-brand-50/90 via-sky-50/40 to-transparent dark:from-brand-500/10 dark:via-sky-500/5 dark:to-transparent"
                />
                <div className="relative space-y-4">
                    <div className="flex items-start gap-3.5">
                        <span
                            aria-hidden="true"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm dark:bg-brand-500"
                        >
                            <SlidersHorizontal className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                                Preferências do sistema
                            </h2>
                            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                                Ajuste a aparência, a navegação e a acessibilidade para este
                                navegador. As mudanças são aplicadas na hora; o dashboard inicial
                                fica salvo na sua conta.
                            </p>
                        </div>
                    </div>
                    <dl
                        aria-label="Resumo das preferências atuais"
                        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5"
                    >
                        <SummaryItem
                            icon={themeSummary.icon}
                            label="Tema"
                            value={themeSummary.label}
                        />
                        <SummaryItem
                            swatchHex={currentHex}
                            label="Cor de destaque"
                            value={colorSummary}
                        />
                        <SummaryItem icon={PanelLeft} label="Navegação" value={sidebarSummary} />
                        <SummaryItem icon={Sparkles} label="Sazonais" value={seasonalSummary} />
                        <SummaryItem
                            icon={Accessibility}
                            label="Animações"
                            value={reducedMotion ? 'Reduzidas' : 'Padrão'}
                            className="col-span-2 sm:col-span-1"
                        />
                    </dl>
                </div>
            </section>

            {canAccessAdministrative && (
                <DefaultDashboardSection currentDefaultDashboard={defaultDashboard} />
            )}
            <AppearanceSection />
            <PrimaryColorSection />
            <SidebarPreferencesSection />
            <SeasonalPreferencesSection />
            <AccessibilitySection />
        </div>
    );
}

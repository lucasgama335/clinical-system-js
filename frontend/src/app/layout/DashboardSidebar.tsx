import { APP_ROUTES } from '@/app/router/routeMeta';
import { useAppointmentAccess } from '@/features/appointments/api/appointmentsApi';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientAccess } from '@/features/patients/api/patientAccessGrantsApi';
import {
    SeasonalLogoAccent,
    type SeasonalLogoAccentTone,
} from '@/features/seasonal/components/SeasonalLogoAccent';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import { resolveActiveSeasonalTheme, SEASONAL_THEMES } from '@/features/seasonal/utils/seasonal';
import { APP_NAME, APP_NAME_INITIAL } from '@/shared/config/appConfig';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import {
    DEFAULT_SIDEBAR_COLOR_SCHEME,
    DEFAULT_SIDEBAR_VARIANT,
    useAppStore,
} from '@/shared/stores/appStore';
import type { SeasonalThemeId } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { buildBrandPalette, DEFAULT_PRIMARY_COLOR } from '@/shared/utils/themeColor';
import {
    Egg,
    Flame,
    Ghost,
    PanelLeftClose,
    PanelLeftOpen,
    PartyPopper,
    Snowflake,
    Sparkles,
    X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { filterVisibleNavGroups, SIDEBAR_NAV_GROUPS } from './dashboardNav';
import { SidebarNav } from './SidebarNav';

const APP_VERSION = '1.0.0';

const SEASONAL_FOOTER_ICONS: Record<SeasonalThemeId, typeof Snowflake> = {
    'new-year': Sparkles,
    carnival: PartyPopper,
    easter: Egg,
    'sao-joao': Flame,
    halloween: Ghost,
    christmas: Snowflake,
};

interface DashboardSidebarProps {
    mobileOpen: boolean;
    onCloseMobile: () => void;
}

function SidebarFooter({
    collapsed,
    isBrand,
    activeSeasonalTheme,
}: {
    collapsed: boolean;
    isBrand: boolean;
    activeSeasonalTheme: SeasonalThemeId | null;
}) {
    const ActiveSeasonalIcon = activeSeasonalTheme
        ? SEASONAL_FOOTER_ICONS[activeSeasonalTheme]
        : null;
    const activeSeasonalMeta = activeSeasonalTheme ? SEASONAL_THEMES[activeSeasonalTheme] : null;
    return (
        <div
            className={cn(
                'shrink-0 border-t py-3',
                isBrand ? 'border-brand-fg/15' : 'border-slate-200/80 dark:border-slate-800',
                collapsed ? 'px-2 text-center' : 'px-4 flex items-center justify-between gap-2',
            )}
        >
            <p
                title={`Versão atual do sistema: v${APP_VERSION}`}
                className={cn(
                    'text-[11px] font-medium font-mono tabular-nums whitespace-nowrap truncate',
                    isBrand ? 'text-brand-fg/75' : 'text-slate-500 dark:text-slate-400',
                )}
            >
                {collapsed ? `v${APP_VERSION}` : `Versão ${APP_VERSION}`}
            </p>
            {activeSeasonalMeta && ActiveSeasonalIcon && !collapsed && (
                <span
                    data-testid="sidebar-seasonal-greeting"
                    className={cn(
                        'inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap shrink-0',
                        isBrand ? 'text-brand-fg/75' : 'text-slate-500 dark:text-slate-400',
                    )}
                >
                    <ActiveSeasonalIcon
                        className="h-3 w-3 shrink-0"
                        style={{ color: activeSeasonalMeta.swatchHex }}
                        aria-hidden="true"
                    />
                    <span>{activeSeasonalMeta.greeting}</span>
                </span>
            )}
        </div>
    );
}

export function DashboardSidebar({ mobileOpen, onCloseMobile }: DashboardSidebarProps) {
    const {
        data: myPermissionsData,
        isLoading: loadingMyPermissions,
        can,
        canAny,
    } = useMyPermissions();
    const hasExplicitAppointmentPerms = canAny([
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_SHOW_ALL,
        PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE,
    ]);
    const hasExplicitPatientPerms = canAny([
        PERMISSIONS.PATIENTS_SHOW,
        PERMISSIONS.PATIENTS_SHOW_ALL,
        PERMISSIONS.PATIENTS_GRANTS_MANAGE,
        PERMISSIONS.PATIENTS_CREATE,
    ]);
    const { data: appointmentAccess } = useAppointmentAccess(
        Boolean(myPermissionsData) && !loadingMyPermissions && !hasExplicitAppointmentPerms,
    );
    const { data: patientAccess } = usePatientAccess(
        Boolean(myPermissionsData) && !loadingMyPermissions && !hasExplicitPatientPerms,
    );
    const { isDark } = useResolvedTheme();
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;
    const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || DEFAULT_SIDEBAR_VARIANT;
    const sidebarColorScheme =
        useAppStore((s) => s.sidebarColorScheme) || DEFAULT_SIDEBAR_COLOR_SCHEME;
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useEffectiveSeasonalOverride();
    const toggleSidebar = useAppStore((s) => s.toggleSidebar);
    const setSidebarCollapsed = useAppStore((s) => s.setSidebarCollapsed);
    const [openDropdownIds, setOpenDropdownIds] = useState<Record<string, boolean>>({});
    const isBrandSidebar = !isDark && sidebarColorScheme === 'primary';
    const effectiveColorScheme = isBrandSidebar ? 'primary' : 'neutral';
    const logoAccentTone: SeasonalLogoAccentTone = isBrandSidebar
        ? buildBrandPalette(primaryColor).fg === '#ffffff'
            ? 'on-dark'
            : 'on-light'
        : isDark
          ? 'on-dark'
          : 'on-light';
    const visibleNavGroups = filterVisibleNavGroups(
        SIDEBAR_NAV_GROUPS,
        can,
        Boolean(appointmentAccess?.canAccess),
        Boolean(patientAccess?.canAccess),
    );
    const activeSeasonalTheme = resolveActiveSeasonalTheme(
        seasonalEffectsEnabled,
        seasonalPreviewOverride,
    );

    useEffect(() => {
        if (!mobileOpen) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onCloseMobile();
            }
        };
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleEscape);
        };
    }, [mobileOpen, onCloseMobile]);

    const handleToggleDesktopDropdown = (dropdownId: string, defaultExpanded: boolean) => {
        if (sidebarCollapsed) {
            setSidebarCollapsed(false);
            setOpenDropdownIds((prev) => ({ ...prev, [dropdownId]: true }));
            return;
        }
        setOpenDropdownIds((prev) => ({
            ...prev,
            [dropdownId]: !(prev[dropdownId] ?? defaultExpanded),
        }));
    };

    const handleToggleMobileDropdown = (dropdownId: string, defaultExpanded: boolean) => {
        setOpenDropdownIds((prev) => ({
            ...prev,
            [dropdownId]: !(prev[dropdownId] ?? defaultExpanded),
        }));
    };

    return (
        <>
            <aside
                aria-label="Navegação lateral principal"
                data-testid="desktop-sidebar"
                data-collapsed={sidebarCollapsed ? 'true' : 'false'}
                data-variant={sidebarVariant}
                data-color-scheme={effectiveColorScheme}
                className={cn(
                    'hidden lg:fixed lg:z-30 lg:flex lg:flex-col transition-[width,top,bottom,left,border-radius,background-color] duration-200 ease-out overflow-hidden',
                    isBrandSidebar
                        ? 'sidebar-brand bg-brand-700 text-brand-fg'
                        : 'bg-white dark:bg-slate-900',
                    sidebarVariant === 'docked'
                        ? isBrandSidebar
                            ? 'lg:inset-y-0 lg:left-0 rounded-none border-r border-brand-800/40 dark:border-brand-fg/10'
                            : 'lg:inset-y-0 lg:left-0 rounded-none border-r border-slate-200/90 dark:border-slate-800'
                        : isBrandSidebar
                          ? 'lg:top-4 lg:bottom-4 lg:left-4 rounded-2xl border border-brand-800/40 dark:border-brand-fg/10'
                          : 'lg:top-4 lg:bottom-4 lg:left-4 rounded-2xl border border-slate-200/90 dark:border-slate-800',
                    sidebarCollapsed ? 'lg:w-19' : 'lg:w-64',
                )}
            >
                <div
                    className={cn(
                        'flex items-center border-b shrink-0',
                        isBrandSidebar
                            ? 'border-brand-fg/15'
                            : 'border-slate-200/80 dark:border-slate-800',
                        sidebarCollapsed
                            ? 'flex-col gap-2 pt-4 pb-3.5 px-2'
                            : 'h-16 justify-between px-4',
                    )}
                >
                    <Link
                        to={APP_ROUTES.home}
                        aria-label={`${APP_NAME} — Página Inicial`}
                        title={APP_NAME}
                        className="flex items-center gap-2.5 whitespace-nowrap min-w-0"
                    >
                        <span
                            className={cn(
                                'relative flex h-9 w-9 items-center justify-center rounded-xl font-display font-bold text-sm shrink-0',
                                isBrandSidebar
                                    ? 'bg-brand-fg/15 text-brand-fg ring-1 ring-brand-fg/30'
                                    : 'bg-brand-700 text-brand-fg',
                            )}
                        >
                            {APP_NAME_INITIAL}
                            {activeSeasonalTheme && (
                                <SeasonalLogoAccent
                                    theme={activeSeasonalTheme}
                                    tone={logoAccentTone}
                                    className="absolute -top-2 -left-1 h-5 w-6 -rotate-6"
                                />
                            )}
                        </span>
                        {!sidebarCollapsed && (
                            <span
                                className={cn(
                                    'font-display text-lg font-bold tracking-tight',
                                    isBrandSidebar
                                        ? 'text-brand-fg'
                                        : 'text-slate-900 dark:text-white',
                                )}
                            >
                                {APP_NAME}
                            </span>
                        )}
                    </Link>
                    <button
                        type="button"
                        onClick={toggleSidebar}
                        aria-expanded={!sidebarCollapsed}
                        aria-label={
                            sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'
                        }
                        title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
                        className={cn(
                            'flex min-h-10 min-w-10 items-center justify-center rounded-xl cursor-pointer transition-colors shrink-0',
                            isBrandSidebar
                                ? 'text-brand-fg/75 hover:bg-brand-fg/15 hover:text-brand-fg'
                                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
                        )}
                    >
                        {sidebarCollapsed ? (
                            <PanelLeftOpen className="h-4.5 w-4.5" aria-hidden="true" />
                        ) : (
                            <PanelLeftClose className="h-4.5 w-4.5" aria-hidden="true" />
                        )}
                    </button>
                </div>
                <div
                    data-testid="sidebar-scroll-area"
                    className={cn(
                        'sidebar-scroll flex flex-1 flex-col overflow-y-auto py-4',
                        sidebarCollapsed ? 'px-2.5' : 'px-3',
                    )}
                >
                    <SidebarNav
                        groups={visibleNavGroups}
                        collapsed={sidebarCollapsed}
                        isBrand={isBrandSidebar}
                        idPrefix="desktop-sidebar-dropdown"
                        openDropdownIds={openDropdownIds}
                        onToggleDropdown={handleToggleDesktopDropdown}
                    />
                </div>
                <SidebarFooter
                    collapsed={sidebarCollapsed}
                    isBrand={isBrandSidebar}
                    activeSeasonalTheme={activeSeasonalTheme}
                />
            </aside>
            <AnimatePresence>
                {mobileOpen && (
                    <div className="fixed inset-0 z-50 lg:hidden">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            onClick={onCloseMobile}
                            aria-hidden="true"
                            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
                        />
                        <motion.aside
                            id="mobile-navigation-drawer"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Menu lateral completo"
                            data-testid="mobile-sidebar"
                            data-color-scheme={effectiveColorScheme}
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                            className={cn(
                                'fixed inset-y-0 left-0 z-10 flex w-72 max-w-[85vw] flex-col border-r shadow-2xl pb-safe',
                                isBrandSidebar
                                    ? 'sidebar-brand border-brand-fg/15 bg-brand-700 text-brand-fg'
                                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                            )}
                        >
                            <div
                                className={cn(
                                    'flex h-14 items-center justify-between border-b px-4 shrink-0',
                                    isBrandSidebar
                                        ? 'border-brand-fg/15'
                                        : 'border-slate-200/80 dark:border-slate-800',
                                )}
                            >
                                <Link
                                    to={APP_ROUTES.home}
                                    onClick={onCloseMobile}
                                    aria-label={`${APP_NAME} — Página Inicial`}
                                    className="flex items-center gap-2.5 whitespace-nowrap min-w-0"
                                >
                                    <span
                                        className={cn(
                                            'relative flex h-8 w-8 items-center justify-center rounded-lg font-display font-bold text-sm shrink-0',
                                            isBrandSidebar
                                                ? 'bg-brand-fg/15 text-brand-fg ring-1 ring-brand-fg/30'
                                                : 'bg-brand-700 text-brand-fg',
                                        )}
                                    >
                                        {APP_NAME_INITIAL}
                                        {activeSeasonalTheme && (
                                            <SeasonalLogoAccent
                                                theme={activeSeasonalTheme}
                                                tone={logoAccentTone}
                                                className="absolute -top-1.5 -left-1 h-4 w-5 -rotate-6"
                                            />
                                        )}
                                    </span>
                                    <span
                                        className={cn(
                                            'font-display text-base font-bold tracking-tight',
                                            isBrandSidebar
                                                ? 'text-brand-fg'
                                                : 'text-slate-900 dark:text-white',
                                        )}
                                    >
                                        {APP_NAME}
                                    </span>
                                </Link>
                                <button
                                    type="button"
                                    onClick={onCloseMobile}
                                    aria-label="Fechar menu lateral"
                                    className={cn(
                                        'flex min-h-10 min-w-10 items-center justify-center rounded-xl cursor-pointer transition-colors',
                                        isBrandSidebar
                                            ? 'text-brand-fg/75 hover:bg-brand-fg/15 hover:text-brand-fg'
                                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
                                    )}
                                >
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>
                            </div>
                            <div className="sidebar-scroll flex flex-1 flex-col overflow-y-auto px-3 py-4">
                                <SidebarNav
                                    groups={visibleNavGroups}
                                    collapsed={false}
                                    isBrand={isBrandSidebar}
                                    idPrefix="mobile-sidebar-dropdown"
                                    openDropdownIds={openDropdownIds}
                                    onToggleDropdown={handleToggleMobileDropdown}
                                    onNavigate={onCloseMobile}
                                />
                            </div>
                            <SidebarFooter
                                collapsed={false}
                                isBrand={isBrandSidebar}
                                activeSeasonalTheme={activeSeasonalTheme}
                            />
                        </motion.aside>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}

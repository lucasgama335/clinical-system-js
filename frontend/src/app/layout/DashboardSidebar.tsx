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
        <div className="shrink-0 px-3 pb-3 pt-2">
            <div
                className={cn(
                    'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors',
                    isBrand
                        ? 'border-brand-fg/15 bg-brand-fg/8'
                        : 'border-slate-200/80 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-950/50',
                    collapsed && 'justify-center px-2',
                )}
            >
                <p
                    title={`Versão atual do sistema: v${APP_VERSION}`}
                    className={cn(
                        'inline-flex items-center gap-1.5 text-[10px] font-mono font-medium tabular-nums whitespace-nowrap truncate',
                        isBrand ? 'text-brand-fg/75' : 'text-slate-500 dark:text-slate-400',
                    )}
                >
                    <span
                        className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full motion-safe:animate-pulse',
                            isBrand ? 'bg-brand-fg/80' : 'bg-brand-500 dark:bg-brand-400',
                        )}
                        aria-hidden="true"
                    />
                    {collapsed ? `v${APP_VERSION}` : `Versão ${APP_VERSION}`}
                </p>
                <AnimatePresence initial={false} mode="popLayout">
                    {activeSeasonalMeta && ActiveSeasonalIcon && !collapsed && (
                        <motion.span
                            key={activeSeasonalTheme}
                            data-testid="sidebar-seasonal-greeting"
                            initial={{ opacity: 0, x: 6 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 6 }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-1 text-[10px] font-medium whitespace-nowrap',
                                isBrand ? 'text-brand-fg/75' : 'text-slate-500 dark:text-slate-400',
                            )}
                        >
                            <ActiveSeasonalIcon
                                className="h-3 w-3 shrink-0"
                                style={{ color: activeSeasonalMeta.swatchHex }}
                                aria-hidden="true"
                            />
                            <span>{activeSeasonalMeta.greeting}</span>
                        </motion.span>
                    )}
                </AnimatePresence>
            </div>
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
                    'relative hidden overflow-hidden lg:fixed lg:z-30 lg:flex lg:flex-col transition-[width,top,bottom,left,border-radius,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
                    isBrandSidebar
                        ? 'sidebar-brand bg-brand-700 text-brand-fg'
                        : 'bg-linear-to-b from-white via-white to-slate-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950/80',
                    sidebarVariant === 'docked'
                        ? isBrandSidebar
                            ? 'lg:inset-y-0 lg:left-0 rounded-none border-r border-brand-800/40 dark:border-brand-fg/10'
                            : 'lg:inset-y-0 lg:left-0 rounded-none border-r border-slate-200/90 dark:border-slate-800'
                        : isBrandSidebar
                          ? 'lg:top-4 lg:bottom-4 lg:left-4 rounded-2xl border border-brand-800/40 shadow-[0_24px_60px_-32px_rgba(12,21,43,0.55)] dark:border-brand-fg/10'
                          : 'lg:top-4 lg:bottom-4 lg:left-4 rounded-2xl border border-slate-200/90 shadow-[0_24px_60px_-32px_rgba(15,23,42,0.35)] dark:border-slate-800',
                    sidebarCollapsed ? 'lg:w-19' : 'lg:w-64',
                )}
            >
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
                >
                    <div
                        className={cn(
                            'absolute -top-20 -right-14 h-52 w-52 rounded-full blur-3xl motion-safe:animate-[sidebar-glow_9s_ease-in-out_infinite]',
                            isBrandSidebar
                                ? 'bg-brand-fg/10'
                                : 'bg-brand-400/10 dark:bg-brand-500/15',
                        )}
                    />
                    <div
                        className={cn(
                            'absolute -bottom-16 -left-12 h-44 w-44 rounded-full opacity-70 blur-3xl',
                            isBrandSidebar ? 'bg-sky-200/10' : 'bg-sky-300/15 dark:bg-sky-500/10',
                        )}
                    />
                </div>
                <div className="relative z-10 flex min-h-0 flex-1 flex-col">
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
                            className="group flex min-w-0 items-center gap-2.5 whitespace-nowrap"
                        >
                            <motion.span
                                whileHover={{ scale: 1.06, rotate: -3 }}
                                whileTap={{ scale: 0.96 }}
                                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                                className={cn(
                                    'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold shadow-sm',
                                    isBrandSidebar
                                        ? 'bg-brand-fg/15 text-brand-fg ring-1 ring-brand-fg/30'
                                        : 'bg-linear-to-br from-brand-600 to-brand-800 text-brand-fg',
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
                            </motion.span>
                            <AnimatePresence initial={false}>
                                {!sidebarCollapsed && (
                                    <motion.span
                                        key="brand-name"
                                        initial={{ opacity: 0, x: -8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: -8 }}
                                        transition={{ duration: 0.16, ease: 'easeOut' }}
                                        className={cn(
                                            'font-display text-lg font-bold tracking-tight whitespace-nowrap',
                                            isBrandSidebar
                                                ? 'text-brand-fg'
                                                : 'text-slate-900 dark:text-white',
                                        )}
                                    >
                                        {APP_NAME}
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </Link>
                        <button
                            type="button"
                            onClick={toggleSidebar}
                            aria-expanded={!sidebarCollapsed}
                            aria-label={
                                sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'
                            }
                            title={
                                sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'
                            }
                            className={cn(
                                'flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all duration-200 hover:scale-105 active:scale-95',
                                isBrandSidebar
                                    ? 'text-brand-fg/75 hover:bg-brand-fg/15 hover:text-brand-fg'
                                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white',
                            )}
                        >
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.span
                                    key={sidebarCollapsed ? 'expand' : 'collapse'}
                                    initial={{ opacity: 0, rotate: -45, scale: 0.8 }}
                                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                                    exit={{ opacity: 0, rotate: 45, scale: 0.8 }}
                                    transition={{ duration: 0.14, ease: 'easeOut' }}
                                    className="inline-flex"
                                >
                                    {sidebarCollapsed ? (
                                        <PanelLeftOpen className="h-4.5 w-4.5" aria-hidden="true" />
                                    ) : (
                                        <PanelLeftClose
                                            className="h-4.5 w-4.5"
                                            aria-hidden="true"
                                        />
                                    )}
                                </motion.span>
                            </AnimatePresence>
                        </button>
                    </div>
                    <div
                        data-testid="sidebar-scroll-area"
                        className={cn(
                            'sidebar-scroll flex flex-1 flex-col overflow-y-auto py-4 transition-[padding] duration-300',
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
                </div>
            </aside>
            <AnimatePresence>
                {mobileOpen && (
                    <div className="fixed inset-0 z-50 lg:hidden">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            onClick={onCloseMobile}
                            aria-hidden="true"
                            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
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
                            transition={{ type: 'spring', stiffness: 360, damping: 36, mass: 0.8 }}
                            className={cn(
                                'fixed inset-y-0 left-0 z-10 flex w-72 max-w-[85vw] flex-col overflow-hidden border-r pb-safe shadow-2xl',
                                isBrandSidebar
                                    ? 'sidebar-brand border-brand-fg/15 bg-brand-700 text-brand-fg'
                                    : 'border-slate-200 bg-linear-to-b from-white via-white to-slate-50/90 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950/80',
                            )}
                        >
                            <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 overflow-hidden"
                            >
                                <div
                                    className={cn(
                                        'absolute -top-20 -right-14 h-52 w-52 rounded-full blur-3xl motion-safe:animate-[sidebar-glow_9s_ease-in-out_infinite]',
                                        isBrandSidebar
                                            ? 'bg-brand-fg/10'
                                            : 'bg-brand-400/10 dark:bg-brand-500/15',
                                    )}
                                />
                            </div>
                            <div className="relative z-10 flex min-h-0 flex-1 flex-col">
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
                                        <motion.span
                                            whileHover={{ scale: 1.06, rotate: -3 }}
                                            whileTap={{ scale: 0.96 }}
                                            transition={{
                                                type: 'spring',
                                                stiffness: 420,
                                                damping: 22,
                                            }}
                                            className={cn(
                                                'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-sm font-bold shadow-sm',
                                                isBrandSidebar
                                                    ? 'bg-brand-fg/15 text-brand-fg ring-1 ring-brand-fg/30'
                                                    : 'bg-linear-to-br from-brand-600 to-brand-800 text-brand-fg',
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
                                        </motion.span>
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
                                            'flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl transition-all duration-200 hover:scale-105 hover:rotate-3 active:scale-95',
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
                            </div>
                        </motion.aside>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}

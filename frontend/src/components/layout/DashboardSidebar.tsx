import { useMyPermissions } from '@/hooks/useAuthQueries';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/useAppStore';
import type { SeasonalThemeId } from '@/types';
import { resolveActiveSeasonalTheme, SEASONAL_THEMES } from '@/utils/seasonal';
import {
    ChevronDown,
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
import { Link, NavLink, useLocation } from 'react-router';
import { SeasonalLogoAccent } from '../seasonal/SeasonalLogoAccent';
import {
    filterVisibleNavGroups,
    SIDEBAR_NAV_GROUPS,
    type SidebarDropdownItem,
    type SidebarLinkItem,
    type SidebarNavItem,
} from './dashboardNav';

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

export function DashboardSidebar({ mobileOpen, onCloseMobile }: DashboardSidebarProps) {
    const location = useLocation();
    const { can } = useMyPermissions();

    const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || 'floating';
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useAppStore((s) => s.seasonalPreviewOverride);
    const toggleSidebar = useAppStore((s) => s.toggleSidebar);
    const setSidebarCollapsed = useAppStore((s) => s.setSidebarCollapsed);

    const [openDropdownIds, setOpenDropdownIds] = useState<Record<string, boolean>>({});

    const visibleNavGroups = filterVisibleNavGroups(SIDEBAR_NAV_GROUPS, can);

    const activeSeasonalTheme = resolveActiveSeasonalTheme(
        seasonalEffectsEnabled,
        seasonalPreviewOverride,
    );
    const ActiveSeasonalIcon = activeSeasonalTheme
        ? SEASONAL_FOOTER_ICONS[activeSeasonalTheme]
        : null;
    const activeSeasonalMeta = activeSeasonalTheme ? SEASONAL_THEMES[activeSeasonalTheme] : null;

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

    const renderSidebarLink = (
        item: SidebarLinkItem,
        collapsed: boolean,
        onNavigate?: () => void,
    ) => {
        const Icon = item.icon;
        return (
            <NavLink
                key={item.to}
                to={item.to}
                end={item.end ?? true}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                    cn(
                        'flex min-h-11 items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap',
                        collapsed ? 'justify-center px-0' : 'gap-3 px-3 py-2',
                        isActive
                            ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )
                }
            >
                <Icon className="h-4.75 w-4.75 shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
        );
    };

    const renderSidebarDropdown = (
        item: SidebarDropdownItem,
        options: {
            collapsed: boolean;
            idPrefix: string;
            onToggleDropdown: (dropdownId: string, defaultExpanded: boolean) => void;
            onNavigate?: () => void;
        },
    ) => {
        const { collapsed, idPrefix, onToggleDropdown, onNavigate } = options;
        const Icon = item.icon;
        const domId = `${idPrefix}-${item.id}`;
        const isChildActive = item.items.some((sub) =>
            sub.end === false
                ? location.pathname === sub.to || location.pathname.startsWith(`${sub.to}/`)
                : location.pathname === sub.to,
        );
        const isExpanded = openDropdownIds[item.id] ?? isChildActive;

        return (
            <div key={item.id}>
                <button
                    type="button"
                    onClick={() => onToggleDropdown(item.id, isChildActive)}
                    aria-expanded={!collapsed && isExpanded}
                    aria-controls={domId}
                    title={collapsed ? `${item.label} (expandir submenu)` : undefined}
                    aria-label={collapsed ? `${item.label} — expandir submenu` : undefined}
                    className={cn(
                        'flex min-h-11 w-full items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer',
                        collapsed ? 'justify-center px-0' : 'justify-between gap-3 px-3 py-2',
                        isChildActive
                            ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                    )}
                >
                    <span className="flex items-center gap-3 min-w-0">
                        <Icon className="h-4.75 w-4.75 shrink-0" aria-hidden="true" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && (
                        <ChevronDown
                            className={cn(
                                'h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150',
                                isExpanded && 'rotate-180 text-slate-700 dark:text-slate-200',
                            )}
                            aria-hidden="true"
                        />
                    )}
                </button>

                <AnimatePresence initial={false}>
                    {!collapsed && isExpanded && (
                        <motion.div
                            id={domId}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden"
                        >
                            <div className="mt-1 ml-5.25 space-y-0.5 border-l border-slate-200 pl-3 dark:border-slate-800">
                                {item.items.map((subItem) => (
                                    <NavLink
                                        key={subItem.to}
                                        to={subItem.to}
                                        end={subItem.end ?? true}
                                        onClick={onNavigate}
                                        className={({ isActive }) =>
                                            cn(
                                                'flex min-h-9.5 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                                                isActive
                                                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                                                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                            )
                                        }
                                    >
                                        <span className="truncate">{subItem.label}</span>
                                    </NavLink>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        );
    };

    const renderSidebarNavItems = (
        items: readonly SidebarNavItem[],
        options: {
            collapsed: boolean;
            idPrefix: string;
            onToggleDropdown: (dropdownId: string, defaultExpanded: boolean) => void;
            onNavigate?: () => void;
        },
    ) =>
        items.map((item) =>
            item.type === 'dropdown'
                ? renderSidebarDropdown(item, options)
                : renderSidebarLink(item, options.collapsed, options.onNavigate),
        );

    const renderNavigationContent = (options: {
        collapsed: boolean;
        idPrefix: string;
        onToggleDropdown: (dropdownId: string, defaultExpanded: boolean) => void;
        onNavigate?: () => void;
    }) => (
        <div className="space-y-4">
            {visibleNavGroups.map((group, index) => {
                const headingId = `${options.idPrefix}-group-${group.id}`;
                const showVisibleLabel = Boolean(group.label) && !options.collapsed;
                const fallbackAriaLabel = group.ariaLabel ?? group.label ?? 'Navegação';

                return (
                    <div
                        key={group.id}
                        className={cn(
                            index > 0 && 'pt-4 border-t border-slate-200/80 dark:border-slate-800',
                        )}
                    >
                        {showVisibleLabel && (
                            <p
                                id={headingId}
                                className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap"
                            >
                                {group.label}
                            </p>
                        )}
                        <nav
                            aria-labelledby={showVisibleLabel ? headingId : undefined}
                            aria-label={showVisibleLabel ? undefined : fallbackAriaLabel}
                            className="space-y-1"
                        >
                            {renderSidebarNavItems(group.items, options)}
                        </nav>
                    </div>
                );
            })}
        </div>
    );

    const renderFooter = (collapsed: boolean) => (
        <div
            className={cn(
                'shrink-0 border-t border-slate-200/80 dark:border-slate-800 py-3',
                collapsed ? 'px-2 text-center' : 'px-4 flex items-center justify-between gap-2',
            )}
        >
            <p
                title={`Versão atual do sistema: v${APP_VERSION}`}
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap truncate"
            >
                {collapsed ? `v${APP_VERSION}` : `Versão ${APP_VERSION}`}
            </p>
            {activeSeasonalMeta && ActiveSeasonalIcon && !collapsed && (
                <span
                    data-testid="sidebar-seasonal-greeting"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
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

    return (
        <>
            {/* Desktop Collapsible Sidebar */}
            <aside
                aria-label="Navegação lateral principal"
                data-testid="desktop-sidebar"
                data-collapsed={sidebarCollapsed ? 'true' : 'false'}
                data-variant={sidebarVariant}
                className={cn(
                    'hidden lg:fixed lg:z-30 lg:flex lg:flex-col bg-white dark:bg-slate-900 transition-[width,top,bottom,left,border-radius] duration-200 ease-out overflow-hidden',
                    sidebarVariant === 'docked'
                        ? 'lg:inset-y-0 lg:left-0 rounded-none border-r border-slate-200/90 dark:border-slate-800'
                        : 'lg:top-4 lg:bottom-4 lg:left-4 rounded-2xl border border-slate-200/90 dark:border-slate-800',
                    sidebarCollapsed ? 'lg:w-19' : 'lg:w-64',
                )}
            >
                <div
                    className={cn(
                        'flex items-center border-b border-slate-200/80 dark:border-slate-800 shrink-0',
                        sidebarCollapsed
                            ? 'flex-col gap-2 py-3.5 px-2'
                            : 'h-16 justify-between px-4',
                    )}
                >
                    <Link
                        to="/app"
                        aria-label="Vértice — Página Inicial"
                        title="Vértice"
                        className="flex items-center gap-2.5 whitespace-nowrap min-w-0"
                    >
                        <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-brand-fg font-display font-bold text-sm shrink-0">
                            V
                            {activeSeasonalTheme && (
                                <SeasonalLogoAccent
                                    theme={activeSeasonalTheme}
                                    className="absolute -top-2.5 -left-1.5 h-5 w-6 -rotate-12"
                                />
                            )}
                        </span>
                        {!sidebarCollapsed && (
                            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                                Vértice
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
                        className="flex min-h-10 min-w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors shrink-0"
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
                    {renderNavigationContent({
                        collapsed: sidebarCollapsed,
                        idPrefix: 'desktop-sidebar-dropdown',
                        onToggleDropdown: handleToggleDesktopDropdown,
                    })}
                </div>

                {renderFooter(sidebarCollapsed)}
            </aside>

            {/* Mobile Full Sidebar Drawer */}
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
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                            className="fixed inset-y-0 left-0 z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 pb-safe"
                        >
                            <div className="flex h-14 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800 shrink-0">
                                <Link
                                    to="/app"
                                    onClick={onCloseMobile}
                                    aria-label="Vértice — Página Inicial"
                                    className="flex items-center gap-2.5 whitespace-nowrap min-w-0"
                                >
                                    <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-brand-fg font-display font-bold text-sm shrink-0">
                                        V
                                        {activeSeasonalTheme && (
                                            <SeasonalLogoAccent
                                                theme={activeSeasonalTheme}
                                                className="absolute -top-2 -left-1.5 h-4 w-5 -rotate-12"
                                            />
                                        )}
                                    </span>
                                    <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                                        Vértice
                                    </span>
                                </Link>

                                <button
                                    type="button"
                                    onClick={onCloseMobile}
                                    aria-label="Fechar menu lateral"
                                    className="flex min-h-10 min-w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors"
                                >
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>
                            </div>

                            <div className="sidebar-scroll flex flex-1 flex-col overflow-y-auto px-3 py-4">
                                {renderNavigationContent({
                                    collapsed: false,
                                    idPrefix: 'mobile-sidebar-dropdown',
                                    onToggleDropdown: handleToggleMobileDropdown,
                                    onNavigate: onCloseMobile,
                                })}
                            </div>

                            {renderFooter(false)}
                        </motion.aside>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}

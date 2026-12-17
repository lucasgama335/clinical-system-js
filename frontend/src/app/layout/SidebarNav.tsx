import { cn } from '@/shared/utils/cn';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { NavLink, useLocation } from 'react-router';
import type { SidebarDropdownItem, SidebarLinkItem, SidebarNavGroup } from './dashboardNav';

interface SidebarNavProps {
    groups: readonly SidebarNavGroup[];
    collapsed: boolean;
    isBrand: boolean;
    idPrefix: string;
    openDropdownIds: Readonly<Record<string, boolean>>;
    onToggleDropdown: (dropdownId: string, defaultExpanded: boolean) => void;
    onNavigate?: () => void;
}

function SidebarNavLink({
    item,
    collapsed,
    isBrand,
    onNavigate,
}: {
    item: SidebarLinkItem;
    collapsed: boolean;
    isBrand: boolean;
    onNavigate?: () => void;
}) {
    const Icon = item.icon;
    return (
        <NavLink
            to={item.to}
            end={item.end ?? true}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={({ isActive }) =>
                cn(
                    'flex min-h-11 items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap',
                    collapsed ? 'justify-center px-0' : 'gap-3 px-3 py-2',
                    isBrand
                        ? isActive
                            ? 'bg-brand-fg/18 text-brand-fg font-semibold'
                            : 'text-brand-fg/75 hover:bg-brand-fg/10 hover:text-brand-fg'
                        : isActive
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                )
            }
        >
            <Icon className="h-4.75 w-4.75 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{item.label}</span>}
        </NavLink>
    );
}

function SidebarNavDropdown({
    item,
    collapsed,
    isBrand,
    idPrefix,
    openDropdownIds,
    onToggleDropdown,
    onNavigate,
}: {
    item: SidebarDropdownItem;
    collapsed: boolean;
    isBrand: boolean;
    idPrefix: string;
    openDropdownIds: Readonly<Record<string, boolean>>;
    onToggleDropdown: (dropdownId: string, defaultExpanded: boolean) => void;
    onNavigate?: () => void;
}) {
    const location = useLocation();
    const Icon = item.icon;
    const domId = `${idPrefix}-${item.id}`;
    const isChildActive = item.items.some((sub) =>
        sub.end === false
            ? location.pathname === sub.to || location.pathname.startsWith(`${sub.to}/`)
            : location.pathname === sub.to,
    );
    const isExpanded = openDropdownIds[item.id] ?? isChildActive;
    return (
        <div>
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
                    isBrand
                        ? isChildActive
                            ? 'bg-brand-fg/18 text-brand-fg font-semibold'
                            : 'text-brand-fg/75 hover:bg-brand-fg/10 hover:text-brand-fg'
                        : isChildActive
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
                            'h-4 w-4 shrink-0 transition-transform duration-150',
                            isBrand
                                ? isExpanded
                                    ? 'rotate-180 text-brand-fg'
                                    : 'text-brand-fg/60'
                                : isExpanded
                                  ? 'rotate-180 text-slate-700 dark:text-slate-200'
                                  : 'text-slate-400',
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
                        <div
                            className={cn(
                                'mt-1 ml-5.25 space-y-0.5 border-l pl-3',
                                isBrand
                                    ? 'border-brand-fg/20'
                                    : 'border-slate-200 dark:border-slate-800',
                            )}
                        >
                            {item.items.map((subItem) => (
                                <NavLink
                                    key={subItem.to}
                                    to={subItem.to}
                                    end={subItem.end ?? true}
                                    onClick={onNavigate}
                                    className={({ isActive }) =>
                                        cn(
                                            'flex min-h-9.5 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                                            isBrand
                                                ? isActive
                                                    ? 'bg-brand-fg/18 text-brand-fg font-semibold'
                                                    : 'text-brand-fg/75 hover:bg-brand-fg/10 hover:text-brand-fg'
                                                : isActive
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
}

export function SidebarNav({
    groups,
    collapsed,
    isBrand,
    idPrefix,
    openDropdownIds,
    onToggleDropdown,
    onNavigate,
}: SidebarNavProps) {
    return (
        <div className="space-y-4">
            {groups.map((group, index) => {
                const headingId = `${idPrefix}-group-${group.id}`;
                const showVisibleLabel = Boolean(group.label) && !collapsed;
                const fallbackAriaLabel = group.ariaLabel ?? group.label ?? 'Navegação';
                return (
                    <div
                        key={group.id}
                        className={cn(
                            index > 0 &&
                                (isBrand
                                    ? 'pt-4 border-t border-brand-fg/15'
                                    : 'pt-4 border-t border-slate-200/80 dark:border-slate-800'),
                        )}
                    >
                        {showVisibleLabel && (
                            <p
                                id={headingId}
                                className={cn(
                                    'px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap',
                                    isBrand
                                        ? 'text-brand-fg/60'
                                        : 'text-slate-500 dark:text-slate-400',
                                )}
                            >
                                {group.label}
                            </p>
                        )}
                        <nav
                            aria-labelledby={showVisibleLabel ? headingId : undefined}
                            aria-label={showVisibleLabel ? undefined : fallbackAriaLabel}
                            className="space-y-1"
                        >
                            {group.items.map((item) =>
                                item.type === 'dropdown' ? (
                                    <SidebarNavDropdown
                                        key={item.id}
                                        item={item}
                                        collapsed={collapsed}
                                        isBrand={isBrand}
                                        idPrefix={idPrefix}
                                        openDropdownIds={openDropdownIds}
                                        onToggleDropdown={onToggleDropdown}
                                        onNavigate={onNavigate}
                                    />
                                ) : (
                                    <SidebarNavLink
                                        key={item.to}
                                        item={item}
                                        collapsed={collapsed}
                                        isBrand={isBrand}
                                        onNavigate={onNavigate}
                                    />
                                ),
                            )}
                        </nav>
                    </div>
                );
            })}
        </div>
    );
}

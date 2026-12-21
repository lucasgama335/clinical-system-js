import { APP_ROUTES } from '@/app/router/routeMeta';
import { cn } from '@/shared/utils/cn';
import { ChevronDown } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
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

const ACTIVE_PILL_TRANSITION = {
    type: 'spring' as const,
    stiffness: 420,
    damping: 34,
    mass: 0.7,
};

function getActivePillClass(isBrand: boolean): string {
    return isBrand
        ? 'bg-brand-fg/18 ring-1 ring-inset ring-brand-fg/15'
        : 'bg-linear-to-r from-brand-50 to-brand-50/50 ring-1 ring-inset ring-brand-200/70 dark:from-brand-500/25 dark:to-brand-500/10 dark:ring-brand-500/25';
}

function getTopLevelStateClass(isBrand: boolean, isActive: boolean): string {
    if (isBrand) {
        return isActive
            ? 'text-brand-fg font-semibold'
            : 'text-brand-fg/75 hover:bg-brand-fg/8 hover:text-brand-fg';
    }
    return isActive
        ? 'text-brand-700 font-semibold dark:text-brand-300'
        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100';
}

function SidebarNavIcon({
    icon: Icon,
    active = false,
}: {
    icon: SidebarLinkItem['icon'];
    active?: boolean;
}) {
    return (
        <span className="relative z-10 inline-flex h-5 w-5 shrink-0 items-center justify-center">
            <Icon
                className={cn(
                    'h-4.75 w-4.75 shrink-0 transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-95',
                    active && 'scale-105',
                )}
                aria-hidden="true"
            />
        </span>
    );
}

function SidebarNavLink({
    item,
    collapsed,
    isBrand,
    idPrefix,
    onNavigate,
}: {
    item: SidebarLinkItem;
    collapsed: boolean;
    isBrand: boolean;
    idPrefix: string;
    onNavigate?: () => void;
}) {
    const location = useLocation();
    const isDashboardAliasActive =
        item.to === APP_ROUTES.home &&
        (location.pathname === APP_ROUTES.dashboardAdmin ||
            location.pathname === APP_ROUTES.dashboardProfessional);
    const resolveActive = (isActive: boolean) => isActive || isDashboardAliasActive;

    return (
        <NavLink
            to={item.to}
            end={item.end ?? true}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            className={({ isActive }) =>
                cn(
                    'group relative isolate flex min-h-11 items-center rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap',
                    collapsed ? 'justify-center px-0' : 'gap-3 px-3 py-2',
                    getTopLevelStateClass(isBrand, resolveActive(isActive)),
                )
            }
        >
            {({ isActive }) => {
                const active = resolveActive(isActive);
                return (
                    <>
                        {active && (
                            <motion.span
                                layoutId={`${idPrefix}-active-pill`}
                                className={cn(
                                    'absolute inset-0 rounded-xl shadow-xs',
                                    getActivePillClass(isBrand),
                                )}
                                transition={ACTIVE_PILL_TRANSITION}
                                aria-hidden="true"
                            />
                        )}
                        <SidebarNavIcon icon={item.icon} active={active} />
                        {collapsed && active && (
                            <span
                                className={cn(
                                    'absolute top-1.5 right-1.5 z-20 h-1.5 w-1.5 rounded-full',
                                    isBrand ? 'bg-brand-fg' : 'bg-brand-500 dark:bg-brand-300',
                                )}
                                aria-hidden="true"
                            />
                        )}
                        <AnimatePresence initial={false}>
                            {!collapsed && (
                                <motion.span
                                    key="label"
                                    initial={{ opacity: 0, x: -6 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -6 }}
                                    transition={{ duration: 0.14, ease: 'easeOut' }}
                                    className="relative z-10 min-w-0 truncate"
                                >
                                    {item.label}
                                </motion.span>
                            )}
                        </AnimatePresence>
                    </>
                );
            }}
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
                    'group relative isolate flex min-h-11 w-full cursor-pointer items-center rounded-xl text-sm font-medium transition-colors duration-200 whitespace-nowrap',
                    collapsed ? 'justify-center px-0' : 'justify-between gap-3 px-3 py-2',
                    getTopLevelStateClass(isBrand, isChildActive),
                )}
            >
                {isChildActive && (
                    <motion.span
                        layoutId={`${idPrefix}-active-pill`}
                        className={cn(
                            'absolute inset-0 rounded-xl shadow-xs',
                            getActivePillClass(isBrand),
                        )}
                        transition={ACTIVE_PILL_TRANSITION}
                        aria-hidden="true"
                    />
                )}
                <span
                    className={cn(
                        'relative z-10 flex min-w-0 items-center',
                        collapsed ? 'justify-center' : 'gap-3',
                    )}
                >
                    <SidebarNavIcon icon={item.icon} active={isChildActive} />
                    <AnimatePresence initial={false}>
                        {!collapsed && (
                            <motion.span
                                key="label"
                                initial={{ opacity: 0, x: -6 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: -6 }}
                                transition={{ duration: 0.14, ease: 'easeOut' }}
                                className="min-w-0 truncate"
                            >
                                {item.label}
                            </motion.span>
                        )}
                    </AnimatePresence>
                </span>
                {!collapsed && (
                    <ChevronDown
                        className={cn(
                            'relative z-10 h-4 w-4 shrink-0 transition-transform duration-300 ease-out',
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
                        initial={{ height: 0, opacity: 0, y: -4 }}
                        animate={{ height: 'auto', opacity: 1, y: 0 }}
                        exit={{ height: 0, opacity: 0, y: -4 }}
                        transition={{
                            height: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
                            opacity: { duration: 0.16, ease: 'easeOut' },
                            y: { duration: 0.18, ease: 'easeOut' },
                        }}
                        className="overflow-hidden"
                    >
                        <div
                            className={cn(
                                'mt-1 ml-5.5 space-y-0.5 border-l pl-3',
                                isBrand
                                    ? 'border-brand-fg/20'
                                    : 'border-slate-200 dark:border-slate-800',
                            )}
                        >
                            {item.items.map((subItem, index) => (
                                <motion.div
                                    key={subItem.to}
                                    initial={{ opacity: 0, x: -6 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{
                                        duration: 0.18,
                                        delay: 0.03 + index * 0.035,
                                        ease: [0.16, 1, 0.3, 1],
                                    }}
                                >
                                    <NavLink
                                        to={subItem.to}
                                        end={subItem.end ?? true}
                                        onClick={onNavigate}
                                        className={({ isActive }) =>
                                            cn(
                                                'group relative flex min-h-9.5 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-200 whitespace-nowrap',
                                                isBrand
                                                    ? isActive
                                                        ? 'font-semibold text-brand-fg'
                                                        : 'text-brand-fg/75 hover:bg-brand-fg/8 hover:text-brand-fg'
                                                    : isActive
                                                      ? 'font-semibold text-brand-700 dark:text-brand-300'
                                                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100',
                                            )
                                        }
                                    >
                                        {({ isActive }) => (
                                            <>
                                                {isActive && (
                                                    <motion.span
                                                        layoutId={`${idPrefix}-${item.id}-sub-active`}
                                                        className={cn(
                                                            'absolute inset-0 rounded-lg',
                                                            getActivePillClass(isBrand),
                                                        )}
                                                        transition={ACTIVE_PILL_TRANSITION}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className="relative z-10 inline-flex min-w-0 items-center gap-2">
                                                    <span
                                                        className={cn(
                                                            'h-1.5 w-1.5 shrink-0 rounded-full transition-all duration-200',
                                                            isActive
                                                                ? isBrand
                                                                    ? 'scale-100 bg-brand-fg'
                                                                    : 'scale-100 bg-brand-600 dark:bg-brand-300'
                                                                : 'scale-0 opacity-0 group-hover:scale-75 group-hover:opacity-60',
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="truncate">
                                                        {subItem.label}
                                                    </span>
                                                </span>
                                            </>
                                        )}
                                    </NavLink>
                                </motion.div>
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
        <LayoutGroup id={`${idPrefix}-nav`}>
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
                                        ? 'border-t border-brand-fg/15 pt-4'
                                        : 'border-t border-slate-200/80 pt-4 dark:border-slate-800'),
                            )}
                        >
                            {showVisibleLabel && (
                                <p
                                    id={headingId}
                                    className={cn(
                                        'px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] whitespace-nowrap transition-colors',
                                        isBrand
                                            ? 'text-brand-fg/55'
                                            : 'text-slate-400 dark:text-slate-500',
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
                                            idPrefix={idPrefix}
                                            onNavigate={onNavigate}
                                        />
                                    ),
                                )}
                            </nav>
                        </div>
                    );
                })}
            </div>
        </LayoutGroup>
    );
}

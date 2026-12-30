import { cn } from '@/shared/utils/cn';
import { EllipsisVertical, Loader2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface BudgetMenuAction {
    key: string;
    label: string;
    icon: ReactNode;
    onClick: () => void;
    tone?: 'default' | 'danger';
    loading?: boolean;
}

const BUDGET_ACTIONS_MENU_WIDTH = 224;
const BUDGET_ACTIONS_MENU_GAP = 6;
const BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN = 8;

export function BudgetActionsMenu({
    budgetNumber,
    actions,
    disabled,
    busy,
}: {
    budgetNumber: number;
    actions: readonly BudgetMenuAction[];
    disabled: boolean;
    busy: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuId = useId();

    const computePosition = (measuredHeight?: number): { top: number; left: number } | null => {
        const trigger = triggerRef.current;
        if (!trigger) return null;
        const rect = trigger.getBoundingClientRect();
        const menuHeight = measuredHeight ?? actions.length * 36 + 16;
        const spaceBelow =
            window.innerHeight -
            rect.bottom -
            BUDGET_ACTIONS_MENU_GAP -
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN;
        const spaceAbove = rect.top - BUDGET_ACTIONS_MENU_GAP - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN;
        const openAbove = spaceBelow < menuHeight && spaceAbove > spaceBelow;
        const preferredTop = openAbove
            ? rect.top - menuHeight - BUDGET_ACTIONS_MENU_GAP
            : rect.bottom + BUDGET_ACTIONS_MENU_GAP;
        const maxTop = Math.max(
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            window.innerHeight - menuHeight - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
        );
        const top = Math.min(Math.max(BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN, preferredTop), maxTop);
        const left = Math.max(
            BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            Math.min(
                rect.right - BUDGET_ACTIONS_MENU_WIDTH,
                window.innerWidth - BUDGET_ACTIONS_MENU_WIDTH - BUDGET_ACTIONS_MENU_VIEWPORT_MARGIN,
            ),
        );
        return { top, left };
    };

    const updatePosition = (measuredHeight?: number) => {
        const next = computePosition(measuredHeight);
        if (!next) return;
        setPosition((current) =>
            current && current.top === next.top && current.left === next.left ? current : next,
        );
    };

    useLayoutEffect(() => {
        if (!open) return;
        updatePosition(menuRef.current?.offsetHeight);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, actions.length]);

    useEffect(() => {
        if (!open) return;
        const handlePointerDown = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node | null;
            if (
                target &&
                (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
            ) {
                return;
            }
            setOpen(false);
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setOpen(false);
                triggerRef.current?.focus();
                return;
            }
            if (!menuRef.current) return;
            if (
                event.key === 'ArrowDown' ||
                event.key === 'ArrowUp' ||
                event.key === 'Home' ||
                event.key === 'End'
            ) {
                const items = Array.from(
                    menuRef.current.querySelectorAll<HTMLButtonElement>(
                        '[role="menuitem"]:not(:disabled)',
                    ),
                );
                if (items.length === 0) return;
                event.preventDefault();
                const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
                let nextIndex = 0;
                if (event.key === 'ArrowDown') {
                    nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
                } else if (event.key === 'ArrowUp') {
                    nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
                } else if (event.key === 'End') {
                    nextIndex = items.length - 1;
                }
                items[nextIndex]?.focus();
            }
        };
        const handleViewportChange = () => updatePosition(menuRef.current?.offsetHeight);
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('touchstart', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', handleViewportChange);
        window.addEventListener('scroll', handleViewportChange, true);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('touchstart', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', handleViewportChange);
            window.removeEventListener('scroll', handleViewportChange, true);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    useEffect(() => {
        if (!open || !position) return;
        const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
            '[role="menuitem"]:not(:disabled)',
        );
        firstItem?.focus({ preventScroll: true });
    }, [open, position]);

    const handleToggle = () => {
        if (disabled) return;
        if (open) {
            setOpen(false);
            setPosition(null);
            return;
        }
        setPosition(computePosition());
        setOpen(true);
    };

    const safeNumber = budgetNumber;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={`Ações do orçamento nº ${safeNumber}`}
                title="Ações do orçamento"
                disabled={disabled}
                onClick={handleToggle}
                className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-xl border bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer',
                    open
                        ? 'border-brand-400 ring-2 ring-brand-500/20 dark:border-brand-500'
                        : 'border-slate-200 dark:border-slate-700',
                )}
            >
                {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                    <EllipsisVertical className="h-4 w-4" aria-hidden="true" />
                )}
            </button>
            {open &&
                position &&
                createPortal(
                    <div
                        ref={menuRef}
                        id={menuId}
                        role="menu"
                        aria-label={`Ações do orçamento nº ${safeNumber}`}
                        style={{ top: `${position.top}px`, left: `${position.left}px` }}
                        className="fixed z-80 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-slate-900 dark:ring-black/30"
                    >
                        {actions.map((action) => {
                            const previous = actions[actions.indexOf(action) - 1];
                            const startsDangerGroup =
                                action.tone === 'danger' && previous && previous.tone !== 'danger';
                            return (
                                <div key={action.key}>
                                    {startsDangerGroup && (
                                        <div
                                            role="separator"
                                            className="my-1 border-t border-slate-200 dark:border-slate-700"
                                        />
                                    )}
                                    <button
                                        type="button"
                                        role="menuitem"
                                        disabled={disabled}
                                        onClick={() => {
                                            setOpen(false);
                                            setPosition(null);
                                            action.onClick();
                                        }}
                                        className={cn(
                                            'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50',
                                            action.tone === 'danger'
                                                ? 'text-red-600 hover:bg-red-50 focus:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 dark:focus:bg-red-950/40'
                                                : 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:bg-slate-800',
                                        )}
                                    >
                                        {action.loading ? (
                                            <Loader2
                                                className="h-3.5 w-3.5 shrink-0 animate-spin"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <span className="shrink-0">{action.icon}</span>
                                        )}
                                        <span>{action.label}</span>
                                    </button>
                                </div>
                            );
                        })}
                    </div>,
                    document.body,
                )}
        </>
    );
}

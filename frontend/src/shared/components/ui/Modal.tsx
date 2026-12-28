import { cn } from '@/shared/utils/cn';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export interface ModalProps {
    open: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    children: ReactNode;
    size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
    dismissible?: boolean;
}
const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-lg',
    lg: 'sm:max-w-2xl',
    xl: 'sm:max-w-3xl',
    '2xl': 'sm:max-w-4xl',
    full: 'sm:max-w-[96vw] sm:h-[94dvh] max-h-[94dvh]',
};
const openModalStack: string[] = [];
let savedBodyOverflow: string | null = null;
const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');
export function Modal({
    open,
    onClose,
    title,
    description,
    children,
    size = 'md',
    dismissible = true,
}: ModalProps) {
    const modalId = useId();
    const titleId = useId();
    const descriptionId = useId();
    const panelRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    const dismissibleRef = useRef(dismissible);

    useEffect(() => {
        onCloseRef.current = onClose;
        dismissibleRef.current = dismissible;
    }, [onClose, dismissible]);

    useEffect(() => {
        if (!open) return;
        openModalStack.push(modalId);
        if (openModalStack.length === 1) {
            savedBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
        }
        const previousActiveElement = document.activeElement as HTMLElement | null;
        if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
            panelRef.current.focus();
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            if (openModalStack[openModalStack.length - 1] !== modalId) {
                return;
            }
            if (event.key === 'Escape' && dismissibleRef.current) {
                event.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (event.key === 'Tab' && panelRef.current) {
                const focusables = Array.from(
                    panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
                ).filter((el) => el.offsetParent !== null || el === document.activeElement);
                if (focusables.length === 0) {
                    event.preventDefault();
                    panelRef.current.focus();
                    return;
                }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                const active = document.activeElement as HTMLElement | null;
                if (event.shiftKey) {
                    if (!active || active === first || !panelRef.current.contains(active)) {
                        event.preventDefault();
                        last.focus();
                    }
                } else if (!active || active === last || !panelRef.current.contains(active)) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            const idx = openModalStack.lastIndexOf(modalId);
            if (idx !== -1) {
                openModalStack.splice(idx, 1);
            }
            if (openModalStack.length === 0 && savedBodyOverflow !== null) {
                document.body.style.overflow = savedBodyOverflow;
                savedBodyOverflow = null;
            }
            previousActiveElement?.focus?.();
        };
    }, [open, modalId]);
    if (typeof document === 'undefined') return null;
    return createPortal(
        <AnimatePresence>
            {open && (
                <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    aria-describedby={description ? descriptionId : undefined}
                >
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        onClick={dismissible ? onClose : undefined}
                        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
                        aria-hidden="true"
                    />
                    <motion.div
                        ref={panelRef}
                        tabIndex={-1}
                        initial={{ opacity: 0, y: 24, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 16, scale: 0.98 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className={cn(
                            'relative z-10 w-full max-w-[100vw] max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xl outline-none dark:border-slate-800 dark:bg-slate-900',
                            SIZE_CLASSES[size],
                        )}
                    >
                        <div
                            className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden"
                            aria-hidden="true"
                        />
                        <div className="flex items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                            <div className="min-w-0 flex-1">
                                <h2
                                    id={titleId}
                                    className="text-lg font-semibold text-slate-900 dark:text-white wrap-break-word"
                                >
                                    {title}
                                </h2>
                                {description && (
                                    <p
                                        id={descriptionId}
                                        className="mt-1 text-sm text-slate-500 dark:text-slate-400"
                                    >
                                        {description}
                                    </p>
                                )}
                            </div>
                            {dismissible && (
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Fechar janela"
                                    className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                >
                                    <X className="h-5 w-5" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <div className="pt-5">{children}</div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>,
        document.body,
    );
}

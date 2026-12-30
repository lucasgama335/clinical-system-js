import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export function ToastViewport() {
    const toasts = useAppStore((s) => s.toasts);
    const dismissToast = useAppStore((s) => s.dismissToast);

    return (
        <div
            aria-live="polite"
            aria-atomic="true"
            className="pointer-events-none fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-auto sm:top-24 sm:right-6 z-50 flex flex-col gap-2 sm:w-96"
        >
            <AnimatePresence initial={false}>
                {toasts.map((toast) => {
                    const Icon =
                        toast.variant === 'success'
                            ? CheckCircle2
                            : toast.variant === 'error'
                              ? AlertCircle
                              : toast.variant === 'warning'
                                ? AlertTriangle
                                : Info;

                    const iconColor =
                        toast.variant === 'success'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : toast.variant === 'error'
                              ? 'text-red-600 dark:text-red-400'
                              : toast.variant === 'warning'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-brand-600 dark:text-brand-400';

                    return (
                        <motion.div
                            key={toast.id}
                            initial={{ opacity: 0, y: 16, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 8, scale: 0.97 }}
                            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                            role="status"
                            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                        >
                            <Icon
                                className={cn('h-5 w-5 shrink-0 mt-0.5', iconColor)}
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {toast.title}
                                </p>
                                {toast.description && (
                                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                        {toast.description}
                                    </p>
                                )}
                                {toast.action && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            toast.action?.onClick();
                                            dismissToast(toast.id);
                                        }}
                                        className="mt-2 inline-flex items-center rounded-md bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100 dark:bg-brand-500/20 dark:text-brand-200 dark:hover:bg-brand-500/30 transition-colors cursor-pointer"
                                    >
                                        {toast.action.label}
                                    </button>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => dismissToast(toast.id)}
                                aria-label={`Dispensar notificação: ${toast.title}`}
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </motion.div>
                    );
                })}
            </AnimatePresence>
        </div>
    );
}

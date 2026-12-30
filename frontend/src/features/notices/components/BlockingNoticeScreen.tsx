import { useLogout } from '@/features/auth/hooks/useLogout';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { BrandLogo } from '@/shared/components/ui/BrandLogo';
import { Button } from '@/shared/components/ui/Button';
import { APP_NAME } from '@/shared/config/appConfig';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { Bell, CheckCircle2, Clock, LogOut, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useRef } from 'react';
import { useMarkNoticeViewed } from '../api/noticesQueries';
import type { ApiUserNotice } from '../types';

interface BlockingNoticeScreenProps {
    notice: ApiUserNotice;
}

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function BlockingNoticeScreen({ notice }: BlockingNoticeScreenProps) {
    const titleId = useId();
    const descriptionId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const confirmButtonRef = useRef<HTMLButtonElement>(null);
    const markViewed = useMarkNoticeViewed();
    const { logout, isLoggingOut } = useLogout();
    const { isDark } = useResolvedTheme();
    const addToast = useAppStore((s) => s.addToast);

    useEffect(() => {
        confirmButtonRef.current?.focus();
    }, [notice.id]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Tab' || !dialogRef.current) return;

            const focusables = Array.from(
                dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
            ).filter((element) => element.offsetParent !== null);
            if (focusables.length === 0) {
                event.preventDefault();
                dialogRef.current.focus();
                return;
            }

            const first = focusables[0]!;
            const last = focusables[focusables.length - 1]!;
            const active = document.activeElement as HTMLElement | null;

            if (event.shiftKey) {
                if (!active || active === first || !dialogRef.current.contains(active)) {
                    event.preventDefault();
                    last.focus();
                }
            } else if (!active || active === last || !dialogRef.current.contains(active)) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    const handleConfirm = async () => {
        try {
            await markViewed.mutateAsync(notice.id);
            addToast({
                variant: 'success',
                title: 'Leitura confirmada',
                description: 'Você já pode continuar usando o sistema.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível confirmar a leitura',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <div
            className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/92 backdrop-blur-md"
            aria-hidden="false"
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.14),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(53,86,150,0.18),transparent_45%)]"
            />
            <div className="relative flex min-h-full items-center justify-center p-4 sm:p-6">
                <motion.div
                    ref={dialogRef}
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    aria-describedby={descriptionId}
                    tabIndex={-1}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.12, ease: 'easeOut' }}
                    className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl shadow-black/50 outline-none dark:border-slate-800 dark:bg-slate-900"
                >
                    <div
                        aria-hidden="true"
                        className="h-1.5 w-full bg-linear-to-r from-amber-500 via-red-500 to-rose-600"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800 sm:px-7">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <BrandLogo
                                variant="mark"
                                tone={isDark ? 'dark' : 'light'}
                                markBoxClassName="h-9 w-9"
                                markFallbackClassName="rounded-xl bg-brand-700 text-white text-xs"
                            />
                            <span className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                                {APP_NAME}
                            </span>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-200/90 bg-red-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                            <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-red-500 motion-safe:animate-pulse"
                            />
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Aviso bloqueante</span>
                        </span>
                    </div>

                    <div className="space-y-5 px-5 py-6 sm:px-7 sm:py-7">
                        <div className="space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-700 dark:text-amber-400">
                                Leitura obrigatória
                            </p>
                            <h1
                                id={titleId}
                                className="font-display text-2xl font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-[28px]"
                            >
                                {notice.title}
                            </h1>
                            <p className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Publicado em {formatDateTime(notice.createdAt)}</span>
                                {notice.expiresAt && (
                                    <>
                                        <span aria-hidden="true">·</span>
                                        <span>Válido até {formatDateTime(notice.expiresAt)}</span>
                                    </>
                                )}
                            </p>
                        </div>

                        <div
                            id={descriptionId}
                            className="sidebar-scroll max-h-[42vh] overflow-y-auto rounded-2xl border border-slate-200/90 border-l-4 border-l-amber-500 bg-slate-50/90 px-4 py-4 text-[15px] leading-relaxed whitespace-pre-line text-slate-800 dark:border-slate-800 dark:border-l-amber-400 dark:bg-slate-950/60 dark:text-slate-100 sm:px-5"
                        >
                            {notice.message}
                        </div>

                        <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                                Após confirmar, este aviso continua disponível no sino de avisos.
                            </span>
                        </p>

                        <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200/80 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                            <Button
                                type="button"
                                variant="ghost"
                                loading={isLoggingOut}
                                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => void logout({ showToast: true })}
                                className="w-full sm:w-auto"
                            >
                                Sair da conta
                            </Button>
                            <Button
                                ref={confirmButtonRef}
                                type="button"
                                size="lg"
                                loading={markViewed.isPending}
                                leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => void handleConfirm()}
                                className="min-h-12 w-full sm:w-auto sm:min-w-52"
                            >
                                Estou ciente
                            </Button>
                        </div>
                    </div>
                </motion.div>
            </div>
        </div>
    );
}

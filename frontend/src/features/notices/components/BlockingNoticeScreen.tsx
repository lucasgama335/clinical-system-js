import { useLogout } from '@/features/auth/hooks/useLogout';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { BrandLogo } from '@/shared/components/ui/BrandLogo';
import { Button } from '@/shared/components/ui/Button';
import { APP_NAME } from '@/shared/config/appConfig';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    BellRing,
    CheckCircle2,
    LogOut,
    Megaphone,
    ShieldAlert,
} from 'lucide-react';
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
            className="fixed inset-0 z-[100] overflow-y-auto bg-gradient-to-br from-amber-500 via-orange-600 to-red-700"
            aria-hidden="false"
        >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.28),transparent_55%)]" />
            <div className="relative flex min-h-full items-center justify-center p-4 sm:p-6">
                <div
                    ref={dialogRef}
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    aria-describedby={descriptionId}
                    tabIndex={-1}
                    className="w-full max-w-2xl rounded-3xl border border-white/40 bg-white shadow-2xl shadow-black/40 outline-none dark:border-slate-700 dark:bg-slate-900"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-3xl bg-slate-950/95 px-5 py-4 sm:px-7">
                        <div className="flex items-center gap-2.5">
                            <BrandLogo
                                variant="mark"
                                tone="dark"
                                markBoxClassName="h-9 w-9"
                                markFallbackClassName="rounded-xl bg-white/10 text-white text-xs"
                            />
                            <span className="font-display text-sm font-semibold text-white">
                                {APP_NAME}
                            </span>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            Aviso bloqueante
                        </span>
                    </div>

                    <div className="space-y-5 px-5 py-6 sm:px-7 sm:py-8">
                        <div className="flex items-start gap-4">
                            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-700 ring-8 ring-red-50 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-950/30">
                                <AlertTriangle className="h-7 w-7" aria-hidden="true" />
                                <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white">
                                    <BellRing className="h-3 w-3" aria-hidden="true" />
                                </span>
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold uppercase tracking-wide text-red-700 dark:text-red-400">
                                    Leitura obrigatória
                                </p>
                                <h1
                                    id={titleId}
                                    className="mt-1 font-display text-2xl font-bold leading-tight text-slate-900 dark:text-white sm:text-3xl"
                                >
                                    {notice.title}
                                </h1>
                                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                                    Publicado em {formatDateTime(notice.createdAt)}
                                </p>
                            </div>
                        </div>

                        <div
                            id={descriptionId}
                            className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-4 text-[15px] leading-relaxed whitespace-pre-line text-slate-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-slate-100 sm:px-5"
                        >
                            {notice.message}
                        </div>

                        <div className="flex items-start gap-2.5 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
                            <Megaphone
                                className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
                                aria-hidden="true"
                            />
                            <p>
                                Para continuar acessando o sistema, confirme abaixo que você
                                visualizou este aviso. Ele ficará disponível no sino de avisos após
                                a confirmação.
                            </p>
                        </div>

                        <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                            <Button
                                type="button"
                                variant="ghost"
                                loading={isLoggingOut}
                                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => void logout({ showToast: true })}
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
                            >
                                Estou ciente
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

import { getApiErrorMessage } from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDate } from '@/shared/utils/date';
import { Bell, BellOff, CheckCheck, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useMarkNoticeViewed, useMyNotices } from '../api/noticesQueries';
import type { ApiUserNotice } from '../types';
import { splitUserNotices } from '../utils/notices';
import { NoticeDetailModal } from './NoticeDetailModal';

export function NoticesBell() {
    const location = useLocation();
    const addToast = useAppStore((s) => s.addToast);
    const { data, isLoading, isError, error, refetch, isFetching } = useMyNotices();
    const markViewed = useMarkNoticeViewed();

    const [openPath, setOpenPath] = useState<string | null>(null);
    const isOpen = openPath === location.pathname;
    const [selectedNotice, setSelectedNotice] = useState<ApiUserNotice | null>(null);

    const menuRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const notices = useMemo(() => data ?? [], [data]);
    const { unread, viewed } = useMemo(() => splitUserNotices(notices), [notices]);

    useEffect(() => {
        if (!isOpen) return;

        const handlePointerDown = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setOpenPath(null);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpenPath(null);
                triggerRef.current?.focus();
                return;
            }

            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const items =
                    menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
                if (!items || items.length === 0) return;
                event.preventDefault();
                const currentIndex = Array.from(items).indexOf(
                    document.activeElement as HTMLButtonElement,
                );
                const nextIndex =
                    event.key === 'ArrowDown'
                        ? (currentIndex + 1) % items.length
                        : (currentIndex - 1 + items.length) % items.length;
                items[nextIndex]?.focus();
            }
        };

        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const handleSelectNotice = (notice: ApiUserNotice) => {
        setOpenPath(null);
        setSelectedNotice(notice);

        if (!notice.viewedAt) {
            markViewed.mutate(notice.id, {
                onError: (mutationError) => {
                    addToast({
                        variant: 'error',
                        title: 'Não foi possível marcar o aviso como visualizado',
                        description: getApiErrorMessage(mutationError),
                    });
                },
            });
        }
    };

    const renderNoticeItem = (notice: ApiUserNotice, isUnread: boolean) => (
        <li key={notice.id}>
            <button
                type="button"
                role="menuitem"
                onClick={() => handleSelectNotice(notice)}
                className={cn(
                    'flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer',
                    'hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800',
                )}
            >
                <span
                    className={cn(
                        'mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                        isUnread
                            ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                    )}
                    aria-hidden="true"
                >
                    {isUnread ? (
                        <span className="h-2 w-2 rounded-full bg-brand-600 dark:bg-brand-400" />
                    ) : (
                        <CheckCheck className="h-3 w-3" />
                    )}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                        <span
                            className={cn(
                                'min-w-0 flex-1 truncate text-sm',
                                isUnread
                                    ? 'font-semibold text-slate-900 dark:text-white'
                                    : 'font-medium text-slate-600 dark:text-slate-300',
                            )}
                        >
                            {notice.title}
                        </span>
                        {notice.isBlocking && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                Bloqueante
                            </span>
                        )}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                        {notice.message}
                    </span>
                    <span className="mt-1 block text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                        {formatDate(notice.createdAt)}
                    </span>
                </span>
            </button>
        </li>
    );

    const unreadCount = unread.length;
    const triggerLabel = unreadCount > 0 ? `Avisos, ${unreadCount} não visualizados` : 'Avisos';

    return (
        <div ref={menuRef} className="relative">
            <button
                ref={triggerRef}
                type="button"
                onClick={() =>
                    setOpenPath((prev) => (prev === location.pathname ? null : location.pathname))
                }
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-controls="topbar-notices-menu"
                aria-label={triggerLabel}
                title="Avisos"
                className={cn(
                    'relative flex min-h-11 min-w-11 items-center justify-center rounded-xl transition-colors cursor-pointer',
                    isOpen
                        ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                )}
            >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                    <span
                        aria-hidden="true"
                        className="absolute right-0.5 top-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-slate-900"
                    >
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        id="topbar-notices-menu"
                        role="menu"
                        aria-label="Avisos"
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.97 }}
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        className="fixed inset-x-3 top-[4.5rem] z-50 origin-top overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-900/10 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                            <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    Avisos
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {unreadCount > 0
                                        ? `${unreadCount} não ${unreadCount === 1 ? 'visualizado' : 'visualizados'}`
                                        : 'Tudo visualizado'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => void refetch()}
                                aria-label="Atualizar avisos"
                                className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                            >
                                <RefreshCw
                                    className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
                                    aria-hidden="true"
                                />
                            </button>
                        </div>

                        <div className="max-h-[min(28rem,65dvh)] overflow-y-auto p-2">
                            {isLoading ? (
                                <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    <span>Carregando avisos...</span>
                                </div>
                            ) : isError ? (
                                <div className="space-y-3 px-2 py-6 text-center">
                                    <p className="text-sm text-slate-600 dark:text-slate-300">
                                        {getApiErrorMessage(error)}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => void refetch()}
                                        className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300 cursor-pointer"
                                    >
                                        Tentar novamente
                                    </button>
                                </div>
                            ) : notices.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                                    <BellOff
                                        className="h-6 w-6 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                                        Nenhum aviso disponível
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Quando houver um novo aviso para você, ele aparecerá aqui.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    <section aria-label="Avisos não visualizados">
                                        <h3 className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                            Não visualizados
                                        </h3>
                                        {unread.length > 0 ? (
                                            <ul className="space-y-0.5">
                                                {unread.map((notice) =>
                                                    renderNoticeItem(notice, true),
                                                )}
                                            </ul>
                                        ) : (
                                            <p className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
                                                Nenhum aviso não visualizado.
                                            </p>
                                        )}
                                    </section>

                                    {viewed.length > 0 && (
                                        <section
                                            aria-label="Avisos visualizados"
                                            className="border-t border-slate-100 pt-2 dark:border-slate-800"
                                        >
                                            <h3 className="px-2.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                Visualizados
                                            </h3>
                                            <ul className="space-y-0.5">
                                                {viewed.map((notice) =>
                                                    renderNoticeItem(notice, false),
                                                )}
                                            </ul>
                                        </section>
                                    )}
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            <NoticeDetailModal notice={selectedNotice} onClose={() => setSelectedNotice(null)} />
        </div>
    );
}

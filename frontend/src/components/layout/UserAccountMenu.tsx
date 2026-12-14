import { useCurrentUser } from '@/hooks/useAuthQueries';
import { apiClient, invalidateLocalSession } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useAppStore } from '@/store/useAppStore';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, LogOut, UserCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Avatar } from '../ui/Avatar';

export function UserAccountMenu() {
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: currentUser } = useCurrentUser();
    const addToast = useAppStore((s) => s.addToast);

    const [openPath, setOpenPath] = useState<string | null>(null);
    const isOpen = openPath === location.pathname;

    const menuRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const displayUserName = currentUser
        ? `${currentUser.firstName} ${currentUser.lastName}`.trim()
        : 'Carregando...';
    const displayUserEmail = currentUser?.email || '';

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

    const handleGoToProfile = () => {
        setOpenPath(null);
        navigate('/app/perfil');
    };

    const handleLogout = async () => {
        setOpenPath(null);
        try {
            await apiClient.post('/auth/logout');
        } catch {
            // Mesmo se falhar no servidor, encerramos a sessão local com segurança
        } finally {
            invalidateLocalSession();
            queryClient.clear();
            navigate('/login', { replace: true });
            addToast({
                variant: 'info',
                title: 'Sessão encerrada',
                description: 'Você saiu do painel com segurança.',
            });
        }
    };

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
                aria-controls="topbar-user-menu"
                aria-label={`Menu do usuário ${displayUserName}`}
                className={cn(
                    'flex min-h-11 items-center gap-2 rounded-xl py-1 pl-1.5 pr-2 sm:pr-2.5 text-left transition-colors cursor-pointer',
                    isOpen
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
            >
                <Avatar name={displayUserName} size="sm" />
                <span className="hidden sm:inline text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap max-w-35 truncate">
                    {displayUserName}
                </span>
                <ChevronDown
                    className={cn(
                        'h-4 w-4 text-slate-400 transition-transform duration-150 shrink-0',
                        isOpen && 'rotate-180 text-slate-700 dark:text-slate-200',
                    )}
                    aria-hidden="true"
                />
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        id="topbar-user-menu"
                        role="menu"
                        aria-label="Opções da conta"
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.97 }}
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute right-0 mt-2 w-60 origin-top-right rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/10 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/40 z-50"
                    >
                        <div className="px-3 py-2.5 mb-1 border-b border-slate-100 dark:border-slate-800">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {displayUserName}
                            </p>
                            {displayUserEmail && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                    {displayUserEmail}
                                </p>
                            )}
                        </div>

                        <button
                            type="button"
                            role="menuitem"
                            onClick={handleGoToProfile}
                            className="flex min-h-10.5 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors"
                        >
                            <UserCircle2
                                className="h-4 w-4 text-slate-400 shrink-0"
                                aria-hidden="true"
                            />
                            <span>Perfil</span>
                        </button>

                        <div
                            role="separator"
                            className="my-1 border-t border-slate-100 dark:border-slate-800"
                        />

                        <button
                            type="button"
                            role="menuitem"
                            onClick={handleLogout}
                            className="flex min-h-10.5 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer transition-colors"
                        >
                            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Fazer Logout</span>
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

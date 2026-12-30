import { ActiveAttendanceBar } from '@/features/appointments/components/ActiveAttendanceBar';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { Suspense, useCallback, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { DashboardSidebar } from './DashboardSidebar';
import { DashboardTopbar } from './DashboardTopbar';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileInstallAppCard } from './MobileInstallAppCard';
import { getLayoutTransitionKey } from './dashboardNav';

export function DashboardLayout() {
    const location = useLocation();
    const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || 'floating';

    const [mobileSidebarOpenPath, setMobileSidebarOpenPath] = useState<string | null>(null);
    const mobileSidebarOpen = mobileSidebarOpenPath === location.pathname;

    const transitionKey = getLayoutTransitionKey(location.pathname);

    const openMobileSidebar = () => setMobileSidebarOpenPath(location.pathname);
    const closeMobileSidebar = useCallback(() => setMobileSidebarOpenPath(null), []);

    return (
        <div className="min-h-screen bg-slate-100/80 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
            >
                Pular para o conteúdo principal
            </a>

            <DashboardSidebar mobileOpen={mobileSidebarOpen} onCloseMobile={closeMobileSidebar} />

            <div
                className={cn(
                    'flex min-h-screen flex-col transition-[padding] duration-200 ease-out',
                    sidebarVariant === 'docked'
                        ? sidebarCollapsed
                            ? 'lg:pl-19'
                            : 'lg:pl-64'
                        : sidebarCollapsed
                          ? 'lg:pl-23'
                          : 'lg:pl-68',
                )}
            >
                <div className="sticky top-0 z-30">
                    <DashboardTopbar />
                    <ActiveAttendanceBar />
                </div>

                <main
                    id="main-content"
                    className="flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-6 lg:pt-6 lg:pb-10"
                >
                    <div className="mx-auto w-full max-w-[1600px]">
                        <MobileInstallAppCard />
                    </div>
                    <motion.div
                        key={transitionKey}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.08, ease: 'easeOut' }}
                        className="mx-auto w-full max-w-[1600px]"
                    >
                        <ErrorBoundary resetKey={transitionKey} fallback={<ErrorPage code="500" />}>
                            <Suspense
                                fallback={
                                    <div
                                        role="status"
                                        aria-live="polite"
                                        className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400"
                                    >
                                        <Loader2
                                            className="h-5 w-5 animate-spin"
                                            aria-hidden="true"
                                        />
                                        <span>Carregando página...</span>
                                    </div>
                                }
                            >
                                <Outlet />
                            </Suspense>
                        </ErrorBoundary>
                    </motion.div>
                </main>
            </div>
            <MobileBottomNav
                mobileSidebarOpen={mobileSidebarOpen}
                onOpenMobileSidebar={openMobileSidebar}
            />
        </div>
    );
}

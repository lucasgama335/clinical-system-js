import { APP_ROUTES } from '@/app/router/routeMeta';
import { WaitingQueueWidget } from '@/features/appointments/components/WaitingQueueWidget';
import { NoticesBell } from '@/features/notices/components/NoticesBell';
import { SeasonalLogoAccent } from '@/features/seasonal/components/SeasonalLogoAccent';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import { resolveActiveSeasonalTheme } from '@/features/seasonal/utils/seasonal';
import { BrandLogo } from '@/shared/components/ui/BrandLogo';
import { APP_NAME } from '@/shared/config/appConfig';
import { useFullscreen } from '@/shared/hooks/useFullscreen';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Maximize2, Minimize2, Moon, Sun } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { getBreadcrumbs } from './dashboardNav';
import { GlobalSearchTrigger } from './GlobalSearchModal';
import { UserAccountMenu } from './UserAccountMenu';

export function DashboardTopbar() {
    const location = useLocation();
    const { isDark, toggleTheme } = useResolvedTheme();
    const { isFullscreen, isSupported: isFullscreenSupported, toggleFullscreen } = useFullscreen();
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useEffectiveSeasonalOverride();
    const activeSeasonalTheme = resolveActiveSeasonalTheme(
        seasonalEffectsEnabled,
        seasonalPreviewOverride,
    );
    const breadcrumbs = getBreadcrumbs(location.pathname);
    return (
        <div className="lg:px-6 lg:pt-4 lg:pb-2 lg:bg-slate-100/90 lg:dark:bg-slate-950/90 lg:backdrop-blur-sm">
            <header
                data-testid="dashboard-topbar"
                className="flex h-14 lg:h-16 items-center justify-between gap-4 border-b border-slate-200/90 bg-white/95 px-4 sm:px-6 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:rounded-2xl lg:border"
            >
                <div className="flex items-center gap-3 min-w-0">
                    <Link
                        to={APP_ROUTES.home}
                        className="relative flex h-10 w-10 items-center justify-center lg:hidden shrink-0"
                        aria-label={`${APP_NAME} — Página Inicial`}
                    >
                        <BrandLogo
                            variant="mark"
                            tone={isDark ? 'dark' : 'light'}
                            markBoxClassName="h-10 w-10"
                            markFallbackClassName="rounded-xl bg-brand-700 text-brand-fg text-sm"
                            accent={
                                activeSeasonalTheme ? (
                                    <SeasonalLogoAccent
                                        theme={activeSeasonalTheme}
                                        tone={isDark ? 'on-dark' : 'on-light'}
                                        className="absolute -top-1.5 -left-1 h-4 w-5 -rotate-6"
                                    />
                                ) : undefined
                            }
                        />
                    </Link>
                    <nav
                        aria-label="Localização atual"
                        className="flex items-center gap-2 min-w-0 text-sm"
                    >
                        <Link
                            to={APP_ROUTES.home}
                            className="hidden sm:inline text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap transition-colors"
                        >
                            Painel
                        </Link>
                        {breadcrumbs.map((crumb, idx) => {
                            const isLast = idx === breadcrumbs.length - 1;
                            return (
                                <span
                                    key={`${crumb.to ?? crumb.label}-${idx}`}
                                    className={cn(
                                        'items-center gap-2 min-w-0',
                                        isLast ? 'inline-flex' : 'hidden sm:inline-flex shrink-0',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className="hidden sm:inline text-slate-300 dark:text-slate-700"
                                    >
                                        /
                                    </span>
                                    {crumb.to && !isLast ? (
                                        <Link
                                            to={crumb.to}
                                            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap transition-colors"
                                        >
                                            {crumb.label}
                                        </Link>
                                    ) : (
                                        <span className="font-display font-semibold text-slate-900 dark:text-white truncate">
                                            {crumb.label}
                                        </span>
                                    )}
                                </span>
                            );
                        })}
                    </nav>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <GlobalSearchTrigger />
                    <NoticesBell />
                    <WaitingQueueWidget />
                    <span
                        aria-hidden="true"
                        className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-800 mx-0.5"
                    />
                    {isFullscreenSupported && (
                        <button
                            type="button"
                            onClick={() => void toggleFullscreen()}
                            aria-label={
                                isFullscreen ? 'Sair da tela cheia' : 'Entrar em tela cheia'
                            }
                            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                            aria-pressed={isFullscreen}
                            className="hidden sm:flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors"
                        >
                            {isFullscreen ? (
                                <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                                <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label={
                            isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'
                        }
                        className="flex min-h-11 min-w-11 sm:px-3 items-center justify-center gap-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors"
                    >
                        {isDark ? (
                            <>
                                <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="hidden sm:inline whitespace-nowrap">Claro</span>
                            </>
                        ) : (
                            <>
                                <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="hidden sm:inline whitespace-nowrap">Escuro</span>
                            </>
                        )}
                    </button>
                    <UserAccountMenu />
                </div>
            </header>
        </div>
    );
}

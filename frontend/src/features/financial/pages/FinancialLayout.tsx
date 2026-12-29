import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { HandCoins, Receipt, Settings2, TrendingDown, Wallet } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';

export function FinancialLayout() {
    const { can } = useMyPermissions();

    const canAccessCashier =
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_CREATE) ||
        can(PERMISSIONS.FINANCIAL_UPDATE) ||
        can(PERMISSIONS.FINANCIAL_SHOW);

    const canAccessExpenses =
        can(PERMISSIONS.FINANCIAL_EXPENSES_SHOW) || can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE);

    const canAccessPayouts =
        can(PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_SHOW);

    const canAccessSettings =
        can(PERMISSIONS.SERVICES_SHOW) ||
        can(PERMISSIONS.SERVICES_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SETTINGS_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_EXPENSES_SHOW) ||
        can(PERMISSIONS.FINANCIAL_EXPENSES_MANAGE) ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_SHOW);

    return (
        <div className="space-y-6">
            <header className="rounded-2xl border border-slate-200 bg-white px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/30">
                            <Wallet className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div>
                            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white leading-tight">
                                Módulo Financeiro
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                                Movimentação de caixa, repasses médicos e configurações financeiras.
                            </p>
                        </div>
                    </div>

                    <nav
                        aria-label="Navegação do módulo financeiro"
                        className="inline-flex flex-wrap items-center gap-1 self-start lg:self-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70"
                    >
                        {canAccessCashier && (
                            <NavLink
                                to={APP_ROUTES.financial}
                                end
                                className={({ isActive }) =>
                                    cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                                        isActive
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )
                                }
                            >
                                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Caixa e Lançamentos</span>
                            </NavLink>
                        )}

                        {canAccessExpenses && (
                            <NavLink
                                to={APP_ROUTES.financialExpenses}
                                className={({ isActive }) =>
                                    cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                                        isActive
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )
                                }
                            >
                                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Despesas</span>
                            </NavLink>
                        )}

                        {canAccessPayouts && (
                            <NavLink
                                to={APP_ROUTES.financialPayouts}
                                className={({ isActive }) =>
                                    cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                                        isActive
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )
                                }
                            >
                                <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Repasses</span>
                            </NavLink>
                        )}

                        {canAccessSettings && (
                            <NavLink
                                to={APP_ROUTES.financialSettings}
                                className={({ isActive }) =>
                                    cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                                        isActive
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )
                                }
                            >
                                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Configurações</span>
                            </NavLink>
                        )}
                    </nav>
                </div>
            </header>

            <Outlet />
        </div>
    );
}

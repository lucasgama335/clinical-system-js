import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { ShieldCheck, Stethoscope } from 'lucide-react';
import { Link } from 'react-router';
import { useUpdateDefaultDashboard } from '../api/dashboardQueries';

export interface DashboardViewSwitcherProps {
    current: 'professional' | 'administrative';
}

const VIEW_COPY: Record<
    DashboardViewSwitcherProps['current'],
    { label: string; description: string }
> = {
    professional: {
        label: 'Dashboard do profissional',
        description: 'Sua agenda, atendimentos e repasses em resumo.',
    },
    administrative: {
        label: 'Dashboard administrativa',
        description: 'Dados técnicos de usuários, departamentos, permissões e segurança.',
    },
};

export function DashboardViewSwitcher({ current }: DashboardViewSwitcherProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { can, isLoading } = useMyPermissions();
    const updateDefaultDashboardMutation = useUpdateDefaultDashboard();
    const canAccessAdministrative = !isLoading && can(PERMISSIONS.DASHBOARD_ADMIN);
    const isProfessional = current === 'professional';
    const copy = VIEW_COPY[current];

    const handleSelect = (target: DashboardViewSwitcherProps['current']) => {
        if (!canAccessAdministrative || target === current) return;
        updateDefaultDashboardMutation.mutate(target, {
            onError: (error) => {
                addToast({
                    variant: 'error',
                    title: 'Não foi possível salvar sua dashboard inicial',
                    description: getApiErrorMessage(error),
                });
            },
        });
    };

    return (
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
                <span
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1',
                        isProfessional
                            ? 'bg-brand-50 text-brand-700 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-300 dark:ring-brand-500/30'
                            : 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700',
                    )}
                >
                    {isProfessional ? (
                        <Stethoscope className="h-4 w-4" aria-hidden="true" />
                    ) : (
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                </span>
                <div className="min-w-0">
                    <p className="font-display text-base font-bold leading-tight text-slate-950 dark:text-white">
                        {copy.label}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {copy.description}
                    </p>
                </div>
            </div>

            {canAccessAdministrative && (
                <nav
                    aria-label="Selecionar dashboard"
                    className="inline-flex self-start rounded-xl bg-slate-100 p-1 sm:self-auto dark:bg-slate-950/70"
                >
                    <Link
                        to={APP_ROUTES.dashboardProfessional}
                        onClick={() => handleSelect('professional')}
                        aria-current={isProfessional ? 'page' : undefined}
                        className={cn(
                            'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors',
                            isProfessional
                                ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                        )}
                    >
                        <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Profissional</span>
                    </Link>
                    <Link
                        to={APP_ROUTES.dashboardAdmin}
                        onClick={() => handleSelect('administrative')}
                        aria-current={!isProfessional ? 'page' : undefined}
                        className={cn(
                            'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors',
                            !isProfessional
                                ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                        )}
                    >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Administrativa</span>
                    </Link>
                </nav>
            )}
        </header>
    );
}

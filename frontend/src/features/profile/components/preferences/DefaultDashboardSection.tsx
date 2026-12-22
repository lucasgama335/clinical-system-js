import type { DefaultDashboard } from '@/features/auth/types';
import { useUpdateDefaultDashboard } from '@/features/dashboard/api/dashboardQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    Info,
    LayoutDashboard,
    Loader2,
    ShieldCheck,
    Stethoscope,
    type LucideIcon,
} from 'lucide-react';
import { PreferenceCard, PreferenceCheckBadge } from './PreferenceCard';
import {
    PREFERENCE_DESCRIPTION,
    PREFERENCE_ICON_TILE,
    PREFERENCE_ICON_TILE_IDLE,
    PREFERENCE_ICON_TILE_SELECTED,
    PREFERENCE_IDLE_TITLE,
    PREFERENCE_OPTION_BASE,
    PREFERENCE_OPTION_IDLE,
    PREFERENCE_OPTION_SELECTED,
    PREFERENCE_SELECTED_TITLE,
} from './preferenceStyles';

const DEFAULT_DASHBOARD_OPTIONS: readonly {
    id: DefaultDashboard;
    label: string;
    description: string;
    icon: LucideIcon;
}[] = [
    {
        id: 'professional',
        label: 'Dashboard do profissional',
        description: 'Abre com sua agenda, atendimentos e repasses em resumo.',
        icon: Stethoscope,
    },
    {
        id: 'administrative',
        label: 'Dashboard administrativa',
        description: 'Abre com a visão geral de usuários, departamentos, permissões e segurança.',
        icon: ShieldCheck,
    },
];

interface DefaultDashboardSectionProps {
    currentDefaultDashboard: DefaultDashboard;
}

export function DefaultDashboardSection({ currentDefaultDashboard }: DefaultDashboardSectionProps) {
    const updateDefaultDashboardMutation = useUpdateDefaultDashboard();
    const addToast = useAppStore((s) => s.addToast);
    const pendingValue = updateDefaultDashboardMutation.isPending
        ? updateDefaultDashboardMutation.variables
        : undefined;

    const handleSelectDefaultDashboard = async (value: DefaultDashboard) => {
        if (value === currentDefaultDashboard) return;
        try {
            await updateDefaultDashboardMutation.mutateAsync(value);
            addToast({
                variant: 'success',
                title: 'Dashboard inicial salva',
                description:
                    value === 'administrative'
                        ? 'Ao entrar no sistema, abriremos a dashboard administrativa.'
                        : 'Ao entrar no sistema, abriremos a dashboard do profissional.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar a dashboard inicial',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <PreferenceCard
            icon={LayoutDashboard}
            title="Dashboard inicial"
            description="Escolha qual dashboard deve abrir quando você entrar no sistema. Ao alternar pelo seletor no topo das dashboards, esta preferência também é atualizada."
        >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEFAULT_DASHBOARD_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const selected = currentDefaultDashboard === option.id;
                    const pending = pendingValue === option.id;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            aria-pressed={selected}
                            disabled={updateDefaultDashboardMutation.isPending}
                            onClick={() => void handleSelectDefaultDashboard(option.id)}
                            className={cn(
                                PREFERENCE_OPTION_BASE,
                                'gap-3.5 p-4',
                                selected ? PREFERENCE_OPTION_SELECTED : PREFERENCE_OPTION_IDLE,
                            )}
                        >
                            <span
                                aria-hidden="true"
                                className={cn(
                                    PREFERENCE_ICON_TILE,
                                    'h-10 w-10 rounded-xl',
                                    selected
                                        ? PREFERENCE_ICON_TILE_SELECTED
                                        : PREFERENCE_ICON_TILE_IDLE,
                                )}
                            >
                                <Icon className="h-5 w-5" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="flex items-start justify-between gap-2">
                                    <span
                                        className={cn(
                                            'text-sm font-semibold',
                                            selected
                                                ? PREFERENCE_SELECTED_TITLE
                                                : PREFERENCE_IDLE_TITLE,
                                        )}
                                    >
                                        {option.label}
                                    </span>
                                    {pending ? (
                                        <Loader2
                                            className="h-4 w-4 shrink-0 animate-spin text-brand-600 dark:text-brand-300"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <PreferenceCheckBadge selected={selected} />
                                    )}
                                </span>
                                <span className={PREFERENCE_DESCRIPTION}>{option.description}</span>
                                {selected && (
                                    <span className="mt-2 inline-flex items-center rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-brand-700 ring-1 ring-brand-200 dark:bg-slate-900/50 dark:text-brand-200 dark:ring-brand-500/30">
                                        Padrão atual
                                    </span>
                                )}
                            </span>
                        </button>
                    );
                })}
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Esta preferência é salva na sua conta e acompanha você em qualquer dispositivo.
            </p>
        </PreferenceCard>
    );
}

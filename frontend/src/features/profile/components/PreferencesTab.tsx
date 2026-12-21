import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import type { DefaultDashboard } from '@/features/auth/types';
import { useUpdateDefaultDashboard } from '@/features/dashboard/api/dashboardQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import {
    DEFAULT_SIDEBAR_COLOR_SCHEME,
    DEFAULT_SIDEBAR_VARIANT,
    useAppStore,
} from '@/shared/stores/appStore';
import type { SidebarColorScheme, SidebarVariant, ThemeMode } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { Monitor, Moon, RotateCcw, ShieldCheck, Stethoscope, Sun } from 'lucide-react';
import { PrimaryColorSection } from './preferences/PrimaryColorSection';
import { SeasonalPreferencesSection } from './preferences/SeasonalPreferencesSection';

const THEME_OPTIONS: readonly { id: ThemeMode; label: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Claro', icon: Sun },
    { id: 'dark', label: 'Escuro', icon: Moon },
    { id: 'system', label: 'Sistema', icon: Monitor },
];

const SIDEBAR_VARIANT_OPTIONS: readonly {
    id: SidebarVariant;
    label: string;
    description: string;
}[] = [
    {
        id: 'floating',
        label: 'Flutuante',
        description: 'Destacada com cantos arredondados e margens ao redor.',
    },
    {
        id: 'docked',
        label: 'Acoplada',
        description: 'Fixada sem margens nas bordas esquerda, topo e base.',
    },
];

const DEFAULT_DASHBOARD_OPTIONS: readonly {
    id: DefaultDashboard;
    label: string;
    description: string;
    icon: typeof Stethoscope;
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

const SIDEBAR_COLOR_SCHEME_OPTIONS: readonly {
    id: SidebarColorScheme;
    label: string;
    description: string;
}[] = [
    {
        id: 'primary',
        label: 'Cor primária',
        description: 'Acompanha a cor principal do sistema no modo claro com contraste automático.',
    },
    {
        id: 'neutral',
        label: 'Neutra',
        description: 'Fundo claro ou escuro discreto acompanhando o tema da interface.',
    },
];

export function PreferencesTab() {
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const { data: currentUser } = useCurrentUser();
    const updateDefaultDashboardMutation = useUpdateDefaultDashboard();
    const canAccessAdministrative = !loadingPermissions && can(PERMISSIONS.DASHBOARD_ADMIN);
    const defaultDashboard: DefaultDashboard = currentUser?.defaultDashboard ?? 'professional';
    const { isDark } = useResolvedTheme();
    const theme = useAppStore((s) => s.theme);
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || DEFAULT_SIDEBAR_VARIANT;
    const sidebarColorScheme =
        useAppStore((s) => s.sidebarColorScheme) || DEFAULT_SIDEBAR_COLOR_SCHEME;
    const setTheme = useAppStore((s) => s.setTheme);
    const setReducedMotion = useAppStore((s) => s.setReducedMotion);
    const setSidebarVariant = useAppStore((s) => s.setSidebarVariant);
    const setSidebarColorScheme = useAppStore((s) => s.setSidebarColorScheme);
    const resetSidebarStyle = useAppStore((s) => s.resetSidebarStyle);
    const addToast = useAppStore((s) => s.addToast);

    const effectiveSidebarColorScheme: SidebarColorScheme = isDark ? 'neutral' : sidebarColorScheme;
    const isDefaultSidebarStyle =
        sidebarVariant === DEFAULT_SIDEBAR_VARIANT &&
        sidebarColorScheme === DEFAULT_SIDEBAR_COLOR_SCHEME;

    const handleSelectSidebarVariant = (variant: SidebarVariant) => {
        setSidebarVariant(variant);
        addToast({
            variant: 'info',
            title: variant === 'docked' ? 'Barra lateral acoplada' : 'Barra lateral flutuante',
            description:
                variant === 'docked'
                    ? 'A navegação lateral agora fica fixada sem margens externas.'
                    : 'A navegação lateral voltou ao formato flutuante com margens.',
        });
    };

    const handleSelectSidebarColorScheme = (scheme: SidebarColorScheme) => {
        setSidebarColorScheme(scheme);
        addToast({
            variant: 'info',
            title: scheme === 'primary' ? 'Barra lateral na cor primária' : 'Barra lateral neutra',
            description:
                scheme === 'primary'
                    ? isDark
                        ? 'Preferência salva para o modo claro. No modo escuro, a barra lateral permanece neutra.'
                        : 'A barra lateral agora acompanha a cor primária do sistema.'
                    : 'A barra lateral agora usa o fundo neutro do tema atual.',
        });
    };

    const handleResetSidebarStyle = () => {
        resetSidebarStyle();
        addToast({
            variant: 'info',
            title: 'Estilo da barra lateral restaurado',
            description: 'A barra lateral voltou para o padrão (Flutuante e Cor primária).',
        });
    };

    const handleSelectDefaultDashboard = async (value: DefaultDashboard) => {
        if (value === defaultDashboard) return;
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
        <section
            role="tabpanel"
            id="profile-panel-preferences"
            aria-labelledby="profile-tab-preferences"
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-6"
        >
            {canAccessAdministrative && (
                <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Dashboard inicial
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Escolha qual dashboard deve abrir quando você entrar no sistema. Ao alternar
                        pelo seletor no topo das dashboards, essa preferência também é atualizada.
                    </p>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {DEFAULT_DASHBOARD_OPTIONS.map((option) => {
                            const Icon = option.icon;
                            const selected = defaultDashboard === option.id;
                            return (
                                <button
                                    key={option.id}
                                    type="button"
                                    aria-pressed={selected}
                                    disabled={updateDefaultDashboardMutation.isPending}
                                    onClick={() => void handleSelectDefaultDashboard(option.id)}
                                    className={cn(
                                        'flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-70',
                                        selected
                                            ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1',
                                            selected
                                                ? 'bg-white/70 text-brand-700 ring-brand-200 dark:bg-slate-900/50 dark:text-brand-200 dark:ring-brand-400/40'
                                                : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
                                        )}
                                    >
                                        <Icon className="h-5 w-5" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span
                                            className={cn(
                                                'block text-sm font-semibold',
                                                selected
                                                    ? 'text-brand-700 dark:text-brand-200'
                                                    : 'text-slate-900 dark:text-white',
                                            )}
                                        >
                                            {option.label}
                                        </span>
                                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                            {option.description}
                                        </span>
                                        {selected && (
                                            <span className="mt-2 inline-flex items-center rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-slate-900/50 dark:text-brand-200">
                                                Padrão atual
                                            </span>
                                        )}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Aparência da interface
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Escolha o esquema de cores mais confortável para o seu ambiente de trabalho.
                </p>
                <div className="mt-4 grid grid-cols-3 gap-3">
                    {THEME_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const selected = theme === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setTheme(opt.id)}
                                className={cn(
                                    'flex min-h-14 flex-col sm:flex-row items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer',
                                    selected
                                        ? 'border-brand-700 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{opt.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
            <PrimaryColorSection />
            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-5">
                <div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Estilo da barra lateral
                            </h3>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Escolha o formato e o esquema de cores da navegação lateral.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isDefaultSidebarStyle}
                            onClick={handleResetSidebarStyle}
                            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="self-start shrink-0"
                        >
                            Restaurar padrão
                        </Button>
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {SIDEBAR_VARIANT_OPTIONS.map((opt) => {
                            const selected = sidebarVariant === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => handleSelectSidebarVariant(opt.id)}
                                    className={cn(
                                        'flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                                        selected
                                            ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'relative flex h-12 w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-100 dark:bg-slate-950',
                                            selected
                                                ? 'border-brand-700/40 dark:border-brand-400/50'
                                                : 'border-slate-200 dark:border-slate-700',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                effectiveSidebarColorScheme === 'primary'
                                                    ? 'bg-brand-700'
                                                    : 'bg-white border-r border-slate-200 dark:bg-slate-800 dark:border-slate-700',
                                                opt.id === 'floating'
                                                    ? 'my-1.5 ml-1.5 w-3.5 rounded-sm'
                                                    : 'h-full w-4 rounded-none',
                                            )}
                                        />
                                        <span className="flex-1 p-1.5 space-y-1">
                                            <span className="block h-2 w-full rounded-xs bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80" />
                                            <span className="block h-4 w-full rounded-xs bg-white/70 dark:bg-slate-800/60" />
                                        </span>
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span
                                            className={cn(
                                                'block text-sm font-semibold',
                                                selected
                                                    ? 'text-brand-700 dark:text-brand-200'
                                                    : 'text-slate-900 dark:text-white',
                                            )}
                                        >
                                            {opt.label}
                                        </span>
                                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                            {opt.description}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Cor da barra lateral
                    </p>
                    {isDark && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            No modo escuro, a barra lateral utiliza automaticamente a cor neutra. A
                            escolha abaixo se aplica ao modo claro.
                        </p>
                    )}
                    <div
                        role="group"
                        aria-label="Cor da barra lateral"
                        className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                        {SIDEBAR_COLOR_SCHEME_OPTIONS.map((opt) => {
                            const selected = sidebarColorScheme === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => handleSelectSidebarColorScheme(opt.id)}
                                    className={cn(
                                        'flex items-start gap-3.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                                        selected
                                            ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'relative flex h-12 w-16 shrink-0 overflow-hidden rounded-lg border bg-slate-100 dark:bg-slate-950',
                                            selected
                                                ? 'border-brand-700/40 dark:border-brand-400/50'
                                                : 'border-slate-200 dark:border-slate-700',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'my-1.5 ml-1.5 w-3.5 rounded-sm flex flex-col gap-0.5 p-0.5',
                                                opt.id === 'primary'
                                                    ? 'bg-brand-700'
                                                    : 'bg-white border border-slate-200 dark:bg-slate-800 dark:border-slate-700',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'block h-1 w-full rounded-full',
                                                    opt.id === 'primary'
                                                        ? 'bg-brand-fg/80'
                                                        : 'bg-brand-700 dark:bg-brand-400',
                                                )}
                                            />
                                            <span
                                                className={cn(
                                                    'block h-1 w-2/3 rounded-full',
                                                    opt.id === 'primary'
                                                        ? 'bg-brand-fg/40'
                                                        : 'bg-slate-300 dark:bg-slate-600',
                                                )}
                                            />
                                        </span>
                                        <span className="flex-1 p-1.5 space-y-1">
                                            <span className="block h-2 w-full rounded-xs bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80" />
                                            <span className="block h-4 w-full rounded-xs bg-white/70 dark:bg-slate-800/60" />
                                        </span>
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span
                                            className={cn(
                                                'block text-sm font-semibold',
                                                selected
                                                    ? 'text-brand-700 dark:text-brand-200'
                                                    : 'text-slate-900 dark:text-white',
                                            )}
                                        >
                                            {opt.label}
                                        </span>
                                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                            {opt.description}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
            <SeasonalPreferencesSection />
            <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Acessibilidade
                </h3>
                <div className="flex items-center justify-between gap-4 py-1">
                    <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                            Reduzir animações de transição
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Minimiza movimentos entre telas e janelas modais, além de respeitar a
                            configuração do sistema operacional.
                        </p>
                    </div>
                    <Switch
                        checked={reducedMotion}
                        onChange={(value) => {
                            setReducedMotion(value);
                            addToast({
                                variant: 'info',
                                title: value ? 'Animações reduzidas' : 'Animações padrão ativadas',
                            });
                        }}
                        ariaLabel="Reduzir animações de transição"
                    />
                </div>
            </div>
        </section>
    );
}

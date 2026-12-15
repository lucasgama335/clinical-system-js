import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import type { SidebarVariant, ThemeMode } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { Monitor, Moon, Sun } from 'lucide-react';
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

export function PreferencesTab() {
    const theme = useAppStore((s) => s.theme);
    const reducedMotion = useAppStore((s) => s.reducedMotion);
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || 'floating';
    const setTheme = useAppStore((s) => s.setTheme);
    const setReducedMotion = useAppStore((s) => s.setReducedMotion);
    const setSidebarVariant = useAppStore((s) => s.setSidebarVariant);
    const addToast = useAppStore((s) => s.addToast);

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

    return (
        <section
            role="tabpanel"
            id="profile-panel-preferences"
            aria-labelledby="profile-tab-preferences"
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-6"
        >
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

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Estilo da barra lateral
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Escolha entre a barra lateral flutuante com margens ou acoplada diretamente às
                    bordas da página.
                </p>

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
                                            'bg-brand-700 dark:bg-brand-400',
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
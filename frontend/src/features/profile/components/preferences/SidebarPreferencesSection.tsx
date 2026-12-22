import { Button } from '@/shared/components/ui/Button';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import {
    DEFAULT_SIDEBAR_COLOR_SCHEME,
    DEFAULT_SIDEBAR_VARIANT,
    useAppStore,
} from '@/shared/stores/appStore';
import type { SidebarColorScheme, SidebarVariant } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { Moon, PanelLeft, RotateCcw } from 'lucide-react';
import { PreferenceCard, PreferenceCheckBadge } from './PreferenceCard';
import {
    PREFERENCE_DESCRIPTION,
    PREFERENCE_IDLE_TITLE,
    PREFERENCE_OPTION_BASE,
    PREFERENCE_OPTION_IDLE,
    PREFERENCE_OPTION_SELECTED,
    PREFERENCE_SELECTED_TITLE,
} from './preferenceStyles';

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

const SIDEBAR_COLOR_SCHEME_OPTIONS: readonly {
    id: SidebarColorScheme;
    label: string;
    description: string;
}[] = [
    {
        id: 'primary',
        label: 'Cor primária',
        description: 'Acompanha a cor principal do sistema no modo claro.',
    },
    {
        id: 'neutral',
        label: 'Neutra',
        description: 'Fundo discreto que acompanha o tema da interface.',
    },
];

function SidebarStylePreview({
    variant,
    colorScheme,
}: {
    variant: SidebarVariant;
    colorScheme: SidebarColorScheme;
}) {
    const isBrand = colorScheme === 'primary';
    const isFloating = variant === 'floating';

    return (
        <div
            aria-hidden="true"
            className="relative h-56 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950"
        >
            <div className="absolute inset-x-0 top-0 flex h-7 items-center gap-1.5 border-b border-slate-200/80 bg-white px-2 dark:border-slate-800 dark:bg-slate-900">
                <span className="h-1.5 w-14 rounded-full bg-slate-200 dark:bg-slate-700" />
                <span className="ml-auto h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
            </div>

            <div
                className={cn(
                    'absolute z-10 flex w-14 flex-col gap-1.5 p-1.5',
                    isFloating
                        ? cn(
                              'bottom-2 left-2 top-9 rounded-xl border shadow-md',
                              isBrand
                                  ? 'border-brand-800/40 dark:border-white/10'
                                  : 'border-slate-200 shadow-slate-900/10 dark:border-slate-800',
                          )
                        : cn(
                              'bottom-0 left-0 top-7 rounded-none border-r',
                              isBrand
                                  ? 'border-brand-800/40 dark:border-white/10'
                                  : 'border-slate-200 dark:border-slate-800',
                          ),
                    isBrand
                        ? 'bg-brand-700 text-brand-fg'
                        : 'bg-linear-to-b from-white via-white to-slate-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950',
                )}
            >
                <span
                    className={cn(
                        'mx-auto flex h-5 w-5 items-center justify-center rounded-md',
                        isBrand
                            ? 'bg-white/15 ring-1 ring-white/25'
                            : 'bg-linear-to-br from-brand-600 to-brand-800 text-brand-fg',
                    )}
                >
                    <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
                </span>
                <span
                    className={cn(
                        'flex h-4 items-center gap-1 rounded-md px-1',
                        isBrand ? 'bg-white/20' : 'bg-brand-50 dark:bg-brand-500/15',
                    )}
                >
                    <span
                        className={cn(
                            'h-1 w-1 rounded-full',
                            isBrand ? 'bg-brand-fg' : 'bg-brand-700 dark:bg-brand-300',
                        )}
                    />
                    <span
                        className={cn(
                            'h-1 w-5 rounded-full',
                            isBrand ? 'bg-brand-fg/85' : 'bg-brand-700/80 dark:bg-brand-300/80',
                        )}
                    />
                </span>
                {[0, 1, 2].map((item) => (
                    <span key={item} className="flex h-4 items-center gap-1 px-1">
                        <span
                            className={cn(
                                'h-1 w-1 rounded-full',
                                isBrand ? 'bg-white/50' : 'bg-slate-300 dark:bg-slate-600',
                            )}
                        />
                        <span
                            className={cn(
                                'h-1 rounded-full',
                                item === 1 ? 'w-4' : 'w-5',
                                isBrand ? 'bg-white/45' : 'bg-slate-200 dark:bg-slate-700',
                            )}
                        />
                    </span>
                ))}
            </div>

            <div className="flex h-full flex-col gap-2 pb-2 pl-18 pr-2 pt-9">
                <div className="flex items-center justify-between gap-2">
                    <span className="h-2 w-16 rounded-full bg-slate-300 dark:bg-slate-700" />
                    <span className="h-4 w-12 rounded-md bg-brand-700 dark:bg-brand-600" />
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5">
                    <span className="rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900" />
                    <span className="rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900" />
                    <span className="col-span-2 rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900" />
                </div>
            </div>
        </div>
    );
}

export function SidebarPreferencesSection() {
    const { isDark } = useResolvedTheme();
    const sidebarVariant = useAppStore((s) => s.sidebarVariant) || DEFAULT_SIDEBAR_VARIANT;
    const sidebarColorScheme =
        useAppStore((s) => s.sidebarColorScheme) || DEFAULT_SIDEBAR_COLOR_SCHEME;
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

    const variantLabel = sidebarVariant === 'docked' ? 'Acoplada' : 'Flutuante';
    const schemePreviewLabel =
        effectiveSidebarColorScheme === 'primary' ? 'Cor primária' : 'Neutra';

    return (
        <PreferenceCard
            icon={PanelLeft}
            title="Barra de navegação"
            description="Escolha o formato e as cores da navegação lateral. A prévia acompanha suas escolhas em tempo real."
            action={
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
            }
        >
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
                <div className="space-y-5">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Formato
                        </p>
                        <div
                            role="group"
                            aria-label="Formato da barra lateral"
                            className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2"
                        >
                            {SIDEBAR_VARIANT_OPTIONS.map((option) => {
                                const selected = sidebarVariant === option.id;
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => handleSelectSidebarVariant(option.id)}
                                        className={cn(
                                            PREFERENCE_OPTION_BASE,
                                            'p-3.5',
                                            selected
                                                ? PREFERENCE_OPTION_SELECTED
                                                : PREFERENCE_OPTION_IDLE,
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
                                                        : 'border-r border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800',
                                                    option.id === 'floating'
                                                        ? 'my-1.5 ml-1.5 w-3.5 rounded-sm'
                                                        : 'h-full w-4 rounded-none',
                                                )}
                                            />
                                            <span className="flex-1 space-y-1 p-1.5">
                                                <span className="block h-2 w-full rounded-xs border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-slate-800" />
                                                <span className="block h-4 w-full rounded-xs bg-white/70 dark:bg-slate-800/60" />
                                            </span>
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
                                                <PreferenceCheckBadge selected={selected} />
                                            </span>
                                            <span className={PREFERENCE_DESCRIPTION}>
                                                {option.description}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Cores da barra lateral
                            </p>
                            {isDark && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    <Moon className="h-3 w-3" aria-hidden="true" />
                                    No escuro: neutra automática
                                </span>
                            )}
                        </div>
                        {isDark && (
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                No modo escuro, a barra lateral usa automaticamente a cor neutra. A
                                escolha abaixo se aplica ao modo claro.
                            </p>
                        )}
                        <div
                            role="group"
                            aria-label="Cor da barra lateral"
                            className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2"
                        >
                            {SIDEBAR_COLOR_SCHEME_OPTIONS.map((option) => {
                                const selected = sidebarColorScheme === option.id;
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => handleSelectSidebarColorScheme(option.id)}
                                        className={cn(
                                            PREFERENCE_OPTION_BASE,
                                            'p-3.5',
                                            selected
                                                ? PREFERENCE_OPTION_SELECTED
                                                : PREFERENCE_OPTION_IDLE,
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
                                                    'my-1.5 ml-1.5 flex w-3.5 flex-col gap-0.5 rounded-sm p-0.5',
                                                    option.id === 'primary'
                                                        ? 'bg-brand-700'
                                                        : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800',
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        'block h-1 w-full rounded-full',
                                                        option.id === 'primary'
                                                            ? 'bg-brand-fg/80'
                                                            : 'bg-brand-700 dark:bg-brand-400',
                                                    )}
                                                />
                                                <span
                                                    className={cn(
                                                        'block h-1 w-2/3 rounded-full',
                                                        option.id === 'primary'
                                                            ? 'bg-brand-fg/40'
                                                            : 'bg-slate-300 dark:bg-slate-600',
                                                    )}
                                                />
                                            </span>
                                            <span className="flex-1 space-y-1 p-1.5">
                                                <span className="block h-2 w-full rounded-xs border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-slate-800" />
                                                <span className="block h-4 w-full rounded-xs bg-white/70 dark:bg-slate-800/60" />
                                            </span>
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
                                                <PreferenceCheckBadge selected={selected} />
                                            </span>
                                            <span className={PREFERENCE_DESCRIPTION}>
                                                {option.description}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div>
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Prévia
                        </p>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            {variantLabel} · {schemePreviewLabel}
                        </span>
                    </div>
                    <div className="mt-2.5">
                        <SidebarStylePreview
                            variant={sidebarVariant}
                            colorScheme={effectiveSidebarColorScheme}
                        />
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Simulação visual da navegação com as preferências atuais.
                    </p>
                </div>
            </div>
        </PreferenceCard>
    );
}

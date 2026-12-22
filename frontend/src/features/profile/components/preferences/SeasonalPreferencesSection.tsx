import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useEffectiveSeasonalOverride } from '@/features/seasonal/hooks/useEffectiveSeasonalOverride';
import {
    getActiveSeasonalThemeForDate,
    getSeasonalStatusMessage,
    SEASONAL_THEME_ORDER,
    SEASONAL_THEMES,
} from '@/features/seasonal/utils/seasonal';
import { Button } from '@/shared/components/ui/Button';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import type { SeasonalThemeId } from '@/shared/types/ui';
import { cn } from '@/shared/utils/cn';
import { CalendarDays, Check, RotateCcw, Sparkles } from 'lucide-react';
import { PreferenceCard } from './PreferenceCard';
import {
    PREFERENCE_IDLE_TITLE,
    PREFERENCE_OPTION_BASE,
    PREFERENCE_OPTION_IDLE,
    PREFERENCE_OPTION_SELECTED,
    PREFERENCE_SELECTED_TITLE,
} from './preferenceStyles';

export function SeasonalPreferencesSection() {
    const { data: currentUser } = useCurrentUser();
    const isSuperAdmin = Boolean(currentUser?.isSuperUser);
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const effectiveSeasonalOverride = useEffectiveSeasonalOverride();
    const setSeasonalEffectsEnabled = useAppStore((s) => s.setSeasonalEffectsEnabled);
    const setSeasonalPreviewOverride = useAppStore((s) => s.setSeasonalPreviewOverride);
    const addToast = useAppStore((s) => s.addToast);

    const naturalTheme = getActiveSeasonalThemeForDate();
    const isAutoSelected = seasonalEffectsEnabled && effectiveSeasonalOverride === 'auto';
    const statusMessage =
        !isSuperAdmin &&
        seasonalEffectsEnabled &&
        effectiveSeasonalOverride === 'auto' &&
        !naturalTheme
            ? 'Modo automático ativo: nenhum período festivo hoje.'
            : getSeasonalStatusMessage(seasonalEffectsEnabled, effectiveSeasonalOverride);

    const handleSelectAuto = () => {
        if (!seasonalEffectsEnabled) {
            setSeasonalEffectsEnabled(true);
        }
        setSeasonalPreviewOverride('auto');
        addToast({
            variant: 'info',
            title: 'Modo automático ativado',
            description: naturalTheme
                ? `Exibindo ${SEASONAL_THEMES[naturalTheme].label} conforme o calendário atual.`
                : 'Os efeitos aparecerão automaticamente nas próximas datas comemorativas.',
        });
    };

    const handleSelectPreview = (themeId: SeasonalThemeId) => {
        const item = SEASONAL_THEMES[themeId];
        if (!seasonalEffectsEnabled) {
            setSeasonalEffectsEnabled(true);
        }
        setSeasonalPreviewOverride(themeId);
        addToast({
            variant: 'info',
            title: `Testando: ${item.label}`,
            description: `Efeito sazonal aplicado (${item.periodLabel}).`,
        });
    };

    return (
        <PreferenceCard
            icon={Sparkles}
            title="Efeitos sazonais"
            description={
                isSuperAdmin
                    ? 'Decorações temáticas exibidas automaticamente nas datas comemorativas (Ano Novo, Carnaval, Páscoa, São João, Halloween e Natal), com opção para testar fora de época.'
                    : 'Decorações temáticas exibidas automaticamente nas datas comemorativas (Ano Novo, Carnaval, Páscoa, São João, Halloween e Natal).'
            }
            action={
                isSuperAdmin && effectiveSeasonalOverride !== 'auto' ? (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                            setSeasonalPreviewOverride('auto');
                            addToast({
                                variant: 'info',
                                title: 'Modo automático restaurado',
                                description:
                                    'Os efeitos sazonais voltaram a seguir o calendário atual.',
                            });
                        }}
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="self-start shrink-0"
                    >
                        Voltar ao automático
                    </Button>
                ) : undefined
            }
        >
            <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-start gap-3">
                        <span
                            aria-hidden="true"
                            className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1',
                                seasonalEffectsEnabled
                                    ? 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30'
                                    : 'bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700',
                            )}
                        >
                            <Sparkles className="h-4 w-4" />
                        </span>
                        <div>
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                Exibir efeitos sazonais
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                {statusMessage}
                            </p>
                        </div>
                    </div>
                    <Switch
                        checked={seasonalEffectsEnabled}
                        onChange={(value) => {
                            setSeasonalEffectsEnabled(value);
                            addToast({
                                variant: 'info',
                                title: value
                                    ? 'Efeitos sazonais ativados'
                                    : 'Efeitos sazonais desativados',
                                description: value
                                    ? 'As decorações sazonais estão habilitadas na interface.'
                                    : 'Todas as decorações sazonais foram ocultadas.',
                            });
                        }}
                        ariaLabel="Ativar ou desativar efeitos sazonais"
                    />
                </div>

                {isSuperAdmin && (
                    <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Modo de exibição e teste fora de época
                            </p>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Escolha um tema para visualizar na hora
                            </span>
                        </div>
                        <div
                            role="group"
                            aria-label="Selecionar efeito sazonal para testar"
                            className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7"
                        >
                            <button
                                type="button"
                                aria-pressed={isAutoSelected}
                                onClick={handleSelectAuto}
                                className={cn(
                                    PREFERENCE_OPTION_BASE,
                                    'items-center gap-2.5 p-3',
                                    isAutoSelected
                                        ? PREFERENCE_OPTION_SELECTED
                                        : PREFERENCE_OPTION_IDLE,
                                )}
                            >
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1',
                                        isAutoSelected
                                            ? 'bg-brand-700 text-brand-fg ring-brand-700 dark:bg-brand-500 dark:ring-brand-500'
                                            : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
                                    )}
                                >
                                    {isAutoSelected ? (
                                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                    ) : (
                                        <CalendarDays className="h-3.5 w-3.5" />
                                    )}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span
                                        className={cn(
                                            'block truncate text-xs font-semibold',
                                            isAutoSelected
                                                ? PREFERENCE_SELECTED_TITLE
                                                : PREFERENCE_IDLE_TITLE,
                                        )}
                                    >
                                        Automático
                                    </span>
                                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                                        {naturalTheme
                                            ? `Hoje: ${SEASONAL_THEMES[naturalTheme].label}`
                                            : 'Pelo calendário'}
                                    </span>
                                </span>
                            </button>
                            {SEASONAL_THEME_ORDER.map((themeId) => {
                                const item = SEASONAL_THEMES[themeId];
                                const selected =
                                    seasonalEffectsEnabled && effectiveSeasonalOverride === themeId;
                                return (
                                    <button
                                        key={themeId}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => handleSelectPreview(themeId)}
                                        className={cn(
                                            PREFERENCE_OPTION_BASE,
                                            'items-center gap-2.5 p-3',
                                            selected
                                                ? PREFERENCE_OPTION_SELECTED
                                                : PREFERENCE_OPTION_IDLE,
                                        )}
                                    >
                                        <span
                                            aria-hidden="true"
                                            style={{ backgroundColor: item.swatchHex }}
                                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                                        >
                                            {selected ? (
                                                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                            ) : (
                                                <span
                                                    className="h-2 w-2 rounded-full"
                                                    style={{ backgroundColor: item.accentHex }}
                                                />
                                            )}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span
                                                className={cn(
                                                    'block truncate text-xs font-semibold',
                                                    selected
                                                        ? PREFERENCE_SELECTED_TITLE
                                                        : PREFERENCE_IDLE_TITLE,
                                                )}
                                            >
                                                {item.label}
                                            </span>
                                            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                {item.periodLabel}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </PreferenceCard>
    );
}

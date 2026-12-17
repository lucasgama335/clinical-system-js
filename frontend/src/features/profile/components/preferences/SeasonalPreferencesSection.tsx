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
import { Calendar, Check, RotateCcw } from 'lucide-react';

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
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Efeitos sazonais
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {isSuperAdmin
                            ? 'Ativados automaticamente nas datas comemorativas (Ano Novo, Carnaval, Páscoa, São João, Halloween e Natal), com opção para testar fora de época.'
                            : 'Ativados automaticamente nas datas comemorativas (Ano Novo, Carnaval, Páscoa, São João, Halloween e Natal).'}
                    </p>
                </div>
                {isSuperAdmin && effectiveSeasonalOverride !== 'auto' && (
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
                )}
            </div>
            <div className="flex items-center justify-between gap-4 py-1">
                <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                        Exibir efeitos sazonais
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        {getSeasonalStatusMessage(
                            seasonalEffectsEnabled,
                            effectiveSeasonalOverride,
                        )}
                    </p>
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
                <div className="space-y-2.5 pt-1">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Modo de exibição e teste fora de época
                    </p>
                    <div
                        role="group"
                        aria-label="Selecionar efeito sazonal para testar"
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                    >
                        <button
                            type="button"
                            aria-pressed={isAutoSelected}
                            onClick={handleSelectAuto}
                            className={cn(
                                'flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                                isAutoSelected
                                    ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                            )}
                        >
                            <span
                                aria-hidden="true"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                                <Calendar className="h-3.5 w-3.5" />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    Automático
                                </span>
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
                                        'flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer',
                                        selected
                                            ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        style={{ backgroundColor: item.swatchHex }}
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white shadow-xs ring-1 ring-black/10 dark:ring-white/15"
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
                                        <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                            {item.label}
                                        </span>
                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
    );
}

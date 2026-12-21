import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    DEFAULT_PRIMARY_COLOR,
    getAccessibleForeground,
    normalizeHex,
    PRIMARY_COLOR_PRESETS,
} from '@/shared/utils/themeColor';
import { Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';

export function PrimaryColorSection() {
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;
    const setPrimaryColor = useAppStore((s) => s.setPrimaryColor);
    const resetPrimaryColor = useAppStore((s) => s.resetPrimaryColor);
    const addToast = useAppStore((s) => s.addToast);

    const [hexDraft, setHexDraft] = useState<{ source: string; value: string } | null>(null);

    const displayedHex =
        hexDraft && hexDraft.source === primaryColor ? hexDraft.value : primaryColor.toUpperCase();
    const isDefaultPrimaryColor = primaryColor.toLowerCase() === DEFAULT_PRIMARY_COLOR;

    const handleHexInputChange = (value: string) => {
        const upper = value.toUpperCase();
        const normalized = normalizeHex(upper);
        if (normalized) {
            setHexDraft(null);
            setPrimaryColor(normalized);
            return;
        }
        setHexDraft({ source: primaryColor, value: upper });
    };

    const handleResetPrimaryColor = () => {
        setHexDraft(null);
        resetPrimaryColor();
        addToast({
            variant: 'info',
            title: 'Cor padrão restaurada',
            description: `A cor primária voltou para o padrão original (${DEFAULT_PRIMARY_COLOR.toUpperCase()}).`,
        });
    };

    return (
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Cor primária do sistema
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Escolha uma cor na paleta ou defina um tom personalizado para botões,
                        destaques e navegação ativa.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isDefaultPrimaryColor}
                    onClick={handleResetPrimaryColor}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                    className="self-start shrink-0"
                >
                    Restaurar padrão
                </Button>
            </div>

            <div
                role="group"
                aria-label="Paleta de cores primárias sugeridas"
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
            >
                {PRIMARY_COLOR_PRESETS.map((preset) => {
                    const selected = primaryColor.toLowerCase() === preset.hex.toLowerCase();
                    const fg = getAccessibleForeground(preset.hex);
                    return (
                        <button
                            key={preset.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setPrimaryColor(preset.hex)}
                            className={cn(
                                'flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer',
                                selected
                                    ? 'border-brand-700 bg-brand-50/80 dark:border-brand-400 dark:bg-brand-500/20'
                                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70',
                            )}
                        >
                            <span
                                style={{ backgroundColor: preset.hex, color: fg }}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                                aria-hidden="true"
                            >
                                {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {preset.name}
                                </span>
                                <span className="block font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400 tabular-nums">
                                    {preset.hex}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex items-center gap-3">
                    <label
                        htmlFor="custom-primary-color-picker"
                        className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 shadow-xs"
                        style={{ backgroundColor: primaryColor }}
                        title="Abrir seletor livre de cor"
                    >
                        <input
                            id="custom-primary-color-picker"
                            type="color"
                            value={primaryColor}
                            onChange={(e) => setPrimaryColor(e.target.value)}
                            aria-label="Selecionar cor primária personalizada"
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                    </label>
                    <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            Cor personalizada
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Clique na amostra ao lado ou informe um código hexadecimal.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <label htmlFor="custom-primary-color-hex" className="sr-only">
                        Código hexadecimal da cor primária
                    </label>
                    <input
                        id="custom-primary-color-hex"
                        type="text"
                        value={displayedHex}
                        onChange={(e) => handleHexInputChange(e.target.value)}
                        onBlur={() => setHexDraft(null)}
                        maxLength={7}
                        placeholder="#18284C"
                        className="w-28 min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs font-medium uppercase text-slate-900 focus:border-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white tabular-nums"
                    />
                </div>
            </div>
        </div>
    );
}

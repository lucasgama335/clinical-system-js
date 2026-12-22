import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    DEFAULT_PRIMARY_COLOR,
    getAccessibleForeground,
    normalizeHex,
    PRIMARY_COLOR_PRESETS,
} from '@/shared/utils/themeColor';
import { Check, Droplet, RotateCcw } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { PreferenceCard } from './PreferenceCard';
import { PREFERENCE_FOCUS_CLASSES } from './preferenceStyles';

export function PrimaryColorSection() {
    const primaryColor = useAppStore((s) => s.primaryColor) || DEFAULT_PRIMARY_COLOR;
    const setPrimaryColor = useAppStore((s) => s.setPrimaryColor);
    const resetPrimaryColor = useAppStore((s) => s.resetPrimaryColor);
    const addToast = useAppStore((s) => s.addToast);

    const hexInputId = useId();
    const hexErrorId = useId();
    const hexHelperId = useId();
    const pickerId = useId();

    const currentHex = normalizeHex(primaryColor) ?? DEFAULT_PRIMARY_COLOR;
    const currentForeground = getAccessibleForeground(currentHex);
    const isDefaultPrimaryColor = currentHex === DEFAULT_PRIMARY_COLOR;
    const [hexDraft, setHexDraft] = useState<string | null>(null);
    const [hexInvalid, setHexInvalid] = useState(false);

    const displayedHex = hexDraft ?? primaryColor.toUpperCase();
    const normalizedDraft = hexDraft === null ? null : normalizeHex(hexDraft);
    const canApplyHex = normalizedDraft !== null && normalizedDraft !== currentHex;

    const clearHexDraft = () => {
        setHexDraft(null);
        setHexInvalid(false);
    };

    const handleSelectPreset = (hex: string) => {
        clearHexDraft();
        setPrimaryColor(hex);
    };

    const handlePickerChange = (hex: string) => {
        clearHexDraft();
        setPrimaryColor(hex);
    };

    const handleHexChange = (value: string) => {
        setHexDraft(value.toUpperCase());
        setHexInvalid(false);
    };

    const applyHexDraft = () => {
        if (hexDraft === null) return;
        if (hexDraft.trim() === '') {
            clearHexDraft();
            return;
        }
        const normalized = normalizeHex(hexDraft);
        if (!normalized) {
            setHexInvalid(true);
            return;
        }
        if (normalized !== currentHex) {
            setPrimaryColor(normalized);
        }
        clearHexDraft();
    };

    const handleHexBlur = () => {
        if (hexDraft === null) return;
        if (hexDraft.trim() === '') {
            clearHexDraft();
            return;
        }
        if (normalizeHex(hexDraft)) {
            applyHexDraft();
        } else {
            setHexInvalid(true);
        }
    };

    const handleHexKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            applyHexDraft();
            return;
        }
        if (event.key === 'Escape') {
            clearHexDraft();
        }
    };

    const handleResetPrimaryColor = () => {
        clearHexDraft();
        resetPrimaryColor();
        addToast({
            variant: 'info',
            title: 'Cor padrão restaurada',
            description: `A cor primária voltou para o padrão original (${DEFAULT_PRIMARY_COLOR.toUpperCase()}).`,
        });
    };

    return (
        <PreferenceCard
            icon={Droplet}
            title="Cor de destaque"
            description="Personalize botões, destaques e elementos ativos do sistema. As tonalidades derivadas são ajustadas automaticamente para preservar o contraste e a legibilidade."
            action={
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
            }
        >
            <div className="space-y-5">
                <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Paleta sugerida
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Cor atual:{' '}
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                {currentHex.toUpperCase()}
                            </span>
                        </p>
                    </div>
                    <div
                        role="group"
                        aria-label="Paleta de cores primárias sugeridas"
                        className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                    >
                        {PRIMARY_COLOR_PRESETS.map((preset) => {
                            const selected = currentHex === preset.hex.toLowerCase();
                            const foreground = getAccessibleForeground(preset.hex);
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    aria-pressed={selected}
                                    title={`${preset.name} · ${preset.hex.toUpperCase()}`}
                                    onClick={() => handleSelectPreset(preset.hex)}
                                    className={cn(
                                        'flex min-h-12 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all duration-150 cursor-pointer',
                                        PREFERENCE_FOCUS_CLASSES,
                                        selected
                                            ? 'border-brand-700 bg-brand-50/80 shadow-[0_1px_2px_rgba(24,40,76,0.08)] dark:border-brand-400 dark:bg-brand-500/15'
                                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/70',
                                    )}
                                >
                                    <span
                                        style={{
                                            backgroundColor: preset.hex,
                                            color: foreground,
                                        }}
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                                        aria-hidden="true"
                                    >
                                        {selected && (
                                            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                        )}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">
                                            {preset.name}
                                        </span>
                                        <span className="block font-mono text-[10px] uppercase tabular-nums text-slate-500 dark:text-slate-400">
                                            {preset.hex}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Prévia
                        </p>
                        <div
                            aria-hidden="true"
                            className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-700 text-brand-fg dark:bg-brand-600">
                                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                    </span>
                                    Exemplo de aplicação
                                </span>
                                <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700 ring-1 ring-brand-200 dark:bg-brand-500/20 dark:text-brand-200 dark:ring-brand-500/30">
                                    Novo
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center rounded-lg bg-brand-700 px-2.5 py-1.5 text-[11px] font-semibold text-brand-fg shadow-xs dark:bg-brand-600">
                                    Botão principal
                                </span>
                                <span className="inline-flex items-center rounded-lg border border-brand-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-brand-800 dark:border-brand-700 dark:bg-slate-900 dark:text-brand-200">
                                    Secundário
                                </span>
                                <span className="inline-flex items-center text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                                    Link de ação
                                </span>
                            </div>
                            <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                    <span>Indicador de uso</span>
                                    <span>68%</span>
                                </div>
                                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                    <span className="block h-full w-2/3 rounded-full bg-brand-600 dark:bg-brand-500" />
                                </div>
                            </div>
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            Fundos, textos e bordas são derivados automaticamente para manter o
                            contraste em todos os temas.
                        </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <div className="flex items-center gap-3">
                            <label
                                htmlFor={pickerId}
                                title="Abrir seletor de cores do navegador"
                                className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-slate-300 shadow-xs focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-600 dark:border-slate-700"
                                style={{
                                    backgroundColor: currentHex,
                                    color: currentForeground,
                                }}
                            >
                                <Droplet className="h-4 w-4" aria-hidden="true" />
                                <input
                                    id={pickerId}
                                    type="color"
                                    value={currentHex}
                                    onChange={(event) => handlePickerChange(event.target.value)}
                                    aria-label="Selecionar cor de destaque personalizada"
                                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                />
                            </label>
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                    Cor personalizada
                                </p>
                                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                    Use o seletor de cores ou digite o código hexadecimal.
                                </p>
                            </div>
                        </div>

                        <div className="mt-3 flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                                <label htmlFor={hexInputId} className="sr-only">
                                    Código hexadecimal da cor de destaque
                                </label>
                                <input
                                    id={hexInputId}
                                    type="text"
                                    inputMode="text"
                                    autoComplete="off"
                                    spellCheck={false}
                                    value={displayedHex}
                                    onFocus={() => {
                                        if (hexDraft === null) {
                                            setHexDraft(primaryColor.toUpperCase());
                                            setHexInvalid(false);
                                        }
                                    }}
                                    onChange={(event) => handleHexChange(event.target.value)}
                                    onBlur={handleHexBlur}
                                    onKeyDown={handleHexKeyDown}
                                    maxLength={7}
                                    placeholder="#18284C"
                                    aria-invalid={hexInvalid || undefined}
                                    aria-describedby={hexInvalid ? hexErrorId : hexHelperId}
                                    className={cn(
                                        'block min-h-10 w-full rounded-lg border bg-white px-3 py-1.5 font-mono text-xs font-medium uppercase tabular-nums text-slate-900 transition-colors placeholder:text-slate-400 focus:border-brand-600 dark:bg-slate-900 dark:text-white',
                                        hexInvalid
                                            ? 'border-red-500 focus:border-red-600 dark:border-red-500'
                                            : 'border-slate-300 dark:border-slate-700',
                                    )}
                                />
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!canApplyHex}
                                onClick={applyHexDraft}
                                className="shrink-0"
                            >
                                Aplicar
                            </Button>
                        </div>
                        {hexInvalid ? (
                            <p
                                id={hexErrorId}
                                role="alert"
                                className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400"
                            >
                                Informe uma cor hexadecimal válida, como #18284C.
                            </p>
                        ) : (
                            <p
                                id={hexHelperId}
                                className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400"
                            >
                                Digite 6 dígitos (ex.: #18284C) e pressione Enter ou Aplicar.
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </PreferenceCard>
    );
}

import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { DENTAL_TOOTH_GROUPS, SUGGESTED_DENTAL_REGIONS, getToothLabel } from '../constants';

interface FollowUpToothRegionPickerProps {
    toothCodes: string[];
    regions: string[];
    disabled?: boolean;
    onToothCodesChange: (codes: string[]) => void;
    onRegionsChange: (regions: string[]) => void;
}

export function FollowUpToothRegionPicker({
    toothCodes,
    regions,
    disabled = false,
    onToothCodesChange,
    onRegionsChange,
}: FollowUpToothRegionPickerProps) {
    const [expanded, setExpanded] = useState(toothCodes.length > 0 || regions.length > 0);
    const [dentition, setDentition] = useState<'permanent' | 'deciduous'>('permanent');
    const [customRegion, setCustomRegion] = useState('');

    const toggleTooth = (code: string) => {
        if (disabled) return;
        onToothCodesChange(
            toothCodes.includes(code)
                ? toothCodes.filter((item) => item !== code)
                : [...toothCodes, code],
        );
    };

    const toggleRegion = (region: string) => {
        if (disabled) return;
        const exists = regions.some((item) => item.toLowerCase() === region.toLowerCase());
        onRegionsChange(
            exists
                ? regions.filter((item) => item.toLowerCase() !== region.toLowerCase())
                : [...regions, region],
        );
    };

    const addCustomRegion = () => {
        if (disabled) return;
        const trimmed = customRegion.trim();
        if (!trimmed || trimmed.length > 120) return;
        if (!regions.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
            onRegionsChange([...regions, trimmed]);
        }
        setCustomRegion('');
    };

    const activeGroup = DENTAL_TOOTH_GROUPS.find((group) => group.dentition === dentition)!;
    const allSuggestedRegions = Array.from(new Set([...SUGGESTED_DENTAL_REGIONS, ...regions]));

    return (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        Dentes e regiões
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Selecione um ou mais dentes (padrão FDI) e/ou regiões.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setExpanded((current) => !current)}
                    aria-expanded={expanded}
                    leftIcon={
                        <ChevronDown
                            className={cn(
                                'h-3.5 w-3.5 transition-transform',
                                expanded && 'rotate-180',
                            )}
                            aria-hidden="true"
                        />
                    }
                >
                    {expanded ? 'Ocultar seleção' : 'Selecionar'}
                </Button>
            </div>

            {(toothCodes.length > 0 || regions.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                    {toothCodes.map((code) => (
                        <span
                            key={`tooth-${code}`}
                            title={getToothLabel(code)}
                            className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                        >
                            Dente {code}
                            {!disabled && (
                                <button
                                    type="button"
                                    aria-label={`Remover dente ${code}`}
                                    onClick={() => toggleTooth(code)}
                                    className="rounded-full hover:bg-sky-200/60 dark:hover:bg-sky-500/30"
                                >
                                    <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                            )}
                        </span>
                    ))}
                    {regions.map((region) => (
                        <span
                            key={`region-${region}`}
                            className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-800 ring-1 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-500/30"
                        >
                            {region}
                            {!disabled && (
                                <button
                                    type="button"
                                    aria-label={`Remover região ${region}`}
                                    onClick={() => toggleRegion(region)}
                                    className="rounded-full hover:bg-violet-200/60 dark:hover:bg-violet-500/30"
                                >
                                    <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                            )}
                        </span>
                    ))}
                </div>
            )}

            {expanded && (
                <div className="space-y-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {DENTAL_TOOTH_GROUPS.map((group) => (
                                <button
                                    key={group.dentition}
                                    type="button"
                                    aria-pressed={dentition === group.dentition}
                                    onClick={() => setDentition(group.dentition)}
                                    className={cn(
                                        'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                                        dentition === group.dentition
                                            ? 'bg-brand-700 text-white dark:bg-brand-600'
                                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                                    )}
                                >
                                    {group.label}
                                </button>
                            ))}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {activeGroup.quadrants.map((quadrant) => (
                                <div
                                    key={quadrant.key}
                                    className="rounded-lg border border-slate-200 p-2 dark:border-slate-800"
                                >
                                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                        {quadrant.label}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {quadrant.codes.map((code) => {
                                            const selected = toothCodes.includes(code);
                                            return (
                                                <button
                                                    key={code}
                                                    type="button"
                                                    disabled={disabled}
                                                    title={getToothLabel(code)}
                                                    aria-pressed={selected}
                                                    onClick={() => toggleTooth(code)}
                                                    className={cn(
                                                        'h-8 min-w-8 rounded-lg border px-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                                                        selected
                                                            ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-400 dark:bg-brand-600'
                                                            : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    {code}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Regiões
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {allSuggestedRegions.map((region) => {
                                const selected = regions.some(
                                    (item) => item.toLowerCase() === region.toLowerCase(),
                                );
                                return (
                                    <button
                                        key={region}
                                        type="button"
                                        disabled={disabled}
                                        aria-pressed={selected}
                                        onClick={() => toggleRegion(region)}
                                        className={cn(
                                            'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
                                            selected
                                                ? 'border-violet-600 bg-violet-50 text-violet-800 dark:border-violet-400 dark:bg-violet-500/20 dark:text-violet-100'
                                                : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50/60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        {region}
                                    </button>
                                );
                            })}
                        </div>
                        <div className="flex items-end gap-2">
                            <div className="flex-1">
                                <Input
                                    label="Outra região"
                                    value={customRegion}
                                    maxLength={120}
                                    disabled={disabled}
                                    placeholder="Ex.: Região do implante"
                                    onChange={(event) => setCustomRegion(event.target.value)}
                                />
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={disabled || customRegion.trim().length === 0}
                                onClick={addCustomRegion}
                                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Adicionar
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

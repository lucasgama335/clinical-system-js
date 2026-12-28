import { ToothSvg } from '@/features/patients/components/odontogram/ToothSvg';
import type { DentalRegionCode, DentalRegionKind } from '@/features/patients/types/budgets';
import {
    DENTAL_REGION_LABELS,
    DENTAL_REGION_OPTIONS,
    formatBudgetRegions,
    getDentalRegionLabel,
} from '@/features/patients/utils/budgets';
import { formatCentsToBRL, formatBrlCurrencyMask, parseInputToCents } from '@/features/financial/utils/money';
import { createDefaultToothData, DECIDUOUS_QUADRANTS, PERMANENT_QUADRANTS } from '@/features/patients/utils/odontogram';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { Switch } from '@/shared/components/ui/Switch';
import { cn } from '@/shared/utils/cn';
import { X } from 'lucide-react';
import { useState } from 'react';

export interface DentalSelectionValue {
    regions: { kind: DentalRegionKind; code: string; priceCents: number | null }[];
    singleValueForRegions: boolean;
    totalPriceCents: number;
}

interface DentalSelectionModalProps {
    open: boolean;
    onClose: () => void;
    serviceName: string;
    value: DentalSelectionValue;
    onConfirm: (value: DentalSelectionValue) => void;
}

const DEFAULT_TOOTH_DATA = createDefaultToothData();

type DentitionTab = 'permanent' | 'deciduous';

export function DentalSelectionModal({
    open,
    onClose,
    serviceName,
    value,
    onConfirm,
}: DentalSelectionModalProps) {
    const [regions, setRegions] = useState(value.regions);
    const [singleValue, setSingleValue] = useState(value.singleValueForRegions);
    const [singlePriceText, setSinglePriceText] = useState(
        value.totalPriceCents > 0 ? formatBrlCurrencyMask(String(value.totalPriceCents)) : '',
    );
    const [tab, setTab] = useState<DentitionTab>('permanent');
    const [error, setError] = useState<string | null>(null);

    const quadrants = tab === 'permanent' ? PERMANENT_QUADRANTS : DECIDUOUS_QUADRANTS;

    const hasRegion = (kind: DentalRegionKind, code: string) =>
        regions.some((region) => region.kind === kind && region.code === code);

    const toggleTooth = (code: string) => {
        setError(null);
        setRegions((current) => {
            const existing = current.find((region) => region.kind === 'tooth' && region.code === code);
            if (existing) {
                return current.filter((region) => !(region.kind === 'tooth' && region.code === code));
            }
            return [...current, { kind: 'tooth', code, priceCents: singleValue ? null : 0 }];
        });
    };

    const toggleRegion = (code: DentalRegionCode) => {
        setError(null);
        setRegions((current) => {
            const existing = current.find((region) => region.kind === 'region' && region.code === code);
            if (existing) {
                return current.filter((region) => !(region.kind === 'region' && region.code === code));
            }
            return [...current, { kind: 'region', code, priceCents: singleValue ? null : 0 }];
        });
    };

    const removeRegion = (kind: DentalRegionKind, code: string) => {
        setRegions((current) => current.filter((region) => !(region.kind === kind && region.code === code)));
    };

    const handleSingleValueChange = (next: boolean) => {
        setSingleValue(next);
        setRegions((current) =>
            current.map((region) => ({
                ...region,
                priceCents: next ? null : (region.priceCents ?? 0),
            })),
        );
    };

    const handleRegionPriceChange = (kind: DentalRegionKind, code: string, raw: string) => {
        const parsed = parseInputToCents(raw) ?? 0;
        setRegions((current) =>
            current.map((region) =>
                region.kind === kind && region.code === code
                    ? { ...region, priceCents: parsed }
                    : region,
            ),
        );
    };

    const handleConfirm = () => {
        if (regions.length === 0) {
            setError('Selecione pelo menos um dente ou região para o serviço odontológico.');
            return;
        }
        if (singleValue) {
            const parsed = parseInputToCents(singlePriceText);
            if (parsed === null) {
                setError('Informe o valor único do serviço odontológico.');
                return;
            }
            onConfirm({
                regions: regions.map((region) => ({ ...region, priceCents: null })),
                singleValueForRegions: true,
                totalPriceCents: parsed,
            });
        } else {
            const computed = regions.map((region) => ({
                ...region,
                priceCents: region.priceCents ?? 0,
            }));
            onConfirm({
                regions: computed,
                singleValueForRegions: false,
                totalPriceCents: computed.reduce((sum, region) => sum + (region.priceCents ?? 0), 0),
            });
        }
        onClose();
    };

    const renderTooth = (code: string) => (
        <ToothSvg
            key={code}
            code={code}
            data={DEFAULT_TOOTH_DATA}
            isSelected={hasRegion('tooth', code)}
            disabled
            onSelectTooth={toggleTooth}
            onClickSurface={(toothCode) => toggleTooth(toothCode)}
        />
    );

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Selecionar dentes e regiões"
            description={`Serviço: ${serviceName}. Clique nos dentes ou use os seletores de região.`}
            size="2xl"
        >
            <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Regiões selecionadas
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                            {regions.length}
                        </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5" aria-live="polite">
                        {regions.length === 0 ? (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                                Nenhum dente ou região selecionado.
                            </span>
                        ) : (
                            regions.map((region) => (
                                <button
                                    key={`${region.kind}:${region.code}`}
                                    type="button"
                                    onClick={() => removeRegion(region.kind, region.code)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-800 transition-colors hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-500/15 dark:text-brand-200 dark:hover:bg-brand-500/25 cursor-pointer"
                                    aria-label={`Remover ${getDentalRegionLabel(region)}`}
                                >
                                    <span>{getDentalRegionLabel(region)}</span>
                                    <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                            ))
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {DENTAL_REGION_OPTIONS.map((option) => {
                        const active = hasRegion('region', option.code);
                        return (
                            <button
                                key={option.code}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleRegion(option.code)}
                                className={cn(
                                    'inline-flex min-h-9 items-center rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                                    active
                                        ? 'border-brand-600 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>

                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                            role="tablist"
                            aria-label="Dentição"
                            className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950/50"
                        >
                            {(['permanent', 'deciduous'] as const).map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === mode}
                                    onClick={() => setTab(mode)}
                                    className={cn(
                                        'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                                        tab === mode
                                            ? 'bg-white text-brand-800 shadow-xs dark:bg-slate-800 dark:text-brand-200'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    {mode === 'permanent' ? 'Permanentes' : 'Decíduos'}
                                </button>
                            ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            <span>Selecionados: {formatBudgetRegions(regions)}</span>
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/30">
                        <div className="min-w-[620px] space-y-3">
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <span className="text-right">Lado direito (paciente)</span>
                                <span>Arcada superior</span>
                                <span>Lado esquerdo (paciente)</span>
                            </div>
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <div className="flex justify-end gap-1">
                                    {quadrants.upperRight.map(renderTooth)}
                                </div>
                                <div aria-hidden="true" className="h-16 w-0.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                                <div className="flex justify-start gap-1">
                                    {quadrants.upperLeft.map(renderTooth)}
                                </div>
                            </div>
                            <div className="border-t border-dashed border-slate-300 dark:border-slate-700" />
                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <div className="flex justify-end gap-1">
                                    {quadrants.lowerRight.map(renderTooth)}
                                </div>
                                <div aria-hidden="true" className="h-16 w-0.5 rounded-full bg-slate-300 dark:bg-slate-700" />
                                <div className="flex justify-start gap-1">
                                    {quadrants.lowerLeft.map(renderTooth)}
                                </div>
                            </div>
                            <div className="grid grid-cols-[1fr_auto_1fr] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <span className="text-right">Arcada inferior</span>
                                <span />
                                <span />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="max-w-md space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    Valor único para todas as regiões
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {singleValue
                                        ? 'Um único preço para o serviço, independente das regiões.'
                                        : 'Cada dente/região selecionado recebe um valor próprio.'}
                                </p>
                            </div>
                            <Switch
                                checked={singleValue}
                                onChange={handleSingleValueChange}
                                ariaLabel="Valor único para todas as regiões"
                            />
                        </div>
                        {singleValue && (
                            <Input
                                label="Valor do serviço"
                                placeholder="R$ 0,00"
                                inputMode="numeric"
                                requiredMark
                                value={singlePriceText}
                                onChange={(event) =>
                                    setSinglePriceText(
                                        formatBrlCurrencyMask(event.target.value, singlePriceText),
                                    )
                                }
                            />
                        )}
                    </div>
                </div>

                {!singleValue && regions.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                Valores por região
                            </p>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                Total:{' '}
                                {formatCentsToBRL(
                                    regions.reduce((sum, region) => sum + (region.priceCents ?? 0), 0),
                                )}
                            </span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {regions.map((region) => (
                                <Input
                                    key={`${region.kind}:${region.code}`}
                                    label={
                                        region.kind === 'tooth'
                                            ? `Dente ${region.code}`
                                            : (DENTAL_REGION_LABELS[
                                                  region.code as DentalRegionCode
                                              ] ?? region.code)
                                    }
                                    placeholder="R$ 0,00"
                                    inputMode="numeric"
                                    value={formatBrlCurrencyMask(String(region.priceCents ?? 0))}
                                    onChange={(event) =>
                                        handleRegionPriceChange(
                                            region.kind,
                                            region.code,
                                            formatBrlCurrencyMask(
                                                event.target.value,
                                                formatBrlCurrencyMask(String(region.priceCents ?? 0)),
                                            ),
                                        )
                                    }
                                />
                            ))}
                        </div>
                    </div>
                )}

                {error && (
                    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
                        {error}
                    </p>
                )}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="button" variant="primary" onClick={handleConfirm}>
                        Confirmar seleção
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

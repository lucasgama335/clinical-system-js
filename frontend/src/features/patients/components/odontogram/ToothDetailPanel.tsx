import type {
    OdontogramSurfaceCondition,
    OdontogramSurfaceKey,
    OdontogramToothData,
    OdontogramToothStatus,
} from '@/features/patients/types';
import {
    getToothAnatomicalName,
    SURFACE_CONDITION_META,
    SURFACE_LABELS,
    TOOTH_STATUS_META,
} from '@/features/patients/utils/odontogram';
import { Button } from '@/shared/components/ui/Button';
import { Select, Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { RotateCcw } from 'lucide-react';

interface ToothDetailPanelProps {
    code: string;
    data: OdontogramToothData;
    canEdit: boolean;
    onChangeStatus: (status: OdontogramToothStatus) => void;
    onChangeSurface: (surface: OdontogramSurfaceKey, condition: OdontogramSurfaceCondition) => void;
    onChangeNotes: (notes: string) => void;
    onResetTooth: () => void;
}

const SURFACE_ORDER: readonly OdontogramSurfaceKey[] = [
    'occlusal',
    'vestibular',
    'lingual',
    'mesial',
    'distal',
];

export function ToothDetailPanel({
    code,
    data,
    canEdit,
    onChangeStatus,
    onChangeSurface,
    onChangeNotes,
    onResetTooth,
}: ToothDetailPanelProps) {
    const toothName = getToothAnatomicalName(code);

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-brand-50 px-2 font-mono text-xs font-bold text-brand-800 dark:bg-brand-500/20 dark:text-brand-200">
                            {code}
                        </span>
                        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                            {toothName}
                        </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Ajuste a condição geral do elemento dental, cada uma das 5 faces e
                        observações clínicas.
                    </p>
                </div>

                {canEdit && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={onResetTooth}
                    >
                        Limpar dente
                    </Button>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Select
                    id={`tooth-${code}-status`}
                    label="Condição geral do dente"
                    disabled={!canEdit}
                    value={data.status}
                    onChange={(e) => onChangeStatus(e.target.value as OdontogramToothStatus)}
                >
                    {Object.entries(TOOTH_STATUS_META).map(([value, meta]) => (
                        <option key={value} value={value}>
                            {meta.label}
                        </option>
                    ))}
                </Select>

                <div className="space-y-1.5">
                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                        Faces anatômicas
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {SURFACE_ORDER.map((surfaceKey) => {
                            const current = data.surfaces[surfaceKey];
                            const meta = SURFACE_CONDITION_META[current];
                            return (
                                <div
                                    key={surfaceKey}
                                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                                >
                                    <label
                                        htmlFor={`tooth-${code}-surface-${surfaceKey}`}
                                        className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                                    >
                                        <span>{SURFACE_LABELS[surfaceKey]}</span>
                                        <span
                                            className={cn(
                                                'h-2.5 w-2.5 rounded-xs shrink-0',
                                                meta.dotClass,
                                            )}
                                        />
                                    </label>
                                    <select
                                        id={`tooth-${code}-surface-${surfaceKey}`}
                                        disabled={!canEdit}
                                        value={current}
                                        onChange={(e) =>
                                            onChangeSurface(
                                                surfaceKey,
                                                e.target.value as OdontogramSurfaceCondition,
                                            )
                                        }
                                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                    >
                                        {Object.entries(SURFACE_CONDITION_META).map(([val, m]) => (
                                            <option key={val} value={val}>
                                                {m.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            <Textarea
                id={`tooth-${code}-notes`}
                label={`Observações do dente ${code}`}
                rows={2}
                disabled={!canEdit}
                placeholder="Ex.: restauração em resina composta, sensibilidade térmica, acompanhamento..."
                value={data.notes ?? ''}
                onChange={(e) => onChangeNotes(e.target.value)}
            />
        </section>
    );
}

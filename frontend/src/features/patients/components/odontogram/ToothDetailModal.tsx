import type {
    OdontogramSurfaceCondition,
    OdontogramSurfaceKey,
    OdontogramToothData,
    OdontogramToothStatus,
} from '@/features/patients/types';
import {
    getToothAnatomicalName,
    isToothClean,
    SURFACE_CONDITION_META,
    SURFACE_LABELS,
    TOOTH_STATUS_META,
} from '@/features/patients/utils/odontogram';
import { Button } from '@/shared/components/ui/Button';
import { Select, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { cn } from '@/shared/utils/cn';
import { Check, RotateCcw } from 'lucide-react';

interface ToothDetailModalProps {
    open: boolean;
    code: string;
    data: OdontogramToothData;
    canEdit: boolean;
    initialSurface?: OdontogramSurfaceKey | null;
    onChangeStatus: (status: OdontogramToothStatus) => void;
    onChangeSurface: (surface: OdontogramSurfaceKey, condition: OdontogramSurfaceCondition) => void;
    onChangeNotes: (notes: string) => void;
    onResetTooth: () => void;
    onClose: () => void;
}

const SURFACE_ORDER: readonly OdontogramSurfaceKey[] = [
    'occlusal',
    'vestibular',
    'lingual',
    'mesial',
    'distal',
];

export function ToothDetailModal({
    open,
    code,
    data,
    canEdit,
    initialSurface = null,
    onChangeStatus,
    onChangeSurface,
    onChangeNotes,
    onResetTooth,
    onClose,
}: ToothDetailModalProps) {
    const toothName = getToothAnatomicalName(code);
    const isClean = isToothClean(data);

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={`Dente ${code} — ${toothName}`}
            description="Ajuste a condição geral, as faces anatômicas e as observações clínicas. As alterações são aplicadas ao rascunho do odontograma."
            size="lg"
        >
            <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                        <Select
                            id={`tooth-${code}-status`}
                            label="Condição geral do dente"
                            disabled={!canEdit}
                            value={data.status}
                            onChange={(e) =>
                                onChangeStatus(e.target.value as OdontogramToothStatus)
                            }
                        >
                            {Object.entries(TOOTH_STATUS_META).map(([value, meta]) => (
                                <option key={value} value={value}>
                                    {meta.label}
                                </option>
                            ))}
                        </Select>
                        <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            Use esta opção para registrar ausência, coroa, implante, endodontia ou
                            outras condições do elemento dental.
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                        <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                            Faces anatômicas
                        </span>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {SURFACE_ORDER.map((surfaceKey) => {
                                const current = data.surfaces[surfaceKey];
                                const meta = SURFACE_CONDITION_META[current];
                                const highlighted = initialSurface === surfaceKey;
                                return (
                                    <div
                                        key={surfaceKey}
                                        className={cn(
                                            'rounded-xl border p-2.5 transition-colors',
                                            highlighted
                                                ? 'border-brand-500 bg-brand-50/80 ring-2 ring-brand-500/20 dark:border-brand-400 dark:bg-brand-500/10'
                                                : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900',
                                        )}
                                    >
                                        <label
                                            htmlFor={`tooth-${code}-surface-${surfaceKey}`}
                                            className="mb-1 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300"
                                        >
                                            <span>{SURFACE_LABELS[surfaceKey]}</span>
                                            <span
                                                className={cn(
                                                    'h-2.5 w-2.5 shrink-0 rounded-xs',
                                                    meta.dotClass,
                                                )}
                                                aria-hidden="true"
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
                                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:cursor-not-allowed disabled:opacity-70 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                        >
                                            {Object.entries(SURFACE_CONDITION_META).map(
                                                ([val, m]) => (
                                                    <option key={val} value={val}>
                                                        {m.label}
                                                    </option>
                                                ),
                                            )}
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
                    rows={3}
                    disabled={!canEdit}
                    placeholder="Ex.: restauração em resina composta, sensibilidade térmica, acompanhamento..."
                    value={data.notes ?? ''}
                    onChange={(e) => onChangeNotes(e.target.value)}
                />

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                    <div>
                        {canEdit && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isClean}
                                leftIcon={
                                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                }
                                onClick={onResetTooth}
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                            >
                                Limpar dente
                            </Button>
                        )}
                    </div>
                    <Button
                        type="button"
                        size="sm"
                        onClick={onClose}
                        leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        {canEdit ? 'Concluir' : 'Fechar'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

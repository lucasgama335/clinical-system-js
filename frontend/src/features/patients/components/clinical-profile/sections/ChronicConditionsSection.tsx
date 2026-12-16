import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { HeartPulse, Plus, Trash2 } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import { CONDITION_STATUS_OPTIONS } from '@/features/patients/utils/clinicalProfile';

interface ChronicConditionsSectionProps {
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
    conditionsArray: UseFieldArrayReturn<ClinicalProfileFormValues, 'chronicConditions'>;
}

export function ChronicConditionsSection({
    register,
    errors,
    conditionsArray,
}: ChronicConditionsSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                    <HeartPulse
                        className="h-4 w-4 text-brand-700 dark:text-brand-400"
                        aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Condições crônicas e comorbidades ({conditionsArray.fields.length})
                    </h3>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={conditionsArray.fields.length >= 50}
                    onClick={() =>
                        conditionsArray.append({
                            name: '',
                            diagnosedYear: '',
                            status: 'active',
                            notes: '',
                        })
                    }
                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                    Adicionar condição
                </Button>
            </div>

            {conditionsArray.fields.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma condição crônica adicionada.
                </p>
            ) : (
                <div className="space-y-3">
                    {conditionsArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="sm:col-span-5">
                                    <Input
                                        label="Condição / diagnóstico"
                                        placeholder="Ex.: Hipertensão Arterial Sistêmica, DM tipo 2..."
                                        maxLength={150}
                                        requiredMark
                                        error={errors.chronicConditions?.[index]?.name?.message}
                                        {...register(`chronicConditions.${index}.name`)}
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <Select
                                        label="Status"
                                        error={errors.chronicConditions?.[index]?.status?.message}
                                        {...register(`chronicConditions.${index}.status`)}
                                    >
                                        {CONDITION_STATUS_OPTIONS.map(([val, lbl]) => (
                                            <option key={val} value={val}>
                                                {lbl}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <div className="sm:col-span-3">
                                    <Input
                                        label="Ano diagnóstico (opcional)"
                                        placeholder="Ex.: 2019"
                                        inputMode="numeric"
                                        maxLength={4}
                                        error={
                                            errors.chronicConditions?.[index]?.diagnosedYear
                                                ?.message
                                        }
                                        {...register(`chronicConditions.${index}.diagnosedYear`)}
                                    />
                                </div>
                                <div className="sm:col-span-1 flex items-end justify-end">
                                    <button
                                        type="button"
                                        onClick={() => conditionsArray.remove(index)}
                                        aria-label={`Remover condição ${index + 1}`}
                                        className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            <Input
                                label="Observações (opcional)"
                                placeholder="Ex.: Acompanhamento semestral com cardiologista..."
                                maxLength={300}
                                error={errors.chronicConditions?.[index]?.notes?.message}
                                {...register(`chronicConditions.${index}.notes`)}
                            />
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

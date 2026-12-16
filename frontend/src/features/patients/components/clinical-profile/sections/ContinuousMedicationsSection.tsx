import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Pill, Plus, Trash2 } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';

interface ContinuousMedicationsSectionProps {
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
    medicationsArray: UseFieldArrayReturn<ClinicalProfileFormValues, 'continuousMedications'>;
}

export function ContinuousMedicationsSection({
    register,
    errors,
    medicationsArray,
}: ContinuousMedicationsSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                    <Pill
                        className="h-4 w-4 text-brand-700 dark:text-brand-400"
                        aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Medicamentos de uso contínuo ({medicationsArray.fields.length})
                    </h3>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={medicationsArray.fields.length >= 60}
                    onClick={() =>
                        medicationsArray.append({
                            name: '',
                            dosage: '',
                            frequency: '',
                            notes: '',
                        })
                    }
                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                    Adicionar medicamento
                </Button>
            </div>

            {medicationsArray.fields.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhum medicamento contínuo adicionado.
                </p>
            ) : (
                <div className="space-y-3">
                    {medicationsArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="sm:col-span-5">
                                    <Input
                                        label="Medicamento"
                                        placeholder="Ex.: Losartana potássica"
                                        maxLength={150}
                                        requiredMark
                                        error={
                                            errors.continuousMedications?.[index]?.name?.message
                                        }
                                        {...register(`continuousMedications.${index}.name`)}
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <Input
                                        label="Dosagem (opcional)"
                                        placeholder="Ex.: 50 mg"
                                        maxLength={80}
                                        error={
                                            errors.continuousMedications?.[index]?.dosage?.message
                                        }
                                        {...register(`continuousMedications.${index}.dosage`)}
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <Input
                                        label="Frequência (opcional)"
                                        placeholder="Ex.: 1x ao dia (manhã)"
                                        maxLength={100}
                                        error={
                                            errors.continuousMedications?.[index]?.frequency
                                                ?.message
                                        }
                                        {...register(`continuousMedications.${index}.frequency`)}
                                    />
                                </div>
                                <div className="sm:col-span-1 flex items-end justify-end">
                                    <button
                                        type="button"
                                        onClick={() => medicationsArray.remove(index)}
                                        aria-label={`Remover medicamento ${index + 1}`}
                                        className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            <Input
                                label="Observações (opcional)"
                                placeholder="Ex.: Tomar em jejum, ajuste recente de dose..."
                                maxLength={300}
                                error={errors.continuousMedications?.[index]?.notes?.message}
                                {...register(`continuousMedications.${index}.notes`)}
                            />
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Plus, Scissors, Trash2 } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';

interface PastSurgeriesSectionProps {
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
    surgeriesArray: UseFieldArrayReturn<ClinicalProfileFormValues, 'pastSurgeries'>;
}

export function PastSurgeriesSection({
    register,
    errors,
    surgeriesArray,
}: PastSurgeriesSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                    <Scissors
                        className="h-4 w-4 text-brand-700 dark:text-brand-400"
                        aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Cirurgias, internações e histórico familiar
                    </h3>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={surgeriesArray.fields.length >= 50}
                    onClick={() =>
                        surgeriesArray.append({
                            procedure: '',
                            year: '',
                            notes: '',
                        })
                    }
                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                    Adicionar cirurgia / internação
                </Button>
            </div>

            {surgeriesArray.fields.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma cirurgia ou internação prévia adicionada.
                </p>
            ) : (
                <div className="space-y-3">
                    {surgeriesArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30 space-y-3"
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="sm:col-span-8">
                                    <Input
                                        label="Procedimento ou internação"
                                        placeholder="Ex.: Colecistectomia videolaparoscópica, Apendicectomia..."
                                        maxLength={160}
                                        requiredMark
                                        error={errors.pastSurgeries?.[index]?.procedure?.message}
                                        {...register(`pastSurgeries.${index}.procedure`)}
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <Input
                                        label="Ano (opcional)"
                                        placeholder="Ex.: 2021"
                                        inputMode="numeric"
                                        maxLength={4}
                                        error={errors.pastSurgeries?.[index]?.year?.message}
                                        {...register(`pastSurgeries.${index}.year`)}
                                    />
                                </div>
                                <div className="sm:col-span-1 flex items-end justify-end">
                                    <button
                                        type="button"
                                        onClick={() => surgeriesArray.remove(index)}
                                        aria-label={`Remover cirurgia ${index + 1}`}
                                        className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            <Input
                                label="Observações (opcional)"
                                placeholder="Ex.: Sem intercorrências no pós-operatório..."
                                maxLength={300}
                                error={errors.pastSurgeries?.[index]?.notes?.message}
                                {...register(`pastSurgeries.${index}.notes`)}
                            />
                        </div>
                    ))}
                </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <Textarea
                    label="Histórico familiar relevante (opcional)"
                    placeholder="Ex.: Pai com IAM aos 58 anos, mãe com diabetes mellitus tipo 2..."
                    rows={3}
                    maxLength={1000}
                    error={errors.familyHistory?.message}
                    {...register('familyHistory')}
                />
            </div>
        </section>
    );
}

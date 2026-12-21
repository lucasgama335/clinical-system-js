import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Plus, Scissors } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import { ClinicalProfileItemCard, ClinicalProfileSection } from './ClinicalProfileSection';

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
        <ClinicalProfileSection
            id="profile-surgeries"
            icon={<Scissors className="h-4 w-4" />}
            title="Cirurgias, internações e histórico familiar"
            description="Antecedentes cirúrgicos, internações prévias e histórico familiar relevante."
            count={surgeriesArray.fields.length}
            action={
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
                    className="rounded-xl whitespace-nowrap"
                >
                    Adicionar cirurgia / internação
                </Button>
            }
        >
            <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Cirurgias e internações prévias
                </p>
                {surgeriesArray.fields.length === 0 ? (
                    <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
                        <Scissors className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <span>
                            Nenhuma cirurgia ou internação prévia adicionada. Use “Adicionar
                            cirurgia / internação” para incluir.
                        </span>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {surgeriesArray.fields.map((field, index) => (
                            <ClinicalProfileItemCard
                                key={field.id}
                                index={index}
                                label="Cirurgia ou internação"
                                removeLabel={`Remover cirurgia ${index + 1}`}
                                onRemove={() => surgeriesArray.remove(index)}
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-9">
                                        <Input
                                            label="Procedimento ou internação"
                                            placeholder="Ex.: Colecistectomia videolaparoscópica, Apendicectomia..."
                                            maxLength={160}
                                            requiredMark
                                            error={
                                                errors.pastSurgeries?.[index]?.procedure?.message
                                            }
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
                                </div>
                                <Input
                                    label="Observações (opcional)"
                                    placeholder="Ex.: Sem intercorrências no pós-operatório..."
                                    maxLength={300}
                                    error={errors.pastSurgeries?.[index]?.notes?.message}
                                    {...register(`pastSurgeries.${index}.notes`)}
                                />
                            </ClinicalProfileItemCard>
                        ))}
                    </div>
                )}
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                <Textarea
                    label="Histórico familiar relevante (opcional)"
                    placeholder="Ex.: Pai com IAM aos 58 anos, mãe com diabetes mellitus tipo 2..."
                    rows={3}
                    maxLength={1000}
                    error={errors.familyHistory?.message}
                    {...register('familyHistory')}
                />
            </div>
        </ClinicalProfileSection>
    );
}

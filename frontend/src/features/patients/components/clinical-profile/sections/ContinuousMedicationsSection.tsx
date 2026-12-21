import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Pill, Plus } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import { ClinicalProfileItemCard, ClinicalProfileSection } from './ClinicalProfileSection';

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
        <ClinicalProfileSection
            id="profile-medications"
            icon={<Pill className="h-4 w-4" />}
            title="Medicamentos de uso contínuo"
            description="Liste os medicamentos em uso regular, com dose e frequência quando conhecidas."
            count={medicationsArray.fields.length}
            action={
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
                    className="rounded-xl whitespace-nowrap"
                >
                    Adicionar medicamento
                </Button>
            }
        >
            {medicationsArray.fields.length === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
                    <Pill className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                        Nenhum medicamento contínuo adicionado. Use “Adicionar medicamento” para
                        incluir.
                    </span>
                </div>
            ) : (
                <div className="space-y-3">
                    {medicationsArray.fields.map((field, index) => (
                        <ClinicalProfileItemCard
                            key={field.id}
                            index={index}
                            label="Medicamento"
                            removeLabel={`Remover medicamento ${index + 1}`}
                            onRemove={() => medicationsArray.remove(index)}
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="sm:col-span-6">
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
                                        placeholder="Ex.: 1x ao dia"
                                        maxLength={100}
                                        error={
                                            errors.continuousMedications?.[index]?.frequency
                                                ?.message
                                        }
                                        {...register(`continuousMedications.${index}.frequency`)}
                                    />
                                </div>
                            </div>
                            <Input
                                label="Observações (opcional)"
                                placeholder="Ex.: Tomar em jejum, ajuste recente de dose..."
                                maxLength={300}
                                error={errors.continuousMedications?.[index]?.notes?.message}
                                {...register(`continuousMedications.${index}.notes`)}
                            />
                        </ClinicalProfileItemCard>
                    ))}
                </div>
            )}
        </ClinicalProfileSection>
    );
}

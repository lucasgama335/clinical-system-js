import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { HeartPulse, Plus } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import { CONDITION_STATUS_OPTIONS } from '@/features/patients/utils/clinicalProfile';
import { ClinicalProfileItemCard, ClinicalProfileSection } from './ClinicalProfileSection';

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
        <ClinicalProfileSection
            id="profile-conditions"
            icon={<HeartPulse className="h-4 w-4" />}
            title="Condições crônicas e comorbidades"
            description="Registre diagnósticos relevantes, status atual e ano do diagnóstico."
            count={conditionsArray.fields.length}
            action={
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
                    className="rounded-xl whitespace-nowrap"
                >
                    Adicionar condição
                </Button>
            }
        >
            {conditionsArray.fields.length === 0 ? (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
                    <HeartPulse className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                        Nenhuma condição crônica adicionada. Use “Adicionar condição” para incluir.
                    </span>
                </div>
            ) : (
                <div className="space-y-3">
                    {conditionsArray.fields.map((field, index) => (
                        <ClinicalProfileItemCard
                            key={field.id}
                            index={index}
                            label="Condição crônica"
                            removeLabel={`Remover condição ${index + 1}`}
                            onRemove={() => conditionsArray.remove(index)}
                        >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                <div className="sm:col-span-6">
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
                            </div>
                            <Input
                                label="Observações (opcional)"
                                placeholder="Ex.: Acompanhamento semestral com cardiologista..."
                                maxLength={300}
                                error={errors.chronicConditions?.[index]?.notes?.message}
                                {...register(`chronicConditions.${index}.notes`)}
                            />
                        </ClinicalProfileItemCard>
                    ))}
                </div>
            )}
        </ClinicalProfileSection>
    );
}

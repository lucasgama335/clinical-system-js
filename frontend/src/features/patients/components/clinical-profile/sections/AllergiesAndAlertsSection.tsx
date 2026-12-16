import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, AlertTriangle, Plus, Trash2 } from 'lucide-react';
import type { FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type {
    AllergyStatusMode,
    ClinicalProfileFormValues,
} from '@/features/patients/schemas/clinicalProfileSchemas';
import {
    ALLERGY_CATEGORY_OPTIONS,
    ALLERGY_SEVERITY_OPTIONS,
    BLOOD_TYPE_OPTIONS,
} from '@/features/patients/utils/clinicalProfile';

const ALLERGY_STATUS_CHOICES: readonly {
    value: AllergyStatusMode;
    label: string;
    description: string;
}[] = [
    {
        value: 'not_evaluated',
        label: 'Não avaliado',
        description: 'Ainda não questionado ou pendente de confirmação.',
    },
    {
        value: 'no_known',
        label: 'Nega alergias (NKDA)',
        description: 'Paciente nega alergias medicamentosas ou alimentares.',
    },
    {
        value: 'has_allergies',
        label: 'Possui alergias',
        description: 'Liste cada substância, reação e gravidade abaixo.',
    },
];

interface AllergiesAndAlertsSectionProps {
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
    allergyStatus: AllergyStatusMode;
    allergiesArray: UseFieldArrayReturn<ClinicalProfileFormValues, 'allergies'>;
    onSelectAllergyStatus: (status: AllergyStatusMode) => void;
}

export function AllergiesAndAlertsSection({
    register,
    errors,
    allergyStatus,
    allergiesArray,
    onSelectAllergyStatus,
}: AllergiesAndAlertsSectionProps) {
    const allergiesListError = errors.allergies?.message ?? errors.allergies?.root?.message;

    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <AlertTriangle
                    className="h-4 w-4 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Alergias, tipo sanguíneo e alertas críticos
                </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                    label="Tipo sanguíneo (opcional)"
                    error={errors.bloodType?.message}
                    {...register('bloodType')}
                >
                    <option value="">Não informado</option>
                    {BLOOD_TYPE_OPTIONS.map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </Select>
            </div>

            <div className="space-y-2.5">
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                    Status de alergias
                </span>
                <div
                    role="group"
                    aria-label="Status de alergias do paciente"
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                >
                    {ALLERGY_STATUS_CHOICES.map((option) => {
                        const selected = allergyStatus === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => onSelectAllergyStatus(option.value)}
                                className={cn(
                                    'flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer',
                                    selected
                                        ? option.value === 'has_allergies'
                                            ? 'border-rose-600 bg-rose-50/70 text-rose-950 ring-1 ring-rose-600/20 dark:border-rose-400 dark:bg-rose-950/40 dark:text-rose-100'
                                            : option.value === 'no_known'
                                              ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-600/20 dark:border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-100'
                                              : 'border-brand-700 bg-brand-50/70 text-brand-950 ring-1 ring-brand-700/20 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                <span className="text-xs sm:text-sm font-semibold">
                                    {option.label}
                                </span>
                                <span className="mt-0.5 text-[11px] opacity-80">
                                    {option.description}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {allergyStatus === 'has_allergies' && (
                <div className="space-y-3 rounded-xl border border-rose-200/80 bg-rose-50/30 p-4 dark:border-rose-900/50 dark:bg-rose-950/15">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Alergias registradas ({allergiesArray.fields.length})
                        </p>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={allergiesArray.fields.length >= 50}
                            onClick={() =>
                                allergiesArray.append({
                                    substance: '',
                                    category: 'medication',
                                    reaction: '',
                                    severity: 'moderate',
                                })
                            }
                            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Adicionar alergia
                        </Button>
                    </div>

                    {allergiesListError && (
                        <p
                            role="alert"
                            className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                        >
                            <AlertCircle
                                className="h-3.5 w-3.5 mt-0.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{allergiesListError}</span>
                        </p>
                    )}

                    <div className="space-y-3">
                        {allergiesArray.fields.map((field, index) => (
                            <div
                                key={field.id}
                                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 space-y-3"
                            >
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-5">
                                        <Input
                                            label="Substância / agente"
                                            placeholder="Ex.: Dipirona, Penicilina, Látex..."
                                            maxLength={120}
                                            requiredMark
                                            error={errors.allergies?.[index]?.substance?.message}
                                            {...register(`allergies.${index}.substance`)}
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Select
                                            label="Categoria"
                                            error={errors.allergies?.[index]?.category?.message}
                                            {...register(`allergies.${index}.category`)}
                                        >
                                            {ALLERGY_CATEGORY_OPTIONS.map(([val, lbl]) => (
                                                <option key={val} value={val}>
                                                    {lbl}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div className="sm:col-span-3">
                                        <Select
                                            label="Gravidade"
                                            error={errors.allergies?.[index]?.severity?.message}
                                            {...register(`allergies.${index}.severity`)}
                                        >
                                            {ALLERGY_SEVERITY_OPTIONS.map(([val, lbl]) => (
                                                <option key={val} value={val}>
                                                    {lbl}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div className="sm:col-span-1 flex items-end justify-end">
                                        <button
                                            type="button"
                                            onClick={() => allergiesArray.remove(index)}
                                            aria-label={`Remover alergia ${index + 1}`}
                                            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                        >
                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <Input
                                    label="Reação observada (opcional)"
                                    placeholder="Ex.: Urticária generalizada, angioedema, broncoespasmo..."
                                    maxLength={200}
                                    error={errors.allergies?.[index]?.reaction?.message}
                                    {...register(`allergies.${index}.reaction`)}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <Textarea
                label="Alertas clínicos de destaque (opcional)"
                placeholder="Ex.: Uso de marcapasso, risco elevado de queda, anticoagulação plena, via aérea difícil..."
                helperText="Exibido em destaque no cabeçalho fixo do prontuário para a equipe clínica."
                rows={2}
                maxLength={500}
                error={errors.clinicalAlerts?.message}
                {...register('clinicalAlerts')}
            />
        </section>
    );
}

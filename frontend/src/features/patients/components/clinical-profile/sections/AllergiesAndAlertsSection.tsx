import { Button } from '@/shared/components/ui/Button';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import {
    AlertCircle,
    AlertTriangle,
    CheckCircle2,
    CircleHelp,
    Plus,
    ShieldCheck,
} from 'lucide-react';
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
import { ClinicalProfileItemCard, ClinicalProfileSection } from './ClinicalProfileSection';

const ALLERGY_STATUS_CHOICES: readonly {
    value: AllergyStatusMode;
    label: string;
    description: string;
    icon: typeof AlertTriangle;
}[] = [
    {
        value: 'not_evaluated',
        label: 'Não avaliado',
        description: 'Ainda não questionado ou pendente de confirmação.',
        icon: CircleHelp,
    },
    {
        value: 'no_known',
        label: 'Nega alergias (NKDA)',
        description: 'Paciente nega alergias medicamentosas ou alimentares.',
        icon: ShieldCheck,
    },
    {
        value: 'has_allergies',
        label: 'Possui alergias',
        description: 'Liste cada substância, reação e gravidade abaixo.',
        icon: AlertTriangle,
    },
];

interface AllergiesAndAlertsSectionProps {
    id: string;
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
    allergyStatus: AllergyStatusMode;
    allergiesArray: UseFieldArrayReturn<ClinicalProfileFormValues, 'allergies'>;
    onSelectAllergyStatus: (status: AllergyStatusMode) => void;
}

function getAllergyStatusCardClass(status: AllergyStatusMode, selected: boolean): string {
    if (!selected) {
        return 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800';
    }
    if (status === 'has_allergies') {
        return 'border-rose-500 bg-rose-50/80 text-rose-950 ring-1 ring-rose-500/15 dark:border-rose-400 dark:bg-rose-950/35 dark:text-rose-50';
    }
    if (status === 'no_known') {
        return 'border-emerald-500 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-500/15 dark:border-emerald-400 dark:bg-emerald-950/35 dark:text-emerald-50';
    }
    return 'border-brand-600 bg-brand-50/80 text-brand-950 ring-1 ring-brand-600/15 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-50';
}

function getAllergyStatusIconClass(status: AllergyStatusMode, selected: boolean): string {
    if (!selected) {
        return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
    }
    if (status === 'has_allergies') {
        return 'bg-rose-500 text-white dark:bg-rose-500';
    }
    if (status === 'no_known') {
        return 'bg-emerald-500 text-white dark:bg-emerald-500';
    }
    return 'bg-brand-600 text-white dark:bg-brand-500';
}

export function AllergiesAndAlertsSection({
    id,
    register,
    errors,
    allergyStatus,
    allergiesArray,
    onSelectAllergyStatus,
}: AllergiesAndAlertsSectionProps) {
    const allergiesListError = errors.allergies?.message ?? errors.allergies?.root?.message;

    return (
        <ClinicalProfileSection
            id={id}
            icon={<AlertTriangle className="h-4 w-4" />}
            iconClassName="bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
            title="Alergias, tipo sanguíneo e alertas críticos"
            description="Dados de segurança usados no cabeçalho do prontuário e nos alertas da equipe."
        >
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
                        const StatusIcon = option.icon;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => onSelectAllergyStatus(option.value)}
                                className={cn(
                                    'flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-left transition-all',
                                    getAllergyStatusCardClass(option.value, selected),
                                )}
                            >
                                <span
                                    className={cn(
                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors',
                                        getAllergyStatusIconClass(option.value, selected),
                                    )}
                                    aria-hidden="true"
                                >
                                    <StatusIcon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
                                        <span>{option.label}</span>
                                        {selected && (
                                            <CheckCircle2
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </span>
                                    <span className="mt-0.5 block text-[11px] leading-relaxed opacity-80">
                                        {option.description}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {allergyStatus === 'has_allergies' && (
                <div className="space-y-3 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 dark:border-rose-900/50 dark:bg-rose-950/15">
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                            className="rounded-xl whitespace-nowrap"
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
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{allergiesListError}</span>
                        </p>
                    )}

                    {allergiesArray.fields.length === 0 ? (
                        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-rose-200/80 bg-white/60 px-4 py-3 text-xs text-slate-500 dark:border-rose-900/50 dark:bg-slate-950/20 dark:text-slate-400">
                            <AlertTriangle
                                className="h-4 w-4 shrink-0 text-rose-400"
                                aria-hidden="true"
                            />
                            <span>
                                Nenhuma alergia adicionada. Use “Adicionar alergia” para registrar.
                            </span>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {allergiesArray.fields.map((field, index) => (
                                <ClinicalProfileItemCard
                                    key={field.id}
                                    index={index}
                                    label="Alergia"
                                    removeLabel={`Remover alergia ${index + 1}`}
                                    onRemove={() => allergiesArray.remove(index)}
                                >
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                        <div className="sm:col-span-6">
                                            <Input
                                                label="Substância / agente"
                                                placeholder="Ex.: Dipirona, Penicilina, Látex..."
                                                maxLength={120}
                                                requiredMark
                                                error={
                                                    errors.allergies?.[index]?.substance?.message
                                                }
                                                {...register(`allergies.${index}.substance`)}
                                            />
                                        </div>
                                        <div className="sm:col-span-3">
                                            <Select
                                                label="Categoria"
                                                error={
                                                    errors.allergies?.[index]?.category?.message
                                                }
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
                                                error={
                                                    errors.allergies?.[index]?.severity?.message
                                                }
                                                {...register(`allergies.${index}.severity`)}
                                            >
                                                {ALLERGY_SEVERITY_OPTIONS.map(([val, lbl]) => (
                                                    <option key={val} value={val}>
                                                        {lbl}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    </div>
                                    <Input
                                        label="Reação observada (opcional)"
                                        placeholder="Ex.: Urticária generalizada, angioedema, broncoespasmo..."
                                        maxLength={200}
                                        error={errors.allergies?.[index]?.reaction?.message}
                                        {...register(`allergies.${index}.reaction`)}
                                    />
                                </ClinicalProfileItemCard>
                            ))}
                        </div>
                    )}
                </div>
            )}

            <div className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/10">
                <Textarea
                    label="Alertas clínicos de destaque (opcional)"
                    placeholder="Ex.: Uso de marcapasso, risco elevado de queda, anticoagulação plena, via aérea difícil..."
                    helperText="Exibido em destaque no cabeçalho fixo do prontuário para a equipe clínica."
                    rows={2}
                    maxLength={500}
                    error={errors.clinicalAlerts?.message}
                    {...register('clinicalAlerts')}
                />
            </div>
        </ClinicalProfileSection>
    );
}

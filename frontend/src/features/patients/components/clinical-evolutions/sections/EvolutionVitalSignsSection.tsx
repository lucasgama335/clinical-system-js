import { Input } from '@/shared/components/ui/FormFields';
import { Activity, ChevronDown, ChevronUp } from 'lucide-react';
import { useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { calculateBmi } from '@/features/patients/utils/clinicalEvolutions';

function parseNumericInput(raw: string): number | null {
    const normalized = raw.trim().replace(',', '.');
    if (!normalized) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

function BmiLiveBadge({ control }: { control: Control<ClinicalEvolutionFormValues> }) {
    const [weightRaw = '', heightRaw = ''] = useWatch({
        control,
        name: ['vitalSigns.weightKg', 'vitalSigns.heightCm'],
    });
    const bmi = calculateBmi(parseNumericInput(weightRaw), parseNumericInput(heightRaw));
    if (!bmi) {
        return null;
    }
    return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 font-mono text-xs font-semibold text-brand-800 dark:border-brand-700/70 dark:bg-brand-500/20 dark:text-brand-200 tabular-nums">
            <span>IMC {bmi.formatted}</span>
            <span className="font-sans font-medium opacity-80">· {bmi.classification}</span>
        </span>
    );
}

interface EvolutionVitalSignsSectionProps {
    control: Control<ClinicalEvolutionFormValues>;
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    showVitals: boolean;
    onToggleVitals: () => void;
}

export function EvolutionVitalSignsSection({
    control,
    register,
    errors,
    showVitals,
    onToggleVitals,
}: EvolutionVitalSignsSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={onToggleVitals}
                    aria-expanded={showVitals}
                    className="inline-flex items-center gap-2 text-left cursor-pointer"
                >
                    <Activity
                        className="h-4 w-4 text-brand-700 dark:text-brand-400 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Sinais vitais e antropometria (opcional)
                    </span>
                    {showVitals ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    )}
                </button>
                <BmiLiveBadge control={control} />
            </div>

            {showVitals && (
                <div className="grid grid-cols-2 gap-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 sm:grid-cols-3 lg:grid-cols-5">
                    <Input
                        label="PA Sistólica (mmHg)"
                        placeholder="120"
                        inputMode="numeric"
                        error={errors.vitalSigns?.systolicBp?.message}
                        {...register('vitalSigns.systolicBp')}
                    />
                    <Input
                        label="PA Diastólica (mmHg)"
                        placeholder="80"
                        inputMode="numeric"
                        error={errors.vitalSigns?.diastolicBp?.message}
                        {...register('vitalSigns.diastolicBp')}
                    />
                    <Input
                        label="FC (bpm)"
                        placeholder="72"
                        inputMode="numeric"
                        error={errors.vitalSigns?.heartRate?.message}
                        {...register('vitalSigns.heartRate')}
                    />
                    <Input
                        label="FR (irpm)"
                        placeholder="16"
                        inputMode="numeric"
                        error={errors.vitalSigns?.respiratoryRate?.message}
                        {...register('vitalSigns.respiratoryRate')}
                    />
                    <Input
                        label="Tax (°C)"
                        placeholder="36.5"
                        inputMode="decimal"
                        error={errors.vitalSigns?.temperatureCelsius?.message}
                        {...register('vitalSigns.temperatureCelsius')}
                    />
                    <Input
                        label="SpO₂ (%)"
                        placeholder="98"
                        inputMode="numeric"
                        error={errors.vitalSigns?.oxygenSaturation?.message}
                        {...register('vitalSigns.oxygenSaturation')}
                    />
                    <Input
                        label="Glicemia (mg/dL)"
                        placeholder="95"
                        inputMode="numeric"
                        error={errors.vitalSigns?.capillaryGlucoseMgDl?.message}
                        {...register('vitalSigns.capillaryGlucoseMgDl')}
                    />
                    <Input
                        label="Peso (kg)"
                        placeholder="72.5"
                        inputMode="decimal"
                        error={errors.vitalSigns?.weightKg?.message}
                        {...register('vitalSigns.weightKg')}
                    />
                    <Input
                        label="Altura (cm)"
                        placeholder="175"
                        inputMode="decimal"
                        error={errors.vitalSigns?.heightCm?.message}
                        {...register('vitalSigns.heightCm')}
                    />
                </div>
            )}
        </section>
    );
}

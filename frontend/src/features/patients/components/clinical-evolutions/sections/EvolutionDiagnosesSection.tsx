import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, Plus, Star, Trash2 } from 'lucide-react';
import {
    useWatch,
    type Control,
    type FieldErrors,
    type UseFieldArrayReturn,
    type UseFormRegister,
} from 'react-hook-form';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';

function PrimaryDiagnosisButton({
    control,
    index,
    onToggle,
}: {
    control: Control<ClinicalEvolutionFormValues>;
    index: number;
    onToggle: (index: number) => void;
}) {
    const isPrimary = Boolean(
        useWatch({
            control,
            name: `diagnoses.${index}.isPrimary`,
        }),
    );

    return (
        <button
            type="button"
            aria-pressed={isPrimary}
            onClick={() => onToggle(index)}
            className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                isPrimary
                    ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
        >
            <Star
                className={cn('h-3.5 w-3.5 shrink-0', isPrimary && 'fill-current')}
                aria-hidden="true"
            />
            <span>Principal</span>
        </button>
    );
}

interface EvolutionDiagnosesSectionProps {
    control: Control<ClinicalEvolutionFormValues>;
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    diagnosesArray: UseFieldArrayReturn<ClinicalEvolutionFormValues, 'diagnoses'>;
    onMarkPrimaryDiagnosis: (index: number) => void;
}

export function EvolutionDiagnosesSection({
    control,
    register,
    errors,
    diagnosesArray,
    onMarkPrimaryDiagnosis,
}: EvolutionDiagnosesSectionProps) {
    const diagnosesRootError = errors.diagnoses?.message ?? errors.diagnoses?.root?.message;

    return (
        <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Diagnósticos codificados — CID-10 ({diagnosesArray.fields.length})
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Opcional. Adicione até 10 códigos e marque o diagnóstico principal quando
                        aplicável.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={diagnosesArray.fields.length >= 10}
                    onClick={() =>
                        diagnosesArray.append({
                            code: '',
                            description: '',
                            isPrimary: diagnosesArray.fields.length === 0,
                        })
                    }
                    leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                    Adicionar CID-10
                </Button>
            </div>

            {diagnosesRootError && (
                <p
                    role="alert"
                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{diagnosesRootError}</span>
                </p>
            )}

            {diagnosesArray.fields.length > 0 && (
                <div className="space-y-3">
                    {diagnosesArray.fields.map((field, index) => (
                        <div
                            key={field.id}
                            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-12"
                        >
                            <div className="sm:col-span-3">
                                <Input
                                    label="Código CID-10"
                                    placeholder="Ex.: I10, J06.9"
                                    className="font-mono uppercase"
                                    maxLength={10}
                                    requiredMark
                                    error={errors.diagnoses?.[index]?.code?.message}
                                    {...register(`diagnoses.${index}.code`)}
                                />
                            </div>
                            <div className="sm:col-span-6">
                                <Input
                                    label="Descrição"
                                    placeholder="Ex.: Hipertensão essencial (primária)"
                                    maxLength={200}
                                    requiredMark
                                    error={errors.diagnoses?.[index]?.description?.message}
                                    {...register(`diagnoses.${index}.description`)}
                                />
                            </div>
                            <div className="sm:col-span-3 flex items-end justify-between sm:justify-end gap-2">
                                <PrimaryDiagnosisButton
                                    control={control}
                                    index={index}
                                    onToggle={onMarkPrimaryDiagnosis}
                                />
                                <button
                                    type="button"
                                    onClick={() => diagnosesArray.remove(index)}
                                    aria-label={`Remover CID-10 ${index + 1}`}
                                    className="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

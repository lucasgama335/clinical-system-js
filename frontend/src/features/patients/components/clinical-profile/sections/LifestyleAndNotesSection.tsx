import { Select, Textarea } from '@/shared/components/ui/FormFields';
import { Activity, FileText } from 'lucide-react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import {
    ALCOHOL_USE_OPTIONS,
    PHYSICAL_ACTIVITY_OPTIONS,
    SMOKING_STATUS_OPTIONS,
} from '@/features/patients/utils/clinicalProfile';

interface LifestyleAndNotesSectionProps {
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
}

export function LifestyleAndNotesSection({ register, errors }: LifestyleAndNotesSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <Activity
                    className="h-4 w-4 text-brand-700 dark:text-brand-400"
                    aria-hidden="true"
                />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Hábitos de vida e observações clínicas gerais
                </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Select
                    label="Tabagismo"
                    error={errors.smokingStatus?.message}
                    {...register('smokingStatus')}
                >
                    <option value="">Não informado</option>
                    {SMOKING_STATUS_OPTIONS.map(([val, lbl]) => (
                        <option key={val} value={val}>
                            {lbl}
                        </option>
                    ))}
                </Select>

                <Select
                    label="Etilismo"
                    error={errors.alcoholUse?.message}
                    {...register('alcoholUse')}
                >
                    <option value="">Não informado</option>
                    {ALCOHOL_USE_OPTIONS.map(([val, lbl]) => (
                        <option key={val} value={val}>
                            {lbl}
                        </option>
                    ))}
                </Select>

                <Select
                    label="Atividade física"
                    error={errors.physicalActivity?.message}
                    {...register('physicalActivity')}
                >
                    <option value="">Não informado</option>
                    {PHYSICAL_ACTIVITY_OPTIONS.map(([val, lbl]) => (
                        <option key={val} value={val}>
                            {lbl}
                        </option>
                    ))}
                </Select>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Resumo permanente do acompanhamento</span>
                </div>
                <Textarea
                    label="Observações clínicas gerais (opcional)"
                    placeholder="Informações clínicas fixas relevantes para qualquer atendimento futuro..."
                    rows={4}
                    maxLength={2000}
                    error={errors.generalClinicalNotes?.message}
                    {...register('generalClinicalNotes')}
                />
            </div>
        </section>
    );
}

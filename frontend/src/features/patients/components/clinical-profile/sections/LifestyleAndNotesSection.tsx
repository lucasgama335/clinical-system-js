import { Select, Textarea } from '@/shared/components/ui/FormFields';
import { Activity, FileText } from 'lucide-react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { ClinicalProfileFormValues } from '@/features/patients/schemas/clinicalProfileSchemas';
import {
    ALCOHOL_USE_OPTIONS,
    PHYSICAL_ACTIVITY_OPTIONS,
    SMOKING_STATUS_OPTIONS,
} from '@/features/patients/utils/clinicalProfile';
import { ClinicalProfileSection } from './ClinicalProfileSection';

interface LifestyleAndNotesSectionProps {
    id: string;
    register: UseFormRegister<ClinicalProfileFormValues>;
    errors: FieldErrors<ClinicalProfileFormValues>;
}

export function LifestyleAndNotesSection({
    id,
    register,
    errors,
}: LifestyleAndNotesSectionProps) {
    return (
        <ClinicalProfileSection
            id={id}
            icon={<Activity className="h-4 w-4" />}
            title="Hábitos de vida e observações gerais"
            description="Tabagismo, etilismo, atividade física e resumo permanente do acompanhamento."
        >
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

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/30">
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
        </ClinicalProfileSection>
    );
}

import { Textarea } from '@/shared/components/ui/FormFields';
import type { Control, FieldErrors, UseFieldArrayReturn, UseFormRegister } from 'react-hook-form';
import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import { EvolutionDiagnosesSection } from './EvolutionDiagnosesSection';

interface EvolutionSoapSectionProps {
    control: Control<ClinicalEvolutionFormValues>;
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    diagnosesArray: UseFieldArrayReturn<ClinicalEvolutionFormValues, 'diagnoses'>;
    onMarkPrimaryDiagnosis: (index: number) => void;
}

export function EvolutionSoapSection({
    control,
    register,
    errors,
    diagnosesArray,
    onMarkPrimaryDiagnosis,
}: EvolutionSoapSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Registro clínico estruturado (SOAP)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Subjetivo, Avaliação e Plano são obrigatórios. Objetivo pode ficar em branco em
                    teleconsultas sem exame físico.
                </p>
            </div>

            <Textarea
                label="S — Subjetivo (Anamnese / HDA)"
                requiredMark
                rows={4}
                maxLength={5000}
                placeholder="Relato do paciente, início e evolução dos sintomas, fatores de melhora/piora, adesão terapêutica..."
                error={errors.subjective?.message}
                {...register('subjective')}
            />

            <Textarea
                label="O — Objetivo (Exame físico e resultados de exames — opcional)"
                rows={4}
                maxLength={5000}
                placeholder="Estado geral, exame físico segmentar, achados relevantes de exames laboratoriais ou de imagem..."
                error={errors.objective?.message}
                {...register('objective')}
            />

            <Textarea
                label="A — Avaliação (Hipóteses diagnósticas e raciocínio clínico)"
                requiredMark
                rows={3}
                maxLength={5000}
                placeholder="Síntese diagnóstica, diagnósticos diferenciais, evolução do quadro em relação à consulta anterior..."
                error={errors.assessment?.message}
                {...register('assessment')}
            />

            <EvolutionDiagnosesSection
                control={control}
                register={register}
                errors={errors}
                diagnosesArray={diagnosesArray}
                onMarkPrimaryDiagnosis={onMarkPrimaryDiagnosis}
            />

            <Textarea
                label="P — Plano (Conduta, prescrições, exames e orientações)"
                requiredMark
                rows={4}
                maxLength={5000}
                placeholder="Conduta terapêutica, ajustes de medicação, exames solicitados, encaminhamentos, sinais de alarme e prazo de retorno..."
                error={errors.plan?.message}
                {...register('plan')}
            />
        </section>
    );
}

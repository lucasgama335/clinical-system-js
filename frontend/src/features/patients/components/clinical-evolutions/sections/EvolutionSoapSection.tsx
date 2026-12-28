import type { ClinicalEvolutionFormValues } from '@/features/patients/schemas/clinicalEvolutionSchemas';
import type { EvolutionAiImprovementController } from '@/features/patients/hooks/useEvolutionAiImprovement';
import type {
    EvolutionDictationController,
    EvolutionDictationField,
} from '@/features/patients/hooks/useEvolutionDictation';
import { DictationButton, DictationInterimPreview } from '@/shared/components/ui/DictationButton';
import { Textarea } from '@/shared/components/ui/FormFields';
import { useCallback } from 'react';
import { useWatch } from 'react-hook-form';
import type {
    Control,
    FieldErrors,
    UseFieldArrayReturn,
    UseFormRegister,
    UseFormRegisterReturn,
} from 'react-hook-form';
import {
    EvolutionAiImprovementNotice,
    ImproveTextButton,
} from '../EvolutionAiControls';
import { EvolutionDiagnosesSection } from './EvolutionDiagnosesSection';

interface EvolutionSoapSectionProps {
    control: Control<ClinicalEvolutionFormValues>;
    register: UseFormRegister<ClinicalEvolutionFormValues>;
    errors: FieldErrors<ClinicalEvolutionFormValues>;
    diagnosesArray: UseFieldArrayReturn<ClinicalEvolutionFormValues, 'diagnoses'>;
    onMarkPrimaryDiagnosis: (index: number) => void;
    dictation: EvolutionDictationController;
    aiImprovement: EvolutionAiImprovementController;
}

interface DictatableSoapTextareaProps {
    field: EvolutionDictationField;
    label: string;
    requiredMark?: boolean;
    rows: number;
    maxLength: number;
    placeholder: string;
    error?: string;
    registration: UseFormRegisterReturn<EvolutionDictationField>;
    dictation: EvolutionDictationController;
    control: Control<ClinicalEvolutionFormValues>;
    aiImprovement: EvolutionAiImprovementController;
}

function DictatableSoapTextarea({
    field,
    registration,
    dictation,
    control,
    aiImprovement,
    ...textareaProps
}: DictatableSoapTextareaProps) {
    const { ref: registerRef, ...registerProps } = registration;
    const dictationControl = dictation.fields[field].button;
    const bindFieldRef = dictation.fields[field].bindRef;
    const interimText = dictation.fields[field].interimText;
    const fieldValue = useWatch({ control, name: field }) ?? '';
    const aiControl = aiImprovement.fields[field];
    const aiEmpty = fieldValue.trim().length === 0;
    const aiState = aiEmpty && aiControl.button.state === 'idle' ? 'disabled' : aiControl.button.state;
    const aiDisabledReason = aiEmpty
        ? 'Digite o texto do campo para melhorar com IA.'
        : aiControl.button.disabledReason;
    const mergedRef = useCallback(
        (element: HTMLTextAreaElement | null) => {
            registerRef(element);
            bindFieldRef(element);
        },
        [registerRef, bindFieldRef],
    );

    return (
        <div className="space-y-1.5">
            <Textarea
                {...registerProps}
                {...textareaProps}
                ref={mergedRef}
                labelAction={
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <DictationButton {...dictationControl} />
                        <ImproveTextButton
                            label={aiControl.button.label}
                            state={aiState}
                            disabledReason={aiDisabledReason}
                            onClick={aiControl.button.onClick}
                        />
                    </div>
                }
            />
            <DictationInterimPreview text={interimText} />
            {aiControl.undo && <EvolutionAiImprovementNotice onUndo={aiControl.onUndo} />}
        </div>
    );
}

export function EvolutionSoapSection({
    control,
    register,
    errors,
    diagnosesArray,
    onMarkPrimaryDiagnosis,
    dictation,
    aiImprovement,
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

            <DictatableSoapTextarea
                field="subjective"
                label="S — Subjetivo (Anamnese / HDA)"
                requiredMark
                rows={4}
                maxLength={5000}
                placeholder="Relato do paciente, início e evolução dos sintomas, fatores de melhora/piora, adesão terapêutica..."
                error={errors.subjective?.message}
                registration={register('subjective')}
                dictation={dictation}
                control={control}
                aiImprovement={aiImprovement}
            />

            <DictatableSoapTextarea
                field="objective"
                label="O — Objetivo (Exame físico e resultados de exames — opcional)"
                rows={4}
                maxLength={5000}
                placeholder="Estado geral, exame físico segmentar, achados relevantes de exames laboratoriais ou de imagem..."
                error={errors.objective?.message}
                registration={register('objective')}
                dictation={dictation}
                control={control}
                aiImprovement={aiImprovement}
            />

            <DictatableSoapTextarea
                field="assessment"
                label="A — Avaliação (Hipóteses diagnósticas e raciocínio clínico)"
                requiredMark
                rows={3}
                maxLength={5000}
                placeholder="Síntese diagnóstica, diagnósticos diferenciais, evolução do quadro em relação à consulta anterior..."
                error={errors.assessment?.message}
                registration={register('assessment')}
                dictation={dictation}
                control={control}
                aiImprovement={aiImprovement}
            />

            <EvolutionDiagnosesSection
                control={control}
                register={register}
                errors={errors}
                diagnosesArray={diagnosesArray}
                onMarkPrimaryDiagnosis={onMarkPrimaryDiagnosis}
            />

            <DictatableSoapTextarea
                field="plan"
                label="P — Plano (Conduta, prescrições, exames e orientações)"
                requiredMark
                rows={4}
                maxLength={5000}
                placeholder="Conduta terapêutica, ajustes de medicação, exames solicitados, encaminhamentos, sinais de alarme e prazo de retorno..."
                error={errors.plan?.message}
                registration={register('plan')}
                dictation={dictation}
                control={control}
                aiImprovement={aiImprovement}
            />
        </section>
    );
}

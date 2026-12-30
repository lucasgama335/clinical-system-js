import { Button } from '@/shared/components/ui/Button';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useWatch, type Control } from 'react-hook-form';
import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import {
    COMPLETION_WATCH_FIELDS,
    evaluatePatientStepsCompletion,
    type IntakeStep,
} from './patientFormHelpers';

interface PatientFormFooterProps {
    control: Control<PatientFormValues>;
    currentStep: IntakeStep;
    isEditing: boolean;
    isSubmitting: boolean;
    onPrevStep: () => void;
    onNextStep: () => void;
    onCancel: () => void;
    onQuickSave: () => void;
}

const NEXT_STEP_LABELS: Record<Exclude<IntakeStep, 3>, string> = {
    0: 'Continuar para Contato',
    1: 'Continuar para Convênio',
    2: 'Continuar para Responsável',
};

export function PatientFormFooter({
    control,
    currentStep,
    isEditing,
    isSubmitting,
    onPrevStep,
    onNextStep,
    onCancel,
    onQuickSave,
}: PatientFormFooterProps) {
    const [
        fullName = '',
        ,
        cpf = '',
        birthDate = '',
        biologicalSex = '',
        isIncapable = false,
        phone = '',
        coverageType = 'particular',
        insuranceName = '',
        insuranceCardNumber = '',
        legalGuardianName = '',
        legalGuardianRelationship = '',
        legalGuardianPhone = '',
    ] = useWatch({ control, name: COMPLETION_WATCH_FIELDS });

    const { isReadyToSave } = evaluatePatientStepsCompletion({
        fullName,
        cpf,
        birthDate,
        biologicalSex,
        isIncapable: Boolean(isIncapable),
        phone,
        coverageType,
        insuranceName,
        insuranceCardNumber,
        legalGuardianName,
        legalGuardianRelationship,
        legalGuardianPhone,
    });

    return (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex items-center gap-2.5">
                {currentStep > 0 ? (
                    <Button
                        key="btn-prev-step"
                        type="button"
                        variant="secondary"
                        disabled={isSubmitting}
                        leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                        onClick={onPrevStep}
                    >
                        Voltar
                    </Button>
                ) : (
                    <Button
                        key="btn-cancel-intake"
                        type="button"
                        variant="secondary"
                        disabled={isSubmitting}
                        onClick={onCancel}
                    >
                        Cancelar
                    </Button>
                )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5">
                {currentStep !== 3 && (isReadyToSave || isEditing) && (
                    <Button
                        key="btn-quick-save"
                        type="button"
                        variant="secondary"
                        loading={isSubmitting}
                        leftIcon={
                            <Check
                                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                        }
                        onClick={onQuickSave}
                    >
                        {isEditing ? 'Salvar agora' : 'Concluir cadastro rápido'}
                    </Button>
                )}

                {currentStep !== 3 ? (
                    <Button
                        key="btn-next-step"
                        type="button"
                        disabled={isSubmitting}
                        onClick={onNextStep}
                        rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    >
                        {NEXT_STEP_LABELS[currentStep]}
                    </Button>
                ) : (
                    <Button
                        key="btn-submit-patient"
                        type="submit"
                        loading={isSubmitting}
                        leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
                    >
                        {isEditing ? 'Salvar alterações' : 'Cadastrar paciente'}
                    </Button>
                )}
            </div>
        </div>
    );
}

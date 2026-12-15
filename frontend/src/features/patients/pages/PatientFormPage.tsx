import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ClipboardList } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { ContactStep } from '../components/form/ContactStep';
import { CoverageStep } from '../components/form/CoverageStep';
import { FamilyStep } from '../components/form/FamilyStep';
import { IdentificationStep } from '../components/form/IdentificationStep';
import { PatientFormFooter } from '../components/form/PatientFormFooter';
import {
    findFirstStepWithError,
    PATIENT_STEPS,
    STEP_FIELDS,
    type IntakeStep,
    type PostSaveDestination,
} from '../components/form/patientFormHelpers';
import { PatientFormStepper } from '../components/form/PatientFormStepper';
import {
    buildPatientFormValues,
    patientSchema,
    type PatientFormValues,
} from '../schemas/patientSchemas';
import type { Patient } from '../types';
import { resolveHealthPlanOption } from '../utils/clinical';

interface PatientFormContentProps {
    patientId?: string;
    existingPatient: Patient | null;
}

function PatientFormContent({ patientId, existingPatient }: PatientFormContentProps) {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(patientId);

    const [currentStep, setCurrentStep] = useState<IntakeStep>(0);
    const [selectedHealthPlanOption, setSelectedHealthPlanOption] = useState<string>(() =>
        existingPatient?.coverageType === 'convenio'
            ? resolveHealthPlanOption(existingPatient.insuranceName)
            : '',
    );
    const [showOptionalSpouse, setShowOptionalSpouse] = useState<boolean>(() =>
        Boolean(
            existingPatient?.spouseName.trim() ||
            existingPatient?.spouseCpf.trim() ||
            existingPatient?.spousePhone.trim() ||
            existingPatient?.maritalStatus === 'married' ||
            existingPatient?.maritalStatus === 'common_law_marriage',
        ),
    );
    const [showOptionalGuardian, setShowOptionalGuardian] = useState<boolean>(() =>
        Boolean(
            existingPatient?.legalGuardianName.trim() ||
            existingPatient?.legalGuardianRelationship.trim() ||
            existingPatient?.legalGuardianPhone.trim(),
        ),
    );
    const [postSaveDestination, setPostSaveDestination] = useState<PostSaveDestination>(
        isEditing ? 'record' : 'list',
    );

    const form = useForm<PatientFormValues>({
        resolver: zodResolver(patientSchema),
        mode: 'onTouched',
        defaultValues: buildPatientFormValues(existingPatient),
    });

    const moveToStep = (next: IntakeStep) => {
        setCurrentStep(next);
        if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const validateCurrentStep = async (): Promise<boolean> => {
        return form.trigger(STEP_FIELDS[currentStep]);
    };

    const handleGoToStep = async (targetStep: IntakeStep) => {
        if (targetStep === currentStep) return;

        if (targetStep < currentStep || isEditing) {
            moveToStep(targetStep);
            return;
        }

        const valid = await validateCurrentStep();
        if (!valid) return;
        moveToStep(targetStep);
    };

    const handleNextStep = async () => {
        const valid = await validateCurrentStep();
        if (!valid) return;
        if (currentStep < 3) {
            moveToStep((currentStep + 1) as IntakeStep);
        }
    };

    const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
        if (event.key !== 'Enter') return;
        const tagName = (event.target as HTMLElement).tagName;
        if (tagName === 'TEXTAREA' || tagName === 'BUTTON') return;

        if (currentStep < 3) {
            event.preventDefault();
            void handleNextStep();
        }
    };

    const onInvalid = (errors: FieldErrors<PatientFormValues>) => {
        const firstErrorStep = findFirstStepWithError(errors);
        if (firstErrorStep !== null && firstErrorStep !== currentStep) {
            moveToStep(firstErrorStep);
        }
        addToast({
            variant: 'error',
            title: 'Revise os campos obrigatórios',
            description:
                firstErrorStep !== null
                    ? `Verifique as informações pendentes na etapa "${PATIENT_STEPS[firstErrorStep].title}".`
                    : 'Existem campos obrigatórios ou com formato inválido.',
        });
    };

    const onSubmit = (values: PatientFormValues) => {
        const displayName = values.socialName || values.fullName;

        addToast({
            variant: 'info',
            title: isEditing ? 'Validação de edição concluída' : 'Validação de cadastro concluída',
            description: `Dados de ${displayName} validados com sucesso. A persistência será ativada na integração com a API.`,
        });

        if (postSaveDestination === 'schedule' && !isEditing) {
            navigate('/app/calendar');
            return;
        }
        if (isEditing && patientId) {
            navigate(`/app/patients/${patientId}/prontuario`);
            return;
        }
        navigate('/app/patients');
    };

    const handleQuickSave = () => {
        void form.handleSubmit(onSubmit, onInvalid)();
    };

    const handleCancel = () => {
        navigate(
            isEditing && patientId ? `/app/patients/${patientId}/prontuario` : '/app/patients',
        );
    };

    return (
        <div className="mx-auto max-w-4xl space-y-4">
            <section className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1.5">
                    <Link
                        to="/app/patients"
                        className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Voltar para Pacientes</span>
                    </Link>

                    <div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                            {isEditing ? 'Editar cadastro do paciente' : 'Novo paciente'}
                        </h1>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                            {isEditing
                                ? 'Navegue livremente entre as etapas para ajustar os dados cadastrais.'
                                : 'Cadastro guiado e objetivo. CPF, telefone e CEP são formatados automaticamente enquanto você digita.'}
                        </p>
                    </div>
                </div>

                {isEditing && patientId && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => navigate(`/app/patients/${patientId}/prontuario`)}
                        className="self-start sm:self-auto"
                    >
                        Abrir prontuário
                    </Button>
                )}
            </section>

            <PatientFormStepper
                control={form.control}
                currentStep={currentStep}
                isEditing={isEditing}
                onGoToStep={(step) => void handleGoToStep(step)}
            />

            <form
                onSubmit={form.handleSubmit(onSubmit, onInvalid)}
                onKeyDown={handleFormKeyDown}
                noValidate
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="p-5 sm:p-6">
                    {currentStep === 0 && (
                        <IdentificationStep
                            form={form}
                            onSuggestSpouseOpen={() => setShowOptionalSpouse(true)}
                        />
                    )}

                    {currentStep === 1 && <ContactStep form={form} />}

                    {currentStep === 2 && (
                        <CoverageStep
                            form={form}
                            selectedHealthPlanOption={selectedHealthPlanOption}
                            onSelectHealthPlanOption={setSelectedHealthPlanOption}
                        />
                    )}

                    {currentStep === 3 && (
                        <FamilyStep
                            form={form}
                            isEditing={isEditing}
                            showOptionalGuardian={showOptionalGuardian}
                            onToggleOptionalGuardian={setShowOptionalGuardian}
                            showOptionalSpouse={showOptionalSpouse}
                            onToggleOptionalSpouse={setShowOptionalSpouse}
                            postSaveDestination={postSaveDestination}
                            onPostSaveDestinationChange={setPostSaveDestination}
                        />
                    )}
                </div>

                <PatientFormFooter
                    control={form.control}
                    currentStep={currentStep}
                    isEditing={isEditing}
                    isSubmitting={form.formState.isSubmitting}
                    onPrevStep={() => moveToStep((currentStep - 1) as IntakeStep)}
                    onNextStep={() => void handleNextStep()}
                    onCancel={handleCancel}
                    onQuickSave={handleQuickSave}
                />
            </form>
        </div>
    );
}

export function PatientFormPage() {
    const { patientId } = useParams<{ patientId?: string }>();
    // Será alimentado pelo hook de detalhe do TanStack Query quando os endpoints de pacientes forem integrados
    const [existingPatient] = useState<Patient | null>(null);

    return (
        <PatientFormContent
            key={patientId ?? 'new'}
            patientId={patientId}
            existingPatient={existingPatient}
        />
    );
}

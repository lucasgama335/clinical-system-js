import type { PatientFormValues } from '@/features/patients/schemas/patientSchemas';
import { calculateAge } from '@/features/patients/utils/clinical';
import { Avatar } from '@/shared/components/ui/Avatar';
import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { AlertTriangle, Check, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useWatch, type Control } from 'react-hook-form';
import {
    COMPLETION_WATCH_FIELDS,
    evaluatePatientStepsCompletion,
    PATIENT_STEPS,
    type IntakeStep,
} from './patientFormHelpers';

interface PatientFormStepperProps {
    control: Control<PatientFormValues>;
    currentStep: IntakeStep;
    isEditing: boolean;
    onGoToStep: (step: IntakeStep) => void;
    avatarUrl?: string | null;
    avatarSlot?: ReactNode;
}

export function PatientFormStepper({
    control,
    currentStep,
    isEditing,
    onGoToStep,
    avatarUrl,
    avatarSlot,
}: PatientFormStepperProps) {
    const [
        fullName = '',
        socialName = '',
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

    const completion = evaluatePatientStepsCompletion({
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

    const computedAge = calculateAge(birthDate);
    const previewSocialName = socialName.trim() ? capitalizeWords(socialName) : '';
    const previewFullName = fullName.trim() ? capitalizeWords(fullName) : '';
    const liveDisplayName = previewSocialName || previewFullName || 'Ficha em preenchimento';

    const liveMetadataParts = [
        cpf.trim() || null,
        computedAge !== null ? `${computedAge} ${computedAge === 1 ? 'ano' : 'anos'}` : null,
        phone.trim() || null,
        coverageType === 'convenio' ? insuranceName.trim() || 'Convênio' : 'Particular',
    ].filter(Boolean);

    return (
        <section
            aria-label="Progresso do cadastro do paciente"
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-center gap-3.5 min-w-0">
                    {avatarSlot ?? <Avatar name={liveDisplayName} src={avatarUrl} size="md" />}
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                                {liveDisplayName}
                            </p>
                            {previewSocialName && previewFullName && (
                                <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                    ({previewFullName})
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                            {liveMetadataParts.join(' · ')}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {completion.isReadyToSave ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Pronto para salvar</span>
                        </span>
                    ) : (
                        <span className="tabular-nums">Etapa {currentStep + 1} de 4</span>
                    )}
                </div>
            </div>

            <nav
                aria-label="Etapas do cadastro"
                className="grid grid-cols-4 border-t border-slate-100 dark:border-slate-800 divide-x divide-slate-100 dark:divide-slate-800"
            >
                {PATIENT_STEPS.map((step) => {
                    const isActive = currentStep === step.id;
                    const isCompleted =
                        (step.id === 0 && completion.isStep0Complete && currentStep > 0) ||
                        (step.id === 1 && completion.isStep1Complete && currentStep > 1) ||
                        (step.id === 2 && completion.isStep2Complete && currentStep > 2) ||
                        (step.id === 3 &&
                            completion.isStep3Complete &&
                            isEditing &&
                            completion.requiresLegalGuardian);
                    const isGuardianPending =
                        step.id === 3 &&
                        completion.requiresLegalGuardian &&
                        !completion.isStep3Complete;
                    const Icon = step.icon;

                    return (
                        <button
                            key={step.id}
                            type="button"
                            aria-current={isActive ? 'step' : undefined}
                            onClick={() => onGoToStep(step.id)}
                            className={cn(
                                'relative flex min-h-17 flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-2.5 px-1.5 py-2.5 sm:px-4 sm:py-3 text-center sm:text-left transition-colors cursor-pointer',
                                isActive
                                    ? 'bg-brand-50/60 dark:bg-brand-500/10'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-semibold transition-colors',
                                    isCompleted
                                        ? 'bg-emerald-600 text-white dark:bg-emerald-500'
                                        : isGuardianPending
                                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                          : isActive
                                            ? 'bg-brand-700 text-brand-fg'
                                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
                                )}
                            >
                                {isCompleted ? (
                                    <Check
                                        className="h-4 w-4"
                                        strokeWidth={2.5}
                                        aria-hidden="true"
                                    />
                                ) : isGuardianPending ? (
                                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Icon className="h-4 w-4" aria-hidden="true" />
                                )}
                            </span>

                            <span className="min-w-0 sm:flex-1">
                                <span
                                    className={cn(
                                        'block text-[11px] sm:text-sm font-semibold leading-tight whitespace-nowrap',
                                        isActive
                                            ? 'text-brand-700 dark:text-brand-300'
                                            : 'text-slate-900 dark:text-slate-100',
                                    )}
                                >
                                    {step.title}
                                </span>
                                <span
                                    className={cn(
                                        'hidden sm:block text-xs truncate',
                                        isGuardianPending
                                            ? 'font-medium text-amber-700 dark:text-amber-400'
                                            : 'text-slate-500 dark:text-slate-400',
                                    )}
                                >
                                    {isGuardianPending ? 'Obrigatório' : step.subtitle}
                                </span>
                            </span>

                            {isActive && (
                                <span
                                    aria-hidden="true"
                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-700 dark:bg-brand-400"
                                />
                            )}
                        </button>
                    );
                })}
            </nav>
        </section>
    );
}

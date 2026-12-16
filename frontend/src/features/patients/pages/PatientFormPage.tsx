import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
    AlertTriangle,
    ArrowLeft,
    ClipboardList,
    HeartPulse,
    Loader2,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useCreatePatient, usePatientDetail, useUpdatePatient } from '../api/patientsQueries';
import { ContactStep } from '../components/form/ContactStep';
import { CoverageStep } from '../components/form/CoverageStep';
import { FamilyStep } from '../components/form/FamilyStep';
import { IdentificationStep } from '../components/form/IdentificationStep';
import { PatientFormFooter } from '../components/form/PatientFormFooter';
import {
    ALL_PATIENT_FORM_FIELDS,
    findFirstStepWithError,
    findStepForField,
    PATIENT_STEPS,
    STEP_FIELDS,
    type IntakeStep,
} from '../components/form/patientFormHelpers';
import { PatientFormStepper } from '../components/form/PatientFormStepper';
import {
    buildPatientFormValues,
    patientSchema,
    toPatientApiPayload,
    toPatientUpdatePayload,
    type PatientFormValues,
} from '../schemas/patientSchemas';
import type { ApiPatient } from '../types';
import { getPatientDisplayName, resolveHealthPlanOption } from '../utils/clinical';

interface BackendValidationErrorItem {
    field?: string;
    message?: string;
}

interface BackendErrorResponse {
    message?: string;
    errors?: BackendValidationErrorItem[];
}

interface PatientFormNavigationState {
    returnTo?: unknown;
}

function resolveSafeReturnPath(state: unknown): string {
    if (!state || typeof state !== 'object') {
        return '/app/patients';
    }

    const { returnTo } = state as PatientFormNavigationState;
    if (
        typeof returnTo === 'string' &&
        returnTo.startsWith('/app/patients/') &&
        !returnTo.includes('..') &&
        !returnTo.includes('//')
    ) {
        return returnTo;
    }

    return '/app/patients';
}

interface PatientFormContentProps {
    patientId?: string;
    existingPatient: ApiPatient | null;
    isReloadingLatest: boolean;
    onReloadLatest: () => Promise<void>;
}

function PatientFormContent({
    patientId,
    existingPatient,
    isReloadingLatest,
    onReloadLatest,
}: PatientFormContentProps) {
    const navigate = useNavigate();
    const location = useLocation();
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(patientId);

    const returnTo = isEditing ? resolveSafeReturnPath(location.state) : '/app/patients';
    const isReturningToRecord = returnTo.includes('/prontuario');

    const createMutation = useCreatePatient();
    const updateMutation = useUpdatePatient();

    const [currentStep, setCurrentStep] = useState<IntakeStep>(0);
    const [healthPlanOptionOverride, setHealthPlanOptionOverride] = useState<string | null>(null);
    const [spouseOverride, setSpouseOverride] = useState<boolean | null>(null);
    const [showOptionalGuardian, setShowOptionalGuardian] = useState<boolean>(false);
    const [conflictMessage, setConflictMessage] = useState<string | null>(null);

    const serverValues = useMemo<PatientFormValues>(
        () => buildPatientFormValues(existingPatient),
        [existingPatient],
    );

    const form = useForm<PatientFormValues>({
        resolver: zodResolver(patientSchema),
        mode: 'onTouched',
        values: serverValues,
        // Preserva campos já editados caso o cache do detalhe seja sincronizado em segundo plano
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });

    const selectedHealthPlanOption =
        healthPlanOptionOverride ??
        (existingPatient?.coverageType === 'convenio'
            ? resolveHealthPlanOption(existingPatient.insuranceName)
            : '');

    const showOptionalSpouse =
        spouseOverride ??
        Boolean(
            existingPatient?.spouseName?.trim() ||
            existingPatient?.spouseCpf?.trim() ||
            existingPatient?.spouseBirthDate?.trim() ||
            existingPatient?.spousePhone?.trim() ||
            existingPatient?.maritalStatus === 'married' ||
            existingPatient?.maritalStatus === 'common_law_marriage',
        );

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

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
        if (targetStep === currentStep || isSubmitting) return;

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

    const applyBackendValidationErrors = (error: unknown): boolean => {
        if (!axios.isAxiosError<BackendErrorResponse>(error)) return false;
        const fieldErrors = error.response?.data?.errors;
        if (!Array.isArray(fieldErrors) || fieldErrors.length === 0) return false;

        let firstStep: IntakeStep | null = null;
        let mappedAny = false;

        for (const item of fieldErrors) {
            const field = item.field as keyof PatientFormValues | undefined;
            if (!field || !item.message || !ALL_PATIENT_FORM_FIELDS.has(field)) continue;

            form.setError(field, { type: 'server', message: item.message });
            mappedAny = true;

            const step = findStepForField(field);
            if (step !== null && (firstStep === null || step < firstStep)) {
                firstStep = step;
            }
        }

        if (mappedAny && firstStep !== null && firstStep !== currentStep) {
            moveToStep(firstStep);
        }

        return mappedAny;
    };

    const onSubmit = async (values: PatientFormValues) => {
        setConflictMessage(null);

        try {
            if (isEditing && patientId && existingPatient) {
                const patchPayload = toPatientUpdatePayload(values, existingPatient);
                if (!patchPayload) {
                    addToast({
                        variant: 'info',
                        title: 'Nenhuma alteração detectada',
                        description: 'Os dados do paciente já estão atualizados.',
                    });
                    navigate(returnTo);
                    return;
                }

                const updated = await updateMutation.mutateAsync({
                    id: patientId,
                    payload: patchPayload,
                });
                addToast({
                    variant: 'success',
                    title: 'Paciente atualizado',
                    description: `Os dados de ${getPatientDisplayName(updated)} foram salvos com sucesso.`,
                });
                navigate(returnTo);
            } else {
                const payload = toPatientApiPayload(values);
                const created = await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Paciente cadastrado',
                    description: `${getPatientDisplayName(created)} foi registrado com sucesso.`,
                });
                navigate('/app/patients');
            }
        } catch (err) {
            if (isEditing && axios.isAxiosError(err) && err.response?.status === 409) {
                const message = getApiErrorMessage(
                    err,
                    'Este cadastro foi alterado por outro usuário enquanto você editava. Recarregue os dados e tente novamente.',
                );
                setConflictMessage(message);
                if (typeof window !== 'undefined') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
                addToast({
                    variant: 'error',
                    title: 'Conflito de edição',
                    description: message,
                });
                return;
            }

            const mappedFields = applyBackendValidationErrors(err);
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar o paciente'
                    : 'Não foi possível cadastrar o paciente',
                description: mappedFields
                    ? 'Revise os campos destacados no formulário.'
                    : getApiErrorMessage(err),
            });
        }
    };

    const handleQuickSave = () => {
        void form.handleSubmit(onSubmit, onInvalid)();
    };

    const handleCancel = () => {
        navigate(returnTo);
    };

    return (
        <div className="mx-auto space-y-4">
            <section className="space-y-1.5">
                <Link
                    to={returnTo}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>
                        {isReturningToRecord ? 'Voltar para o prontuário' : 'Voltar para Pacientes'}
                    </span>
                </Link>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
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

                    {isEditing && patientId && (
                        <Link
                            to={`/app/patients/${patientId}/prontuario`}
                            className="self-start sm:self-auto"
                        >
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
                            >
                                Abrir prontuário
                            </Button>
                        </Link>
                    )}
                </div>
            </section>

            {conflictMessage && (
                <div
                    role="alert"
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle
                            className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                            <p className="font-semibold">Cadastro modificado em outra sessão</p>
                            <p className="text-xs sm:text-sm opacity-90">{conflictMessage}</p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isReloadingLatest}
                        onClick={() => void onReloadLatest()}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="self-start sm:self-auto shrink-0"
                    >
                        Recarregar versão atual
                    </Button>
                </div>
            )}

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
                            onSuggestSpouseOpen={() => setSpouseOverride(true)}
                        />
                    )}

                    {currentStep === 1 && <ContactStep form={form} />}

                    {currentStep === 2 && (
                        <CoverageStep
                            form={form}
                            selectedHealthPlanOption={selectedHealthPlanOption}
                            onSelectHealthPlanOption={setHealthPlanOptionOverride}
                        />
                    )}

                    {currentStep === 3 && (
                        <FamilyStep
                            form={form}
                            showOptionalGuardian={showOptionalGuardian}
                            onToggleOptionalGuardian={setShowOptionalGuardian}
                            showOptionalSpouse={showOptionalSpouse}
                            onToggleOptionalSpouse={setSpouseOverride}
                        />
                    )}
                </div>

                <PatientFormFooter
                    control={form.control}
                    currentStep={currentStep}
                    isEditing={isEditing}
                    isSubmitting={isSubmitting}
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
    const isEditing = Boolean(patientId);

    const { isLoading: loadingMyPermissions, can } = useMyPermissions();
    const canAccessForm = isEditing
        ? can('patients:show') && can('patients:update')
        : can('patients:create');

    const [reloadVersion, setReloadVersion] = useState(0);
    const [isReloadingLatest, setIsReloadingLatest] = useState(false);

    const {
        data: patientDetail,
        isLoading: loadingDetail,
        isFetching: fetchingDetail,
        isFetchedAfterMount,
        isError: detailError,
        error: detailErrorObj,
        refetch,
    } = usePatientDetail(patientId, isEditing && !loadingMyPermissions && canAccessForm);

    const handleReloadLatest = async () => {
        setIsReloadingLatest(true);
        try {
            await refetch();
            setReloadVersion((prev) => prev + 1);
        } finally {
            setIsReloadingLatest(false);
        }
    };

    // Se o registro estiver em cache mas expirado (> 60s), aguarda o refetch de montagem
    // para que o operador sempre inicie a edição com a versão mais recente do servidor.
    const isWaitingInitialDetail =
        isEditing && (loadingDetail || (fetchingDetail && !isFetchedAfterMount));

    if (loadingMyPermissions || isWaitingInitialDetail) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>
                    {isEditing ? 'Carregando dados do paciente...' : 'Verificando permissões...'}
                </span>
            </div>
        );
    }

    if (!canAccessForm) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você precisa das permissões patients:show e patients:update para editar cadastros de pacientes.'
                        : 'Você precisa da permissão patients:create para cadastrar novos pacientes.'
                }
                action={
                    <Link to="/app/patients">
                        <Button variant="secondary" size="sm">
                            Voltar para Pacientes
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !patientDetail)) {
        const isNotFound =
            axios.isAxiosError(detailErrorObj) && detailErrorObj.response?.status === 404;

        return (
            <EmptyState
                icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                title={
                    isNotFound ? 'Paciente não encontrado' : 'Não foi possível carregar o paciente'
                }
                description={getApiErrorMessage(
                    detailErrorObj,
                    'O cadastro solicitado não está disponível ou foi removido.',
                )}
                action={
                    <div className="flex items-center gap-2">
                        {!isNotFound && (
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        )}
                        <Link to="/app/patients">
                            <Button variant="secondary" size="sm">
                                Voltar para Pacientes
                            </Button>
                        </Link>
                    </div>
                }
            />
        );
    }

    return (
        <PatientFormContent
            key={`${patientDetail?.id ?? 'new'}:${reloadVersion}`}
            patientId={patientId}
            existingPatient={patientDetail ?? null}
            isReloadingLatest={isReloadingLatest}
            onReloadLatest={handleReloadLatest}
        />
    );
}

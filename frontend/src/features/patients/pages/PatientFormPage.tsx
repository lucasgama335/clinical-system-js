import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useCreatePatient,
    usePatientDetail,
    useRemovePatientAvatar,
    useUpdatePatient,
    useUpdatePatientAvatar,
} from '@/features/patients/api/patientsApi';
import { AvatarUploadControl } from '@/features/uploads/components/AvatarUploadControl';
import {
    getApiErrorMessage,
    getApiErrorStatus,
    getApiValidationErrors,
    isApiErrorStatus,
} from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    AlertTriangle,
    ArrowLeft,
    ClipboardList,
    HeartPulse,
    Loader2,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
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

interface PatientFormNavigationState {
    returnTo?: unknown;
}

function resolveSafeReturnPath(state: unknown, fallbackPath: string): string {
    if (!state || typeof state !== 'object') {
        return fallbackPath;
    }

    const { returnTo } = state as PatientFormNavigationState;
    if (
        typeof returnTo === 'string' &&
        returnTo.startsWith(`${APP_ROUTES.patients}/`) &&
        !returnTo.includes('..') &&
        !returnTo.includes('//')
    ) {
        return returnTo;
    }

    return fallbackPath;
}

interface PatientFormContentProps {
    patientId?: string;
    initialPatient: ApiPatient | null;
    canViewPatients: boolean;
    isReloadingLatest: boolean;
    onReloadLatest: () => Promise<void>;
}

function PatientFormContent({
    patientId,
    initialPatient,
    canViewPatients,
    isReloadingLatest,
    onReloadLatest,
}: PatientFormContentProps) {
    const [baselinePatient, setBaselinePatient] = useState<ApiPatient | null>(() => initialPatient);
    const updateAvatarMutation = useUpdatePatientAvatar();
    const removeAvatarMutation = useRemovePatientAvatar();
    const navigate = useNavigate();
    const location = useLocation();
    const addToast = useAppStore((s) => s.addToast);
    const isEditing = Boolean(patientId);
    const fallbackReturnPath = canViewPatients ? APP_ROUTES.patients : APP_ROUTES.home;

    const returnTo = isEditing
        ? resolveSafeReturnPath(location.state, fallbackReturnPath)
        : fallbackReturnPath;
    const isReturningToRecord = returnTo.startsWith(`${APP_ROUTES.patients}/`);

    const createMutation = useCreatePatient();
    const updateMutation = useUpdatePatient();

    // Congela a baseline do servidor nesta montagem para que refetches em segundo plano
    // não avancem silenciosamente o `expectedUpdatedAt` nem burlem o bloqueio 409.
    const [initialValues] = useState<PatientFormValues>(() =>
        buildPatientFormValues(baselinePatient),
    );

    const [currentStep, setCurrentStep] = useState<IntakeStep>(0);
    const [healthPlanOptionOverride, setHealthPlanOptionOverride] = useState<string | null>(null);
    const [spouseOverride, setSpouseOverride] = useState<boolean | null>(null);
    const [showOptionalGuardian, setShowOptionalGuardian] = useState<boolean>(() =>
        Boolean(
            baselinePatient?.legalGuardianName?.trim() ||
            baselinePatient?.legalGuardianRelationship?.trim() ||
            baselinePatient?.legalGuardianCpf?.trim() ||
            baselinePatient?.legalGuardianBirthDate?.trim() ||
            baselinePatient?.legalGuardianPhone?.trim(),
        ),
    );
    const [conflictMessage, setConflictMessage] = useState<string | null>(null);
    const [confirmingReloadOnConflict, setConfirmingReloadOnConflict] = useState(false);
    const allowNavigationRef = useRef(false);

    const form = useForm<PatientFormValues>({
        resolver: zodResolver(patientSchema),
        mode: 'onTouched',
        defaultValues: initialValues,
    });

    const { isDirty } = form.formState;

    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            isDirty &&
            !allowNavigationRef.current &&
            currentLocation.pathname !== nextLocation.pathname,
    );

    useEffect(() => {
        if (!isDirty) return;
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    const selectedHealthPlanOption =
        healthPlanOptionOverride ??
        (baselinePatient?.coverageType === 'convenio'
            ? resolveHealthPlanOption(baselinePatient.insuranceName)
            : '');

    const showOptionalSpouse =
        spouseOverride ??
        Boolean(
            baselinePatient?.spouseName?.trim() ||
            baselinePatient?.spouseCpf?.trim() ||
            baselinePatient?.spouseBirthDate?.trim() ||
            baselinePatient?.spousePhone?.trim() ||
            baselinePatient?.maritalStatus === 'married' ||
            baselinePatient?.maritalStatus === 'common_law_marriage',
        );

    const isSubmitting = createMutation.isPending || updateMutation.isPending;

    const syncBaselineAvatar = (updated: ApiPatient) => {
        setBaselinePatient((prev) =>
            prev
                ? {
                      ...prev,
                      avatarUploadId: updated.avatarUploadId,
                      avatarUrl: updated.avatarUrl,
                      updatedAt: updated.updatedAt,
                  }
                : updated,
        );
    };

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
        if (tagName === 'TEXTAREA' || tagName === 'BUTTON' || tagName === 'SELECT') return;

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

    const applyBackendValidationErrors = (error: unknown): string | null => {
        const fieldErrors = getApiValidationErrors(error);
        if (fieldErrors.length === 0) return null;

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

        if (mappedAny) {
            return 'Revise os campos destacados no formulário.';
        }
        return fieldErrors.find((item) => Boolean(item.message))?.message ?? null;
    };

    const navigateSafely = (targetPath: string) => {
        allowNavigationRef.current = true;
        navigate(targetPath);
    };

    const onSubmit = async (values: PatientFormValues) => {
        setConflictMessage(null);

        try {
            if (isEditing && patientId && baselinePatient) {
                const patchPayload = toPatientUpdatePayload(values, baselinePatient);
                if (!patchPayload) {
                    addToast({
                        variant: 'info',
                        title: 'Nenhuma alteração detectada',
                        description: 'Os dados do paciente já estão atualizados.',
                    });
                    navigateSafely(returnTo);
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
                navigateSafely(returnTo);
            } else {
                const payload = toPatientApiPayload(values);
                const created = await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Paciente cadastrado',
                    description: `${getPatientDisplayName(created)} foi registrado com sucesso.`,
                    action: {
                        label: 'Agendar consulta',
                        onClick: () => navigate(APP_ROUTES.appointments),
                    },
                });
                navigateSafely(
                    canViewPatients
                        ? buildRoute('patientRecord', { patientId: created.id })
                        : APP_ROUTES.home,
                );
            }
        } catch (err) {
            if (isEditing && isApiErrorStatus(err, 409)) {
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

            const validationDescription = applyBackendValidationErrors(err);
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar o paciente'
                    : 'Não foi possível cadastrar o paciente',
                description: validationDescription ?? getApiErrorMessage(err),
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
                        {isReturningToRecord
                            ? 'Voltar para o prontuário'
                            : canViewPatients
                              ? 'Voltar para Pacientes'
                              : 'Voltar ao início'}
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
                            to={buildRoute('patientRecord', { patientId: patientId })}
                            className={buttonVariants({
                                variant: 'secondary',
                                size: 'sm',
                                className: 'self-start sm:self-auto',
                            })}
                        >
                            <ClipboardList className="h-4 w-4" aria-hidden="true" />
                            <span>Abrir prontuário</span>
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
                        onClick={() => {
                            if (isDirty) {
                                setConfirmingReloadOnConflict(true);
                            } else {
                                void onReloadLatest();
                            }
                        }}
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
                avatarUrl={baselinePatient?.avatarUrl}
                avatarSlot={
                    isEditing && patientId && baselinePatient ? (
                        <AvatarUploadControl
                            name={getPatientDisplayName(baselinePatient)}
                            avatarUrl={baselinePatient.avatarUrl}
                            purpose="patient_avatar"
                            size="md"
                            variant="minimal"
                            onUploadComplete={async (uploadId) => {
                                const updated = await updateAvatarMutation.mutateAsync({
                                    id: patientId,
                                    uploadId,
                                });
                                syncBaselineAvatar(updated);
                                return updated.avatarUrl;
                            }}
                            onRemoveAvatar={async () => {
                                const updated = await removeAvatarMutation.mutateAsync(patientId);
                                syncBaselineAvatar(updated);
                            }}
                        />
                    ) : undefined
                }
            />

            <form
                onSubmit={(event) => {
                    void form.handleSubmit(onSubmit, onInvalid)(event);
                }}
                onKeyDown={handleFormKeyDown}
                noValidate
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="p-5 sm:p-6">
                    {currentStep === 0 && (
                        <IdentificationStep
                            form={form}
                            onSuggestSpouseOpen={(open) => setSpouseOverride(open)}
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

            <ConfirmDialog
                open={blocker.state === 'blocked'}
                onClose={() => blocker.reset?.()}
                onConfirm={() => blocker.proceed?.()}
                title="Sair sem salvar alterações?"
                description="Você possui alterações não salvas neste cadastro de paciente. Se sair agora, o rascunho em tela será perdido."
                confirmLabel="Sair e descartar"
                cancelLabel="Continuar editando"
                variant="danger"
            />

            <ConfirmDialog
                open={confirmingReloadOnConflict}
                onClose={() => setConfirmingReloadOnConflict(false)}
                onConfirm={() => {
                    setConfirmingReloadOnConflict(false);
                    void onReloadLatest();
                }}
                title="Recarregar versão do servidor?"
                description="Ao recarregar a versão mais recente, as alterações digitadas nesta sessão serão substituídas."
                confirmLabel="Recarregar e descartar"
                cancelLabel="Continuar revisando"
                variant="danger"
                loading={isReloadingLatest}
            />
        </div>
    );
}

export function PatientFormPage() {
    const { patientId } = useParams<{ patientId?: string }>();
    const isEditing = Boolean(patientId);

    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();
    const canViewPatients = can(PERMISSIONS.PATIENTS_SHOW);
    const canAccessForm = isEditing
        ? canViewPatients && can(PERMISSIONS.PATIENTS_UPDATE)
        : can(PERMISSIONS.PATIENTS_CREATE);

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
            const result = await refetch();
            if (result.isError || !result.data) {
                addToast({
                    variant: 'error',
                    title: 'Não foi possível recarregar o cadastro',
                    description: getApiErrorMessage(
                        result.error,
                        'Suas alterações em tela foram mantidas. Tente novamente em instantes.',
                    ),
                });
                return;
            }
            setReloadVersion((prev) => prev + 1);
            addToast({
                variant: 'info',
                title: 'Versão atual carregada',
                description: 'O formulário foi atualizado com os dados mais recentes do servidor.',
            });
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
        const backPath = canViewPatients ? APP_ROUTES.patients : APP_ROUTES.home;
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você precisa das permissões patients:show e patients:update para editar cadastros de pacientes.'
                        : 'Você precisa da permissão patients:create para cadastrar novos pacientes.'
                }
                action={
                    <Link
                        to={backPath}
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                        {canViewPatients ? 'Voltar para Pacientes' : 'Voltar ao início'}
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !patientDetail)) {
        const status = getApiErrorStatus(detailErrorObj);
        const isNotFound = status === 404;
        const isForbidden = status === 403;

        return (
            <EmptyState
                icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                title={
                    isNotFound
                        ? 'Paciente não encontrado'
                        : isForbidden
                          ? 'Acesso restrito'
                          : 'Não foi possível carregar o paciente'
                }
                description={getApiErrorMessage(
                    detailErrorObj,
                    'O cadastro solicitado não está disponível ou foi removido.',
                )}
                action={
                    <div className="flex items-center gap-2">
                        {!isNotFound && !isForbidden && (
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        )}
                        <Link
                            to={canViewPatients ? APP_ROUTES.patients : APP_ROUTES.home}
                            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                        >
                            {canViewPatients ? 'Voltar para Pacientes' : 'Voltar ao início'}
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
            initialPatient={patientDetail ?? null}
            canViewPatients={canViewPatients}
            isReloadingLatest={isReloadingLatest}
            onReloadLatest={handleReloadLatest}
        />
    );
}

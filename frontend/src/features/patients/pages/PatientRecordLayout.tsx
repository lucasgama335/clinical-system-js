import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientClinicalProfile } from '@/features/patients/api/clinicalProfileApi';
import { patientKeys } from '@/features/patients/api/patientKeys';
import {
    usePatientDetail,
    useRemovePatientAvatar,
    useUpdatePatientAvatar,
} from '@/features/patients/api/patientsApi';
import {
    PATIENT_TIMELINE_DEFAULT_LIMIT,
    usePrefetchPatientTimeline,
} from '@/features/patients/api/patientTimelineApi';
import { PatientAccessGrantsModal } from '@/features/patients/components/PatientAccessGrantsModal';
import { PatientClinicalAlertsBar } from '@/features/patients/components/PatientClinicalAlertsBar';
import { PatientRecordTabsNav } from '@/features/patients/components/PatientRecordTabsNav';
import { AvatarUploadControl } from '@/features/uploads/components/AvatarUploadControl';
import { getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask, normalizeDigits } from '@/shared/utils/masks';
import { isValidUuid } from '@/shared/validations/primitives';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
    ArrowLeft,
    Cake,
    CalendarDays,
    Check,
    CheckCircle2,
    ChevronDown,
    ClipboardPlus,
    Clock,
    Copy,
    Droplet,
    HeartPulse,
    IdCard,
    KeyRound,
    Loader2,
    MessageCircle,
    Phone,
    ReceiptText,
    ShieldCheck,
    Stethoscope,
    User,
    Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Suspense, useState } from 'react';
import { Link, Outlet, useLocation, useMatch, useParams } from 'react-router';
import type {
    ClinicalEvolutionVisibilityScope,
    CursorPaginatedPatientTimelineResponse,
} from '../types';
import {
    BIOLOGICAL_SEX_LABELS,
    calculateAge,
    getPatientDisplayName,
    isBirthdayToday,
    isPatientMinor,
} from '../utils/clinical';
import type { PatientRecordOutletContext } from './patientRecordContext';

function buildPatientWhatsAppUrl(phone: string | null | undefined): string | null {
    const digits = normalizeDigits(phone ?? '');
    if (!digits) return null;
    // Números brasileiros podem vir com ou sem o código do país (55).
    const withCountryCode = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
    if (withCountryCode.length < 12 || withCountryCode.length > 13) return null;
    return `https://wa.me/${withCountryCode}`;
}

export function PatientRecordLayout() {
    const { patientId } = useParams<{ patientId: string }>();
    const updatePatientAvatarMutation = useUpdatePatientAvatar();
    const removePatientAvatarMutation = useRemovePatientAvatar();
    const location = useLocation();
    const queryClient = useQueryClient();
    const { isCopied, copy } = useCopyToClipboard();
    const [referenceDate] = useState(() => new Date());
    const [showMobileQuickDetails, setShowMobileQuickDetails] = useState(false);
    const isValidPatientId = Boolean(patientId && isValidUuid(patientId));
    const isTimelineRoute = Boolean(useMatch({ path: APP_ROUTES.patientRecord, end: true }));
    const { isLoading: loadingMyPermissions, can, canAny } = useMyPermissions();
    const canUpdate = can(PERMISSIONS.PATIENTS_UPDATE);
    const canManagePatientGrants = can(PERMISSIONS.PATIENTS_GRANTS_MANAGE);
    const canViewClinical = can(PERMISSIONS.MEDICAL_RECORDS_SHOW);
    const canUpdateClinical = can(PERMISSIONS.MEDICAL_RECORDS_UPDATE);
    const canViewTomographies = can(PERMISSIONS.TOMOGRAPHIES_SHOW);
    const canViewPatientFiles = can(PERMISSIONS.PATIENT_FILES_SHOW);
    const canViewBudgets = canAny([
        PERMISSIONS.BUDGETS_SHOW,
        PERMISSIONS.BUDGETS_MANAGE,
        PERMISSIONS.BUDGETS_MANAGE_ALL,
    ]);
    const canManageEvolutionGrants = can(PERMISSIONS.CLINICAL_EVOLUTIONS_GRANTS_MANAGE);
    const canViewEvolutions = canAny([
        PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW,
        PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_DEPARTMENT,
        PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_ALL,
    ]);
    const canCreateEvolution = can(PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE);
    const canCreateEvolutionOutsideAttendance = can(
        PERMISSIONS.CLINICAL_EVOLUTIONS_CREATE_OUTSIDE_ATTENDANCE,
    );
    const canUpdateOwnEvolution = can(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE);
    const canUpdateAllEvolutions = can(PERMISSIONS.CLINICAL_EVOLUTIONS_UPDATE_ALL);
    const canDeleteOwnEvolution = can(PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE);
    const canViewAgenda = canAny([
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_SHOW_ALL,
    ]);
    const canDeleteAllEvolutions = can(PERMISSIONS.CLINICAL_EVOLUTIONS_DELETE_ALL);
    const [accessGrantsModalOpen, setAccessGrantsModalOpen] = useState(false);

    const evolutionVisibilityScope: ClinicalEvolutionVisibilityScope | null = can(
        PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_ALL,
    )
        ? 'all'
        : can(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW_DEPARTMENT)
          ? 'department'
          : can(PERMISSIONS.CLINICAL_EVOLUTIONS_SHOW)
            ? 'own'
            : null;

    usePrefetchPatientTimeline(
        patientId,
        isValidPatientId && !loadingMyPermissions && isTimelineRoute,
    );
    const {
        data: patient,
        isLoading: loadingDetail,
        isError,
        error,
        refetch,
    } = usePatientDetail(patientId, isValidPatientId && !loadingMyPermissions);
    const {
        data: clinicalProfile,
        isLoading: loadingClinicalProfile,
        isFetching: fetchingClinicalProfile,
        isError: clinicalProfileError,
        refetch: refetchClinicalProfile,
    } = usePatientClinicalProfile(
        patientId,
        isValidPatientId && !loadingMyPermissions && canViewClinical,
    );

    const cachedTimeline = isValidPatientId
        ? queryClient.getQueryData<InfiniteData<CursorPaginatedPatientTimelineResponse>>(
              patientKeys.timeline(patientId!, { limit: PATIENT_TIMELINE_DEFAULT_LIMIT }),
          )
        : undefined;
    const hasTimelineClinicalViaGrant =
        !canViewClinical && Boolean(cachedTimeline?.pages[0]?.meta.canViewClinical);

    if (loadingMyPermissions || (isValidPatientId && loadingDetail)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando prontuário do paciente...</span>
            </div>
        );
    }

    if (!isValidPatientId || isError || !patient) {
        const status = getApiErrorStatus(error);
        const isNotFound = !isValidPatientId || status === 404;
        const isForbidden = status === 403;
        return (
            <EmptyState
                icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                title={
                    isNotFound
                        ? 'Paciente não encontrado'
                        : isForbidden
                          ? 'Acesso restrito'
                          : 'Não foi possível carregar o prontuário'
                }
                description={
                    !isValidPatientId
                        ? 'O identificador de paciente informado na URL não é válido.'
                        : getApiErrorMessage(
                              error,
                              'O cadastro solicitado não está disponível ou foi removido.',
                          )
                }
                action={
                    <div className="flex items-center gap-2">
                        {!isNotFound && !isForbidden && (
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        )}
                        <Link
                            to={APP_ROUTES.patients}
                            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                        >
                            Voltar para Pacientes
                        </Link>
                    </div>
                }
            />
        );
    }

    const displayName = getPatientDisplayName(patient);
    const hasSocialName = Boolean(patient.socialName?.trim());
    const age = calculateAge(patient.birthDate, referenceDate);
    const isMinor = isPatientMinor(patient.birthDate, referenceDate);
    const isBirthday = isBirthdayToday(patient.birthDate, referenceDate);
    const requiresGuardian = isMinor || patient.isIncapable;
    const guardianPhoneForContact = requiresGuardian
        ? patient.legalGuardianPhone?.trim() || null
        : null;
    const whatsappContactPhone = guardianPhoneForContact ?? patient.phone;
    const whatsappUrl = buildPatientWhatsAppUrl(whatsappContactPhone);
    const isConvenio = patient.coverageType === 'convenio';
    const knownBloodType =
        clinicalProfile?.bloodType && clinicalProfile.bloodType !== 'unknown'
            ? clinicalProfile.bloodType
            : null;

    const tabs = [
        {
            to: buildRoute('patientRecord', { patientId: patient.id }),
            label: 'Timeline',
            icon: Clock,
            end: true,
        },
        ...(canViewEvolutions ||
        canCreateEvolution ||
        canManageEvolutionGrants ||
        hasTimelineClinicalViaGrant
            ? [
                  {
                      to: buildRoute('patientRecordEvolutions', { patientId: patient.id }),
                      label: 'Evoluções',
                      icon: ClipboardPlus,
                      end: true,
                  },
              ]
            : []),
        ...(canViewBudgets
            ? [
                  {
                      to: buildRoute('patientRecordBudgets', { patientId: patient.id }),
                      label: 'Orçamentos',
                      icon: ReceiptText,
                      end: false,
                  },
              ]
            : []),
    ] as const;

    const outletContext: PatientRecordOutletContext = {
        patient,
        canUpdate,
        canViewClinical,
        canUpdateClinical,
        canViewEvolutions,
        canCreateEvolution,
        canCreateEvolutionOutsideAttendance,
        canUpdateOwnEvolution,
        canUpdateAllEvolutions,
        canDeleteOwnEvolution,
        canDeleteAllEvolutions,
        canManageEvolutionGrants,
        canReadPatientsList: true,
        evolutionVisibilityScope,
    };

    return (
        <div className="space-y-6">
            <div>
                <Link
                    to={APP_ROUTES.patients}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Pacientes</span>
                </Link>
            </div>
            <section
                aria-label="Resumo do paciente"
                className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="p-4 sm:p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
                            <div className="shrink-0 rounded-full ring-2 ring-slate-100 dark:ring-slate-800">
                                {canUpdate ? (
                                    <AvatarUploadControl
                                        name={displayName}
                                        avatarUrl={patient.avatarUrl}
                                        purpose="patient_avatar"
                                        size="xl"
                                        variant="minimal"
                                        onUploadComplete={async (uploadId) => {
                                            const updated =
                                                await updatePatientAvatarMutation.mutateAsync({
                                                    id: patient.id,
                                                    uploadId,
                                                });
                                            return updated.avatarUrl;
                                        }}
                                        onRemoveAvatar={async () => {
                                            await removePatientAvatarMutation.mutateAsync(
                                                patient.id,
                                            );
                                        }}
                                    />
                                ) : (
                                    <Avatar
                                        name={displayName}
                                        src={patient.avatarUrl}
                                        size="xl"
                                    />
                                )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-2">
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                                            {displayName}
                                        </h1>
                                        <span
                                            className={cn(
                                                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                                isConvenio
                                                    ? 'border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-200'
                                                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200',
                                            )}
                                        >
                                            {isConvenio ? (
                                                <ShieldCheck
                                                    className="h-3 w-3"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <Wallet className="h-3 w-3" aria-hidden="true" />
                                            )}
                                            <span>
                                                {isConvenio
                                                    ? patient.insuranceName || 'Convênio'
                                                    : 'Particular'}
                                            </span>
                                        </span>
                                        {canViewClinical && knownBloodType && (
                                            <span
                                                title="Tipo sanguíneo registrado no perfil clínico"
                                                className="inline-flex items-center gap-1 rounded-full border border-rose-200/80 bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-700 whitespace-nowrap dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
                                            >
                                                <Droplet className="h-3 w-3" aria-hidden="true" />
                                                <span>{knownBloodType}</span>
                                            </span>
                                        )}
                                        {isBirthday && (
                                            <span
                                                title={
                                                    age !== null && age > 0
                                                        ? `Completa ${age} ${age === 1 ? 'ano' : 'anos'} hoje`
                                                        : 'Aniversariante hoje'
                                                }
                                                className="inline-flex items-center gap-1 rounded-full border border-pink-200/80 bg-pink-50 px-2.5 py-0.5 text-[11px] font-semibold text-pink-700 whitespace-nowrap dark:border-pink-800/60 dark:bg-pink-950/40 dark:text-pink-200"
                                            >
                                                <Cake className="h-3 w-3" aria-hidden="true" />
                                                <span>Aniversariante hoje</span>
                                            </span>
                                        )}
                                        {canViewClinical &&
                                            !loadingClinicalProfile &&
                                            !clinicalProfileError &&
                                            clinicalProfile &&
                                            clinicalProfile.hasKnownAllergies === false && (
                                                <Link
                                                    to={buildRoute('patientRecordClinicalProfile', {
                                                        patientId: patient.id,
                                                    })}
                                                    title="Abrir perfil clínico"
                                                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap transition-colors hover:bg-emerald-100/70 dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-200 dark:hover:bg-emerald-950/60"
                                                >
                                                    <CheckCircle2
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
                                                    <span>Nega alergias (NKDA)</span>
                                                </Link>
                                            )}
                                        {canViewClinical &&
                                            !loadingClinicalProfile &&
                                            !clinicalProfileError &&
                                            clinicalProfile &&
                                            clinicalProfile.hasKnownAllergies == null && (
                                                <Link
                                                    to={buildRoute('patientRecordClinicalProfile', {
                                                        patientId: patient.id,
                                                    })}
                                                    title="Abrir perfil clínico para registrar alergias"
                                                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 whitespace-nowrap transition-colors hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-brand-500/50 dark:hover:text-brand-300"
                                                >
                                                    <Stethoscope
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
                                                    <span>Alergias não avaliadas</span>
                                                </Link>
                                            )}
                                    </div>
                                    {hasSocialName && (
                                        <p className="hidden sm:block truncate text-xs text-slate-500 dark:text-slate-400">
                                            Nome civil: {patient.fullName}
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowMobileQuickDetails((prev) => !prev)}
                                    aria-expanded={showMobileQuickDetails}
                                    className="inline-flex sm:hidden items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300 cursor-pointer"
                                >
                                    <span>
                                        {showMobileQuickDetails
                                            ? 'Ocultar dados rápidos'
                                            : 'Ver dados rápidos'}
                                    </span>
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 transition-transform',
                                            showMobileQuickDetails && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                </button>
                                <div
                                    className={cn(
                                        'flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300',
                                        showMobileQuickDetails ? 'flex' : 'hidden sm:flex',
                                    )}
                                >
                                    <button
                                        type="button"
                                        onClick={() => void copy(patient.cpf, 'cpf')}
                                        title={isCopied('cpf') ? 'CPF copiado!' : 'Copiar CPF'}
                                        className="group inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 -ml-1.5 font-mono tabular-nums transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                                    >
                                        <IdCard
                                            className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-brand-600 dark:text-slate-500 dark:group-hover:text-brand-400"
                                            aria-hidden="true"
                                        />
                                        <span>CPF {formatCpfDisplay(patient.cpf)}</span>
                                        {isCopied('cpf') ? (
                                            <Check
                                                className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Copy
                                                className="h-3 w-3 text-slate-400 opacity-60 transition-opacity group-hover:opacity-100"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                    <span
                                        aria-hidden="true"
                                        className="hidden text-slate-300 sm:inline dark:text-slate-700"
                                    >
                                        ·
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                                        <User
                                            className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {formatDateBr(patient.birthDate)}
                                            {age !== null
                                                ? ` (${age} ${age === 1 ? 'ano' : 'anos'})`
                                                : ''}{' '}
                                            · {BIOLOGICAL_SEX_LABELS[patient.biologicalSex]}
                                        </span>
                                    </span>
                                    {patient.phone && (
                                        <>
                                            <span
                                                aria-hidden="true"
                                                className="hidden text-slate-300 sm:inline dark:text-slate-700"
                                            >
                                                ·
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => void copy(patient.phone, 'phone')}
                                                title={
                                                    isCopied('phone')
                                                        ? 'Telefone copiado!'
                                                        : 'Copiar telefone'
                                                }
                                                className="group inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono tabular-nums transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                                            >
                                                <Phone
                                                    className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-emerald-600 dark:text-slate-500 dark:group-hover:text-emerald-400"
                                                    aria-hidden="true"
                                                />
                                                <span>{formatPhoneMask(patient.phone)}</span>
                                                {isCopied('phone') ? (
                                                    <Check
                                                        className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Copy
                                                        className="h-3 w-3 text-slate-400 opacity-60 transition-opacity group-hover:opacity-100"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2 self-start lg:self-center">
                            {canManagePatientGrants && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={
                                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setAccessGrantsModalOpen(true)}
                                    className="whitespace-nowrap rounded-lg text-slate-600 dark:text-slate-300"
                                >
                                    Autorizações
                                </Button>
                            )}
                            {whatsappUrl ? (
                                <a
                                    href={whatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={
                                        guardianPhoneForContact
                                            ? 'Abrir conversa com o responsável legal no WhatsApp'
                                            : 'Abrir conversa no WhatsApp'
                                    }
                                    className={buttonVariants({
                                        variant: 'secondary',
                                        size: 'sm',
                                        className:
                                            'whitespace-nowrap rounded-lg text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:border-emerald-900 dark:hover:bg-emerald-950/30',
                                    })}
                                >
                                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>WhatsApp</span>
                                </a>
                            ) : (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled
                                    title={
                                        requiresGuardian
                                            ? 'Paciente e responsável sem telefone cadastrado'
                                            : 'Paciente sem telefone cadastrado'
                                    }
                                    leftIcon={
                                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    className="whitespace-nowrap rounded-lg"
                                >
                                    WhatsApp
                                </Button>
                            )}
                            {canCreateEvolution ? (
                                <Link
                                    to={buildRoute('patientRecordEvolutions', {
                                        patientId: patient.id,
                                    })}
                                    className={buttonVariants({
                                        variant: 'primary',
                                        size: 'sm',
                                        className: 'whitespace-nowrap rounded-lg',
                                    })}
                                >
                                    <ClipboardPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Nova evolução</span>
                                </Link>
                            ) : canViewAgenda ? (
                                <Link
                                    to={APP_ROUTES.appointments}
                                    className={buttonVariants({
                                        variant: 'primary',
                                        size: 'sm',
                                        className: 'whitespace-nowrap rounded-lg',
                                    })}
                                >
                                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Agendar consulta</span>
                                </Link>
                            ) : null}
                        </div>
                    </div>

                    <PatientClinicalAlertsBar
                        patient={patient}
                        isMinor={isMinor}
                        requiresGuardian={requiresGuardian}
                        canViewClinical={canViewClinical}
                        clinicalProfile={clinicalProfile}
                        loadingClinicalProfile={loadingClinicalProfile}
                        fetchingClinicalProfile={fetchingClinicalProfile}
                        clinicalProfileError={clinicalProfileError}
                        onRefetchClinicalProfile={() => void refetchClinicalProfile()}
                    />
                </div>
                <PatientRecordTabsNav
                    patientId={patient.id}
                    tabs={tabs}
                    canViewClinical={canViewClinical}
                    canViewTomographies={canViewTomographies}
                    canViewPatientFiles={canViewPatientFiles}
                    canViewEvolutions={
                        canViewEvolutions ||
                        canCreateEvolution ||
                        canManageEvolutionGrants ||
                        hasTimelineClinicalViaGrant
                    }
                    canViewBudgets={canViewBudgets}
                />
            </section>
            <ErrorBoundary resetKey={location.pathname} fallback={<ErrorPage code="500" />}>
                <Suspense
                    fallback={
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                            <span>Carregando seção...</span>
                        </div>
                    }
                >
                    <motion.div
                        key={location.pathname}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.08, ease: 'easeOut' }}
                    >
                        <Outlet context={outletContext} />
                    </motion.div>
                </Suspense>
            </ErrorBoundary>
            <PatientAccessGrantsModal
                open={accessGrantsModalOpen}
                onClose={() => setAccessGrantsModalOpen(false)}
                fixedPatient={{ id: patient.id, name: displayName }}
            />
        </div>
    );
}

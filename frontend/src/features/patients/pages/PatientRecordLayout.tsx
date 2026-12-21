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
import { AvatarUploadControl } from '@/features/uploads/components/AvatarUploadControl';
import { getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { isValidUuid } from '@/shared/validations/primitives';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    CheckCircle2,
    ChevronDown,
    ClipboardPlus,
    Clock,
    Droplet,
    FileText,
    HeartPulse,
    IdCard,
    KeyRound,
    Loader2,
    Phone,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    Stethoscope,
    User,
    Wallet,
    Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useParams } from 'react-router';
import type {
    ClinicalEvolutionVisibilityScope,
    CursorPaginatedPatientTimelineResponse,
} from '../types';
import {
    BIOLOGICAL_SEX_LABELS,
    calculateAge,
    getGuardianRequirementReason,
    getPatientDisplayName,
    isPatientMinor,
} from '../utils/clinical';
import {
    ALLERGY_SEVERITY_BADGE_CLASSES,
    ALLERGY_SEVERITY_LABELS,
    sortAllergiesBySeverity,
} from '../utils/clinicalProfile';
import { PATIENT_TOOLS_LIST } from '../utils/odontogram';
import { PATIENT_DOCUMENT_TYPE_LIST } from '../utils/patientDocuments';
import type { PatientRecordOutletContext } from './patientRecordContext';

export function PatientRecordLayout() {
    const { patientId } = useParams<{ patientId: string }>();
    const updatePatientAvatarMutation = useUpdatePatientAvatar();
    const removePatientAvatarMutation = useRemovePatientAvatar();
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [referenceDate] = useState(() => new Date());
    const docsDropdownId = useId();
    const toolsDropdownId = useId();
    const docsTriggerRef = useRef<HTMLButtonElement>(null);
    const toolsTriggerRef = useRef<HTMLButtonElement>(null);
    const dropdownMenuRef = useRef<HTMLDivElement>(null);
    const [openDropdown, setOpenDropdown] = useState<'docs' | 'tools' | null>(null);
    const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number }>({
        top: 0,
        left: 0,
    });
    const isValidPatientId = Boolean(patientId && isValidUuid(patientId));
    const isTimelineRoute = Boolean(
        useMatch({ path: APP_ROUTES.patientRecord, end: true }),
    );
    const { isLoading: loadingMyPermissions, can, canAny } = useMyPermissions();
    const canUpdate = can(PERMISSIONS.PATIENTS_UPDATE);
    const canManagePatientGrants = can(PERMISSIONS.PATIENTS_GRANTS_MANAGE);
    const canViewClinical = can(PERMISSIONS.MEDICAL_RECORDS_SHOW);
    const canUpdateClinical = can(PERMISSIONS.MEDICAL_RECORDS_UPDATE);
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

    useEffect(() => {
        if (!openDropdown) return;
        const triggerEl =
            openDropdown === 'docs' ? docsTriggerRef.current : toolsTriggerRef.current;

        const updatePosition = () => {
            const rect = triggerEl?.getBoundingClientRect();
            if (!rect) return;
            const menuWidth = 272;
            const clampedLeft = Math.max(
                12,
                Math.min(rect.left, window.innerWidth - menuWidth - 12),
            );
            setDropdownPos({
                top: rect.bottom + 6,
                left: clampedLeft,
            });
        };

        updatePosition();

        const handleMouseDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (triggerEl?.contains(target) || dropdownMenuRef.current?.contains(target)) {
                return;
            }
            setOpenDropdown(null);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpenDropdown(null);
                triggerEl?.focus();
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [openDropdown]);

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
    const requiresGuardian = isMinor || patient.isIncapable;
    const isConvenio = patient.coverageType === 'convenio';
    const sortedAllergies = clinicalProfile?.allergies
        ? sortAllergiesBySeverity(clinicalProfile.allergies)
        : [];
    const hasSevereAllergy = sortedAllergies.some((item) => item.severity === 'severe');
    const knownBloodType =
        clinicalProfile?.bloodType && clinicalProfile.bloodType !== 'unknown'
            ? clinicalProfile.bloodType
            : null;
    const clinicalAlertsText = clinicalProfile?.clinicalAlerts?.trim() || null;

    const tabs = [
        {
            to: buildRoute('patientRecord', { patientId: patient.id }),
            label: 'Timeline',
            icon: Clock,
            end: true,
        },
        {
            to: buildRoute('patientRecordRegistration', { patientId: patient.id }),
            label: 'Dados cadastrais',
            icon: IdCard,
            end: true,
        },
        ...(canViewClinical
            ? [
                  {
                      to: buildRoute('patientRecordClinicalProfile', { patientId: patient.id }),
                      label: 'Perfil clínico',
                      icon: Stethoscope,
                      end: true,
                  },
              ]
            : []),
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
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-4 min-w-0">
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
                                        await removePatientAvatarMutation.mutateAsync(patient.id);
                                    }}
                                />
                            ) : (
                                <Avatar name={displayName} src={patient.avatarUrl} size="xl" />
                            )}
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                    <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                                        {displayName}
                                    </h1>
                                    <span
                                        className={cn(
                                            'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                            isConvenio
                                                ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                        )}
                                    >
                                        {isConvenio ? (
                                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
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
                                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200 whitespace-nowrap"
                                        >
                                            <Droplet className="h-3 w-3" aria-hidden="true" />
                                            <span>{knownBloodType}</span>
                                        </span>
                                    )}
                                </div>
                                {hasSocialName && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        Nome civil: {patient.fullName}
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600 dark:text-slate-300">
                                    <span className="font-mono tabular-nums">
                                        CPF {formatCpfDisplay(patient.cpf)}
                                    </span>
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                        <User
                                            className="h-3.5 w-3.5 text-slate-400"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {age !== null
                                                ? `${age} ${age === 1 ? 'ano' : 'anos'}`
                                                : 'Idade não calculada'}{' '}
                                            ({formatDateBr(patient.birthDate)}) ·{' '}
                                            {BIOLOGICAL_SEX_LABELS[patient.biologicalSex]}
                                        </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                        <Phone
                                            className="h-3.5 w-3.5 text-slate-400"
                                            aria-hidden="true"
                                        />
                                        <span>{formatPhoneMask(patient.phone)}</span>
                                    </span>
                                </div>
                            </div>
                        </div>
                        {canManagePatientGrants && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => setAccessGrantsModalOpen(true)}
                                className="self-start shrink-0"
                            >
                                Autorizações de acesso
                            </Button>
                        )}
                    </div>
                    {requiresGuardian && (
                        <div
                            role="status"
                            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                        >
                            <ShieldAlert
                                className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                                aria-hidden="true"
                            />
                            <p>
                                <strong className="font-semibold">
                                    Acompanhamento com responsável legal:
                                </strong>{' '}
                                {getGuardianRequirementReason(isMinor, patient.isIncapable)}
                                {patient.legalGuardianName
                                    ? ` · Responsável: ${patient.legalGuardianName}${patient.legalGuardianRelationship ? ` (${patient.legalGuardianRelationship})` : ''}${patient.legalGuardianPhone ? ` · ${formatPhoneMask(patient.legalGuardianPhone)}` : ''}.`
                                    : '.'}
                            </p>
                        </div>
                    )}
                    {canViewClinical && (
                        <div className="space-y-2.5">
                            {loadingClinicalProfile ? (
                                <div
                                    role="status"
                                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
                                >
                                    <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>Carregando alergias e alertas clínicos...</span>
                                </div>
                            ) : clinicalProfileError || !clinicalProfile ? (
                                <div
                                    role="alert"
                                    className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-red-300 bg-red-50/90 px-3.5 py-2.5 text-xs text-red-950 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-100"
                                >
                                    <div className="flex items-start gap-2">
                                        <AlertTriangle
                                            className="h-4 w-4 shrink-0 mt-0.5 text-red-700 dark:text-red-400"
                                            aria-hidden="true"
                                        />
                                        <p>
                                            <strong className="font-semibold">
                                                Atenção — alertas clínicos indisponíveis:
                                            </strong>{' '}
                                            Não foi possível carregar alergias e alertas críticos do
                                            paciente. Confirme diretamente antes de prescrever ou
                                            administrar medicações.
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        loading={fetchingClinicalProfile}
                                        onClick={() => void refetchClinicalProfile()}
                                        leftIcon={
                                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        className="self-start sm:self-auto shrink-0"
                                    >
                                        Tentar novamente
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    {clinicalProfile.hasKnownAllergies === true &&
                                    sortedAllergies.length > 0 ? (
                                        <div
                                            role="alert"
                                            className={cn(
                                                'flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
                                                hasSevereAllergy
                                                    ? 'border-red-300 bg-red-50/90 text-red-950 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-100'
                                                    : 'border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100',
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 font-semibold">
                                                    <AlertTriangle
                                                        className={cn(
                                                            'h-4 w-4 shrink-0',
                                                            hasSevereAllergy
                                                                ? 'text-red-700 dark:text-red-400'
                                                                : 'text-amber-700 dark:text-amber-400',
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                    <span>
                                                        Alergias conhecidas (
                                                        {sortedAllergies.length})
                                                    </span>
                                                </span>
                                                <Link
                                                    to={buildRoute('patientRecordClinicalProfile', { patientId: patient.id })}
                                                    className="text-[11px] font-semibold underline underline-offset-2 opacity-80 hover:opacity-100"
                                                >
                                                    Ver detalhes
                                                </Link>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {sortedAllergies
                                                    .slice(0, 5)
                                                    .map((allergy, index) => (
                                                        <span
                                                            key={`${allergy.substance}-${index}`}
                                                            className={cn(
                                                                'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                                                                ALLERGY_SEVERITY_BADGE_CLASSES[
                                                                    allergy.severity
                                                                ],
                                                            )}
                                                        >
                                                            <span className="font-semibold">
                                                                {allergy.substance}
                                                            </span>
                                                            <span className="opacity-75">
                                                                ·{' '}
                                                                {
                                                                    ALLERGY_SEVERITY_LABELS[
                                                                        allergy.severity
                                                                    ]
                                                                }
                                                            </span>
                                                        </span>
                                                    ))}
                                                {sortedAllergies.length > 5 && (
                                                    <span className="inline-flex items-center rounded-md bg-white/70 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-900/60">
                                                        +{sortedAllergies.length - 5} mais
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    ) : clinicalProfile.hasKnownAllergies === false ? (
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                                                <CheckCircle2
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                <span>Nega alergias conhecidas (NKDA)</span>
                                            </span>
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <Link
                                                to={buildRoute('patientRecordClinicalProfile', { patientId: patient.id })}
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-600 hover:border-brand-300 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-brand-500/60 dark:hover:text-brand-300 transition-colors"
                                            >
                                                <Stethoscope
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                <span>
                                                    Alergias ainda não avaliadas — abrir perfil
                                                    clínico
                                                </span>
                                            </Link>
                                        </div>
                                    )}
                                    {clinicalAlertsText && (
                                        <div
                                            role="alert"
                                            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/35 dark:text-rose-100"
                                        >
                                            <AlertTriangle
                                                className="h-4 w-4 shrink-0 mt-0.5 text-rose-700 dark:text-rose-400"
                                                aria-hidden="true"
                                            />
                                            <p>
                                                <strong className="font-semibold">
                                                    Alerta clínico:
                                                </strong>{' '}
                                                {clinicalAlertsText}
                                            </p>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </div>
                <nav
                    aria-label="Seções do prontuário"
                    className="flex gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50/70 px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950/40"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    cn(
                                        'relative inline-flex min-h-12 items-center gap-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                                        isActive
                                            ? 'text-brand-700 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                    )
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        <span>{tab.label}</span>
                                        {isActive && (
                                            <span
                                                aria-hidden="true"
                                                className="absolute right-0 bottom-0 left-0 h-0.5 bg-brand-700 dark:bg-brand-400"
                                            />
                                        )}
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                    {canViewClinical &&
                        (() => {
                            const docsBase = buildRoute('patientRecordDocumentsBase', { patientId: patient.id });
                            const isDocsActive = location.pathname.startsWith(docsBase);
                            const activeDocItem = PATIENT_DOCUMENT_TYPE_LIST.find(
                                (item) => location.pathname === `${docsBase}/${item.slug}`,
                            );
                            const isDocsOpen = openDropdown === 'docs';
                            return (
                                <button
                                    ref={docsTriggerRef}
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isDocsOpen}
                                    aria-controls={isDocsOpen ? docsDropdownId : undefined}
                                    onClick={() =>
                                        setOpenDropdown((prev) => (prev === 'docs' ? null : 'docs'))
                                    }
                                    className={cn(
                                        'relative inline-flex min-h-12 items-center gap-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                                        isDocsActive
                                            ? 'text-brand-700 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                    )}
                                >
                                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Documentos</span>
                                    {activeDocItem && (
                                        <span className="rounded-md bg-brand-100/80 px-1.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-500/25 dark:text-brand-200">
                                            {activeDocItem.navLabel}
                                        </span>
                                    )}
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                            isDocsOpen && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                    {isDocsActive && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute right-0 bottom-0 left-0 h-0.5 bg-brand-700 dark:bg-brand-400"
                                        />
                                    )}
                                </button>
                            );
                        })()}
                    {canViewClinical &&
                        (() => {
                            const toolsBase = buildRoute('patientRecordToolsBase', { patientId: patient.id });
                            const isToolsActive = location.pathname.startsWith(toolsBase);
                            const activeToolItem = PATIENT_TOOLS_LIST.find(
                                (item) =>
                                    location.pathname ===
                                        buildRoute('patientRecordTools', { patientId: patient.id, toolSlug: item.slug }) ||
                                    (item.slug === PATIENT_TOOLS_LIST[0].slug &&
                                        location.pathname === toolsBase),
                            );
                            const isToolsOpen = openDropdown === 'tools';
                            return (
                                <button
                                    ref={toolsTriggerRef}
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isToolsOpen}
                                    aria-controls={isToolsOpen ? toolsDropdownId : undefined}
                                    onClick={() =>
                                        setOpenDropdown((prev) =>
                                            prev === 'tools' ? null : 'tools',
                                        )
                                    }
                                    className={cn(
                                        'relative inline-flex min-h-12 items-center gap-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                                        isToolsActive
                                            ? 'text-brand-700 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                    )}
                                >
                                    <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Ferramentas</span>
                                    {activeToolItem && (
                                        <span className="rounded-md bg-brand-100/80 px-1.5 py-0.5 text-[11px] font-semibold text-brand-800 dark:bg-brand-500/25 dark:text-brand-200">
                                            {activeToolItem.label}
                                        </span>
                                    )}
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                            isToolsOpen && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                    {isToolsActive && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute right-0 bottom-0 left-0 h-0.5 bg-brand-700 dark:bg-brand-400"
                                        />
                                    )}
                                </button>
                            );
                        })()}
                </nav>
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
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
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
            {openDropdown === 'docs' &&
                canViewClinical &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={docsDropdownId}
                        role="menu"
                        aria-label="Documentos do prontuário"
                        style={{ top: `${dropdownPos.top}px`, left: `${dropdownPos.left}px` }}
                        className="fixed z-50 w-66 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {PATIENT_DOCUMENT_TYPE_LIST.map((item) => {
                            const targetPath = buildRoute('patientRecordDocuments', { patientId: patient.id, documentSlug: item.slug });
                            const active =
                                location.pathname === targetPath ||
                                (item.slug === PATIENT_DOCUMENT_TYPE_LIST[0].slug &&
                                    location.pathname ===
                                        buildRoute('patientRecordDocumentsBase', { patientId: patient.id }));
                            return (
                                <button
                                    key={item.type}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenDropdown(null);
                                        void navigate(targetPath);
                                    }}
                                    className={cn(
                                        'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200'
                                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                        <FileText
                                            className="h-3.5 w-3.5 shrink-0 opacity-75"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">{item.navLabel}</span>
                                    </span>
                                    {active && (
                                        <Check
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>,
                    document.body,
                )}
            {openDropdown === 'tools' &&
                canViewClinical &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={toolsDropdownId}
                        role="menu"
                        aria-label="Ferramentas clínicas do prontuário"
                        style={{ top: `${dropdownPos.top}px`, left: `${dropdownPos.left}px` }}
                        className="fixed z-50 w-70 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {PATIENT_TOOLS_LIST.map((tool) => {
                            const targetPath = buildRoute('patientRecordTools', { patientId: patient.id, toolSlug: tool.slug });
                            const active =
                                location.pathname === targetPath ||
                                (tool.slug === PATIENT_TOOLS_LIST[0].slug &&
                                    location.pathname ===
                                        buildRoute('patientRecordToolsBase', { patientId: patient.id }));
                            return (
                                <button
                                    key={tool.id}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenDropdown(null);
                                        void navigate(targetPath);
                                    }}
                                    className={cn(
                                        'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? 'bg-brand-50 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200'
                                            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                        <Wrench
                                            className="h-3.5 w-3.5 shrink-0 opacity-75"
                                            aria-hidden="true"
                                        />
                                        <span className="min-w-0">
                                            <span className="block truncate">{tool.label}</span>
                                            <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                                                {tool.area}
                                            </span>
                                        </span>
                                    </span>
                                    {active && (
                                        <Check
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>,
                    document.body,
                )}
        </div>
    );
}

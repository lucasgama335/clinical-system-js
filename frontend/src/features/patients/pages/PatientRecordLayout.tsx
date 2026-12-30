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
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask, normalizeDigits } from '@/shared/utils/masks';
import { isValidUuid } from '@/shared/validations/primitives';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
    AlertTriangle,
    ArrowLeft,
    Cake,
    CalendarDays,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ClipboardPlus,
    Clock,
    Copy,
    Droplet,
    FileText,
    FolderOpen,
    HeartPulse,
    IdCard,
    KeyRound,
    Loader2,
    MessageCircle,
    Phone,
    ReceiptText,
    RefreshCw,
    ScanLine,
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
    isBirthdayToday,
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

const RECORD_TAB_BASE_CLASS =
    'relative inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-all whitespace-nowrap shrink-0';
const RECORD_TAB_ACTIVE_CLASS =
    'bg-white text-brand-700 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-brand-300 dark:ring-slate-700';
const RECORD_TAB_INACTIVE_CLASS =
    'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white';

const DROPDOWN_MENU_WIDTH = 272;

interface OpenPatientRecordDropdown {
    type: 'docs_exams' | 'tools' | 'record_info';
    top: number;
    left: number;
}

function buildPatientWhatsAppUrl(phone: string | null | undefined): string | null {
    const digits = normalizeDigits(phone ?? '');
    if (!digits) return null;
    // Números brasileiros podem vir com ou sem o código do país (55).
    const withCountryCode = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
    if (withCountryCode.length < 12 || withCountryCode.length > 13) return null;
    return `https://wa.me/${withCountryCode}`;
}

function getDropdownPosition(triggerEl: HTMLButtonElement | null): {
    top: number;
    left: number;
} {
    const rect = triggerEl?.getBoundingClientRect();
    if (!rect) return { top: 0, left: 12 };
    return {
        top: rect.bottom + 6,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - DROPDOWN_MENU_WIDTH - 12)),
    };
}

export function PatientRecordLayout() {
    const { patientId } = useParams<{ patientId: string }>();
    const updatePatientAvatarMutation = useUpdatePatientAvatar();
    const removePatientAvatarMutation = useRemovePatientAvatar();
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { isCopied, copy } = useCopyToClipboard();
    const [referenceDate] = useState(() => new Date());
    const docsDropdownId = useId();
    const toolsDropdownId = useId();
    const infoDropdownId = useId();
    const docsTriggerRef = useRef<HTMLButtonElement>(null);
    const toolsTriggerRef = useRef<HTMLButtonElement>(null);
    const infoTriggerRef = useRef<HTMLButtonElement>(null);
    const dropdownMenuRef = useRef<HTMLDivElement>(null);
    const tabsNavRef = useRef<HTMLElement>(null);
    const [tabsScrollState, setTabsScrollState] = useState({
        canScrollLeft: false,
        canScrollRight: false,
    });
    const [openDropdown, setOpenDropdown] = useState<OpenPatientRecordDropdown | null>(null);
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

    const toggleDropdown = (type: OpenPatientRecordDropdown['type']) => {
        setOpenDropdown((prev) => {
            if (prev?.type === type) return null;
            const triggerEl =
                type === 'docs_exams'
                    ? docsTriggerRef.current
                    : type === 'tools'
                      ? toolsTriggerRef.current
                      : infoTriggerRef.current;
            return { type, ...getDropdownPosition(triggerEl) };
        });
    };

    const activeDropdownType = openDropdown?.type ?? null;

    useEffect(() => {
        if (!activeDropdownType) return;
        const triggerEl =
            activeDropdownType === 'docs_exams'
                ? docsTriggerRef.current
                : activeDropdownType === 'tools'
                  ? toolsTriggerRef.current
                  : infoTriggerRef.current;

        const updatePosition = () => {
            setOpenDropdown((prev) => {
                if (!prev || prev.type !== activeDropdownType) return prev;
                const nextPosition = getDropdownPosition(triggerEl);
                if (prev.top === nextPosition.top && prev.left === nextPosition.left) {
                    return prev;
                }
                return { ...prev, ...nextPosition };
            });
        };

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
    }, [activeDropdownType]);

    const scrollTabs = (direction: 'left' | 'right') => {
        tabsNavRef.current?.scrollBy({
            left: direction === 'left' ? -220 : 220,
            behavior: 'smooth',
        });
    };

    useEffect(() => {
        const navEl = tabsNavRef.current;
        if (!navEl) return;

        const updateScrollState = () => {
            const canScrollLeft = navEl.scrollLeft > 2;
            const canScrollRight = navEl.scrollLeft + navEl.clientWidth < navEl.scrollWidth - 2;
            setTabsScrollState((prev) =>
                prev.canScrollLeft === canScrollLeft && prev.canScrollRight === canScrollRight
                    ? prev
                    : { canScrollLeft, canScrollRight },
            );
        };

        updateScrollState();
        navEl.addEventListener('scroll', updateScrollState, { passive: true });
        window.addEventListener('resize', updateScrollState);

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(updateScrollState);
            resizeObserver.observe(navEl);
        }

        return () => {
            navEl.removeEventListener('scroll', updateScrollState);
            window.removeEventListener('resize', updateScrollState);
            resizeObserver?.disconnect();
        };
    }, [
        patient?.id,
        location.pathname,
        canViewClinical,
        canViewEvolutions,
        canViewTomographies,
        canViewPatientFiles,
        canViewBudgets,
    ]);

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

                    {(requiresGuardian ||
                        (canViewClinical &&
                            (loadingClinicalProfile ||
                                clinicalProfileError ||
                                !clinicalProfile ||
                                (clinicalProfile.hasKnownAllergies === true &&
                                    sortedAllergies.length > 0) ||
                                Boolean(clinicalAlertsText)))) && (
                        <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
                            {requiresGuardian && (
                                <div
                                    role="status"
                                    className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100"
                                >
                                    <ShieldAlert
                                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                                        aria-hidden="true"
                                    />
                                    <p className="leading-relaxed">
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
                            {canViewClinical && loadingClinicalProfile && (
                                <div
                                    role="status"
                                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400"
                                >
                                    <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>Carregando alergias e alertas clínicos...</span>
                                </div>
                            )}
                            {canViewClinical &&
                                !loadingClinicalProfile &&
                                (clinicalProfileError || !clinicalProfile) && (
                                    <div
                                        role="alert"
                                        className="flex flex-col gap-2.5 rounded-xl border border-red-200/90 bg-red-50/85 px-3.5 py-2.5 text-xs text-red-950 sm:flex-row sm:items-center sm:justify-between dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100"
                                    >
                                        <div className="flex items-start gap-2.5">
                                            <AlertTriangle
                                                className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                                                aria-hidden="true"
                                            />
                                            <p className="leading-relaxed">
                                                <strong className="font-semibold">
                                                    Alertas clínicos indisponíveis:
                                                </strong>{' '}
                                                não foi possível carregar alergias e alertas.
                                                Confirme diretamente antes de prescrever ou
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
                                                <RefreshCw
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                            className="shrink-0 self-start sm:self-center"
                                        >
                                            Tentar novamente
                                        </Button>
                                    </div>
                                )}
                            {canViewClinical &&
                                !loadingClinicalProfile &&
                                !clinicalProfileError &&
                                clinicalProfile &&
                                clinicalProfile.hasKnownAllergies === true &&
                                sortedAllergies.length > 0 && (
                                    <div
                                        role="alert"
                                        className={cn(
                                            'flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between',
                                            hasSevereAllergy
                                                ? 'border-red-200/90 bg-red-50/85 text-red-950 dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100'
                                                : 'border-amber-200/90 bg-amber-50/80 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/25 dark:text-amber-100',
                                        )}
                                    >
                                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                                            <AlertTriangle
                                                className={cn(
                                                    'h-4 w-4 shrink-0',
                                                    hasSevereAllergy
                                                        ? 'text-red-600 dark:text-red-400'
                                                        : 'text-amber-600 dark:text-amber-400',
                                                )}
                                                aria-hidden="true"
                                            />
                                            <span className="font-semibold">
                                                Alergias ({sortedAllergies.length}):
                                            </span>
                                            {sortedAllergies.slice(0, 6).map((allergy, index) => (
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
                                                        · {ALLERGY_SEVERITY_LABELS[allergy.severity]}
                                                    </span>
                                                </span>
                                            ))}
                                            {sortedAllergies.length > 6 && (
                                                <span className="inline-flex items-center rounded-md bg-white/70 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-900/60">
                                                    +{sortedAllergies.length - 6} mais
                                                </span>
                                            )}
                                        </div>
                                        <Link
                                            to={buildRoute('patientRecordClinicalProfile', {
                                                patientId: patient.id,
                                            })}
                                            className="shrink-0 self-start text-[11px] font-semibold underline-offset-2 hover:underline sm:self-center"
                                        >
                                            Ver detalhes
                                        </Link>
                                    </div>
                                )}
                            {canViewClinical &&
                                !loadingClinicalProfile &&
                                !clinicalProfileError &&
                                clinicalProfile &&
                                clinicalAlertsText && (
                                    <div
                                        role="alert"
                                        className="flex items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-100"
                                    >
                                        <AlertTriangle
                                            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
                                            aria-hidden="true"
                                        />
                                        <p className="leading-relaxed">
                                            <strong className="font-semibold">
                                                Alerta clínico:
                                            </strong>{' '}
                                            {clinicalAlertsText}
                                        </p>
                                    </div>
                                )}
                        </div>
                    )}
                </div>
                <div className="relative border-t border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40">
                    {tabsScrollState.canScrollLeft && (
                        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center bg-linear-to-r from-slate-50 via-slate-50/90 to-transparent pl-1.5 pr-5 dark:from-slate-950 dark:via-slate-950/90">
                            <button
                                type="button"
                                aria-label="Rolar abas para a esquerda"
                                onClick={() => scrollTabs('left')}
                                className="pointer-events-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    <nav
                        ref={tabsNavRef}
                        aria-label="Seções do prontuário"
                        className="sidebar-scroll flex gap-1 overflow-x-auto px-3 py-2 sm:px-4"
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
                                        RECORD_TAB_BASE_CLASS,
                                        isActive
                                            ? RECORD_TAB_ACTIVE_CLASS
                                            : RECORD_TAB_INACTIVE_CLASS,
                                    )
                                }
                            >
                                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{tab.label}</span>
                            </NavLink>
                        );
                    })}
                    {(canViewClinical || canViewTomographies || canViewPatientFiles) &&
                        (() => {
                            const docsBase = buildRoute('patientRecordDocumentsBase', {
                                patientId: patient.id,
                            });
                            const tomographiesBase = buildRoute('patientRecordTomographies', {
                                patientId: patient.id,
                            });
                            const filesBase = buildRoute('patientRecordFiles', {
                                patientId: patient.id,
                            });
                            const isDocsActive =
                                (canViewClinical && location.pathname.startsWith(docsBase)) ||
                                (canViewTomographies &&
                                    location.pathname.startsWith(tomographiesBase)) ||
                                (canViewPatientFiles && location.pathname.startsWith(filesBase));
                            const activeDocItem = canViewClinical
                                ? PATIENT_DOCUMENT_TYPE_LIST.find(
                                      (item) => location.pathname === `${docsBase}/${item.slug}`,
                                  )
                                : undefined;
                            const activeBadgeLabel = activeDocItem
                                ? activeDocItem.navLabel
                                : canViewTomographies &&
                                    location.pathname.startsWith(tomographiesBase)
                                  ? 'Tomografias'
                                  : canViewPatientFiles && location.pathname.startsWith(filesBase)
                                    ? 'Arquivos'
                                    : null;
                            const isDocsOpen = openDropdown?.type === 'docs_exams';
                            return (
                                <button
                                    ref={docsTriggerRef}
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isDocsOpen}
                                    aria-controls={isDocsOpen ? docsDropdownId : undefined}
                                    onClick={() => toggleDropdown('docs_exams')}
                                    className={cn(
                                        RECORD_TAB_BASE_CLASS,
                                        'cursor-pointer',
                                        isDocsActive
                                            ? RECORD_TAB_ACTIVE_CLASS
                                            : RECORD_TAB_INACTIVE_CLASS,
                                    )}
                                >
                                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Documentos &amp; Exames</span>
                                    {activeBadgeLabel && (
                                        <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
                                            {activeBadgeLabel}
                                        </span>
                                    )}
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                            isDocsOpen && 'rotate-180',
                                        )}
                                        aria-hidden="true"
                                    />
                                </button>
                            );
                        })()}
                    {canViewClinical &&
                        (() => {
                            const toolsBase = buildRoute('patientRecordToolsBase', {
                                patientId: patient.id,
                            });
                            const isToolsActive = location.pathname.startsWith(toolsBase);
                            const activeToolItem = PATIENT_TOOLS_LIST.find(
                                (item) =>
                                    location.pathname ===
                                        buildRoute('patientRecordTools', {
                                            patientId: patient.id,
                                            toolSlug: item.slug,
                                        }) ||
                                    (item.slug === PATIENT_TOOLS_LIST[0].slug &&
                                        location.pathname === toolsBase),
                            );
                            const isToolsOpen = openDropdown?.type === 'tools';
                            return (
                                <button
                                    ref={toolsTriggerRef}
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isToolsOpen}
                                    aria-controls={isToolsOpen ? toolsDropdownId : undefined}
                                    onClick={() => toggleDropdown('tools')}
                                    className={cn(
                                        RECORD_TAB_BASE_CLASS,
                                        'cursor-pointer',
                                        isToolsActive
                                            ? RECORD_TAB_ACTIVE_CLASS
                                            : RECORD_TAB_INACTIVE_CLASS,
                                    )}
                                >
                                    <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Ferramentas</span>
                                    {activeToolItem && (
                                        <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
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
                                </button>
                            );
                        })()}
                    {(() => {
                        const registrationPath = buildRoute('patientRecordRegistration', {
                            patientId: patient.id,
                        });
                        const clinicalProfilePath = buildRoute('patientRecordClinicalProfile', {
                            patientId: patient.id,
                        });
                        const isRegistrationActive = location.pathname === registrationPath;
                        const isClinicalProfileActive =
                            canViewClinical && location.pathname === clinicalProfilePath;
                        const isInfoActive = isRegistrationActive || isClinicalProfileActive;
                        const isInfoOpen = openDropdown?.type === 'record_info';
                        return (
                            <button
                                ref={infoTriggerRef}
                                type="button"
                                aria-haspopup="menu"
                                aria-expanded={isInfoOpen}
                                aria-controls={isInfoOpen ? infoDropdownId : undefined}
                                onClick={() => toggleDropdown('record_info')}
                                className={cn(
                                    RECORD_TAB_BASE_CLASS,
                                    'cursor-pointer sm:ml-auto',
                                    isInfoActive
                                        ? RECORD_TAB_ACTIVE_CLASS
                                        : RECORD_TAB_INACTIVE_CLASS,
                                )}
                            >
                                <IdCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Cadastro</span>
                                {isInfoActive && (
                                    <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
                                        {isRegistrationActive ? 'Dados' : 'Perfil'}
                                    </span>
                                )}
                                <ChevronDown
                                    className={cn(
                                        'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
                                        isInfoOpen && 'rotate-180',
                                    )}
                                    aria-hidden="true"
                                />
                            </button>
                        );
                    })()}
                    </nav>
                    {tabsScrollState.canScrollRight && (
                        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center bg-linear-to-l from-slate-50 via-slate-50/90 to-transparent pl-5 pr-1.5 dark:from-slate-950 dark:via-slate-950/90">
                            <button
                                type="button"
                                aria-label="Rolar abas para a direita"
                                onClick={() => scrollTabs('right')}
                                className="pointer-events-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                    )}
                </div>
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
            {openDropdown?.type === 'docs_exams' &&
                (canViewClinical || canViewTomographies || canViewPatientFiles) &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={docsDropdownId}
                        role="menu"
                        aria-label="Documentos e exames do prontuário"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-66 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {canViewClinical &&
                            PATIENT_DOCUMENT_TYPE_LIST.map((item) => {
                                const targetPath = buildRoute('patientRecordDocuments', {
                                    patientId: patient.id,
                                    documentSlug: item.slug,
                                });
                                const active =
                                    location.pathname === targetPath ||
                                    (item.slug === PATIENT_DOCUMENT_TYPE_LIST[0].slug &&
                                        location.pathname ===
                                            buildRoute('patientRecordDocumentsBase', {
                                                patientId: patient.id,
                                            }));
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
                        {canViewClinical && (canViewTomographies || canViewPatientFiles) && (
                            <div
                                aria-hidden="true"
                                className="my-1 border-t border-slate-100 dark:border-slate-800"
                            />
                        )}
                        {canViewTomographies &&
                            (() => {
                                const targetPath = buildRoute('patientRecordTomographies', {
                                    patientId: patient.id,
                                });
                                const active = location.pathname.startsWith(targetPath);
                                return (
                                    <button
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
                                            <ScanLine
                                                className="h-3.5 w-3.5 shrink-0 opacity-75"
                                                aria-hidden="true"
                                            />
                                            <span className="truncate">Tomografias</span>
                                        </span>
                                        {active && (
                                            <Check
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                );
                            })()}
                        {canViewPatientFiles &&
                            (() => {
                                const targetPath = buildRoute('patientRecordFiles', {
                                    patientId: patient.id,
                                });
                                const active = location.pathname.startsWith(targetPath);
                                return (
                                    <button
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
                                            <FolderOpen
                                                className="h-3.5 w-3.5 shrink-0 opacity-75"
                                                aria-hidden="true"
                                            />
                                            <span className="truncate">Arquivos</span>
                                        </span>
                                        {active && (
                                            <Check
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                );
                            })()}
                    </div>,
                    document.body,
                )}
            {openDropdown?.type === 'record_info' &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={infoDropdownId}
                        role="menu"
                        aria-label="Cadastro e perfil clínico"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {(() => {
                            const targetPath = buildRoute('patientRecordRegistration', {
                                patientId: patient.id,
                            });
                            const active = location.pathname === targetPath;
                            return (
                                <button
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
                                        <IdCard
                                            className="h-3.5 w-3.5 shrink-0 opacity-75"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">Dados cadastrais</span>
                                    </span>
                                    {active && (
                                        <Check
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                </button>
                            );
                        })()}
                        {canViewClinical &&
                            (() => {
                                const targetPath = buildRoute('patientRecordClinicalProfile', {
                                    patientId: patient.id,
                                });
                                const active = location.pathname === targetPath;
                                return (
                                    <button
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
                                            <Stethoscope
                                                className="h-3.5 w-3.5 shrink-0 opacity-75"
                                                aria-hidden="true"
                                            />
                                            <span className="truncate">Perfil clínico</span>
                                        </span>
                                        {active && (
                                            <Check
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                );
                            })()}
                    </div>,
                    document.body,
                )}
            {openDropdown?.type === 'tools' &&
                canViewClinical &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={toolsDropdownId}
                        role="menu"
                        aria-label="Ferramentas clínicas do prontuário"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-70 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {PATIENT_TOOLS_LIST.map((tool) => {
                            const targetPath = buildRoute('patientRecordTools', {
                                patientId: patient.id,
                                toolSlug: tool.slug,
                            });
                            const active =
                                location.pathname === targetPath ||
                                (tool.slug === PATIENT_TOOLS_LIST[0].slug &&
                                    location.pathname ===
                                        buildRoute('patientRecordToolsBase', {
                                            patientId: patient.id,
                                        }));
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

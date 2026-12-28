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
import { formatCpfDisplay, formatPhoneMask, normalizeDigits } from '@/shared/utils/masks';
import { isValidUuid } from '@/shared/validations/primitives';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
    AlertTriangle,
    ArrowLeft,
    Cake,
    Check,
    CheckCircle2,
    ChevronDown,
    ClipboardPlus,
    Clock,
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
    'relative inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-all whitespace-nowrap shrink-0';
const RECORD_TAB_ACTIVE_CLASS =
    'bg-white text-brand-700 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-brand-300 dark:ring-slate-700';
const RECORD_TAB_INACTIVE_CLASS =
    'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white';

const DROPDOWN_MENU_WIDTH = 272;

interface OpenPatientRecordDropdown {
    type: 'docs' | 'tools';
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
    const [referenceDate] = useState(() => new Date());
    const docsDropdownId = useId();
    const toolsDropdownId = useId();
    const docsTriggerRef = useRef<HTMLButtonElement>(null);
    const toolsTriggerRef = useRef<HTMLButtonElement>(null);
    const dropdownMenuRef = useRef<HTMLDivElement>(null);
    const [openDropdown, setOpenDropdown] = useState<OpenPatientRecordDropdown | null>(null);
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
            const triggerEl = type === 'docs' ? docsTriggerRef.current : toolsTriggerRef.current;
            return { type, ...getDropdownPosition(triggerEl) };
        });
    };

    const activeDropdownType = openDropdown?.type ?? null;

    useEffect(() => {
        if (!activeDropdownType) return;
        const triggerEl =
            activeDropdownType === 'docs' ? docsTriggerRef.current : toolsTriggerRef.current;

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
        ...(canViewTomographies
            ? [
                  {
                      to: buildRoute('patientRecordTomographies', { patientId: patient.id }),
                      label: 'Tomografias',
                      icon: ScanLine,
                      end: false,
                  },
              ]
            : []),
        ...(canViewPatientFiles
            ? [
                  {
                      to: buildRoute('patientRecordFiles', { patientId: patient.id }),
                      label: 'Arquivos',
                      icon: FolderOpen,
                      end: false,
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
                className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="relative">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-linear-to-r from-brand-50/90 via-sky-50/60 to-transparent dark:from-brand-500/10 dark:via-sky-500/5"
                    />
                    <div className="relative space-y-4 p-5 sm:p-6">
                        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
                            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start">
                                <div className="relative shrink-0 self-start rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200/80 dark:bg-slate-900 dark:ring-slate-700/80">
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
                                <div className="min-w-0 flex-1 space-y-3">
                                    <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                                            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-[1.75rem] sm:leading-tight">
                                                {displayName}
                                            </h1>
                                            <span
                                                className={cn(
                                                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap',
                                                    isConvenio
                                                        ? 'border-brand-200/80 bg-brand-50 text-brand-800 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-200'
                                                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200',
                                                )}
                                            >
                                                {isConvenio ? (
                                                    <ShieldCheck
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Wallet
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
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
                                                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200 whitespace-nowrap"
                                                >
                                                    <Droplet
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                    />
                                                    <span>{knownBloodType}</span>
                                                </span>
                                            )}
                                        </div>
                                        {hasSocialName && (
                                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                                Nome civil: {patient.fullName}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-slate-200/80 bg-white/75 px-4 py-3 text-xs shadow-xs backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/35">
                                        <span className="inline-flex items-center gap-2.5 font-mono tabular-nums">
                                            <span
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                                                aria-hidden="true"
                                            >
                                                <IdCard className="h-3.5 w-3.5" />
                                            </span>
                                            <span>
                                                <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-400">
                                                    CPF
                                                </span>
                                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                                    {formatCpfDisplay(patient.cpf)}
                                                </span>
                                            </span>
                                        </span>
                                        <span className="inline-flex items-center gap-2.5 tabular-nums">
                                            <span
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                                                aria-hidden="true"
                                            >
                                                <User className="h-3.5 w-3.5" />
                                            </span>
                                            <span>
                                                <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-400">
                                                    Nascimento
                                                </span>
                                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                                    {formatDateBr(patient.birthDate)}{' '}
                                                    {age !== null
                                                        ? `(${age} ${age === 1 ? 'ano' : 'anos'})`
                                                        : ''}{' '}
                                                    · {BIOLOGICAL_SEX_LABELS[patient.biologicalSex]}
                                                </span>
                                            </span>
                                        </span>
                                        <span className="inline-flex items-center gap-2.5 font-mono tabular-nums">
                                            <span
                                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                                aria-hidden="true"
                                            >
                                                <Phone className="h-3.5 w-3.5" />
                                            </span>
                                            <span>
                                                <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-400">
                                                    Telefone
                                                </span>
                                                <span className="font-medium text-slate-700 dark:text-slate-200">
                                                    {formatPhoneMask(patient.phone)}
                                                </span>
                                            </span>
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-start gap-2 self-start">
                                {canManagePatientGrants && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={
                                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={() => setAccessGrantsModalOpen(true)}
                                        className="whitespace-nowrap rounded-xl"
                                    >
                                        Autorizações de acesso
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
                                                'whitespace-nowrap rounded-xl text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:border-emerald-900 dark:hover:bg-emerald-950/30',
                                        })}
                                    >
                                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Conversar por WhatsApp</span>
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
                                            <MessageCircle
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                            />
                                        }
                                        className="whitespace-nowrap rounded-xl"
                                    >
                                        Conversar por WhatsApp
                                    </Button>
                                )}
                            </div>
                        </div>
                        {requiresGuardian && (
                            <div
                                role="status"
                                className="flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100"
                            >
                                <span
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                                    aria-hidden="true"
                                >
                                    <ShieldAlert className="h-4 w-4" />
                                </span>
                                <p className="pt-0.5 leading-relaxed">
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
                                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400"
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
                                        className="flex flex-col gap-3 rounded-2xl border border-red-300/80 bg-red-50/90 p-4 text-xs text-red-950 dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex items-start gap-3">
                                            <span
                                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                                                aria-hidden="true"
                                            >
                                                <AlertTriangle className="h-4.5 w-4.5" />
                                            </span>
                                            <div className="space-y-1">
                                                <p className="text-[13px] font-semibold">
                                                    Alertas clínicos indisponíveis
                                                </p>
                                                <p className="leading-relaxed">
                                                    Não foi possível carregar alergias e alertas
                                                    críticos do paciente. Confirme diretamente antes
                                                    de prescrever ou administrar medicações.
                                                </p>
                                            </div>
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
                                            className="self-start sm:self-center shrink-0"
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
                                                    'rounded-2xl border p-4',
                                                    hasSevereAllergy
                                                        ? 'border-red-300/80 bg-red-50/90 text-red-950 dark:border-red-800/70 dark:bg-red-950/35 dark:text-red-100'
                                                        : 'border-amber-300/80 bg-amber-50/80 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/25 dark:text-amber-100',
                                                )}
                                            >
                                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                                                    <span
                                                        className={cn(
                                                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                                                            hasSevereAllergy
                                                                ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                                                                : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                                                        )}
                                                        aria-hidden="true"
                                                    >
                                                        <AlertTriangle className="h-4.5 w-4.5" />
                                                    </span>
                                                    <div className="min-w-0 flex-1 space-y-2.5">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="text-[13px] font-semibold">
                                                                    Alergias conhecidas
                                                                </span>
                                                                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/80 px-1.5 text-[10px] font-bold tabular-nums shadow-xs dark:bg-slate-900/50">
                                                                    {sortedAllergies.length}
                                                                </span>
                                                            </div>
                                                            <Link
                                                                to={buildRoute(
                                                                    'patientRecordClinicalProfile',
                                                                    { patientId: patient.id },
                                                                )}
                                                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold underline-offset-2 transition-colors hover:bg-white/60 hover:underline dark:hover:bg-slate-900/40"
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
                                                                            'inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium shadow-xs',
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
                                                                <span className="inline-flex items-center rounded-lg bg-white/70 px-2 py-0.5 text-[11px] font-medium shadow-xs dark:bg-slate-900/60">
                                                                    +{sortedAllergies.length - 5}{' '}
                                                                    mais
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : clinicalProfile.hasKnownAllergies === false ? (
                                            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/25 dark:text-emerald-200">
                                                <span
                                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                                                    aria-hidden="true"
                                                >
                                                    <CheckCircle2 className="h-4 w-4" />
                                                </span>
                                                <span className="font-medium">
                                                    Nega alergias conhecidas (NKDA)
                                                </span>
                                            </div>
                                        ) : (
                                            <Link
                                                to={buildRoute('patientRecordClinicalProfile', {
                                                    patientId: patient.id,
                                                })}
                                                className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 transition-colors hover:border-brand-300 hover:bg-white hover:text-brand-700 dark:border-slate-800 dark:bg-slate-950/35 dark:text-slate-300 dark:hover:border-brand-500/60 dark:hover:text-brand-300"
                                            >
                                                <span
                                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-slate-500 ring-1 ring-slate-200/80 transition-colors group-hover:text-brand-600 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700"
                                                    aria-hidden="true"
                                                >
                                                    <Stethoscope className="h-4 w-4" />
                                                </span>
                                                <span className="font-medium">
                                                    Alergias ainda não avaliadas — abrir perfil
                                                    clínico
                                                </span>
                                            </Link>
                                        )}
                                        {clinicalAlertsText && (
                                            <div
                                                role="alert"
                                                className="flex items-start gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/80 px-4 py-3 text-xs text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/30 dark:text-rose-100"
                                            >
                                                <span
                                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                                                    aria-hidden="true"
                                                >
                                                    <AlertTriangle className="h-4 w-4" />
                                                </span>
                                                <p className="pt-0.5 leading-relaxed">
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
                </div>
                <nav
                    aria-label="Seções do prontuário"
                    className="flex gap-1.5 overflow-x-auto border-t border-slate-200/80 bg-slate-50/70 px-3 py-2.5 sm:px-4 dark:border-slate-800 dark:bg-slate-950/40 scrollbar-none [&::-webkit-scrollbar]:hidden"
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
                    {canViewClinical &&
                        (() => {
                            const docsBase = buildRoute('patientRecordDocumentsBase', {
                                patientId: patient.id,
                            });
                            const isDocsActive = location.pathname.startsWith(docsBase);
                            const activeDocItem = PATIENT_DOCUMENT_TYPE_LIST.find(
                                (item) => location.pathname === `${docsBase}/${item.slug}`,
                            );
                            const isDocsOpen = openDropdown?.type === 'docs';
                            return (
                                <button
                                    ref={docsTriggerRef}
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isDocsOpen}
                                    aria-controls={isDocsOpen ? docsDropdownId : undefined}
                                    onClick={() => toggleDropdown('docs')}
                                    className={cn(
                                        RECORD_TAB_BASE_CLASS,
                                        'cursor-pointer',
                                        isDocsActive
                                            ? RECORD_TAB_ACTIVE_CLASS
                                            : RECORD_TAB_INACTIVE_CLASS,
                                    )}
                                >
                                    <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Documentos</span>
                                    {activeDocItem && (
                                        <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800 ring-1 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30">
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
                </nav>
            </section>
            {isBirthday && (
                <div
                    role="status"
                    className="flex items-center gap-2.5 rounded-xl border border-pink-200/80 bg-pink-50/70 px-3.5 py-2.5 text-xs text-pink-950 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-pink-900/60 dark:bg-pink-950/25 dark:text-pink-100"
                >
                    <Cake
                        className="h-4 w-4 shrink-0 text-pink-700 dark:text-pink-300"
                        aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                        <strong className="font-semibold">
                            Hoje é aniversário de {displayName}!
                        </strong>{' '}
                        {age !== null && age > 0
                            ? `Completa ${age} ${age === 1 ? 'ano' : 'anos'} hoje.`
                            : 'Deseje um feliz aniversário.'}
                    </p>
                </div>
            )}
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
            {openDropdown?.type === 'docs' &&
                canViewClinical &&
                createPortal(
                    <div
                        ref={dropdownMenuRef}
                        id={docsDropdownId}
                        role="menu"
                        aria-label="Documentos do prontuário"
                        style={{ top: `${openDropdown.top}px`, left: `${openDropdown.left}px` }}
                        className="fixed z-50 w-66 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        {PATIENT_DOCUMENT_TYPE_LIST.map((item) => {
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

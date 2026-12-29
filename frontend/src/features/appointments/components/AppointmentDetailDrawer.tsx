import { buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    useAppointmentFinancialSummary,
    useSetAppointmentServices,
} from '@/features/financial/api/financialApi';
import { FinancialCheckoutModal } from '@/features/financial/components/FinancialCheckoutModal';
import { useClinicalServiceSelectionOptions } from '@/features/financial/hooks/useClinicalServiceSelectionOptions';
import {
    CLINICAL_SERVICE_CATEGORY_LABELS,
    FINANCIAL_ORDER_STATUS_BADGE_CLASSES,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatCentsToBRL,
} from '@/features/financial/utils/money';
import {
    buildClinicalServiceSearchText,
    formatClinicalServiceLinks,
    formatClinicalServiceTypeLine,
} from '@/features/financial/utils/serviceOptionFormat';
import {
    QUEUE_PRIORITY_BADGE_CLASSES,
    QUEUE_PRIORITY_LABELS,
} from '@/features/queue-panel/utils/queuePanelUtils';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import {
    Activity,
    AlertTriangle,
    Building2,
    Calendar,
    CheckCircle2,
    ClipboardList,
    Clock,
    CreditCard,
    FileText,
    IdCard,
    Loader2,
    MessageCircle,
    Pencil,
    Phone,
    Play,
    Printer,
    ShieldCheck,
    Ticket,
    Timer,
    Trash2,
    User,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { useAppointmentDetail } from '../api/appointmentsApi';
import type { ApiAppointment, AppointmentStatus } from '../types';
import {
    ALL_APPOINTMENT_STATUSES,
    APPOINTMENT_STATUS_LABELS,
    APPOINTMENT_TYPE_LABELS,
    formatAttendanceDuration,
    formatClinicTimeFromIso,
    formatDayHeading,
    formatDurationLabel,
    getDurationMinutes,
} from '../utils/scheduleUtils';
import { printAppointmentReceipt } from '../utils/printAppointmentReceipt';
import { APPOINTMENT_STATUS_DOT_STYLES } from './scheduleStyles';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

interface AppointmentDetailDrawerProps {
    appointmentId: string | null;
    fallbackAppointment: ApiAppointment | null;
    currentUserId: string | null;
    canUpdate: boolean;
    canDelete: boolean;
    canViewPatients: boolean;
    isUpdatingStatus: boolean;
    isDeleting: boolean;
    suspendDismiss?: boolean;
    onClose: () => void;
    onChangeStatus: (appointment: ApiAppointment, status: AppointmentStatus) => void;
    onWhatsappConfirm: (appointment: ApiAppointment) => void;
    onEdit: (appointment: ApiAppointment) => void;
    onDelete: (appointment: ApiAppointment) => void;
}

type DetailTab = 'overview' | 'status' | 'financial';

const NEXT_WORKFLOW_STEP: Partial<
    Record<
        AppointmentStatus,
        {
            nextStatus: AppointmentStatus;
            label: string;
            icon: typeof CheckCircle2;
        }
    >
> = {
    // Situações "Agendado"/"Remarcado" usam o botão "Confirmar por WhatsApp" (link de confirmação)
    confirmed: {
        nextStatus: 'waiting_room',
        label: 'Aguardando atendimento',
        icon: Clock,
    },
    waiting_room: {
        nextStatus: 'in_progress',
        label: 'Iniciar atendimento',
        icon: Play,
    },
    in_progress: {
        nextStatus: 'completed',
        label: 'Concluir atendimento',
        icon: CheckCircle2,
    },
    waitlist: {
        nextStatus: 'scheduled',
        label: 'Agendar horário',
        icon: Calendar,
    },
};

export function AppointmentDetailDrawer({
    appointmentId,
    fallbackAppointment,
    currentUserId,
    canUpdate,
    canDelete,
    canViewPatients,
    isUpdatingStatus,
    isDeleting,
    suspendDismiss = false,
    onClose,
    onChangeStatus,
    onWhatsappConfirm,
    onEdit,
    onDelete,
}: AppointmentDetailDrawerProps) {
    const titleId = useId();
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
    const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
    const [printingReceipt, setPrintingReceipt] = useState(false);
    const [quickServiceSearch, setQuickServiceSearch] = useState('');
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        if (!appointmentId) return;
        const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
        const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
        return () => {
            window.clearTimeout(immediate);
            window.clearInterval(timer);
        };
    }, [appointmentId]);
    const [tabState, setTabState] = useState<{ appointmentId: string | null; tab: DetailTab }>({
        appointmentId: null,
        tab: 'overview',
    });

    const isOpen = Boolean(appointmentId);
    const effectiveSuspendDismiss = suspendDismiss || checkoutModalOpen;
    const activeTab: DetailTab =
        tabState.appointmentId === appointmentId
            ? tabState.tab === 'status' && !canUpdate
                ? 'overview'
                : tabState.tab
            : 'overview';
    const setActiveTab = (tab: DetailTab) => setTabState({ appointmentId, tab });

    const canCreateOrder = can(PERMISSIONS.FINANCIAL_CREATE);
    const canUpdateOrder = can(PERMISSIONS.FINANCIAL_UPDATE);
    const canReadFinancial =
        canCreateOrder ||
        canUpdateOrder ||
        can(PERMISSIONS.FINANCIAL_SHOW_ALL) ||
        can(PERMISSIONS.FINANCIAL_SHOW);

    const {
        data: detail,
        isLoading: isLoadingDetail,
        isError: isDetailError,
        error: detailError,
        refetch: refetchDetail,
    } = useAppointmentDetail(appointmentId, isOpen);

    const appointment = detail ?? fallbackAppointment;

    const { data: financialSummary, isLoading: isLoadingFinancial } =
        useAppointmentFinancialSummary(appointmentId, isOpen);

    const {
        services: quickCatalogServices,
        canSeeAllCatalogServices,
    } = useClinicalServiceSelectionOptions({
        forProfessionalId: appointment?.professionalId ?? undefined,
        forDepartmentId: appointment?.departmentId ?? undefined,
        enabled: isOpen && canUpdate && !financialSummary?.order && Boolean(appointment),
    });

    const setServicesMutation = useSetAppointmentServices();
    const linkedPatient = detail?.linkedPatient ?? null;
    const confirmingDelete = Boolean(appointment && confirmingDeleteId === appointment.id);
    const isBusy = isUpdatingStatus || isDeleting;

    const handleClose = () => {
        if (effectiveSuspendDismiss) return;
        setConfirmingDeleteId(null);
        setCheckoutModalOpen(false);
        onClose();
    };

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isBusy && !effectiveSuspendDismiss) {
                setConfirmingDeleteId(null);
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = prevOverflow;
        };
    }, [isOpen, isBusy, effectiveSuspendDismiss, onClose]);

    const plannedServices = useMemo(
        () => financialSummary?.services ?? [],
        [financialSummary?.services],
    );
    const activeOrder = financialSummary?.order ?? null;

    const filteredQuickServiceOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(quickServiceSearch);
        if (!needle) return [];
        return quickCatalogServices
            .filter((svc) =>
                normalizeTextForSearch(
                    buildClinicalServiceSearchText(svc, canSeeAllCatalogServices),
                ).includes(needle),
            )
            .map((svc) => ({
                id: svc.id,
                label: svc.name,
                sublabel: formatClinicalServiceTypeLine(svc),
                details: canSeeAllCatalogServices
                    ? (formatClinicalServiceLinks(svc) ?? undefined)
                    : undefined,
                badge: formatCentsToBRL(svc.cashPriceCents),
            }));
    }, [quickCatalogServices, quickServiceSearch, canSeeAllCatalogServices]);

    if (!isOpen || !appointment || typeof document === 'undefined') return null;

    const handlePrintReceipt = async () => {
        if (!appointment || printingReceipt) return;
        setPrintingReceipt(true);
        try {
            await printAppointmentReceipt({
                appointment,
                patient: linkedPatient
                    ? {
                          cpf: linkedPatient.cpf,
                          phone: linkedPatient.phone,
                          coverageType: linkedPatient.coverageType,
                          insuranceName: linkedPatient.insuranceName,
                          insurancePlan: linkedPatient.insurancePlan,
                      }
                    : null,
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir o comprovante',
                description:
                    error instanceof Error
                        ? error.message
                        : 'Falha ao abrir o diálogo de impressão.',
            });
        } finally {
            setPrintingReceipt(false);
        }
    };

    const handleQuickAddServiceById = async (serviceId: string) => {
        if (!serviceId || !appointment || activeOrder || setServicesMutation.isPending) return;
        try {
            await setServicesMutation.mutateAsync({
                appointmentId: appointment.id,
                services: [
                    ...plannedServices
                        .filter((s): s is typeof s & { serviceId: string } => Boolean(s.serviceId))
                        .map((s) => ({
                            serviceId: s.serviceId,
                            professionalId: s.professionalId,
                            quantity: s.quantity,
                            materialCostCents: s.materialCostCents,
                        })),
                    { serviceId, quantity: 1 },
                ],
            });
            setQuickServiceSearch('');
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível adicionar serviço',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleQuickRemoveService = async (serviceRowId: string) => {
        if (!appointment || activeOrder || setServicesMutation.isPending) return;
        try {
            await setServicesMutation.mutateAsync({
                appointmentId: appointment.id,
                services: plannedServices
                    .filter((s) => s.id !== serviceRowId)
                    .filter((s): s is typeof s & { serviceId: string } => Boolean(s.serviceId))
                    .map((s) => ({
                        serviceId: s.serviceId,
                        professionalId: s.professionalId,
                        quantity: s.quantity,
                        materialCostCents: s.materialCostCents,
                    })),
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível remover serviço',
                description: getApiErrorMessage(err),
            });
        }
    };

    const duration = getDurationMinutes(appointment.startTime, appointment.endTime);
    const nextStep = NEXT_WORKFLOW_STEP[appointment.status];
    const NextStepIcon = nextStep?.icon;
    const isScheduleOwner = Boolean(currentUserId && appointment.professionalId === currentUserId);
    const showNextStepButton = Boolean(
        canUpdate &&
        nextStep &&
        NextStepIcon &&
        (nextStep.nextStatus !== 'in_progress' || isScheduleOwner),
    );
    const isAwaitingWhatsappConfirmation =
        (appointment.status === 'scheduled' || appointment.status === 'rescheduled') &&
        new Date(appointment.startsAt).getTime() > nowMs;
    const showWhatsappConfirmButton = canUpdate && isAwaitingWhatsappConfirmation;

    const plannedCashTotalCents = plannedServices.reduce(
        (acc, s) => acc + s.cashPriceCents * s.quantity,
        0,
    );
    const plannedInstallmentTotalCents = plannedServices.reduce(
        (acc, s) => acc + s.installmentPriceCents * s.quantity,
        0,
    );
    const waitingRoomTime = formatClinicTimeFromIso(appointment.waitingRoomAt);
    const inProgressTime = formatClinicTimeFromIso(appointment.inProgressAt);
    const completedTime = formatClinicTimeFromIso(appointment.completedAt);

    return (
        <>
            {createPortal(
                <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget && !isBusy && !effectiveSuspendDismiss) {
                            handleClose();
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        className="relative flex max-h-[92dvh] sm:max-h-[88dvh] w-full sm:max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div
                            className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden shrink-0"
                            aria-hidden="true"
                        />
                        <div className="border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800 shrink-0 space-y-3">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <Avatar
                                        name={appointment.patientName}
                                        src={
                                            linkedPatient?.avatarUrl ?? appointment.patientAvatarUrl
                                        }
                                        size="lg"
                                    />
                                    <div className="min-w-0">
                                        <h2
                                            id={titleId}
                                            className="font-display text-lg font-semibold text-slate-950 dark:text-white truncate"
                                        >
                                            {appointment.patientName}
                                        </h2>
                                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                                            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'h-2 w-2 rounded-full shrink-0',
                                                        APPOINTMENT_STATUS_DOT_STYLES[
                                                            appointment.status
                                                        ],
                                                    )}
                                                />
                                                <span>
                                                    {APPOINTMENT_STATUS_LABELS[appointment.status]}
                                                </span>
                                            </span>
                                            <span className="text-slate-400 dark:text-slate-500">
                                                ·
                                            </span>
                                            <span className="font-medium">
                                                {APPOINTMENT_TYPE_LABELS[appointment.type]}
                                            </span>
                                            <span className="text-slate-400 dark:text-slate-500">
                                                ·
                                            </span>
                                            <span className="font-mono tabular-nums">
                                                {formatDateBr(appointment.date)} (
                                                {appointment.startTime}–{appointment.endTime})
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    {showWhatsappConfirmButton && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="hidden sm:inline-flex"
                                            disabled={isDeleting || isUpdatingStatus}
                                            leftIcon={
                                                <MessageCircle
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            }
                                            onClick={() => onWhatsappConfirm(appointment)}
                                        >
                                            Confirmar por WhatsApp
                                        </Button>
                                    )}
                                    {showNextStepButton && nextStep && NextStepIcon && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="hidden sm:inline-flex"
                                            loading={isUpdatingStatus}
                                            disabled={isDeleting}
                                            leftIcon={
                                                <NextStepIcon
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            }
                                            onClick={() =>
                                                onChangeStatus(appointment, nextStep.nextStatus)
                                            }
                                        >
                                            {nextStep.label}
                                        </Button>
                                    )}
                                    <button
                                        type="button"
                                        disabled={isBusy || effectiveSuspendDismiss}
                                        onClick={handleClose}
                                        aria-label="Fechar detalhes"
                                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                                    >
                                        <X className="h-5 w-5" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            {showWhatsappConfirmButton && (
                                <Button
                                    type="button"
                                    size="md"
                                    className="w-full sm:hidden"
                                    disabled={isDeleting || isUpdatingStatus}
                                    leftIcon={
                                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                                    }
                                    onClick={() => onWhatsappConfirm(appointment)}
                                >
                                    Confirmar por WhatsApp
                                </Button>
                            )}
                            {showNextStepButton && nextStep && NextStepIcon && (
                                <Button
                                    type="button"
                                    size="md"
                                    className="w-full sm:hidden"
                                    loading={isUpdatingStatus}
                                    disabled={isDeleting}
                                    leftIcon={
                                        <NextStepIcon className="h-4 w-4" aria-hidden="true" />
                                    }
                                    onClick={() => onChangeStatus(appointment, nextStep.nextStatus)}
                                >
                                    {nextStep.label}
                                </Button>
                            )}
                            <nav
                                role="tablist"
                                aria-label="Seções do agendamento"
                                className="flex items-center gap-1.5 overflow-x-auto pt-1"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'overview'}
                                    onClick={() => setActiveTab('overview')}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === 'overview'
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                    )}
                                >
                                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Dados do atendimento</span>
                                </button>
                                {canUpdate && (
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeTab === 'status'}
                                        onClick={() => setActiveTab('status')}
                                        className={cn(
                                            'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                            activeTab === 'status'
                                                ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                        )}
                                    >
                                        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Situação</span>
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'h-2 w-2 rounded-full',
                                                APPOINTMENT_STATUS_DOT_STYLES[appointment.status],
                                            )}
                                        />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'financial'}
                                    onClick={() => setActiveTab('financial')}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === 'financial'
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                    )}
                                >
                                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Serviços e Financeiro</span>
                                    {activeOrder ? (
                                        <span
                                            className={cn(
                                                'rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none',
                                                FINANCIAL_ORDER_STATUS_BADGE_CLASSES[
                                                    activeOrder.status
                                                ],
                                            )}
                                        >
                                            {FINANCIAL_ORDER_STATUS_LABELS[activeOrder.status]}
                                        </span>
                                    ) : plannedServices.length > 0 ? (
                                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                            {plannedServices.length}
                                        </span>
                                    ) : null}
                                </button>
                            </nav>
                        </div>

                        <div className="sidebar-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6 min-h-80 space-y-5">
                            {isDetailError && (
                                <div
                                    role="alert"
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                >
                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                        <AlertTriangle
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            {getApiErrorMessage(detailError)}
                                        </span>
                                    </span>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void refetchDetail()}
                                    >
                                        Tentar novamente
                                    </Button>
                                </div>
                            )}

                            {activeTab === 'overview' && (
                                <div role="tabpanel" className="space-y-5">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <section className="space-y-2.5">
                                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Dados do agendamento
                                            </h3>
                                            <dl className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
                                                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                    <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                        <Calendar
                                                            className="h-4 w-4 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Data</span>
                                                    </dt>
                                                    <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                                                        {formatDateBr(appointment.date)}
                                                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                                            {
                                                                formatDayHeading(
                                                                    appointment.date,
                                                                ).split(',')[0]
                                                            }
                                                        </span>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                    <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                        <Clock
                                                            className="h-4 w-4 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Horário</span>
                                                    </dt>
                                                    <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                                        {appointment.startTime} –{' '}
                                                        {appointment.endTime}
                                                        <span className="ml-1.5 font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                                                            ({formatDurationLabel(duration)})
                                                        </span>
                                                    </dd>
                                                </div>
                                                {appointment.type === 'exam' &&
                                                    appointment.examDeliveryForecastDate && (
                                                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                            <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                                <Calendar
                                                                    className="h-4 w-4 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>
                                                                    Previsão de entrega do exame
                                                                </span>
                                                            </dt>
                                                            <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                                                                {formatDateBr(
                                                                    appointment.examDeliveryForecastDate,
                                                                )}
                                                            </dd>
                                                        </div>
                                                    )}
                                                {appointment.queueTicket && (
                                                    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                        <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                            <Ticket
                                                                className="h-4 w-4 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Senha da fila</span>
                                                        </dt>
                                                        <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex rounded-md border px-2 py-0.5 font-mono text-sm font-bold tabular-nums',
                                                                    QUEUE_PRIORITY_BADGE_CLASSES[
                                                                        appointment.queueTicket
                                                                            .priority
                                                                    ],
                                                                )}
                                                            >
                                                                {appointment.queueTicket.ticketCode}
                                                            </span>
                                                            <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                                                {
                                                                    QUEUE_PRIORITY_LABELS[
                                                                        appointment.queueTicket
                                                                            .priority
                                                                    ]
                                                                }
                                                                {appointment.queueTicket
                                                                    .locationName
                                                                    ? ` · ${appointment.queueTicket.locationName}`
                                                                    : ' · Aguardando chamada'}
                                                            </span>
                                                        </dd>
                                                    </div>
                                                )}
                                                {appointment.status === 'completed' &&
                                                    appointment.attendanceDurationSeconds !==
                                                        null && (
                                                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                            <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                                <Timer
                                                                    className="h-4 w-4 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>Tempo de atendimento</span>
                                                            </dt>
                                                            <dd className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-300 text-right">
                                                                {formatAttendanceDuration(
                                                                    appointment.attendanceDurationSeconds,
                                                                )}
                                                                {inProgressTime &&
                                                                    completedTime && (
                                                                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                                                            {inProgressTime} –{' '}
                                                                            {completedTime}
                                                                        </span>
                                                                    )}
                                                            </dd>
                                                        </div>
                                                    )}
                                                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                    <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 shrink-0">
                                                        <User
                                                            className="h-4 w-4 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Profissional</span>
                                                    </dt>
                                                    <dd className="flex items-center justify-end gap-2 font-medium text-slate-900 dark:text-slate-100 text-right min-w-0">
                                                        <Avatar
                                                            name={appointment.professionalName}
                                                            src={appointment.professionalAvatarUrl}
                                                            size="sm"
                                                            className="h-7 w-7 text-[10px]"
                                                        />
                                                        <span className="truncate">
                                                            {appointment.professionalName}
                                                        </span>
                                                    </dd>
                                                </div>
                                                {appointment.departmentName && (
                                                    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                                        <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                                            <Building2
                                                                className="h-4 w-4 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Departamento</span>
                                                        </dt>
                                                        <dd className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                                                            {appointment.departmentName}
                                                        </dd>
                                                    </div>
                                                )}
                                            </dl>
                                        </section>

                                        <section className="space-y-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    {appointment.patientId
                                                        ? canViewPatients
                                                            ? 'Ficha rápida do paciente'
                                                            : 'Prontuário do paciente'
                                                        : 'Identificação do paciente'}
                                                </h3>
                                                {appointment.patientId && (
                                                    <Link
                                                        to={buildRoute('patientRecord', {
                                                            patientId: appointment.patientId,
                                                        })}
                                                        onClick={handleClose}
                                                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200 whitespace-nowrap"
                                                    >
                                                        <FileText
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Abrir prontuário</span>
                                                    </Link>
                                                )}
                                            </div>
                                            {!appointment.patientId ? (
                                                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400 space-y-1">
                                                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                                                        {appointment.patientName}
                                                    </p>
                                                    <p>
                                                        Atendimento avulso (sem paciente cadastrado
                                                        vinculado).
                                                    </p>
                                                </div>
                                            ) : canViewPatients &&
                                              isLoadingDetail &&
                                              !linkedPatient ? (
                                                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                                                    <Loader2
                                                        className="h-4 w-4 animate-spin"
                                                        aria-hidden="true"
                                                    />
                                                    <span>Carregando dados do paciente...</span>
                                                </div>
                                            ) : canViewPatients && linkedPatient ? (
                                                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                                            <Phone
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Telefone</span>
                                                        </span>
                                                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                                            {formatPhoneMask(linkedPatient.phone)}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                                            <IdCard
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            <span>CPF</span>
                                                        </span>
                                                        <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                                            {formatCpfDisplay(linkedPatient.cpf)}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                                            <ShieldCheck
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Atendimento</span>
                                                        </span>
                                                        <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                                                            {linkedPatient.coverageType ===
                                                            'convenio'
                                                                ? `${
                                                                      linkedPatient.insuranceName ||
                                                                      'Convênio'
                                                                  }${
                                                                      linkedPatient.insurancePlan
                                                                          ? ` · ${linkedPatient.insurancePlan}`
                                                                          : ''
                                                                  }`
                                                                : 'Particular'}
                                                        </span>
                                                    </div>
                                                    {linkedPatient.administrativeNotes && (
                                                        <div className="border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                                                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                                                                Observação administrativa
                                                            </p>
                                                            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                                                {linkedPatient.administrativeNotes}
                                                            </p>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                                                    Paciente vinculado ao prontuário. Clique em{' '}
                                                    <strong className="text-slate-800 dark:text-slate-200">
                                                        Abrir prontuário
                                                    </strong>{' '}
                                                    acima para acessar os registros clínicos.
                                                </div>
                                            )}
                                        </section>
                                    </div>

                                    <section className="space-y-2">
                                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Observações do agendamento
                                        </h3>
                                        <p className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                                            {appointment.notes ||
                                                'Nenhuma observação registrada para este horário.'}
                                        </p>
                                    </section>
                                </div>
                            )}

                            {activeTab === 'status' && canUpdate && (
                                <div role="tabpanel" className="space-y-5">
                                    <section className="space-y-3">
                                        <div>
                                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Alterar situação do agendamento
                                            </h3>
                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                Selecione abaixo a nova etapa do fluxo de recepção e
                                                atendimento.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                            {ALL_APPOINTMENT_STATUSES.map((st) => {
                                                const active = appointment.status === st;
                                                const isStartRestricted =
                                                    st === 'in_progress' &&
                                                    !isScheduleOwner &&
                                                    !active;
                                                return (
                                                    <button
                                                        key={st}
                                                        type="button"
                                                        disabled={
                                                            isBusy || active || isStartRestricted
                                                        }
                                                        title={
                                                            isStartRestricted
                                                                ? 'Apenas o dono da agenda pode iniciar o atendimento'
                                                                : undefined
                                                        }
                                                        onClick={() =>
                                                            onChangeStatus(appointment, st)
                                                        }
                                                        aria-pressed={active}
                                                        className={cn(
                                                            'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap',
                                                            active
                                                                ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800',
                                                        )}
                                                    >
                                                        <span
                                                            aria-hidden="true"
                                                            className={cn(
                                                                'h-2.5 w-2.5 rounded-full shrink-0',
                                                                APPOINTMENT_STATUS_DOT_STYLES[st],
                                                            )}
                                                        />
                                                        <span className="truncate">
                                                            {APPOINTMENT_STATUS_LABELS[st]}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </section>

                                    {(waitingRoomTime ||
                                        inProgressTime ||
                                        completedTime ||
                                        (appointment.status === 'completed' &&
                                            appointment.attendanceDurationSeconds !== null)) && (
                                        <section className="space-y-2.5">
                                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Linha do tempo do atendimento
                                            </h3>
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                                {waitingRoomTime && (
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                                            Chegada / Espera
                                                        </span>
                                                        <strong className="font-mono text-sm text-slate-900 dark:text-white">
                                                            {waitingRoomTime}
                                                        </strong>
                                                    </div>
                                                )}
                                                {inProgressTime && (
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                                            Início do atendimento
                                                        </span>
                                                        <strong className="font-mono text-sm text-slate-900 dark:text-white">
                                                            {inProgressTime}
                                                        </strong>
                                                    </div>
                                                )}
                                                {completedTime && (
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                                                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                                            Conclusão
                                                        </span>
                                                        <strong className="font-mono text-sm text-slate-900 dark:text-white">
                                                            {completedTime}
                                                        </strong>
                                                    </div>
                                                )}
                                                {appointment.status === 'completed' &&
                                                    appointment.attendanceDurationSeconds !==
                                                        null && (
                                                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                                                            <span className="block text-[11px] text-emerald-700 dark:text-emerald-300">
                                                                Duração total
                                                            </span>
                                                            <strong className="font-mono text-sm text-emerald-800 dark:text-emerald-200">
                                                                {formatAttendanceDuration(
                                                                    appointment.attendanceDurationSeconds,
                                                                )}
                                                            </strong>
                                                        </div>
                                                    )}
                                            </div>
                                        </section>
                                    )}
                                </div>
                            )}

                            {activeTab === 'financial' && (
                                <div role="tabpanel" className="space-y-4">
                                    {isLoadingFinancial ? (
                                        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-8 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
                                            <Loader2
                                                className="h-4 w-4 animate-spin"
                                                aria-hidden="true"
                                            />
                                            <span>Carregando dados financeiros...</span>
                                        </div>
                                    ) : activeOrder ? (
                                        <>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                                                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                        Total da comanda
                                                    </span>
                                                    <strong className="mt-0.5 block font-mono text-base text-slate-950 dark:text-white">
                                                        {formatCentsToBRL(
                                                            activeOrder.grossTotalCents,
                                                        )}
                                                    </strong>
                                                </div>
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                                                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                        Total pago
                                                    </span>
                                                    <strong className="mt-0.5 block font-mono text-base text-emerald-700 dark:text-emerald-300">
                                                        {formatCentsToBRL(
                                                            activeOrder.totalPaidCents,
                                                        )}
                                                    </strong>
                                                </div>
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50">
                                                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                        Situação / Saldo
                                                    </span>
                                                    <div className="mt-1 flex items-center justify-between gap-2">
                                                        <span
                                                            className={cn(
                                                                'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                                                                FINANCIAL_ORDER_STATUS_BADGE_CLASSES[
                                                                    activeOrder.status
                                                                ],
                                                            )}
                                                        >
                                                            {
                                                                FINANCIAL_ORDER_STATUS_LABELS[
                                                                    activeOrder.status
                                                                ]
                                                            }
                                                        </span>
                                                        {activeOrder.grossTotalCents >
                                                            activeOrder.totalPaidCents && (
                                                            <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
                                                                {formatCentsToBRL(
                                                                    activeOrder.grossTotalCents -
                                                                        activeOrder.totalPaidCents,
                                                                )}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                                                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Itens faturados
                                                </h4>
                                                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                                    {activeOrder.items.map((item) => (
                                                        <div
                                                            key={item.id}
                                                            className="flex items-center justify-between gap-3 py-2 text-slate-700 dark:text-slate-300"
                                                        >
                                                            <div className="min-w-0">
                                                                <span className="font-medium text-slate-900 dark:text-white">
                                                                    {item.quantity}x{' '}
                                                                    {item.serviceName}
                                                                </span>
                                                                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                                                    {item.professionalName}
                                                                </span>
                                                            </div>
                                                            <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                                                                {formatCentsToBRL(
                                                                    item.grossAmountCents,
                                                                )}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                            {activeOrder.payments.length > 0 && (
                                                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                                                    <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                        <CreditCard
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Pagamentos registrados</span>
                                                    </h4>
                                                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                                        {activeOrder.payments.map((pay) => (
                                                            <div
                                                                key={pay.id}
                                                                className="flex items-center justify-between gap-2 py-1.5 text-slate-700 dark:text-slate-300"
                                                            >
                                                                <span>
                                                                    {pay.paymentMethodName} (
                                                                    {pay.installments}x)
                                                                </span>
                                                                <span className="font-mono font-medium text-slate-900 dark:text-white">
                                                                    {formatCentsToBRL(
                                                                        pay.grossAmountCents,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {canReadFinancial && (
                                                <Button
                                                    type="button"
                                                    variant={
                                                        activeOrder.status === 'paid'
                                                            ? 'secondary'
                                                            : 'primary'
                                                    }
                                                    size="md"
                                                    className="w-full"
                                                    leftIcon={
                                                        <Wallet
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                    onClick={() => setCheckoutModalOpen(true)}
                                                >
                                                    {activeOrder.status === 'paid'
                                                        ? 'Ver / Editar lançamento financeiro'
                                                        : 'Completar recebimento'}
                                                </Button>
                                            )}
                                        </>
                                    ) : (
                                        <div className="space-y-4">
                                            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                        Serviços planejados
                                                    </h4>
                                                    {plannedServices.length > 0 && (
                                                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                                            À vista:{' '}
                                                            <strong className="text-slate-900 dark:text-white">
                                                                {formatCentsToBRL(
                                                                    plannedCashTotalCents,
                                                                )}
                                                            </strong>{' '}
                                                            · A prazo:{' '}
                                                            <strong className="text-slate-900 dark:text-white">
                                                                {formatCentsToBRL(
                                                                    plannedInstallmentTotalCents,
                                                                )}
                                                            </strong>
                                                        </span>
                                                    )}
                                                </div>
                                                {plannedServices.length === 0 ? (
                                                    <p className="rounded-lg border border-dashed border-slate-300 bg-white/70 p-4 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
                                                        Nenhum serviço planejado para este
                                                        agendamento.
                                                    </p>
                                                ) : (
                                                    <div className="space-y-2">
                                                        {plannedServices.map((svc) => (
                                                            <div
                                                                key={svc.id}
                                                                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                                                            >
                                                                <div className="min-w-0">
                                                                    <span className="block truncate font-medium text-slate-900 dark:text-white">
                                                                        {svc.quantity}x{' '}
                                                                        {svc.serviceName}
                                                                    </span>
                                                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                        {
                                                                            CLINICAL_SERVICE_CATEGORY_LABELS[
                                                                                svc.category
                                                                            ]
                                                                        }
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-2 shrink-0">
                                                                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                                                        {formatCentsToBRL(
                                                                            svc.cashPriceCents *
                                                                                svc.quantity,
                                                                        )}
                                                                    </span>
                                                                    {canUpdate && (
                                                                        <button
                                                                            type="button"
                                                                            disabled={
                                                                                setServicesMutation.isPending
                                                                            }
                                                                            aria-label={`Remover ${svc.serviceName}`}
                                                                            onClick={() =>
                                                                                void handleQuickRemoveService(
                                                                                    svc.id,
                                                                                )
                                                                            }
                                                                            className="p-1 text-red-600 hover:text-red-700 dark:text-red-400 cursor-pointer"
                                                                        >
                                                                            <Trash2
                                                                                className="h-3.5 w-3.5"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                                {canUpdate && quickCatalogServices.length > 0 && (
                                                    <div className="pt-1">
                                                        <AsyncSearchCombobox
                                                            label="Adicionar serviço rápido"
                                                            disabled={setServicesMutation.isPending}
                                                            loading={setServicesMutation.isPending}
                                                            minSearchLength={1}
                                                            searchValue={quickServiceSearch}
                                                            onSearchChange={setQuickServiceSearch}
                                                            selectedOption={null}
                                                            onSelect={(option) => {
                                                                if (option) {
                                                                    void handleQuickAddServiceById(
                                                                        option.id,
                                                                    );
                                                                }
                                                            }}
                                                            options={filteredQuickServiceOptions}
                                                            placeholder="Digite o nome ou categoria do serviço..."
                                                            emptyMessage="Nenhum serviço encontrado."
                                                            icon={
                                                                <ClipboardList
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                            {canCreateOrder && (
                                                <Button
                                                    type="button"
                                                    variant="primary"
                                                    size="md"
                                                    className="w-full"
                                                    leftIcon={
                                                        <Wallet
                                                            className="h-4 w-4"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                    onClick={() => setCheckoutModalOpen(true)}
                                                >
                                                    Receber / Lançar pagamento
                                                </Button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900 shrink-0">
                            {confirmingDelete ? (
                                    <div className="space-y-2.5">
                                        <p className="text-xs font-medium text-red-700 dark:text-red-300">
                                            Deseja remover este agendamento permanentemente da
                                            agenda?
                                        </p>
                                        <div className="flex items-center justify-end gap-2">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                disabled={isDeleting}
                                                onClick={() => setConfirmingDeleteId(null)}
                                            >
                                                Manter
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="danger"
                                                loading={isDeleting}
                                                onClick={() => onDelete(appointment)}
                                            >
                                                Confirmar exclusão
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center justify-between gap-2">
                                        {canDelete ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={isBusy}
                                                leftIcon={
                                                    <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
                                                }
                                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                                onClick={() =>
                                                    setConfirmingDeleteId(appointment.id)
                                                }
                                            >
                                                Excluir
                                            </Button>
                                        ) : (
                                            <span />
                                        )}
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                loading={printingReceipt}
                                                disabled={isBusy || printingReceipt}
                                                leftIcon={
                                                    <Printer
                                                        className="h-3.5 w-3.5"
                                                        aria-hidden="true"
                                                    />
                                                }
                                                onClick={() => void handlePrintReceipt()}
                                            >
                                                {appointment.type === 'exam'
                                                    ? 'Imprimir guias do exame'
                                                    : 'Imprimir comprovante'}
                                            </Button>
                                            {canUpdate && (
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    disabled={isBusy}
                                                    leftIcon={
                                                        <Pencil
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    }
                                                    onClick={() => onEdit(appointment)}
                                                >
                                                    Editar / Reagendar
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )}
                        </div>
                    </div>
                </div>,
                document.body,
            )}
            <FinancialCheckoutModal
                open={checkoutModalOpen}
                onClose={() => setCheckoutModalOpen(false)}
                appointment={appointment}
                plannedServices={plannedServices}
                existingOrder={activeOrder}
                defaultBillingType={
                    linkedPatient?.coverageType === 'convenio' ? 'insurance' : 'private'
                }
            />
        </>
    );
}

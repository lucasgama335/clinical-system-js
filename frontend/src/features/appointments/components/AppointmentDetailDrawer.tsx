import { APP_ROUTES } from '@/app/router/routeMeta';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import {
    AlertTriangle,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    FileText,
    IdCard,
    Loader2,
    Pencil,
    Phone,
    Play,
    ShieldCheck,
    Timer,
    Trash2,
    User,
    X,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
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
import { APPOINTMENT_STATUS_DOT_STYLES } from './scheduleStyles';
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
    onEdit: (appointment: ApiAppointment) => void;
    onDelete: (appointment: ApiAppointment) => void;
}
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
    scheduled: {
        nextStatus: 'confirmed',
        label: 'Confirmar presença',
        icon: CheckCircle2,
    },
    rescheduled: {
        nextStatus: 'confirmed',
        label: 'Confirmar presença',
        icon: CheckCircle2,
    },
    confirmed: {
        nextStatus: 'waiting_room',
        label: 'Marcar aguardando atendimento',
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
    onEdit,
    onDelete,
}: AppointmentDetailDrawerProps) {
    const titleId = useId();
    const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
    const isOpen = Boolean(appointmentId);
    const {
        data: detail,
        isLoading: isLoadingDetail,
        isError: isDetailError,
        error: detailError,
        refetch: refetchDetail,
    } = useAppointmentDetail(appointmentId, isOpen);
    const appointment = detail ?? fallbackAppointment;
    const linkedPatient = detail?.linkedPatient ?? null;
    const confirmingDelete = Boolean(appointment && confirmingDeleteId === appointment.id);
    const isBusy = isUpdatingStatus || isDeleting;
    const handleClose = () => {
        if (suspendDismiss) return;
        setConfirmingDeleteId(null);
        onClose();
    };
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isBusy && !suspendDismiss) {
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
    }, [isOpen, isBusy, suspendDismiss, onClose]);
    if (!isOpen || !appointment || typeof document === 'undefined') return null;
    const duration = getDurationMinutes(appointment.startTime, appointment.endTime);
    const nextStep = NEXT_WORKFLOW_STEP[appointment.status];
    const NextStepIcon = nextStep?.icon;
    const isScheduleOwner = Boolean(currentUserId && appointment.professionalId === currentUserId);
    return createPortal(
        <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget && !isBusy && !suspendDismiss) {
                    handleClose();
                }
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="relative flex max-h-[92dvh] sm:max-h-[88dvh] w-full sm:max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
                <div
                    className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden shrink-0"
                    aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={appointment.patientName} size="lg" />
                        <div className="min-w-0">
                            <h2
                                id={titleId}
                                className="font-display text-base font-semibold text-slate-950 dark:text-white truncate"
                            >
                                {appointment.patientName}
                            </h2>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'h-2 w-2 rounded-full shrink-0',
                                        APPOINTMENT_STATUS_DOT_STYLES[appointment.status],
                                    )}
                                />
                                <span className="font-medium">
                                    {APPOINTMENT_STATUS_LABELS[appointment.status]}
                                </span>
                                <span className="text-slate-400 dark:text-slate-500">·</span>
                                <span>{APPOINTMENT_TYPE_LABELS[appointment.type]}</span>
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={isBusy || suspendDismiss}
                        onClick={handleClose}
                        aria-label="Fechar detalhes"
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                    >
                        <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                </div>
                <div className="sidebar-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-6">
                    {isDetailError && (
                        <div
                            role="alert"
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                        >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span className="truncate">{getApiErrorMessage(detailError)}</span>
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
                    {canUpdate &&
                        nextStep &&
                        NextStepIcon &&
                        (nextStep.nextStatus !== 'in_progress' || isScheduleOwner) && (
                            <div className="space-y-2">
                                <Button
                                    type="button"
                                    size="lg"
                                    className="w-full"
                                    loading={isUpdatingStatus}
                                    disabled={isDeleting}
                                    leftIcon={
                                        <NextStepIcon className="h-4 w-4" aria-hidden="true" />
                                    }
                                    onClick={() => onChangeStatus(appointment, nextStep.nextStatus)}
                                >
                                    {nextStep.label}
                                </Button>
                            </div>
                        )}
                    <dl className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/60">
                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                            <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Data</span>
                            </dt>
                            <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                                {formatDateBr(appointment.date)}
                                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    {formatDayHeading(appointment.date).split(',')[0]}
                                </span>
                            </dd>
                        </div>
                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                            <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Horário</span>
                            </dt>
                            <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                {appointment.startTime} – {appointment.endTime}
                                <span className="ml-1.5 font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                                    ({formatDurationLabel(duration)})
                                </span>
                            </dd>
                        </div>
                        {appointment.status === 'completed' &&
                            appointment.attendanceDurationSeconds !== null && (
                                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                    <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                        <Timer className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        <span>Tempo de atendimento</span>
                                    </dt>
                                    <dd className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-300 text-right">
                                        {formatAttendanceDuration(
                                            appointment.attendanceDurationSeconds,
                                        )}
                                        {(() => {
                                            const startedTime = formatClinicTimeFromIso(
                                                appointment.inProgressAt,
                                            );
                                            const finishedTime = formatClinicTimeFromIso(
                                                appointment.completedAt,
                                            );
                                            if (!startedTime || !finishedTime) return null;
                                            return (
                                                <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                                    {startedTime} – {finishedTime}
                                                </span>
                                            );
                                        })()}
                                    </dd>
                                </div>
                            )}
                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                            <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>Profissional</span>
                            </dt>
                            <dd className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                                {appointment.professionalName}
                            </dd>
                        </div>
                        {appointment.departmentName && (
                            <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                <dt className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                                    <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>Departamento</span>
                                </dt>
                                <dd className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                                    {appointment.departmentName}
                                </dd>
                            </div>
                        )}
                    </dl>
                    {appointment.patientId && (
                        <section className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    {canViewPatients
                                        ? 'Ficha rápida do paciente'
                                        : 'Prontuário do paciente'}
                                </h3>
                                <Link
                                    to={APP_ROUTES.patientRecord(appointment.patientId)}
                                    onClick={handleClose}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200 whitespace-nowrap"
                                >
                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Abrir prontuário</span>
                                </Link>
                            </div>
                            {canViewPatients && isLoadingDetail && !linkedPatient ? (
                                <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                                    <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>Carregando dados do paciente...</span>
                                </div>
                            ) : canViewPatients && linkedPatient ? (
                                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                                            <span>Telefone</span>
                                        </span>
                                        <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                                            {formatPhoneMask(linkedPatient.phone)}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                            <IdCard className="h-3.5 w-3.5" aria-hidden="true" />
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
                                            {linkedPatient.coverageType === 'convenio'
                                                ? `${linkedPatient.insuranceName || 'Convênio'}${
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
                            ) : null}
                        </section>
                    )}
                    {canUpdate && (
                        <section className="space-y-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Alterar situação
                            </h3>
                            <div className="grid grid-cols-2 gap-1.5">
                                {ALL_APPOINTMENT_STATUSES.map((st) => {
                                    const active = appointment.status === st;
                                    const isStartRestricted =
                                        st === 'in_progress' && !isScheduleOwner && !active;
                                    return (
                                        <button
                                            key={st}
                                            type="button"
                                            disabled={isBusy || active || isStartRestricted}
                                            title={
                                                isStartRestricted
                                                    ? 'Apenas o dono da agenda pode iniciar o atendimento'
                                                    : undefined
                                            }
                                            onClick={() => onChangeStatus(appointment, st)}
                                            aria-pressed={active}
                                            className={cn(
                                                'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap',
                                                active
                                                    ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            <span
                                                aria-hidden="true"
                                                className={cn(
                                                    'h-2 w-2 rounded-full shrink-0',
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
                    )}
                    <section className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Observações do agendamento
                        </h3>
                        <p className="rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            {appointment.notes ||
                                'Nenhuma observação registrada para este horário.'}
                        </p>
                    </section>
                </div>
                {(canDelete || canUpdate) && (
                    <div className="border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                        {confirmingDelete ? (
                            <div className="space-y-2.5">
                                <p className="text-xs font-medium text-red-700 dark:text-red-300">
                                    Deseja remover este agendamento permanentemente da agenda?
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
                                        onClick={() => setConfirmingDeleteId(appointment.id)}
                                    >
                                        Excluir
                                    </Button>
                                ) : (
                                    <span />
                                )}
                                <div className="flex items-center gap-2">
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
                )}
            </div>
        </div>,
        document.body,
    );
}

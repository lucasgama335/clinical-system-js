import { QUEUE_PRIORITY_BADGE_CLASSES } from '@/features/queue-panel/utils/queuePanelUtils';
import { Avatar } from '@/shared/components/ui/Avatar';
import { cn } from '@/shared/utils/cn';
import { CheckCircle2, ChevronRight, Clock, Loader2, MessageCircle, Play } from 'lucide-react';
import { useState } from 'react';
import type { ApiAppointment, AppointmentStatus } from '../types';
import {
    APPOINTMENT_STATUS_LABELS,
    APPOINTMENT_TYPE_LABELS,
    formatAttendanceDuration,
    formatDurationLabel,
    getDurationMinutes,
} from '../utils/scheduleUtils';
import {
    APPOINTMENT_ROW_ACCENT_STYLES,
    APPOINTMENT_ROW_TINT_STYLES,
    APPOINTMENT_STATUS_BADGE_STYLES,
    APPOINTMENT_STATUS_DOT_STYLES,
} from './scheduleStyles';

// Situações "Agendado"/"Remarcado" não têm confirmação manual aqui: a confirmação é feita
// pelo paciente através do link enviado por WhatsApp (botão "Confirmar por WhatsApp").
const QUICK_NEXT_ACTION: Partial<
    Record<
        AppointmentStatus,
        { status: AppointmentStatus; label: string; icon: typeof CheckCircle2 }
    >
> = {
    confirmed: { status: 'waiting_room', label: 'Aguardando', icon: Clock },
    waiting_room: { status: 'in_progress', label: 'Iniciar', icon: Play },
    in_progress: { status: 'completed', label: 'Concluir', icon: CheckCircle2 },
};

interface AppointmentRowProps {
    appointment: ApiAppointment;
    isSelected: boolean;
    hasOverlap: boolean;
    canUpdateItem: boolean;
    canStartItem: boolean;
    isUpdatingStatus: boolean;
    isAnyMutating: boolean;
    onSelect: (appointment: ApiAppointment) => void;
    onQuickStatusChange: (appointment: ApiAppointment, status: AppointmentStatus) => void;
    onWhatsappConfirm?: (appointment: ApiAppointment) => void;
}

export function AppointmentRow({
    appointment,
    isSelected,
    hasOverlap,
    canUpdateItem,
    canStartItem,
    isUpdatingStatus,
    isAnyMutating,
    onSelect,
    onQuickStatusChange,
    onWhatsappConfirm,
}: AppointmentRowProps) {
    const [nowMs] = useState(() => Date.now());
    const duration = getDurationMinutes(appointment.startTime, appointment.endTime);
    const quickNext = QUICK_NEXT_ACTION[appointment.status];
    const QuickIcon = quickNext?.icon;
    const isAwaitingWhatsappConfirmation =
        (appointment.status === 'scheduled' || appointment.status === 'rescheduled') &&
        new Date(appointment.startsAt).getTime() > nowMs;
    const isCancelled = appointment.status === 'cancelled';
    const isWaitlist = appointment.status === 'waitlist';

    return (
        <div
            data-status={appointment.status}
            className={cn(
                'group relative flex flex-col gap-2 py-3 pl-5 pr-4 transition-colors sm:flex-row sm:items-center sm:gap-3 sm:pl-6 sm:pr-5',
                APPOINTMENT_ROW_TINT_STYLES[appointment.status],
                isSelected &&
                    'opacity-100 bg-brand-50/70 ring-1 ring-inset ring-brand-200/70 dark:bg-brand-500/15 dark:ring-brand-500/25',
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'absolute inset-y-0 left-0 w-1',
                    APPOINTMENT_ROW_ACCENT_STYLES[appointment.status],
                )}
            />
            <button
                type="button"
                onClick={() => onSelect(appointment)}
                aria-label={`${appointment.patientName}, ${appointment.startTime} às ${appointment.endTime}, ${APPOINTMENT_TYPE_LABELS[appointment.type]}, ${APPOINTMENT_STATUS_LABELS[appointment.status]}`}
                className="flex flex-1 flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/70"
            >
                <div className="flex sm:flex-col items-baseline sm:items-start justify-between sm:justify-center sm:w-31 shrink-0">
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-white whitespace-nowrap">
                        {appointment.startTime}
                        <span className="font-normal text-slate-400 dark:text-slate-500">
                            {' '}
                            – {appointment.endTime}
                        </span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDurationLabel(duration)}
                    </span>
                </div>

                <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
                    <Avatar
                        name={appointment.patientName}
                        src={appointment.patientAvatarUrl}
                        size="sm"
                        className={cn('mt-0.5 sm:mt-0', isWaitlist && 'opacity-80')}
                    />
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span
                                className={cn(
                                    'font-display text-sm font-semibold text-slate-950 dark:text-white',
                                    isCancelled &&
                                        'line-through text-slate-500 dark:text-slate-400',
                                    isWaitlist && 'font-medium text-slate-700 dark:text-slate-300',
                                )}
                            >
                                {appointment.patientName}
                            </span>
                            {appointment.queueTicket && (
                                <span
                                    title={`Senha ${appointment.queueTicket.ticketCode}`}
                                    className={cn(
                                        'inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums',
                                        QUEUE_PRIORITY_BADGE_CLASSES[
                                            appointment.queueTicket.priority
                                        ],
                                    )}
                                >
                                    {appointment.queueTicket.ticketCode}
                                </span>
                            )}
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none',
                                    APPOINTMENT_STATUS_BADGE_STYLES[appointment.status],
                                )}
                            >
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'h-1.5 w-1.5 shrink-0 rounded-full',
                                        APPOINTMENT_STATUS_DOT_STYLES[appointment.status],
                                        appointment.status === 'in_progress' &&
                                            'motion-safe:animate-pulse',
                                    )}
                                />
                                <span>{APPOINTMENT_STATUS_LABELS[appointment.status]}</span>
                            </span>
                            {appointment.status === 'completed' &&
                                appointment.attendanceDurationSeconds !== null && (
                                    <span
                                        title="Tempo total de atendimento"
                                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50/80 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                                    >
                                        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>
                                            {formatAttendanceDuration(
                                                appointment.attendanceDurationSeconds,
                                            )}
                                        </span>
                                    </span>
                                )}
                            {hasOverlap &&
                                !isCancelled &&
                                appointment.status !== 'no_show' &&
                                !isWaitlist && (
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                        <span
                                            aria-hidden="true"
                                            className="hidden sm:inline text-slate-300 dark:text-slate-600 text-xs"
                                        >
                                            ·
                                        </span>
                                        <span>Horário simultâneo</span>
                                    </span>
                                )}
                        </div>

                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                {APPOINTMENT_TYPE_LABELS[appointment.type]}
                            </span>
                            {' · '}
                            <span>{appointment.professionalName}</span>
                            {appointment.departmentName ? ` · ${appointment.departmentName}` : ''}
                            {appointment.notes ? ` · ${appointment.notes}` : ''}
                        </p>
                    </div>
                </div>
            </button>

            <div className="flex items-center justify-end gap-2 shrink-0 pt-1 sm:pt-0">
                {canUpdateItem && isAwaitingWhatsappConfirmation && onWhatsappConfirm && (
                    <button
                        type="button"
                        disabled={isAnyMutating}
                        onClick={() => onWhatsappConfirm(appointment)}
                        className="inline-flex min-h-8.5 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-medium text-emerald-800 hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200 dark:hover:border-emerald-500/60 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer whitespace-nowrap"
                    >
                        <MessageCircle
                            className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                        />
                        <span>Confirmar por WhatsApp</span>
                    </button>
                )}
                {canUpdateItem &&
                    quickNext &&
                    QuickIcon &&
                    (quickNext.status !== 'in_progress' || canStartItem) && (
                        <button
                            type="button"
                            disabled={isAnyMutating}
                            onClick={() => onQuickStatusChange(appointment, quickNext.status)}
                            className="inline-flex min-h-8.5 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:border-brand-400 hover:bg-brand-50/50 hover:text-brand-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-brand-500/60 dark:hover:bg-brand-500/15 dark:hover:text-brand-100 transition-colors cursor-pointer whitespace-nowrap"
                        >
                            {isUpdatingStatus ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                                <QuickIcon
                                    className="h-3.5 w-3.5 text-brand-700 dark:text-brand-300"
                                    aria-hidden="true"
                                />
                            )}
                            <span>{quickNext.label}</span>
                        </button>
                    )}
                <button
                    type="button"
                    onClick={() => onSelect(appointment)}
                    aria-label={`Ver detalhes de ${appointment.patientName}`}
                    className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-300 group-hover:text-slate-500 hover:bg-slate-100 dark:text-slate-600 dark:group-hover:text-slate-400 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}

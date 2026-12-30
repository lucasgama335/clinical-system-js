import { cn } from '@/shared/utils/cn';
import type { ApiAppointment, AppointmentStatus } from '../../types';
import {
    ALL_APPOINTMENT_STATUSES,
    APPOINTMENT_STATUS_LABELS,
    formatAttendanceDuration,
} from '../../utils/scheduleUtils';
import { APPOINTMENT_STATUS_DOT_STYLES } from '../scheduleStyles';

interface AppointmentStatusTabProps {
    appointment: ApiAppointment;
    isScheduleOwner: boolean;
    isBusy: boolean;
    waitingRoomTime: string | null;
    inProgressTime: string | null;
    completedTime: string | null;
    onChangeStatus: (appointment: ApiAppointment, status: AppointmentStatus) => void;
}

export function AppointmentStatusTab({
    appointment,
    isScheduleOwner,
    isBusy,
    waitingRoomTime,
    inProgressTime,
    completedTime,
    onChangeStatus,
}: AppointmentStatusTabProps) {
    return (
        <div role="tabpanel" className="space-y-5">
            <section className="space-y-3">
                <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Alterar situação do agendamento
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Selecione abaixo a nova etapa do fluxo de recepção e atendimento.
                    </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
                                <span className="truncate">{APPOINTMENT_STATUS_LABELS[st]}</span>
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
                            appointment.attendanceDurationSeconds !== null && (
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
    );
}

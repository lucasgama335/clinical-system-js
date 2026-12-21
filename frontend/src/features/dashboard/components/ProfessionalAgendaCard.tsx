import { APP_ROUTES } from '@/app/router/routeMeta';
import type { ApiAppointment, AppointmentStatus } from '@/features/appointments/types';
import { APPOINTMENT_TYPE_LABELS } from '@/features/appointments/utils/scheduleUtils';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { AlertCircle, ArrowRight, CalendarDays, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

type AgendaView = 'today' | 'upcoming';

const STATUS_TONE: Record<AppointmentStatus, string> = {
    scheduled: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    rescheduled: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
    confirmed: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
    waiting_room: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
    in_progress: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
    completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
    cancelled: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
    no_show: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
    waitlist: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

const AGENDA_STATUS_LABELS: Record<AppointmentStatus, string> = {
    scheduled: 'Agendado',
    rescheduled: 'Remarcado',
    confirmed: 'Confirmado',
    waiting_room: 'Aguardando',
    in_progress: 'Em atendimento',
    completed: 'Atendido',
    cancelled: 'Cancelado',
    no_show: 'Faltou',
    waitlist: 'Lista de espera',
};

function AppointmentRow({
    appointment,
    showDate,
}: {
    appointment: ApiAppointment;
    showDate: boolean;
}) {
    const time = appointment.startTime || '--:--';
    return (
        <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div className="w-14 shrink-0 text-right">
                <p className="font-display text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                    {time}
                </p>
                {showDate && (
                    <p className="mt-0.5 text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                        {formatDateBr(appointment.date)}
                    </p>
                )}
            </div>
            <span
                className="h-8 w-px shrink-0 bg-slate-200 dark:bg-slate-800"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                    {appointment.patientName}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {APPOINTMENT_TYPE_LABELS[appointment.type]}
                    {appointment.departmentName ? ` · ${appointment.departmentName}` : ''}
                </p>
            </div>
            <span
                className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                    STATUS_TONE[appointment.status],
                )}
            >
                {AGENDA_STATUS_LABELS[appointment.status]}
            </span>
        </li>
    );
}

function AgendaLoadingSkeleton() {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Carregando agenda">
            {Array.from({ length: 4 }).map((_, index) => (
                <div
                    key={index}
                    className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60"
                />
            ))}
        </div>
    );
}

export interface ProfessionalAgendaCardProps {
    todayIso: string;
    weekEndIso: string;
    todayAppointments: readonly ApiAppointment[];
    upcomingAppointments: readonly ApiAppointment[];
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
}

export function ProfessionalAgendaCard({
    todayIso,
    weekEndIso,
    todayAppointments,
    upcomingAppointments,
    isLoading,
    isError,
    error,
    onRetry,
}: ProfessionalAgendaCardProps) {
    const [view, setView] = useState<AgendaView>('today');
    const items = view === 'today' ? todayAppointments : upcomingAppointments;
    const visibleItems = items.slice(0, 6);
    const remainingCount = Math.max(0, items.length - visibleItems.length);

    const subtitle =
        view === 'today'
            ? `Hoje · ${formatDateBr(todayIso)}`
            : `Próximos 7 dias · até ${formatDateBr(weekEndIso)}`;

    return (
        <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                        Agenda
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div
                        className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-950/70"
                        role="group"
                        aria-label="Período da agenda"
                    >
                        {(
                            [
                                { id: 'today' as const, label: 'Hoje' },
                                { id: 'upcoming' as const, label: 'Próximos 7 dias' },
                            ]
                        ).map((option) => {
                            const active = view === option.id;
                            return (
                                <button
                                    key={option.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setView(option.id)}
                                    className={cn(
                                        'min-h-8 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition-colors',
                                        active
                                            ? 'bg-white text-brand-700 shadow-xs dark:bg-slate-900 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    {option.label}
                                </button>
                            );
                        })}
                    </div>
                    <Link
                        to={APP_ROUTES.appointments}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                    >
                        Abrir agenda
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                </div>
            </header>

            <div className="mt-4 flex-1">
                {isLoading ? (
                    <AgendaLoadingSkeleton />
                ) : isError && items.length === 0 ? (
                    <div className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/20 dark:text-red-300">
                        <p className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Não foi possível carregar sua agenda.</span>
                        </p>
                        <p className="text-red-600 dark:text-red-300">
                            {getApiErrorMessage(error)}
                        </p>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="min-h-8 px-2.5 text-xs"
                            onClick={onRetry}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                ) : items.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-800">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            <CalendarDays className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {view === 'today'
                                ? 'Sem atendimentos hoje'
                                : 'Nenhum agendamento nos próximos 7 dias'}
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                            {view === 'today'
                                ? 'Sua agenda do dia está livre no momento.'
                                : 'Quando houver novos agendamentos, eles aparecerão aqui.'}
                        </p>
                        {view === 'today' && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="mt-4 min-h-8 px-3 text-xs"
                                onClick={() => setView('upcoming')}
                            >
                                Ver próximos 7 dias
                            </Button>
                        )}
                    </div>
                ) : (
                    <>
                        {isError && (
                            <p
                                role="alert"
                                className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                            >
                                Não foi possível atualizar a agenda agora. Exibindo os últimos dados
                                disponíveis.
                            </p>
                        )}
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {visibleItems.map((appointment) => (
                                <AppointmentRow
                                    key={appointment.id}
                                    appointment={appointment}
                                    showDate={view === 'upcoming'}
                                />
                            ))}
                        </ul>
                        {remainingCount > 0 && (
                            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-slate-800/70 dark:text-slate-400">
                                +{remainingCount}{' '}
                                {view === 'today'
                                    ? remainingCount === 1
                                        ? 'atendimento hoje'
                                        : 'atendimentos hoje'
                                    : remainingCount === 1
                                      ? 'agendamento nos próximos 7 dias'
                                      : 'agendamentos nos próximos 7 dias'}
                            </p>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}

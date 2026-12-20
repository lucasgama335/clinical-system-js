import { Avatar } from '@/shared/components/ui/Avatar';
import { cn } from '@/shared/utils/cn';
import { ChevronRight, Clock, Plus } from 'lucide-react';
import type { ApiAppointment, AppointmentsDailySummary, AppointmentStatus } from '../types';
import { APPOINTMENT_TYPE_LABELS, getTodayIsoDate } from '../utils/scheduleUtils';

interface DailySummaryBannerProps {
    selectedDate: string;
    selectedProfessionalName?: string;
    selectedStatus: AppointmentStatus | 'all';
    metrics: AppointmentsDailySummary;
    canCreate: boolean;
    onSelectStatusFilter: (status: AppointmentStatus | 'all') => void;
    onInspectAppointment: (appointment: ApiAppointment) => void;
    onQuickCreate: (date: string, startTime?: string) => void;
}

export function DailySummaryBanner({
    selectedDate,
    selectedProfessionalName,
    selectedStatus,
    metrics,
    canCreate,
    onSelectStatusFilter,
    onInspectAppointment,
    onQuickCreate,
}: DailySummaryBannerProps) {
    const isToday = selectedDate === getTodayIsoDate();
    const shortDate = `${selectedDate.slice(8, 10)}/${selectedDate.slice(5, 7)}`;

    const handleToggleMetricFilter = (target: AppointmentStatus | 'all') => {
        if (target === 'all') {
            onSelectStatusFilter('all');
            return;
        }
        onSelectStatusFilter(selectedStatus === target ? 'all' : target);
    };

    const statItems: {
        id: AppointmentStatus | 'all';
        label: string;
        value: number;
        valueClass: string;
        dotClass?: string;
    }[] = [
        {
            id: 'all',
            label: 'Atendimentos',
            value: metrics.totalActive,
            valueClass: 'text-slate-950 dark:text-white',
        },
        {
            id: 'confirmed',
            label: 'Confirmados',
            value: metrics.confirmedCount,
            valueClass: 'text-emerald-700 dark:text-emerald-400',
            dotClass: 'bg-emerald-500',
        },
        {
            id: 'waiting_room',
            label: 'Aguardando',
            value: metrics.waitingRoomCount,
            valueClass: 'text-violet-700 dark:text-violet-400',
            dotClass: 'bg-violet-500',
        },
        {
            id: 'in_progress',
            label: 'Em Atendimento',
            value: metrics.inProgressCount,
            valueClass: 'text-amber-700 dark:text-amber-400',
            dotClass: 'bg-amber-500',
        },
    ];

    return (
        <section
            aria-label="Resumo operacional do dia"
            className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
        >
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_370px] divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800">
                <div className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Resumo do dia
                            </span>
                            <span className="font-mono text-[11px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                                {isToday ? `Hoje · ${shortDate}` : shortDate}
                            </span>
                            {selectedProfessionalName && (
                                <span className="text-[11px] font-medium text-brand-700 dark:text-brand-300 truncate">
                                    · {selectedProfessionalName}
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            {metrics.scheduledCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleMetricFilter('scheduled')}
                                    aria-pressed={selectedStatus === 'scheduled'}
                                    className={cn(
                                        'text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selectedStatus === 'scheduled'
                                            ? 'text-brand-700 underline underline-offset-4 dark:text-brand-300'
                                            : 'text-sky-700 hover:text-sky-900 dark:text-sky-400 dark:hover:text-sky-300',
                                    )}
                                >
                                    <span className="font-mono tabular-nums font-semibold">
                                        {metrics.scheduledCount}
                                    </span>{' '}
                                    {metrics.scheduledCount === 1 ? 'agendado' : 'agendados'}
                                </button>
                            )}
                            {metrics.rescheduledCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleMetricFilter('rescheduled')}
                                    aria-pressed={selectedStatus === 'rescheduled'}
                                    className={cn(
                                        'text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selectedStatus === 'rescheduled'
                                            ? 'text-brand-700 underline underline-offset-4 dark:text-brand-300'
                                            : 'text-indigo-700 hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300',
                                    )}
                                >
                                    <span className="font-mono tabular-nums font-semibold">
                                        {metrics.rescheduledCount}
                                    </span>{' '}
                                    {metrics.rescheduledCount === 1 ? 'remarcado' : 'remarcados'}
                                </button>
                            )}
                            {metrics.waitlistCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleMetricFilter('waitlist')}
                                    aria-pressed={selectedStatus === 'waitlist'}
                                    className={cn(
                                        'text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selectedStatus === 'waitlist'
                                            ? 'text-brand-700 underline underline-offset-4 dark:text-brand-300'
                                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    <span className="font-mono tabular-nums font-semibold">
                                        {metrics.waitlistCount}
                                    </span>{' '}
                                    em espera
                                </button>
                            )}
                            {metrics.noShowCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleMetricFilter('no_show')}
                                    aria-pressed={selectedStatus === 'no_show'}
                                    className={cn(
                                        'text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selectedStatus === 'no_show'
                                            ? 'text-brand-700 underline underline-offset-4 dark:text-brand-300'
                                            : 'text-orange-700 hover:text-orange-900 dark:text-orange-400 dark:hover:text-orange-300',
                                    )}
                                >
                                    <span className="font-mono tabular-nums font-semibold">
                                        {metrics.noShowCount}
                                    </span>{' '}
                                    {metrics.noShowCount === 1 ? 'falta' : 'faltas'}
                                </button>
                            )}
                            {metrics.completedCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => handleToggleMetricFilter('completed')}
                                    aria-pressed={selectedStatus === 'completed'}
                                    className={cn(
                                        'text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                        selectedStatus === 'completed'
                                            ? 'text-brand-700 underline underline-offset-4 dark:text-brand-300'
                                            : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                                    )}
                                >
                                    <span className="font-mono tabular-nums font-semibold">
                                        {metrics.completedCount}
                                    </span>{' '}
                                    {metrics.completedCount === 1 ? 'atendido' : 'atendidos'}
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {statItems.map((item) => {
                            const active =
                                item.id === 'all'
                                    ? selectedStatus === 'all'
                                    : selectedStatus === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleToggleMetricFilter(item.id)}
                                    aria-pressed={active}
                                    className={cn(
                                        'flex flex-col items-start rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer',
                                        active && item.id !== 'all'
                                            ? 'bg-slate-100 ring-1 ring-slate-300 dark:bg-slate-800 dark:ring-slate-600'
                                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        {item.dotClass && (
                                            <span
                                                aria-hidden="true"
                                                className={cn(
                                                    'h-1.5 w-1.5 rounded-full shrink-0',
                                                    item.dotClass,
                                                )}
                                            />
                                        )}
                                        <span className="truncate">{item.label}</span>
                                    </span>
                                    <span
                                        className={cn(
                                            'mt-0.5 font-mono text-xl font-bold leading-none tabular-nums',
                                            item.valueClass,
                                        )}
                                    >
                                        {item.value}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="flex items-stretch">
                    {metrics.nextPending ? (
                        <button
                            type="button"
                            onClick={() => onInspectAppointment(metrics.nextPending!)}
                            className="group w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <Avatar
                                    name={metrics.nextPending.patientName}
                                    src={metrics.nextPending.patientAvatarUrl}
                                    size="sm"
                                    className="shrink-0"
                                />
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <Clock
                                            className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400"
                                            aria-hidden="true"
                                        />
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-400">
                                            Próximo · Aguardando
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                                            {metrics.nextPending.startTime}–
                                            {metrics.nextPending.endTime}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-sm font-semibold text-slate-950 dark:text-white truncate">
                                        {metrics.nextPending.patientName}
                                    </p>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        {APPOINTMENT_TYPE_LABELS[metrics.nextPending.type]} ·{' '}
                                        {metrics.nextPending.professionalName}
                                    </p>
                                </div>
                            </div>

                            <ChevronRight
                                className="h-4 w-4 text-slate-300 group-hover:text-slate-600 dark:text-slate-600 dark:group-hover:text-slate-300 transition-colors shrink-0"
                                aria-hidden="true"
                            />
                        </button>
                    ) : (
                        <div className="w-full flex items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                    Próximo atendimento
                                </p>
                                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                                    Nenhum paciente aguardando atendimento.
                                </p>
                            </div>
                            {canCreate && (
                                <button
                                    type="button"
                                    onClick={() => onQuickCreate(selectedDate, '09:00')}
                                    className="inline-flex min-h-8.5 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-brand-400 hover:text-brand-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-brand-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Agendar</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

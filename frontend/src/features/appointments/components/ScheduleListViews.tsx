import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { ArrowUpRight, CalendarPlus, Clock, Moon, Plus, Sun, Sunrise } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ApiAppointment, AppointmentStatus } from '../types';
import {
    findOverlappingAppointmentIds,
    formatDayHeading,
    getMonthCalendarCells,
    getTodayIsoDate,
    getWeekDays,
    parseIsoDate,
    timeToMinutes,
} from '../utils/scheduleUtils';
import { AppointmentRow } from './AppointmentRow';
function formatShortDayTitle(isoDate: string): {
    dayNum: string;
    weekday: string;
    monthShort: string;
} {
    const date = parseIsoDate(isoDate);
    const weekdayRaw = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date);
    const monthRaw = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
        .format(date)
        .replace('.', '');
    return {
        dayNum: String(date.getDate()).padStart(2, '0'),
        weekday: weekdayRaw.charAt(0).toUpperCase() + weekdayRaw.slice(1),
        monthShort: monthRaw,
    };
}
interface AgendaListViewBaseProps {
    appointments: readonly ApiAppointment[];
    selectedAppointmentId: string | null;
    canCreateInSelectedContext: boolean;
    canUpdateAppointment: (appointment: ApiAppointment) => boolean;
    canStartAppointment: (appointment: ApiAppointment) => boolean;
    mutatingAppointmentId: string | null;
    onSelectAppointment: (appointment: ApiAppointment) => void;
    onQuickCreate: (date: string, startTime: string) => void;
    onQuickStatusChange: (appointment: ApiAppointment, status: AppointmentStatus) => void;
    onWhatsappConfirm: (appointment: ApiAppointment) => void;
}
interface DayAgendaListViewProps extends AgendaListViewBaseProps {
    selectedDate: string;
}
interface ShiftDefinition {
    id: 'morning' | 'afternoon' | 'evening';
    label: string;
    rangeLabel: string;
    defaultStart: string;
    icon: typeof Sunrise;
    matches: (startTime: string) => boolean;
}
const DAY_SHIFTS: readonly ShiftDefinition[] = [
    {
        id: 'morning',
        label: 'Manhã',
        rangeLabel: 'Até 11:59',
        defaultStart: '09:00',
        icon: Sunrise,
        matches: (time) => timeToMinutes(time) < 12 * 60,
    },
    {
        id: 'afternoon',
        label: 'Tarde',
        rangeLabel: '12:00 – 17:59',
        defaultStart: '14:00',
        icon: Sun,
        matches: (time) => {
            const m = timeToMinutes(time);
            return m >= 12 * 60 && m < 18 * 60;
        },
    },
    {
        id: 'evening',
        label: 'Noite',
        rangeLabel: 'A partir de 18:00',
        defaultStart: '18:30',
        icon: Moon,
        matches: (time) => timeToMinutes(time) >= 18 * 60,
    },
];
export function DayAgendaListView({
    selectedDate,
    appointments,
    selectedAppointmentId,
    canCreateInSelectedContext,
    canUpdateAppointment,
    canStartAppointment,
    mutatingAppointmentId,
    onSelectAppointment,
    onQuickCreate,
    onQuickStatusChange,
    onWhatsappConfirm,
}: DayAgendaListViewProps) {
    const todayIso = getTodayIsoDate();
    const isToday = selectedDate === todayIso;
    const overlapIds = useMemo(() => findOverlappingAppointmentIds(appointments), [appointments]);
    const { groupedShifts, waitlistItems } = useMemo(() => {
        const scheduledAppointments: ApiAppointment[] = [];
        const waitlist: ApiAppointment[] = [];
        for (const apt of appointments) {
            if (apt.status === 'waitlist') {
                waitlist.push(apt);
            } else {
                scheduledAppointments.push(apt);
            }
        }
        const shifts = DAY_SHIFTS.map((shift) => ({
            shift,
            items: scheduledAppointments.filter((apt) => shift.matches(apt.startTime)),
        })).filter(({ shift, items }) => shift.id !== 'evening' || items.length > 0);
        return { groupedShifts: shifts, waitlistItems: waitlist };
    }, [appointments]);
    if (appointments.length === 0) {
        return (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <Clock className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-4 font-display text-base font-semibold text-slate-950 dark:text-white">
                    Nenhum agendamento para {isToday ? 'hoje' : 'esta data'}
                </h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    {formatDayHeading(selectedDate)} está livre com os filtros atuais.
                    {canCreateInSelectedContext
                        ? ' Clique abaixo para registrar um novo agendamento.'
                        : ''}
                </p>
                {canCreateInSelectedContext && (
                    <div className="mt-5 flex items-center justify-center">
                        <Button
                            type="button"
                            size="sm"
                            leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => onQuickCreate(selectedDate, '09:00')}
                        >
                            Novo agendamento
                        </Button>
                    </div>
                )}
            </div>
        );
    }
    return (
        <div className="space-y-4">
            {groupedShifts.map(({ shift, items }) => {
                const ShiftIcon = shift.icon;
                return (
                    <section
                        key={shift.id}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    >
                        <header className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 sm:px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                            <div className="flex items-center gap-2 min-w-0">
                                <ShiftIcon
                                    className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0"
                                    aria-hidden="true"
                                />
                                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {shift.label}
                                </h2>
                                <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500 hidden sm:inline">
                                    {shift.rangeLabel}
                                </span>
                                <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-700 text-xs"
                                >
                                    ·
                                </span>
                                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                    {items.length} {items.length === 1 ? 'horário' : 'horários'}
                                </span>
                            </div>
                            {canCreateInSelectedContext && (
                                <button
                                    type="button"
                                    onClick={() => onQuickCreate(selectedDate, shift.defaultStart)}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Agendar</span>
                                </button>
                            )}
                        </header>
                        {items.length === 0 ? (
                            <div className="px-4 sm:px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                                <span>
                                    Sem agendamentos previstos para o turno da{' '}
                                    {shift.label.toLowerCase()}.
                                </span>
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-200/75 dark:divide-slate-800/90">
                                {items.map((apt) => (
                                    <AppointmentRow
                                        key={apt.id}
                                        appointment={apt}
                                        isSelected={apt.id === selectedAppointmentId}
                                        hasOverlap={overlapIds.has(apt.id)}
                                        canUpdateItem={canUpdateAppointment(apt)}
                                        canStartItem={canStartAppointment(apt)}
                                        isUpdatingStatus={mutatingAppointmentId === apt.id}
                                        isAnyMutating={mutatingAppointmentId !== null}
                                        onSelect={onSelectAppointment}
                                        onQuickStatusChange={onQuickStatusChange}
                                        onWhatsappConfirm={onWhatsappConfirm}
                                    />
                                ))}
                            </div>
                        )}
                    </section>
                );
            })}
            {waitlistItems.length > 0 && (
                <section
                    aria-label="Lista de Espera"
                    className="overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
                >
                    <header className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 sm:px-5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                        <div className="flex items-center gap-2 min-w-0">
                            <Clock
                                className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0"
                                aria-hidden="true"
                            />
                            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                                Lista de Espera
                            </h2>
                            <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-700 text-xs"
                            >
                                ·
                            </span>
                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                {waitlistItems.length}{' '}
                                {waitlistItems.length === 1 ? 'paciente' : 'pacientes'}
                            </span>
                        </div>
                    </header>
                    <div className="divide-y divide-slate-200/75 dark:divide-slate-800/90">
                        {waitlistItems.map((apt) => (
                            <AppointmentRow
                                key={apt.id}
                                appointment={apt}
                                isSelected={apt.id === selectedAppointmentId}
                                hasOverlap={false}
                                canUpdateItem={canUpdateAppointment(apt)}
                                canStartItem={canStartAppointment(apt)}
                                isUpdatingStatus={mutatingAppointmentId === apt.id}
                                isAnyMutating={mutatingAppointmentId !== null}
                                onSelect={onSelectAppointment}
                                onQuickStatusChange={onQuickStatusChange}
                                onWhatsappConfirm={onWhatsappConfirm}
                            />
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
interface WeekAgendaListViewProps extends AgendaListViewBaseProps {
    selectedDate: string;
    onSelectDate: (isoDate: string) => void;
    onOpenDayView: (isoDate: string) => void;
}
export function WeekAgendaListView({
    selectedDate,
    appointments,
    selectedAppointmentId,
    canCreateInSelectedContext,
    canUpdateAppointment,
    canStartAppointment,
    mutatingAppointmentId,
    onSelectDate,
    onOpenDayView,
    onSelectAppointment,
    onQuickCreate,
    onQuickStatusChange,
    onWhatsappConfirm,
}: WeekAgendaListViewProps) {
    const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
    const [focusedDayIso, setFocusedDayIso] = useState<string | null>(null);
    const overlapIds = useMemo(() => findOverlappingAppointmentIds(appointments), [appointments]);
    const weekContainsFocused =
        focusedDayIso !== null && weekDays.some((d) => d.iso === focusedDayIso);
    const activeFocusedDay = weekContainsFocused ? focusedDayIso : null;
    const appointmentsByDay = useMemo(() => {
        const map: Record<string, ApiAppointment[]> = {};
        for (const day of weekDays) {
            map[day.iso] = [];
        }
        for (const apt of appointments) {
            if (map[apt.date]) {
                map[apt.date].push(apt);
            }
        }
        return map;
    }, [weekDays, appointments]);
    const displayedDays = useMemo(() => {
        if (activeFocusedDay) {
            return weekDays.filter((d) => d.iso === activeFocusedDay);
        }
        return weekDays.filter((d) => (appointmentsByDay[d.iso]?.length ?? 0) > 0);
    }, [weekDays, activeFocusedDay, appointmentsByDay]);
    const freeDays = useMemo(
        () => weekDays.filter((d) => (appointmentsByDay[d.iso]?.length ?? 0) === 0),
        [weekDays, appointmentsByDay],
    );
    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-7 gap-1">
                    {weekDays.map((day) => {
                        const count = appointmentsByDay[day.iso]?.length ?? 0;
                        const isFilteredDay = activeFocusedDay === day.iso;
                        const isActiveSelection = !activeFocusedDay && day.iso === selectedDate;
                        return (
                            <button
                                key={day.iso}
                                type="button"
                                onClick={() => {
                                    if (activeFocusedDay === day.iso) {
                                        setFocusedDayIso(null);
                                    } else {
                                        setFocusedDayIso(day.iso);
                                        onSelectDate(day.iso);
                                    }
                                }}
                                aria-pressed={isFilteredDay}
                                className={cn(
                                    'flex flex-col items-center justify-center rounded-lg px-1 py-2 text-center transition-colors cursor-pointer',
                                    isFilteredDay
                                        ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                        : day.isToday
                                          ? 'bg-brand-50/80 text-brand-900 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-100 dark:ring-brand-500/35'
                                          : isActiveSelection
                                            ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                                            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70',
                                )}
                            >
                                <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                                    {day.dayShort}
                                </span>
                                <span className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums">
                                    {day.dayNumber}
                                </span>
                                <span
                                    className={cn(
                                        'mt-0.5 font-mono text-[10px] tabular-nums whitespace-nowrap',
                                        isFilteredDay
                                            ? 'opacity-90'
                                            : count > 0
                                              ? 'text-brand-700 dark:text-brand-300 font-semibold'
                                              : 'opacity-45',
                                    )}
                                >
                                    {count === 0 ? 'Livre' : `${count} atend.`}
                                </span>
                            </button>
                        );
                    })}
                </div>
                {activeFocusedDay && (
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 px-2 pt-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                        <span>Exibindo apenas {formatDayHeading(activeFocusedDay)}.</span>
                        <button
                            type="button"
                            onClick={() => setFocusedDayIso(null)}
                            className="font-semibold text-brand-700 hover:underline dark:text-brand-300 cursor-pointer whitespace-nowrap"
                        >
                            Ver toda a semana
                        </button>
                    </div>
                )}
            </div>
            {displayedDays.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
                    <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Nenhum agendamento nesta semana
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Clique em qualquer dia acima ou crie um novo agendamento para iniciar a
                        pauta semanal.
                    </p>
                    {canCreateInSelectedContext && (
                        <div className="mt-4">
                            <Button
                                type="button"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => onQuickCreate(selectedDate, '09:00')}
                            >
                                Novo agendamento
                            </Button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-4">
                    {displayedDays.map((day) => {
                        const items = appointmentsByDay[day.iso] ?? [];
                        const title = formatShortDayTitle(day.iso);
                        return (
                            <section
                                key={day.iso}
                                className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                            >
                                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-4 sm:px-5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span
                                            className={cn(
                                                'inline-flex h-9 w-9 items-center justify-center rounded-lg font-mono text-sm font-bold tabular-nums shrink-0',
                                                day.isToday
                                                    ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                                    : 'border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
                                            )}
                                        >
                                            {title.dayNum}
                                        </span>
                                        <div className="min-w-0">
                                            <div className="flex items-baseline gap-2">
                                                <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white truncate">
                                                    {title.weekday}
                                                </h2>
                                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                                    {title.dayNum} de {title.monthShort}
                                                </span>
                                                {day.isToday && (
                                                    <>
                                                        <span
                                                            aria-hidden="true"
                                                            className="text-slate-300 dark:text-slate-600"
                                                        >
                                                            ·
                                                        </span>
                                                        <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                                                            Hoje
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                            <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                                {items.length}{' '}
                                                {items.length === 1
                                                    ? 'agendamento'
                                                    : 'agendamentos'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {canCreateInSelectedContext && (
                                            <button
                                                type="button"
                                                onClick={() => onQuickCreate(day.iso, '09:00')}
                                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15 transition-colors cursor-pointer whitespace-nowrap"
                                            >
                                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                                <span>Agendar</span>
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onOpenDayView(day.iso)}
                                            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                            <span>Abrir dia</span>
                                            <ArrowUpRight
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </div>
                                </header>
                                {items.length === 0 ? (
                                    <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-5 text-xs text-slate-500 dark:text-slate-400">
                                        <span>Nenhum horário agendado neste dia.</span>
                                        {canCreateInSelectedContext && (
                                            <button
                                                type="button"
                                                onClick={() => onQuickCreate(day.iso, '09:00')}
                                                className="font-semibold text-brand-700 hover:underline dark:text-brand-300 cursor-pointer whitespace-nowrap"
                                            >
                                                Reservar às 09:00
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="divide-y divide-slate-200/75 dark:divide-slate-800/90">
                                        {items.map((apt) => (
                                            <AppointmentRow
                                                key={apt.id}
                                                appointment={apt}
                                                isSelected={apt.id === selectedAppointmentId}
                                                hasOverlap={overlapIds.has(apt.id)}
                                                canUpdateItem={canUpdateAppointment(apt)}
                                                canStartItem={canStartAppointment(apt)}
                                                isUpdatingStatus={mutatingAppointmentId === apt.id}
                                                isAnyMutating={mutatingAppointmentId !== null}
                                                onSelect={onSelectAppointment}
                                                onQuickStatusChange={onQuickStatusChange}
                                                onWhatsappConfirm={onWhatsappConfirm}
                                            />
                                        ))}
                                    </div>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}
            {!activeFocusedDay && freeDays.length > 0 && displayedDays.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                        Dias livres nesta semana:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {freeDays.map((day) => (
                            <button
                                key={day.iso}
                                type="button"
                                disabled={!canCreateInSelectedContext}
                                onClick={() => onQuickCreate(day.iso, '09:00')}
                                title={
                                    canCreateInSelectedContext
                                        ? `Agendar em ${day.dayShort} ${day.dayNumber}`
                                        : `${day.dayShort} ${day.dayNumber}`
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-700 hover:border-brand-400 hover:text-brand-800 disabled:cursor-default disabled:hover:border-slate-200 disabled:hover:text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-brand-500/60 dark:hover:text-brand-200 transition-colors cursor-pointer whitespace-nowrap"
                            >
                                <span className="font-sans font-medium">{day.dayShort}</span>
                                <span>{day.dayNumber}</span>
                                {canCreateInSelectedContext && (
                                    <Plus className="h-3 w-3 opacity-60" aria-hidden="true" />
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
interface MonthAgendaListViewProps extends AgendaListViewBaseProps {
    selectedDate: string;
    onOpenDayView: (isoDate: string) => void;
}
interface MonthWeekBucket {
    index: number;
    startIso: string;
    endIso: string;
    label: string;
    count: number;
}
export function MonthAgendaListView({
    selectedDate,
    appointments,
    selectedAppointmentId,
    canCreateInSelectedContext,
    canUpdateAppointment,
    canStartAppointment,
    mutatingAppointmentId,
    onOpenDayView,
    onSelectAppointment,
    onQuickCreate,
    onQuickStatusChange,
    onWhatsappConfirm,
}: MonthAgendaListViewProps) {
    const monthKey = selectedDate.slice(0, 7);
    const todayIso = getTodayIsoDate();
    const [weekSelection, setWeekSelection] = useState<{
        monthKey: string;
        index: number | 'all';
    }>({ monthKey, index: 'all' });
    const selectedWeekIndex = weekSelection.monthKey === monthKey ? weekSelection.index : 'all';
    const monthAppointments = useMemo(
        () => appointments.filter((apt) => apt.date.startsWith(monthKey)),
        [appointments, monthKey],
    );
    const weekBuckets = useMemo<MonthWeekBucket[]>(() => {
        const cells = getMonthCalendarCells(selectedDate);
        const buckets: MonthWeekBucket[] = [];
        for (let i = 0; i < cells.length; i += 7) {
            const slice = cells.slice(i, i + 7);
            const inMonth = slice.filter((c) => c.inCurrentMonth);
            if (inMonth.length === 0) continue;
            const startIso = inMonth[0].iso;
            const endIso = inMonth[inMonth.length - 1].iso;
            const startDay = String(inMonth[0].dayNumber).padStart(2, '0');
            const endDay = String(inMonth[inMonth.length - 1].dayNumber).padStart(2, '0');
            const count = monthAppointments.filter(
                (apt) => apt.date >= startIso && apt.date <= endIso,
            ).length;
            buckets.push({
                index: buckets.length,
                startIso,
                endIso,
                label: startDay === endDay ? `Dia ${startDay}` : `${startDay}–${endDay}`,
                count,
            });
        }
        return buckets;
    }, [selectedDate, monthAppointments]);
    const filteredAppointments = useMemo(() => {
        if (selectedWeekIndex === 'all') return monthAppointments;
        const bucket = weekBuckets[selectedWeekIndex];
        if (!bucket) return monthAppointments;
        return monthAppointments.filter(
            (apt) => apt.date >= bucket.startIso && apt.date <= bucket.endIso,
        );
    }, [monthAppointments, weekBuckets, selectedWeekIndex]);
    const overlapIds = useMemo(
        () => findOverlappingAppointmentIds(filteredAppointments),
        [filteredAppointments],
    );
    const groupedByDate = useMemo(() => {
        const map = new Map<string, ApiAppointment[]>();
        for (const apt of filteredAppointments) {
            const list = map.get(apt.date);
            if (list) list.push(apt);
            else map.set(apt.date, [apt]);
        }
        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [filteredAppointments]);
    const selectedDateHasAppointments = useMemo(
        () => groupedByDate.some(([iso]) => iso === selectedDate),
        [groupedByDate, selectedDate],
    );
    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 overflow-x-auto sidebar-scroll pb-0.5">
                    <button
                        type="button"
                        onClick={() => setWeekSelection({ monthKey, index: 'all' })}
                        aria-pressed={selectedWeekIndex === 'all'}
                        className={cn(
                            'flex flex-col items-start rounded-lg px-3 py-2 text-left transition-colors cursor-pointer whitespace-nowrap shrink-0',
                            selectedWeekIndex === 'all'
                                ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                        )}
                    >
                        <span className="text-xs font-semibold">Mês inteiro</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-80">
                            {monthAppointments.length}{' '}
                            {monthAppointments.length === 1 ? 'agendamento' : 'agendamentos'}
                        </span>
                    </button>
                    {weekBuckets.map((bucket) => {
                        const active = selectedWeekIndex === bucket.index;
                        return (
                            <button
                                key={bucket.startIso}
                                type="button"
                                onClick={() => setWeekSelection({ monthKey, index: bucket.index })}
                                aria-pressed={active}
                                className={cn(
                                    'flex flex-col items-start rounded-lg px-3 py-2 text-left transition-colors cursor-pointer whitespace-nowrap shrink-0',
                                    active
                                        ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                            >
                                <span className="text-xs font-semibold">
                                    Sem. {bucket.index + 1}{' '}
                                    <span className="font-mono font-normal opacity-80">
                                        ({bucket.label})
                                    </span>
                                </span>
                                <span
                                    className={cn(
                                        'font-mono text-[10px] tabular-nums',
                                        active
                                            ? 'opacity-90'
                                            : bucket.count > 0
                                              ? 'text-brand-700 dark:text-brand-300 font-semibold'
                                              : 'opacity-50',
                                    )}
                                >
                                    {bucket.count === 0 ? 'Livre' : `${bucket.count} atend.`}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
            {!selectedDateHasAppointments && selectedDate.startsWith(monthKey) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/75 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                    <span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                            {formatDayHeading(selectedDate)}
                        </span>{' '}
                        não possui agendamentos registrados.
                    </span>
                    {canCreateInSelectedContext && (
                        <button
                            type="button"
                            onClick={() => onQuickCreate(selectedDate, '09:00')}
                            className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline dark:text-brand-300 cursor-pointer whitespace-nowrap"
                        >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Agendar neste dia</span>
                        </button>
                    )}
                </div>
            )}
            {groupedByDate.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900">
                    <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Nenhum agendamento neste período
                    </p>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Selecione outro período no mini-calendário ou adicione um novo agendamento.
                    </p>
                    {canCreateInSelectedContext && (
                        <div className="mt-4">
                            <Button
                                type="button"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => onQuickCreate(selectedDate, '09:00')}
                            >
                                Novo agendamento
                            </Button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-4">
                    {groupedByDate.map(([isoDate, items]) => {
                        const title = formatShortDayTitle(isoDate);
                        const isToday = isoDate === todayIso;
                        const isSelectedDay = isoDate === selectedDate;
                        return (
                            <section
                                key={isoDate}
                                className={cn(
                                    'overflow-hidden rounded-xl border bg-white dark:bg-slate-900',
                                    isSelectedDay
                                        ? 'border-brand-300 dark:border-brand-500/50'
                                        : 'border-slate-200 dark:border-slate-800',
                                )}
                            >
                                <header
                                    className={cn(
                                        'flex flex-wrap items-center justify-between gap-3 border-b px-4 sm:px-5 py-2.5',
                                        isSelectedDay
                                            ? 'border-brand-200/80 bg-brand-50/45 dark:border-brand-500/25 dark:bg-brand-500/10'
                                            : 'border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50',
                                    )}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span
                                            className={cn(
                                                'inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums shrink-0',
                                                isToday
                                                    ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                                    : isSelectedDay
                                                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                                                      : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
                                            )}
                                        >
                                            {title.dayNum}
                                        </span>
                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                                            <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                                                {title.weekday}, {title.dayNum} de{' '}
                                                {title.monthShort}
                                            </h2>
                                            {isToday && (
                                                <>
                                                    <span
                                                        aria-hidden="true"
                                                        className="text-slate-300 dark:text-slate-600"
                                                    >
                                                        ·
                                                    </span>
                                                    <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                                                        Hoje
                                                    </span>
                                                </>
                                            )}
                                            <span
                                                aria-hidden="true"
                                                className="text-slate-300 dark:text-slate-600"
                                            >
                                                ·
                                            </span>
                                            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                                {items.length}{' '}
                                                {items.length === 1 ? 'horário' : 'horários'}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {canCreateInSelectedContext && (
                                            <button
                                                type="button"
                                                onClick={() => onQuickCreate(isoDate, '09:00')}
                                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15 transition-colors cursor-pointer whitespace-nowrap"
                                            >
                                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                                <span>Agendar</span>
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => onOpenDayView(isoDate)}
                                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                        >
                                            <span>Ver dia</span>
                                            <ArrowUpRight
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </div>
                                </header>
                                <div className="divide-y divide-slate-200/75 dark:divide-slate-800/90">
                                    {items.map((apt) => (
                                        <AppointmentRow
                                            key={apt.id}
                                            appointment={apt}
                                            isSelected={apt.id === selectedAppointmentId}
                                            hasOverlap={overlapIds.has(apt.id)}
                                            canUpdateItem={canUpdateAppointment(apt)}
                                            canStartItem={canStartAppointment(apt)}
                                            isUpdatingStatus={mutatingAppointmentId === apt.id}
                                            isAnyMutating={mutatingAppointmentId !== null}
                                            onSelect={onSelectAppointment}
                                            onQuickStatusChange={onQuickStatusChange}
                                            onWhatsappConfirm={onWhatsappConfirm}
                                        />
                                    ))}
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

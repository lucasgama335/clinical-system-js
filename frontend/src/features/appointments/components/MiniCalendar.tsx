import { cn } from '@/shared/utils/cn';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import {
    addMonthsIso,
    formatMonthHeading,
    getMonthCalendarCells,
    getTodayIsoDate,
} from '../utils/scheduleUtils';

const WEEKDAY_INITIALS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'] as const;

interface MiniCalendarProps {
    selectedDate: string;
    browsedMonthIso: string;
    onBrowseMonth: (nextMonthIso: string) => void;
    onSelectDate: (isoDate: string) => void;
    appointmentCountByDate: Readonly<Record<string, number>>;
}

export function MiniCalendar({
    selectedDate,
    browsedMonthIso,
    onBrowseMonth,
    onSelectDate,
    appointmentCountByDate,
}: MiniCalendarProps) {
    const cells = useMemo(() => getMonthCalendarCells(browsedMonthIso), [browsedMonthIso]);
    const monthLabel = useMemo(() => formatMonthHeading(browsedMonthIso), [browsedMonthIso]);
    const todayIso = getTodayIsoDate();
    const isShowingCurrentMonth = browsedMonthIso.slice(0, 7) === todayIso.slice(0, 7);

    return (
        <div aria-label="Mini calendário">
            <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {monthLabel}
                </h2>
                <div className="flex items-center gap-0.5 shrink-0">
                    {!isShowingCurrentMonth && (
                        <button
                            type="button"
                            onClick={() => {
                                onBrowseMonth(todayIso);
                                onSelectDate(todayIso);
                            }}
                            className="px-2 py-1 rounded-md text-[11px] font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15 transition-colors cursor-pointer whitespace-nowrap"
                        >
                            Hoje
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => onBrowseMonth(addMonthsIso(browsedMonthIso, -1))}
                        aria-label="Mês anterior"
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
                    >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => onBrowseMonth(addMonthsIso(browsedMonthIso, 1))}
                        aria-label="Próximo mês"
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
                    >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-7 gap-y-1 text-center mb-1">
                {WEEKDAY_INITIALS.map((day, idx) => (
                    <span
                        key={`${day}-${idx}`}
                        className="text-[11px] font-semibold uppercase text-slate-400 dark:text-slate-500 select-none py-1"
                    >
                        {day}
                    </span>
                ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
                {cells.map((cell) => {
                    const isSelected = cell.iso === selectedDate;
                    const count = appointmentCountByDate[cell.iso] ?? 0;
                    const hasAppointments = count > 0;
                    const countLabel =
                        count === 0
                            ? 'sem agendamentos'
                            : count === 1
                              ? '1 agendamento'
                              : `${count} agendamentos`;

                    return (
                        <button
                            key={cell.iso}
                            type="button"
                            onClick={() => onSelectDate(cell.iso)}
                            aria-pressed={isSelected}
                            title={`${cell.dayNumber}: ${countLabel}`}
                            aria-label={`${cell.dayNumber} — ${countLabel}`}
                            className={cn(
                                'relative mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer',
                                isSelected &&
                                    'border-2 border-slate-900 font-bold shadow-xs dark:border-white',
                                hasAppointments
                                    ? cn(
                                          isSelected
                                              ? 'bg-brand-100 text-brand-950 dark:bg-brand-500/30 dark:text-white'
                                              : 'bg-brand-100 text-brand-900 font-semibold hover:bg-brand-200/80 dark:bg-brand-500/25 dark:text-brand-100 dark:hover:bg-brand-500/35',
                                          !cell.inCurrentMonth && !isSelected && 'opacity-65',
                                      )
                                    : isSelected
                                      ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                                      : cell.isToday
                                        ? 'text-brand-700 hover:bg-slate-100 dark:text-brand-300 dark:hover:bg-slate-800'
                                        : cell.inCurrentMonth
                                          ? 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                                          : 'text-slate-400 hover:bg-slate-100/70 dark:text-slate-600 dark:hover:bg-slate-800/60',
                                cell.isToday &&
                                    !isSelected &&
                                    'ring-1 ring-inset ring-brand-500 font-bold',
                            )}
                        >
                            <span>{cell.dayNumber}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

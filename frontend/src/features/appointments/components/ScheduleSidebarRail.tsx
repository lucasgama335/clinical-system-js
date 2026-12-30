import { Avatar } from '@/shared/components/ui/Avatar';
import { cn } from '@/shared/utils/cn';
import { Star } from 'lucide-react';
import type { AppointmentProfessionalOption, AppointmentStatus } from '../types';
import { MiniCalendar } from './MiniCalendar';
import { APPOINTMENT_STATUS_DOT_STYLES } from './scheduleStyles';

export interface StatusFilterOption {
    id: AppointmentStatus | 'all';
    label: string;
}

interface ScheduleSidebarRailProps {
    selectedDate: string;
    browsedMonthIso: string;
    onBrowseMonth: (iso: string) => void;
    onSelectDate: (iso: string) => void;
    countByDate: Record<string, number>;
    hasMultipleProfessionals: boolean;
    favoriteProfessionals: readonly AppointmentProfessionalOption[];
    selectedProfessionalId: string | null;
    countByProfessional: Record<string, number>;
    onSelectFavoriteProfessional: (profId: string) => void;
    onToggleFavoriteProfessional: (profId: string) => void;
    selectedStatus: AppointmentStatus | 'all';
    countByStatus: Record<string, number> | undefined;
    activeStatusOptions: readonly StatusFilterOption[];
    otherStatusOptions: readonly StatusFilterOption[];
    onSelectStatus: (status: AppointmentStatus | 'all') => void;
    onCloseMobileRail?: () => void;
}

function StatusFilterButton({
    label,
    count,
    dotClass,
    active,
    onClick,
}: {
    label: string;
    count: number;
    dotClass: string;
    active: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn(
                'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
        >
            <span className="inline-flex items-center gap-2 min-w-0">
                <span aria-hidden="true" className={cn('h-2 w-2 rounded-full shrink-0', dotClass)} />
                <span className="truncate">{label}</span>
            </span>
            <span className="font-mono tabular-nums text-[11px] opacity-75 shrink-0">{count}</span>
        </button>
    );
}

export function ScheduleSidebarRail({
    selectedDate,
    browsedMonthIso,
    onBrowseMonth,
    onSelectDate,
    countByDate,
    hasMultipleProfessionals,
    favoriteProfessionals,
    selectedProfessionalId,
    countByProfessional,
    onSelectFavoriteProfessional,
    onToggleFavoriteProfessional,
    selectedStatus,
    countByStatus,
    activeStatusOptions,
    otherStatusOptions,
    onSelectStatus,
    onCloseMobileRail,
}: ScheduleSidebarRailProps) {
    return (
        <div className="space-y-6">
            <MiniCalendar
                selectedDate={selectedDate}
                browsedMonthIso={browsedMonthIso}
                onBrowseMonth={onBrowseMonth}
                onSelectDate={(iso) => {
                    onSelectDate(iso);
                    onCloseMobileRail?.();
                }}
                appointmentCountByDate={selectedProfessionalId ? countByDate : {}}
            />
            {hasMultipleProfessionals && (
                <div className="border-t border-slate-200/80 pt-4 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <Star
                                className="h-3.5 w-3.5 text-amber-500 fill-current shrink-0"
                                aria-hidden="true"
                            />
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                                Favoritos
                            </p>
                            {favoriteProfessionals.length > 0 && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                                    {favoriteProfessionals.length}
                                </span>
                            )}
                        </div>
                    </div>

                    {favoriteProfessionals.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            Clique em ★ no seletor de agenda para fixar profissionais aqui.
                        </p>
                    ) : (
                        <ul className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                            {favoriteProfessionals.map((prof) => {
                                const isActive = selectedProfessionalId === prof.id;
                                return (
                                    <li key={prof.id} className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onSelectFavoriteProfessional(prof.id);
                                                onCloseMobileRail?.();
                                            }}
                                            aria-pressed={isActive}
                                            className={cn(
                                                'flex-1 min-w-0 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer text-left',
                                                isActive
                                                    ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            <span className="flex items-center gap-2 min-w-0">
                                                <Avatar
                                                    name={prof.name}
                                                    src={prof.avatarUrl}
                                                    size="sm"
                                                    className="h-7 w-7 text-[10px] shrink-0"
                                                />
                                                <span className="truncate">{prof.name}</span>
                                            </span>
                                            <span
                                                className={cn(
                                                    'font-mono tabular-nums text-[11px] shrink-0',
                                                    isActive
                                                        ? 'opacity-85'
                                                        : 'text-slate-400 dark:text-slate-500',
                                                )}
                                            >
                                                {countByProfessional[prof.id] ?? 0}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onToggleFavoriteProfessional(prof.id)}
                                            aria-label={`Remover ${prof.name} dos favoritos`}
                                            title="Remover dos favoritos"
                                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
                                        >
                                            <Star
                                                className="h-3.5 w-3.5 fill-current"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}
            {selectedProfessionalId && (
                <div className="border-t border-slate-200/80 pt-4 dark:border-slate-800 space-y-3">
                    <div className="space-y-1">
                        <StatusFilterButton
                            label="Todas as situações"
                            count={countByStatus ? (countByStatus.all ?? 0) : 0}
                            dotClass="bg-slate-400"
                            active={selectedStatus === 'all'}
                            onClick={() => onSelectStatus('all')}
                        />
                    </div>
                    <div className="space-y-1">
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Ativos do dia
                        </p>
                        {activeStatusOptions.map((opt) => (
                            <StatusFilterButton
                                key={opt.id}
                                label={opt.label}
                                count={countByStatus ? (countByStatus[opt.id] ?? 0) : 0}
                                dotClass={
                                    opt.id === 'all'
                                        ? 'bg-slate-400'
                                        : APPOINTMENT_STATUS_DOT_STYLES[opt.id]
                                }
                                active={selectedStatus === opt.id}
                                onClick={() => onSelectStatus(opt.id)}
                            />
                        ))}
                    </div>
                    <div className="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Finalizados e outros
                        </p>
                        {otherStatusOptions.map((opt) => (
                            <StatusFilterButton
                                key={opt.id}
                                label={opt.label}
                                count={countByStatus ? (countByStatus[opt.id] ?? 0) : 0}
                                dotClass={
                                    opt.id === 'all'
                                        ? 'bg-slate-400'
                                        : APPOINTMENT_STATUS_DOT_STYLES[opt.id]
                                }
                                active={selectedStatus === opt.id}
                                onClick={() => onSelectStatus(opt.id)}
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

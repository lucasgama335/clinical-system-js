import type { AppointmentStatus } from '../types';

export const APPOINTMENT_STATUS_TEXT_STYLES: Record<AppointmentStatus, string> = {
    scheduled: 'text-sky-700 dark:text-sky-300',
    rescheduled: 'text-indigo-700 dark:text-indigo-300',
    confirmed: 'text-emerald-700 dark:text-emerald-400',
    waiting_room: 'text-violet-700 dark:text-violet-300',
    in_progress: 'text-amber-700 dark:text-amber-400',
    completed: 'text-slate-500 dark:text-slate-400',
    no_show: 'text-orange-700 dark:text-orange-400',
    cancelled: 'text-rose-600 dark:text-rose-400',
    waitlist: 'text-slate-500 dark:text-slate-400 italic',
};

export const APPOINTMENT_STATUS_DOT_STYLES: Record<AppointmentStatus, string> = {
    scheduled: 'bg-sky-500',
    rescheduled: 'bg-indigo-500',
    confirmed: 'bg-emerald-500',
    waiting_room: 'bg-violet-500',
    in_progress: 'bg-amber-500',
    completed: 'bg-slate-400',
    no_show: 'bg-orange-500',
    cancelled: 'bg-rose-500',
    waitlist: 'bg-slate-400/70',
};

export const APPOINTMENT_ROW_TINT_STYLES: Record<AppointmentStatus, string> = {
    scheduled: 'hover:bg-slate-50/90 dark:hover:bg-slate-800/45',
    rescheduled: 'hover:bg-slate-50/90 dark:hover:bg-slate-800/45',
    confirmed: 'hover:bg-slate-50/90 dark:hover:bg-slate-800/45',
    waiting_room:
        'bg-violet-50/35 hover:bg-violet-50/65 dark:bg-violet-500/[0.06] dark:hover:bg-violet-500/[0.11]',
    in_progress:
        'bg-amber-50/40 hover:bg-amber-50/75 dark:bg-amber-500/[0.06] dark:hover:bg-amber-500/[0.11]',
    completed: 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40',
    no_show: 'opacity-80 hover:opacity-100 hover:bg-slate-50/80 dark:hover:bg-slate-800/40',
    cancelled: 'opacity-70 hover:opacity-95 hover:bg-slate-50/80 dark:hover:bg-slate-800/40',
    waitlist:
        'opacity-55 hover:opacity-85 bg-slate-50/40 hover:bg-slate-50/80 dark:bg-slate-950/30 dark:hover:bg-slate-800/35',
};

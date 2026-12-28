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
    completed: 'bg-teal-600 dark:bg-teal-400',
    no_show: 'bg-orange-500',
    cancelled: 'bg-rose-500',
    waitlist: 'bg-slate-400/70',
};

export const APPOINTMENT_STATUS_BADGE_STYLES: Record<AppointmentStatus, string> = {
    scheduled:
        'border-sky-200/90 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200',
    rescheduled:
        'border-indigo-200/90 bg-indigo-50 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200',
    confirmed:
        'border-emerald-200/90 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200',
    waiting_room:
        'border-violet-200/90 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200',
    in_progress:
        'border-amber-300/90 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200',
    completed:
        'border-teal-200/90 bg-teal-50 text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-200',
    no_show:
        'border-orange-200/90 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-200',
    cancelled:
        'border-rose-200/90 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200',
    waitlist:
        'border-dashed border-slate-300 bg-slate-100/80 text-slate-600 dark:border-slate-600 dark:bg-slate-800/70 dark:text-slate-300',
};

export const APPOINTMENT_ROW_ACCENT_STYLES: Record<AppointmentStatus, string> = {
    scheduled: 'bg-sky-500',
    rescheduled: 'bg-indigo-500',
    confirmed: 'bg-emerald-500',
    waiting_room: 'bg-violet-500',
    in_progress: 'bg-amber-500',
    completed: 'bg-teal-600 dark:bg-teal-400',
    no_show: 'bg-orange-500',
    cancelled: 'bg-rose-500',
    waitlist: 'bg-slate-400/70',
};

export const APPOINTMENT_ROW_TINT_STYLES: Record<AppointmentStatus, string> = {
    scheduled:
        'bg-sky-50/35 hover:bg-sky-50/65 dark:bg-sky-500/[0.05] dark:hover:bg-sky-500/[0.09]',
    rescheduled:
        'bg-indigo-50/35 hover:bg-indigo-50/65 dark:bg-indigo-500/[0.05] dark:hover:bg-indigo-500/[0.09]',
    confirmed:
        'bg-emerald-50/35 hover:bg-emerald-50/65 dark:bg-emerald-500/[0.05] dark:hover:bg-emerald-500/[0.09]',
    waiting_room:
        'bg-violet-50/50 hover:bg-violet-50/75 dark:bg-violet-500/[0.07] dark:hover:bg-violet-500/[0.12]',
    in_progress:
        'bg-amber-50/55 hover:bg-amber-50/80 dark:bg-amber-500/[0.08] dark:hover:bg-amber-500/[0.13]',
    completed:
        'bg-teal-50/25 hover:bg-teal-50/50 dark:bg-teal-500/[0.04] dark:hover:bg-teal-500/[0.08]',
    no_show:
        'bg-orange-50/40 opacity-85 hover:bg-orange-50/60 hover:opacity-100 dark:bg-orange-500/[0.05] dark:hover:bg-orange-500/[0.09]',
    cancelled:
        'bg-rose-50/40 opacity-75 hover:bg-rose-50/60 hover:opacity-95 dark:bg-rose-500/[0.05] dark:hover:bg-rose-500/[0.09]',
    waitlist:
        'bg-slate-50/70 opacity-80 hover:bg-slate-100/80 hover:opacity-100 dark:bg-slate-950/30 dark:hover:bg-slate-800/40',
};

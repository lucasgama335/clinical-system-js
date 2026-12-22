export const PREFERENCE_FOCUS_CLASSES =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600';

export const PREFERENCE_OPTION_BASE = `group relative flex w-full items-start rounded-xl border text-left transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${PREFERENCE_FOCUS_CLASSES}`;

export const PREFERENCE_OPTION_SELECTED =
    'border-brand-700 bg-brand-50/80 shadow-[0_1px_2px_rgba(24,40,76,0.08)] dark:border-brand-400 dark:bg-brand-500/15';

export const PREFERENCE_OPTION_IDLE =
    'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/70';

export const PREFERENCE_SELECTED_TITLE = 'text-brand-800 dark:text-brand-100';

export const PREFERENCE_IDLE_TITLE = 'text-slate-900 dark:text-white';

export const PREFERENCE_DESCRIPTION =
    'mt-0.5 block w-full text-xs leading-relaxed text-slate-600 dark:text-slate-400';

export const PREFERENCE_ICON_TILE =
    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1';

export const PREFERENCE_ICON_TILE_SELECTED =
    'bg-white/80 text-brand-700 ring-brand-200 dark:bg-slate-900/50 dark:text-brand-200 dark:ring-brand-400/30';

export const PREFERENCE_ICON_TILE_IDLE =
    'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700';

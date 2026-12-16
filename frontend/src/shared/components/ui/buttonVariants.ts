import { cn } from '@/shared/utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
    primary:
        'bg-brand-700 text-brand-fg hover:bg-brand-800 active:bg-brand-900 dark:bg-brand-600 dark:text-white dark:hover:bg-brand-500 shadow-xs border border-transparent',
    secondary:
        'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
    ghost: 'bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white border border-transparent',
    danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
    sm: 'min-h-[40px] px-3.5 text-xs font-medium rounded-lg gap-1.5',
    md: 'min-h-[44px] px-4 py-2 text-sm font-medium rounded-lg gap-2',
    lg: 'min-h-[48px] px-5 py-2.5 text-sm font-semibold rounded-xl gap-2',
};

export interface ButtonVariantsOptions {
    variant?: ButtonVariant;
    size?: ButtonSize;
    className?: string;
}

export function buttonVariants({
    variant = 'primary',
    size = 'md',
    className,
}: ButtonVariantsOptions = {}): string {
    return cn(
        'inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer select-none transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
    );
}

import { cn } from '@/shared/utils/cn';
import { Loader2, Search } from 'lucide-react';
import type { ComponentProps } from 'react';

export interface SearchInputProps extends Omit<ComponentProps<'input'>, 'type'> {
    loading?: boolean;
    surface?: 'card' | 'subtle';
    containerClassName?: string;
}

export function SearchInput({
    loading = false,
    surface = 'card',
    containerClassName,
    className,
    ref,
    ...props
}: SearchInputProps) {
    return (
        <div className={cn('relative', containerClassName)}>
            <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
            />
            <input
                ref={ref}
                type="search"
                className={cn(
                    'block w-full min-h-11 rounded-xl border pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 dark:text-slate-100',
                    surface === 'card'
                        ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        : 'border-slate-200 bg-slate-50 focus:bg-white dark:border-slate-700 dark:bg-slate-950',
                    loading ? 'pr-10' : 'pr-4',
                    className,
                )}
                {...props}
            />
            {loading && (
                <Loader2
                    className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                    aria-hidden="true"
                />
            )}
        </div>
    );
}

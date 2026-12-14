import { useState } from 'react';
import { cn } from '../../lib/cn';
import { getInitials } from '../../utils/rbac';

interface AvatarProps {
    name: string;
    src?: string;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    className?: string;
}

const TONE_CLASSES = [
    'bg-brand-100 text-brand-800 dark:bg-brand-500/25 dark:text-brand-200',
    'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
    'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
];

function pickTone(name: string): string {
    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
        hash = (hash * 31 + name.charCodeAt(i)) % TONE_CLASSES.length;
    }
    return TONE_CLASSES[Math.abs(hash) % TONE_CLASSES.length];
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
    const [failed, setFailed] = useState(false);

    const sizes = {
        sm: 'h-8 w-8 text-xs',
        md: 'h-10 w-10 text-xs',
        lg: 'h-12 w-12 text-sm',
        xl: 'h-16 w-16 text-lg',
    }[size];

    if (src && !failed) {
        return (
            <img
                src={src}
                alt={`Foto de ${name}`}
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
                className={cn(
                    'rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700',
                    sizes,
                    className,
                )}
            />
        );
    }

    return (
        <span
            aria-label={name}
            className={cn(
                'inline-flex items-center justify-center rounded-full font-display font-semibold shrink-0 select-none border border-slate-200/80 dark:border-slate-700',
                sizes,
                pickTone(name),
                className,
            )}
        >
            {getInitials(name)}
        </span>
    );
}

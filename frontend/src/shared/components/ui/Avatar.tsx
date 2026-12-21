import { useAuthenticatedAvatarSrc } from '@/features/uploads/hooks/useAuthenticatedAvatarSrc';
import { cn } from '@/shared/utils/cn';
import { getInitials } from '@/shared/utils/initials';
import { useState } from 'react';

interface AvatarProps {
    name: string;
    src?: string | null;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    className?: string;
}

const TONE_CLASSES = [
    'bg-brand-100 text-brand-800 dark:bg-brand-500/25 dark:text-brand-200',
    'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
    'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
] as const;

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
    sm: 'h-10 w-10 text-xs',
    md: 'h-12 w-12 text-sm',
    lg: 'h-14 w-14 text-base',
    xl: 'h-20 w-20 text-xl',
};

function pickTone(name: string): string {
    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
        hash = (hash * 31 + name.charCodeAt(i)) % TONE_CLASSES.length;
    }
    return TONE_CLASSES[Math.abs(hash) % TONE_CLASSES.length];
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
    const resolvedSrc = useAuthenticatedAvatarSrc(src);
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

    if (showImage && resolvedSrc) {
        return (
            <img
                src={resolvedSrc}
                alt={`Foto de ${name}`}
                referrerPolicy="no-referrer"
                onError={() => setFailedSrc(resolvedSrc)}
                className={cn(
                    'rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700',
                    SIZE_CLASSES[size],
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
                SIZE_CLASSES[size],
                pickTone(name),
                className,
            )}
        >
            {getInitials(name)}
        </span>
    );
}

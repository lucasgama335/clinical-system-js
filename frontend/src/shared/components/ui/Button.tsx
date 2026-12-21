import {
    buttonVariants,
    type ButtonSize,
    type ButtonVariant,
} from '@/shared/components/ui/buttonVariants';
import { Loader2 } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

export interface ButtonProps extends ComponentProps<'button'> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
}

export function Button({
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    disabled,
    className,
    children,
    type = 'button',
    ref,
    ...props
}: ButtonProps) {
    return (
        <button
            ref={ref}
            type={type}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            className={buttonVariants({ variant, size, className })}
            {...props}
        >
            {loading ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            ) : (
                leftIcon
            )}
            <span>{children}</span>
            {!loading && rightIcon}
        </button>
    );
}

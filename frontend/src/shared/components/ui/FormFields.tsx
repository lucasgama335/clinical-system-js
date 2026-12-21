import { cn } from '@/shared/utils/cn';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';

interface FieldBaseProps {
    label: string;
    labelAction?: ReactNode;
    error?: string;
    helperText?: string;
    requiredMark?: boolean;
}

function FieldFeedback({
    error,
    helperText,
    errorId,
    helperId,
}: {
    error?: string;
    helperText?: string;
    errorId: string;
    helperId: string;
}) {
    if (error) {
        return (
            <p
                id={errorId}
                role="alert"
                className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
            >
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
            </p>
        );
    }

    if (helperText) {
        return (
            <p id={helperId} className="text-xs text-slate-500 dark:text-slate-400">
                {helperText}
            </p>
        );
    }

    return null;
}

export interface InputProps extends ComponentProps<'input'>, FieldBaseProps {}

export function Input({
    label,
    labelAction,
    error,
    helperText,
    requiredMark,
    type = 'text',
    id,
    className,
    ref,
    ...props
}: InputProps) {
    const autoId = useId();
    const fieldId = id || autoId;
    const errorId = `${fieldId}-error`;
    const helperId = `${fieldId}-helper`;
    const [showPassword, setShowPassword] = useState(false);

    const isPassword = type === 'password';
    const resolvedType = isPassword && showPassword ? 'text' : type;
    const describedBy = error ? errorId : helperText ? helperId : undefined;

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <label
                    htmlFor={fieldId}
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                    {label}
                    {requiredMark && (
                        <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                            *
                        </span>
                    )}
                </label>
                {labelAction}
            </div>
            <div className="relative">
                <input
                    ref={ref}
                    id={fieldId}
                    type={resolvedType}
                    aria-invalid={Boolean(error) || undefined}
                    aria-describedby={describedBy}
                    className={cn(
                        'block w-full min-h-11 rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150',
                        'dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500',
                        error
                            ? 'border-red-500 focus:border-red-600 dark:border-red-500'
                            : 'border-slate-300 hover:border-slate-400 focus:border-brand-600 dark:border-slate-700 dark:hover:border-slate-600 dark:focus:border-brand-500',
                        isPassword && 'pr-11',
                        className,
                    )}
                    {...props}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer rounded-r-lg"
                    >
                        {showPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                    </button>
                )}
            </div>
            <FieldFeedback
                error={error}
                helperText={helperText}
                errorId={errorId}
                helperId={helperId}
            />
        </div>
    );
}

export interface SelectProps extends ComponentProps<'select'>, FieldBaseProps {}

export function Select({
    label,
    labelAction,
    error,
    helperText,
    requiredMark,
    id,
    className,
    children,
    ref,
    ...props
}: SelectProps) {
    const autoId = useId();
    const fieldId = id || autoId;
    const errorId = `${fieldId}-error`;
    const helperId = `${fieldId}-helper`;
    const describedBy = error ? errorId : helperText ? helperId : undefined;

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <label
                    htmlFor={fieldId}
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                    {label}
                    {requiredMark && (
                        <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                            *
                        </span>
                    )}
                </label>
                {labelAction}
            </div>
            <select
                ref={ref}
                id={fieldId}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={describedBy}
                className={cn(
                    'block w-full min-h-11 rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 transition-colors duration-150',
                    'dark:bg-slate-900 dark:text-slate-100',
                    error
                        ? 'border-red-500 dark:border-red-500'
                        : 'border-slate-300 hover:border-slate-400 focus:border-brand-600 dark:border-slate-700 dark:hover:border-slate-600 dark:focus:border-brand-500',
                    className,
                )}
                {...props}
            >
                {children}
            </select>
            <FieldFeedback
                error={error}
                helperText={helperText}
                errorId={errorId}
                helperId={helperId}
            />
        </div>
    );
}

export interface TextareaProps extends ComponentProps<'textarea'>, FieldBaseProps {}

export function Textarea({
    label,
    labelAction,
    error,
    helperText,
    requiredMark,
    id,
    className,
    rows = 3,
    ref,
    ...props
}: TextareaProps) {
    const autoId = useId();
    const fieldId = id || autoId;
    const errorId = `${fieldId}-error`;
    const helperId = `${fieldId}-helper`;
    const describedBy = error ? errorId : helperText ? helperId : undefined;

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <label
                    htmlFor={fieldId}
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                    {label}
                    {requiredMark && (
                        <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                            *
                        </span>
                    )}
                </label>
                {labelAction}
            </div>
            <textarea
                ref={ref}
                id={fieldId}
                rows={rows}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={describedBy}
                className={cn(
                    'block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors duration-150',
                    'dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500',
                    error
                        ? 'border-red-500 dark:border-red-500'
                        : 'border-slate-300 hover:border-slate-400 focus:border-brand-600 dark:border-slate-700 dark:hover:border-slate-600 dark:focus:border-brand-500',
                    className,
                )}
                {...props}
            />
            <FieldFeedback
                error={error}
                helperText={helperText}
                errorId={errorId}
                helperId={helperId}
            />
        </div>
    );
}

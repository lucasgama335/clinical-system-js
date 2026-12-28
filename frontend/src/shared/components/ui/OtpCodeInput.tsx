import { cn } from '@/shared/utils/cn';
import { AlertCircle } from 'lucide-react';
import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

const OTP_LENGTH = 6;

interface OtpCodeInputProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    onBlur?: () => void;
    error?: string;
    disabled?: boolean;
    requiredMark?: boolean;
    autoFocus?: boolean;
}

function splitDigits(value: string): string[] {
    return Array.from({ length: OTP_LENGTH }, (_, index) => {
        const char = value[index] ?? '';
        return /\d/.test(char) ? char : '';
    });
}

function joinDigits(digits: readonly string[]): string {
    return digits.map((digit) => digit || ' ').join('');
}

export function OtpCodeInput({
    label,
    value,
    onChange,
    onBlur,
    error,
    disabled = false,
    requiredMark = false,
    autoFocus = false,
}: OtpCodeInputProps) {
    const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
    const digits = splitDigits(value);

    const focusInput = (index: number) => {
        inputRefs.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))]?.focus();
    };

    const handleDigitChange = (index: number, rawValue: string) => {
        const numeric = rawValue.replace(/\D/g, '');
        const next = splitDigits(value);

        if (numeric.length > 1) {
            for (let i = 0; i < numeric.length && index + i < OTP_LENGTH; i += 1) {
                next[index + i] = numeric[i]!;
            }
            onChange(joinDigits(next));
            focusInput(index + numeric.length);
            return;
        }

        next[index] = numeric;
        onChange(joinDigits(next));
        if (numeric && index < OTP_LENGTH - 1) {
            focusInput(index + 1);
        }
    };

    const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Backspace' && !digits[index] && index > 0) {
            focusInput(index - 1);
        } else if (event.key === 'ArrowLeft' && index > 0) {
            event.preventDefault();
            focusInput(index - 1);
        } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
            event.preventDefault();
            focusInput(index + 1);
        }
    };

    const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
        const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
        if (!pasted) return;
        event.preventDefault();
        const next = ['', '', '', '', '', ''];
        for (let i = 0; i < pasted.length; i += 1) {
            next[i] = pasted[i]!;
        }
        onChange(joinDigits(next));
        focusInput(pasted.length);
    };

    return (
        <fieldset className="space-y-2" disabled={disabled}>
            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {label}
                {requiredMark && (
                    <span className="ml-0.5 text-red-600 dark:text-red-400" aria-hidden="true">
                        *
                    </span>
                )}
            </legend>
            <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                {digits.map((digit, index) => (
                    <input
                        key={index}
                        ref={(el) => {
                            inputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={OTP_LENGTH}
                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                        autoFocus={autoFocus && index === 0}
                        aria-label={`Dígito ${index + 1} de 6`}
                        aria-invalid={Boolean(error) || undefined}
                        disabled={disabled}
                        value={digit}
                        onChange={(event) => handleDigitChange(index, event.target.value)}
                        onKeyDown={(event) => handleKeyDown(index, event)}
                        onPaste={handlePaste}
                        onBlur={onBlur}
                        className={cn(
                            'h-12 sm:h-14 w-full rounded-xl border bg-white text-center font-mono text-lg font-semibold tabular-nums text-slate-900 transition-colors dark:bg-slate-900 dark:text-white disabled:cursor-not-allowed disabled:opacity-60',
                            error
                                ? 'border-red-500 dark:border-red-500'
                                : 'border-slate-300 focus:border-brand-600 dark:border-slate-700 dark:focus:border-brand-500',
                        )}
                    />
                ))}
            </div>
            {error && (
                <p
                    role="alert"
                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </p>
            )}
        </fieldset>
    );
}

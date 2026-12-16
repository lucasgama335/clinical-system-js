import { evaluatePasswordStrength } from '@/shared/validations/primitives';
import { Check } from 'lucide-react';

interface PasswordStrengthMeterProps {
    password: string;
    compact?: boolean;
}

const STRENGTH_BAR_COLORS = [
    'bg-slate-200 dark:bg-slate-700',
    'bg-red-500',
    'bg-amber-500',
    'bg-brand-500',
    'bg-emerald-600',
] as const;

export function PasswordStrengthMeter({
    password,
    compact = false,
}: PasswordStrengthMeterProps) {
    const strength = evaluatePasswordStrength(password);

    if (compact) {
        if (!password) return null;
        return (
            <p className="text-xs text-slate-500 dark:text-slate-400">
                Força estimada:{' '}
                <strong className="font-medium text-slate-800 dark:text-slate-200">
                    {strength.label}
                </strong>
            </p>
        );
    }

    const rules = [
        { ok: strength.checks.minLength, text: '8+ caracteres' },
        { ok: strength.checks.hasUppercase, text: '1 letra maiúscula' },
        { ok: strength.checks.hasNumber, text: '1 número' },
        { ok: strength.checks.hasSymbol, text: '1 símbolo especial' },
    ];

    return (
        <div className="space-y-2" aria-live="polite">
            <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Força da senha</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                    {strength.label}
                </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((index) => (
                    <div
                        key={index}
                        className={`h-1.5 rounded-full transition-colors duration-150 ${
                            strength.score >= index
                                ? STRENGTH_BAR_COLORS[strength.score]
                                : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                    />
                ))}
            </div>
            <ul className="grid grid-cols-2 gap-1.5 pt-1 text-xs text-slate-600 dark:text-slate-400">
                {rules.map((rule) => (
                    <li key={rule.text} className="flex items-center gap-1.5">
                        <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                                rule.ok
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-300 dark:text-slate-700'
                            }`}
                            aria-hidden="true"
                        />
                        <span className={rule.ok ? 'text-slate-900 dark:text-slate-200' : ''}>
                            {rule.text}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

import { cn } from '@/shared/utils/cn';

interface WhatsAppLimitSliderProps {
    id: string;
    label: string;
    description: string;
    value: number | null;
    min?: number;
    max: number;
    defaultValue: number;
    unit: 'dia' | 'hora';
    allowUnlimited?: boolean;
    onChange: (value: number | null) => void;
}

export function WhatsAppLimitSlider({
    id,
    label,
    description,
    value,
    min = 0,
    max,
    defaultValue,
    unit,
    allowUnlimited = false,
    onChange,
}: WhatsAppLimitSliderProps) {
    const safeDefault = Math.min(max, Math.max(min, defaultValue));
    const isUnlimited = value === null;
    const numericValue = value === null ? safeDefault : Math.min(max, Math.max(min, value));
    const ariaValueText = isUnlimited ? 'Ilimitado' : `${numericValue} por ${unit}`;

    return (
        <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
                <label
                    htmlFor={id}
                    className="text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                    {label}
                </label>
                <span
                    className={cn(
                        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ring-1',
                        isUnlimited
                            ? 'bg-brand-50 text-brand-700 ring-brand-200/80 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                            : 'bg-slate-100 text-slate-700 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700',
                    )}
                >
                    {isUnlimited ? 'Ilimitado' : `${numericValue}/${unit}`}
                </span>
            </div>

            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {description}
            </p>

            <div className="mt-auto pt-3">
                <input
                    id={id}
                    type="range"
                    min={min}
                    max={max}
                    step={1}
                    value={numericValue}
                    disabled={isUnlimited}
                    aria-label={label}
                    aria-valuetext={ariaValueText}
                    onChange={(event) => onChange(Number(event.target.value))}
                    className="h-2 w-full cursor-pointer accent-brand-600 disabled:cursor-not-allowed disabled:opacity-40 dark:accent-brand-400"
                />
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                    <span>{min}</span>
                    {allowUnlimited && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                            <input
                                type="checkbox"
                                checked={isUnlimited}
                                onChange={(event) =>
                                    onChange(event.target.checked ? null : safeDefault)
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 accent-brand-700 dark:border-slate-600 dark:bg-slate-800"
                            />
                            Ilimitado
                        </label>
                    )}
                    <span>{max}</span>
                </div>
            </div>
        </div>
    );
}

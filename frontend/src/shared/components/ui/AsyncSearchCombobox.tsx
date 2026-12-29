import { cn } from '@/shared/utils/cn';
import { AlertCircle, Check, Loader2, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface AsyncSearchComboboxOption {
    id: string;
    label: string;
    sublabel?: string;
    details?: string;
    badge?: string;
}

export interface AsyncSearchComboboxProps {
    label?: string;
    labelAction?: ReactNode;
    ariaLabel?: string;
    requiredMark?: boolean;
    placeholder?: string;
    searchValue: string;
    onSearchChange: (value: string) => void;
    options: AsyncSearchComboboxOption[];
    selectedOption: AsyncSearchComboboxOption | null;
    onSelect: (option: AsyncSearchComboboxOption | null) => void;
    loading?: boolean;
    disabled?: boolean;
    disableDropdown?: boolean;
    error?: string;
    emptyMessage?: string;
    icon?: ReactNode;
    maxLength?: number;
    minSearchLength?: number;
}

export function AsyncSearchCombobox({
    label,
    labelAction,
    ariaLabel,
    requiredMark,
    placeholder = 'Digite para buscar...',
    searchValue,
    onSearchChange,
    options,
    selectedOption,
    onSelect,
    loading = false,
    disabled = false,
    disableDropdown = false,
    error,
    emptyMessage = 'Nenhum resultado encontrado.',
    icon,
    maxLength = 100,
    minSearchLength = 0,
}: AsyncSearchComboboxProps) {
    const fieldId = useId();
    const listboxId = useId();
    const errorId = `${fieldId}-error`;
    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [dropdownOpen, setDropdownOpen] = useState(false);

    useEffect(() => {
        if (!dropdownOpen) return;
        const handleOutsideMouseDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideMouseDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideMouseDown);
        };
    }, [dropdownOpen]);

    const handleClearSelection = () => {
        if (disabled) return;
        onSearchChange('');
        onSelect(null);
        setDropdownOpen(true);
        requestAnimationFrame(() => {
            inputRef.current?.focus();
        });
    };

    const handlePickOption = (option: AsyncSearchComboboxOption) => {
        onSearchChange('');
        onSelect(option);
        setDropdownOpen(false);
    };

    const shouldShowDropdown =
        dropdownOpen &&
        !disabled &&
        !disableDropdown &&
        searchValue.trim().length >= minSearchLength;

    return (
        <div ref={containerRef} className="relative space-y-1.5">
            {(label || labelAction) && (
                <div className="flex items-center justify-between gap-2">
                    {label ? (
                        <label
                            htmlFor={fieldId}
                            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                        >
                            {label}
                            {requiredMark && (
                                <span
                                    className="ml-0.5 text-red-600 dark:text-red-400"
                                    aria-hidden="true"
                                >
                                    *
                                </span>
                            )}
                        </label>
                    ) : (
                        <span />
                    )}
                    {labelAction}
                </div>
            )}

            {selectedOption ? (
                <div
                    className={cn(
                        'flex min-h-11 items-center justify-between gap-2.5 rounded-xl border bg-white px-3 py-2 text-sm transition-colors dark:bg-slate-900',
                        error
                            ? 'border-red-400 dark:border-red-700'
                            : 'border-brand-300 dark:border-brand-700/70',
                        disabled && 'opacity-60',
                    )}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                            {icon ?? <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                {selectedOption.label}
                            </p>
                            {selectedOption.sublabel && (
                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                    {selectedOption.sublabel}
                                </p>
                            )}
                            {selectedOption.details && (
                                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                                    {selectedOption.details}
                                </p>
                            )}
                        </div>
                    </div>

                    {!disabled && (
                        <button
                            type="button"
                            onClick={handleClearSelection}
                            aria-label={`Limpar seleção de ${selectedOption.label}`}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    )}
                </div>
            ) : (
                <div className="relative">
                    <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                    />
                    <input
                        ref={inputRef}
                        id={fieldId}
                        type="text"
                        role="combobox"
                        aria-label={!label ? ariaLabel : undefined}
                        aria-expanded={shouldShowDropdown}
                        aria-controls={listboxId}
                        aria-autocomplete="list"
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : undefined}
                        autoComplete="off"
                        disabled={disabled}
                        maxLength={maxLength}
                        value={searchValue}
                        placeholder={placeholder}
                        onFocus={() => {
                            if (!disabled) setDropdownOpen(true);
                        }}
                        onChange={(e) => {
                            onSearchChange(e.target.value);
                            if (!dropdownOpen) setDropdownOpen(true);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape' && dropdownOpen) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.nativeEvent.stopImmediatePropagation();
                                setDropdownOpen(false);
                            }
                        }}
                        className={cn(
                            'block w-full min-h-11 rounded-xl border bg-white pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 disabled:cursor-not-allowed disabled:opacity-60',
                            error
                                ? 'border-red-400 focus:border-red-500 dark:border-red-700'
                                : 'border-slate-200 dark:border-slate-700',
                        )}
                    />
                    {loading ? (
                        <Loader2
                            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                            aria-hidden="true"
                        />
                    ) : searchValue ? (
                        <button
                            type="button"
                            onClick={() => {
                                onSearchChange('');
                                inputRef.current?.focus();
                            }}
                            aria-label="Limpar busca"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    ) : null}

                    {shouldShowDropdown && (
                        <div
                            id={listboxId}
                            role="listbox"
                            className="absolute z-30 mt-1.5 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                        >
                            {loading ? (
                                <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500 dark:text-slate-400">
                                    <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>Buscando...</span>
                                </div>
                            ) : options.length === 0 ? (
                                <p className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                                    {emptyMessage}
                                </p>
                            ) : (
                                options.map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        role="option"
                                        aria-selected={false}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => handlePickOption(opt)}
                                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-brand-50/70 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                        {icon && (
                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                                {icon}
                                            </span>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-xs font-medium leading-5 text-slate-900 dark:text-white">
                                                {opt.label}
                                            </p>
                                            {opt.sublabel && (
                                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                                    {opt.sublabel}
                                                </p>
                                            )}
                                            {opt.details && (
                                                <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                                                    {opt.details}
                                                </p>
                                            )}
                                        </div>
                                        {opt.badge && (
                                            <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                {opt.badge}
                                            </span>
                                        )}
                                    </button>
                                ))
                            )}
                        </div>
                    )}
                </div>
            )}

            {error && (
                <p
                    id={errorId}
                    role="alert"
                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                </p>
            )}
        </div>
    );
}

import { cn } from '@/shared/utils/cn';
import { Building2, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

interface DepartmentOption {
    id: string;
    name: string;
}

interface DepartmentMultiSelectProps {
    departments: readonly DepartmentOption[];
    selectedIds: readonly string[];
    onChange: (ids: string[]) => void;
    label?: string;
    helperText?: string;
    loading?: boolean;
    disabled?: boolean;
    className?: string;
}

function normalizeSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function DepartmentMultiSelect({
    departments,
    selectedIds,
    onChange,
    label = 'Departamentos',
    helperText,
    loading = false,
    disabled = false,
    className,
}: DepartmentMultiSelectProps) {
    const labelId = useId();
    const triggerId = useId();
    const panelId = useId();
    const searchId = useId();
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

    const close = (restoreFocus = false) => {
        setOpen(false);
        setSearch('');
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    useEffect(() => {
        if (!open) return;
        const handleOutsideMouseDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
                setSearch('');
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
                setSearch('');
                triggerRef.current?.focus();
            }
        };
        document.addEventListener('mousedown', handleOutsideMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);

    useEffect(() => {
        if (open && departments.length > 5) {
            requestAnimationFrame(() => searchRef.current?.focus());
        }
    }, [open, departments.length]);

    const filteredDepartments = useMemo(() => {
        const needle = normalizeSearch(search);
        if (!needle) return departments;
        return departments.filter((department) => normalizeSearch(department.name).includes(needle));
    }, [departments, search]);

    const allSelected =
        departments.length > 0 && departments.every((department) => selectedSet.has(department.id));

    const toggle = (id: string) => {
        if (disabled) return;
        onChange(selectedSet.has(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
    };

    const toggleAll = () => {
        if (disabled || departments.length === 0) return;
        onChange(allSelected ? [] : departments.map((department) => department.id));
    };

    const clearAll = () => {
        if (!disabled) onChange([]);
    };

    const triggerLabel = (() => {
        if (loading) return 'Carregando departamentos...';
        if (selectedIds.length === 0) return 'Todos os departamentos';
        if (selectedIds.length === 1) {
            const selected = departments.find((department) => department.id === selectedIds[0]);
            return selected?.name ?? '1 departamento selecionado';
        }
        return `${selectedIds.length} departamentos selecionados`;
    })();

    return (
        <div
            ref={containerRef}
            role="group"
            aria-labelledby={labelId}
            className={cn('relative min-w-0 space-y-1.5', className)}
        >
            <div className="flex items-center justify-between gap-2">
                <span
                    id={labelId}
                    className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                >
                    {label}
                </span>
                {selectedIds.length > 0 && !disabled && (
                    <button
                        type="button"
                        onClick={clearAll}
                        className="text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200 cursor-pointer"
                    >
                        Limpar
                    </button>
                )}
            </div>

            <div className="relative">
                <button
                    ref={triggerRef}
                    id={triggerId}
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={open}
                    aria-controls={panelId}
                    aria-busy={loading}
                    disabled={disabled}
                    onClick={() => {
                        if (disabled) return;
                        if (open) {
                            close();
                        } else {
                            setOpen(true);
                        }
                    }}
                    className={cn(
                        'flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2 text-left text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-slate-900 dark:text-slate-100',
                        open
                            ? 'border-brand-500 dark:border-brand-500'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
                        selectedIds.length > 0 && !open && 'border-brand-300 dark:border-brand-700/70',
                        disabled && 'cursor-not-allowed opacity-60',
                    )}
                >
                    <span className="flex min-w-0 items-center gap-2.5">
                        <Building2
                            className="h-4 w-4 shrink-0 text-slate-400"
                            aria-hidden="true"
                        />
                        <span
                            className={cn(
                                'truncate',
                                selectedIds.length === 0 &&
                                    'text-slate-500 dark:text-slate-400',
                            )}
                        >
                            {triggerLabel}
                        </span>
                    </span>
                    <ChevronDown
                        className={cn(
                            'h-4 w-4 shrink-0 text-slate-400 transition-transform',
                            open && 'rotate-180',
                        )}
                        aria-hidden="true"
                    />
                </button>

                {open && !disabled && (
                    <div
                        id={panelId}
                        role="group"
                        aria-label="Selecionar departamentos"
                        className="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
                    >
                        {departments.length > 5 && (
                            <div className="relative border-b border-slate-200 p-1.5 dark:border-slate-800">
                                <Search
                                    className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                />
                                <label htmlFor={searchId} className="sr-only">
                                    Buscar departamento
                                </label>
                                <input
                                    ref={searchRef}
                                    id={searchId}
                                    type="text"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Buscar departamento..."
                                    disabled={disabled}
                                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-brand-500"
                                />
                            </div>
                        )}
                        <div className="sidebar-scroll max-h-56 space-y-0.5 overflow-y-auto p-1.5">
                            {loading ? (
                                <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                                    Carregando departamentos...
                                </p>
                            ) : departments.length === 0 ? (
                                <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                                    Nenhum departamento cadastrado.
                                </p>
                            ) : (
                                <>
                                    <label
                                        className={cn(
                                            'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors',
                                            allSelected
                                                ? 'bg-brand-50 text-brand-900 dark:bg-brand-500/15 dark:text-brand-100'
                                                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60',
                                            disabled && 'cursor-not-allowed',
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={allSelected}
                                            disabled={disabled}
                                            onChange={toggleAll}
                                            className="h-3.5 w-3.5 rounded border-slate-300 text-brand-700 focus:ring-brand-600 dark:border-slate-600"
                                        />
                                        <span>Selecionar todos</span>
                                    </label>
                                    {filteredDepartments.length === 0 ? (
                                        <p className="px-2 py-2 text-xs text-slate-500 dark:text-slate-400">
                                            Nenhum departamento encontrado.
                                        </p>
                                    ) : (
                                        filteredDepartments.map((department) => {
                                            const checked = selectedSet.has(department.id);
                                            return (
                                                <label
                                                    key={department.id}
                                                    className={cn(
                                                        'flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors',
                                                        checked
                                                            ? 'bg-brand-50 font-medium text-brand-900 dark:bg-brand-500/15 dark:text-brand-100'
                                                            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60',
                                                        disabled && 'cursor-not-allowed',
                                                    )}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        disabled={disabled}
                                                        onChange={() => toggle(department.id)}
                                                        className="h-3.5 w-3.5 rounded border-slate-300 text-brand-700 focus:ring-brand-600 dark:border-slate-600"
                                                    />
                                                    <span className="truncate">
                                                        {department.name}
                                                    </span>
                                                </label>
                                            );
                                        })
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {selectedIds.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {selectedIds.map((id) => {
                        const department = departments.find((item) => item.id === id);
                        return (
                            <span
                                key={id}
                                className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-800 dark:border-brand-700 dark:bg-brand-950/50 dark:text-brand-200"
                            >
                                <span className="max-w-[140px] truncate">
                                    {department?.name ?? 'Departamento'}
                                </span>
                                {!disabled && (
                                    <button
                                        type="button"
                                        onClick={() => toggle(id)}
                                        aria-label={`Remover ${department?.name ?? 'departamento'}`}
                                        className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-brand-900 cursor-pointer"
                                    >
                                        <X className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                )}
                            </span>
                        );
                    })}
                </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400">
                {helperText ??
                    (selectedIds.length === 0
                        ? 'Sem seleção: todos os departamentos.'
                        : `${selectedIds.length} departamento(s) selecionado(s).`)}
            </p>
        </div>
    );
}

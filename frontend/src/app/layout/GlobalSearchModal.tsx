import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import { Avatar } from '@/shared/components/ui/Avatar';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { ArrowRight, CalendarDays, HeartPulse, Loader2, Search, UserPlus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';

interface GlobalSearchModalProps {
    open: boolean;
    onClose: () => void;
    canViewPatients: boolean;
    canCreatePatients: boolean;
    canViewAgenda: boolean;
}

export function GlobalSearchModal({
    open,
    onClose,
    canViewPatients,
    canCreatePatients,
    canViewAgenda,
}: GlobalSearchModalProps) {
    const navigate = useNavigate();
    const titleId = useId();
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');
    const debouncedQuery = useDebounce(query.trim(), 220);

    const shouldSearchPatients = open && canViewPatients && debouncedQuery.length >= 1;
    const patientsQuery = usePatientsList(
        {
            page: 1,
            limit: 8,
            search: debouncedQuery,
        },
        shouldSearchPatients,
    );

    useEffect(() => {
        if (!open) return;
        const frame = window.requestAnimationFrame(() => {
            inputRef.current?.focus();
        });
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
            }
        };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            window.cancelAnimationFrame(frame);
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open, onClose]);

    const handleClose = () => {
        setQuery('');
        onClose();
    };

    const goTo = (path: string) => {
        setQuery('');
        onClose();
        void navigate(path);
    };

    if (!open || typeof document === 'undefined') return null;

    const patients = patientsQuery.data?.patients ?? [];

    return createPortal(
        <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-[12vh] backdrop-blur-[2px]"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                    handleClose();
                }
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
                <h2 id={titleId} className="sr-only">
                    Busca rápida
                </h2>
                <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={
                            canViewPatients
                                ? 'Buscar paciente por nome, CPF ou telefone...'
                                : 'Ir para uma tela...'
                        }
                        aria-label="Buscar paciente ou atalho"
                        className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery('')}
                            aria-label="Limpar busca"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleClose}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                    >
                        Esc
                    </button>
                </div>

                <div className="sidebar-scroll max-h-[60vh] overflow-y-auto p-2">
                    {debouncedQuery.length === 0 ? (
                        <div className="space-y-1 p-1">
                            <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                Atalhos rápidos
                            </p>
                            {canViewAgenda && (
                                <button
                                    type="button"
                                    onClick={() => goTo(APP_ROUTES.appointments)}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <span className="inline-flex items-center gap-3">
                                        <CalendarDays
                                            className="h-4 w-4 text-brand-600 dark:text-brand-400"
                                            aria-hidden="true"
                                        />
                                        <span>Abrir agenda de hoje</span>
                                    </span>
                                    <ArrowRight
                                        className="h-4 w-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                            {canViewPatients && (
                                <button
                                    type="button"
                                    onClick={() => goTo(APP_ROUTES.patients)}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <span className="inline-flex items-center gap-3">
                                        <HeartPulse
                                            className="h-4 w-4 text-brand-600 dark:text-brand-400"
                                            aria-hidden="true"
                                        />
                                        <span>Ver todos os pacientes</span>
                                    </span>
                                    <ArrowRight
                                        className="h-4 w-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                            {canCreatePatients && (
                                <button
                                    type="button"
                                    onClick={() => goTo(APP_ROUTES.patientsNew)}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <span className="inline-flex items-center gap-3">
                                        <UserPlus
                                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                                            aria-hidden="true"
                                        />
                                        <span>Cadastrar novo paciente</span>
                                    </span>
                                    <ArrowRight
                                        className="h-4 w-4 text-slate-400"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>
                    ) : !canViewPatients ? (
                        <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                            Use os atalhos disponíveis para navegar rapidamente.
                        </p>
                    ) : patientsQuery.isLoading ||
                      (patientsQuery.isFetching && patients.length === 0) ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Buscando pacientes...</span>
                        </div>
                    ) : patients.length === 0 ? (
                        <div className="space-y-3 px-4 py-8 text-center">
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Nenhum paciente encontrado para &ldquo;{debouncedQuery}&rdquo;.
                            </p>
                            {canCreatePatients && (
                                <button
                                    type="button"
                                    onClick={() => goTo(APP_ROUTES.patientsNew)}
                                    className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800 transition-colors cursor-pointer"
                                >
                                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Cadastrar novo paciente</span>
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-1 p-1">
                            <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                Pacientes ({patientsQuery.data?.meta.total ?? patients.length})
                            </p>
                            {patients.map((patient) => {
                                const displayName = getPatientDisplayName(patient);
                                return (
                                    <button
                                        key={patient.id}
                                        type="button"
                                        onClick={() =>
                                            goTo(
                                                buildRoute('patientRecord', {
                                                    patientId: patient.id,
                                                }),
                                            )
                                        }
                                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    >
                                        <span className="flex min-w-0 items-center gap-3">
                                            <Avatar
                                                name={displayName}
                                                src={patient.avatarUrl}
                                                size="sm"
                                            />
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                                                    {displayName}
                                                </span>
                                                <span className="block truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                                                    {formatCpfDisplay(patient.cpf)}
                                                    {patient.phone
                                                        ? ` · ${formatPhoneMask(patient.phone)}`
                                                        : ''}
                                                </span>
                                            </span>
                                        </span>
                                        <ArrowRight
                                            className="h-4 w-4 shrink-0 text-slate-400"
                                            aria-hidden="true"
                                        />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}

export function GlobalSearchTrigger() {
    const { can, canAny } = useMyPermissions();
    const [open, setOpen] = useState(false);

    const canViewPatients = canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);
    const canCreatePatients = can(PERMISSIONS.PATIENTS_CREATE);
    const canViewAgenda = canAny([PERMISSIONS.APPOINTMENTS_SHOW, PERMISSIONS.APPOINTMENTS_SHOW_ALL]);
    const canOpenSearch = canViewPatients || canCreatePatients || canViewAgenda;

    useEffect(() => {
        if (!canOpenSearch) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setOpen((prev) => !prev);
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [canOpenSearch]);

    if (!canOpenSearch) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Buscar paciente (Ctrl+K)"
                title="Buscar paciente (Ctrl+K)"
                className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 text-xs font-medium text-slate-500 hover:border-slate-300 hover:bg-white hover:text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-900 dark:hover:text-slate-200 md:min-w-48 lg:min-w-56 md:justify-between md:px-3 transition-colors cursor-pointer shrink-0"
            >
                <span className="inline-flex items-center gap-2 min-w-0">
                    <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline truncate">Buscar paciente...</span>
                </span>
                <kbd className="hidden md:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                    Ctrl K
                </kbd>
            </button>
            <GlobalSearchModal
                open={open}
                onClose={() => setOpen(false)}
                canViewPatients={canViewPatients}
                canCreatePatients={canCreatePatients}
                canViewAgenda={canViewAgenda}
            />
        </>
    );
}

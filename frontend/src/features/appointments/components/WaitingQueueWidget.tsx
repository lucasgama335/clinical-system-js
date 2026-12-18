import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Clock, FileText, Play, Stethoscope, Users, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
    appointmentKeys,
    useUpdateAppointmentStatus,
    useWaitingQueue,
} from '../api/appointmentsApi';
import type { ApiAppointment } from '../types';
import { APPOINTMENT_TYPE_LABELS, formatClinicTimeFromIso } from '../utils/scheduleUtils';
import { StartAttendanceConfirmDialog } from './StartAttendanceConfirmDialog';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function formatWaitMinutesLabel(waitingSinceMs: number, nowMs: number): string {
    const diffMinutes = Math.max(0, Math.floor((nowMs - waitingSinceMs) / 60000));
    if (diffMinutes < 1) {
        return 'agora';
    }
    if (diffMinutes < 60) {
        return `há ${diffMinutes} min`;
    }
    const hours = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    return mins === 0 ? `há ${hours}h` : `há ${hours}h ${String(mins).padStart(2, '0')}m`;
}
function WaitingSinceLabel({ waitingSinceIso }: { waitingSinceIso: string }) {
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 30000);
        return () => window.clearInterval(intervalId);
    }, []);
    const arrivalTime = formatClinicTimeFromIso(waitingSinceIso);
    const waitingSinceMs = Date.parse(waitingSinceIso);
    const elapsedText = Number.isFinite(waitingSinceMs)
        ? formatWaitMinutesLabel(waitingSinceMs, nowMs)
        : null;
    if (!arrivalTime && !elapsedText) return null;
    return (
        <span className="inline-flex items-center gap-1 text-[11px] text-violet-700 dark:text-violet-300">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
                {arrivalTime ? `Chegou às ${arrivalTime}` : 'Aguardando'}
                {elapsedText ? ` · ${elapsedText}` : ''}
            </span>
        </span>
    );
}
export function WaitingQueueWidget() {
    const panelId = useId();
    const containerRef = useRef<HTMLDivElement>(null);
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { canAny } = useMyPermissions();
    const { data } = useWaitingQueue(Boolean(currentUser?.id));
    const updateStatusMutation = useUpdateAppointmentStatus();
    const [open, setOpen] = useState(false);
    const [selectedProfFilter, setSelectedProfFilter] = useState<string>('all');
    const [profSearch, setProfSearch] = useState('');
    const [startingId, setStartingId] = useState<string | null>(null);
    const [pendingStartItem, setPendingStartItem] = useState<ApiAppointment | null>(null);
    const items = useMemo(() => data?.items ?? [], [data?.items]);
    const isMultiSchedule = Boolean(data?.isMultiSchedule);
    const availableProfessionals = useMemo(() => {
        const map = new Map<string, { id: string; name: string; count: number }>();
        for (const item of items) {
            if (!item.professionalId) continue;
            const current = map.get(item.professionalId);
            if (current) {
                current.count += 1;
            } else {
                map.set(item.professionalId, {
                    id: item.professionalId,
                    name: item.professionalName,
                    count: 1,
                });
            }
        }
        return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [items]);
    const activeProfFilter =
        selectedProfFilter !== 'all' &&
        availableProfessionals.some((prof) => prof.id === selectedProfFilter)
            ? selectedProfFilter
            : 'all';

    const selectedProfOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (activeProfFilter === 'all') return null;
        const matched = availableProfessionals.find((p) => p.id === activeProfFilter);
        if (!matched) return null;
        return {
            id: matched.id,
            label: matched.name,
            badge: String(matched.count),
        };
    }, [activeProfFilter, availableProfessionals]);

    const filteredProfOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(profSearch);
        if (!needle) return [];
        return availableProfessionals
            .filter((p) => normalizeTextForSearch(p.name).includes(needle))
            .map((p) => ({
                id: p.id,
                label: p.name,
                badge: String(p.count),
            }));
    }, [availableProfessionals, profSearch]);

    const visibleItems = useMemo(() => {
        if (activeProfFilter === 'all') return items;
        return items.filter((item) => item.professionalId === activeProfFilter);
    }, [items, activeProfFilter]);
    useEffect(() => {
        if (!open) return;
        const handleMouseDown = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open]);
    if (items.length === 0 && !pendingStartItem) {
        return null;
    }
    const canViewPatients = canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);
    const canUpdateOwn = canAny([PERMISSIONS.ALL, PERMISSIONS.APPOINTMENTS_UPDATE]);
    const handleStartAttendance = async (item: ApiAppointment) => {
        setStartingId(item.id);
        try {
            await updateStatusMutation.mutateAsync({
                id: item.id,
                payload: {
                    status: 'in_progress',
                    expectedUpdatedAt: item.updatedAt,
                },
            });
            setOpen(false);
            addToast({
                variant: 'success',
                title: 'Atendimento iniciado',
                description: `${item.patientName} agora está em atendimento.`,
            });
        } catch (err) {
            const status = getApiErrorStatus(err);
            const code = getApiErrorCode(err);
            if (
                status === 409 &&
                (code === 'APPOINTMENT_STALE_VERSION' ||
                    code === 'PROFESSIONAL_ALREADY_IN_PROGRESS')
            ) {
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() });
                void queryClient.invalidateQueries({
                    queryKey: appointmentKeys.activeAttendance(),
                });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível iniciar o atendimento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setStartingId(null);
        }
    };
    return (
        <>
            {items.length > 0 && (
                <div ref={containerRef} className="relative">
                    <button
                        type="button"
                        onClick={() => setOpen((prev) => !prev)}
                        aria-expanded={open}
                        aria-controls={open ? panelId : undefined}
                        aria-haspopup="dialog"
                        aria-label={`Fila de atendimento: ${items.length} ${items.length === 1 ? 'paciente aguardando' : 'pacientes aguardando'}`}
                        className={cn(
                            'inline-flex min-h-10 sm:min-h-10 items-center gap-2 rounded-xl border px-2.5 sm:px-3 text-xs font-semibold transition-colors cursor-pointer',
                            open
                                ? 'border-violet-400 bg-violet-100 text-violet-950 dark:border-violet-600 dark:bg-violet-900/70 dark:text-violet-100'
                                : 'border-violet-200 bg-violet-50/90 text-violet-900 hover:bg-violet-100/90 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-100 dark:hover:bg-violet-900/50',
                        )}
                    >
                        <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-violet-500 animate-pulse motion-reduce:animate-none shrink-0"
                        />
                        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline whitespace-nowrap">Fila</span>
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-600 px-1.5 font-mono text-[11px] font-bold tabular-nums text-white dark:bg-violet-500">
                            {items.length}
                        </span>
                    </button>
                    {open && (
                        <div
                            id={panelId}
                            role="dialog"
                            aria-label="Fila de atendimento em ordem de chegada"
                            className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-105 z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                        >
                            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                                            Fila de atendimento
                                        </h2>
                                        <span className="rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
                                            {visibleItems.length}
                                        </span>
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                        Ordem de chegada · Aguardando atendimento
                                    </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <Link
                                        to={`${APP_ROUTES.appointments}?status=waiting_room`}
                                        onClick={() => setOpen(false)}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15 whitespace-nowrap"
                                    >
                                        <span>Agenda</span>
                                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => setOpen(false)}
                                        aria-label="Fechar fila de atendimento"
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                    >
                                        <X className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                </div>
                            </div>
                            {isMultiSchedule && availableProfessionals.length > 1 && (
                                <div className="border-b border-slate-200/80 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                                    <AsyncSearchCombobox
                                        ariaLabel="Filtrar fila por profissional"
                                        minSearchLength={1}
                                        searchValue={profSearch}
                                        onSearchChange={setProfSearch}
                                        selectedOption={selectedProfOption}
                                        onSelect={(option) =>
                                            setSelectedProfFilter(option?.id ?? 'all')
                                        }
                                        options={filteredProfOptions}
                                        placeholder="Filtrar por profissional..."
                                        emptyMessage="Nenhum profissional na fila."
                                        icon={
                                            <Stethoscope
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                            />
                                        }
                                    />
                                </div>
                            )}
                            <ul className="sidebar-scroll flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
                                {visibleItems.map((item, index) => {
                                    const isOwner = Boolean(
                                        currentUser?.id && item.professionalId === currentUser.id,
                                    );
                                    const canStartItem = isOwner && canUpdateOwn;
                                    const waitingSinceIso = item.waitingRoomAt ?? item.updatedAt;
                                    const showProfessional = isMultiSchedule || !isOwner;
                                    return (
                                        <li
                                            key={item.id}
                                            className="px-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                                        >
                                            <div className="flex items-start justify-between gap-2.5">
                                                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                                    <span
                                                        title={`Posição ${index + 1} na fila`}
                                                        className="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg bg-violet-100 px-1.5 font-mono text-xs font-bold tabular-nums text-violet-800 dark:bg-violet-950/80 dark:text-violet-200"
                                                    >
                                                        {index + 1}º
                                                    </span>
                                                    <div className="min-w-0 flex-1 space-y-0.5">
                                                        <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                                                            {item.patientName}
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                            <span className="font-medium text-slate-700 dark:text-slate-300">
                                                                {APPOINTMENT_TYPE_LABELS[item.type]}
                                                            </span>
                                                            <span aria-hidden="true">·</span>
                                                            <span className="font-mono tabular-nums">
                                                                Agendado {item.startTime}
                                                            </span>
                                                        </div>
                                                        {showProfessional && (
                                                            <p className="flex items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
                                                                <Stethoscope
                                                                    className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500"
                                                                    aria-hidden="true"
                                                                />
                                                                <span className="truncate">
                                                                    {item.professionalName}
                                                                </span>
                                                            </p>
                                                        )}
                                                        <div>
                                                            <WaitingSinceLabel
                                                                key={`${item.id}-${waitingSinceIso}`}
                                                                waitingSinceIso={waitingSinceIso}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                                                    {item.patientId && canViewPatients && (
                                                        <Link
                                                            to={APP_ROUTES.patientRecord(
                                                                item.patientId,
                                                            )}
                                                            onClick={() => setOpen(false)}
                                                            title="Abrir prontuário do paciente"
                                                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors"
                                                        >
                                                            <FileText
                                                                className="h-3 w-3 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            <span>Prontuário</span>
                                                        </Link>
                                                    )}
                                                    {canStartItem && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="primary"
                                                            loading={startingId === item.id}
                                                            disabled={
                                                                startingId !== null &&
                                                                startingId !== item.id
                                                            }
                                                            leftIcon={
                                                                <Play
                                                                    className="h-3 w-3 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                            }
                                                            onClick={() => {
                                                                setOpen(false);
                                                                setPendingStartItem(item);
                                                            }}
                                                            className="min-h-8 rounded-lg px-2.5 text-[11px]"
                                                        >
                                                            Iniciar
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}
                </div>
            )}
            <StartAttendanceConfirmDialog
                appointment={pendingStartItem}
                loading={pendingStartItem !== null && startingId === pendingStartItem.id}
                onClose={() => setPendingStartItem(null)}
                onConfirm={async () => {
                    if (!pendingStartItem) return;
                    const item = pendingStartItem;
                    await handleStartAttendance(item);
                    setPendingStartItem(null);
                }}
            />
        </>
    );
}

import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { useQueryClient } from '@tanstack/react-query';
import {
    AlertTriangle,
    Calendar as CalendarIcon,
    ChevronLeft,
    ChevronRight,
    KeyRound,
    Loader2,
    Plus,
    RefreshCw,
    Search,
    ShieldAlert,
    SlidersHorizontal,
    Star,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
    appointmentKeys,
    useAppointmentProfessionals,
    useAppointmentsList,
    useAppointmentsSummary,
    useDeleteAppointment,
    useUpdateAppointmentStatus,
} from '../api/appointmentsApi';
import {
    AppointmentCheckInTicketModal,
    type IssuedCheckInTicket,
} from '../components/AppointmentCheckInTicketModal';
import { AppointmentDetailDrawer } from '../components/AppointmentDetailDrawer';
import { WhatsAppConfirmationModal } from '../components/WhatsAppConfirmationModal';
import { AppointmentFormDrawer } from '../components/AppointmentFormDrawer';
import { AppointmentGrantsModal } from '../components/AppointmentGrantsModal';
import { DailySummaryBanner } from '../components/DailySummaryBanner';
import { MiniCalendar } from '../components/MiniCalendar';
import { ProfessionalSelector } from '../components/ProfessionalSelector';
import {
    DayAgendaListView,
    MonthAgendaListView,
    WeekAgendaListView,
} from '../components/ScheduleListViews';
import { APPOINTMENT_STATUS_DOT_STYLES } from '../components/scheduleStyles';
import type {
    ApiAppointment,
    AppointmentsDailySummary,
    AppointmentQueuePriority,
    AppointmentStatus,
    CalendarViewMode,
} from '../types';
import {
    addDaysIso,
    addMonthsIso,
    ALL_APPOINTMENT_STATUSES,
    APPOINTMENT_STATUS_LABELS,
    buildClinicIsoTimestamp,
    formatAttendanceDuration,
    formatDayHeading,
    formatMonthHeading,
    formatWeekRangeHeading,
    getDefaultAppointmentSlot,
    getMonthCalendarRange,
    getTodayIsoDate,
    getWeekDays,
    loadFavoriteProfessionalIds,
    loadLastSelectedProfessionalId,
    parseIsoDate,
    saveFavoriteProfessionalIds,
    saveLastSelectedProfessionalId,
    toIsoDate,
} from '../utils/scheduleUtils';
const VIEW_MODES: readonly { id: CalendarViewMode; label: string }[] = [
    { id: 'day', label: 'Dia' },
    { id: 'week', label: 'Semana' },
    { id: 'month', label: 'Mês' },
];
const STATUS_FILTER_OPTIONS: readonly { id: AppointmentStatus | 'all'; label: string }[] = [
    { id: 'all', label: 'Todas as situações' },
    ...ALL_APPOINTMENT_STATUSES.map((status) => ({
        id: status,
        label: APPOINTMENT_STATUS_LABELS[status],
    })),
];
const ACTIVE_STATUS_FILTER_SET = new Set<AppointmentStatus>([
    'scheduled',
    'confirmed',
    'waiting_room',
    'in_progress',
]);
const STATUS_FILTER_ACTIVE_OPTIONS = STATUS_FILTER_OPTIONS.filter(
    (opt) => opt.id !== 'all' && ACTIVE_STATUS_FILTER_SET.has(opt.id),
);
const STATUS_FILTER_OTHER_OPTIONS = STATUS_FILTER_OPTIONS.filter(
    (opt) => opt.id !== 'all' && !ACTIVE_STATUS_FILTER_SET.has(opt.id),
);
const EMPTY_DAILY_SUMMARY: AppointmentsDailySummary = {
    totalActive: 0,
    scheduledCount: 0,
    rescheduledCount: 0,
    confirmedCount: 0,
    waitingRoomCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    noShowCount: 0,
    waitlistCount: 0,
    nextPending: null,
};
const VALID_VIEW_MODES = new Set<CalendarViewMode>(['day', 'week', 'month']);
const VALID_STATUS_SET = new Set<AppointmentStatus>(ALL_APPOINTMENT_STATUSES);
const CHECK_IN_PRIORITY_OPTIONS: readonly {
    value: AppointmentQueuePriority;
    label: string;
    hint: string;
}[] = [
    { value: 'normal', label: 'Normal', hint: 'Senha N-xxx' },
    { value: 'priority', label: 'Preferencial', hint: 'Senha P-xxx' },
    { value: 'urgent', label: 'Urgente', hint: 'Senha U-xxx' },
];
function parseValidIsoDate(raw: string | null): string | null {
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
    const [y, m, d] = raw.split('-').map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
        return null;
    }
    return raw;
}
export function SchedulePage() {
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const [searchParams, setSearchParams] = useSearchParams();
    const { data: currentUser } = useCurrentUser();
    const { isLoading: loadingMyPermissions, can, canAny } = useMyPermissions();
    const isSuperAdmin = can(PERMISSIONS.ALL);
    const canViewAllSchedules = canAny([PERMISSIONS.ALL, PERMISSIONS.APPOINTMENTS_SHOW_ALL]);
    const hasOwnViewPermission = can(PERMISSIONS.APPOINTMENTS_SHOW);
    const canManageGrants = can(PERMISSIONS.APPOINTMENTS_GRANTS_MANAGE);
    const hasOwnCreatePerm = can(PERMISSIONS.APPOINTMENTS_CREATE);
    const hasOwnUpdatePerm = can(PERMISSIONS.APPOINTMENTS_UPDATE);
    const hasOwnDeletePerm = can(PERMISSIONS.APPOINTMENTS_DELETE);
    const canViewPatients = canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);
    const canCreatePatients = can(PERMISSIONS.PATIENTS_CREATE);
    const viewParam = searchParams.get('view') as CalendarViewMode | null;
    const viewMode: CalendarViewMode =
        viewParam && VALID_VIEW_MODES.has(viewParam) ? viewParam : 'day';
    const selectedDate = parseValidIsoDate(searchParams.get('date')) ?? getTodayIsoDate();
    const selectedProfessionalIdOverride = searchParams.get('prof');
    const statusParam = searchParams.get('status') as AppointmentStatus | null;
    const selectedStatus: AppointmentStatus | 'all' =
        statusParam && VALID_STATUS_SET.has(statusParam) ? statusParam : 'all';
    const [browsedMonthIso, setBrowsedMonthIso] = useState<string>(() => selectedDate);
    const [searchQuery, setSearchQuery] = useState<string>(() => searchParams.get('q') ?? '');
    const [mobileRailOpen, setMobileRailOpen] = useState<boolean>(false);
    const [grantsModalOpen, setGrantsModalOpen] = useState<boolean>(false);
    const [formDrawerOpen, setFormDrawerOpen] = useState<boolean>(false);
    const [editingAppointment, setEditingAppointment] = useState<ApiAppointment | null>(null);
    const [draftDate, setDraftDate] = useState<string>(() => selectedDate);
    const [draftStartTime, setDraftStartTime] = useState<string>('09:00');
    const [inspectedId, setInspectedId] = useState<string | null>(null);
    const [whatsappConfirmationAppointment, setWhatsappConfirmationAppointment] =
        useState<ApiAppointment | null>(null);
    const [pendingStartAppointment, setPendingStartAppointment] = useState<ApiAppointment | null>(
        null,
    );
    const [pendingCheckInAppointment, setPendingCheckInAppointment] =
        useState<ApiAppointment | null>(null);
    const [checkInPriority, setCheckInPriority] = useState<AppointmentQueuePriority>('normal');
    const [issuedCheckInTicket, setIssuedCheckInTicket] = useState<IssuedCheckInTicket | null>(
        null,
    );
    const [mutatingAppointmentId, setMutatingAppointmentId] = useState<string | null>(null);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [favoritesOverrideByUser, setFavoritesOverrideByUser] = useState<
        Record<string, string[]>
    >({});
    const debouncedSearch = useDebounce(searchQuery.trim(), 300);
    const updateSearchParams = (updates: Record<string, string | null>) => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                for (const [key, value] of Object.entries(updates)) {
                    if (value === null || value === '') {
                        next.delete(key);
                    } else {
                        next.set(key, value);
                    }
                }
                return next;
            },
            { replace: true },
        );
    };
    const setViewMode = (mode: CalendarViewMode) => {
        updateSearchParams({ view: mode === 'day' ? null : mode });
    };
    const setSelectedStatus = (status: AppointmentStatus | 'all') => {
        updateSearchParams({ status: status === 'all' ? null : status });
    };
    const setSelectedProfessionalIdOverride = (profId: string | null) => {
        if (currentUser?.id && profId && profId !== 'all') {
            saveLastSelectedProfessionalId(currentUser.id, profId);
        }
        updateSearchParams({ prof: profId });
    };
    const {
        data: professionals = [],
        isLoading: isLoadingProfessionals,
        isError: isProfessionalsError,
        error: professionalsError,
        refetch: refetchProfessionals,
    } = useAppointmentProfessionals(!loadingMyPermissions);
    const isProfessionalsForbidden =
        isProfessionalsError && getApiErrorStatus(professionalsError) === 403;
    const hasGrantedAgendaAccess = professionals.some((prof) => prof.id !== currentUser?.id);
    const resolvedUserKey = currentUser?.id ?? '';
    const favoriteProfessionalIds = useMemo(
        () =>
            resolvedUserKey
                ? (favoritesOverrideByUser[resolvedUserKey] ??
                  loadFavoriteProfessionalIds(resolvedUserKey))
                : [],
        [favoritesOverrideByUser, resolvedUserKey],
    );
    const autoSelectedProfessionalId = useMemo(() => {
        if (professionals.length === 0) return null;
        if (resolvedUserKey) {
            const lastId = loadLastSelectedProfessionalId(resolvedUserKey);
            if (lastId && professionals.some((p) => p.id === lastId)) {
                return lastId;
            }
            if (professionals.some((p) => p.id === resolvedUserKey)) {
                return resolvedUserKey;
            }
        }
        const firstFavorite = favoriteProfessionalIds.find((favId) =>
            professionals.some((p) => p.id === favId),
        );
        if (firstFavorite) return firstFavorite;
        if (professionals.length === 1) return professionals[0].id;
        return null;
    }, [professionals, resolvedUserKey, favoriteProfessionalIds]);
    const selectedProfessionalId =
        selectedProfessionalIdOverride !== null &&
        selectedProfessionalIdOverride !== 'all' &&
        professionals.some((p) => p.id === selectedProfessionalIdOverride)
            ? selectedProfessionalIdOverride
            : autoSelectedProfessionalId;
    const hasAgendaAccess =
        !loadingMyPermissions &&
        !isLoadingProfessionals &&
        !isProfessionalsForbidden &&
        (canViewAllSchedules || hasOwnViewPermission || hasGrantedAgendaAccess);
    const queriesEnabled = hasAgendaAccess && Boolean(selectedProfessionalId);
    const summaryEnabled = hasAgendaAccess;
    const dateRange = useMemo(() => {
        if (viewMode === 'day') {
            return { startDate: selectedDate, endDate: selectedDate };
        }
        if (viewMode === 'week') {
            const week = getWeekDays(selectedDate);
            return { startDate: week[0].iso, endDate: week[6].iso };
        }
        const anchor = parseIsoDate(selectedDate);
        const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12, 0, 0, 0);
        const lastOfMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0, 12, 0, 0, 0);
        return { startDate: toIsoDate(firstOfMonth), endDate: toIsoDate(lastOfMonth) };
    }, [viewMode, selectedDate]);
    const calendarRange = useMemo(() => getMonthCalendarRange(browsedMonthIso), [browsedMonthIso]);
    const professionalFilterParam = selectedProfessionalId ?? undefined;
    const statusFilterParam = selectedStatus === 'all' ? undefined : selectedStatus;
    const {
        data: listData,
        isLoading: isLoadingList,
        isFetching: isFetchingList,
        isError: isListError,
        error: listError,
        refetch: refetchList,
    } = useAppointmentsList(
        {
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            professionalId: professionalFilterParam,
            status: statusFilterParam,
            search: debouncedSearch || undefined,
        },
        queriesEnabled,
    );
    const {
        data: summaryData,
        isError: isSummaryError,
        error: summaryError,
        refetch: refetchSummary,
    } = useAppointmentsSummary(
        {
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            calendarStartDate: calendarRange.startDate,
            calendarEndDate: calendarRange.endDate,
            selectedDate,
            professionalId: professionalFilterParam,
        },
        summaryEnabled,
    );
    const updateStatusMutation = useUpdateAppointmentStatus();
    const deleteMutation = useDeleteAppointment();
    useEffect(() => {
        setSearchParams(
            (prev) => {
                const currentQ = prev.get('q') ?? '';
                if (currentQ === debouncedSearch) return prev;
                const next = new URLSearchParams(prev);
                if (debouncedSearch) {
                    next.set('q', debouncedSearch);
                } else {
                    next.delete('q');
                }
                return next;
            },
            { replace: true },
        );
    }, [debouncedSearch, setSearchParams]);
    useEffect(() => {
        if (!mobileRailOpen) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileRailOpen(false);
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [mobileRailOpen]);
    const visibleAppointments = useMemo(() => listData?.appointments ?? [], [listData]);
    const visibilityScope =
        listData?.meta.visibilityScope ?? summaryData?.meta.visibilityScope ?? 'own';
    const countByDate = summaryData?.countByDate ?? {};
    const countByProfessional = summaryData?.countByProfessional ?? { all: 0 };
    const countByStatus = summaryData?.countByStatus;
    const dailySummaryMetrics = summaryData?.dailySummary ?? EMPTY_DAILY_SUMMARY;
    const favoriteProfessionals = useMemo(() => {
        const favSet = new Set(favoriteProfessionalIds);
        return professionals
            .filter((prof) => favSet.has(prof.id))
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [favoriteProfessionalIds, professionals]);
    const hasMultipleProfessionals = visibilityScope === 'all' || professionals.length > 1;
    const handleToggleFavoriteProfessional = (profId: string) => {
        if (!resolvedUserKey) return;
        const current =
            favoritesOverrideByUser[resolvedUserKey] ??
            loadFavoriteProfessionalIds(resolvedUserKey);
        const next = current.includes(profId)
            ? current.filter((id) => id !== profId)
            : [...current, profId];
        saveFavoriteProfessionalIds(resolvedUserKey, next);
        setFavoritesOverrideByUser((prev) => ({
            ...prev,
            [resolvedUserKey]: next,
        }));
    };
    const handleSelectFavoriteProfessional = (profId: string) => {
        setSelectedProfessionalIdOverride(profId);
    };
    const professionalsById = useMemo(
        () => new Map(professionals.map((prof) => [prof.id, prof])),
        [professionals],
    );
    const canCreateForProfessional = (professionalId: string | null | undefined): boolean => {
        if (!professionalId) {
            return isSuperAdmin || (canViewAllSchedules && hasOwnCreatePerm);
        }
        const profOption = professionalsById.get(professionalId);
        if (profOption) {
            return profOption.canCreate;
        }
        return (
            isSuperAdmin ||
            (canViewAllSchedules && hasOwnCreatePerm) ||
            (professionalId === currentUser?.id && hasOwnCreatePerm)
        );
    };
    const canUpdateForProfessional = (professionalId: string | null | undefined): boolean => {
        if (!professionalId) {
            return isSuperAdmin || (canViewAllSchedules && hasOwnUpdatePerm);
        }
        const profOption = professionalsById.get(professionalId);
        if (profOption) {
            return profOption.canUpdate;
        }
        return (
            isSuperAdmin ||
            (canViewAllSchedules && hasOwnUpdatePerm) ||
            (professionalId === currentUser?.id && hasOwnUpdatePerm)
        );
    };
    const canStartForProfessional = (professionalId: string | null | undefined): boolean =>
        Boolean(currentUser?.id && professionalId && professionalId === currentUser.id);
    const canDeleteForProfessional = (professionalId: string | null | undefined): boolean => {
        if (!professionalId) {
            return isSuperAdmin || (canViewAllSchedules && hasOwnDeletePerm);
        }
        const profOption = professionalsById.get(professionalId);
        if (profOption) {
            return profOption.canDelete;
        }
        return (
            isSuperAdmin ||
            (canViewAllSchedules && hasOwnDeletePerm) ||
            (professionalId === currentUser?.id && hasOwnDeletePerm)
        );
    };
    const creatableProfessionals = useMemo(
        () => professionals.filter((prof) => prof.canCreate),
        [professionals],
    );
    const updatableProfessionals = useMemo(
        () => professionals.filter((prof) => prof.canUpdate),
        [professionals],
    );
    const selectedProfessional = selectedProfessionalId
        ? (professionalsById.get(selectedProfessionalId) ?? null)
        : null;
    const selectedProfessionalName = selectedProfessional?.name;
    const canCreateInSelectedContext = selectedProfessionalId
        ? canCreateForProfessional(selectedProfessionalId)
        : false;
    const defaultFormProfessionalId = selectedProfessionalId ?? '';
    const inspectedFallback = useMemo(() => {
        if (!inspectedId) return null;
        return (
            visibleAppointments.find((a) => a.id === inspectedId) ??
            (dailySummaryMetrics.nextPending?.id === inspectedId
                ? dailySummaryMetrics.nextPending
                : null)
        );
    }, [inspectedId, visibleAppointments, dailySummaryMetrics.nextPending]);
    const inspectedCanUpdate = inspectedFallback
        ? canUpdateForProfessional(inspectedFallback.professionalId)
        : false;
    const inspectedCanDelete = inspectedFallback
        ? canDeleteForProfessional(inspectedFallback.professionalId)
        : false;
    const periodHeading = useMemo(() => {
        if (viewMode === 'day') return formatDayHeading(selectedDate);
        if (viewMode === 'week') return formatWeekRangeHeading(selectedDate);
        return formatMonthHeading(selectedDate);
    }, [viewMode, selectedDate]);
    const hasActiveFilters = selectedStatus !== 'all' || searchQuery.trim().length > 0;
    const updateActiveDate = (nextDate: string) => {
        const todayIso = getTodayIsoDate();
        updateSearchParams({ date: nextDate === todayIso ? null : nextDate });
        if (nextDate.slice(0, 7) !== browsedMonthIso.slice(0, 7)) {
            setBrowsedMonthIso(nextDate);
        }
    };
    const handleNavigate = (direction: -1 | 1) => {
        if (viewMode === 'day') {
            updateActiveDate(addDaysIso(selectedDate, direction));
        } else if (viewMode === 'week') {
            updateActiveDate(addDaysIso(selectedDate, direction * 7));
        } else {
            updateActiveDate(addMonthsIso(selectedDate, direction));
        }
    };
    const handleJumpToday = () => {
        updateActiveDate(getTodayIsoDate());
    };
    const handleRefreshSchedule = async () => {
        if (isRefreshing || !selectedProfessionalId) return;
        setIsRefreshing(true);
        try {
            await Promise.all([
                refetchList(),
                refetchSummary(),
                queryClient.invalidateQueries({ queryKey: appointmentKeys.activeAttendance() }),
                queryClient.invalidateQueries({ queryKey: appointmentKeys.waitingQueue() }),
            ]);
        } finally {
            setIsRefreshing(false);
        }
    };
    const handleOpenCreate = (date = selectedDate, startTime = '09:00') => {
        if (!canCreateInSelectedContext) return;
        let resolvedDate = date;
        let resolvedStartTime = startTime;
        if (date === getTodayIsoDate()) {
            const candidateStart = new Date(buildClinicIsoTimestamp(date, startTime));
            if (candidateStart.getTime() <= Date.now()) {
                const defaultSlot = getDefaultAppointmentSlot(date);
                resolvedDate = defaultSlot.date;
                resolvedStartTime = defaultSlot.startTime;
            }
        }
        setInspectedId(null);
        setEditingAppointment(null);
        setDraftDate(resolvedDate);
        setDraftStartTime(resolvedStartTime);
        setFormDrawerOpen(true);
    };
    const handleOpenEdit = (appointment: ApiAppointment) => {
        if (!canUpdateForProfessional(appointment.professionalId)) return;
        setInspectedId(null);
        setEditingAppointment(appointment);
        setDraftDate(appointment.date);
        setDraftStartTime(appointment.startTime);
        setFormDrawerOpen(true);
    };
    const executeStatusChange = async (
        appointment: ApiAppointment,
        status: AppointmentStatus,
        options?: { queuePriority?: AppointmentQueuePriority },
    ): Promise<ApiAppointment | null> => {
        if (
            !canUpdateForProfessional(appointment.professionalId) ||
            mutatingAppointmentId !== null
        ) {
            return null;
        }
        setMutatingAppointmentId(appointment.id);
        try {
            const updated = await updateStatusMutation.mutateAsync({
                id: appointment.id,
                payload: {
                    status,
                    expectedUpdatedAt: appointment.updatedAt,
                    ...(options?.queuePriority ? { queuePriority: options.queuePriority } : {}),
                },
            });
            if (status === 'waiting_room' && updated.queueTicket) {
                setIssuedCheckInTicket({
                    ticket: updated.queueTicket,
                    patientName: appointment.patientName,
                    appointmentId: appointment.id,
                });
            }
            const ticketSummary =
                status === 'waiting_room' && updated.queueTicket
                    ? ` · Senha ${updated.queueTicket.ticketCode}`
                    : '';
            addToast({
                variant: 'info',
                title: 'Situação atualizada',
                description: `Agendamento marcado como ${APPOINTMENT_STATUS_LABELS[status].toLowerCase()}${ticketSummary}.`,
            });
            return updated;
        } catch (err) {
            if (
                getApiErrorStatus(err) === 409 &&
                (getApiErrorCode(err) === 'APPOINTMENT_STALE_VERSION' ||
                    getApiErrorCode(err) === 'PROFESSIONAL_ALREADY_IN_PROGRESS')
            ) {
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
                void queryClient.invalidateQueries({
                    queryKey: appointmentKeys.detail(appointment.id),
                });
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível alterar a situação',
                description: getApiErrorMessage(err),
            });
            return null;
        } finally {
            setMutatingAppointmentId(null);
        }
    };
    const handleOpenWhatsappConfirmation = (appointment: ApiAppointment) => {
        setWhatsappConfirmationAppointment(appointment);
    };
    const handleChangeStatus = (appointment: ApiAppointment, status: AppointmentStatus) => {
        if (
            !canUpdateForProfessional(appointment.professionalId) ||
            mutatingAppointmentId !== null
        ) {
            return;
        }
        if (status === 'waiting_room' && appointment.status !== 'waiting_room') {
            setCheckInPriority('normal');
            setPendingCheckInAppointment(appointment);
            return;
        }
        if (status === 'in_progress' && appointment.status !== 'in_progress') {
            setPendingStartAppointment(appointment);
            return;
        }
        void executeStatusChange(appointment, status);
    };
    const handleConfirmCheckIn = async () => {
        if (!pendingCheckInAppointment) return;
        const target = pendingCheckInAppointment;
        const updated = await executeStatusChange(target, 'waiting_room', {
            queuePriority: checkInPriority,
        });
        if (updated) {
            setPendingCheckInAppointment(null);
        }
    };
    const handleConfirmStartAttendance = async () => {
        if (!pendingStartAppointment) return;
        const target = pendingStartAppointment;
        await executeStatusChange(target, 'in_progress');
        setPendingStartAppointment(null);
    };
    const handleDeleteAppointment = async (appointment: ApiAppointment) => {
        if (!canDeleteForProfessional(appointment.professionalId)) return;
        try {
            await deleteMutation.mutateAsync({
                id: appointment.id,
                patientId: appointment.patientId,
            });
            setInspectedId(null);
            addToast({
                variant: 'info',
                title: 'Agendamento removido',
                description: `Horário de ${appointment.patientName} foi excluído da agenda.`,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o agendamento',
                description: getApiErrorMessage(err),
            });
        }
    };
    const handleClearFilters = () => {
        setSearchQuery('');
        updateSearchParams({ status: null, q: null });
    };
    if (loadingMyPermissions || isLoadingProfessionals) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando agenda e permissões de acesso...</span>
            </div>
        );
    }
    if (isProfessionalsError && !isProfessionalsForbidden) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Não foi possível carregar a agenda"
                description={getApiErrorMessage(professionalsError)}
                action={
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void refetchProfessionals()}
                    >
                        Tentar novamente
                    </Button>
                }
            />
        );
    }
    if (isProfessionalsForbidden && !canManageGrants) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui permissão nem autorização ativa para visualizar a agenda de atendimentos."
                action={
                    <Link to={APP_ROUTES.home}>
                        <Button variant="secondary" size="sm">
                            Voltar ao início
                        </Button>
                    </Link>
                }
            />
        );
    }
    if (isProfessionalsForbidden && canManageGrants) {
        return (
            <div className="space-y-4">
                <EmptyState
                    icon={<KeyRound className="h-6 w-6 text-brand-700 dark:text-brand-300" />}
                    title="Sem agenda própria vinculada"
                    description="Seu perfil pode gerenciar autorizações de agenda, mas ainda não possui permissão ou autorização ativa para visualizar atendimentos."
                    action={
                        <Button
                            type="button"
                            size="sm"
                            leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => setGrantsModalOpen(true)}
                        >
                            Autorizações de agenda
                        </Button>
                    }
                />
                <AppointmentGrantsModal
                    open={grantsModalOpen}
                    onClose={() => setGrantsModalOpen(false)}
                />
            </div>
        );
    }
    const railContent = (
        <div className="space-y-6">
            <MiniCalendar
                selectedDate={selectedDate}
                browsedMonthIso={browsedMonthIso}
                onBrowseMonth={setBrowsedMonthIso}
                onSelectDate={(iso) => {
                    updateActiveDate(iso);
                    setMobileRailOpen(false);
                }}
                appointmentCountByDate={selectedProfessionalId ? countByDate : {}}
            />
            {hasMultipleProfessionals && (
                <div className="border-t border-slate-200/80 pt-4 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <Star
                                className="h-3.5 w-3.5 text-amber-500 fill-current shrink-0"
                                aria-hidden="true"
                            />
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                                Favoritos
                            </p>
                            {favoriteProfessionals.length > 0 && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                                    {favoriteProfessionals.length}
                                </span>
                            )}
                        </div>
                    </div>

                    {favoriteProfessionals.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                            Clique em ★ no seletor de agenda para fixar profissionais aqui.
                        </p>
                    ) : (
                        <ul className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                            {favoriteProfessionals.map((prof) => {
                                const isActive = selectedProfessionalId === prof.id;
                                return (
                                    <li key={prof.id} className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                handleSelectFavoriteProfessional(prof.id);
                                                setMobileRailOpen(false);
                                            }}
                                            aria-pressed={isActive}
                                            className={cn(
                                                'flex-1 min-w-0 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer text-left',
                                                isActive
                                                    ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                                            )}
                                        >
                                            <span className="flex items-center gap-2 min-w-0">
                                                <Avatar
                                                    name={prof.name}
                                                    src={prof.avatarUrl}
                                                    size="sm"
                                                    className="h-7 w-7 text-[10px] shrink-0"
                                                />
                                                <span className="truncate">{prof.name}</span>
                                            </span>
                                            <span
                                                className={cn(
                                                    'font-mono tabular-nums text-[11px] shrink-0',
                                                    isActive
                                                        ? 'opacity-85'
                                                        : 'text-slate-400 dark:text-slate-500',
                                                )}
                                            >
                                                {countByProfessional[prof.id] ?? 0}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                handleToggleFavoriteProfessional(prof.id)
                                            }
                                            aria-label={`Remover ${prof.name} dos favoritos`}
                                            title="Remover dos favoritos"
                                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
                                        >
                                            <Star
                                                className="h-3.5 w-3.5 fill-current"
                                                aria-hidden="true"
                                            />
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}
            {selectedProfessionalId && (
                <div className="border-t border-slate-200/80 pt-4 dark:border-slate-800 space-y-3">
                    <div className="space-y-1">
                        <button
                            type="button"
                            onClick={() => setSelectedStatus('all')}
                            aria-pressed={selectedStatus === 'all'}
                            className={cn(
                                'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                selectedStatus === 'all'
                                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                            )}
                        >
                            <span className="inline-flex items-center gap-2 min-w-0">
                                <span
                                    aria-hidden="true"
                                    className="h-2 w-2 rounded-full shrink-0 bg-slate-400"
                                />
                                <span className="truncate">Todas as situações</span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] opacity-75 shrink-0">
                                {countByStatus ? (countByStatus.all ?? 0) : 0}
                            </span>
                        </button>
                    </div>
                    <div className="space-y-1">
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Ativos do dia
                        </p>
                        {STATUS_FILTER_ACTIVE_OPTIONS.map((opt) => {
                            const active = selectedStatus === opt.id;
                            const dotClass =
                                opt.id === 'all'
                                    ? 'bg-slate-400'
                                    : APPOINTMENT_STATUS_DOT_STYLES[opt.id];
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setSelectedStatus(opt.id)}
                                    aria-pressed={active}
                                    className={cn(
                                        'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'h-2 w-2 rounded-full shrink-0',
                                                dotClass,
                                            )}
                                        />
                                        <span className="truncate">{opt.label}</span>
                                    </span>
                                    <span className="font-mono tabular-nums text-[11px] opacity-75 shrink-0">
                                        {countByStatus ? (countByStatus[opt.id] ?? 0) : 0}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <div className="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                        <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            Finalizados e outros
                        </p>
                        {STATUS_FILTER_OTHER_OPTIONS.map((opt) => {
                            const active = selectedStatus === opt.id;
                            const dotClass =
                                opt.id === 'all'
                                    ? 'bg-slate-400'
                                    : APPOINTMENT_STATUS_DOT_STYLES[opt.id];
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setSelectedStatus(opt.id)}
                                    aria-pressed={active}
                                    className={cn(
                                        'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                                        active
                                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-2 min-w-0">
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'h-2 w-2 rounded-full shrink-0',
                                                dotClass,
                                            )}
                                        />
                                        <span className="truncate">{opt.label}</span>
                                    </span>
                                    <span className="font-mono tabular-nums text-[11px] opacity-75 shrink-0">
                                        {countByStatus ? (countByStatus[opt.id] ?? 0) : 0}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
    const pendingHasSavedDuration =
        pendingStartAppointment !== null &&
        pendingStartAppointment.attendanceDurationSeconds !== null;
    return (
        <div className="space-y-4 min-w-0">
            <header className="flex flex-col gap-3 min-w-0">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between min-w-0">
                    <div className="flex flex-wrap items-center gap-3 min-w-0">
                        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                            Agenda
                        </h1>
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
                            <button
                                type="button"
                                onClick={() => handleNavigate(-1)}
                                aria-label="Período anterior"
                                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={handleJumpToday}
                                className="min-h-10 px-3.5 rounded-md text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                            >
                                Hoje
                            </button>
                            <button
                                type="button"
                                onClick={() => handleNavigate(1)}
                                aria-label="Próximo período"
                                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                        <p className="font-display text-sm sm:text-base font-semibold text-slate-800 dark:text-slate-200 truncate flex items-center gap-2">
                            <span>{periodHeading}</span>
                            {isFetchingList && !isLoadingList && (
                                <Loader2
                                    className="h-3.5 w-3.5 animate-spin text-slate-400 shrink-0"
                                    aria-hidden="true"
                                />
                            )}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0">
                        <div
                            role="group"
                            aria-label="Modo de visualização"
                            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900"
                        >
                            {VIEW_MODES.map((mode) => {
                                const active = viewMode === mode.id;
                                return (
                                    <button
                                        key={mode.id}
                                        type="button"
                                        onClick={() => setViewMode(mode.id)}
                                        aria-pressed={active}
                                        className={cn(
                                            'min-h-8.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                            active
                                                ? 'bg-white text-slate-950 shadow-xs dark:bg-slate-800 dark:text-white'
                                                : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100',
                                        )}
                                    >
                                        {mode.label}
                                    </button>
                                );
                            })}
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label="Atualizar atendimentos"
                            title="Atualizar atendimentos"
                            disabled={!selectedProfessionalId || isRefreshing}
                            className="px-2.5"
                            onClick={() => void handleRefreshSchedule()}
                        >
                            <RefreshCw
                                className={cn(
                                    'h-4 w-4',
                                    (isRefreshing ||
                                        (selectedProfessionalId && isFetchingList)) &&
                                        'animate-spin',
                                )}
                                aria-hidden="true"
                            />
                        </Button>
                        {canManageGrants && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="flex-1 sm:flex-initial justify-center text-slate-600 dark:text-slate-300"
                                leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => setGrantsModalOpen(true)}
                            >
                                Autorizações
                            </Button>
                        )}
                        {canCreateInSelectedContext && (
                            <>
                                <span
                                    aria-hidden="true"
                                    className="hidden sm:block h-6 w-px bg-slate-200 dark:bg-slate-800 mx-0.5"
                                />
                                <Button
                                    type="button"
                                    size="md"
                                    className="flex-1 sm:flex-initial justify-center"
                                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                    onClick={() => handleOpenCreate(selectedDate, '09:00')}
                                >
                                    Novo agendamento
                                </Button>
                            </>
                        )}
                    </div>
                </div>
                {selectedProfessionalId && isSummaryError && (
                    <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200"
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                Não foi possível carregar os contadores do período:{' '}
                                {getApiErrorMessage(summaryError)}
                            </span>
                        </span>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void refetchSummary()}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                )}
                {selectedProfessionalId && (
                    <DailySummaryBanner
                        selectedDate={selectedDate}
                        selectedProfessionalName={selectedProfessionalName}
                        selectedStatus={selectedStatus}
                        metrics={dailySummaryMetrics}
                        canCreate={canCreateInSelectedContext}
                        onSelectStatusFilter={setSelectedStatus}
                        onInspectAppointment={(apt) => setInspectedId(apt.id)}
                        onQuickCreate={handleOpenCreate}
                    />
                )}
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900 space-y-2.5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <ProfessionalSelector
                            key={currentUser?.id ?? 'guest'}
                            professionals={professionals}
                            selectedProfessionalId={selectedProfessionalId ?? ''}
                            currentUserId={currentUser?.id ?? ''}
                            countByProfessional={countByProfessional}
                            onSelectProfessionalId={setSelectedProfessionalIdOverride}
                            favoriteIds={favoriteProfessionalIds}
                            onToggleFavorite={handleToggleFavoriteProfessional}
                        />
                        <div className="flex items-center gap-2 w-full min-w-0 lg:w-85 xl:w-95 lg:shrink-0">
                            <div className="relative flex-1 min-w-0">
                                <Search
                                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Buscar paciente, profissional ou observação..."
                                    aria-label="Buscar na agenda"
                                    className="w-full min-h-9.5 rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-8 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:bg-white focus:border-brand-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950 dark:focus:border-brand-400"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        aria-label="Limpar busca"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                    >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={handleClearFilters}
                                    className="min-h-9.5 rounded-lg px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50/70 dark:text-brand-300 dark:hover:bg-brand-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    Limpar
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setMobileRailOpen(true)}
                                className="xl:hidden inline-flex min-h-9.5 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Calendário</span>
                            </button>
                        </div>
                    </div>

                    {hasMultipleProfessionals && favoriteProfessionals.length > 0 && (
                        <div className="xl:hidden flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5">
                                <Star
                                    className="h-3 w-3 text-amber-500 fill-current"
                                    aria-hidden="true"
                                />
                                <span>Favoritos:</span>
                            </span>
                            {favoriteProfessionals.map((prof) => {
                                const active = selectedProfessionalId === prof.id;
                                return (
                                    <button
                                        key={prof.id}
                                        type="button"
                                        onClick={() => handleSelectFavoriteProfessional(prof.id)}
                                        aria-pressed={active}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                                            active
                                                ? 'border-brand-700 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800',
                                        )}
                                    >
                                        <span className="truncate max-w-44">{prof.name}</span>
                                        <span
                                            className={cn(
                                                'font-mono text-[11px] tabular-nums',
                                                active
                                                    ? 'opacity-85'
                                                    : 'text-slate-400 dark:text-slate-500',
                                            )}
                                        >
                                            {countByProfessional[prof.id] ?? 0}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </header>
            <div className="grid grid-cols-1 xl:grid-cols-[272px_1fr] gap-5 items-start">
                <aside className="hidden xl:block sticky top-20 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    {railContent}
                </aside>
                <div className="min-w-0">
                    {!selectedProfessionalId ? (
                        <EmptyState
                            icon={
                                <CalendarIcon
                                    className="h-6 w-6 text-brand-700 dark:text-brand-300"
                                    aria-hidden="true"
                                />
                            }
                            title="Selecione um profissional"
                            description="Escolha um profissional na barra acima para carregar e visualizar os agendamentos do período."
                        />
                    ) : isLoadingList ? (
                        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                            <span>Carregando agendamentos...</span>
                        </div>
                    ) : isListError ? (
                        <EmptyState
                            icon={
                                <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />
                            }
                            title="Não foi possível carregar a agenda"
                            description={getApiErrorMessage(listError)}
                            action={
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void refetchList()}
                                >
                                    Tentar novamente
                                </Button>
                            }
                        />
                    ) : (
                        <>
                            {listData?.meta.truncated && (
                                <div
                                    role="status"
                                    className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/85 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200"
                                >
                                    <AlertTriangle
                                        className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Exibindo os primeiros 500 agendamentos deste período. Filtre
                                        por profissional ou alterne para a visão semanal/diária para
                                        visualizar todos os horários.
                                    </span>
                                </div>
                            )}
                            {viewMode === 'day' && (
                                <DayAgendaListView
                                    selectedDate={selectedDate}
                                    appointments={visibleAppointments}
                                    selectedAppointmentId={inspectedId}
                                    canCreateInSelectedContext={canCreateInSelectedContext}
                                    canUpdateAppointment={(apt) =>
                                        canUpdateForProfessional(apt.professionalId)
                                    }
                                    canStartAppointment={(apt) =>
                                        canStartForProfessional(apt.professionalId)
                                    }
                                    mutatingAppointmentId={mutatingAppointmentId}
                                    onSelectAppointment={(apt) => setInspectedId(apt.id)}
                                    onQuickCreate={handleOpenCreate}
                                    onQuickStatusChange={handleChangeStatus}
                                    onWhatsappConfirm={handleOpenWhatsappConfirmation}
                                />
                            )}
                            {viewMode === 'week' && (
                                <WeekAgendaListView
                                    selectedDate={selectedDate}
                                    appointments={visibleAppointments}
                                    selectedAppointmentId={inspectedId}
                                    canCreateInSelectedContext={canCreateInSelectedContext}
                                    canUpdateAppointment={(apt) =>
                                        canUpdateForProfessional(apt.professionalId)
                                    }
                                    canStartAppointment={(apt) =>
                                        canStartForProfessional(apt.professionalId)
                                    }
                                    mutatingAppointmentId={mutatingAppointmentId}
                                    onSelectDate={updateActiveDate}
                                    onOpenDayView={(iso) => {
                                        updateActiveDate(iso);
                                        setViewMode('day');
                                    }}
                                    onSelectAppointment={(apt) => setInspectedId(apt.id)}
                                    onQuickCreate={handleOpenCreate}
                                    onQuickStatusChange={handleChangeStatus}
                                    onWhatsappConfirm={handleOpenWhatsappConfirmation}
                                />
                            )}
                            {viewMode === 'month' && (
                                <MonthAgendaListView
                                    selectedDate={selectedDate}
                                    appointments={visibleAppointments}
                                    selectedAppointmentId={inspectedId}
                                    canCreateInSelectedContext={canCreateInSelectedContext}
                                    canUpdateAppointment={(apt) =>
                                        canUpdateForProfessional(apt.professionalId)
                                    }
                                    canStartAppointment={(apt) =>
                                        canStartForProfessional(apt.professionalId)
                                    }
                                    mutatingAppointmentId={mutatingAppointmentId}
                                    onOpenDayView={(iso) => {
                                        updateActiveDate(iso);
                                        setViewMode('day');
                                    }}
                                    onSelectAppointment={(apt) => setInspectedId(apt.id)}
                                    onQuickCreate={handleOpenCreate}
                                    onQuickStatusChange={handleChangeStatus}
                                    onWhatsappConfirm={handleOpenWhatsappConfirmation}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>
            {mobileRailOpen && (
                <div
                    className="fixed inset-0 z-50 flex justify-start bg-slate-950/45 backdrop-blur-[2px] xl:hidden"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) setMobileRailOpen(false);
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Calendário e filtros da agenda"
                        className="flex h-full w-full max-w-75 flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
                            <span className="inline-flex items-center gap-2 font-display text-sm font-semibold text-slate-950 dark:text-white">
                                <CalendarIcon className="h-4 w-4 text-brand-700 dark:text-brand-400" />
                                <span>Calendário e filtros</span>
                            </span>
                            <button
                                type="button"
                                onClick={() => setMobileRailOpen(false)}
                                aria-label="Fechar filtros"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                        <div className="sidebar-scroll flex-1 overflow-y-auto p-4">
                            {railContent}
                        </div>
                    </div>
                </div>
            )}
            <AppointmentGrantsModal
                open={grantsModalOpen}
                onClose={() => setGrantsModalOpen(false)}
            />
            <AppointmentFormDrawer
                open={formDrawerOpen}
                onClose={() => {
                    setFormDrawerOpen(false);
                    setEditingAppointment(null);
                }}
                editingAppointment={editingAppointment}
                initialDate={draftDate}
                initialStartTime={draftStartTime}
                initialProfessionalId={defaultFormProfessionalId}
                professionals={editingAppointment ? updatableProfessionals : creatableProfessionals}
                currentUserId={currentUser?.id ?? null}
                canViewPatients={canViewPatients}
                canCreatePatients={canCreatePatients}
                onSaved={(savedDate) => {
                    updateActiveDate(savedDate);
                    setFormDrawerOpen(false);
                    setEditingAppointment(null);
                }}
            />
            <AppointmentDetailDrawer
                appointmentId={inspectedId}
                fallbackAppointment={inspectedFallback}
                currentUserId={currentUser?.id ?? null}
                canUpdate={inspectedCanUpdate}
                canDelete={inspectedCanDelete}
                canViewPatients={canViewPatients}
                isUpdatingStatus={updateStatusMutation.isPending}
                isDeleting={deleteMutation.isPending}
                suspendDismiss={
                    Boolean(pendingStartAppointment) || Boolean(pendingCheckInAppointment)
                }
                onClose={() => setInspectedId(null)}
                onChangeStatus={handleChangeStatus}
                onWhatsappConfirm={handleOpenWhatsappConfirmation}
                onEdit={handleOpenEdit}
                onDelete={(apt) => void handleDeleteAppointment(apt)}
            />
            <WhatsAppConfirmationModal
                appointment={whatsappConfirmationAppointment}
                onClose={() => setWhatsappConfirmationAppointment(null)}
            />
            <ConfirmDialog
                open={Boolean(pendingCheckInAppointment)}
                onClose={() => {
                    if (!updateStatusMutation.isPending) setPendingCheckInAppointment(null);
                }}
                onConfirm={handleConfirmCheckIn}
                title="Check-in na fila de espera"
                description={
                    pendingCheckInAppointment
                        ? `Gere a senha de ${pendingCheckInAppointment.patientName} para chamada no Painel TV.`
                        : undefined
                }
                confirmLabel="Gerar senha e aguardar"
                cancelLabel="Cancelar"
                variant="primary"
                loading={updateStatusMutation.isPending}
            >
                <div className="space-y-3">
                    <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Prioridade da senha
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            A senha é gerada automaticamente conforme a prioridade escolhida.
                        </p>
                    </div>
                    <div
                        role="radiogroup"
                        aria-label="Prioridade da senha"
                        className="grid grid-cols-3 gap-2"
                    >
                        {CHECK_IN_PRIORITY_OPTIONS.map((option) => {
                            const selected = checkInPriority === option.value;
                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    onClick={() => setCheckInPriority(option.value)}
                                    className={cn(
                                        'rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer',
                                        selected
                                            ? 'border-brand-500 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800',
                                    )}
                                >
                                    <span className="block text-xs font-semibold">
                                        {option.label}
                                    </span>
                                    <span className="block text-[10px] opacity-70">
                                        {option.hint}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </ConfirmDialog>
            <ConfirmDialog
                open={Boolean(pendingStartAppointment)}
                onClose={() => setPendingStartAppointment(null)}
                onConfirm={handleConfirmStartAttendance}
                title={pendingHasSavedDuration ? 'Reiniciar atendimento?' : 'Iniciar atendimento?'}
                description={
                    pendingStartAppointment
                        ? `Confirme para iniciar o atendimento de ${pendingStartAppointment.patientName} agora.`
                        : undefined
                }
                confirmLabel={
                    pendingHasSavedDuration
                        ? 'Iniciar e zerar tempo anterior'
                        : 'Iniciar atendimento'
                }
                cancelLabel="Cancelar"
                variant={pendingHasSavedDuration ? 'danger' : 'primary'}
                loading={updateStatusMutation.isPending}
            >
                {pendingHasSavedDuration && pendingStartAppointment && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                        <AlertTriangle
                            className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                            aria-hidden="true"
                        />
                        <span>
                            Este agendamento já possui um tempo de atendimento salvo (
                            <strong className="font-mono">
                                {formatAttendanceDuration(
                                    pendingStartAppointment.attendanceDurationSeconds!,
                                )}
                            </strong>
                            ). Iniciar um novo atendimento irá <strong>zerar e substituir</strong>{' '}
                            esse registro permanentemente.
                        </span>
                    </div>
                )}
            </ConfirmDialog>
            <AppointmentCheckInTicketModal
                issued={issuedCheckInTicket}
                onClose={() => setIssuedCheckInTicket(null)}
            />
            {canCreateInSelectedContext && (
                <button
                    type="button"
                    aria-label="Novo agendamento"
                    onClick={() => handleOpenCreate(selectedDate, '09:00')}
                    className="fixed right-4 bottom-20 z-20 inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand-700 text-brand-fg shadow-lg hover:bg-brand-800 active:scale-95 transition-all lg:hidden cursor-pointer"
                >
                    <Plus className="h-6 w-6" aria-hidden="true" />
                </button>
            )}
        </div>
    );
}

import { APP_ROUTES } from '@/app/router/routeMeta';
import { usePatientsList } from '@/features/patients/api/patientsApi';
import type { ApiPatientListItem } from '@/features/patients/types';
import { getPatientDisplayName } from '@/features/patients/utils/clinical';
import {
    apiClient,
    getApiErrorCode,
    getApiErrorMessage,
    getApiErrorStatus,
    getApiValidationErrors,
} from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Select, Textarea } from '@/shared/components/ui/FormFields';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
    AlertTriangle,
    BadgeCheck,
    Calendar as CalendarIcon,
    CalendarPlus,
    Check,
    ClipboardCheck,
    Clock,
    FlaskConical,
    Loader2,
    RefreshCw,
    Search,
    Stethoscope,
    UserPlus,
    Wrench,
    X,
} from 'lucide-react';
import { useEffect, useId, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import {
    appointmentKeys,
    useAppointmentConflicts,
    useCreateAppointment,
    useUpdateAppointment,
} from '../api/appointmentsApi';
import {
    appointmentFormSchema,
    buildAppointmentFormValues,
    toCreateAppointmentPayload,
    toUpdateAppointmentPayload,
    type AppointmentFormValues,
} from '../schemas/appointmentFormSchema';
import { appointmentDetailResponseSchema } from '../schemas/appointmentResponseSchemas';
import type {
    ApiAppointment,
    AppointmentProfessionalOption,
    AppointmentStatus,
    AppointmentType,
} from '../types';
import {
    addDaysIso,
    addMinutesToTime,
    ALL_APPOINTMENT_STATUSES,
    APPOINTMENT_STATUS_LABELS,
    APPOINTMENT_TYPE_LABELS,
    buildClinicIsoTimestamp,
    DURATION_PRESETS,
    formatDurationLabel,
    getDurationMinutes,
    getTodayIsoDate,
} from '../utils/scheduleUtils';
interface AppointmentFormDrawerProps {
    open: boolean;
    onClose: () => void;
    editingAppointment: ApiAppointment | null;
    initialDate: string;
    initialStartTime: string;
    initialProfessionalId: string;
    professionals: readonly AppointmentProfessionalOption[];
    currentUserId: string | null;
    canViewPatients: boolean;
    canCreatePatients: boolean;
    onSaved: (savedDate: string) => void;
}
const TYPE_OPTIONS: readonly {
    value: AppointmentType;
    label: string;
    icon: typeof Stethoscope;
}[] = [
    { value: 'consultation', label: 'Consulta', icon: Stethoscope },
    { value: 'follow_up', label: 'Retorno', icon: RefreshCw },
    { value: 'evaluation', label: 'Avaliação', icon: ClipboardCheck },
    { value: 'procedure', label: 'Procedimento', icon: Wrench },
    { value: 'exam', label: 'Exame', icon: FlaskConical },
    { value: 'overbooking', label: 'Encaixe', icon: CalendarPlus },
    { value: 'authorized_follow_up', label: 'Retorno Autorizado', icon: BadgeCheck },
];
const CREATE_STATUS_OPTIONS: readonly AppointmentStatus[] = ['scheduled', 'confirmed', 'waitlist'];
const SERVER_FORM_FIELDS = new Set<keyof AppointmentFormValues>([
    'patientId',
    'patientName',
    'professionalId',
    'date',
    'startTime',
    'endTime',
    'type',
    'status',
    'notes',
]);
interface SelectedPatientBadge {
    id: string;
    displayName: string;
    subtitle: string | null;
}
function AppointmentFormDrawerContent({
    onClose,
    editingAppointment,
    initialDate,
    initialStartTime,
    initialProfessionalId,
    professionals,
    currentUserId,
    canViewPatients,
    canCreatePatients,
    onSaved,
}: Omit<AppointmentFormDrawerProps, 'open'>) {
    const titleId = useId();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateAppointment();
    const updateMutation = useUpdateAppointment();
    const [syncedEditing, setSyncedEditing] = useState<ApiAppointment | null>(null);
    const activeEditing = syncedEditing ?? editingAppointment;
    const [staleVersionBanner, setStaleVersionBanner] = useState(false);
    const [isReloadingLatest, setIsReloadingLatest] = useState(false);
    const [pendingDiscardAction, setPendingDiscardAction] = useState<
        'close' | 'new-patient' | null
    >(null);
    const [patientQuery, setPatientQuery] = useState<string>(() =>
        editingAppointment && !editingAppointment.patientId ? editingAppointment.patientName : '',
    );
    const [selectedPatientBadge, setSelectedPatientBadge] = useState<SelectedPatientBadge | null>(
        () =>
            editingAppointment?.patientId
                ? {
                      id: editingAppointment.patientId,
                      displayName: editingAppointment.patientName,
                      subtitle: 'Paciente cadastrado',
                  }
                : null,
    );
    const debouncedPatientQuery = useDebounce(patientQuery.trim(), 250);
    const hasMinimumPatientSearch = debouncedPatientQuery.length >= 2;
    const defaultValues = buildAppointmentFormValues(editingAppointment, {
        date: initialDate,
        startTime: initialStartTime,
        professionalId: initialProfessionalId || professionals[0]?.id || '',
    });
    const {
        register,
        handleSubmit,
        control,
        setValue,
        setError,
        reset,
        formState: { errors, isDirty },
    } = useForm<AppointmentFormValues>({
        resolver: zodResolver(appointmentFormSchema),
        defaultValues,
    });
    const [
        selectedPatientId = '',
        selectedType = 'consultation',
        selectedStatus = 'scheduled',
        watchedProfessionalId = '',
        watchedDate = '',
        watchedStartTime = '',
        watchedEndTime = '',
    ] = useWatch({
        control,
        name: ['patientId', 'type', 'status', 'professionalId', 'date', 'startTime', 'endTime'],
    });
    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const requestClose = () => {
        if (isSubmitting || isReloadingLatest) return;
        if (isDirty) {
            setPendingDiscardAction('close');
            return;
        }
        onClose();
    };
    const handleNewPatientLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (isDirty) {
            event.preventDefault();
            setPendingDiscardAction('new-patient');
            return;
        }
        onClose();
    };
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isSubmitting && !isReloadingLatest) {
                if (isDirty) {
                    setPendingDiscardAction('close');
                } else {
                    onClose();
                }
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = prevOverflow;
        };
    }, [isDirty, isReloadingLatest, isSubmitting, onClose]);
    const {
        data: patientsData,
        isFetching: isSearchingPatients,
        isError: isPatientsError,
        error: patientsError,
        refetch: refetchPatients,
    } = usePatientsList(
        { page: 1, limit: 6, search: debouncedPatientQuery },
        canViewPatients && !selectedPatientId && hasMinimumPatientSearch,
    );
    const matchingPatients = hasMinimumPatientSearch ? (patientsData?.patients ?? []) : [];
    const currentDuration = getDurationMinutes(watchedStartTime, watchedEndTime);
    const hasValidTimeRange =
        Boolean(watchedProfessionalId) &&
        /^\d{4}-\d{2}-\d{2}$/.test(watchedDate) &&
        /^\d{2}:\d{2}$/.test(watchedStartTime) &&
        /^\d{2}:\d{2}$/.test(watchedEndTime) &&
        currentDuration >= 5;
    const conflictsParams = hasValidTimeRange
        ? {
              professionalId: watchedProfessionalId,
              startsAt: buildClinicIsoTimestamp(watchedDate, watchedStartTime),
              endsAt: buildClinicIsoTimestamp(watchedDate, watchedEndTime),
              ...(activeEditing?.id ? { excludeId: activeEditing.id } : {}),
          }
        : null;
    const { data: conflicts = [] } = useAppointmentConflicts(conflictsParams, hasValidTimeRange);
    const todayIso = getTodayIsoDate();
    const tomorrowIso = addDaysIso(todayIso, 1);
    const nextWeekIso = addDaysIso(todayIso, 7);
    const handleSelectPatient = (patient: ApiPatientListItem) => {
        const displayName = getPatientDisplayName(patient);
        const coverage =
            patient.coverageType === 'convenio'
                ? patient.insuranceName || 'Convênio'
                : 'Particular';
        setValue('patientId', patient.id, { shouldDirty: true, shouldValidate: true });
        setValue('patientName', displayName, { shouldDirty: true, shouldValidate: true });
        setSelectedPatientBadge({
            id: patient.id,
            displayName,
            subtitle: `${formatPhoneMask(patient.phone)} · ${coverage}`,
        });
        setPatientQuery('');
    };
    const handleClearSelectedPatient = () => {
        setValue('patientId', '', { shouldDirty: true });
        setValue('patientName', '', { shouldDirty: true });
        setSelectedPatientBadge(null);
        setPatientQuery('');
    };
    const handlePatientQueryChange = (rawValue: string) => {
        setPatientQuery(rawValue);
        setValue('patientId', '', { shouldDirty: true });
        setValue('patientName', rawValue, { shouldDirty: true, shouldValidate: true });
    };
    const handleStartTimeChange = (newStart: string) => {
        const preservedDuration = currentDuration > 0 ? currentDuration : 60;
        setValue('startTime', newStart, { shouldDirty: true, shouldValidate: true });
        if (newStart && newStart.includes(':')) {
            setValue('endTime', addMinutesToTime(newStart, preservedDuration), {
                shouldDirty: true,
                shouldValidate: true,
            });
        }
    };
    const handleApplyDuration = (minutes: number) => {
        const baseStart = watchedStartTime || '09:00';
        setValue('endTime', addMinutesToTime(baseStart, minutes), {
            shouldDirty: true,
            shouldValidate: true,
        });
    };
    const handleReloadLatest = async () => {
        if (!activeEditing) return;
        setIsReloadingLatest(true);
        try {
            const { data } = await apiClient.get<unknown>(`/appointments/${activeEditing.id}`);
            const latest = appointmentDetailResponseSchema.parse(data).appointment;
            setSyncedEditing(latest);
            reset(
                buildAppointmentFormValues(latest, {
                    date: latest.date,
                    startTime: latest.startTime,
                    professionalId: latest.professionalId ?? professionals[0]?.id ?? '',
                }),
            );
            setSelectedPatientBadge(
                latest.patientId
                    ? {
                          id: latest.patientId,
                          displayName: latest.patientName,
                          subtitle: 'Paciente cadastrado',
                      }
                    : null,
            );
            setPatientQuery(latest.patientId ? '' : latest.patientName);
            setStaleVersionBanner(false);
            addToast({
                variant: 'info',
                title: 'Versão atual carregada',
                description:
                    'Os dados mais recentes do agendamento foram atualizados no formulário.',
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível recarregar o agendamento',
                description: getApiErrorMessage(err),
            });
        } finally {
            setIsReloadingLatest(false);
        }
    };
    const onSubmit = async (values: AppointmentFormValues) => {
        try {
            if (activeEditing) {
                const payload = toUpdateAppointmentPayload(values, activeEditing, true);
                await updateMutation.mutateAsync({
                    id: activeEditing.id,
                    payload,
                    previousPatientId: activeEditing.patientId,
                });
                addToast({
                    variant: 'success',
                    title: 'Agendamento atualizado',
                    description: `${values.patientName.trim()} às ${values.startTime}.`,
                });
            } else {
                const payload = toCreateAppointmentPayload(values, true);
                await createMutation.mutateAsync(payload);
                addToast({
                    variant: 'success',
                    title: 'Horário agendado',
                    description: `${values.patientName.trim()} em ${values.date.split('-').reverse().join('/')} às ${values.startTime}.`,
                });
            }
            onSaved(values.date);
        } catch (err) {
            if (
                getApiErrorStatus(err) === 409 &&
                getApiErrorCode(err) === 'APPOINTMENT_STALE_VERSION' &&
                activeEditing
            ) {
                setStaleVersionBanner(true);
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
                void queryClient.invalidateQueries({
                    queryKey: appointmentKeys.detail(activeEditing.id),
                });
            }
            const validationErrors = getApiValidationErrors(err);
            for (const item of validationErrors) {
                if (!item.field || !item.message) continue;
                const mappedField =
                    item.field === 'startsAt'
                        ? 'startTime'
                        : item.field === 'endsAt'
                          ? 'endTime'
                          : (item.field as keyof AppointmentFormValues);
                if (SERVER_FORM_FIELDS.has(mappedField)) {
                    setError(mappedField, { type: 'server', message: item.message });
                }
            }
            addToast({
                variant: 'error',
                title: activeEditing
                    ? 'Não foi possível atualizar o agendamento'
                    : 'Não foi possível criar o agendamento',
                description: getApiErrorMessage(err),
            });
        }
    };
    if (typeof document === 'undefined') return null;
    const statusOptions = activeEditing ? ALL_APPOINTMENT_STATUSES : CREATE_STATUS_OPTIONS;
    const professionalOptions: readonly AppointmentProfessionalOption[] =
        activeEditing?.professionalId &&
        !professionals.some((p) => p.id === activeEditing.professionalId)
            ? [
                  ...professionals,
                  {
                      id: activeEditing.professionalId,
                      name: activeEditing.professionalName,
                      subtitle: null,
                      accessLevel: 'manage',
                      canCreate: true,
                      canUpdate: true,
                      canDelete: false,
                  },
              ]
            : professionals;
    const singleCreateProfessional =
        !activeEditing && professionalOptions.length === 1 ? professionalOptions[0] : null;
    const headerSubtitle = activeEditing
        ? 'Ajuste horário, profissional ou dados do atendimento.'
        : singleCreateProfessional
          ? `Novo horário em ${formatDateBr(watchedDate)} na agenda de ${singleCreateProfessional.name}.`
          : `Novo horário em ${formatDateBr(watchedDate)}. Selecione um paciente cadastrado ou informe o nome avulso.`;
    return (
        <>
            {createPortal(
                <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            requestClose();
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        className="relative flex max-h-[92dvh] sm:max-h-[88dvh] w-full sm:max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div
                            className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden shrink-0"
                            aria-hidden="true"
                        />
                        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800 shrink-0">
                            <div className="min-w-0">
                                <h2
                                    id={titleId}
                                    className="font-display text-lg font-semibold text-slate-950 dark:text-white"
                                >
                                    {activeEditing ? 'Editar agendamento' : 'Novo agendamento'}
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    {headerSubtitle}
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={isSubmitting || isReloadingLatest}
                                onClick={requestClose}
                                aria-label="Fechar janela"
                                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </div>
                        <form
                            id="appointment-drawer-form"
                            onSubmit={handleSubmit(onSubmit)}
                            noValidate
                            className="sidebar-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-6"
                        >
                            {staleVersionBanner && activeEditing && (
                                <div
                                    role="alert"
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
                                >
                                    <div className="flex items-start gap-2 min-w-0">
                                        <AlertTriangle
                                            className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <div>
                                            <p className="font-semibold">
                                                Este agendamento foi atualizado por outro usuário.
                                            </p>
                                            <p className="mt-0.5 text-amber-900/90 dark:text-amber-200/90">
                                                Recarregue a versão atual para não sobrescrever
                                                alterações recentes.
                                            </p>
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        loading={isReloadingLatest}
                                        onClick={() => void handleReloadLatest()}
                                    >
                                        Recarregar versão atual
                                    </Button>
                                </div>
                            )}
                            <section className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <label
                                        htmlFor="schedule-patient-search"
                                        className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                                    >
                                        Paciente <span className="text-red-500">*</span>
                                    </label>
                                    {canCreatePatients && (
                                        <Link
                                            to={APP_ROUTES.patientsNew}
                                            onClick={handleNewPatientLinkClick}
                                            className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200 whitespace-nowrap"
                                        >
                                            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                            <span>Cadastrar paciente</span>
                                        </Link>
                                    )}
                                </div>
                                {selectedPatientBadge ? (
                                    <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/50 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar
                                                name={selectedPatientBadge.displayName}
                                                size="md"
                                            />
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                                                    {selectedPatientBadge.displayName}
                                                </p>
                                                {selectedPatientBadge.subtitle && (
                                                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate font-mono tabular-nums">
                                                        {selectedPatientBadge.subtitle}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleClearSelectedPatient}
                                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                                        >
                                            Trocar
                                        </button>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div className="relative">
                                            <Search
                                                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                                aria-hidden="true"
                                            />
                                            <input
                                                id="schedule-patient-search"
                                                type="text"
                                                value={patientQuery}
                                                onChange={(e) =>
                                                    handlePatientQueryChange(e.target.value)
                                                }
                                                placeholder={
                                                    canViewPatients
                                                        ? 'Buscar por nome, CPF completo ou telefone, ou digitar paciente avulso...'
                                                        : 'Digite o nome do paciente para agendar...'
                                                }
                                                aria-invalid={
                                                    Boolean(errors.patientName) || undefined
                                                }
                                                className={cn(
                                                    'w-full min-h-11 rounded-lg border bg-white pl-10 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500',
                                                    errors.patientName
                                                        ? 'border-red-500 focus:border-red-500'
                                                        : 'border-slate-300 hover:border-slate-400 focus:border-brand-700 dark:border-slate-700 dark:hover:border-slate-600 dark:focus:border-brand-400',
                                                )}
                                            />
                                            {hasMinimumPatientSearch && isSearchingPatients && (
                                                <Loader2
                                                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </div>
                                        {errors.patientName?.message && (
                                            <p
                                                role="alert"
                                                className="text-xs font-medium text-red-600 dark:text-red-400"
                                            >
                                                {errors.patientName.message}
                                            </p>
                                        )}
                                        {canViewPatients &&
                                            hasMinimumPatientSearch &&
                                            matchingPatients.length > 0 && (
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/60 divide-y divide-slate-200/70 overflow-hidden dark:border-slate-800 dark:bg-slate-950/60 dark:divide-slate-800">
                                                    {matchingPatients.map((patient) => {
                                                        const displayName =
                                                            getPatientDisplayName(patient);
                                                        return (
                                                            <button
                                                                key={patient.id}
                                                                type="button"
                                                                onClick={() =>
                                                                    handleSelectPatient(patient)
                                                                }
                                                                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer"
                                                            >
                                                                <div className="flex items-center gap-2.5 min-w-0">
                                                                    <Avatar
                                                                        name={displayName}
                                                                        size="sm"
                                                                    />
                                                                    <div className="min-w-0">
                                                                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                                                            {displayName}
                                                                        </p>
                                                                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                                                                            {formatCpfDisplay(
                                                                                patient.cpf,
                                                                            )}{' '}
                                                                            ·{' '}
                                                                            {formatPhoneMask(
                                                                                patient.phone,
                                                                            )}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                                                                    {patient.coverageType ===
                                                                    'convenio'
                                                                        ? patient.insuranceName ||
                                                                          'Convênio'
                                                                        : 'Particular'}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        {canViewPatients &&
                                            hasMinimumPatientSearch &&
                                            isPatientsError && (
                                                <div
                                                    role="alert"
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                                                >
                                                    <span>{getApiErrorMessage(patientsError)}</span>
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => void refetchPatients()}
                                                    >
                                                        Tentar novamente
                                                    </Button>
                                                </div>
                                            )}
                                        {hasMinimumPatientSearch &&
                                            !isSearchingPatients &&
                                            !isPatientsError &&
                                            matchingPatients.length === 0 && (
                                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                                    Nenhum paciente cadastrado com esse filtro —
                                                    será agendado como{' '}
                                                    <span className="font-medium text-slate-800 dark:text-slate-200">
                                                        “{patientQuery.trim()}”
                                                    </span>{' '}
                                                    (atendimento avulso).
                                                </p>
                                            )}
                                    </div>
                                )}
                            </section>
                            <section className="space-y-2">
                                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    Tipo de atendimento
                                </span>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {TYPE_OPTIONS.map((opt) => {
                                        const Icon = opt.icon;
                                        const active = selectedType === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() =>
                                                    setValue('type', opt.value, {
                                                        shouldDirty: true,
                                                        shouldValidate: true,
                                                    })
                                                }
                                                aria-pressed={active}
                                                className={cn(
                                                    'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer',
                                                    active
                                                        ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70',
                                                )}
                                            >
                                                <Icon
                                                    className={cn(
                                                        'h-4 w-4 shrink-0',
                                                        active
                                                            ? 'text-brand-700 dark:text-brand-300'
                                                            : 'text-slate-400 dark:text-slate-500',
                                                    )}
                                                    aria-hidden="true"
                                                />
                                                <span className="truncate">{opt.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                            <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Data e horário</span>
                                    </span>
                                    <div className="flex items-center gap-1">
                                        {[
                                            { label: 'Hoje', iso: todayIso },
                                            { label: 'Amanhã', iso: tomorrowIso },
                                            { label: '+7 dias', iso: nextWeekIso },
                                        ].map((quick) => (
                                            <button
                                                key={quick.label}
                                                type="button"
                                                onClick={() =>
                                                    setValue('date', quick.iso, {
                                                        shouldDirty: true,
                                                        shouldValidate: true,
                                                    })
                                                }
                                                className={cn(
                                                    'px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                    watchedDate === quick.iso
                                                        ? 'bg-brand-700 text-brand-fg dark:bg-brand-600 dark:text-white'
                                                        : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800',
                                                )}
                                            >
                                                {quick.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <Input
                                        id="apt-date"
                                        label="Data"
                                        type="date"
                                        requiredMark
                                        error={errors.date?.message}
                                        {...register('date')}
                                    />
                                    <Input
                                        id="apt-start"
                                        label="Início"
                                        type="time"
                                        requiredMark
                                        error={errors.startTime?.message}
                                        value={watchedStartTime}
                                        onChange={(e) => handleStartTimeChange(e.target.value)}
                                    />
                                    <Input
                                        id="apt-end"
                                        label="Término"
                                        type="time"
                                        requiredMark
                                        error={errors.endTime?.message}
                                        {...register('endTime')}
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                            <span>Duração rápida</span>
                                        </span>
                                        <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                                            {currentDuration > 0
                                                ? formatDurationLabel(currentDuration)
                                                : 'Horário inválido'}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-5 gap-1.5">
                                        {DURATION_PRESETS.map((mins) => {
                                            const isActive = currentDuration === mins;
                                            return (
                                                <button
                                                    key={mins}
                                                    type="button"
                                                    onClick={() => handleApplyDuration(mins)}
                                                    aria-pressed={isActive}
                                                    className={cn(
                                                        'min-h-9 rounded-lg border text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer whitespace-nowrap',
                                                        isActive
                                                            ? 'border-brand-600 bg-brand-700 text-brand-fg dark:border-brand-500 dark:bg-brand-600 dark:text-white'
                                                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    {formatDurationLabel(mins)}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                {conflicts.length > 0 && (
                                    <div
                                        role="status"
                                        className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
                                    >
                                        <AlertTriangle
                                            className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <div className="space-y-1 min-w-0">
                                            <p className="font-semibold">
                                                Horário simultâneo ({conflicts.length}{' '}
                                                {conflicts.length === 1
                                                    ? 'atendimento'
                                                    : 'atendimentos'}
                                                )
                                            </p>
                                            <p className="text-amber-900/90 dark:text-amber-200/90">
                                                Já existe{' '}
                                                <span className="font-medium">
                                                    {conflicts[0].patientName} (
                                                    {conflicts[0].startTime}–{conflicts[0].endTime})
                                                </span>{' '}
                                                neste intervalo para este profissional. Você pode
                                                salvar normalmente.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </section>
                            <section className="space-y-4">
                                {singleCreateProfessional ? (
                                    <input type="hidden" {...register('professionalId')} />
                                ) : (
                                    <Select
                                        id="apt-professional"
                                        label="Profissional responsável"
                                        requiredMark
                                        error={errors.professionalId?.message}
                                        {...register('professionalId')}
                                    >
                                        {professionalOptions.length === 0 && (
                                            <option value="">Nenhum profissional disponível</option>
                                        )}
                                        {professionalOptions.map((prof) => (
                                            <option key={prof.id} value={prof.id}>
                                                {prof.name}
                                                {prof.subtitle ? ` — ${prof.subtitle}` : ''}
                                            </option>
                                        ))}
                                    </Select>
                                )}
                                <div className="space-y-2">
                                    <span className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                                        {activeEditing ? 'Situação' : 'Situação inicial'}
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {statusOptions.map((st) => {
                                            const active = selectedStatus === st;
                                            const isStartRestricted =
                                                st === 'in_progress' &&
                                                (!currentUserId ||
                                                    watchedProfessionalId !== currentUserId) &&
                                                activeEditing?.status !== 'in_progress';
                                            return (
                                                <button
                                                    key={st}
                                                    type="button"
                                                    disabled={isStartRestricted}
                                                    title={
                                                        isStartRestricted
                                                            ? 'Apenas o dono da agenda pode iniciar o atendimento'
                                                            : undefined
                                                    }
                                                    onClick={() =>
                                                        setValue('status', st, {
                                                            shouldDirty: true,
                                                            shouldValidate: true,
                                                        })
                                                    }
                                                    aria-pressed={active}
                                                    className={cn(
                                                        'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap',
                                                        active
                                                            ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    {active && (
                                                        <Check
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                    <span>{APPOINTMENT_STATUS_LABELS[st]}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </section>
                            <Textarea
                                id="apt-notes"
                                label="Observações de recepção"
                                helperText="Opcional — sala, preparo prévio ou orientações rápidas."
                                rows={3}
                                placeholder={`Ex.: ${APPOINTMENT_TYPE_LABELS[selectedType]} com exames anteriores, confirmar chegada 10 min antes...`}
                                error={errors.notes?.message}
                                {...register('notes')}
                            />
                        </form>
                        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={isSubmitting || isReloadingLatest}
                                onClick={requestClose}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                form="appointment-drawer-form"
                                loading={isSubmitting}
                                disabled={isReloadingLatest}
                            >
                                {activeEditing ? 'Salvar alterações' : 'Confirmar agendamento'}
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body,
            )}
            <ConfirmDialog
                open={pendingDiscardAction !== null}
                onClose={() => setPendingDiscardAction(null)}
                onConfirm={() => {
                    const action = pendingDiscardAction;
                    setPendingDiscardAction(null);
                    onClose();
                    if (action === 'new-patient') {
                        void navigate(APP_ROUTES.patientsNew);
                    }
                }}
                title="Descartar alterações?"
                description="Você possui alterações não salvas neste agendamento. Se continuar, elas serão perdidas."
                confirmLabel="Descartar"
                cancelLabel="Continuar editando"
                variant="danger"
            />
        </>
    );
}
export function AppointmentFormDrawer(props: AppointmentFormDrawerProps) {
    if (!props.open) return null;
    const formKey = `${props.editingAppointment?.id ?? 'new'}:${props.initialDate}:${props.initialStartTime}:${props.initialProfessionalId}`;
    return <AppointmentFormDrawerContent key={formKey} {...props} />;
}

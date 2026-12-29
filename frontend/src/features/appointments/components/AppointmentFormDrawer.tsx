import { APP_ROUTES } from '@/app/router/routeMeta';
import {
    useAppointmentFinancialSummary,
    useSetAppointmentServices,
} from '@/features/financial/api/financialApi';
import { AppointmentServicesPicker } from '@/features/financial/components/AppointmentServicesPicker';
import type { PlannedServiceDraft } from '@/features/financial/types';
import { formatCentsToBRL } from '@/features/financial/utils/money';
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
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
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
    ClipboardList,
    Clock,
    FlaskConical,
    HeartPulse,
    RefreshCw,
    Stethoscope,
    UserPlus,
    Wallet,
    Wrench,
    X,
} from 'lucide-react';
import { useEffect, useId, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useForm, useWatch, type FieldErrors } from 'react-hook-form';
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
import { APPOINTMENT_STATUS_DOT_STYLES } from './scheduleStyles';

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
    initialPatient?: { id: string; name: string; subtitle?: string | null } | null;
    initialPlannedServices?: PlannedServiceDraft[] | null;
    initialType?: AppointmentType;
    onSavedAppointment?: (appointment: ApiAppointment) => void;
}

type FormTab = 'schedule' | 'services' | 'status';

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
    'examDeliveryForecastDate',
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
    initialPatient = null,
    initialPlannedServices = null,
    initialType,
    onSavedAppointment,
}: Omit<AppointmentFormDrawerProps, 'open'>) {
    const titleId = useId();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const createMutation = useCreateAppointment();
    const updateMutation = useUpdateAppointment();
    const setServicesMutation = useSetAppointmentServices();

    const [activeTab, setActiveTab] = useState<FormTab>('schedule');
    const [syncedEditing, setSyncedEditing] = useState<ApiAppointment | null>(null);
    const activeEditing = syncedEditing ?? editingAppointment;
    const { data: appointmentFinancialSummary } = useAppointmentFinancialSummary(
        activeEditing?.id,
        Boolean(activeEditing?.id),
    );
    const [editedServices, setEditedServices] = useState<PlannedServiceDraft[] | null>(null);
    const initialServices =
        initialPlannedServices && initialPlannedServices.length > 0 ? initialPlannedServices : null;
    const serverPlannedServices: PlannedServiceDraft[] = (
        appointmentFinancialSummary?.services ?? []
    )
        .filter((svc): svc is typeof svc & { serviceId: string } => Boolean(svc.serviceId))
        .map((svc) => ({
            rowKey: svc.id,
            serviceId: svc.serviceId,
            serviceName: svc.serviceName,
            category: svc.category,
            quantity: svc.quantity,
            cashPriceCents: svc.cashPriceCents,
            installmentPriceCents: svc.installmentPriceCents,
            materialCostCents: svc.materialCostCents,
        }));
    const currentPlannedServices =
        editedServices ?? (activeEditing ? serverPlannedServices : (initialServices ?? []));
    const isServicesLockedByPaidOrder = appointmentFinancialSummary?.order?.status === 'paid';
    const [staleVersionBanner, setStaleVersionBanner] = useState(false);
    const [referenceNowMs] = useState(() => Date.now());
    const [isReloadingLatest, setIsReloadingLatest] = useState(false);
    const [pendingDiscardAction, setPendingDiscardAction] = useState<
        'close' | 'new-patient' | null
    >(null);
    const [patientQuery, setPatientQuery] = useState<string>(() =>
        editingAppointment && !editingAppointment.patientId ? editingAppointment.patientName : '',
    );
    const [professionalSearch, setProfessionalSearch] = useState('');
    const [selectedPatientBadge, setSelectedPatientBadge] = useState<SelectedPatientBadge | null>(
        () =>
            editingAppointment?.patientId
                ? {
                      id: editingAppointment.patientId,
                      displayName: editingAppointment.patientName,
                      subtitle: 'Paciente cadastrado',
                  }
                : initialPatient
                  ? {
                        id: initialPatient.id,
                        displayName: initialPatient.name,
                        subtitle: initialPatient.subtitle ?? 'Paciente cadastrado',
                    }
                  : null,
    );
    const debouncedPatientQuery = useDebounce(patientQuery.trim(), 250);
    const hasMinimumPatientSearch = debouncedPatientQuery.length >= 1;
    const defaultValues = buildAppointmentFormValues(editingAppointment, {
        date: initialDate,
        startTime: initialStartTime,
        professionalId: initialProfessionalId || professionals[0]?.id || '',
        patient: initialPatient ? { id: initialPatient.id, name: initialPatient.name } : undefined,
        type: initialType,
    });
    const {
        register,
        handleSubmit,
        control,
        setValue,
        setError,
        reset,
        formState: { errors, isDirty, isSubmitted },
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
        watchedNotes = '',
    ] = useWatch({
        control,
        name: [
            'patientId',
            'type',
            'status',
            'professionalId',
            'date',
            'startTime',
            'endTime',
            'notes',
        ],
    });
    const isSubmitting =
        createMutation.isPending || updateMutation.isPending || setServicesMutation.isPending;
    const hasUnsavedChanges = isDirty || editedServices !== null;

    const requestClose = () => {
        if (isSubmitting || isReloadingLatest) return;
        if (hasUnsavedChanges) {
            setPendingDiscardAction('close');
            return;
        }
        onClose();
    };

    const handleNewPatientLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (hasUnsavedChanges) {
            event.preventDefault();
            setPendingDiscardAction('new-patient');
            return;
        }
        onClose();
    };

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isSubmitting && !isReloadingLatest) {
                if (hasUnsavedChanges) {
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
    }, [hasUnsavedChanges, isReloadingLatest, isSubmitting, onClose]);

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
    const isPastStart =
        !activeEditing &&
        Boolean(watchedDate) &&
        Boolean(watchedStartTime) &&
        new Date(buildClinicIsoTimestamp(watchedDate, watchedStartTime)).getTime() <
            referenceNowMs;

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
        setValue('patientName', rawValue, {
            shouldDirty: true,
            shouldValidate: isSubmitted || rawValue.trim().length > 0,
        });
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

    const handleInvalidSubmit = (formErrors: FieldErrors<AppointmentFormValues>) => {
        if (
            formErrors.patientId ||
            formErrors.patientName ||
            formErrors.professionalId ||
            formErrors.date ||
            formErrors.startTime ||
            formErrors.endTime ||
            formErrors.type ||
            formErrors.examDeliveryForecastDate
        ) {
            setActiveTab('schedule');
            return;
        }
        if (formErrors.status || formErrors.notes) {
            setActiveTab('status');
        }
    };

    const onSubmit = async (values: AppointmentFormValues) => {
        try {
            let savedAppointment: ApiAppointment | null = null;
            if (activeEditing) {
                const payload = toUpdateAppointmentPayload(values, activeEditing, true);
                const updated = await updateMutation.mutateAsync({
                    id: activeEditing.id,
                    payload,
                    previousPatientId: activeEditing.patientId,
                });
                savedAppointment = updated;
                if (editedServices !== null && !isServicesLockedByPaidOrder) {
                    await setServicesMutation.mutateAsync({
                        appointmentId: updated.id,
                        services: editedServices.map((s) => ({
                            serviceId: s.serviceId,
                            quantity: s.quantity,
                            materialCostCents: s.materialCostCents,
                        })),
                    });
                }
                addToast({
                    variant: 'success',
                    title: 'Agendamento atualizado',
                    description: `${values.patientName.trim()} às ${values.startTime}.`,
                });
            } else {
                const payload = toCreateAppointmentPayload(values, true);
                const created = await createMutation.mutateAsync(payload);
                savedAppointment = created;
                const servicesToPersist = editedServices ?? initialServices;
                let servicesFailed = false;
                if (servicesToPersist && servicesToPersist.length > 0) {
                    try {
                        await setServicesMutation.mutateAsync({
                            appointmentId: created.id,
                            services: servicesToPersist.map((s) => ({
                                serviceId: s.serviceId,
                                quantity: s.quantity,
                                materialCostCents: s.materialCostCents,
                            })),
                        });
                    } catch {
                        servicesFailed = true;
                        addToast({
                            variant: 'warning',
                            title: 'Horário agendado, mas serviços não foram salvos',
                            description:
                                'Abra o agendamento para vincular os serviços novamente sem duplicar o horário.',
                        });
                    }
                }
                if (!servicesFailed) {
                    addToast({
                        variant: 'success',
                        title: 'Horário agendado',
                        description: `${values.patientName.trim()} em ${values.date.split('-').reverse().join('/')} às ${values.startTime}.`,
                    });
                }
            }
            onSaved(values.date);
            if (savedAppointment) {
                onSavedAppointment?.(savedAppointment);
            }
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
            let jumpToSchedule = false;
            let jumpToStatus = false;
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
                    if (mappedField === 'status' || mappedField === 'notes') {
                        jumpToStatus = true;
                    } else {
                        jumpToSchedule = true;
                    }
                }
            }
            if (jumpToSchedule) {
                setActiveTab('schedule');
            } else if (jumpToStatus) {
                setActiveTab('status');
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
                      avatarUrl: activeEditing.professionalAvatarUrl,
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
        ? 'Ajuste dados do paciente, horário, serviços ou situação em abas separadas.'
        : singleCreateProfessional
          ? `Novo horário em ${formatDateBr(watchedDate)} na agenda de ${singleCreateProfessional.name}.`
          : `Novo horário em ${formatDateBr(watchedDate)}. Selecione um paciente cadastrado ou informe o nome avulso.`;

    const hasScheduleErrors = Boolean(
        errors.patientId ||
        errors.patientName ||
        errors.professionalId ||
        errors.date ||
        errors.startTime ||
        errors.endTime ||
        errors.type ||
        errors.examDeliveryForecastDate,
    );
    const hasStatusErrors = Boolean(errors.status || errors.notes);
    const plannedTotalCashCents = currentPlannedServices.reduce(
        (acc, svc) => acc + svc.cashPriceCents * svc.quantity,
        0,
    );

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
                        className="relative flex max-h-[92dvh] sm:max-h-[88dvh] w-full max-w-[100vw] sm:max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
                    >
                        <div
                            className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden shrink-0"
                            aria-hidden="true"
                        />

                        <div className="border-b border-slate-200 px-4 py-4 sm:px-6 dark:border-slate-800 shrink-0 space-y-3">
                            <div className="flex items-start justify-between gap-4">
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

                            <nav
                                role="tablist"
                                aria-label="Etapas do agendamento"
                                className="flex items-center gap-1.5 overflow-x-auto pt-1"
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'schedule'}
                                    onClick={() => setActiveTab('schedule')}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === 'schedule'
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                    )}
                                >
                                    <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Paciente e Horário</span>
                                    {hasScheduleErrors && (
                                        <span
                                            aria-label="Contém campos inválidos"
                                            className="h-2 w-2 rounded-full bg-red-500"
                                        />
                                    )}
                                </button>

                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'services'}
                                    onClick={() => setActiveTab('services')}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === 'services'
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                    )}
                                >
                                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Serviços e Financeiro</span>
                                    {currentPlannedServices.length > 0 && (
                                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                            {currentPlannedServices.length}
                                        </span>
                                    )}
                                </button>

                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'status'}
                                    onClick={() => setActiveTab('status')}
                                    className={cn(
                                        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                        activeTab === 'status'
                                            ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                    )}
                                >
                                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Situação e Observações</span>
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'h-2 w-2 rounded-full',
                                            APPOINTMENT_STATUS_DOT_STYLES[selectedStatus],
                                        )}
                                    />
                                    {watchedNotes.trim() !== '' && (
                                        <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                            Obs.
                                        </span>
                                    )}
                                    {hasStatusErrors && (
                                        <span
                                            aria-label="Contém campos inválidos"
                                            className="h-2 w-2 rounded-full bg-red-500"
                                        />
                                    )}
                                </button>
                            </nav>
                        </div>

                        <form
                            id="appointment-drawer-form"
                            onSubmit={handleSubmit(onSubmit, handleInvalidSubmit)}
                            noValidate
                            className="sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 min-h-85 space-y-5"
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

                            {/* Aba 1: Paciente, Profissional, Data/Horário e Tipo */}
                            <div
                                role="tabpanel"
                                className={cn('space-y-5', activeTab !== 'schedule' && 'hidden')}
                            >
                                <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                                    <div className="space-y-2">
                                        <input type="hidden" {...register('patientId')} />
                                        <input type="hidden" {...register('patientName')} />

                                        <AsyncSearchCombobox
                                            label="Paciente"
                                            requiredMark
                                            disabled={false}
                                            disableDropdown={!canViewPatients}
                                            minSearchLength={1}
                                            loading={
                                                canViewPatients &&
                                                (isSearchingPatients ||
                                                    (patientQuery.trim().length >= 1 &&
                                                        patientQuery.trim() !==
                                                            debouncedPatientQuery))
                                            }
                                            searchValue={patientQuery}
                                            onSearchChange={handlePatientQueryChange}
                                            selectedOption={
                                                selectedPatientBadge
                                                    ? {
                                                          id: selectedPatientBadge.id,
                                                          label: selectedPatientBadge.displayName,
                                                          sublabel:
                                                              selectedPatientBadge.subtitle ??
                                                              undefined,
                                                      }
                                                    : null
                                            }
                                            onSelect={(option) => {
                                                if (!option) {
                                                    handleClearSelectedPatient();
                                                    return;
                                                }
                                                const found = matchingPatients.find(
                                                    (p) => p.id === option.id,
                                                );
                                                if (found) {
                                                    handleSelectPatient(found);
                                                }
                                            }}
                                            options={matchingPatients.map((patient) => {
                                                const coverage =
                                                    patient.coverageType === 'convenio'
                                                        ? patient.insuranceName || 'Convênio'
                                                        : 'Particular';
                                                return {
                                                    id: patient.id,
                                                    label: getPatientDisplayName(patient),
                                                    sublabel: `${formatCpfDisplay(patient.cpf)} · ${formatPhoneMask(patient.phone)}`,
                                                    badge: coverage,
                                                };
                                            })}
                                            placeholder={
                                                canViewPatients
                                                    ? 'Buscar por nome, CPF completo ou telefone, ou digitar paciente avulso...'
                                                    : 'Digite o nome do paciente para agendar...'
                                            }
                                            emptyMessage="Nenhum paciente cadastrado — será agendado como atendimento avulso."
                                            error={
                                                errors.patientName?.message ||
                                                errors.patientId?.message
                                            }
                                            icon={
                                                <HeartPulse
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            }
                                            labelAction={
                                                canCreatePatients ? (
                                                    <Link
                                                        to={APP_ROUTES.patientsNew}
                                                        onClick={handleNewPatientLinkClick}
                                                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-300 dark:hover:text-brand-200 whitespace-nowrap"
                                                    >
                                                        <UserPlus
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Cadastrar paciente</span>
                                                    </Link>
                                                ) : undefined
                                            }
                                        />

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

                                        {!selectedPatientBadge &&
                                            hasMinimumPatientSearch &&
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

                                    {singleCreateProfessional ? (
                                        <input type="hidden" {...register('professionalId')} />
                                    ) : (
                                        <div>
                                            <input type="hidden" {...register('professionalId')} />
                                            {(() => {
                                                const matchedProf = professionalOptions.find(
                                                    (p) => p.id === watchedProfessionalId,
                                                );
                                                const normalizedProfQuery = professionalSearch
                                                    .normalize('NFD')
                                                    .replace(/[\u0300-\u036f]/g, '')
                                                    .toLowerCase()
                                                    .trim();
                                                const filteredProfs =
                                                    normalizedProfQuery.length >= 1
                                                        ? professionalOptions.filter((prof) => {
                                                              const haystack =
                                                                  `${prof.name} ${prof.subtitle ?? ''}`
                                                                      .normalize('NFD')
                                                                      .replace(
                                                                          /[\u0300-\u036f]/g,
                                                                          '',
                                                                      )
                                                                      .toLowerCase();
                                                              return haystack.includes(
                                                                  normalizedProfQuery,
                                                              );
                                                          })
                                                        : [];
                                                const selectedProfOption: AsyncSearchComboboxOption | null =
                                                    matchedProf
                                                        ? {
                                                              id: matchedProf.id,
                                                              label: matchedProf.name,
                                                              sublabel:
                                                                  matchedProf.subtitle ?? undefined,
                                                          }
                                                        : null;
                                                return (
                                                    <AsyncSearchCombobox
                                                        label="Profissional responsável"
                                                        requiredMark
                                                        minSearchLength={1}
                                                        searchValue={professionalSearch}
                                                        onSearchChange={setProfessionalSearch}
                                                        selectedOption={selectedProfOption}
                                                        onSelect={(option) => {
                                                            setValue(
                                                                'professionalId',
                                                                option?.id ?? '',
                                                                {
                                                                    shouldDirty: true,
                                                                    shouldValidate: true,
                                                                },
                                                            );
                                                        }}
                                                        options={filteredProfs.map((prof) => ({
                                                            id: prof.id,
                                                            label: prof.name,
                                                            sublabel: prof.subtitle ?? undefined,
                                                        }))}
                                                        placeholder="Digite o nome do profissional..."
                                                        emptyMessage="Nenhum profissional encontrado."
                                                        error={errors.professionalId?.message}
                                                        icon={
                                                            <Stethoscope
                                                                className="h-3.5 w-3.5"
                                                                aria-hidden="true"
                                                            />
                                                        }
                                                    />
                                                );
                                            })()}
                                        </div>
                                    )}
                                </section>

                                <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            <CalendarIcon
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                            />
                                            <span>Data, horário e duração</span>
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

                                    {isPastStart && (
                                        <div
                                            role="status"
                                            className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
                                        >
                                            <AlertTriangle
                                                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                                                aria-hidden="true"
                                            />
                                            <p>
                                                Este horário já passou. O aviso automático de
                                                WhatsApp só é enviado para agendamentos com horário
                                                futuro.
                                            </p>
                                        </div>
                                    )}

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
                                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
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
                                                        {conflicts[0].startTime}–
                                                        {conflicts[0].endTime})
                                                    </span>{' '}
                                                    neste intervalo para este profissional. Você
                                                    pode salvar normalmente.
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </section>

                                <section className="space-y-2.5">
                                    <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        Tipo de atendimento
                                    </span>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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

                                {selectedType === 'exam' && (
                                    <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                                        <div className="max-w-sm">
                                            <Input
                                                id="apt-exam-delivery-forecast-date"
                                                label="Previsão de Data de Entrega do Exame"
                                                type="date"
                                                helperText="Opcional. Data prevista para a entrega do resultado do exame."
                                                error={errors.examDeliveryForecastDate?.message}
                                                {...register('examDeliveryForecastDate')}
                                            />
                                        </div>
                                    </section>
                                )}
                            </div>

                            {/* Aba 2: Serviços e Financeiro */}
                            <div
                                role="tabpanel"
                                className={cn('space-y-4', activeTab !== 'services' && 'hidden')}
                            >
                                <AppointmentServicesPicker
                                    services={currentPlannedServices}
                                    professionalId={watchedProfessionalId || undefined}
                                    departmentId={activeEditing?.departmentId ?? undefined}
                                    disabled={isServicesLockedByPaidOrder}
                                    lockedMessage={
                                        isServicesLockedByPaidOrder
                                            ? 'Este agendamento já possui comanda financeira quitada.'
                                            : undefined
                                    }
                                    onChange={(next) => setEditedServices(next)}
                                />
                                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                    São listados os serviços globais da clínica e os vinculados ao
                                    profissional ou departamento deste atendimento. O recebimento e
                                    lançamento no caixa podem ser feitos ao abrir o agendamento.
                                </p>
                            </div>

                            {/* Aba 3: Situação e Observações */}
                            <div
                                role="tabpanel"
                                className={cn('space-y-5', activeTab !== 'status' && 'hidden')}
                            >
                                <section className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                                    <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        {activeEditing
                                            ? 'Situação do agendamento'
                                            : 'Situação inicial'}
                                    </span>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                                                        'inline-flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap',
                                                        active
                                                            ? 'border-brand-600 bg-brand-50 text-brand-900 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-100'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800',
                                                    )}
                                                >
                                                    <span
                                                        aria-hidden="true"
                                                        className={cn(
                                                            'h-2 w-2 rounded-full shrink-0',
                                                            APPOINTMENT_STATUS_DOT_STYLES[st],
                                                        )}
                                                    />
                                                    <span className="truncate">
                                                        {APPOINTMENT_STATUS_LABELS[st]}
                                                    </span>
                                                    {active && (
                                                        <Check
                                                            className="ml-auto h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </section>

                                <Textarea
                                    id="apt-notes"
                                    label="Observações de recepção"
                                    helperText="Opcional — sala, preparo prévio ou orientações rápidas."
                                    rows={5}
                                    placeholder={`Ex.: ${APPOINTMENT_TYPE_LABELS[selectedType]} com exames anteriores, confirmar chegada 10 min antes...`}
                                    error={errors.notes?.message}
                                    {...register('notes')}
                                />
                            </div>
                        </form>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900 shrink-0">
                            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                                <span>
                                    {watchedDate ? formatDateBr(watchedDate) : '--/--/----'} ·{' '}
                                    {watchedStartTime || '--:--'}–{watchedEndTime || '--:--'}
                                </span>
                                {currentPlannedServices.length > 0 && (
                                    <>
                                        <span className="text-slate-400">·</span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                            {currentPlannedServices.length}{' '}
                                            {currentPlannedServices.length === 1
                                                ? 'serviço'
                                                : 'serviços'}{' '}
                                            ({formatCentsToBRL(plannedTotalCashCents)})
                                        </span>
                                    </>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto sm:ml-auto">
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
    const formKey = `${props.editingAppointment?.id ?? 'new'}:${props.initialDate}:${props.initialStartTime}:${props.initialProfessionalId}:${props.initialPatient?.id ?? ''}:${props.initialType ?? ''}`;
    return (
        <AppointmentFormDrawerContent
            key={formKey}
            onClose={props.onClose}
            editingAppointment={props.editingAppointment}
            initialDate={props.initialDate}
            initialStartTime={props.initialStartTime}
            initialProfessionalId={props.initialProfessionalId}
            professionals={props.professionals}
            currentUserId={props.currentUserId}
            canViewPatients={props.canViewPatients}
            canCreatePatients={props.canCreatePatients}
            onSaved={props.onSaved}
            initialPatient={props.initialPatient}
            initialPlannedServices={props.initialPlannedServices}
            initialType={props.initialType}
            onSavedAppointment={props.onSavedAppointment}
        />
    );
}

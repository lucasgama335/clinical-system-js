import { APP_ROUTES } from '@/app/router/routeMeta';
import { useAppointmentProfessionals } from '@/features/appointments/api/appointmentsApi';
import { AppointmentFormDrawer } from '@/features/appointments/components/AppointmentFormDrawer';
import type {
    ApiAppointment,
    AppointmentProfessionalOption,
    AppointmentStatus,
} from '@/features/appointments/types';
import { APPOINTMENT_STATUS_LABELS } from '@/features/appointments/utils/scheduleUtils';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateTime } from '@/shared/utils/date';
import { CalendarPlus, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useUpdateDentalFollowupLinks } from '../api/dentalFollowupsApi';
import type { DentalFollowupDetail, DentalFollowupServiceOption } from '../types';
import { buildPlannedServiceDraft } from '../utils';

interface FollowUpAppointmentSectionProps {
    detail: DentalFollowupDetail;
    serviceOption: DentalFollowupServiceOption | null;
    canManage: boolean;
}

function getDefaultStartTime(): string {
    const hour = new Date().getHours();
    if (hour >= 7 && hour < 17) {
        return `${String(hour + 1).padStart(2, '0')}:00`;
    }
    return '09:00';
}

export function FollowUpAppointmentSection({
    detail,
    serviceOption,
    canManage,
}: FollowUpAppointmentSectionProps) {
    const addToast = useAppStore((s) => s.addToast);
    const { can, isLoading: loadingPermissions } = useMyPermissions();
    const { data: currentUser } = useCurrentUser();
    const updateLinksMutation = useUpdateDentalFollowupLinks();
    const [schedulerOpen, setSchedulerOpen] = useState(false);
    const [defaultDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [defaultStartTime] = useState(getDefaultStartTime);

    const canCreateAppointment = !loadingPermissions && can(PERMISSIONS.APPOINTMENTS_CREATE);
    const canViewPatients =
        !loadingPermissions &&
        (can(PERMISSIONS.PATIENTS_SHOW) ||
            can(PERMISSIONS.PATIENTS_SHOW_ALL) ||
            can(PERMISSIONS.PATIENTS_CREATE));
    const canCreatePatients = !loadingPermissions && can(PERMISSIONS.PATIENTS_CREATE);
    const professionalsQuery = useAppointmentProfessionals(canManage && canCreateAppointment);

    const professionals: AppointmentProfessionalOption[] = (() => {
        const list = professionalsQuery.data ?? [];
        if (
            detail.professionalId &&
            !list.some((professional) => professional.id === detail.professionalId)
        ) {
            return [
                ...list,
                {
                    id: detail.professionalId,
                    name: detail.professionalName,
                    avatarUrl: null,
                    subtitle: null,
                    accessLevel: 'manage',
                    canCreate: true,
                    canUpdate: true,
                    canDelete: false,
                },
            ];
        }
        return list;
    })();

    const initialPlannedServices = serviceOption ? [buildPlannedServiceDraft(serviceOption)] : null;
    const appointment = detail.appointment;
    const appointmentStatusLabel = appointment
        ? (APPOINTMENT_STATUS_LABELS[appointment.status as AppointmentStatus] ?? appointment.status)
        : '';

    const handleSavedAppointment = async (saved: ApiAppointment) => {
        try {
            await updateLinksMutation.mutateAsync({
                id: detail.id,
                payload: { appointmentId: saved.id },
            });
            addToast({
                variant: 'success',
                title: 'Consulta vinculada ao serviço',
                description: 'O agendamento foi criado e associado a este serviço odontológico.',
            });
            setSchedulerOpen(false);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Consulta criada, mas não foi possível vinculá-la',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
            <div className="flex items-start gap-2.5">
                <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200"
                    aria-hidden="true"
                >
                    <CalendarPlus className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Agendamento
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        Agende a consulta deste serviço sem sair do FollowUp Odontológico.
                    </p>
                </div>
            </div>

            {detail.hasAppointment && !appointment ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                    Este serviço já possui uma consulta vinculada na Agenda, mas você não tem
                    permissão para visualizar os detalhes do agendamento.
                </div>
            ) : appointment ? (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-white p-3.5 dark:border-emerald-900/60 dark:bg-slate-900">
                    <div className="flex items-start gap-2.5">
                        <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 text-sm">
                            <p className="font-medium text-slate-900 dark:text-white">
                                Consulta agendada para {formatDateTime(appointment.startsAt)}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {appointment.professionalName}
                                {appointmentStatusLabel ? ` · ${appointmentStatusLabel}` : ''}
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Link
                            to={APP_ROUTES.appointments}
                            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                        >
                            Abrir na agenda
                        </Link>
                    </div>
                </div>
            ) : (
                <div className="space-y-2">
                    {canCreateAppointment ? (
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => setSchedulerOpen(true)}
                            loading={updateLinksMutation.isPending}
                            leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Agendar consulta
                        </Button>
                    ) : (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            Você não tem permissão para criar agendamentos. Solicite a permissão de
                            criação na Agenda para agendar por aqui.
                        </p>
                    )}
                </div>
            )}

            {schedulerOpen && (
                <AppointmentFormDrawer
                    open={schedulerOpen}
                    onClose={() => setSchedulerOpen(false)}
                    editingAppointment={null}
                    initialDate={defaultDate}
                    initialStartTime={defaultStartTime}
                    initialProfessionalId={detail.professionalId ?? ''}
                    professionals={professionals}
                    currentUserId={currentUser?.id ?? null}
                    canViewPatients={canViewPatients}
                    canCreatePatients={canCreatePatients}
                    initialPatient={
                        detail.patientId ? { id: detail.patientId, name: detail.patientName } : null
                    }
                    initialPlannedServices={initialPlannedServices}
                    initialType="procedure"
                    onSaved={() => undefined}
                    onSavedAppointment={(saved) => void handleSavedAppointment(saved)}
                />
            )}
        </section>
    );
}

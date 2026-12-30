import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
    appointmentKeys,
    useActiveAttendance,
    useUpdateAppointmentStatus,
} from '../api/appointmentsApi';
import { APPOINTMENT_TYPE_LABELS } from '../utils/scheduleUtils';

function formatElapsedDuration(totalSeconds: number): string {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

function AttendanceElapsedTimer({ startedAtIso }: { startedAtIso: string }) {
    const [nowMs, setNowMs] = useState(() => Date.now());

    useEffect(() => {
        const intervalId = window.setInterval(() => {
            setNowMs(Date.now());
        }, 1000);
        return () => window.clearInterval(intervalId);
    }, []);

    const startedAtMs = Date.parse(startedAtIso);
    const elapsedSeconds = Number.isFinite(startedAtMs)
        ? Math.max(0, Math.floor((nowMs - startedAtMs) / 1000))
        : 0;

    return (
        <span
            className="font-mono text-sm font-semibold tabular-nums tracking-tight"
            aria-label={`Tempo de atendimento ${formatElapsedDuration(elapsedSeconds)}`}
        >
            {formatElapsedDuration(elapsedSeconds)}
        </span>
    );
}

export function ActiveAttendanceBar() {
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const { canAny } = useMyPermissions();
    const { data } = useActiveAttendance(Boolean(currentUser?.id));
    const updateStatusMutation = useUpdateAppointmentStatus();
    const [confirmAppointmentId, setConfirmAppointmentId] = useState<string | null>(null);

    const appointment = data?.appointment ?? null;
    if (!appointment || !currentUser || appointment.professionalId !== currentUser.id) {
        return null;
    }

    const startedAtIso = appointment.inProgressAt ?? appointment.updatedAt;
    const canViewPatientRecord =
        Boolean(appointment.patientId) &&
        canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);
    const patientRecordPath = appointment.patientId
        ? buildRoute('patientRecord', { patientId: appointment.patientId })
        : null;
    const isOnPatientRecord =
        patientRecordPath !== null && location.pathname.startsWith(patientRecordPath);
    const isConfirmOpen = confirmAppointmentId === appointment.id;

    const handleCompleteAttendance = async () => {
        try {
            await updateStatusMutation.mutateAsync({
                id: appointment.id,
                payload: {
                    status: 'completed',
                    expectedUpdatedAt: appointment.updatedAt,
                },
            });
            setConfirmAppointmentId(null);
            addToast({
                variant: 'success',
                title: 'Atendimento concluído',
                description: `O atendimento de ${appointment.patientName} foi encerrado.`,
                action: {
                    label: 'Agendar retorno',
                    onClick: () => void navigate(APP_ROUTES.appointments),
                },
            });
        } catch (err) {
            if (
                getApiErrorStatus(err) === 409 &&
                getApiErrorCode(err) === 'APPOINTMENT_STALE_VERSION'
            ) {
                setConfirmAppointmentId(null);
                void queryClient.invalidateQueries({
                    queryKey: appointmentKeys.activeAttendance(),
                });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.lists() });
                void queryClient.invalidateQueries({ queryKey: appointmentKeys.summaries() });
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível concluir o atendimento',
                description: getApiErrorMessage(err),
            });
        }
    };

    return (
        <>
            <div className="lg:pb-2 mx-auto w-full max-w-[1600px] lg:bg-slate-100/90 lg:dark:bg-slate-950/90 lg:backdrop-blur-sm">
                <section
                    role="region"
                    aria-label="Atendimento em andamento"
                    data-testid="active-attendance-bar"
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/90 bg-emerald-50/95 px-4 py-2.5 text-emerald-950 shadow-xs backdrop-blur-md dark:border-emerald-800/80 dark:bg-emerald-950/90 dark:text-emerald-50 sm:px-6 lg:rounded-2xl lg:border"
                >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-300/80 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-900/70 dark:text-emerald-200">
                            <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none"
                            />
                            Em atendimento
                        </span>

                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                    {appointment.patientName}
                                </span>
                                <span className="hidden text-xs text-emerald-800/80 dark:text-emerald-200/80 sm:inline">
                                    • {APPOINTMENT_TYPE_LABELS[appointment.type]} •{' '}
                                    {appointment.startTime}–{appointment.endTime}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-300/80 bg-white/90 px-3 py-1 text-emerald-900 shadow-2xs dark:border-emerald-700/70 dark:bg-slate-900/80 dark:text-emerald-100"
                            title="Duração do atendimento"
                        >
                            <Clock
                                className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                            <AttendanceElapsedTimer
                                key={`${appointment.id}-${startedAtIso}`}
                                startedAtIso={startedAtIso}
                            />
                        </div>

                        {canViewPatientRecord && patientRecordPath && (
                            <Link
                                to={patientRecordPath}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-300/90 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-emerald-100/70 hover:text-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 dark:border-emerald-700/80 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-emerald-900/60"
                            >
                                <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                    {isOnPatientRecord ? 'Prontuário aberto' : 'Prontuário'}
                                </span>
                            </Link>
                        )}

                        {data?.canComplete && (
                            <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                leftIcon={
                                    <CheckCircle2
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                }
                                onClick={() => setConfirmAppointmentId(appointment.id)}
                                disabled={updateStatusMutation.isPending}
                                className="min-h-10 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 focus:ring-emerald-500/40 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                            >
                                Concluir atendimento
                            </Button>
                        )}
                    </div>
                </section>
            </div>

            <ConfirmDialog
                open={isConfirmOpen}
                onClose={() => setConfirmAppointmentId(null)}
                onConfirm={handleCompleteAttendance}
                title="Concluir atendimento"
                description={`Deseja encerrar o atendimento em andamento de ${appointment.patientName}?`}
                confirmLabel="Concluir atendimento"
                variant="primary"
                loading={updateStatusMutation.isPending}
            />
        </>
    );
}

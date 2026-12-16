import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { AlertTriangle } from 'lucide-react';
import type { ApiAppointment } from '../types';
import { formatAttendanceDuration } from '../utils/scheduleUtils';

interface StartAttendanceConfirmDialogProps {
    appointment: Pick<
        ApiAppointment,
        'patientName' | 'startTime' | 'endTime' | 'attendanceDurationSeconds'
    > | null;
    loading?: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
}

export function StartAttendanceConfirmDialog({
    appointment,
    loading = false,
    onClose,
    onConfirm,
}: StartAttendanceConfirmDialogProps) {
    const hasSavedDuration =
        appointment !== null && appointment.attendanceDurationSeconds !== null;

    return (
        <ConfirmDialog
            open={appointment !== null}
            onClose={onClose}
            onConfirm={onConfirm}
            title={hasSavedDuration ? 'Iniciar novo atendimento' : 'Iniciar atendimento'}
            description={
                appointment
                    ? `Deseja iniciar o atendimento de ${appointment.patientName} (${appointment.startTime}–${appointment.endTime})? O cronômetro de atendimento será iniciado imediatamente.`
                    : undefined
            }
            confirmLabel={hasSavedDuration ? 'Iniciar novo atendimento' : 'Iniciar atendimento'}
            variant={hasSavedDuration ? 'danger' : 'primary'}
            loading={loading}
        >
            {hasSavedDuration && appointment.attendanceDurationSeconds !== null && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                    />
                    <p className="leading-relaxed">
                        Este agendamento já possui um tempo de atendimento salvo (
                        <strong className="font-mono tabular-nums">
                            {formatAttendanceDuration(appointment.attendanceDurationSeconds)}
                        </strong>
                        ). Ao iniciar um novo atendimento, o tempo anterior será zerado e substituído
                        ao concluir.
                    </p>
                </div>
            )}
        </ConfirmDialog>
    );
}

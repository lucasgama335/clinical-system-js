import { Textarea } from '@/shared/components/ui/FormFields';
import { cn } from '@/shared/utils/cn';
import { Check } from 'lucide-react';
import type { UseFormRegister, UseFormSetValue } from 'react-hook-form';
import type { AppointmentFormValues } from '../../schemas/appointmentFormSchema';
import type { ApiAppointment, AppointmentStatus, AppointmentType } from '../../types';
import { APPOINTMENT_STATUS_LABELS, APPOINTMENT_TYPE_LABELS } from '../../utils/scheduleUtils';
import { APPOINTMENT_STATUS_DOT_STYLES } from '../scheduleStyles';

interface AppointmentStatusNotesTabProps {
    hidden: boolean;
    activeEditing: ApiAppointment | null;
    statusOptions: readonly AppointmentStatus[];
    selectedStatus: AppointmentStatus;
    selectedType: AppointmentType;
    watchedProfessionalId: string;
    currentUserId: string | null;
    notesError?: string;
    register: UseFormRegister<AppointmentFormValues>;
    setValue: UseFormSetValue<AppointmentFormValues>;
}

export function AppointmentStatusNotesTab({
    hidden,
    activeEditing,
    statusOptions,
    selectedStatus,
    selectedType,
    watchedProfessionalId,
    currentUserId,
    notesError,
    register,
    setValue,
}: AppointmentStatusNotesTabProps) {
    return (
        <div role="tabpanel" className={cn('space-y-5', hidden && 'hidden')}>
            <section className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {activeEditing ? 'Situação do agendamento' : 'Situação inicial'}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {statusOptions.map((st) => {
                        const active = selectedStatus === st;
                        const isStartRestricted =
                            st === 'in_progress' &&
                            (!currentUserId || watchedProfessionalId !== currentUserId) &&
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
                                <span className="truncate">{APPOINTMENT_STATUS_LABELS[st]}</span>
                                {active && (
                                    <Check className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                error={notesError}
                {...register('notes')}
            />
        </div>
    );
}

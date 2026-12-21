import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
    AlertTriangle,
    CalendarDays,
    CheckCircle2,
    Clock,
    Loader2,
    MessageCircle,
    RefreshCw,
    UserRound,
} from 'lucide-react';
import { useParams } from 'react-router';
import {
    confirmAppointmentByToken,
    fetchAppointmentConfirmationState,
    type AppointmentConfirmationSummary,
} from '../api/appointmentConfirmationPublicApi';

function AppointmentSummaryCard({ appointment }: { appointment: AppointmentConfirmationSummary }) {
    const rows = [
        { icon: UserRound, text: `Paciente: ${appointment.patientFirstName}` },
        {
            icon: CalendarDays,
            text: `${formatDateBr(appointment.date)} · ${appointment.startTime} às ${appointment.endTime}`,
        },
        {
            icon: UserRound,
            text: `${appointment.professionalName}${appointment.departmentName ? ` · ${appointment.departmentName}` : ''}`,
        },
    ];

    return (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/40">
            {rows.map((row) => (
                <div
                    key={row.text}
                    className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200"
                >
                    <row.icon
                        className="h-4 w-4 shrink-0 text-brand-700 dark:text-brand-300"
                        aria-hidden="true"
                    />
                    <span>{row.text}</span>
                </div>
            ))}
        </div>
    );
}

function StatusMessage({
    tone,
    icon: Icon,
    title,
    description,
}: {
    tone: 'emerald' | 'amber' | 'slate';
    icon: typeof CheckCircle2;
    title: string;
    description: string;
}) {
    const toneClasses = {
        emerald:
            'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200',
        amber: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200',
        slate: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200',
    } as const;
    return (
        <div className={cn('flex items-start gap-2.5 rounded-2xl border p-4', toneClasses[tone])}>
            <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
                <p className="font-semibold">{title}</p>
                <p className="text-sm opacity-90">{description}</p>
            </div>
        </div>
    );
}

export function AppointmentConfirmationPage() {
    const { token } = useParams<{ token: string }>();

    const stateQuery = useQuery({
        queryKey: ['public', 'appointment-confirmation', token ?? ''],
        queryFn: () => fetchAppointmentConfirmationState(token ?? ''),
        enabled: Boolean(token),
        retry: false,
        staleTime: 0,
        gcTime: 0,
        refetchOnWindowFocus: false,
    });

    const confirmMutation = useMutation({
        mutationFn: () => confirmAppointmentByToken(token ?? ''),
    });

    const handleRetry = () => {
        confirmMutation.reset();
        void stateQuery.refetch();
    };

    const confirmedResult = confirmMutation.isSuccess ? confirmMutation.data : null;
    const stateData = stateQuery.data;

    return (
        <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
            <div className="w-full max-w-lg space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <MessageCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                        <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                            Confirmação de consulta
                        </h1>
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                            Confirme sua presença na consulta abaixo.
                        </p>
                    </div>
                </div>

                {!token && (
                    <StatusMessage
                        tone="amber"
                        icon={AlertTriangle}
                        title="Link inválido"
                        description="O endereço acessado não contém um link de confirmação válido."
                    />
                )}

                {token && !confirmedResult && stateQuery.isPending && (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Carregando dados da consulta...</span>
                    </div>
                )}

                {token && !confirmedResult && stateQuery.isError && (
                    <div className="space-y-4">
                        <StatusMessage
                            tone="amber"
                            icon={AlertTriangle}
                            title="Não foi possível abrir a confirmação"
                            description={
                                stateQuery.error instanceof Error
                                    ? stateQuery.error.message
                                    : 'Link de confirmação inválido ou expirado.'
                            }
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            className="w-full"
                            onClick={handleRetry}
                            loading={stateQuery.isFetching}
                            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                )}

                {confirmedResult && (
                    <>
                        <StatusMessage
                            tone="emerald"
                            icon={CheckCircle2}
                            title={
                                confirmedResult.state === 'already_confirmed'
                                    ? 'Consulta já confirmada'
                                    : 'Presença confirmada!'
                            }
                            description={
                                confirmedResult.state === 'already_confirmed'
                                    ? 'Sua presença já havia sido confirmada. Não é necessário fazer nada.'
                                    : 'Sua consulta está confirmada. Esperamos você no horário abaixo.'
                            }
                        />
                        <AppointmentSummaryCard appointment={confirmedResult.appointment} />
                    </>
                )}

                {!confirmedResult && stateData?.state === 'pending' && stateData.appointment && (
                    <>
                        <AppointmentSummaryCard appointment={stateData.appointment} />
                        {confirmMutation.isError && (
                            <div
                                role="alert"
                                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
                            >
                                <AlertTriangle
                                    className="h-4 w-4 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <span>
                                    {confirmMutation.error instanceof Error
                                        ? confirmMutation.error.message
                                        : 'Não foi possível confirmar a consulta.'}
                                </span>
                            </div>
                        )}
                        <Button
                            type="button"
                            size="lg"
                            className="w-full"
                            loading={confirmMutation.isPending}
                            onClick={() => confirmMutation.mutate()}
                            leftIcon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                        >
                            Confirmar presença
                        </Button>
                        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <Clock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                                Ao clicar em &quot;Confirmar presença&quot;, sua consulta será
                                registrada como Confirmada. Se precisar remarcar ou cancelar, fale
                                com a recepção da clínica.
                            </span>
                        </p>
                    </>
                )}

                {!confirmedResult &&
                    stateData?.state === 'already_confirmed' &&
                    stateData.appointment && (
                        <>
                            <StatusMessage
                                tone="emerald"
                                icon={CheckCircle2}
                                title="Consulta já confirmada"
                                description="Sua presença já foi confirmada anteriormente. Não é necessário fazer nada."
                            />
                            <AppointmentSummaryCard appointment={stateData.appointment} />
                        </>
                    )}

                {!confirmedResult && stateData?.state === 'expired' && (
                    <StatusMessage
                        tone="amber"
                        icon={AlertTriangle}
                        title="Prazo de confirmação expirado"
                        description="O prazo para confirmar esta consulta pelo link terminou. Fale com a recepção da clínica para mais informações."
                    />
                )}

                {!confirmedResult && stateData?.state === 'unavailable' && (
                    <StatusMessage
                        tone="slate"
                        icon={AlertTriangle}
                        title="Consulta indisponível para confirmação"
                        description="Esta consulta não está mais disponível para confirmação (pode ter sido cancelada, remarcada ou já encerrada). Fale com a recepção da clínica."
                    />
                )}
            </div>
        </main>
    );
}

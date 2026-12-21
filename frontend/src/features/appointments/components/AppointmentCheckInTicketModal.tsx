import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { CheckCircle2, Printer, Ticket } from 'lucide-react';
import { useState } from 'react';
import {
    printQueueTicket,
    QUEUE_PRIORITY_BADGE_CLASSES,
    QUEUE_PRIORITY_LABELS,
} from '@/features/queue-panel/utils/queuePanelUtils';
import type { AppointmentQueueTicketSummary } from '../types';

export interface IssuedCheckInTicket {
    ticket: AppointmentQueueTicketSummary;
    patientName: string;
    appointmentId: string;
}

interface AppointmentCheckInTicketModalProps {
    issued: IssuedCheckInTicket | null;
    onClose: () => void;
}

export function AppointmentCheckInTicketModal({
    issued,
    onClose,
}: AppointmentCheckInTicketModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const [printing, setPrinting] = useState(false);

    const handlePrint = async () => {
        if (!issued || printing) return;
        setPrinting(true);
        try {
            await printQueueTicket({
                ticketCode: issued.ticket.ticketCode,
                patientNameSnapshot: issued.patientName,
                priority: issued.ticket.priority,
                createdAt: new Date().toISOString(),
                locationName: issued.ticket.locationName,
            });
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível imprimir a senha',
                description:
                    err instanceof Error ? err.message : 'Falha ao abrir a impressão.',
            });
        } finally {
            setPrinting(false);
        }
    };

    return (
        <Modal
            open={issued !== null}
            onClose={onClose}
            title="Check-in realizado"
            description={
                issued
                    ? `${issued.patientName} está aguardando atendimento na fila.`
                    : undefined
            }
            size="sm"
        >
            {issued && (
                <div className="space-y-4">
                    <div className="flex flex-col items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-6 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <CheckCircle2
                            className="h-6 w-6 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                        />
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-800 dark:text-emerald-200">
                            Senha gerada
                        </p>
                        <p className="inline-flex items-center gap-2 font-mono text-5xl font-black tabular-nums leading-none text-slate-950 dark:text-white">
                            <Ticket
                                className="h-7 w-7 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                            {issued.ticket.ticketCode}
                        </p>
                        <span
                            className={cn(
                                'mt-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                                QUEUE_PRIORITY_BADGE_CLASSES[issued.ticket.priority],
                            )}
                        >
                            {QUEUE_PRIORITY_LABELS[issued.ticket.priority]}
                        </span>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {issued.patientName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {issued.ticket.locationName
                                ? `Chamada na TV para ${issued.ticket.locationName}.`
                                : 'Acompanhe a chamada no Painel TV.'}
                        </p>
                    </div>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            loading={printing}
                            leftIcon={
                                <Printer className="h-4 w-4" aria-hidden="true" />
                            }
                            onClick={() => void handlePrint()}
                        >
                            Imprimir senha
                        </Button>
                        <Button type="button" variant="primary" onClick={onClose}>
                            Fechar
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
    );
}

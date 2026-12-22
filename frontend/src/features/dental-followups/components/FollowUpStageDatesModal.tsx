import { getTodayIsoDate } from '@/features/appointments/utils/scheduleUtils';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useState, type FormEvent } from 'react';
import { DENTAL_STAGE_BY_ID } from '../constants';
import type { DentalFollowupStage } from '../types';

interface FollowUpStageDatesModalProps {
    open: boolean;
    stage: DentalFollowupStage;
    initialSentDate: string | null;
    initialDeliveryDueDate: string | null;
    isSubmitting: boolean;
    errorMessage: string | null;
    onClose: () => void;
    onConfirm: (dates: { sentDate: string; deliveryDueDate: string }) => void;
}

function StageDatesForm({
    stage,
    initialSentDate,
    initialDeliveryDueDate,
    isSubmitting,
    errorMessage,
    onClose,
    onConfirm,
}: Omit<FollowUpStageDatesModalProps, 'open'>) {
    const [sentDate, setSentDate] = useState(initialSentDate ?? getTodayIsoDate());
    const [deliveryDueDate, setDeliveryDueDate] = useState(initialDeliveryDueDate ?? '');
    const [localError, setLocalError] = useState<string | null>(null);
    const stageLabel = DENTAL_STAGE_BY_ID[stage].label;
    const error = localError ?? errorMessage;

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        setLocalError(null);
        if (!sentDate || !deliveryDueDate) {
            setLocalError('Informe a data de envio e o prazo de entrega.');
            return;
        }
        if (deliveryDueDate < sentDate) {
            setLocalError('O prazo de entrega não pode ser anterior à data de envio.');
            return;
        }
        onConfirm({ sentDate, deliveryDueDate });
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
                <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                    {error}
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                    id="followup-stage-sent-date"
                    label="Data de envio"
                    requiredMark
                    type="date"
                    value={sentDate}
                    disabled={isSubmitting}
                    onChange={(event) => setSentDate(event.target.value)}
                />
                <Input
                    id="followup-stage-delivery-due-date"
                    label="Prazo de entrega"
                    requiredMark
                    type="date"
                    value={deliveryDueDate}
                    disabled={isSubmitting}
                    onChange={(event) => setDeliveryDueDate(event.target.value)}
                />
            </div>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Esses campos são obrigatórios a partir da etapa Envio e permitem acompanhar os
                serviços em atraso.
            </p>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
                    Cancelar
                </Button>
                <Button type="submit" loading={isSubmitting}>
                    Mover para {stageLabel}
                </Button>
            </div>
        </form>
    );
}

export function FollowUpStageDatesModal({
    open,
    stage,
    initialSentDate,
    initialDeliveryDueDate,
    isSubmitting,
    errorMessage,
    onClose,
    onConfirm,
}: FollowUpStageDatesModalProps) {
    const stageLabel = DENTAL_STAGE_BY_ID[stage].label;
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Datas de envio e entrega"
            description={`Informe a data de envio e o prazo de entrega para mover o serviço para ${stageLabel}.`}
            size="md"
        >
            {open && (
                <StageDatesForm
                    key={`${stage}:${initialSentDate ?? ''}:${initialDeliveryDueDate ?? ''}`}
                    stage={stage}
                    initialSentDate={initialSentDate}
                    initialDeliveryDueDate={initialDeliveryDueDate}
                    isSubmitting={isSubmitting}
                    errorMessage={errorMessage}
                    onClose={onClose}
                    onConfirm={onConfirm}
                />
            )}
        </Modal>
    );
}

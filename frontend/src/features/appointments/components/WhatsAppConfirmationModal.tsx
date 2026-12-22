import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import {
    useAppointmentWhatsappConfirmationPreview,
    useSendAppointmentWhatsappConfirmation,
} from '../api/appointmentsApi';
import type { ApiAppointment } from '../types';

interface WhatsAppConfirmationModalProps {
    appointment: ApiAppointment | null;
    onClose: () => void;
}

export function WhatsAppConfirmationModal({
    appointment,
    onClose,
}: WhatsAppConfirmationModalProps) {
    if (!appointment) {
        return null;
    }
    return (
        <WhatsAppConfirmationModalContent
            key={appointment.id}
            appointment={appointment}
            onClose={onClose}
        />
    );
}

function WhatsAppConfirmationModalContent({
    appointment,
    onClose,
}: {
    appointment: ApiAppointment;
    onClose: () => void;
}) {
    const addToast = useAppStore((s) => s.addToast);
    const [copied, setCopied] = useState(false);
    const previewQuery = useAppointmentWhatsappConfirmationPreview(appointment.id);
    const sendMutation = useSendAppointmentWhatsappConfirmation();

    const preview = previewQuery.data;
    const isOutsideBusinessHours = preview ? !preview.withinBusinessHours : false;

    const handleClose = () => {
        if (sendMutation.isPending) return;
        onClose();
    };

    const handleSend = async () => {
        try {
            await sendMutation.mutateAsync({
                id: appointment.id,
                patientId: appointment.patientId,
            });
            addToast({
                variant: 'success',
                title: 'Confirmação enviada para a fila do WhatsApp',
                description:
                    'O worker envia a mensagem respeitando janela de horário e cota diária. Quando o paciente clicar no link, a consulta passa para "Confirmado".',
            });
            onClose();
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível enviar a confirmação',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleCopy = async () => {
        if (!preview) return;
        try {
            await navigator.clipboard.writeText(preview.link);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar o link',
                description: 'Selecione e copie o endereço exibido manualmente.',
            });
        }
    };

    return (
        <Modal
            open
            onClose={handleClose}
            title="Confirmar consulta por WhatsApp"
            description={`${appointment.patientName} · ${formatDateBr(appointment.date)} às ${appointment.startTime}`}
            size="md"
            dismissible={!sendMutation.isPending}
        >
            {previewQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Gerando pré-visualização e link de confirmação...</span>
                </div>
            ) : previewQuery.isError || !preview ? (
                <div className="space-y-4">
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <p>
                            {getApiErrorMessage(
                                previewQuery.error,
                                'Não foi possível preparar a mensagem de confirmação.',
                            )}
                        </p>
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button type="button" variant="secondary" onClick={handleClose}>
                            Fechar
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void previewQuery.refetch()}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                        Destinatário: <strong>{preview.recipientName}</strong>
                        {preview.recipientType === 'guardian' ? ' (responsável legal)' : ''} ·
                        telefone terminado em{' '}
                        <span className="font-mono tabular-nums">
                            •••• {preview.phoneLast4 ?? '----'}
                        </span>
                    </div>

                    {isOutsideBusinessHours && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            <div className="space-y-1">
                                <p className="font-semibold">
                                    Fora do horário de funcionamento do bot
                                </p>
                                <p>
                                    O envio automático pelo bot não será feito agora. Use o botão
                                    abaixo para abrir o WhatsApp com a mensagem e o link de
                                    confirmação já preenchidos.
                                </p>
                                {preview.nextWindowStartsAt && (
                                    <p>
                                        Próxima janela do bot:{' '}
                                        <strong>
                                            {formatDateTime(preview.nextWindowStartsAt)}
                                        </strong>
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Pré-visualização da mensagem
                        </p>
                        <div className="rounded-2xl bg-slate-100 p-3.5 dark:bg-slate-950/50">
                            <p className="ml-auto max-w-[95%] whitespace-pre-line break-words rounded-2xl rounded-br-sm bg-emerald-100 px-3.5 py-2.5 text-sm text-slate-900">
                                {preview.message}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-1.5 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Link de confirmação
                            </p>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void handleCopy()}
                                leftIcon={
                                    copied ? (
                                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                            >
                                {copied ? 'Copiado' : 'Copiar link'}
                            </Button>
                        </div>
                        <p className="break-all font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {preview.link}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            O link é pessoal e expira em {formatDateTime(preview.expiresAt)} (início
                            da consulta). Ao clicar e confirmar na página, a consulta passa para
                            &quot;Confirmado&quot; automaticamente. Se a consulta for remarcada, o
                            link deixa de valer.
                        </p>
                    </div>

                    {isOutsideBusinessHours ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Como o bot está fora do horário de funcionamento, o envio será manual
                            pelo link wa.me. A consulta passa para &quot;Confirmado&quot; quando o
                            paciente clicar no link de confirmação.
                        </p>
                    ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            A mensagem entra na fila do WhatsApp e é enviada pelo worker respeitando
                            janela de horário e cota diária. O paciente precisa ter consentimento
                            ativo registrado no prontuário.
                        </p>
                    )}

                    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={handleClose}
                            disabled={sendMutation.isPending}
                        >
                            Cancelar
                        </Button>
                        {isOutsideBusinessHours ? (
                            <a
                                href={preview.waMeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={handleClose}
                                className={buttonVariants({ variant: 'primary', size: 'md' })}
                            >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                Enviar pelo WhatsApp (wa.me)
                            </a>
                        ) : (
                            <Button
                                type="button"
                                onClick={() => void handleSend()}
                                loading={sendMutation.isPending}
                                leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Enviar pelo WhatsApp
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}

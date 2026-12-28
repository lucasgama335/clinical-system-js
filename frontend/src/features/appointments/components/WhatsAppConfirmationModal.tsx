import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    Check,
    Copy,
    ExternalLink,
    Loader2,
    MessageCircle,
    RefreshCw,
    Send,
} from 'lucide-react';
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
            size="lg"
            dismissible={!sendMutation.isPending}
        >
            {previewQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500 dark:text-slate-400">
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
                <div className="space-y-5">
                    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/40">
                        <div className="flex min-w-0 items-center gap-3">
                            <span
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"
                                aria-hidden="true"
                            >
                                <MessageCircle className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Destinatário
                                </p>
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                    {preview.recipientName}
                                    {preview.recipientType === 'guardian'
                                        ? ' (responsável legal)'
                                        : ''}
                                </p>
                            </div>
                        </div>
                        <div className="sm:text-right">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Telefone
                            </p>
                            <p className="font-mono text-sm tabular-nums text-slate-700 dark:text-slate-200">
                                •••• {preview.phoneLast4 ?? '----'}
                            </p>
                        </div>
                    </div>

                    {isOutsideBusinessHours && (
                        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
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

                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Pré-visualização da mensagem
                            </p>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30">
                                WhatsApp
                            </span>
                        </div>
                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/50">
                            <p className="ml-auto max-w-[88%] whitespace-pre-line break-words rounded-2xl rounded-br-md bg-emerald-100 px-4 py-3 text-sm leading-relaxed text-slate-900 shadow-xs dark:bg-emerald-900/40 dark:text-emerald-50">
                                {preview.message}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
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
                        <p className="break-all rounded-xl bg-slate-50 px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-600 dark:bg-slate-950/50 dark:text-slate-300">
                            {preview.link}
                        </p>
                        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            O link é pessoal e expira em {formatDateTime(preview.expiresAt)} (início
                            da consulta). Ao clicar e confirmar na página, a consulta passa para
                            &quot;Confirmado&quot; automaticamente. Se a consulta for remarcada, o
                            link deixa de valer.
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                        {isOutsideBusinessHours ? (
                            <p>
                                Como o bot está fora do horário de funcionamento, o envio será
                                manual pelo link wa.me. A consulta passa para &quot;Confirmado&quot;
                                quando o paciente clicar no link de confirmação.
                            </p>
                        ) : (
                            <p>
                                A mensagem entra na fila do WhatsApp e é enviada pelo worker
                                respeitando janela de horário e cota diária. O paciente precisa ter
                                consentimento ativo registrado no prontuário.
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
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

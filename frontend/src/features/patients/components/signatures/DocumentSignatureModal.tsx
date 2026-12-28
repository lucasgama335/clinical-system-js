import {
    useCancelDocumentSignature,
    useDocumentSignature,
    useRequestDocumentSignature,
    useResendDocumentSignature,
    useSyncDocumentSignature,
    useUploadSignedDocument,
    type DocumentSignatureTarget,
} from '@/features/patients/api/documentSignaturesApi';
import type { ApiDocumentSignature } from '@/features/patients/types';
import {
    DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES,
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    SIGNATURE_SIGNER_ROLE_LABELS,
    SIGNATURE_SIGNER_STATUS_BADGE_CLASSES,
    SIGNATURE_SIGNER_STATUS_LABELS,
    formatFileSize,
    isSignatureActive,
} from '@/features/patients/utils/documentSignatures';
import { fetchUploadBlob } from '@/features/uploads/api/uploadsApi';
import {
    SIGNATURE_FILE_ACCEPT_ATTRIBUTE,
    SIGNATURE_FILE_MAX_SIZE_LABEL,
} from '@/features/uploads/constants/uploadConstants';
import { validateSignatureFile } from '@/features/uploads/utils/validateSignatureFile';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    Clock,
    Copy,
    Download,
    ExternalLink,
    FileText,
    Loader2,
    PenLine,
    RefreshCw,
    Send,
    Upload,
    XCircle,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';

export interface DocumentSignatureModalProps {
    open: boolean;
    onClose: () => void;
    target: DocumentSignatureTarget | null;
    title: string;
    initialSignature?: ApiDocumentSignature | null;
    canManage: boolean;
    variant: 'document' | 'evolution' | 'budget_contract';
    defaultIncludeProfessionalSignature?: boolean;
}

type ModalMode = 'request' | 'upload' | null;

function statusIcon(status: ApiDocumentSignature['status']) {
    if (status === 'signed') return <Check className="h-4 w-4" aria-hidden="true" />;
    if (status === 'rejected' || status === 'failed') {
        return <AlertTriangle className="h-4 w-4" aria-hidden="true" />;
    }
    if (status === 'pending' || status === 'partially_signed' || status === 'creating') {
        return <Clock className="h-4 w-4" aria-hidden="true" />;
    }
    return <XCircle className="h-4 w-4" aria-hidden="true" />;
}

export function DocumentSignatureModal({
    open,
    onClose,
    target,
    title,
    initialSignature,
    canManage,
    variant,
    defaultIncludeProfessionalSignature = false,
}: DocumentSignatureModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [mode, setMode] = useState<ModalMode>(null);
    const [includeProfessional, setIncludeProfessional] = useState(
        defaultIncludeProfessionalSignature,
    );
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [copiedSignerId, setCopiedSignerId] = useState<string | null>(null);
    const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
    const [fileAction, setFileAction] = useState<'signed' | 'certificate' | null>(null);

    const signatureQuery = useDocumentSignature(open ? target : null, open);
    const signature =
        signatureQuery.data !== undefined ? signatureQuery.data : (initialSignature ?? null);

    const requestMutation = useRequestDocumentSignature();
    const uploadMutation = useUploadSignedDocument();
    const resendMutation = useResendDocumentSignature();
    const syncMutation = useSyncDocumentSignature();
    const cancelMutation = useCancelDocumentSignature();

    const actionInFlightRef = useRef(false);
    const isBusy =
        requestMutation.isPending ||
        uploadMutation.isPending ||
        resendMutation.isPending ||
        syncMutation.isPending ||
        cancelMutation.isPending;

    const runAction = async (
        action: () => Promise<void>,
        successTitle: string,
        successDescription: string,
    ) => {
        if (actionInFlightRef.current || isBusy) return;
        actionInFlightRef.current = true;
        setErrorMessage(null);
        try {
            await action();
            addToast({ variant: 'success', title: successTitle, description: successDescription });
        } catch (error) {
            const message = getApiErrorMessage(
                error,
                'Não foi possível concluir a operação de assinatura.',
            );
            setErrorMessage(message);
            addToast({
                variant: 'error',
                title: 'Falha na assinatura digital',
                description: message,
            });
        } finally {
            actionInFlightRef.current = false;
        }
    };

    const handleRequest = async () => {
        if (!target) return;
        await runAction(
            async () => {
                await requestMutation.mutateAsync({
                    target,
                    includeProfessionalSignature: variant === 'evolution' && includeProfessional,
                });
                setMode(null);
            },
            'Solicitação de assinatura criada',
            'Os links foram gerados e o envio foi preparado pelo WhatsApp do sistema ou pelo wa.me.',
        );
    };

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0] ?? null;
        event.target.value = '';
        if (!file) return;
        const validation = validateSignatureFile(file);
        if (!validation.ok) {
            setSelectedFile(null);
            setErrorMessage(validation.message);
            return;
        }
        setErrorMessage(null);
        setSelectedFile(file);
    };

    const handleUpload = async () => {
        if (!target || !selectedFile) {
            setErrorMessage('Selecione um arquivo PDF ou imagem já assinado.');
            return;
        }
        await runAction(
            async () => {
                await uploadMutation.mutateAsync({ target, file: selectedFile });
                setSelectedFile(null);
                setMode(null);
            },
            'Documento assinado anexado',
            'O arquivo foi salvo como versão assinada oficial do documento.',
        );
    };

    const handleResend = async () => {
        if (!target) return;
        await runAction(
            async () => {
                await resendMutation.mutateAsync(target);
            },
            'Links reenviados',
            'Os links de assinatura foram enfileirados novamente pelo WhatsApp.',
        );
    };

    const handleSync = async () => {
        if (!target) return;
        await runAction(
            async () => {
                await syncMutation.mutateAsync(target);
            },
            'Status atualizado',
            'Os dados de assinatura foram sincronizados com a Autentique.',
        );
    };

    const handleCancel = async () => {
        if (!target) return;
        await runAction(
            async () => {
                await cancelMutation.mutateAsync(target);
                setCancelConfirmOpen(false);
            },
            'Solicitação cancelada',
            'A solicitação pendente foi cancelada.',
        );
    };

    const handleOpenAuthenticatedFile = async (
        url: string,
        filename: string,
        mode: 'view' | 'download',
        action: 'signed' | 'certificate',
    ) => {
        if (fileAction) return;
        setErrorMessage(null);
        setFileAction(action);
        let previewWindow: Window | null = null;
        if (mode === 'view') {
            previewWindow = window.open('', '_blank');
            if (previewWindow) {
                previewWindow.opener = null;
            }
        }
        try {
            const blob = await fetchUploadBlob(url);
            const objectUrl = URL.createObjectURL(blob);
            if (mode === 'view' && previewWindow) {
                previewWindow.location.href = objectUrl;
            } else {
                previewWindow?.close();
                const link = document.createElement('a');
                link.href = objectUrl;
                link.download = filename;
                link.rel = 'noopener';
                document.body.appendChild(link);
                link.click();
                link.remove();
            }
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        } catch (error) {
            previewWindow?.close();
            const message = getApiErrorMessage(
                error,
                'Não foi possível carregar o arquivo assinado.',
            );
            setErrorMessage(message);
            addToast({
                variant: 'error',
                title: 'Falha ao abrir o arquivo',
                description: message,
            });
        } finally {
            setFileAction(null);
        }
    };

    const handleCopyLink = async (signerId: string, url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            setCopiedSignerId(signerId);
            addToast({
                variant: 'success',
                title: 'Link copiado',
                description: 'O link pessoal de assinatura foi copiado.',
            });
        } catch {
            addToast({
                variant: 'error',
                title: 'Não foi possível copiar',
                description: 'Copie o link manualmente a partir do campo.',
            });
        }
    };

    const renderSigners = (current: ApiDocumentSignature) => (
        <div className="space-y-2.5">
            {current.signers.map((signer) => (
                <div
                    key={signer.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 space-y-2"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {signer.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {SIGNATURE_SIGNER_ROLE_LABELS[signer.role]}
                                {signer.phoneLast4
                                    ? ` · telefone terminando em ${signer.phoneLast4}`
                                    : ''}
                            </p>
                        </div>
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                SIGNATURE_SIGNER_STATUS_BADGE_CLASSES[signer.status],
                            )}
                        >
                            {SIGNATURE_SIGNER_STATUS_LABELS[signer.status]}
                        </span>
                    </div>
                    {signer.signatureUrl && (
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                readOnly
                                value={signer.signatureUrl}
                                aria-label={`Link de assinatura de ${signer.name}`}
                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            />
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={
                                    copiedSignerId === signer.id ? (
                                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    )
                                }
                                onClick={() => void handleCopyLink(signer.id, signer.signatureUrl!)}
                            >
                                Copiar
                            </Button>
                        </div>
                    )}
                    {current.whatsappDeliveryMode === 'wa_me' &&
                        signer.waMeUrl &&
                        (signer.status === 'pending' || signer.status === 'viewed') && (
                            <a
                                href={signer.waMeUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/70"
                            >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                Enviar pelo WhatsApp (wa.me)
                            </a>
                        )}
                    {signer.status === 'signed' && signer.signedAt && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            Assinou em {formatDateTime(signer.signedAt, { withSeconds: false })}
                        </p>
                    )}
                    {signer.status === 'rejected' && (
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                            Recusou em{' '}
                            {signer.rejectedAt
                                ? formatDateTime(signer.rejectedAt, { withSeconds: false })
                                : 'data não informada'}
                            {signer.rejectionReason ? ` · Motivo: ${signer.rejectionReason}` : ''}
                        </p>
                    )}
                    {signer.status === 'viewed' && signer.viewedAt && (
                        <p className="text-[11px] text-sky-700 dark:text-sky-300">
                            Visualizou em {formatDateTime(signer.viewedAt, { withSeconds: false })}
                        </p>
                    )}
                </div>
            ))}
        </div>
    );

    const renderStatusHeader = (current: ApiDocumentSignature) => (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                    className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold',
                        DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES[current.status],
                    )}
                >
                    {statusIcon(current.status)}
                    {DOCUMENT_SIGNATURE_STATUS_LABELS[current.status]}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {current.method === 'autentique' ? 'Autentique' : 'Upload de arquivo assinado'}
                    {current.autentiqueSandbox && current.method === 'autentique'
                        ? ' · sandbox'
                        : ''}
                </span>
            </div>
            {current.lastError && (
                <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{current.lastError}</span>
                </div>
            )}
        </div>
    );

    const renderFileLinks = (current: ApiDocumentSignature) => {
        if (!current.files.signedUrl && !current.files.certificateUrl) return null;
        const safeTitle =
            current.title
                .replace(/[\\/:*?"<>|]+/g, '-')
                .replace(/\s+/g, ' ')
                .trim() || 'documento';
        const signedFilename =
            current.method === 'upload' ? current.originalFilename : `${safeTitle}-assinado.pdf`;
        return (
            <div className="flex flex-wrap gap-2">
                {current.files.signedUrl && (
                    <button
                        type="button"
                        disabled={fileAction !== null}
                        onClick={() =>
                            void handleOpenAuthenticatedFile(
                                current.files.signedUrl!,
                                signedFilename,
                                'view',
                                'signed',
                            )
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-950/70"
                    >
                        {fileAction === 'signed' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Visualizar / baixar documento assinado
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                )}
                {current.files.certificateUrl && (
                    <button
                        type="button"
                        disabled={fileAction !== null}
                        onClick={() =>
                            void handleOpenAuthenticatedFile(
                                current.files.certificateUrl!,
                                `${safeTitle}-certificado.pdf`,
                                'download',
                                'certificate',
                            )
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                        {fileAction === 'certificate' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Baixar certificado
                    </button>
                )}
            </div>
        );
    };

    const renderChoiceButtons = () => (
        <div className="grid gap-3 sm:grid-cols-2">
            <button
                type="button"
                onClick={() => {
                    setErrorMessage(null);
                    setMode('request');
                }}
                className="flex flex-col items-start gap-2 rounded-2xl border border-brand-200 bg-brand-50/50 p-4 text-left transition-colors hover:bg-brand-50 dark:border-brand-800/70 dark:bg-brand-500/10 dark:hover:bg-brand-500/15 cursor-pointer"
            >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
                    <PenLine className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Solicitar assinatura digital
                </span>
                <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Gera o PDF, cria o documento na Autentique e envia os links pessoais pelo
                    WhatsApp.
                </span>
            </button>
            <button
                type="button"
                onClick={() => {
                    setErrorMessage(null);
                    setMode('upload');
                }}
                className="flex flex-col items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:bg-slate-800 cursor-pointer"
            >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-white dark:bg-slate-700">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Enviar documento já assinado
                </span>
                <span className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Anexe um PDF ou imagem assinada presencialmente para armazenar como versão
                    oficial.
                </span>
            </button>
        </div>
    );

    const renderRequestForm = () => (
        <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 space-y-2">
                {variant === 'evolution' ? (
                    <>
                        <p>
                            A solicitação será enviada para o{' '}
                            <strong className="text-slate-900 dark:text-white">paciente</strong> (ou
                            responsável legal, quando aplicável).
                        </p>
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
                            <input
                                type="checkbox"
                                checked={includeProfessional}
                                onChange={(event) => setIncludeProfessional(event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                            />
                            <span>
                                <strong className="block text-slate-900 dark:text-white">
                                    Incluir assinatura do profissional (opcional)
                                </strong>
                                O profissional signatário será o autor da evolução clínica.
                            </span>
                        </label>
                    </>
                ) : variant === 'budget_contract' ? (
                    <p>
                        A solicitação será enviada aos signatários habilitados no contrato
                        (paciente/responsável e/ou profissional responsável pelo orçamento).
                    </p>
                ) : (
                    <p>
                        A solicitação será enviada para assinatura do{' '}
                        <strong className="text-slate-900 dark:text-white">
                            profissional responsável
                        </strong>{' '}
                        pelo documento.
                    </p>
                )}
                <p>
                    O link pessoal de assinatura será enviado pelo WhatsApp. Se o número não tiver
                    WhatsApp conectado ou estiver fora do horário de envio, o link ficará disponível
                    para copiar e reenviar manualmente.
                </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <Button
                    type="button"
                    variant="ghost"
                    leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setMode(null)}
                    disabled={isBusy}
                >
                    Voltar
                </Button>
                <Button
                    type="button"
                    variant="primary"
                    loading={requestMutation.isPending}
                    disabled={isBusy}
                    leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleRequest()}
                >
                    Solicitar assinatura
                </Button>
            </div>
        </div>
    );

    const renderUploadForm = () => (
        <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-950/40 space-y-3">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Selecione o documento já assinado em PDF ou imagem (JPEG, PNG ou WebP), com no
                    máximo {SIGNATURE_FILE_MAX_SIZE_LABEL}.
                </p>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept={SIGNATURE_FILE_ACCEPT_ATTRIBUTE}
                    aria-label="Arquivo do documento assinado"
                    className="sr-only"
                    onChange={handleFileChange}
                />
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        Selecionar arquivo
                    </Button>
                    {selectedFile && (
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                            {selectedFile.name} · {formatFileSize(selectedFile.size)}
                        </span>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
                <Button
                    type="button"
                    variant="ghost"
                    leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setMode(null)}
                    disabled={isBusy}
                >
                    Voltar
                </Button>
                <Button
                    type="button"
                    variant="primary"
                    loading={uploadMutation.isPending}
                    disabled={isBusy || !selectedFile}
                    leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => void handleUpload()}
                >
                    Enviar documento assinado
                </Button>
            </div>
        </div>
    );

    const renderContent = () => {
        if (signatureQuery.isLoading && signatureQuery.data === undefined && !initialSignature) {
            return (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Carregando assinatura...
                </div>
            );
        }

        if (mode === 'request') return renderRequestForm();
        if (mode === 'upload') return renderUploadForm();

        if (!signature) {
            if (!canManage) {
                return (
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                        Você não possui permissão para gerenciar a assinatura deste documento.
                    </p>
                );
            }
            return (
                <div className="space-y-4">
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        Escolha como deseja registrar a assinatura deste documento.
                    </p>
                    {renderChoiceButtons()}
                </div>
            );
        }

        const active = isSignatureActive(signature.status);
        return (
            <div className="space-y-4">
                {renderStatusHeader(signature)}

                {active && (
                    <>
                        {signature.whatsappDeliveryMode === 'wa_me' &&
                            signature.signers.some(
                                (signer) =>
                                    signer.status === 'pending' || signer.status === 'viewed',
                            ) && (
                                <div
                                    role="status"
                                    className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-900 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-200"
                                >
                                    <AlertTriangle
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Não há número ativo no WhatsApp do sistema. Use o botão{' '}
                                        <strong>Enviar pelo WhatsApp (wa.me)</strong> de cada
                                        signatário para abrir a conversa com a mensagem e o link já
                                        preenchidos.
                                    </span>
                                </div>
                            )}
                        {renderSigners(signature)}
                        {canManage && (
                            <div className="flex flex-wrap gap-2">
                                {signature.whatsappDeliveryMode === 'system' && (
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        loading={resendMutation.isPending}
                                        disabled={isBusy}
                                        leftIcon={
                                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                        }
                                        onClick={() => void handleResend()}
                                    >
                                        Reenviar pelo WhatsApp
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    loading={syncMutation.isPending}
                                    disabled={isBusy}
                                    leftIcon={
                                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => void handleSync()}
                                >
                                    Atualizar status
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={isBusy}
                                    leftIcon={
                                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                    onClick={() => setCancelConfirmOpen(true)}
                                >
                                    Cancelar solicitação
                                </Button>
                            </div>
                        )}
                    </>
                )}

                {signature.status === 'signed' && (
                    <>
                        {renderSigners(signature)}
                        {renderFileLinks(signature)}
                        <div className="flex flex-wrap gap-2">
                            {signature.method === 'autentique' && canManage && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    loading={syncMutation.isPending}
                                    disabled={isBusy}
                                    leftIcon={
                                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => void handleSync()}
                                >
                                    Atualizar status / arquivos
                                </Button>
                            )}
                            {signature.method === 'upload' && canManage && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                                    onClick={() => setMode('upload')}
                                >
                                    Substituir arquivo assinado
                                </Button>
                            )}
                        </div>
                        {signature.signedAt && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Assinatura concluída em{' '}
                                {formatDateTime(signature.signedAt, { withSeconds: false })}.
                            </p>
                        )}
                    </>
                )}

                {(signature.status === 'rejected' ||
                    signature.status === 'expired' ||
                    signature.status === 'failed' ||
                    signature.status === 'cancelled') && (
                    <>
                        {renderSigners(signature)}
                        {canManage ? (
                            <div className="space-y-3">
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Você pode iniciar uma nova tentativa:
                                </p>
                                {renderChoiceButtons()}
                            </div>
                        ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Não há ações disponíveis para o seu perfil.
                            </p>
                        )}
                    </>
                )}

                {signature.status === 'creating' && canManage && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={signatureQuery.isFetching}
                        disabled={isBusy}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => void signatureQuery.refetch()}
                    >
                        Atualizar
                    </Button>
                )}
            </div>
        );
    };

    return (
        <>
            <Modal
                open={open}
                onClose={onClose}
                title="Assinatura digital"
                description={title}
                size="lg"
                dismissible={!isBusy}
            >
                <div className="space-y-4">
                    {errorMessage && (
                        <div
                            role="alert"
                            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200"
                        >
                            <AlertTriangle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{errorMessage}</span>
                        </div>
                    )}
                    {renderContent()}
                </div>
            </Modal>
            <ConfirmDialog
                open={cancelConfirmOpen}
                onClose={() => setCancelConfirmOpen(false)}
                onConfirm={handleCancel}
                title="Cancelar solicitação de assinatura?"
                description="O documento será removido da Autentique e os links enviados deixarão de ser válidos. Você poderá criar uma nova solicitação depois."
                confirmLabel="Cancelar solicitação"
                cancelLabel="Manter solicitação"
                variant="danger"
                loading={cancelMutation.isPending}
            />
        </>
    );
}

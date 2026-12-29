import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { openSafeBlobInNewTab } from '@/shared/utils/openSafeBlob';
import { AlertCircle, Eye, FileText, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { fetchUploadBlob, getUploadErrorMessage, uploadCouncilDocumentFile } from '../api/uploadsApi';
import {
    COUNCIL_DOCUMENT_ACCEPT_ATTRIBUTE,
    COUNCIL_DOCUMENT_MAX_SIZE_LABEL,
} from '../constants/uploadConstants';
import type { UploadSummary } from '../schemas/uploadSchemas';
import { validateCouncilDocumentFile } from '../utils/validateCouncilDocumentFile';

export interface ProfessionalCouncilDocumentUploadControlProps {
    documentUrl: string | null | undefined;
    documentName?: string | null;
    canEdit?: boolean;
    disabled?: boolean;
    onUploadComplete: (upload: UploadSummary) => Promise<string | null | void>;
    onRemove: () => Promise<void>;
    className?: string;
}

export function ProfessionalCouncilDocumentUploadControl({
    documentUrl,
    documentName,
    canEdit = true,
    disabled = false,
    onUploadComplete,
    onRemove,
    className,
}: ProfessionalCouncilDocumentUploadControlProps) {
    const addToast = useAppStore((s) => s.addToast);
    const inputRef = useRef<HTMLInputElement>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const isMountedRef = useRef(true);

    const [localFileName, setLocalFileName] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isRemoving, setIsRemoving] = useState(false);
    const [isOpening, setIsOpening] = useState(false);
    const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
    const [inlineError, setInlineError] = useState<string | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            abortControllerRef.current?.abort();
        };
    }, []);

    const hasDocument = Boolean(documentUrl?.trim());
    const isBusy = isUploading || isRemoving || isOpening;
    const displayedName = localFileName ?? documentName ?? 'Documento anexado';
    const safeName = displayedName.trim() || 'documento-conselho';

    const triggerFilePicker = () => {
        if (!canEdit || disabled || isBusy) return;
        inputRef.current?.click();
    };

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setInlineError(null);

        const validation = validateCouncilDocumentFile(file);
        if (!validation.ok) {
            setInlineError(validation.message);
            addToast({
                variant: 'error',
                title: 'Arquivo inválido',
                description: validation.message,
            });
            return;
        }

        setIsUploading(true);
        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
            const uploaded = await uploadCouncilDocumentFile(file, controller.signal);
            if (!isMountedRef.current) return;

            await onUploadComplete(uploaded);
            if (!isMountedRef.current) return;

            setLocalFileName(uploaded.originalFilename);
            addToast({
                variant: 'success',
                title: 'Documento enviado',
                description: 'O documento do conselho profissional foi salvo com sucesso.',
            });
        } catch (error) {
            if (!isMountedRef.current || controller.signal.aborted) {
                return;
            }
            const message = getUploadErrorMessage(error);
            setInlineError(message);
            addToast({
                variant: 'error',
                title: 'Falha ao enviar documento',
                description: message,
            });
        } finally {
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
            }
            if (isMountedRef.current) {
                setIsUploading(false);
            }
        }
    };

    const handleView = async () => {
        const url = documentUrl?.trim();
        if (!url || isOpening) return;

        setInlineError(null);
        setIsOpening(true);
        const preOpened = window.open('', '_blank');
        try {
            const blob = await fetchUploadBlob(url);
            openSafeBlobInNewTab(blob, safeName, preOpened);
        } catch (error) {
            preOpened?.close();
            if (!isMountedRef.current) return;
            const message = getApiErrorMessage(
                error,
                'Não foi possível abrir o documento. Tente novamente.',
            );
            setInlineError(message);
            addToast({
                variant: 'error',
                title: 'Falha ao visualizar documento',
                description: message,
            });
        } finally {
            if (isMountedRef.current) {
                setIsOpening(false);
            }
        }
    };

    const handleConfirmRemove = async () => {
        setInlineError(null);
        setIsRemoving(true);
        try {
            await onRemove();
            if (!isMountedRef.current) return;
            setLocalFileName(null);
            setConfirmRemoveOpen(false);
            addToast({
                variant: 'info',
                title: 'Documento removido',
                description: 'O documento do conselho profissional foi removido.',
            });
        } catch (error) {
            if (!isMountedRef.current) return;
            const message = getApiErrorMessage(
                error,
                'Não foi possível remover o documento. Tente novamente.',
            );
            setInlineError(message);
            addToast({
                variant: 'error',
                title: 'Falha ao remover documento',
                description: message,
            });
        } finally {
            if (isMountedRef.current) {
                setIsRemoving(false);
            }
        }
    };

    return (
        <div
            className={cn(
                'rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40',
                className,
            )}
        >
            <div className="flex items-start gap-3">
                <span
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                    aria-hidden="true"
                >
                    <FileText className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Documento do conselho profissional
                    </p>
                    <p
                        className={cn(
                            'mt-0.5 truncate text-xs',
                            hasDocument
                                ? 'text-slate-700 dark:text-slate-200'
                                : 'text-slate-500 dark:text-slate-400',
                        )}
                    >
                        {hasDocument ? displayedName : 'Nenhum documento anexado.'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        PDF, JPEG, PNG ou WebP até {COUNCIL_DOCUMENT_MAX_SIZE_LABEL}. Um arquivo por
                        usuário.
                    </p>
                </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
                {hasDocument && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isOpening}
                        disabled={disabled || isRemoving || isUploading}
                        onClick={() => void handleView()}
                        leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Visualizar
                    </Button>
                )}
                {canEdit && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isUploading}
                        disabled={disabled || isRemoving}
                        onClick={triggerFilePicker}
                        leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        {hasDocument ? 'Alterar documento' : 'Enviar documento'}
                    </Button>
                )}
                {canEdit && hasDocument && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        loading={isRemoving}
                        disabled={disabled || isUploading}
                        onClick={() => setConfirmRemoveOpen(true)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                        leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Remover
                    </Button>
                )}
            </div>

            {!canEdit && !hasDocument && (
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    Sem permissão para anexar documento a este usuário.
                </p>
            )}

            {inlineError && (
                <p
                    role="alert"
                    className="mt-2 flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{inlineError}</span>
                </p>
            )}

            <input
                ref={inputRef}
                type="file"
                accept={COUNCIL_DOCUMENT_ACCEPT_ATTRIBUTE}
                disabled={!canEdit || disabled || isBusy}
                onChange={(event) => void handleFileChange(event)}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
            />

            <ConfirmDialog
                open={confirmRemoveOpen}
                onClose={() => setConfirmRemoveOpen(false)}
                onConfirm={handleConfirmRemove}
                title="Remover documento?"
                description="Deseja remover o documento do conselho profissional deste usuário?"
                confirmLabel="Remover documento"
                cancelLabel="Cancelar"
                variant="danger"
                loading={isRemoving}
            />
        </div>
    );
}

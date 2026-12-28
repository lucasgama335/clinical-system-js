import { apiClient, getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { isCancel } from 'axios';
import { AlertCircle, Download, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiPatientFile } from '../../types';
import { formatPatientFileSize, getPatientFileDisplayTitle } from '../../utils/patientFiles';

interface PatientFilePreviewModalProps {
    file: ApiPatientFile;
    downloading: boolean;
    onClose: () => void;
    onDownload: (file: ApiPatientFile) => void;
}

function normalizeUploadPath(contentUrl: string): string {
    return contentUrl.startsWith('/api/') ? contentUrl.slice(4) : contentUrl;
}

export function PatientFilePreviewModal({
    file,
    downloading,
    onClose,
    onDownload,
}: PatientFilePreviewModalProps) {
    const title = getPatientFileDisplayTitle(file);
    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [retryCount, setRetryCount] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        let objectUrl: string | null = null;
        let active = true;

        void (async () => {
            await Promise.resolve();
            if (!active) return;
            setImageSrc(null);
            setErrorMessage(null);
            try {
                const { data } = await apiClient.get<Blob>(normalizeUploadPath(file.contentUrl), {
                    responseType: 'blob',
                    signal: controller.signal,
                });
                if (!active) return;
                objectUrl = URL.createObjectURL(data);
                setImageSrc(objectUrl);
            } catch (error) {
                if (!active || isCancel(error) || controller.signal.aborted) {
                    return;
                }
                setErrorMessage(
                    getApiErrorMessage(error, 'Não foi possível carregar a prévia da imagem.'),
                );
            }
        })();

        return () => {
            active = false;
            controller.abort();
            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [file.contentUrl, retryCount]);

    return (
        <Modal
            open
            onClose={onClose}
            title={title}
            description={`${formatPatientFileSize(file.sizeBytes)} · ${file.originalFilename}`}
            size="xl"
        >
            <div className="space-y-4">
                {file.description && (
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {file.description}
                    </p>
                )}
                <div className="flex max-h-[70vh] min-h-48 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
                    {imageSrc ? (
                        <img
                            src={imageSrc}
                            alt={title}
                            className="max-h-[70vh] w-full object-contain"
                        />
                    ) : errorMessage ? (
                        <div className="flex flex-col items-center gap-3 p-6 text-center text-slate-300">
                            <AlertCircle className="h-6 w-6 text-red-400" aria-hidden="true" />
                            <p className="text-sm">{errorMessage}</p>
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setRetryCount((n) => n + 1)}
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    ) : (
                        <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" />
                    )}
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button type="button" variant="secondary" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button
                        type="button"
                        loading={downloading}
                        onClick={() => onDownload(file)}
                        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Baixar arquivo
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

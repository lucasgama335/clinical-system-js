import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { cn } from '@/shared/utils/cn';
import {
    PATIENT_FILE_ACCEPT_ATTRIBUTE,
    PATIENT_FILE_MAX_SIZE_LABEL,
} from '@/features/uploads/constants/uploadConstants';
import { validatePatientFile } from '@/features/uploads/utils/validatePatientFile';
import {
    AlertTriangle,
    CheckCircle2,
    FileText,
    FileUp,
    Loader2,
    Upload,
    X,
} from 'lucide-react';
import {
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type DragEvent,
    type FormEvent,
} from 'react';
import { useUploadPatientFile } from '../../api/patientFilesApi';
import { formatPatientFileSize } from '../../utils/patientFiles';

interface PatientFileUploadModalProps {
    patientId: string;
    patientName: string;
    onClose: () => void;
    onUploaded: (count: number) => void;
}

interface UploadQueueItem {
    id: string;
    file: File;
    title: string;
    description: string;
    validationError: string | null;
    status: 'pending' | 'uploading' | 'success' | 'error';
    errorMessage: string | null;
}

function createQueueItem(file: File): UploadQueueItem {
    const validation = validatePatientFile(file);
    return {
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        title: '',
        description: '',
        validationError: validation.ok ? null : validation.message,
        status: 'pending',
        errorMessage: null,
    };
}

const fieldClassName =
    'min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none transition-colors focus:border-brand-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';

export function PatientFileUploadModal({
    patientId,
    patientName,
    onClose,
    onUploaded,
}: PatientFileUploadModalProps) {
    const uploadMutation = useUploadPatientFile(patientId);
    const inputRef = useRef<HTMLInputElement>(null);
    const [items, setItems] = useState<UploadQueueItem[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [dragActive, setDragActive] = useState(false);

    const addFiles = (files: FileList | File[]) => {
        const incoming = Array.from(files);
        if (incoming.length === 0) {
            return;
        }
        setItems((current) => {
            const keys = new Set(
                current.map(
                    (item) =>
                        `${item.file.name}-${item.file.size}-${item.file.lastModified}`,
                ),
            );
            const additions: UploadQueueItem[] = [];
            for (const file of incoming) {
                const key = `${file.name}-${file.size}-${file.lastModified}`;
                if (keys.has(key)) {
                    continue;
                }
                keys.add(key);
                additions.push(createQueueItem(file));
            }
            return [...current, ...additions];
        });
    };

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            addFiles(event.target.files);
        }
        event.target.value = '';
    };

    const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        if (!isUploading) {
            setDragActive(true);
        }
    };

    const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setDragActive(false);
    };

    const handleDrop = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setDragActive(false);
        if (isUploading) {
            return;
        }
        if (event.dataTransfer.files.length > 0) {
            addFiles(event.dataTransfer.files);
        }
    };

    const updateItem = (id: string, patch: Partial<UploadQueueItem>) => {
        setItems((current) =>
            current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        );
    };

    const removeItem = (id: string) => {
        setItems((current) => current.filter((item) => item.id !== id));
    };

    const pendingValidItems = items.filter(
        (item) => item.status !== 'success' && !item.validationError,
    );
    const uploadAbortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        return () => {
            uploadAbortRef.current?.abort();
        };
    }, []);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (isUploading || pendingValidItems.length === 0) {
            return;
        }
        const controller = new AbortController();
        uploadAbortRef.current = controller;
        setIsUploading(true);
        const hasValidationErrors = items.some((item) => item.validationError);
        const previousSuccesses = items.filter((item) => item.status === 'success').length;
        let successCount = 0;
        let failedCount = 0;

        for (const item of pendingValidItems) {
            if (controller.signal.aborted) {
                break;
            }
            updateItem(item.id, { status: 'uploading', errorMessage: null });
            try {
                await uploadMutation.mutateAsync({
                    file: item.file,
                    title: item.title.trim() || undefined,
                    description: item.description.trim() || undefined,
                    signal: controller.signal,
                });
                if (controller.signal.aborted) break;
                successCount += 1;
                updateItem(item.id, { status: 'success' });
            } catch (error) {
                if (controller.signal.aborted) break;
                failedCount += 1;
                updateItem(item.id, {
                    status: 'error',
                    errorMessage: getApiErrorMessage(
                        error,
                        'Não foi possível enviar o arquivo. Tente novamente.',
                    ),
                });
            }
        }

        if (uploadAbortRef.current === controller) {
            uploadAbortRef.current = null;
        }
        if (controller.signal.aborted) {
            return;
        }
        setIsUploading(false);
        const totalSuccesses = previousSuccesses + successCount;
        if (failedCount === 0 && !hasValidationErrors && totalSuccesses > 0) {
            onUploaded(totalSuccesses);
        }
    };

    const closeModal = () => {
        if (!isUploading) {
            onClose();
        }
    };

    return (
        <Modal
            open
            onClose={closeModal}
            title="Enviar arquivos"
            description={`Imagens (JPEG, PNG ou WebP), PDF ou DOCX até ${PATIENT_FILE_MAX_SIZE_LABEL} por arquivo para ${patientName}.`}
            size="lg"
            dismissible={!isUploading}
        >
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    accept={PATIENT_FILE_ACCEPT_ATTRIBUTE}
                    onChange={handleFileChange}
                    className="hidden"
                />

                <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={cn(
                        'flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors',
                        dragActive
                            ? 'border-brand-500 bg-brand-50/70 dark:border-brand-400 dark:bg-brand-950/25'
                            : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/40',
                    )}
                >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-600 shadow-xs dark:bg-slate-900 dark:text-brand-300">
                        <FileUp className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-0.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                            Arraste arquivos para esta área
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            ou selecione no seu dispositivo
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isUploading}
                        onClick={() => inputRef.current?.click()}
                        leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Selecionar arquivos
                    </Button>
                </div>

                {items.length > 0 && (
                    <div className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
                        {items.map((item) => {
                            const locked = isUploading || item.status === 'success';
                            return (
                                <div
                                    key={item.id}
                                    className={cn(
                                        'rounded-xl border p-3 space-y-2.5',
                                        item.validationError || item.errorMessage
                                            ? 'border-red-300 bg-red-50/60 dark:border-red-900/70 dark:bg-red-950/20'
                                            : item.status === 'success'
                                              ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                                              : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40',
                                    )}
                                >
                                    <div className="flex items-start gap-2.5">
                                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 shadow-xs dark:bg-slate-900 dark:text-slate-300">
                                            {item.status === 'success' ? (
                                                <CheckCircle2
                                                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                                                    aria-hidden="true"
                                                />
                                            ) : item.status === 'uploading' ? (
                                                <Loader2
                                                    className="h-4 w-4 animate-spin text-brand-500"
                                                    aria-hidden="true"
                                                />
                                            ) : item.validationError || item.errorMessage ? (
                                                <AlertTriangle
                                                    className="h-4 w-4 text-red-600 dark:text-red-400"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <FileText className="h-4 w-4" aria-hidden="true" />
                                            )}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                                                {item.file.name}
                                            </p>
                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {formatPatientFileSize(item.file.size)}
                                            </p>
                                        </div>
                                        {!locked && (
                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.id)}
                                                aria-label={`Remover ${item.file.name}`}
                                                title="Remover arquivo"
                                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                            >
                                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                        )}
                                    </div>

                                    {item.validationError && (
                                        <p
                                            role="alert"
                                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                                        >
                                            {item.validationError}
                                        </p>
                                    )}

                                    {item.errorMessage && (
                                        <p
                                            role="alert"
                                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                                        >
                                            {item.errorMessage}
                                        </p>
                                    )}

                                    {!item.validationError && (
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            <label className="space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                                Título (opcional)
                                                <input
                                                    type="text"
                                                    value={item.title}
                                                    maxLength={200}
                                                    disabled={locked}
                                                    placeholder="Padrão: nome do arquivo"
                                                    onChange={(event) =>
                                                        updateItem(item.id, {
                                                            title: event.target.value,
                                                        })
                                                    }
                                                    className={fieldClassName}
                                                />
                                            </label>
                                            <label className="space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                                Descrição (opcional)
                                                <textarea
                                                    value={item.description}
                                                    maxLength={1000}
                                                    rows={1}
                                                    disabled={locked}
                                                    placeholder="Detalhes sobre o arquivo"
                                                    onChange={(event) =>
                                                        updateItem(item.id, {
                                                            description: event.target.value,
                                                        })
                                                    }
                                                    className={cn(fieldClassName, 'min-h-9 resize-y')}
                                                />
                                            </label>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={closeModal}
                        disabled={isUploading}
                    >
                        Fechar
                    </Button>
                    <Button
                        type="submit"
                        loading={isUploading}
                        disabled={pendingValidItems.length === 0}
                        leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        {pendingValidItems.length > 1
                            ? `Enviar ${pendingValidItems.length} arquivos`
                            : 'Enviar arquivo'}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}

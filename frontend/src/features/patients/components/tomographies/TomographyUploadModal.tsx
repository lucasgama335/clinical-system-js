import { getApiErrorMessage } from '@/shared/api/httpClient';
import { isCancel } from 'axios';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { useAppStore } from '@/shared/stores/appStore';
import { useQueryClient } from '@tanstack/react-query';
import { BlobReader, BlobWriter, ZipWriter } from '@zip.js/zip.js';
import { CloudUpload, FileArchive, FolderOpen, Loader2, ScanLine } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    usePatientTomographyImports,
    useUploadPatientTomographyArchive,
} from '../../api/patientTomographyApi';
import { patientKeys } from '../../api/patientKeys';

type UploadMode = 'zip' | 'folder' | 'files';
type UploadStage = 'idle' | 'preparing' | 'uploading' | 'processing' | 'success' | 'error';

const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_IN_BROWSER_ZIP_BYTES = 400 * 1024 * 1024;

interface TomographyUploadModalProps {
    open: boolean;
    patientId: string;
    patientName: string;
    onClose: () => void;
}

function formatBytes(bytes: number): string {
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',')} GB`;
    }
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }
    if (bytes >= 1024) {
        return `${(bytes / 1024).toFixed(0)} KB`;
    }
    return `${bytes} B`;
}

function isZipFile(file: File): boolean {
    const lower = file.name.toLowerCase();
    return lower.endsWith('.zip') && file.size > 0;
}

async function buildArchiveFromFiles(
    files: File[],
    archiveName: string,
    signal: AbortSignal,
): Promise<File> {
    const zipWriter = new ZipWriter(new BlobWriter('application/zip'));
    let closed = false;
    try {
        for (const file of files) {
            if (signal.aborted) {
                throw new DOMException('Envio cancelado.', 'AbortError');
            }
            const relativePath =
                (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
            await zipWriter.add(relativePath, new BlobReader(file), { level: 0, signal });
        }
        closed = true;
        const blob = await zipWriter.close();
        return new File([blob], archiveName, { type: 'application/zip' });
    } finally {
        if (!closed) {
            await zipWriter.close().catch(() => undefined);
        }
    }
}

export function TomographyUploadModal({
    open,
    patientId,
    patientName,
    onClose,
}: TomographyUploadModalProps) {
    const addToast = useAppStore((s) => s.addToast);
    const queryClient = useQueryClient();
    const uploadMutation = useUploadPatientTomographyArchive(patientId);
    const [title, setTitle] = useState('');
    const [titleError, setTitleError] = useState<string | null>(null);
    const [mode, setMode] = useState<UploadMode>('zip');
    const [zipFile, setZipFile] = useState<File | null>(null);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
    const [folderName, setFolderName] = useState<string>('');
    const [stage, setStage] = useState<UploadStage>('idle');
    const [progress, setProgress] = useState(0);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [activeImportId, setActiveImportId] = useState<string | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const notifiedImportRef = useRef<string | null>(null);
    const zipInputRef = useRef<HTMLInputElement>(null);
    const folderInputRef = useRef<HTMLInputElement>(null);
    const filesInputRef = useRef<HTMLInputElement>(null);

    const importsQuery = usePatientTomographyImports(patientId, stage === 'processing');
    const activeImport = useMemo(
        () => importsQuery.data?.find((item) => item.id === activeImportId) ?? null,
        [activeImportId, importsQuery.data],
    );

    const importFinishedWithSuccess =
        stage === 'processing' && activeImport?.status === 'completed';
    const importFinishedWithError =
        stage === 'processing' &&
        (activeImport?.status === 'failed' || activeImport?.status === 'cancelled');
    const displayedStage: UploadStage = importFinishedWithSuccess
        ? 'success'
        : importFinishedWithError
          ? 'error'
          : stage;
    const displayedError =
        displayedStage === 'error'
            ? (importFinishedWithError
                  ? (activeImport?.errorMessage ??
                    'Não foi possível processar o arquivo de tomografia.')
                  : errorMessage)
            : null;

    const isBusy =
        displayedStage === 'preparing' ||
        displayedStage === 'uploading' ||
        displayedStage === 'processing';
    const totalSelectedBytes = selectedFiles.reduce((total, file) => total + file.size, 0);

    useEffect(() => {
        return () => {
            abortRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        if (!importFinishedWithSuccess || !activeImport || notifiedImportRef.current === activeImport.id) {
            return;
        }
        notifiedImportRef.current = activeImport.id;
        void queryClient.invalidateQueries({ queryKey: patientKeys.tomographies(patientId) });
        void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patientId) });
        addToast({
            variant: 'success',
            title: 'Tomografia importada',
            description: 'A tomografia foi processada e já está disponível no prontuário.',
        });
    }, [activeImport, addToast, importFinishedWithSuccess, patientId, queryClient]);

    const handleSelectZip = (file: File | null) => {
        setErrorMessage(null);
        setZipFile(file);
    };

    const handleSelectFiles = (files: FileList | null) => {
        setErrorMessage(null);
        setSelectedFiles(files ? Array.from(files) : []);
    };

    const handleSelectFolder = (files: FileList | null) => {
        setErrorMessage(null);
        const list = files ? Array.from(files) : [];
        setSelectedFiles(list);
        const firstPath =
            (list[0] as (File & { webkitRelativePath?: string }) | undefined)?.webkitRelativePath ??
            '';
        setFolderName(firstPath.split('/')[0] ?? 'tomografia');
    };

    const handleStart = async () => {
        setErrorMessage(null);
        const normalizedTitle = title.trim();
        if (normalizedTitle.length < 2) {
            setTitleError('Informe um título com pelo menos 2 caracteres.');
            return;
        }
        if (normalizedTitle.length > 200) {
            setTitleError('O título deve ter no máximo 200 caracteres.');
            return;
        }
        setTitleError(null);
        const controller = new AbortController();
        abortRef.current = controller;
        try {
            let archive: File;
            if (mode === 'zip') {
                if (!zipFile || !isZipFile(zipFile)) {
                    abortRef.current = null;
                    setErrorMessage('Selecione um arquivo .zip válido.');
                    return;
                }
                if (zipFile.size > MAX_ARCHIVE_BYTES) {
                    abortRef.current = null;
                    setErrorMessage('O arquivo .zip excede o limite de 2 GB.');
                    return;
                }
                archive = zipFile;
            } else {
                if (selectedFiles.length === 0) {
                    abortRef.current = null;
                    setErrorMessage(
                        mode === 'folder'
                            ? 'Selecione uma pasta com arquivos DICOM.'
                            : 'Selecione ao menos um arquivo DICOM.',
                    );
                    return;
                }
                const totalSelectedBytes = selectedFiles.reduce((acc, file) => acc + file.size, 0);
                if (totalSelectedBytes > MAX_IN_BROWSER_ZIP_BYTES) {
                    abortRef.current = null;
                    setErrorMessage(
                        'Para evitar travamento do navegador, o envio de pasta/arquivos soltos tem limite de 400 MB. Compacte a pasta em um arquivo .zip no computador e envie no modo ".zip" (suporta até 2 GB).',
                    );
                    return;
                }
                setStage('preparing');
                setProgress(0);
                const archiveName =
                    mode === 'folder'
                        ? `${folderName || 'tomografia'}.zip`
                        : `tomografia-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.zip`;
                archive = await buildArchiveFromFiles(
                    selectedFiles,
                    archiveName,
                    controller.signal,
                );
                if (controller.signal.aborted) {
                    abortRef.current = null;
                    return;
                }
                if (archive.size > MAX_ARCHIVE_BYTES) {
                    abortRef.current = null;
                    setErrorMessage('O conteúdo selecionado compactado excede o limite de 2 GB.');
                    setStage('error');
                    return;
                }
            }

            setStage('uploading');
            setProgress(0);
            const created = await uploadMutation.mutateAsync({
                title: normalizedTitle,
                file: archive,
                signal: controller.signal,
                onProgress: (percent) => setProgress(percent),
            });
            abortRef.current = null;
            setActiveImportId(created.id);
            setStage('processing');
            addToast({
                variant: 'info',
                title: 'Arquivo enviado',
                description: 'A importação da tomografia está sendo processada.',
            });
        } catch (error) {
            if (abortRef.current === controller) {
                abortRef.current = null;
            }
            if (
                controller.signal.aborted ||
                isCancel(error) ||
                (error instanceof DOMException && error.name === 'AbortError')
            ) {
                return;
            }
            setStage('error');
            const message = getApiErrorMessage(
                error,
                error instanceof Error && error.message
                    ? error.message
                    : 'Não foi possível enviar o arquivo de tomografia.',
            );
            setErrorMessage(message);
        }
    };

    const handleCancel = () => {
        if (stage === 'preparing' || stage === 'uploading') {
            abortRef.current?.abort();
            setStage('idle');
            setProgress(0);
            setErrorMessage(null);
            return;
        }
        onClose();
    };

    const modeButtonClass = (active: boolean) =>
        `flex flex-1 flex-col items-center gap-2 rounded-xl border px-3 py-3 text-xs font-semibold transition-colors cursor-pointer ${
            active
                ? 'border-brand-500 bg-brand-50 text-brand-800 dark:border-brand-400 dark:bg-brand-500/15 dark:text-brand-200'
                : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300'
        }`;

    return (
        <Modal
            open={open}
            onClose={() => {
                if (isBusy) return;
                onClose();
            }}
            title="Enviar tomografia"
            description={`Importe um estudo DICOM para o prontuário de ${patientName}.`}
            size="lg"
            dismissible={!isBusy}
        >
            <div className="space-y-5">
                {displayedStage === 'success' ? (
                    <div className="space-y-4 py-2 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <ScanLine className="h-7 w-7" aria-hidden="true" />
                        </div>
                        <div className="space-y-1">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                Tomografia importada com sucesso
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                O estudo já aparece na listagem de tomografias do paciente.
                            </p>
                        </div>
                        <Button type="button" onClick={onClose}>
                            Fechar
                        </Button>
                    </div>
                ) : (
                    <>
                        <Input
                            label="Título da tomografia"
                            requiredMark
                            maxLength={200}
                            placeholder="Ex.: Tomografia computadorizada de tórax"
                            value={title}
                            onChange={(event) => {
                                setTitle(event.target.value);
                                if (titleError) setTitleError(null);
                            }}
                            error={titleError ?? undefined}
                            helperText="Esse título aparece na listagem e no cabeçalho do visualizador. Pode ser alterado depois."
                            disabled={isBusy}
                        />

                        <div className="flex flex-col gap-2 sm:flex-row">
                            <button
                                type="button"
                                onClick={() => {
                                    if (isBusy) return;
                                    setMode('zip');
                                    setErrorMessage(null);
                                }}
                                className={modeButtonClass(mode === 'zip')}
                                disabled={isBusy}
                            >
                                <FileArchive className="h-5 w-5" aria-hidden="true" />
                                <span>Arquivo .zip</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (isBusy) return;
                                    setMode('folder');
                                    setErrorMessage(null);
                                }}
                                className={modeButtonClass(mode === 'folder')}
                                disabled={isBusy}
                            >
                                <FolderOpen className="h-5 w-5" aria-hidden="true" />
                                <span>Selecionar pasta</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (isBusy) return;
                                    setMode('files');
                                    setErrorMessage(null);
                                }}
                                className={modeButtonClass(mode === 'files')}
                                disabled={isBusy}
                            >
                                <CloudUpload className="h-5 w-5" aria-hidden="true" />
                                <span>Arquivos DICOM</span>
                            </button>
                        </div>

                        {mode === 'zip' && (
                            <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
                                <input
                                    ref={zipInputRef}
                                    type="file"
                                    accept=".zip,application/zip,application/x-zip-compressed"
                                    className="hidden"
                                    disabled={isBusy}
                                    onChange={(event) =>
                                        handleSelectZip(event.target.files?.[0] ?? null)
                                    }
                                />
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    Selecione o arquivo .zip contendo os arquivos DICOM da
                                    tomografia.
                                </p>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => zipInputRef.current?.click()}
                                >
                                    Escolher arquivo .zip
                                </Button>
                                {zipFile && (
                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                        {zipFile.name} · {formatBytes(zipFile.size)}
                                    </p>
                                )}
                            </div>
                        )}

                        {mode === 'folder' && (
                            <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
                                <input
                                    ref={folderInputRef}
                                    type="file"
                                    multiple
                                    className="hidden"
                                    disabled={isBusy}
                                    {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                                    onChange={(event) => handleSelectFolder(event.target.files)}
                                />
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    Selecione a pasta que contém os arquivos DICOM. A pasta será
                                    compactada no seu computador antes do envio.
                                </p>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => folderInputRef.current?.click()}
                                >
                                    Selecionar pasta
                                </Button>
                                {selectedFiles.length > 0 && (
                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                        {selectedFiles.length} arquivo(s) · {formatBytes(totalSelectedBytes)}
                                    </p>
                                )}
                            </div>
                        )}

                        {mode === 'files' && (
                            <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
                                <input
                                    ref={filesInputRef}
                                    type="file"
                                    multiple
                                    accept=".dcm,.dicom,application/dicom"
                                    className="hidden"
                                    disabled={isBusy}
                                    onChange={(event) => handleSelectFiles(event.target.files)}
                                />
                                <p className="text-sm text-slate-600 dark:text-slate-300">
                                    Selecione um ou mais arquivos DICOM (.dcm/.dicom). Eles serão
                                    agrupados em um arquivo para envio.
                                </p>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={() => filesInputRef.current?.click()}
                                >
                                    Selecionar arquivos
                                </Button>
                                {selectedFiles.length > 0 && (
                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                                        {selectedFiles.length} arquivo(s) · {formatBytes(totalSelectedBytes)}
                                    </p>
                                )}
                            </div>
                        )}

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Limite de 2 GB por envio. Arquivos DICOM devem estar no formato
                            padrão (Part 10) e podem estar organizados em subpastas. O
                            processamento é feito em segundo plano e você pode acompanhar o
                            andamento nesta tela.
                        </p>

                        {displayedStage === 'preparing' && (
                            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                Compactando arquivos selecionados...
                            </div>
                        )}

                        {displayedStage === 'uploading' && (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                                    <span>Enviando arquivo...</span>
                                    <span className="tabular-nums">{progress}%</span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                    <div
                                        className="h-full rounded-full bg-brand-600 transition-all"
                                        style={{ width: `${progress}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {displayedStage === 'processing' && (
                            <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                Processando e importando os cortes da tomografia...
                            </div>
                        )}

                        {displayedStage === 'error' && displayedError && (
                            <div
                                role="alert"
                                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
                            >
                                {displayedError}
                            </div>
                        )}

                        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={handleCancel}
                                disabled={displayedStage === 'processing'}
                            >
                                {displayedStage === 'preparing' || displayedStage === 'uploading'
                                    ? 'Cancelar envio'
                                    : 'Fechar'}
                            </Button>
                            {displayedStage !== 'processing' && (
                                <Button
                                    type="button"
                                    onClick={() => void handleStart()}
                                    loading={
                                        displayedStage === 'preparing' ||
                                        displayedStage === 'uploading'
                                    }
                                    disabled={
                                        displayedStage === 'preparing' ||
                                        displayedStage === 'uploading' ||
                                        (mode === 'zip' ? !zipFile : selectedFiles.length === 0)
                                    }
                                >
                                    Iniciar importação
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
}

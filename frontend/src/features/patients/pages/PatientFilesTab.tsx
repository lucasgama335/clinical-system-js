import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    AlertTriangle,
    FolderOpen,
    Loader2,
    RefreshCw,
    Search,
    Upload,
    X,
} from 'lucide-react';
import { useState } from 'react';
import {
    downloadPatientFile,
    openPatientFileInNewTab,
    useDeletePatientFile,
    usePatientFiles,
} from '../api/patientFilesApi';
import { PatientFileCard } from '../components/files/PatientFileCard';
import { PatientFilePreviewModal } from '../components/files/PatientFilePreviewModal';
import { PatientFileUploadModal } from '../components/files/PatientFileUploadModal';
import {
    PatientRecordPageHeader,
    PatientRecordSectionHeading,
} from '../components/PatientRecordPageHeader';
import type { ApiPatientFile, PatientFileKind } from '../types';
import { getPatientDisplayName } from '../utils/clinical';
import {
    PATIENT_FILE_KIND_FILTER_OPTIONS,
    getPatientFileDisplayTitle,
} from '../utils/patientFiles';
import { usePatientRecordContext } from './patientRecordContext';

const PAGE_SIZE = 12;

export function PatientFilesTab() {
    const { patient } = usePatientRecordContext();
    const { can } = useMyPermissions();
    const addToast = useAppStore((s) => s.addToast);
    const canUpload = can(PERMISSIONS.PATIENT_FILES_UPLOAD);
    const canDelete = can(PERMISSIONS.PATIENT_FILES_DELETE);

    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearch = useDebounce(searchQuery.trim(), 300);
    const [kindFilter, setKindFilter] = useState<PatientFileKind | ''>('');
    const [page, setPage] = useState(1);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [previewFile, setPreviewFile] = useState<ApiPatientFile | null>(null);
    const [deletingFile, setDeletingFile] = useState<ApiPatientFile | null>(null);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [previewingId, setPreviewingId] = useState<string | null>(null);

    const listQuery = usePatientFiles(patient.id, {
        search: debouncedSearch || undefined,
        kind: kindFilter || undefined,
        page,
        limit: PAGE_SIZE,
    });
    const deleteMutation = useDeletePatientFile(patient.id);
    const patientDisplayName = getPatientDisplayName(patient);
    const files = listQuery.data?.files ?? [];
    const meta = listQuery.data?.meta;
    const hasActiveFilters = Boolean(debouncedSearch || kindFilter);

    const clearFilters = () => {
        setSearchQuery('');
        setKindFilter('');
        setPage(1);
    };

    const handleUploaded = (count: number) => {
        setUploadOpen(false);
        setPage(1);
        addToast({
            variant: 'success',
            title: count === 1 ? 'Arquivo enviado' : 'Arquivos enviados',
            description:
                count === 1
                    ? 'O arquivo foi adicionado ao prontuário.'
                    : `${count} arquivos foram adicionados ao prontuário.`,
        });
    };

    const handlePreview = async (file: ApiPatientFile) => {
        if (file.kind === 'image') {
            setPreviewFile(file);
            return;
        }
        if (file.kind !== 'pdf' || previewingId) {
            return;
        }
        setPreviewingId(file.id);
        try {
            await openPatientFileInNewTab(file);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível visualizar o arquivo',
                description: error instanceof Error ? error.message : getApiErrorMessage(error),
            });
        } finally {
            setPreviewingId(null);
        }
    };

    const handleDownload = async (file: ApiPatientFile) => {
        if (downloadingId) {
            return;
        }
        setDownloadingId(file.id);
        try {
            await downloadPatientFile(file);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível baixar o arquivo',
                description: getApiErrorMessage(error),
            });
        } finally {
            setDownloadingId(null);
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingFile) {
            return;
        }
        try {
            await deleteMutation.mutateAsync(deletingFile.id);
            addToast({
                variant: 'info',
                title: 'Arquivo excluído',
                description: `"${getPatientFileDisplayTitle(deletingFile)}" foi removido do prontuário.`,
            });
            setDeletingFile(null);
            if ((listQuery.data?.files.length ?? 0) === 1 && page > 1) {
                setPage(page - 1);
            }
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir o arquivo',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={FolderOpen}
                title="Arquivos"
                titleAdornment={
                    listQuery.isFetching && !listQuery.isLoading ? (
                        <Loader2
                            className="h-4 w-4 animate-spin text-brand-500"
                            aria-label="Atualizando arquivos"
                        />
                    ) : undefined
                }
                description={
                    <>
                        Imagens, PDFs e documentos DOCX enviados para o prontuário de{' '}
                        <strong className="font-semibold text-slate-700 dark:text-slate-200">
                            {patientDisplayName}
                        </strong>
                        .
                    </>
                }
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={listQuery.isFetching}
                            onClick={() => void listQuery.refetch()}
                            leftIcon={
                                <RefreshCw
                                    className={cn(
                                        'h-3.5 w-3.5',
                                        listQuery.isFetching && 'animate-spin',
                                    )}
                                    aria-hidden="true"
                                />
                            }
                        >
                            Atualizar
                        </Button>
                        {canUpload && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setUploadOpen(true)}
                                leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Enviar arquivos
                            </Button>
                        )}
                    </>
                }
            />

            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900/40">
                    <div className="relative min-w-0 flex-1">
                        <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(event) => {
                                setSearchQuery(event.target.value);
                                setPage(1);
                            }}
                            placeholder="Buscar por título ou nome do arquivo..."
                            aria-label="Buscar arquivos por nome"
                            className="min-h-10 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery('');
                                    setPage(1);
                                }}
                                aria-label="Limpar busca"
                                title="Limpar busca"
                                className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                            >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                    <select
                        value={kindFilter}
                        onChange={(event) => {
                            setKindFilter(event.target.value as PatientFileKind | '');
                            setPage(1);
                        }}
                        aria-label="Filtrar por tipo de arquivo"
                        className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-brand-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-48"
                    >
                        {PATIENT_FILE_KIND_FILTER_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    {hasActiveFilters && (
                        <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
                            Limpar filtros
                        </Button>
                    )}
                </div>

            {listQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando arquivos...</span>
                </div>
            ) : listQuery.isError ? (
                <EmptyState
                    icon={<AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar os arquivos"
                    description={getApiErrorMessage(listQuery.error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void listQuery.refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : files.length === 0 ? (
                hasActiveFilters ? (
                    <EmptyState
                        icon={<Search className="h-6 w-6" aria-hidden="true" />}
                        title="Nenhum arquivo encontrado"
                        description={
                            debouncedSearch
                                ? `Nenhum arquivo corresponde à busca "${debouncedSearch}" com os filtros atuais.`
                                : 'Nenhum arquivo corresponde ao tipo selecionado.'
                        }
                        action={
                            <Button variant="secondary" size="sm" onClick={clearFilters}>
                                Limpar filtros
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState
                        icon={<FolderOpen className="h-6 w-6" aria-hidden="true" />}
                        title="Nenhum arquivo enviado"
                        description={`Envie imagens, PDFs ou documentos DOCX para o prontuário de ${patientDisplayName}.`}
                        action={
                            canUpload ? (
                                <Button
                                    size="sm"
                                    onClick={() => setUploadOpen(true)}
                                    leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Enviar arquivos
                                </Button>
                            ) : undefined
                        }
                    />
                )
            ) : (
                <div className="space-y-3">
                    <PatientRecordSectionHeading
                        title="Arquivos enviados"
                        countLabel={
                            meta && meta.total > 0
                                ? `${meta.total} ${meta.total === 1 ? 'arquivo' : 'arquivos'}`
                                : undefined
                        }
                        description="Visualize, baixe ou exclua os arquivos anexados ao prontuário."
                    />
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {files.map((file) => (
                            <PatientFileCard
                                key={file.id}
                                file={file}
                                canDelete={canDelete}
                                isDownloading={downloadingId === file.id}
                                isPreviewing={previewingId === file.id}
                                onPreview={(item) => void handlePreview(item)}
                                onDownload={(item) => void handleDownload(item)}
                                onDelete={setDeletingFile}
                            />
                        ))}
                    </div>
                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            disabled={listQuery.isFetching}
                            ariaLabel="Paginação de arquivos"
                        />
                    )}
                </div>
            )}

            {canUpload && uploadOpen && (
                <PatientFileUploadModal
                    patientId={patient.id}
                    patientName={patientDisplayName}
                    onClose={() => setUploadOpen(false)}
                    onUploaded={handleUploaded}
                />
            )}

            {previewFile && (
                <PatientFilePreviewModal
                    key={previewFile.id}
                    file={previewFile}
                    downloading={downloadingId === previewFile.id}
                    onClose={() => setPreviewFile(null)}
                    onDownload={(file) => void handleDownload(file)}
                />
            )}

            <ConfirmDialog
                open={deletingFile !== null}
                onClose={() => setDeletingFile(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir arquivo?"
                description={
                    deletingFile
                        ? `Deseja remover "${getPatientFileDisplayTitle(deletingFile)}" do prontuário de ${patientDisplayName}? O arquivo será apagado e a ação será registrada na auditoria.`
                        : undefined
                }
                confirmLabel="Excluir arquivo"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}

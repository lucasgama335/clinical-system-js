import { buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { useQueryClient } from '@tanstack/react-query';
import {
    AlertTriangle,
    Eye,
    Loader2,
    Pencil,
    RefreshCw,
    ScanLine,
    Trash2,
    Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { patientKeys } from '../api/patientKeys';
import {
    isActiveTomographyImport,
    useDeletePatientTomography,
    usePatientTomographies,
    usePatientTomographyImports,
    useUpdatePatientTomographyTitle,
} from '../api/patientTomographyApi';
import { TomographyTitleModal } from '../components/tomographies/TomographyTitleModal';
import { TomographyUploadModal } from '../components/tomographies/TomographyUploadModal';
import type { PatientTomographyView } from '../types';
import { getPatientDisplayName } from '../utils/clinical';
import { usePatientRecordContext } from './patientRecordContext';

const PAGE_SIZE = 8;

function formatBytes(bytes: number): string {
    if (bytes >= 1024 * 1024 * 1024) {
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(1).replace('.', ',')} GB`;
    }
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }
    if (bytes >= 1024) {
        return `${Math.round(bytes / 1024)} KB`;
    }
    return `${bytes} B`;
}

function TomographyCard({
    tomography,
    patientId,
    canEdit,
    canDelete,
    onEdit,
    onDelete,
}: {
    tomography: PatientTomographyView;
    patientId: string;
    canEdit: boolean;
    canDelete: boolean;
    onEdit: (tomography: PatientTomographyView) => void;
    onDelete: (tomography: PatientTomographyView) => void;
}) {
    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            {tomography.title}
                        </h3>
                        {tomography.modality && (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {tomography.modality}
                            </span>
                        )}
                        {tomography.hasPatientDataMismatch && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Paciente divergente no DICOM
                            </span>
                        )}
                    </div>
                    {tomography.description && tomography.description !== tomography.title && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                            Descrição DICOM: {tomography.description}
                        </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        {tomography.studyDate
                            ? `Data do estudo: ${formatDateBr(tomography.studyDate)} · `
                            : ''}
                        {tomography.seriesCount}{' '}
                        {tomography.seriesCount === 1 ? 'série' : 'séries'} ·{' '}
                        {tomography.instanceCount}{' '}
                        {tomography.instanceCount === 1 ? 'corte' : 'cortes'} ·{' '}
                        {formatBytes(tomography.totalSizeBytes)}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        Importada em {formatDateTime(tomography.createdAt)}
                        {tomography.uploadedBy?.name ? ` por ${tomography.uploadedBy.name}` : ''}
                    </p>
                    {tomography.hasPatientDataMismatch && (
                        <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100">
                            Os metadados DICOM indicam paciente diferente do cadastro
                            {tomography.dicomPatientName ? ` (${tomography.dicomPatientName})` : ''}.
                            Confira o exame antes de utilizar clinicamente.
                        </p>
                    )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                    <Link
                        to={buildRoute('patientRecordTomography', {
                            patientId,
                            tomographyId: tomography.id,
                        })}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-400"
                    >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Visualizar
                    </Link>
                    {canEdit && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => onEdit(tomography)}
                            leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Editar título
                        </Button>
                    )}
                    {canDelete && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => onDelete(tomography)}
                            leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Excluir
                        </Button>
                    )}
                </div>
            </div>
        </article>
    );
}

export function PatientTomographiesTab() {
    const { patient } = usePatientRecordContext();
    const { can } = useMyPermissions();
    const addToast = useAppStore((s) => s.addToast);
    const queryClient = useQueryClient();
    const canUpload = can(PERMISSIONS.TOMOGRAPHIES_UPLOAD);
    const canEdit = can(PERMISSIONS.TOMOGRAPHIES_EDIT);
    const canDelete = can(PERMISSIONS.TOMOGRAPHIES_DELETE);
    const [page, setPage] = useState(1);
    const [uploadOpen, setUploadOpen] = useState(false);
    const [editing, setEditing] = useState<PatientTomographyView | null>(null);
    const [deleting, setDeleting] = useState<PatientTomographyView | null>(null);
    const previousActiveImportIds = useRef<Set<string>>(new Set());
    const initializedImportsRef = useRef(false);

    const listQuery = usePatientTomographies(patient.id, { page, limit: PAGE_SIZE });
    const importsQuery = usePatientTomographyImports(patient.id);
    const deleteMutation = useDeletePatientTomography(patient.id);
    const updateTitleMutation = useUpdatePatientTomographyTitle(patient.id);
    const patientDisplayName = getPatientDisplayName(patient);

    const imports = useMemo(() => importsQuery.data ?? [], [importsQuery.data]);
    const activeImports = useMemo(() => imports.filter(isActiveTomographyImport), [imports]);

    useEffect(() => {
        if (!importsQuery.data) return;
        const currentActiveIds = new Set(activeImports.map((item) => item.id));
        if (initializedImportsRef.current) {
            const finished = imports.filter(
                (item) =>
                    previousActiveImportIds.current.has(item.id) &&
                    !currentActiveIds.has(item.id),
            );
            if (finished.length > 0) {
                void queryClient.invalidateQueries({ queryKey: patientKeys.tomographies(patient.id) });
                void queryClient.invalidateQueries({ queryKey: patientKeys.timelines(patient.id) });
            }
        }
        previousActiveImportIds.current = currentActiveIds;
        initializedImportsRef.current = true;
    }, [activeImports, imports, importsQuery.data, patient.id, queryClient]);

    const handleSaveTitle = async (title: string) => {
        if (!editing) return;
        try {
            await updateTitleMutation.mutateAsync({ tomographyId: editing.id, title });
            addToast({
                variant: 'success',
                title: 'Título atualizado',
                description: `A tomografia agora se chama "${title}".`,
            });
            setEditing(null);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o título',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleting) return;
        try {
            await deleteMutation.mutateAsync(deleting.id);
            addToast({
                variant: 'info',
                title: 'Tomografia excluída',
                description: `${deleting.title} foi removida do prontuário.`,
            });
            setDeleting(null);
            if ((listQuery.data?.tomographies.length ?? 0) === 1 && page > 1) {
                setPage(page - 1);
            }
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a tomografia',
                description: getApiErrorMessage(error),
            });
        }
    };

    const tomographies = listQuery.data?.tomographies ?? [];
    const meta = listQuery.data?.meta;

    return (
        <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                                Tomografias
                            </h2>
                            {listQuery.isFetching && !listQuery.isLoading && (
                                <Loader2
                                    className="h-4 w-4 animate-spin text-slate-400"
                                    aria-hidden="true"
                                />
                            )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Estudos DICOM de imagem de {patientDisplayName}, com visualização 2D e
                            reconstrução MPR.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={listQuery.isFetching}
                            onClick={() => void listQuery.refetch()}
                            leftIcon={
                                <RefreshCw
                                    className={cn('h-3.5 w-3.5', listQuery.isFetching && 'animate-spin')}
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
                                Enviar tomografia
                            </Button>
                        )}
                    </div>
                </div>

                {activeImports.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900 dark:bg-sky-950/25">
                        {activeImports.map((item) => (
                            <div
                                key={item.id}
                                className="flex items-center gap-2 text-xs text-sky-900 dark:text-sky-100"
                            >
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                <span className="truncate">
                                    Processando importação: {item.title}
                                </span>
                                <span className="ml-auto font-semibold uppercase tracking-wide">
                                    {item.status === 'pending_upload'
                                        ? 'Aguardando envio'
                                        : item.status === 'queued'
                                          ? 'Na fila'
                                          : 'Processando'}
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {listQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando tomografias...</span>
                </div>
            ) : listQuery.isError ? (
                <EmptyState
                    icon={<AlertTriangle className="h-6 w-6 text-red-600 dark:text-red-400" />}
                    title="Não foi possível carregar as tomografias"
                    description={getApiErrorMessage(listQuery.error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void listQuery.refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : tomographies.length === 0 ? (
                <EmptyState
                    icon={<ScanLine className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhuma tomografia registrada"
                    description={`Envie um arquivo .zip, uma pasta ou arquivos DICOM para vincular a primeira tomografia de ${patientDisplayName}.`}
                    action={
                        canUpload ? (
                            <Button
                                size="sm"
                                onClick={() => setUploadOpen(true)}
                                leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Enviar tomografia
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="space-y-4">
                    <div className="space-y-3">
                        {tomographies.map((tomography) => (
                            <TomographyCard
                                key={tomography.id}
                                tomography={tomography}
                                patientId={patient.id}
                                canEdit={canEdit}
                                canDelete={canDelete}
                                onEdit={setEditing}
                                onDelete={setDeleting}
                            />
                        ))}
                    </div>
                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            disabled={listQuery.isFetching}
                            ariaLabel="Paginação de tomografias"
                        />
                    )}
                </div>
            )}

            {canUpload && uploadOpen && (
                <TomographyUploadModal
                    open
                    patientId={patient.id}
                    patientName={patientDisplayName}
                    onClose={() => setUploadOpen(false)}
                />
            )}

            {canEdit && editing && (
                <TomographyTitleModal
                    key={editing.id}
                    initialTitle={editing.title}
                    loading={updateTitleMutation.isPending}
                    onClose={() => setEditing(null)}
                    onSave={handleSaveTitle}
                />
            )}

            <ConfirmDialog
                open={deleting !== null}
                onClose={() => setDeleting(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir tomografia?"
                description={
                    deleting
                        ? `Deseja remover "${deleting.title}" do prontuário de ${patientDisplayName}? Todos os arquivos DICOM serão apagados e a ação será registrada na auditoria.`
                        : undefined
                }
                confirmLabel="Excluir tomografia"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}

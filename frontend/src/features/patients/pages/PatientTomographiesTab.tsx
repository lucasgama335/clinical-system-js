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
    CalendarDays,
    Clock3,
    Eye,
    HardDrive,
    Layers,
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

function getImportStatusLabel(status: string): string {
    if (status === 'pending_upload') {
        return 'Aguardando envio do arquivo';
    }
    if (status === 'queued') {
        return 'Na fila de processamento';
    }
    if (status === 'processing') {
        return 'Processando arquivos DICOM';
    }
    return 'Em processamento';
}

function TomographyMetadataItem({
    icon: Icon,
    label,
    value,
}: {
    icon: typeof CalendarDays;
    label: string;
    value: string;
}) {
    return (
        <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
            <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {label}
            </dt>
            <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {value}
            </dd>
        </div>
    );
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
    const hasDescription =
        Boolean(tomography.description) && tomography.description !== tomography.title;
    const studyDate = tomography.studyDate
        ? formatDateBr(tomography.studyDate)
        : 'Não informada';

    return (
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
            <div className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                        <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                            aria-hidden="true"
                        >
                            <ScanLine className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="break-words font-display text-base font-semibold text-slate-950 dark:text-white">
                                    {tomography.title}
                                </h3>
                                {tomography.modality && (
                                    <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                                        {tomography.modality}
                                    </span>
                                )}
                                {tomography.hasPatientDataMismatch && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30">
                                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                        Paciente divergente
                                    </span>
                                )}
                            </div>
                            {hasDescription && (
                                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    <span className="font-medium text-slate-600 dark:text-slate-300">
                                        Descrição no arquivo DICOM:
                                    </span>{' '}
                                    {tomography.description}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link
                            to={buildRoute('patientRecordTomography', {
                                patientId,
                                tomographyId: tomography.id,
                            })}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-800 dark:bg-brand-500 dark:hover:bg-brand-400"
                        >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Visualizar exame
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
                                className="hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-300"
                            >
                                Excluir
                            </Button>
                        )}
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <TomographyMetadataItem
                        icon={CalendarDays}
                        label="Data do estudo"
                        value={studyDate}
                    />
                    <TomographyMetadataItem
                        icon={Layers}
                        label="Séries DICOM"
                        value={String(tomography.seriesCount)}
                    />
                    <TomographyMetadataItem
                        icon={ScanLine}
                        label="Cortes de imagem"
                        value={String(tomography.instanceCount)}
                    />
                    <TomographyMetadataItem
                        icon={HardDrive}
                        label="Tamanho dos arquivos"
                        value={formatBytes(tomography.totalSizeBytes)}
                    />
                </dl>

                {tomography.hasPatientDataMismatch && (
                    <div
                        role="note"
                        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-100"
                    >
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300"
                            aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                            <p className="font-semibold">
                                Paciente divergente nos metadados DICOM
                            </p>
                            <p className="leading-relaxed">
                                O arquivo identifica o paciente como{' '}
                                <strong className="font-semibold">
                                    {tomography.dicomPatientName || 'não informado'}
                                </strong>
                                {tomography.dicomPatientId
                                    ? ` (ID ${tomography.dicomPatientId})`
                                    : ''}
                                , diferente do cadastro. Confira o exame antes de utilizar
                                clinicamente.
                            </p>
                        </div>
                    </div>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[11px] text-slate-500 sm:px-5 dark:border-slate-800 dark:bg-slate-950/30 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Importada em {formatDateTime(tomography.createdAt)}
                    {tomography.uploadedBy?.name
                        ? ` por ${tomography.uploadedBy.name}`
                        : ''}
                </span>
            </div>
        </article>
    );
}

function TomographyListSkeleton() {
    return (
        <div
            className="space-y-3"
            role="status"
            aria-live="polite"
            aria-label="Carregando tomografias"
        >
            {[0, 1].map((index) => (
                <div
                    key={index}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <div className="h-11 w-11 shrink-0 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                            <div className="space-y-2 pt-0.5">
                                <div className="h-4 w-48 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                                <div className="h-3 w-64 max-w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                            </div>
                        </div>
                        <div className="hidden h-9 w-32 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800 sm:block" />
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((item) => (
                            <div
                                key={item}
                                className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70"
                            />
                        ))}
                    </div>
                </div>
            ))}
            <span className="sr-only">Carregando tomografias...</span>
        </div>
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
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                        <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                            aria-hidden="true"
                        >
                            <ScanLine className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                                    Tomografias
                                </h2>
                                {meta && meta.total > 0 && (
                                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                        {meta.total} {meta.total === 1 ? 'exame' : 'exames'}
                                    </span>
                                )}
                                {listQuery.isFetching && !listQuery.isLoading && (
                                    <Loader2
                                        className="h-4 w-4 animate-spin text-slate-400"
                                        aria-hidden="true"
                                    />
                                )}
                            </div>
                            <p className="max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                Exames de imagem DICOM vinculados a {patientDisplayName}. Abra um
                                exame para visualizar em 2D, MPR e 3D.
                            </p>
                        </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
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
                                Enviar tomografia
                            </Button>
                        )}
                    </div>
                </div>

                {activeImports.length > 0 && (
                    <div
                        className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 dark:border-sky-900 dark:bg-sky-950/25"
                        aria-live="polite"
                    >
                        <div className="flex items-center gap-2 text-xs font-semibold text-sky-900 dark:text-sky-100">
                            <Loader2
                                className="h-4 w-4 animate-spin"
                                aria-hidden="true"
                            />
                            Importações em andamento
                        </div>
                        <ul className="mt-2.5 space-y-2">
                            {activeImports.map((item) => (
                                <li
                                    key={item.id}
                                    className="flex flex-col gap-1.5 rounded-lg border border-sky-200/70 bg-white/80 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-sky-900/60 dark:bg-slate-950/40"
                                >
                                    <span className="flex min-w-0 items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                                        <ScanLine
                                            className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-300"
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">{item.title}</span>
                                    </span>
                                    <span className="inline-flex w-fit items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
                                        {getImportStatusLabel(item.status)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </section>

            {listQuery.isLoading ? (
                <TomographyListSkeleton />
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
                    description={`Envie um arquivo .zip, uma pasta ou arquivos DICOM (.dcm) para adicionar o primeiro exame de ${patientDisplayName}.`}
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
                    onClose={() => setEditing(null)}
                    onSave={handleSaveTitle}
                    loading={updateTitleMutation.isPending}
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

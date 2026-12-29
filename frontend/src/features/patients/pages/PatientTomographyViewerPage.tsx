import { buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage, getApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { AlertTriangle, ArrowLeft, Loader2, Pencil, ScanLine, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router';
import {
    usePatientTomographyDetail,
    useUpdatePatientTomographyTitle,
} from '../api/patientTomographyApi';
import { TomographyTitleModal } from '../components/tomographies/TomographyTitleModal';
import { getPatientDisplayName } from '../utils/clinical';
import { usePatientRecordContext } from './patientRecordContext';

const TomographyViewer = lazy(
    () => import('../components/tomographies/TomographyViewer'),
);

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

export function PatientTomographyViewerPage() {
    const { tomographyId } = useParams<{ tomographyId: string }>();
    const { patient } = usePatientRecordContext();
    const { can } = useMyPermissions();
    const addToast = useAppStore((s) => s.addToast);
    const detailQuery = usePatientTomographyDetail(patient.id, tomographyId);
    const updateTitleMutation = useUpdatePatientTomographyTitle(patient.id);
    const [editingTitle, setEditingTitle] = useState(false);
    const canEdit = can(PERMISSIONS.TOMOGRAPHIES_EDIT);
    const backPath = buildRoute('patientRecordTomographies', { patientId: patient.id });
    const patientDisplayName = getPatientDisplayName(patient);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, []);

    const tomography = detailQuery.data;

    const handleSaveTitle = async (title: string) => {
        if (!tomographyId) return;
        try {
            await updateTitleMutation.mutateAsync({ tomographyId, title });
            addToast({
                variant: 'success',
                title: 'Título atualizado',
                description: `A tomografia agora se chama "${title}".`,
            });
            setEditingTitle(false);
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o título',
                description: getApiErrorMessage(error),
            });
        }
    };

    const status = detailQuery.isError ? getApiErrorStatus(detailQuery.error) : null;
    const subtitleParts: string[] = [patientDisplayName];
    if (tomography) {
        if (tomography.studyDate) subtitleParts.push(`Estudo: ${formatDateBr(tomography.studyDate)}`);
        subtitleParts.push(`${tomography.series.length} ${tomography.series.length === 1 ? 'série' : 'séries'}`);
        subtitleParts.push(formatBytes(tomography.totalSizeBytes));
        subtitleParts.push(`Importada em ${formatDateTime(tomography.createdAt)}`);
    }

    const content = createPortal(
        <div className="fixed inset-0 z-40 flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2.5 sm:px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                    <Link
                        to={backPath}
                        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Voltar</span>
                    </Link>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <ScanLine className="h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
                            <h1 className="truncate font-display text-sm font-bold text-white sm:text-base">
                                {tomography?.title ?? 'Visualizador DICOM'}
                            </h1>
                        </div>
                        <p className="truncate text-[11px] text-slate-400">
                            {subtitleParts.join(' · ')}
                        </p>
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {canEdit && tomography && (
                        <button
                            type="button"
                            onClick={() => setEditingTitle(true)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 cursor-pointer"
                        >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Editar título
                        </button>
                    )}
                    <Link
                        to={backPath}
                        aria-label="Fechar visualizador"
                        title="Fechar visualizador"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 text-slate-300 transition-colors hover:border-slate-500 hover:bg-slate-800 hover:text-white"
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </Link>
                </div>
            </header>

            {detailQuery.isLoading ? (
                <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando tomografia...</span>
                </div>
            ) : detailQuery.isError || !tomography ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
                    <AlertTriangle className="h-10 w-10 text-amber-400" aria-hidden="true" />
                    <div className="space-y-1">
                        <h2 className="font-display text-lg font-bold text-white">
                            {status === 404
                                ? 'Tomografia não encontrada'
                                : status === 403
                                  ? 'Acesso restrito'
                                  : 'Não foi possível carregar a tomografia'}
                        </h2>
                        <p className="max-w-md text-sm text-slate-400">
                            {getApiErrorMessage(
                                detailQuery.error,
                                'A tomografia solicitada não está disponível.',
                            )}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {status !== 404 && status !== 403 && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void detailQuery.refetch()}
                            >
                                Tentar novamente
                            </Button>
                        )}
                        <Link
                            to={backPath}
                            className="inline-flex min-h-9 items-center rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                        >
                            Voltar para Tomografias
                        </Link>
                    </div>
                </div>
            ) : (
                <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    {tomography.hasPatientDataMismatch && (
                        <div
                            role="alert"
                            className="flex shrink-0 items-start gap-2 border-b border-amber-900/60 bg-amber-950/40 px-4 py-2 text-[11px] text-amber-100 sm:text-xs"
                        >
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                            <p className="leading-relaxed">
                                <strong className="font-semibold">
                                    Metadados DICOM divergentes do cadastro:
                                </strong>{' '}
                                o arquivo identifica o paciente como{' '}
                                <span className="font-semibold">
                                    {tomography.dicomPatientName || 'não informado'}
                                </span>
                                {tomography.dicomPatientId
                                    ? ` (ID ${tomography.dicomPatientId})`
                                    : ''}
                                . Confira o exame antes de utilizar clinicamente.
                            </p>
                        </div>
                    )}
                    <div className="min-h-0 flex-1 overflow-hidden">
                        <Suspense
                            fallback={
                                <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-400">
                                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                                    <span>Carregando visualizador DICOM...</span>
                                </div>
                            }
                        >
                            <TomographyViewer
                                key={tomography.id}
                                patientId={patient.id}
                                tomography={tomography}
                            />
                        </Suspense>
                    </div>
                    {canEdit && editingTitle && (
                        <TomographyTitleModal
                            key={tomography.id}
                            initialTitle={tomography.title}
                            loading={updateTitleMutation.isPending}
                            onClose={() => setEditingTitle(false)}
                            onSave={handleSaveTitle}
                        />
                    )}
                </main>
            )}
        </div>,
        document.body,
    );

    return content;
}

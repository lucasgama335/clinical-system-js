import { useAuthenticatedAvatarSrc } from '@/features/uploads/hooks/useAuthenticatedAvatarSrc';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { Download, Eye, FileImage, FileText, FileType, Trash2 } from 'lucide-react';
import type { ApiPatientFile } from '../../types';
import {
    PATIENT_FILE_KIND_BADGE_CLASSES,
    PATIENT_FILE_KIND_LABELS,
    formatPatientFileSize,
    getPatientFileDisplayTitle,
} from '../../utils/patientFiles';

interface PatientFileCardProps {
    file: ApiPatientFile;
    canDelete: boolean;
    isDownloading: boolean;
    isPreviewing: boolean;
    onPreview: (file: ApiPatientFile) => void;
    onDownload: (file: ApiPatientFile) => void;
    onDelete: (file: ApiPatientFile) => void;
}

const KIND_ICON_CLASSES: Record<ApiPatientFile['kind'], string> = {
    image: 'text-sky-500 dark:text-sky-300',
    pdf: 'text-rose-500 dark:text-rose-300',
    docx: 'text-indigo-500 dark:text-indigo-300',
};

export function PatientFileCard({
    file,
    canDelete,
    isDownloading,
    isPreviewing,
    onPreview,
    onDownload,
    onDelete,
}: PatientFileCardProps) {
    const displayTitle = getPatientFileDisplayTitle(file);
    const thumbnailSrc = useAuthenticatedAvatarSrc(
        file.kind === 'image' ? file.contentUrl : null,
    );
    const isImage = file.kind === 'image';
    const canPreview = file.kind === 'image' || file.kind === 'pdf';
    const KindIcon = isImage ? FileImage : file.kind === 'pdf' ? FileText : FileType;

    return (
        <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex h-44 items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-950/60">
                {isImage && thumbnailSrc ? (
                    <img
                        src={thumbnailSrc}
                        alt={displayTitle}
                        loading="lazy"
                        className="h-full w-full object-contain"
                    />
                ) : (
                    <div className="flex flex-col items-center gap-2 text-slate-400 dark:text-slate-500">
                        <KindIcon
                            className={cn('h-11 w-11', KIND_ICON_CLASSES[file.kind])}
                            aria-hidden="true"
                        />
                        <span className="text-[11px] font-medium uppercase tracking-wide">
                            {PATIENT_FILE_KIND_LABELS[file.kind]}
                        </span>
                    </div>
                )}
                <span
                    className={cn(
                        'absolute left-3 top-3 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                        PATIENT_FILE_KIND_BADGE_CLASSES[file.kind],
                    )}
                >
                    {PATIENT_FILE_KIND_LABELS[file.kind]}
                </span>
            </div>

            <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="space-y-1">
                    <h3
                        className="line-clamp-2 font-display text-sm font-semibold text-slate-900 dark:text-white"
                        title={displayTitle}
                    >
                        {displayTitle}
                    </h3>
                    {file.title && file.originalFilename !== file.title && (
                        <p
                            className="truncate text-[11px] text-slate-500 dark:text-slate-400"
                            title={file.originalFilename}
                        >
                            Arquivo: {file.originalFilename}
                        </p>
                    )}
                    {file.description && (
                        <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {file.description}
                        </p>
                    )}
                </div>

                <div className="mt-auto space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <p>{formatPatientFileSize(file.sizeBytes)}</p>
                    <p>
                        Enviado em {formatDateTime(file.createdAt)}
                        {file.uploadedBy?.name ? ` por ${file.uploadedBy.name}` : ''}
                    </p>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {canPreview && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={isPreviewing}
                            disabled={isDownloading}
                            onClick={() => onPreview(file)}
                            leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Visualizar
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isDownloading}
                        disabled={isPreviewing}
                        onClick={() => onDownload(file)}
                        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Baixar
                    </Button>
                    {canDelete && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isDownloading || isPreviewing}
                            onClick={() => onDelete(file)}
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

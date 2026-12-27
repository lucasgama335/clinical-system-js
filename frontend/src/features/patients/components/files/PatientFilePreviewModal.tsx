import { useAuthenticatedAvatarSrc } from '@/features/uploads/hooks/useAuthenticatedAvatarSrc';
import { Button } from '@/shared/components/ui/Button';
import { Modal } from '@/shared/components/ui/Modal';
import { Download, Loader2 } from 'lucide-react';
import type { ApiPatientFile } from '../../types';
import { formatPatientFileSize, getPatientFileDisplayTitle } from '../../utils/patientFiles';

interface PatientFilePreviewModalProps {
    file: ApiPatientFile;
    downloading: boolean;
    onClose: () => void;
    onDownload: (file: ApiPatientFile) => void;
}

export function PatientFilePreviewModal({
    file,
    downloading,
    onClose,
    onDownload,
}: PatientFilePreviewModalProps) {
    const title = getPatientFileDisplayTitle(file);
    const imageSrc = useAuthenticatedAvatarSrc(file.contentUrl);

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

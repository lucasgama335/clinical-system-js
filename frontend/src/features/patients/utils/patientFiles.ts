import type { PatientFileKind } from '../types';

export const PATIENT_FILE_KIND_LABELS: Record<PatientFileKind, string> = {
    image: 'Imagem',
    pdf: 'PDF',
    docx: 'DOCX',
};

export const PATIENT_FILE_KIND_BADGE_CLASSES: Record<PatientFileKind, string> = {
    image:
        'bg-sky-50 text-sky-700 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/30',
    pdf: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/30',
    docx: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-200 dark:ring-indigo-500/30',
};

export const PATIENT_FILE_KIND_FILTER_OPTIONS: ReadonlyArray<{
    value: PatientFileKind | '';
    label: string;
}> = [
    { value: '', label: 'Todos os tipos' },
    { value: 'image', label: 'Imagem' },
    { value: 'pdf', label: 'PDF' },
    { value: 'docx', label: 'DOCX' },
];

export function formatPatientFileSize(bytes: number): string {
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }
    if (bytes >= 1024) {
        return `${Math.round(bytes / 1024)} KB`;
    }
    return `${bytes} B`;
}

export function getPatientFileDisplayTitle(file: {
    title: string | null;
    originalFilename: string;
}): string {
    return file.title?.trim() || file.originalFilename;
}

import type {
    ApiPatientDocument,
    DocumentSignatureSignerRole,
    DocumentSignatureSignerStatus,
    DocumentSignatureStatus,
} from '../types';

export const DOCUMENT_SIGNATURE_STATUS_LABELS: Record<DocumentSignatureStatus, string> = {
    creating: 'Criando solicitação',
    pending: 'Aguardando assinatura',
    partially_signed: 'Assinatura parcial',
    signed: 'Assinado',
    rejected: 'Assinatura recusada',
    expired: 'Solicitação expirada',
    failed: 'Falha na solicitação',
    cancelled: 'Solicitação cancelada',
};

export const DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES: Record<DocumentSignatureStatus, string> = {
    creating:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
    pending:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    partially_signed:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
    signed: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    rejected:
        'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
    expired:
        'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
    failed: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
    cancelled:
        'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
};

export const SIGNATURE_SIGNER_ROLE_LABELS: Record<DocumentSignatureSignerRole, string> = {
    patient: 'Paciente',
    guardian: 'Responsável legal',
    professional: 'Profissional',
};

export const SIGNATURE_SIGNER_STATUS_LABELS: Record<DocumentSignatureSignerStatus, string> = {
    pending: 'Aguardando',
    viewed: 'Visualizou',
    signed: 'Assinou',
    rejected: 'Recusou',
    failed: 'Falha',
};

export const SIGNATURE_SIGNER_STATUS_BADGE_CLASSES: Record<DocumentSignatureSignerStatus, string> =
    {
        pending:
            'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
        viewed: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200',
        signed: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
        rejected:
            'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
        failed: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200',
    };

export function isDocumentEligibleForSignature(document: ApiPatientDocument): boolean {
    if (document.type === 'medical_certificate') return false;
    if (document.type === 'prescription') {
        const payload = document.payload as { prescriptionKind?: string };
        return payload.prescriptionKind === 'simple';
    }
    return document.type === 'attendance_declaration' || document.type === 'companion_declaration';
}

export const BLOCKING_SIGNATURE_STATUSES: readonly DocumentSignatureStatus[] = [
    'creating',
    'pending',
    'partially_signed',
    'signed',
];

export function isSignatureActive(status: DocumentSignatureStatus | null | undefined): boolean {
    return status === 'creating' || status === 'pending' || status === 'partially_signed';
}

export function isSignatureBlockingDeletion(
    status: DocumentSignatureStatus | null | undefined,
): boolean {
    return Boolean(status && BLOCKING_SIGNATURE_STATUSES.includes(status));
}

export function formatFileSize(sizeBytes: number): string {
    if (sizeBytes >= 1024 * 1024) {
        return `${(sizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    }
    if (sizeBytes >= 1024) {
        return `${Math.round(sizeBytes / 1024)} KB`;
    }
    return `${sizeBytes} bytes`;
}

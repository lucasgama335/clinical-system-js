import type {
    ApiPatientDocument,
    AttendanceDeclarationPayload,
    CompanionDeclarationPayload,
    MedicalCertificatePayload,
    PrescriptionPayload,
} from '@/features/patients/types';
import {
    DOCUMENT_META_BY_TYPE,
    MEDICAL_CERTIFICATE_PURPOSE_LABELS,
    PRESCRIPTION_KIND_LABELS,
} from '@/features/patients/utils/patientDocuments';
import {
    DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES,
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    isSignatureBlockingDeletion,
} from '@/features/patients/utils/documentSignatures';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr, formatDateTime } from '@/shared/utils/date';
import { formatCpfDisplay } from '@/shared/utils/masks';
import {
    Building2,
    Calendar,
    Clock,
    Eye,
    FileCheck2,
    PenLine,
    Pencil,
    Pill,
    Printer,
    Trash2,
    User,
    UserCheck,
} from 'lucide-react';

interface PatientDocumentCardProps {
    document: ApiPatientDocument;
    canEdit: boolean;
    canDelete: boolean;
    canDeleteSigned?: boolean;
    canSign?: boolean;
    isPrinting?: boolean;
    disableActions?: boolean;
    onPrint: (document: ApiPatientDocument) => void;
    onEdit: (document: ApiPatientDocument) => void;
    onDelete: (document: ApiPatientDocument) => void;
    onSign?: (document: ApiPatientDocument) => void;
}

const TYPE_BADGE_CLASSES: Record<ApiPatientDocument['type'], string> = {
    medical_certificate:
        'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-200',
    prescription:
        'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200',
    attendance_declaration:
        'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/60 dark:text-violet-200',
    companion_declaration:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200',
};

function renderDocumentBody(document: ApiPatientDocument) {
    if (document.type === 'medical_certificate') {
        const payload = document.payload as MedicalCertificatePayload;
        return (
            <div className="space-y-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                        <strong className="font-semibold text-slate-800 dark:text-slate-100">
                            Finalidade:
                        </strong>{' '}
                        {MEDICAL_CERTIFICATE_PURPOSE_LABELS[payload.purpose]}
                    </span>
                    <span>
                        <strong className="font-semibold text-slate-800 dark:text-slate-100">
                            Afastamento:
                        </strong>{' '}
                        {payload.daysOff
                            ? `${payload.daysOff} ${payload.daysOff === 1 ? 'dia' : 'dias'} a partir de ${formatDateBr(payload.startDate)}`
                            : `Sem dias de afastamento (a partir de ${formatDateBr(payload.startDate)})`}
                    </span>
                    {payload.includeCid && payload.cidCode && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            CID-10: {payload.cidCode}
                        </span>
                    )}
                </div>
                {payload.observations && (
                    <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 whitespace-pre-line">
                        {payload.observations}
                    </p>
                )}
            </div>
        );
    }

    if (document.type === 'prescription') {
        const payload = document.payload as PrescriptionPayload;
        return (
            <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            payload.prescriptionKind === 'special_control'
                                ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
                        )}
                    >
                        <Pill className="h-3 w-3" aria-hidden="true" />
                        <span>{PRESCRIPTION_KIND_LABELS[payload.prescriptionKind]}</span>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                        {payload.items.length}{' '}
                        {payload.items.length === 1 ? 'medicamento' : 'medicamentos'}
                    </span>
                </div>

                <ol className="space-y-2">
                    {payload.items.map((item, index) => (
                        <li
                            key={`${item.medication}-${index}`}
                            className="rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                        >
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                    {index + 1}. {item.medication} — {item.dosage}
                                    {item.route ? ` (${item.route})` : ''}
                                </span>
                                {item.quantity && (
                                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        Qtd.: {item.quantity}
                                    </span>
                                )}
                            </div>
                            <p className="mt-1 text-slate-600 dark:text-slate-300">
                                {item.frequency} · Duração: {item.duration}
                            </p>
                            {item.instructions && (
                                <p className="mt-1 text-slate-500 dark:text-slate-400">
                                    Obs.: {item.instructions}
                                </p>
                            )}
                        </li>
                    ))}
                </ol>

                {payload.generalInstructions && (
                    <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 whitespace-pre-line">
                        <strong className="font-semibold">Orientações gerais:</strong>{' '}
                        {payload.generalInstructions}
                    </p>
                )}
            </div>
        );
    }

    if (document.type === 'attendance_declaration') {
        const payload = document.payload as AttendanceDeclarationPayload;
        return (
            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                    <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        <span>
                            Data:{' '}
                            <strong className="text-slate-900 dark:text-white">
                                {formatDateBr(payload.attendanceDate)}
                            </strong>
                        </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        <span>
                            {payload.arrivalTime} – {payload.departureTime}
                        </span>
                    </span>
                    {payload.reason && (
                        <span>
                            Motivo:{' '}
                            <strong className="text-slate-900 dark:text-white">
                                {payload.reason}
                            </strong>
                        </span>
                    )}
                </div>
                {payload.observations && (
                    <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 whitespace-pre-line">
                        {payload.observations}
                    </p>
                )}
            </div>
        );
    }

    const payload = document.payload as CompanionDeclarationPayload;
    return (
        <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>
                        Acompanhante:{' '}
                        <strong className="text-slate-900 dark:text-white">
                            {payload.companionName}
                        </strong>
                        {payload.companionRelationship ? ` (${payload.companionRelationship})` : ''}
                    </span>
                </span>
                {payload.companionCpf && (
                    <span className="font-mono tabular-nums">
                        CPF: {formatCpfDisplay(payload.companionCpf)}
                    </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>{formatDateBr(payload.attendanceDate)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>
                        {payload.arrivalTime} – {payload.departureTime}
                    </span>
                </span>
            </div>
            {payload.observations && (
                <p className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300 whitespace-pre-line">
                    {payload.observations}
                </p>
            )}
        </div>
    );
}

export function PatientDocumentCard({
    document,
    canEdit,
    canDelete,
    canDeleteSigned = false,
    canSign = false,
    isPrinting = false,
    disableActions = false,
    onPrint,
    onEdit,
    onDelete,
    onSign,
}: PatientDocumentCardProps) {
    const meta = DOCUMENT_META_BY_TYPE[document.type];
    const wasEdited = Boolean(document.updatedBy) && document.updatedAt !== document.createdAt;
    const isSigned = document.signature?.status === 'signed';
    const signatureBlocksDeletion = isSignatureBlockingDeletion(document.signature?.status);
    const deleteBlockedByPermission = signatureBlocksDeletion && !canDeleteSigned;

    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 space-y-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                TYPE_BADGE_CLASSES[document.type],
                            )}
                        >
                            <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                            <span>{meta.singularLabel}</span>
                        </span>
                        {document.signature && (
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                    DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES[
                                        document.signature.status
                                    ],
                                )}
                            >
                                {DOCUMENT_SIGNATURE_STATUS_LABELS[document.signature.status]}
                            </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                                Emitido em{' '}
                                {formatDateTime(document.issuedAt, { withSeconds: false })}
                            </span>
                        </span>
                    </div>

                    <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                        {document.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            <span>
                                {document.professional.name}
                                {document.professional.council
                                    ? ` · ${document.professional.council}`
                                    : ''}
                            </span>
                        </span>
                        {document.department?.name && (
                            <span className="inline-flex items-center gap-1.5">
                                <Building2
                                    className="h-3.5 w-3.5 text-slate-400"
                                    aria-hidden="true"
                                />
                                <span>{document.department.name}</span>
                            </span>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canSign && onSign && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={disableActions}
                            leftIcon={
                                isSigned ? (
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                    <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                                )
                            }
                            onClick={() => onSign(document)}
                        >
                            {isSigned ? 'Ver assinatura' : 'Assinar documento'}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={isPrinting}
                        disabled={disableActions}
                        leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => onPrint(document)}
                    >
                        Imprimir PDF
                    </Button>
                    {canEdit && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={disableActions}
                            leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => onEdit(document)}
                        >
                            Editar
                        </Button>
                    )}
                    {canDelete && (
                        <span
                            className="inline-flex"
                            title={
                                deleteBlockedByPermission
                                    ? 'Documento com assinatura registrada ou pendente. É necessária a permissão específica para excluir documentos assinados.'
                                    : undefined
                            }
                        >
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={disableActions || deleteBlockedByPermission}
                                leftIcon={
                                    <Trash2
                                        className="h-3.5 w-3.5 text-red-600 dark:text-red-400"
                                        aria-hidden="true"
                                    />
                                }
                                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
                                onClick={() => onDelete(document)}
                            >
                                Excluir
                            </Button>
                        </span>
                    )}
                </div>
            </div>

            {renderDocumentBody(document)}

            {signatureBlocksDeletion && (
                <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {canDeleteSigned
                        ? 'Ao excluir, o documento, a solicitação de assinatura e os arquivos assinados vinculados também serão removidos.'
                        : 'Documento com assinatura registrada ou pendente: a exclusão exige a permissão específica para excluir documentos assinados.'}
                </p>
            )}

            {wasEdited && (
                <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                    Atualizado por {document.updatedBy?.name ?? 'Profissional'} em{' '}
                    {formatDateTime(document.updatedAt, { withSeconds: false })}
                </p>
            )}
        </article>
    );
}

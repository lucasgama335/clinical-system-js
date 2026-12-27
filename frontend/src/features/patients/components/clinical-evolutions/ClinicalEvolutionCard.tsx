import type { ApiPatientClinicalEvolution } from '@/features/patients/types';
import {
    CONSULTATION_TYPE_BADGE_CLASSES,
    CONSULTATION_TYPE_LABELS,
    formatVitalSignsSummary,
} from '@/features/patients/utils/clinicalEvolutions';
import {
    DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES,
    DOCUMENT_SIGNATURE_STATUS_LABELS,
    isSignatureBlockingDeletion,
} from '@/features/patients/utils/documentSignatures';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Activity,
    AlertTriangle,
    Building2,
    ChevronDown,
    ChevronUp,
    Clock,
    Eye,
    Loader2,
    PenLine,
    Pencil,
    Printer,
    Star,
    Trash2,
    User,
} from 'lucide-react';
import { useId, useState } from 'react';

interface ClinicalEvolutionCardProps {
    evolution: ApiPatientClinicalEvolution;
    isOwn: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canDeleteSigned?: boolean;
    defaultExpanded?: boolean;
    isPreparingEdit?: boolean;
    disableEdit?: boolean;
    isPrinting?: boolean;
    disablePrint?: boolean;
    canSign?: boolean;
    onPrint: (evolution: ApiPatientClinicalEvolution) => void;
    onEdit: (evolution: ApiPatientClinicalEvolution) => void;
    onDelete: (evolution: ApiPatientClinicalEvolution) => void;
    onSign?: (evolution: ApiPatientClinicalEvolution) => void;
}

const ICON_ACTION_CLASS =
    'inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white';

function SoapSection({
    letter,
    title,
    content,
    toneClass,
}: {
    letter: 'S' | 'O' | 'A' | 'P';
    title: string;
    content: string;
    toneClass: string;
}) {
    return (
        <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/35">
            <div className="flex items-center gap-2">
                <span
                    className={cn(
                        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold',
                        toneClass,
                    )}
                    aria-hidden="true"
                >
                    {letter}
                </span>
                <h4 className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                    {title}
                </h4>
            </div>
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line wrap-break-word">
                {content}
            </p>
        </div>
    );
}

function QuickSummaryCard({
    letter,
    title,
    content,
    toneClass,
}: {
    letter: 'A' | 'P';
    title: string;
    content: string;
    toneClass: string;
}) {
    return (
        <div
            className={cn(
                'rounded-2xl border p-3.5',
                letter === 'A'
                    ? 'border-amber-200/70 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/15'
                    : 'border-emerald-200/70 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/15',
            )}
        >
            <p
                className={cn(
                    'flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em]',
                    letter === 'A'
                        ? 'text-amber-800 dark:text-amber-200'
                        : 'text-emerald-800 dark:text-emerald-200',
                )}
            >
                <span
                    className={cn(
                        'inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[9px] font-bold',
                        toneClass,
                    )}
                    aria-hidden="true"
                >
                    {letter}
                </span>
                {title}
            </p>
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {content}
            </p>
        </div>
    );
}

export function ClinicalEvolutionCard({
    evolution,
    isOwn,
    canEdit,
    canDelete,
    canDeleteSigned = false,
    defaultExpanded = false,
    isPreparingEdit = false,
    disableEdit = false,
    isPrinting = false,
    disablePrint = false,
    canSign = false,
    onPrint,
    onEdit,
    onDelete,
    onSign,
}: ClinicalEvolutionCardProps) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const soapPanelId = useId();
    const occurredLabel = formatDateTime(evolution.occurredAt);
    const vitalItems = formatVitalSignsSummary(evolution.vitalSigns);
    const wasEdited = Boolean(evolution.updatedBy) && evolution.updatedAt !== evolution.createdAt;
    const isSigned = evolution.signature?.status === 'signed';
    const signatureBlocksDeletion = isSignatureBlockingDeletion(evolution.signature?.status);
    const deleteBlockedByPermission = signatureBlocksDeletion && !canDeleteSigned;
    const sortedDiagnoses = [...evolution.diagnoses].sort(
        (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
    );

    return (
        <article className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900">
            <div className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span
                                className={cn(
                                    'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                    CONSULTATION_TYPE_BADGE_CLASSES[evolution.consultationType],
                                )}
                            >
                                {CONSULTATION_TYPE_LABELS[evolution.consultationType]}
                            </span>
                            {evolution.department && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{evolution.department.name}</span>
                                </span>
                            )}
                            {isOwn && (
                                <span className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50/70 px-2.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:border-brand-700/60 dark:bg-brand-500/15 dark:text-brand-300">
                                    Sua evolução
                                </span>
                            )}
                            {evolution.signature && (
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap',
                                        DOCUMENT_SIGNATURE_STATUS_BADGE_CLASSES[
                                            evolution.signature.status
                                        ],
                                    )}
                                >
                                    {DOCUMENT_SIGNATURE_STATUS_LABELS[evolution.signature.status]}
                                </span>
                            )}
                        </div>
                        <h3 className="font-display text-base font-semibold leading-snug text-slate-900 dark:text-white sm:text-[17px] wrap-break-word">
                            {evolution.chiefComplaint ||
                                `Evolução — ${CONSULTATION_TYPE_LABELS[evolution.consultationType]}`}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <time dateTime={evolution.occurredAt}>{occurredLabel}</time>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{evolution.author?.name ?? 'Profissional da equipe'}</span>
                            </span>
                        </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-start">
                        {canSign && onSign && (
                            <button
                                type="button"
                                disabled={isPrinting}
                                onClick={() => onSign(evolution)}
                                aria-label={
                                    isSigned
                                        ? `Ver assinatura da evolução de ${occurredLabel}`
                                        : `Assinar documento da evolução de ${occurredLabel}`
                                }
                                title={isSigned ? 'Ver assinatura' : 'Assinar documento'}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50/70 px-2.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-700/60 dark:bg-brand-500/15 dark:text-brand-300 dark:hover:bg-brand-500/20 cursor-pointer"
                            >
                                {isSigned ? (
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                    <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                {isSigned ? 'Ver assinatura' : 'Assinar'}
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={disablePrint}
                            onClick={() => onPrint(evolution)}
                            aria-label={`Imprimir evolução de ${occurredLabel}`}
                            title="Imprimir evolução"
                            className={ICON_ACTION_CLASS}
                        >
                            {isPrinting ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <Printer className="h-4 w-4" aria-hidden="true" />
                            )}
                        </button>
                        {canEdit && (
                            <button
                                type="button"
                                disabled={disableEdit}
                                onClick={() => onEdit(evolution)}
                                aria-label={`Editar evolução de ${occurredLabel}`}
                                title="Editar evolução"
                                className={ICON_ACTION_CLASS}
                            >
                                {isPreparingEdit ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Pencil className="h-4 w-4" aria-hidden="true" />
                                )}
                            </button>
                        )}
                        {canDelete && (
                            <span
                                className="inline-flex"
                                title={
                                    deleteBlockedByPermission
                                        ? 'Evolução com assinatura registrada ou pendente. É necessária a permissão específica para excluir documentos assinados.'
                                        : 'Excluir evolução'
                                }
                            >
                                <button
                                    type="button"
                                    disabled={deleteBlockedByPermission}
                                    onClick={() => onDelete(evolution)}
                                    aria-label={`Excluir evolução de ${occurredLabel}`}
                                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-transparent text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-transparent disabled:hover:bg-transparent disabled:hover:text-slate-400 dark:text-slate-500 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300 dark:disabled:hover:text-slate-500"
                                >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </span>
                        )}
                        <Button
                            type="button"
                            variant={expanded ? 'ghost' : 'secondary'}
                            size="sm"
                            aria-expanded={expanded}
                            aria-controls={soapPanelId}
                            onClick={() => setExpanded((prev) => !prev)}
                            className="rounded-xl"
                            rightIcon={
                                expanded ? (
                                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                )
                            }
                        >
                            {expanded ? 'Recolher' : 'Ler SOAP'}
                        </Button>
                    </div>
                </div>

                {sortedDiagnoses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        {sortedDiagnoses.map((diagnosis) => (
                            <span
                                key={diagnosis.code}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs',
                                    diagnosis.isPrimary
                                        ? 'border-brand-300 bg-brand-50/80 text-brand-900 dark:border-brand-700/70 dark:bg-brand-500/20 dark:text-brand-100'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200',
                                )}
                            >
                                {diagnosis.isPrimary && (
                                    <Star
                                        role="img"
                                        className="h-3 w-3 shrink-0 fill-current text-brand-600 dark:text-brand-300"
                                        aria-label="Diagnóstico principal"
                                    />
                                )}
                                <code className="font-mono font-semibold">{diagnosis.code}</code>
                                <span className="max-w-64 truncate">{diagnosis.description}</span>
                            </span>
                        ))}
                    </div>
                )}

                {vitalItems.length > 0 && (
                    <div
                        aria-label="Sinais vitais registrados"
                        className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                            <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Sinais vitais</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {vitalItems.map((item) => (
                                <span
                                    key={item.key}
                                    title={
                                        item.abnormal
                                            ? 'Valor fora da faixa de referência'
                                            : undefined
                                    }
                                    className={cn(
                                        'inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px] tabular-nums',
                                        item.abnormal
                                            ? 'border border-rose-300/80 bg-rose-100/90 font-semibold text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/70 dark:text-rose-200'
                                            : 'border border-slate-200/80 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300',
                                    )}
                                >
                                    {item.abnormal && (
                                        <AlertTriangle
                                            className="h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span className="font-sans font-semibold opacity-75">
                                        {item.label}:
                                    </span>
                                    <span>{item.value}</span>
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {!expanded && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                        <QuickSummaryCard
                            letter="A"
                            title="Avaliação / Hipóteses"
                            content={evolution.assessment}
                            toneClass="bg-amber-500 text-white dark:bg-amber-500"
                        />
                        <QuickSummaryCard
                            letter="P"
                            title="Plano / Conduta"
                            content={evolution.plan}
                            toneClass="bg-emerald-500 text-white dark:bg-emerald-500"
                        />
                    </div>
                )}

                {expanded && (
                    <div id={soapPanelId} className="grid grid-cols-1 gap-3 pt-1 lg:grid-cols-2">
                        <SoapSection
                            letter="S"
                            title="Subjetivo"
                            content={evolution.subjective}
                            toneClass="bg-brand-100 text-brand-800 dark:bg-brand-500/25 dark:text-brand-200"
                        />
                        {evolution.objective ? (
                            <SoapSection
                                letter="O"
                                title="Objetivo / Exame físico"
                                content={evolution.objective}
                                toneClass="bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-200"
                            />
                        ) : (
                            <div className="flex items-center rounded-2xl border border-dashed border-slate-200 px-4 py-3.5 text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
                                Objetivo / Exame físico não preenchido neste atendimento.
                            </div>
                        )}
                        <SoapSection
                            letter="A"
                            title="Avaliação / Hipóteses"
                            content={evolution.assessment}
                            toneClass="bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-200"
                        />
                        <SoapSection
                            letter="P"
                            title="Plano / Conduta"
                            content={evolution.plan}
                            toneClass="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200"
                        />
                    </div>
                )}

                {signatureBlocksDeletion && (
                    <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-200">
                        {canDeleteSigned
                            ? 'Ao excluir, a evolução, a solicitação de assinatura e os arquivos assinados vinculados também serão removidos.'
                            : 'Evolução com assinatura registrada ou pendente: a exclusão exige a permissão específica para excluir documentos assinados.'}
                    </p>
                )}
            </div>

            {wasEdited && (
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] text-slate-500 sm:px-5 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
                    <span>
                        Última edição por{' '}
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                            {evolution.updatedBy?.name ?? 'Profissional da equipe'}
                        </strong>
                    </span>
                    <span className="font-mono tabular-nums">
                        Atualizada em {formatDateTime(evolution.updatedAt)}
                    </span>
                </footer>
            )}
        </article>
    );
}

import type { ApiPatientClinicalEvolution } from '@/features/patients/types';
import {
    CONSULTATION_TYPE_BADGE_CLASSES,
    CONSULTATION_TYPE_LABELS,
    formatVitalSignsSummary,
} from '@/features/patients/utils/clinicalEvolutions';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Activity,
    Building2,
    ChevronDown,
    ChevronUp,
    Clock,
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
    defaultExpanded?: boolean;
    isPreparingEdit?: boolean;
    disableEdit?: boolean;
    isPrinting?: boolean;
    disablePrint?: boolean;
    onPrint: (evolution: ApiPatientClinicalEvolution) => void;
    onEdit: (evolution: ApiPatientClinicalEvolution) => void;
    onDelete: (evolution: ApiPatientClinicalEvolution) => void;
}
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
        <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="flex items-center gap-2">
                <span
                    className={cn(
                        'inline-flex h-5 w-5 items-center justify-center rounded-md font-mono text-[11px] font-bold shrink-0',
                        toneClass,
                    )}
                    aria-hidden="true"
                >
                    {letter}
                </span>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {title}
                </h4>
            </div>
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line wrap-break-word">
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
    defaultExpanded = false,
    isPreparingEdit = false,
    disableEdit = false,
    isPrinting = false,
    disablePrint = false,
    onPrint,
    onEdit,
    onDelete,
}: ClinicalEvolutionCardProps) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const soapPanelId = useId();
    const occurredLabel = formatDateTime(evolution.occurredAt);
    const vitalItems = formatVitalSignsSummary(evolution.vitalSigns);
    const wasEdited = Boolean(evolution.updatedBy) && evolution.updatedAt !== evolution.createdAt;
    const sortedDiagnoses = [...evolution.diagnoses].sort(
        (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
    );
    return (
        <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className={cn(
                                    'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                    CONSULTATION_TYPE_BADGE_CLASSES[evolution.consultationType],
                                )}
                            >
                                {CONSULTATION_TYPE_LABELS[evolution.consultationType]}
                            </span>
                            {evolution.department && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{evolution.department.name}</span>
                                </span>
                            )}
                            {isOwn && (
                                <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50/70 px-2 py-0.5 text-[10px] font-semibold text-brand-700 dark:border-brand-700/60 dark:bg-brand-500/15 dark:text-brand-300">
                                    Sua evolução
                                </span>
                            )}
                        </div>
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white wrap-break-word">
                            {evolution.chiefComplaint ||
                                `Evolução — ${CONSULTATION_TYPE_LABELS[evolution.consultationType]}`}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <time dateTime={evolution.occurredAt}>{occurredLabel}</time>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{evolution.author?.name ?? 'Profissional da equipe'}</span>
                            </span>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5 self-start shrink-0">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={disablePrint}
                            loading={isPrinting}
                            onClick={() => onPrint(evolution)}
                            aria-label={`Imprimir evolução de ${occurredLabel}`}
                            leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            <span className="hidden sm:inline">Imprimir</span>
                        </Button>
                        {canEdit && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={disableEdit}
                                loading={isPreparingEdit}
                                onClick={() => onEdit(evolution)}
                                aria-label={`Editar evolução de ${occurredLabel}`}
                                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                <span className="hidden sm:inline">Editar</span>
                            </Button>
                        )}
                        {canDelete && (
                            <button
                                type="button"
                                onClick={() => onDelete(evolution)}
                                aria-label={`Excluir evolução de ${occurredLabel}`}
                                className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-transparent text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                            >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-expanded={expanded}
                            aria-controls={soapPanelId}
                            onClick={() => setExpanded((prev) => !prev)}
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
                                    'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs',
                                    diagnosis.isPrimary
                                        ? 'border-brand-300 bg-brand-50/80 text-brand-900 dark:border-brand-700/70 dark:bg-brand-500/20 dark:text-brand-100'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200',
                                )}
                            >
                                {diagnosis.isPrimary && (
                                    <Star
                                        role="img"
                                        className="h-3 w-3 fill-current text-brand-600 dark:text-brand-300 shrink-0"
                                        aria-label="Diagnóstico principal"
                                    />
                                )}
                                <code className="font-mono font-semibold">{diagnosis.code}</code>
                                <span className="truncate max-w-64">{diagnosis.description}</span>
                            </span>
                        ))}
                    </div>
                )}
                {vitalItems.length > 0 && (
                    <div
                        aria-label="Sinais vitais registrados"
                        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/50"
                    >
                        <Activity
                            className="h-3.5 w-3.5 text-slate-400 mr-0.5 shrink-0"
                            aria-hidden="true"
                        />
                        {vitalItems.map((item) => (
                            <span
                                key={item.key}
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums',
                                    item.abnormal
                                        ? 'bg-rose-100/90 font-semibold text-rose-900 dark:bg-rose-950/70 dark:text-rose-200'
                                        : 'bg-white text-slate-700 border border-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700/80',
                                )}
                            >
                                <span className="font-sans font-semibold opacity-75">
                                    {item.label}:
                                </span>
                                <span>{item.value}</span>
                            </span>
                        ))}
                    </div>
                )}
                {!expanded && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                        <strong className="font-semibold text-slate-800 dark:text-slate-100">
                            Avaliação:{' '}
                        </strong>
                        {evolution.assessment}
                    </p>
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
                            <div className="flex items-center rounded-xl border border-dashed border-slate-200 px-3.5 py-3 text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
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
            </div>
            {wasEdited && (
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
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

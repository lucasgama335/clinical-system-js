import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    CalendarCheck2,
    CalendarDays,
    FlaskConical,
    GripVertical,
    Stethoscope,
    Wallet,
} from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { DENTAL_FOLLOWUP_STAGES } from '../constants';
import type { DentalFollowupStage, DentalFollowupSummary } from '../types';
import { formatFollowUpDate } from '../utils';

interface FollowUpBoardProps {
    cases: readonly DentalFollowupSummary[];
    canManage: boolean;
    movingCaseId?: string | null;
    onMoveCase: (caseId: string, stage: DentalFollowupStage) => void;
    onOpenCase: (caseId: string) => void;
}

function buildToothSummary(item: DentalFollowupSummary): string | null {
    const parts: string[] = [];
    if (item.toothCodes.length > 0) {
        parts.push(`Dente${item.toothCodes.length > 1 ? 's' : ''}: ${item.toothCodes.join(', ')}`);
    }
    if (item.regions.length > 0) {
        parts.push(`Regiões: ${item.regions.join(', ')}`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
}

function FollowUpCard({
    item,
    canManage,
    dragging,
    onDragStart,
    onDragEnd,
    onOpen,
}: {
    item: DentalFollowupSummary;
    canManage: boolean;
    dragging: boolean;
    onDragStart: () => void;
    onDragEnd: () => void;
    onOpen: () => void;
}) {
    const locationSummary = buildToothSummary(item);
    return (
        <article
            draggable={canManage}
            onDragStart={(event) => {
                if (!canManage) return;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', item.id);
                onDragStart();
            }}
            onDragEnd={onDragEnd}
            onClick={onOpen}
            onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpen();
                }
            }}
            role="button"
            tabIndex={0}
            aria-label={`Abrir serviço de ${item.patientName}: ${item.serviceName}`}
            className={cn(
                'group cursor-pointer rounded-xl border border-l-4 border-slate-200 bg-white p-3.5 text-left shadow-xs transition-all hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-500/60',
                canManage && 'active:cursor-grabbing',
                dragging && 'opacity-50',
            )}
            style={item.color ? { borderLeftColor: item.color } : undefined}
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {item.patientName}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                        {item.serviceName}
                    </p>
                </div>
                {canManage && (
                    <GripVertical
                        className="mt-0.5 h-4 w-4 shrink-0 text-slate-300 opacity-60 transition-opacity group-hover:opacity-100 dark:text-slate-600"
                        aria-hidden="true"
                    />
                )}
            </div>

            <div className="mt-2 space-y-1.5">
                <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    <Stethoscope className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.professionalName}</span>
                </p>
                {item.label && (
                    <span
                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                            color: item.label.color,
                            borderColor: `${item.label.color}55`,
                            backgroundColor: `${item.label.color}14`,
                        }}
                    >
                        <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.label.color }}
                            aria-hidden="true"
                        />
                        <span className="truncate">{item.label.name}</span>
                    </span>
                )}
                {item.laboratory && (
                    <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.laboratory.name}</span>
                    </p>
                )}
                {(item.sentDate || item.deliveryDueDate) && (
                    <p
                        className={cn(
                            'flex items-center gap-1.5 truncate text-[11px] leading-snug',
                            item.isOverdue
                                ? 'font-semibold text-red-700 dark:text-red-300'
                                : 'text-slate-500 dark:text-slate-400',
                        )}
                        title={[
                            item.sentDate ? `Envio: ${formatFollowUpDate(item.sentDate)}` : null,
                            item.deliveryDueDate
                                ? `Entrega: ${formatFollowUpDate(item.deliveryDueDate)}`
                                : null,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    >
                        <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                            {[
                                item.sentDate
                                    ? `Envio: ${formatFollowUpDate(item.sentDate)}`
                                    : null,
                                item.deliveryDueDate
                                    ? `Entrega: ${formatFollowUpDate(item.deliveryDueDate)}`
                                    : null,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                    </p>
                )}
                {item.isOverdue && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200/70 dark:bg-red-500/15 dark:text-red-200 dark:ring-red-500/30">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Em atraso
                    </span>
                )}
                {locationSummary && (
                    <p
                        className="line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400"
                        title={locationSummary}
                    >
                        {locationSummary}
                    </p>
                )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="flex items-center gap-2">
                    {item.hasAppointment && (
                        <span
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"
                            title="Consulta agendada"
                        >
                            <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Agendado</span>
                        </span>
                    )}
                    {item.hasFinancialOrder && (
                        <span
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"
                            title="Registro financeiro criado"
                        >
                            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Financeiro</span>
                        </span>
                    )}
                </div>
                <span className="shrink-0">{formatDateTime(item.updatedAt)}</span>
            </div>
        </article>
    );
}

export function FollowUpBoard({
    cases,
    canManage,
    movingCaseId = null,
    onMoveCase,
    onOpenCase,
}: FollowUpBoardProps) {
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dragOverStage, setDragOverStage] = useState<DentalFollowupStage | null>(null);

    const handleDrop = (stage: DentalFollowupStage, event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const caseId = event.dataTransfer.getData('text/plain') || draggingId;
        setDragOverStage(null);
        setDraggingId(null);
        if (!caseId) return;
        const target = cases.find((item) => item.id === caseId);
        if (target && target.stage === stage) return;
        onMoveCase(caseId, stage);
    };

    return (
        <div className="-mx-1 overflow-x-auto px-1 pb-4">
            <div className="flex min-h-screen min-w-max items-stretch gap-4 xl:min-w-0">
                {DENTAL_FOLLOWUP_STAGES.map((column) => {
                    const columnCases = cases.filter((item) => item.stage === column.stage);
                    const isDragOver = dragOverStage === column.stage;
                    return (
                        <section
                            key={column.stage}
                            aria-label={`Etapa ${column.label}`}
                            onDragOver={(event) => {
                                if (!canManage || !draggingId) return;
                                event.preventDefault();
                                event.dataTransfer.dropEffect = 'move';
                                if (dragOverStage !== column.stage) {
                                    setDragOverStage(column.stage);
                                }
                            }}
                            onDragLeave={(event) => {
                                if (
                                    !event.currentTarget.contains(
                                        event.relatedTarget as Node | null,
                                    )
                                ) {
                                    setDragOverStage((current) =>
                                        current === column.stage ? null : current,
                                    );
                                }
                            }}
                            onDrop={(event) => handleDrop(column.stage, event)}
                            className={cn(
                                'flex w-[292px] shrink-0 flex-col rounded-2xl border p-3 transition-colors xl:w-auto xl:min-w-0 xl:flex-1',
                                column.columnClass,
                                isDragOver && 'border-brand-500 ring-2 ring-brand-500/30',
                            )}
                        >
                            <header className="mb-3 flex items-start justify-between gap-2 px-1">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className={cn(
                                                'h-2.5 w-2.5 shrink-0 rounded-full',
                                                column.dotClass,
                                            )}
                                            aria-hidden="true"
                                        />
                                        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                            {column.label}
                                        </h2>
                                        <span
                                            className={cn(
                                                'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold ring-1',
                                                column.badgeClass,
                                            )}
                                        >
                                            {columnCases.length}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                        {column.description}
                                    </p>
                                </div>
                            </header>

                            <div className="flex min-h-24 flex-1 flex-col gap-2.5">
                                {columnCases.length === 0 ? (
                                    <div
                                        className={cn(
                                            'flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500 transition-colors dark:border-slate-700 dark:text-slate-400',
                                            isDragOver &&
                                                'border-brand-500 bg-brand-50/60 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200',
                                        )}
                                    >
                                        {isDragOver
                                            ? `Soltar em ${column.label}`
                                            : 'Nenhum serviço nesta etapa'}
                                    </div>
                                ) : (
                                    columnCases.map((item) => (
                                        <FollowUpCard
                                            key={item.id}
                                            item={item}
                                            canManage={canManage && movingCaseId !== item.id}
                                            dragging={
                                                draggingId === item.id || movingCaseId === item.id
                                            }
                                            onDragStart={() => setDraggingId(item.id)}
                                            onDragEnd={() => {
                                                setDraggingId(null);
                                                setDragOverStage(null);
                                            }}
                                            onOpen={() => onOpenCase(item.id)}
                                        />
                                    ))
                                )}
                            </div>
                        </section>
                    );
                })}
            </div>
        </div>
    );
}

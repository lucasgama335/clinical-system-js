import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import { formatCentsToBRL } from '@/features/financial/utils/money';
import { CalendarPlus, CheckCircle2, CirclePlus, FlaskConical, Pencil, Wallet } from 'lucide-react';
import { DENTAL_STAGE_BY_ID } from '../constants';
import type { DentalFollowupHistory } from '../types';

const ACTION_META: Record<
    DentalFollowupHistory['action'],
    { label: string; icon: typeof CirclePlus; iconClass: string }
> = {
    created: {
        label: 'Serviço criado',
        icon: CirclePlus,
        iconClass: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200',
    },
    stage_changed: {
        label: 'Etapa alterada',
        icon: CheckCircle2,
        iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200',
    },
    details_updated: {
        label: 'Detalhes atualizados',
        icon: Pencil,
        iconClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
    appointment_linked: {
        label: 'Consulta agendada',
        icon: CalendarPlus,
        iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200',
    },
    financial_order_linked: {
        label: 'Registro financeiro criado',
        icon: Wallet,
        iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200',
    },
};

function formatValue(value: string | null): string {
    return value && value.trim().length > 0 ? value : 'Sem valor';
}

function HistoryDetails({ entry }: { entry: DentalFollowupHistory }) {
    if (entry.action === 'stage_changed' && entry.fromStage && entry.toStage) {
        const changes = entry.metadata.changes ?? [];
        return (
            <div className="mt-1.5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1',
                            DENTAL_STAGE_BY_ID[entry.fromStage].badgeClass,
                        )}
                    >
                        {DENTAL_STAGE_BY_ID[entry.fromStage].label}
                    </span>
                    <span className="text-slate-400">→</span>
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1',
                            DENTAL_STAGE_BY_ID[entry.toStage].badgeClass,
                        )}
                    >
                        {DENTAL_STAGE_BY_ID[entry.toStage].label}
                    </span>
                </div>
                {changes.length > 0 && (
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {changes.map((change, index) => (
                            <li key={`${change.field}-${index}`} className="break-words">
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                    {change.label}:
                                </span>{' '}
                                {formatValue(change.from)} → {formatValue(change.to)}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        );
    }

    if (entry.action === 'appointment_linked' && entry.metadata.appointment) {
        const appointment = entry.metadata.appointment;
        return (
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {appointment.startsAt ? formatDateTime(appointment.startsAt) : 'Horário agendado'}
                {appointment.professionalName ? ` · ${appointment.professionalName}` : ''}
                {appointment.status ? ` · situação: ${appointment.status}` : ''}
            </p>
        );
    }

    if (entry.action === 'financial_order_linked' && entry.metadata.financialOrder) {
        const order = entry.metadata.financialOrder;
        return (
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {order.status ? `Situação: ${order.status}` : 'Comanda financeira vinculada'}
                {typeof order.totalCents === 'number'
                    ? ` · total ${formatCentsToBRL(order.totalCents)}`
                    : ''}
            </p>
        );
    }

    if (entry.action === 'created') {
        return (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Criado na etapa Pré-laboratório.
            </p>
        );
    }

    const changes = entry.metadata.changes ?? [];
    if (changes.length === 0) {
        return null;
    }
    return (
        <ul className="mt-1.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
            {changes.map((change, index) => (
                <li key={`${change.field}-${index}`} className="break-words">
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                        {change.label}:
                    </span>{' '}
                    {formatValue(change.from)} → {formatValue(change.to)}
                </li>
            ))}
        </ul>
    );
}

interface FollowUpHistorySectionProps {
    history: readonly DentalFollowupHistory[];
}

export function FollowUpHistorySection({ history }: FollowUpHistorySectionProps) {
    if (history.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-900">
                <FlaskConical className="h-6 w-6 text-slate-400" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Nenhuma operação registrada
                </p>
            </div>
        );
    }

    return (
        <ol className="space-y-3">
            {history.map((entry) => {
                const meta = ACTION_META[entry.action];
                const Icon = meta.icon;
                return (
                    <li
                        key={entry.id}
                        className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                        <span
                            className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                                meta.iconClass,
                            )}
                            aria-hidden="true"
                        >
                            <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                    {meta.label}
                                </p>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {formatDateTime(entry.createdAt)}
                                </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Por {entry.actorName}
                            </p>
                            <HistoryDetails entry={entry} />
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

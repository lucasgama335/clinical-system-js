import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    Calendar,
    CalendarDays,
    ChevronDown,
    Clock,
    FileText,
    Loader2,
    Lock,
    MessageCircle,
    RefreshCw,
    ShieldAlert,
    Stethoscope,
    UserCheck,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    PATIENT_TIMELINE_DEFAULT_LIMIT,
    usePatientTimelineInfinite,
} from '@/features/patients/api/patientTimelineApi';
import {
    PatientRecordPageHeader,
    PatientRecordSectionHeading,
} from '../components/PatientRecordPageHeader';
import type { ApiPatientTimelineEvent, PatientTimelineCategory } from '../types';
import { usePatientRecordContext } from './patientRecordContext';

type TimelineCategoryFilter = 'all' | PatientTimelineCategory;

const CATEGORY_META: Record<
    PatientTimelineCategory,
    { label: string; icon: typeof Clock; markerClass: string; badgeClass: string }
> = {
    registration: {
        label: 'Cadastro',
        icon: UserCheck,
        markerClass: 'bg-brand-600 text-white dark:bg-brand-500',
        badgeClass:
            'bg-brand-50 text-brand-700 ring-brand-200/70 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30',
    },
    appointment: {
        label: 'Agendamentos',
        icon: Calendar,
        markerClass: 'bg-sky-500 text-white dark:bg-sky-600',
        badgeClass:
            'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    },
    clinical: {
        label: 'Clínico',
        icon: Stethoscope,
        markerClass: 'bg-emerald-500 text-white dark:bg-emerald-600',
        badgeClass:
            'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30',
    },
    document: {
        label: 'Documentos',
        icon: FileText,
        markerClass: 'bg-amber-500 text-white dark:bg-amber-600',
        badgeClass:
            'bg-amber-50 text-amber-700 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    },
    financial: {
        label: 'Financeiro',
        icon: Wallet,
        markerClass: 'bg-slate-600 text-white dark:bg-slate-500',
        badgeClass:
            'bg-slate-100 text-slate-700 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    },
    communication: {
        label: 'Comunicações',
        icon: MessageCircle,
        markerClass: 'bg-teal-500 text-white dark:bg-teal-600',
        badgeClass:
            'bg-teal-50 text-teal-700 ring-teal-200/70 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-500/30',
    },
};

interface TimelineDayGroup {
    key: string;
    label: string;
    events: ApiPatientTimelineEvent[];
}

function parseTimelineDate(iso: string): Date | null {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getTimelineDayKey(iso: string): string {
    const parsed = parseTimelineDate(iso);
    if (!parsed) return 'invalid';
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

function getTimelineDayLabel(iso: string): string {
    const parsed = parseTimelineDate(iso);
    if (!parsed) return 'Data não informada';
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const formatted = parsed.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
    if (isSameCalendarDay(parsed, today)) return `Hoje · ${formatted}`;
    if (isSameCalendarDay(parsed, yesterday)) return `Ontem · ${formatted}`;
    return formatted;
}

function formatEventTime(iso: string): string {
    const parsed = parseTimelineDate(iso);
    if (!parsed) return '—';
    return parsed.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
    });
}

function groupTimelineEvents(events: readonly ApiPatientTimelineEvent[]): TimelineDayGroup[] {
    const groups: TimelineDayGroup[] = [];
    const groupByKey = new Map<string, TimelineDayGroup>();
    for (const event of events) {
        const key = getTimelineDayKey(event.occurredAt);
        let group = groupByKey.get(key);
        if (!group) {
            group = {
                key,
                label: getTimelineDayLabel(event.occurredAt),
                events: [],
            };
            groupByKey.set(key, group);
            groups.push(group);
        }
        group.events.push(event);
    }
    return groups;
}

export function PatientTimelineTab() {
    const { patient, canViewClinical, canViewEvolutions } = usePatientRecordContext();
    const [categoryFilter, setCategoryFilter] = useState<TimelineCategoryFilter>('all');
    const categoryParam = categoryFilter === 'all' ? undefined : categoryFilter;
    const {
        data,
        isLoading,
        isFetching,
        isFetchingNextPage,
        hasNextPage,
        fetchNextPage,
        isError,
        error,
        refetch,
    } = usePatientTimelineInfinite(patient.id, {
        limit: PATIENT_TIMELINE_DEFAULT_LIMIT,
        category: categoryParam,
    });

    const pages = data?.pages;
    const canSeeClinicalTimeline =
        canViewClinical || canViewEvolutions || Boolean(pages?.[0]?.meta.canViewClinical);

    const events = useMemo(() => {
        const seen = new Set<string>();
        const merged: ApiPatientTimelineEvent[] = [];
        for (const page of pages ?? []) {
            for (const item of page.events) {
                if (!seen.has(item.id)) {
                    seen.add(item.id);
                    merged.push(item);
                }
            }
        }
        return merged;
    }, [pages]);

    const groupedEvents = useMemo(() => groupTimelineEvents(events), [events]);

    const filterTabs = useMemo(() => {
        const base: { id: TimelineCategoryFilter; label: string }[] = [
            { id: 'all', label: 'Todas' },
            { id: 'registration', label: CATEGORY_META.registration.label },
            { id: 'appointment', label: CATEGORY_META.appointment.label },
        ];
        if (canSeeClinicalTimeline) {
            base.push({ id: 'clinical', label: CATEGORY_META.clinical.label });
        }
        base.push(
            { id: 'document', label: CATEGORY_META.document.label },
            { id: 'financial', label: CATEGORY_META.financial.label },
            { id: 'communication', label: CATEGORY_META.communication.label },
        );
        return base;
    }, [canSeeClinicalTimeline]);

    return (
        <div className="space-y-6">
            <PatientRecordPageHeader
                icon={Clock}
                title="Timeline"
                description="Acompanhe cadastro, agendamentos, documentos, financeiro e comunicações do paciente em ordem cronológica."
                actions={
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={isFetching && !isLoading && !isFetchingNextPage}
                        onClick={() => void refetch()}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                        Atualizar
                    </Button>
                }
            />
            <div
                role="group"
                aria-label="Filtrar timeline por categoria"
                className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800"
            >
                {filterTabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        aria-pressed={categoryFilter === tab.id}
                        onClick={() => setCategoryFilter(tab.id)}
                        className={cn(
                            'min-h-9.5 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0',
                            categoryFilter === tab.id
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                        )}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>
            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando histórico do paciente...</span>
                </div>
            ) : isError && events.length === 0 ? (
                <EmptyState
                    icon={
                        <ShieldAlert
                            className="h-6 w-6 text-red-600 dark:text-red-400"
                            aria-hidden="true"
                        />
                    }
                    title="Não foi possível carregar a timeline"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : events.length === 0 ? (
                <EmptyState
                    icon={<Clock className="h-6 w-6" aria-hidden="true" />}
                    title={
                        categoryFilter === 'all'
                            ? 'Nenhuma atividade registrada ainda'
                            : 'Nenhuma atividade nesta categoria'
                    }
                    description={
                        categoryFilter === 'all'
                            ? 'Atualizações cadastrais, agendamentos e demais movimentações deste paciente aparecerão aqui em ordem cronológica.'
                            : 'Não há eventos registrados para o filtro selecionado.'
                    }
                    action={
                        categoryFilter !== 'all' ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setCategoryFilter('all')}
                            >
                                Ver todas as atividades
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <PatientRecordSectionHeading
                        title="Atividades registradas"
                        description="Eventos agrupados por dia, do mais recente para o mais antigo."
                    />
                    <section
                        aria-label="Linha do tempo de atividades do paciente"
                        className="space-y-5"
                    >
                        {groupedEvents.map((group) => (
                            <section
                                key={group.key}
                                aria-label={`Atividades de ${group.label}`}
                                className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900"
                            >
                                <header className="mb-4 flex flex-wrap items-center gap-2.5">
                                    <span className="inline-flex items-center gap-2 rounded-full border border-brand-200/70 bg-brand-50/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-brand-800 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-200">
                                        <CalendarDays
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>{group.label}</span>
                                    </span>
                                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                        {group.events.length}{' '}
                                        {group.events.length === 1 ? 'atividade' : 'atividades'}
                                    </span>
                                    <span
                                        aria-hidden="true"
                                        className="h-px min-w-8 flex-1 bg-linear-to-r from-slate-200/80 to-transparent dark:from-slate-800"
                                    />
                                </header>
                                <ol className="relative space-y-3 before:absolute before:top-4 before:bottom-4 before:left-4 before:w-0.5 before:rounded-full before:bg-linear-to-b before:from-slate-200 before:via-slate-200 before:to-slate-100 dark:before:from-slate-800 dark:before:via-slate-800 dark:before:to-slate-900">
                                    {group.events.map((event) => {
                                        const meta = CATEGORY_META[event.category];
                                        const Icon = meta.icon;
                                        return (
                                            <li key={event.id} className="relative pl-11 sm:pl-12">
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'absolute left-0 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full shadow-sm ring-4 ring-white dark:ring-slate-900',
                                                        meta.markerClass,
                                                    )}
                                                >
                                                    <Icon className="h-3.5 w-3.5" />
                                                </span>
                                                <article className="rounded-2xl border border-slate-200/70 bg-slate-50/60 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:border-slate-300/90 hover:bg-white dark:border-slate-800/80 dark:bg-slate-950/30 dark:hover:border-slate-700 dark:hover:bg-slate-950/50">
                                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] ring-1 ring-inset',
                                                                    meta.badgeClass,
                                                                )}
                                                            >
                                                                {meta.label}
                                                            </span>
                                                            {event.visibility === 'clinical' && (
                                                                <span
                                                                    title="Visível apenas para perfis com permissão clínica"
                                                                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                                                                >
                                                                    <Lock
                                                                        className="h-2.5 w-2.5 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span>Sigilo clínico</span>
                                                                </span>
                                                            )}
                                                        </div>
                                                        <time
                                                            dateTime={event.occurredAt}
                                                            title={formatDateTime(event.occurredAt)}
                                                            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap"
                                                        >
                                                            <Clock
                                                                className="h-3 w-3"
                                                                aria-hidden="true"
                                                            />
                                                            <span>
                                                                {formatEventTime(event.occurredAt)}
                                                            </span>
                                                        </time>
                                                    </div>
                                                    <h2 className="mt-2 text-[15px] font-semibold leading-snug text-slate-900 dark:text-white">
                                                        {event.title}
                                                    </h2>
                                                    {event.summary && (
                                                        <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                                                            {event.summary}
                                                        </p>
                                                    )}
                                                    <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                                        <span
                                                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                                                            aria-hidden="true"
                                                        >
                                                            <UserRound className="h-3 w-3" />
                                                        </span>
                                                        <span>
                                                            Registrado por{' '}
                                                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                                                                {event.actor?.name ?? 'Sistema'}
                                                            </span>
                                                        </span>
                                                    </p>
                                                </article>
                                            </li>
                                        );
                                    })}
                                </ol>
                            </section>
                        ))}
                    </section>
                    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {hasNextPage
                                ? `Exibindo ${events.length} atividades. Há mais registros anteriores disponíveis.`
                                : `Exibindo todas as ${events.length} ${events.length === 1 ? 'atividade registrada' : 'atividades registradas'}.`}
                        </p>
                        {hasNextPage && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isFetchingNextPage}
                                onClick={() => void fetchNextPage()}
                                rightIcon={<ChevronDown className="h-4 w-4" aria-hidden="true" />}
                            >
                                Carregar mais atividades
                            </Button>
                        )}
                    </div>
                    {isError && events.length > 0 && (
                        <div
                            role="alert"
                            className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
                        >
                            <span>
                                {getApiErrorMessage(error, 'Erro ao carregar mais atividades.')}
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isFetchingNextPage}
                                onClick={() => void fetchNextPage()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

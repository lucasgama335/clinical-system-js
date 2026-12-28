import { buildRoute } from '@/app/router/routeMeta';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { Cake, ChevronDown, ChevronUp, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useDashboardBirthdays } from '../api/dashboardQueries';
import type { DashboardBirthdayPerson } from '../types';

interface BirthdayRowProps {
    person: DashboardBirthdayPerson;
    linkTo?: string;
}

function BirthdayRow({ person, linkTo }: BirthdayRowProps) {
    const ageLabel =
        person.turnsAge > 0
            ? `Faz ${person.turnsAge} ${person.turnsAge === 1 ? 'ano' : 'anos'} hoje`
            : 'Aniversário hoje';

    const nameContent = linkTo ? (
        <Link
            to={linkTo}
            className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-white dark:hover:text-brand-300"
        >
            {person.name}
        </Link>
    ) : (
        <span className="block truncate text-sm font-medium text-slate-900 dark:text-white">
            {person.name}
        </span>
    );

    return (
        <li className="flex items-center gap-3 py-2.5">
            <Avatar name={person.name} src={person.avatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
                {nameContent}
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{ageLabel}</p>
            </div>
        </li>
    );
}

function BirthdayColumn({
    title,
    people,
    emptyMessage,
    linkToPatient,
}: {
    title: string;
    people: readonly DashboardBirthdayPerson[];
    emptyMessage: string;
    linkToPatient?: boolean;
}) {
    return (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/30">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5 dark:border-slate-800/80">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    {title}
                </h3>
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-pink-100 px-1.5 text-[10px] font-bold tabular-nums text-pink-700 dark:bg-pink-500/20 dark:text-pink-200">
                    {people.length}
                </span>
            </div>
            {people.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    {emptyMessage}
                </p>
            ) : (
                <ul className="divide-y divide-slate-100 pt-1 dark:divide-slate-800/80">
                    {people.map((person) => (
                        <BirthdayRow
                            key={person.id}
                            person={person}
                            linkTo={
                                linkToPatient
                                    ? buildRoute('patientRecord', { patientId: person.id })
                                    : undefined
                            }
                        />
                    ))}
                </ul>
            )}
        </div>
    );
}

export function BirthdaysCard() {
    const { data, isLoading, isError, error, refetch, isFetching } = useDashboardBirthdays();
    const [isEmptyExpanded, setIsEmptyExpanded] = useState(false);

    const total = (data?.professionals.length ?? 0) + (data?.patients.length ?? 0);
    const isEmpty = Boolean(data) && total === 0;
    const hasBirthdays = Boolean(data) && total > 0;
    const isCollapsed = isEmpty && !isEmptyExpanded;

    return (
        <section
            aria-label="Aniversariantes do dia"
            data-has-birthdays={hasBirthdays ? 'true' : 'false'}
            className={cn(
                'rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900',
                hasBirthdays &&
                    'birthday-card-glow border-pink-200/90 dark:border-pink-500/40',
            )}
        >
            <header
                className={
                    isCollapsed
                        ? 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'
                        : 'flex flex-col gap-3 border-b border-slate-200/80 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between'
                }
            >
                <div className="flex min-w-0 items-center gap-3">
                    <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-700 ring-1 ring-pink-200/70 dark:bg-pink-500/15 dark:text-pink-300 dark:ring-pink-500/30"
                        aria-hidden="true"
                    >
                        <Cake className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                            Aniversariantes do dia
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {data?.date
                                ? `${formatDateBr(data.date)} · ${
                                      total === 0
                                          ? 'Nenhum aniversariante hoje'
                                          : `${total} ${
                                                total === 1 ? 'aniversariante' : 'aniversariantes'
                                            } hoje`
                                  }`
                                : 'Profissionais e pacientes que fazem aniversário hoje.'}
                        </p>
                    </div>
                </div>

                {isEmpty && (
                    <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        aria-controls={isCollapsed ? undefined : 'birthdays-card-content'}
                        onClick={() => setIsEmptyExpanded((previous) => !previous)}
                        className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:self-center dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                        <span>{isCollapsed ? 'Expandir' : 'Recolher'}</span>
                        {isCollapsed ? (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                    </button>
                )}
            </header>

            {!isCollapsed && (
                <div id="birthdays-card-content" className="pt-4">
                    {isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Carregando aniversariantes...</span>
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4 text-xs dark:border-red-900/60 dark:bg-red-950/30 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-start gap-2">
                                <ShieldAlert
                                    className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400"
                                    aria-hidden="true"
                                />
                                <div className="space-y-1">
                                    <p className="font-semibold text-red-700 dark:text-red-400">
                                        Não foi possível carregar os aniversariantes
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-400">
                                        {getApiErrorMessage(error)}
                                    </p>
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                loading={isFetching}
                                onClick={() => void refetch()}
                                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                                className="self-start sm:self-center shrink-0"
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    ) : data && total === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                            <span
                                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                                aria-hidden="true"
                            >
                                <Cake className="h-5 w-5" />
                            </span>
                            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                                Nenhum aniversariante hoje
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Quando houver profissionais ou pacientes fazendo aniversário, eles
                                aparecerão aqui.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <BirthdayColumn
                                title="Profissionais"
                                people={data?.professionals ?? []}
                                emptyMessage="Nenhum profissional faz aniversário hoje."
                            />
                            <BirthdayColumn
                                title="Pacientes"
                                people={data?.patients ?? []}
                                emptyMessage="Nenhum paciente faz aniversário hoje."
                                linkToPatient
                            />
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}

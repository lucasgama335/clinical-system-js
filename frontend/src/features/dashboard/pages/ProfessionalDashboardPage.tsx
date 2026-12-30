import { APP_ROUTES } from '@/app/router/routeMeta';
import {
    useAppointmentsList,
    useAppointmentsSummary,
} from '@/features/appointments/api/appointmentsApi';
import type { ApiAppointment, AppointmentStatus } from '@/features/appointments/types';
import { getTodayIsoDate } from '@/features/appointments/utils/scheduleUtils';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { useDentalFollowupProfessionalSummary } from '@/features/dental-followups/api/dentalFollowupsApi';
import { usePayoutStatement } from '@/features/financial/api/financialApi';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { CalendarDays, User, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { BirthdaysCard } from '../components/BirthdaysCard';
import { DashboardViewSwitcher } from '../components/DashboardViewSwitcher';
import { ProfessionalAgendaCard } from '../components/ProfessionalAgendaCard';
import { ProfessionalDentalFollowUpCard } from '../components/ProfessionalDentalFollowUpCard';
import { ProfessionalFinancialCard } from '../components/ProfessionalFinancialCard';
import { ProfessionalQuickLinksCard } from '../components/ProfessionalQuickLinksCard';
import { WelcomeHeroCard } from '../components/welcome-card/WelcomeHeroCard';

const INTEGER_FORMATTER = new Intl.NumberFormat('pt-BR');
const ACTIVE_UPCOMING_STATUSES: ReadonlySet<AppointmentStatus> = new Set([
    'scheduled',
    'rescheduled',
    'confirmed',
    'waiting_room',
    'in_progress',
]);

function formatInteger(value: number): string {
    return INTEGER_FORMATTER.format(value);
}

function addDaysIso(iso: string, days: number): string {
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(Date.UTC(year, (month || 1) - 1, (day || 1) + days));
    return date.toISOString().slice(0, 10);
}

interface ProfessionalStatTileProps {
    label: string;
    value: string;
    subtitle?: string;
    loading?: boolean;
    progressPercent?: number;
}

function ProfessionalStatTile({
    label,
    value,
    subtitle,
    loading = false,
    progressPercent,
}: ProfessionalStatTileProps) {
    const clampedProgress =
        progressPercent !== undefined ? Math.max(0, Math.min(100, progressPercent)) : undefined;

    return (
        <div className="flex h-full flex-col gap-2 bg-white p-4 sm:p-5 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
            {loading ? (
                <span
                    className="block h-8 w-20 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800"
                    aria-hidden="true"
                />
            ) : (
                <span className="block font-display text-2xl font-bold leading-tight tabular-nums text-slate-950 sm:text-[28px] dark:text-white">
                    {value}
                </span>
            )}
            {!loading && clampedProgress !== undefined && (
                <div
                    role="progressbar"
                    aria-valuenow={Math.round(clampedProgress)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Progresso dos atendimentos de hoje"
                    className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                >
                    <div
                        className="h-full rounded-full bg-brand-600 transition-[width] duration-300 dark:bg-brand-400"
                        style={{ width: `${clampedProgress}%` }}
                    />
                </div>
            )}
            {!loading && subtitle && (
                <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">
                    {subtitle}
                </span>
            )}
        </div>
    );
}

function ProfessionalDashboardSkeleton() {
    return (
        <div
            className="space-y-5"
            aria-busy="true"
            aria-label="Carregando dashboard do profissional"
        >
            <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900" />
                <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900" />
            </div>
        </div>
    );
}

export function ProfessionalDashboardPage() {
    const { data: currentUser } = useCurrentUser();
    const { isLoading: loadingMyPermissions, canAny } = useMyPermissions();
    const seasonalEffectsEnabled = useAppStore((s) => s.seasonalEffectsEnabled);
    const seasonalPreviewOverride = useAppStore((s) => s.seasonalPreviewOverride);
    const reducedMotion = useAppStore((s) => s.reducedMotion);

    const canViewSchedule = canAny([
        PERMISSIONS.APPOINTMENTS_SHOW,
        PERMISSIONS.APPOINTMENTS_SHOW_ALL,
    ]);
    const canViewFinancial = canAny([
        PERMISSIONS.FINANCIAL_SHOW,
        PERMISSIONS.FINANCIAL_SHOW_ALL,
        PERMISSIONS.FINANCIAL_PAYOUTS_MANAGE,
    ]);
    const canViewPatients = canAny([
        PERMISSIONS.PATIENTS_SHOW,
        PERMISSIONS.PATIENTS_SHOW_ALL,
        PERMISSIONS.PATIENTS_CREATE,
    ]);
    const canViewDentalFollowUp = canAny([
        PERMISSIONS.DENTAL_FOLLOWUPS_SHOW,
        PERMISSIONS.DENTAL_FOLLOWUPS_MANAGE,
    ]);
    const isDentist = currentUser?.professionalCouncilType?.trim().toUpperCase() === 'CRO';

    const todayIso = getTodayIsoDate();
    const tomorrowIso = addDaysIso(todayIso, 1);
    const weekEndIso = addDaysIso(todayIso, 7);
    const currentUserId = currentUser?.id;

    const scheduleEnabled = !loadingMyPermissions && canViewSchedule && Boolean(currentUserId);
    const summaryQuery = useAppointmentsSummary(
        {
            startDate: tomorrowIso,
            endDate: weekEndIso,
            calendarStartDate: todayIso,
            calendarEndDate: todayIso,
            selectedDate: todayIso,
            ...(currentUserId ? { professionalId: currentUserId } : {}),
        },
        scheduleEnabled,
    );
    const weekAppointmentsQuery = useAppointmentsList(
        {
            startDate: todayIso,
            endDate: weekEndIso,
            ...(currentUserId ? { professionalId: currentUserId } : {}),
        },
        scheduleEnabled,
    );
    const financialEnabled = !loadingMyPermissions && canViewFinancial && Boolean(currentUserId);
    const payoutStatementQuery = usePayoutStatement(
        {
            ...(currentUserId ? { professionalId: currentUserId } : {}),
        },
        financialEnabled,
    );
    const showDentalFollowUpCard = !loadingMyPermissions && isDentist && canViewDentalFollowUp;
    const dentalFollowUpEnabled = showDentalFollowUpCard && Boolean(currentUserId);
    const dentalFollowUpSummaryQuery = useDentalFollowupProfessionalSummary(dentalFollowUpEnabled);

    const allAppointments = weekAppointmentsQuery.data?.appointments ?? [];
    const todayAppointments: ApiAppointment[] = allAppointments
        .filter(
            (appointment) =>
                appointment.date === todayIso &&
                appointment.status !== 'cancelled' &&
                appointment.status !== 'waitlist',
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const upcomingAppointments: ApiAppointment[] = allAppointments
        .filter(
            (appointment) =>
                appointment.date > todayIso &&
                appointment.date <= weekEndIso &&
                ACTIVE_UPCOMING_STATUSES.has(appointment.status),
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

    const dailySummary = summaryQuery.data?.dailySummary;
    const weekStatus = summaryQuery.data?.countByStatus;
    const summaryLoading = loadingMyPermissions || summaryQuery.isLoading;
    const summaryUnavailable = summaryQuery.isError && !summaryQuery.data;

    const todayTotal = dailySummary
        ? Math.max(dailySummary.totalActive - dailySummary.waitlistCount, 0)
        : 0;
    const todayOpenCount = dailySummary
        ? dailySummary.scheduledCount +
          dailySummary.rescheduledCount +
          dailySummary.confirmedCount +
          dailySummary.waitingRoomCount +
          dailySummary.inProgressCount
        : 0;
    const weekActiveCount = weekStatus
        ? weekStatus.scheduled +
          weekStatus.rescheduled +
          weekStatus.confirmed +
          weekStatus.waiting_room +
          weekStatus.in_progress
        : 0;
    const todayCountForHero = scheduleEnabled ? todayTotal : 0;

    const todaySubtitleParts = dailySummary
        ? [
              `${formatInteger(dailySummary.completedCount)} ${
                  dailySummary.completedCount === 1 ? 'concluído' : 'concluídos'
              }`,
              `${formatInteger(todayOpenCount)} em aberto`,
              ...(dailySummary.noShowCount > 0
                  ? [
                        `${formatInteger(dailySummary.noShowCount)} ${
                            dailySummary.noShowCount === 1 ? 'falta' : 'faltas'
                        }`,
                    ]
                  : []),
          ]
        : [];

    const todayCompletedPercent =
        dailySummary && todayTotal > 0
            ? Math.round((dailySummary.completedCount / todayTotal) * 100)
            : 0;
    const waitingRoomCount = dailySummary?.waitingRoomCount ?? 0;

    const statTiles: ProfessionalStatTileProps[] = [
        {
            label: 'Atendimentos hoje',
            value: summaryUnavailable ? '—' : formatInteger(todayTotal),
            subtitle: summaryUnavailable
                ? 'Não foi possível carregar a agenda'
                : todaySubtitleParts.join(' · '),
            loading: summaryLoading,
            progressPercent: summaryUnavailable || todayTotal === 0 ? undefined : todayCompletedPercent,
        },
        {
            label: 'Próximos 7 dias',
            value: summaryUnavailable ? '—' : formatInteger(weekActiveCount),
            subtitle: summaryUnavailable
                ? 'Não foi possível carregar a agenda'
                : `De ${formatDateBr(tomorrowIso)} a ${formatDateBr(weekEndIso)}`,
            loading: summaryLoading,
        },
        {
            label: 'Na fila agora',
            value: summaryUnavailable ? '—' : formatInteger(dailySummary?.waitingRoomCount ?? 0),
            subtitle: summaryUnavailable
                ? 'Não foi possível carregar a agenda'
                : `${formatInteger(dailySummary?.inProgressCount ?? 0)} em atendimento`,
            loading: summaryLoading,
        },
        {
            label: 'Concluídos hoje',
            value: summaryUnavailable ? '—' : formatInteger(dailySummary?.completedCount ?? 0),
            subtitle: summaryUnavailable
                ? 'Não foi possível carregar a agenda'
                : `De ${formatInteger(todayTotal)} atendimentos do dia`,
            loading: summaryLoading,
        },
    ];

    const heroDescription =
        !loadingMyPermissions && !canViewSchedule && !canViewFinancial ? (
            'Acesse seu perfil, segurança e preferências da conta.'
        ) : !loadingMyPermissions && !canViewSchedule ? (
            'Acompanhe seus repasses e mantenha seus dados de perfil em dia.'
        ) : todayCountForHero > 0 ? (
            <>
                {waitingRoomCount > 0 ? (
                    <>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                            {waitingRoomCount}
                        </span>{' '}
                        {waitingRoomCount === 1
                            ? 'paciente na sala de espera'
                            : 'pacientes na sala de espera'}{' '}
                        e{' '}
                    </>
                ) : null}
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {dailySummary?.completedCount ?? 0}
                </span>{' '}
                {(dailySummary?.completedCount ?? 0) === 1 ? 'concluído' : 'concluídos'} hoje.
                Continue sua agenda de onde parou.
            </>
        ) : (
            'Sua agenda do dia, próximos atendimentos e repasses em um só lugar.'
        );

    const heroActions = loadingMyPermissions ? undefined : (
        <>
            {canViewSchedule && (
                <Link
                    to={
                        waitingRoomCount > 0
                            ? `${APP_ROUTES.appointments}?status=waiting_room`
                            : APP_ROUTES.appointments
                    }
                    className={buttonVariants({ variant: 'primary', size: 'md' })}
                >
                    <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    <span>
                        {waitingRoomCount > 0 ? 'Ver fila de espera' : 'Abrir agenda de hoje'}
                    </span>
                </Link>
            )}
            {canViewFinancial && (
                <Link
                    to={APP_ROUTES.financialPayouts}
                    className={buttonVariants({
                        variant: canViewSchedule ? 'secondary' : 'primary',
                        size: 'md',
                    })}
                >
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                    <span>Meus repasses</span>
                </Link>
            )}
            {!canViewSchedule && !canViewFinancial && (
                <Link
                    to={APP_ROUTES.profile}
                    className={buttonVariants({ variant: 'primary', size: 'md' })}
                >
                    <User className="h-4 w-4" aria-hidden="true" />
                    <span>Meu perfil</span>
                </Link>
            )}
        </>
    );

    return (
        <div className="space-y-6">
            <DashboardViewSwitcher current="professional" />
            <WelcomeHeroCard
                userName={currentUser?.firstName || ''}
                todayCount={todayCountForHero}
                description={heroDescription}
                seasonalEnabled={seasonalEffectsEnabled}
                seasonalOverride={seasonalPreviewOverride}
                reducedMotion={reducedMotion}
                actions={heroActions}
            />

            {loadingMyPermissions ? (
                <ProfessionalDashboardSkeleton />
            ) : (
                <>
                    {canViewSchedule && (
                        <section
                            aria-label="Resumo do profissional"
                            className="overflow-hidden rounded-2xl bg-slate-200 dark:bg-slate-800"
                        >
                            <div className="grid grid-cols-1 gap-px sm:grid-cols-2 xl:grid-cols-4">
                                {statTiles.map((tile) => (
                                    <ProfessionalStatTile key={tile.label} {...tile} />
                                ))}
                            </div>
                        </section>
                    )}

                    {showDentalFollowUpCard && (
                        <ProfessionalDentalFollowUpCard
                            summary={dentalFollowUpSummaryQuery.data}
                            isLoading={dentalFollowUpSummaryQuery.isLoading}
                            isError={dentalFollowUpSummaryQuery.isError}
                            error={dentalFollowUpSummaryQuery.error}
                            onRetry={() => void dentalFollowUpSummaryQuery.refetch()}
                        />
                    )}

                    <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
                        {canViewSchedule && (
                            <div className="lg:col-span-8">
                                <ProfessionalAgendaCard
                                    todayIso={todayIso}
                                    weekEndIso={weekEndIso}
                                    todayAppointments={todayAppointments}
                                    upcomingAppointments={upcomingAppointments}
                                    isLoading={weekAppointmentsQuery.isLoading}
                                    isError={weekAppointmentsQuery.isError}
                                    error={weekAppointmentsQuery.error}
                                    onRetry={() => void weekAppointmentsQuery.refetch()}
                                />
                            </div>
                        )}
                        <div className={cn(canViewSchedule ? 'lg:col-span-4' : 'lg:col-span-12')}>
                            {canViewFinancial ? (
                                <ProfessionalFinancialCard
                                    totals={payoutStatementQuery.data?.totals}
                                    isLoading={payoutStatementQuery.isLoading}
                                    isError={payoutStatementQuery.isError}
                                    error={payoutStatementQuery.error}
                                    onRetry={() => void payoutStatementQuery.refetch()}
                                />
                            ) : (
                                <ProfessionalQuickLinksCard
                                    canViewSchedule={canViewSchedule}
                                    canViewPatients={canViewPatients}
                                />
                            )}
                        </div>
                    </div>

                    <BirthdaysCard />
                </>
            )}
        </div>
    );
}

import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { ErrorPage } from '@/shared/components/errors/ErrorPage';
import { ErrorBoundary } from '@/shared/components/feedback/ErrorBoundary';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { cn } from '@/shared/utils/cn';
import { formatDateBr } from '@/shared/utils/date';
import { formatCpfMask, formatPhoneMask } from '@/shared/utils/masks';
import axios from 'axios';
import {
    ArrowLeft,
    Clock,
    HeartPulse,
    IdCard,
    Loader2,
    Phone,
    ShieldAlert,
    ShieldCheck,
    User,
    Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch, useParams } from 'react-router';
import { usePatientDetail, usePrefetchPatientTimeline } from '../api/patientsQueries';
import {
    BIOLOGICAL_SEX_LABELS,
    calculateAge,
    getGuardianRequirementReason,
    getPatientDisplayName,
    isPatientMinor,
} from '../utils/clinical';
import type { PatientRecordOutletContext } from './patientRecordContext';

export function PatientRecordLayout() {
    const { patientId } = useParams<{ patientId: string }>();
    const location = useLocation();
    const isTimelineRoute = Boolean(
        useMatch({ path: '/app/patients/:patientId/prontuario', end: true }),
    );
    const { isLoading: loadingMyPermissions, can } = useMyPermissions();

    const canView = can('patients:show');
    const canUpdate = can('patients:update');
    const canViewClinical = can('medical-records:show');

    // Dispara a timeline em paralelo ao detalhe do paciente ao abrir o hub, evitando waterfall e duplo spinner
    usePrefetchPatientTimeline(patientId, !loadingMyPermissions && canView && isTimelineRoute);

    const {
        data: patient,
        isLoading: loadingDetail,
        isError,
        error,
        refetch,
    } = usePatientDetail(patientId, !loadingMyPermissions && canView);

    if (loadingMyPermissions || loadingDetail) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Carregando prontuário do paciente...</span>
            </div>
        );
    }

    if (!canView) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui a permissão patients:show necessária para acessar o prontuário."
                action={
                    <Link to="/app/patients">
                        <Button variant="secondary" size="sm">
                            Voltar para Pacientes
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isError || !patient) {
        const isNotFound = axios.isAxiosError(error) && error.response?.status === 404;

        return (
            <EmptyState
                icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                title={
                    isNotFound
                        ? 'Paciente não encontrado'
                        : 'Não foi possível carregar o prontuário'
                }
                description={getApiErrorMessage(
                    error,
                    'O cadastro solicitado não está disponível ou foi removido.',
                )}
                action={
                    <div className="flex items-center gap-2">
                        {!isNotFound && (
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        )}
                        <Link to="/app/patients">
                            <Button variant="secondary" size="sm">
                                Voltar para Pacientes
                            </Button>
                        </Link>
                    </div>
                }
            />
        );
    }

    const displayName = getPatientDisplayName(patient);
    const hasSocialName = Boolean(patient.socialName?.trim());
    const age = calculateAge(patient.birthDate);
    const isMinor = isPatientMinor(patient.birthDate);
    const requiresGuardian = isMinor || patient.isIncapable;
    const isConvenio = patient.coverageType === 'convenio';

    const tabs = [
        {
            to: `/app/patients/${patient.id}/prontuario`,
            label: 'Timeline',
            icon: Clock,
            end: true,
        },
        {
            to: `/app/patients/${patient.id}/prontuario/cadastro`,
            label: 'Dados cadastrais',
            icon: IdCard,
            end: true,
        },
    ] as const;

    const outletContext: PatientRecordOutletContext = {
        patient,
        canUpdate,
        canViewClinical,
    };

    return (
        <div className="space-y-6">
            <div>
                <Link
                    to="/app/patients"
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Pacientes</span>
                </Link>
            </div>

            {/* Cabeçalho fixo do Hub do Paciente */}
            <section
                aria-label="Resumo do paciente"
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
                <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-4 min-w-0">
                            <Avatar name={displayName} size="xl" />
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                    <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                                        {displayName}
                                    </h1>
                                    <span
                                        className={cn(
                                            'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
                                            isConvenio
                                                ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300'
                                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                                        )}
                                    >
                                        {isConvenio ? (
                                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                        ) : (
                                            <Wallet className="h-3 w-3" aria-hidden="true" />
                                        )}
                                        <span>
                                            {isConvenio
                                                ? patient.insuranceName || 'Convênio'
                                                : 'Particular'}
                                        </span>
                                    </span>
                                </div>

                                {hasSocialName && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                        Nome civil: {patient.fullName}
                                    </p>
                                )}

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600 dark:text-slate-300">
                                    <span className="font-mono tabular-nums">
                                        CPF {formatCpfMask(patient.cpf)}
                                    </span>
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                        <User
                                            className="h-3.5 w-3.5 text-slate-400"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {age !== null
                                                ? `${age} ${age === 1 ? 'ano' : 'anos'}`
                                                : 'Idade não calculada'}{' '}
                                            ({formatDateBr(patient.birthDate)}) ·{' '}
                                            {BIOLOGICAL_SEX_LABELS[patient.biologicalSex]}
                                        </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                        <Phone
                                            className="h-3.5 w-3.5 text-slate-400"
                                            aria-hidden="true"
                                        />
                                        <span>{formatPhoneMask(patient.phone)}</span>
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {requiresGuardian && (
                        <div
                            role="status"
                            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                        >
                            <ShieldAlert
                                className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
                                aria-hidden="true"
                            />
                            <p>
                                <strong className="font-semibold">
                                    Acompanhamento com responsável legal:
                                </strong>{' '}
                                {getGuardianRequirementReason(isMinor, patient.isIncapable)}
                                {patient.legalGuardianName
                                    ? ` · Responsável: ${patient.legalGuardianName}${patient.legalGuardianRelationship ? ` (${patient.legalGuardianRelationship})` : ''}${patient.legalGuardianPhone ? ` · ${formatPhoneMask(patient.legalGuardianPhone)}` : ''}.`
                                    : '.'}
                            </p>
                        </div>
                    )}
                </div>

                {/* Navegação por abas do Prontuário */}
                <nav
                    aria-label="Seções do prontuário"
                    className="flex gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50/70 px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950/40"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon;
                        return (
                            <NavLink
                                key={tab.to}
                                to={tab.to}
                                end={tab.end}
                                className={({ isActive }) =>
                                    cn(
                                        'relative inline-flex min-h-12 items-center gap-2 px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0',
                                        isActive
                                            ? 'text-brand-700 dark:text-brand-300'
                                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                                    )
                                }
                            >
                                {({ isActive }) => (
                                    <>
                                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        <span>{tab.label}</span>
                                        {isActive && (
                                            <span
                                                aria-hidden="true"
                                                className="absolute right-0 bottom-0 left-0 h-0.5 bg-brand-700 dark:bg-brand-400"
                                            />
                                        )}
                                    </>
                                )}
                            </NavLink>
                        );
                    })}
                </nav>
            </section>

            {/* Conteúdo da aba ativa — anima apenas o painel filho preservando o cabeçalho fixo */}
            <ErrorBoundary resetKey={location.pathname} fallback={<ErrorPage code="500" />}>
                <Suspense
                    fallback={
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                            <span>Carregando seção...</span>
                        </div>
                    }
                >
                    <motion.div
                        key={location.pathname}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    >
                        <Outlet context={outletContext} />
                    </motion.div>
                </Suspense>
            </ErrorBoundary>
        </div>
    );
}

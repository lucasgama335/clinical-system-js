import { APP_ROUTES, buildRoute } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { usePatientAccess } from '@/features/patients/api/patientAccessGrantsApi';
import { patientKeys } from '@/features/patients/api/patientKeys';
import { useDeletePatient, usePatientsList } from '@/features/patients/api/patientsApi';
import { PatientAccessGrantsModal } from '@/features/patients/components/PatientAccessGrantsModal';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Avatar } from '@/shared/components/ui/Avatar';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDate } from '@/shared/utils/date';
import { formatCpfDisplay, formatPhoneMask } from '@/shared/utils/masks';
import { useQueryClient } from '@tanstack/react-query';
import {
    ClipboardList,
    HeartPulse,
    KeyRound,
    Loader2,
    Pencil,
    Plus,
    ShieldAlert,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ApiPatientListItem, CoverageType } from '../types';
import { calculateAge, getPatientDisplayName } from '../utils/clinical';

const PAGE_LIMIT = 20;

type CoverageFilter = 'all' | CoverageType;

const COVERAGE_TABS: readonly { id: CoverageFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'particular', label: 'Particular' },
    { id: 'convenio', label: 'Convênio' },
];

export function PatientsPage() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingMyPermissions, can, canAny } = useMyPermissions();
    const [referenceDate] = useState(() => new Date());

    const canViewExplicit = canAny([PERMISSIONS.PATIENTS_SHOW, PERMISSIONS.PATIENTS_SHOW_ALL]);
    const canManageGrants = can(PERMISSIONS.PATIENTS_GRANTS_MANAGE);
    const canCreate = can(PERMISSIONS.PATIENTS_CREATE);
    const canUpdate = can(PERMISSIONS.PATIENTS_UPDATE);
    const canDelete = can(PERMISSIONS.PATIENTS_DELETE);

    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const trimmedSearch = searchInput.trim();
    const debouncedSearch = useDebounce(trimmedSearch, 300);
    const hasTypedSearch = trimmedSearch.length > 0;
    const hasDebouncedSearch = debouncedSearch.length > 0;
    const [coverageFilter, setCoverageFilter] = useState<CoverageFilter>('all');
    const [deletingPatient, setDeletingPatient] = useState<ApiPatientListItem | null>(null);
    const [grantsModalOpen, setGrantsModalOpen] = useState(false);

    const coverageTypeParam = coverageFilter === 'all' ? undefined : coverageFilter;

    const { data: patientAccess, isLoading: loadingPatientAccess } = usePatientAccess(
        !loadingMyPermissions && !canViewExplicit,
    );
    const canView =
        canViewExplicit ||
        Boolean(patientAccess?.visibilityScope && patientAccess.visibilityScope !== 'none');

    const {
        data,
        isLoading: loadingList,
        isFetching,
        isPlaceholderData,
        isError,
        error,
        refetch,
    } = usePatientsList(
        {
            page: hasDebouncedSearch ? page : 1,
            limit: hasDebouncedSearch ? PAGE_LIMIT : 10,
            search: debouncedSearch || undefined,
            coverageType: coverageTypeParam,
        },
        !loadingMyPermissions && canView,
    );

    const deleteMutation = useDeletePatient();

    const patients = data?.patients ?? [];
    const meta = data?.meta;
    const hasActiveFilters = debouncedSearch.length > 0 || coverageFilter !== 'all';

    const handleConfirmDelete = async () => {
        if (!deletingPatient) return;

        try {
            await deleteMutation.mutateAsync(deletingPatient.id);
            if (patients.length === 1 && page > 1) {
                setPage((prev) => prev - 1);
            }
            addToast({
                variant: 'info',
                title: 'Paciente removido',
                description: `${getPatientDisplayName(deletingPatient)} foi excluído da base de dados.`,
            });
            setDeletingPatient(null);
        } catch (err) {
            if (isApiErrorStatus(err, 404)) {
                void queryClient.invalidateQueries({ queryKey: patientKeys.lists() });
                setDeletingPatient(null);
            }
            addToast({
                variant: 'error',
                title: 'Falha ao excluir paciente',
                description: getApiErrorMessage(err),
            });
        }
    };

    if (loadingMyPermissions || (!canViewExplicit && loadingPatientAccess)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Verificando permissões de acesso...</span>
            </div>
        );
    }

    if (!canView && !canManageGrants && !canCreate) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description="Você não possui vínculo assistencial, autorização pontual nem permissão para visualizar pacientes."
                action={
                    <Link
                        to={APP_ROUTES.home}
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                        Voltar ao início
                    </Link>
                }
            />
        );
    }

    if (!canView) {
        return (
            <div className="space-y-6">
                <EmptyState
                    icon={<KeyRound className="h-6 w-6 text-brand-700 dark:text-brand-300" />}
                    title="Sem pacientes vinculados no momento"
                    description="Seu perfil não possui acesso global a pacientes, mas você pode gerenciar autorizações pontuais ou cadastrar um novo paciente."
                    action={
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            {canManageGrants && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={
                                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setGrantsModalOpen(true)}
                                >
                                    Autorizações de prontuário
                                </Button>
                            )}
                            {canCreate && (
                                <Button
                                    type="button"
                                    size="sm"
                                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                    onClick={() => navigate(APP_ROUTES.patientsNew)}
                                >
                                    Novo paciente
                                </Button>
                            )}
                        </div>
                    }
                />
                <PatientAccessGrantsModal
                    open={grantsModalOpen}
                    onClose={() => setGrantsModalOpen(false)}
                />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        Pacientes
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        Busque cadastros, registre novos pacientes e acesse o prontuário completo de
                        cada paciente.
                    </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0 w-full sm:w-auto">
                    {canManageGrants && (
                        <Button
                            type="button"
                            variant="ghost"
                            className="w-full sm:w-auto justify-center whitespace-nowrap text-slate-600 dark:text-slate-300"
                            leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setGrantsModalOpen(true)}
                        >
                            Autorizações
                        </Button>
                    )}
                    {canManageGrants && canCreate && (
                        <span
                            aria-hidden="true"
                            className="hidden sm:block h-6 w-px bg-slate-200 dark:bg-slate-800 mx-0.5"
                        />
                    )}
                    {canCreate && (
                        <Button
                            className="w-full sm:w-auto justify-center whitespace-nowrap"
                            onClick={() => navigate(APP_ROUTES.patientsNew)}
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        >
                            Novo paciente
                        </Button>
                    )}
                </div>
            </section>

            <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <SearchInput
                    value={searchInput}
                    maxLength={120}
                    onChange={(e) => {
                        setSearchInput(e.target.value);
                        setPage(1);
                    }}
                    placeholder="Buscar por nome, CPF completo, telefone ou convênio..."
                    aria-label="Buscar pacientes"
                    containerClassName="flex-1 sm:max-w-md"
                />

                <div
                    role="group"
                    aria-label="Filtrar pacientes por tipo de atendimento"
                    className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 self-start sm:self-auto"
                >
                    {COVERAGE_TABS.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            aria-pressed={coverageFilter === tab.id}
                            onClick={() => {
                                setCoverageFilter(tab.id);
                                setPage(1);
                            }}
                            className={cn(
                                'min-h-9.5 rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                coverageFilter === tab.id
                                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </section>

            {meta && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <p className="tabular-nums flex items-center gap-2">
                        {isFetching && !loadingList && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                            {hasTypedSearch && hasDebouncedSearch
                                ? `${meta.total} ${
                                      meta.total === 1
                                          ? 'paciente encontrado'
                                          : 'pacientes encontrados'
                                  }`
                                : `Pacientes recentes (${patients.length})`}
                        </span>
                    </p>
                    {meta.visibilityScope === 'scoped' && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Exibindo apenas pacientes com agendamento, evolução ou autorização
                            vinculada.
                        </span>
                    )}
                </div>
            )}

            {loadingList ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>{hasTypedSearch ? 'Buscando pacientes...' : 'Carregando pacientes recentes...'}</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={
                        <ShieldAlert
                            className="h-6 w-6 text-red-600 dark:text-red-400"
                            aria-hidden="true"
                        />
                    }
                    title="Não foi possível carregar os pacientes"
                    description={getApiErrorMessage(error)}
                    action={
                        !isApiErrorStatus(error, 403) ? (
                            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                                Tentar novamente
                            </Button>
                        ) : undefined
                    }
                />
            ) : patients.length === 0 && meta && meta.total > 0 && page > meta.totalPages ? (
                <div className="space-y-4">
                    <EmptyState
                        icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                        title="Página fora do intervalo atual"
                        description={`Existem ${meta.total} pacientes distribuídos em ${meta.totalPages} ${meta.totalPages === 1 ? 'página' : 'páginas'}.`}
                        action={
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setPage(meta.totalPages)}
                            >
                                Ir para a última página
                            </Button>
                        }
                    />
                    <Pagination
                        page={meta.page}
                        totalPages={meta.totalPages}
                        onPageChange={setPage}
                        ariaLabel="Paginação de pacientes"
                    />
                </div>
            ) : patients.length === 0 ? (
                <EmptyState
                    icon={<HeartPulse className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasActiveFilters
                            ? 'Nenhum paciente encontrado'
                            : 'Nenhum paciente cadastrado'
                    }
                    description={
                        hasActiveFilters
                            ? 'Não encontramos registros para a busca informada. Tente limpar os filtros.'
                            : 'Cadastre o primeiro paciente da clínica para iniciar o gerenciamento.'
                    }
                    action={
                        hasActiveFilters ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    setSearchInput('');
                                    setCoverageFilter('all');
                                    setPage(1);
                                }}
                            >
                                Limpar filtros
                            </Button>
                        ) : canCreate ? (
                            <Button
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => navigate(APP_ROUTES.patientsNew)}
                            >
                                Novo paciente
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    {/* Tabela Desktop */}
                    <div
                        className={cn(
                            'hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 transition-opacity',
                            isPlaceholderData && 'opacity-60',
                        )}
                    >
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/80">
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Paciente
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Contato
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Atendimento / Convênio
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Cadastrado em
                                    </th>
                                    <th
                                        scope="col"
                                        className="px-4 py-3 text-right text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                                    >
                                        Ações
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                {patients.map((patient) => {
                                    const displayName = getPatientDisplayName(patient);
                                    const age = calculateAge(patient.birthDate, referenceDate);
                                    const isConvenio = patient.coverageType === 'convenio';

                                    return (
                                        <tr
                                            key={patient.id}
                                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                        >
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <Avatar
                                                        name={displayName}
                                                        src={patient.avatarUrl}
                                                        size="sm"
                                                    />
                                                    <div className="min-w-0">
                                                        <Link
                                                            to={buildRoute('patientRecord', {
                                                                patientId: patient.id,
                                                            })}
                                                            className="font-medium text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-400 truncate block transition-colors"
                                                        >
                                                            {displayName}
                                                        </Link>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                                            {formatCpfDisplay(patient.cpf)}
                                                            {age !== null
                                                                ? ` · ${age} ${age === 1 ? 'ano' : 'anos'}`
                                                                : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="min-w-0">
                                                    <p className="text-sm text-slate-800 dark:text-slate-200 font-mono tabular-nums whitespace-nowrap">
                                                        {formatPhoneMask(patient.phone)}
                                                    </p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-52">
                                                        {patient.email || 'Sem e-mail'}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div>
                                                    <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                                        {isConvenio
                                                            ? patient.insuranceName || 'Convênio'
                                                            : 'Particular'}
                                                    </p>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                                        {isConvenio
                                                            ? patient.insuranceCardNumber ||
                                                              'Carteirinha não informada'
                                                            : 'Sem convênio vinculado'}
                                                    </p>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-middle font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                                {formatDate(patient.createdAt)}
                                            </td>
                                            <td className="px-4 py-3.5 align-middle">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Link
                                                        to={buildRoute('patientRecord', {
                                                            patientId: patient.id,
                                                        })}
                                                        className="inline-flex min-h-9.5 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/15 whitespace-nowrap transition-colors"
                                                    >
                                                        <ClipboardList
                                                            className="h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>Prontuário</span>
                                                    </Link>
                                                    {canUpdate && (
                                                        <Link
                                                            to={buildRoute('patientEdit', {
                                                                patientId: patient.id,
                                                            })}
                                                            aria-label={`Editar cadastro de ${displayName}`}
                                                            className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                                                        >
                                                            <Pencil
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </Link>
                                                    )}
                                                    {canDelete && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setDeletingPatient(patient)
                                                            }
                                                            aria-label={`Excluir paciente ${displayName}`}
                                                            className="flex min-h-9.5 min-w-9.5 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer transition-colors"
                                                        >
                                                            <Trash2
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Cards Mobile */}
                    <div
                        className={cn(
                            'space-y-3 md:hidden transition-opacity',
                            isPlaceholderData && 'opacity-60',
                        )}
                    >
                        {patients.map((patient) => {
                            const displayName = getPatientDisplayName(patient);
                            const age = calculateAge(patient.birthDate, referenceDate);
                            const coverageLabel =
                                patient.coverageType === 'convenio'
                                    ? patient.insuranceName || 'Convênio'
                                    : 'Particular';

                            return (
                                <article
                                    key={patient.id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar
                                                name={displayName}
                                                src={patient.avatarUrl}
                                                size="md"
                                            />
                                            <div className="min-w-0">
                                                <Link
                                                    to={buildRoute('patientRecord', {
                                                        patientId: patient.id,
                                                    })}
                                                    className="font-display text-sm font-semibold text-slate-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-400 truncate block"
                                                >
                                                    {displayName}
                                                </Link>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                                                    {formatCpfDisplay(patient.cpf)}
                                                    {age !== null
                                                        ? ` · ${age} ${age === 1 ? 'ano' : 'anos'}`
                                                        : ''}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                            {formatDate(patient.createdAt)}
                                        </span>
                                    </div>

                                    <div className="mt-3 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                                        <p className="font-mono tabular-nums">
                                            {formatPhoneMask(patient.phone)}
                                        </p>
                                        <p>
                                            {coverageLabel}
                                            {patient.email ? ` · ${patient.email}` : ''}
                                        </p>
                                    </div>

                                    <div className="mt-3.5 flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                                        <Link
                                            to={buildRoute('patientRecord', {
                                                patientId: patient.id,
                                            })}
                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/15"
                                        >
                                            <ClipboardList
                                                className="h-4 w-4 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>Abrir prontuário</span>
                                        </Link>

                                        <div className="flex items-center gap-1">
                                            {canUpdate && (
                                                <Link
                                                    to={buildRoute('patientEdit', {
                                                        patientId: patient.id,
                                                    })}
                                                    aria-label={`Editar cadastro de ${displayName}`}
                                                    className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                                                >
                                                    <Pencil
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </Link>
                                            )}
                                            {canDelete && (
                                                <button
                                                    type="button"
                                                    onClick={() => setDeletingPatient(patient)}
                                                    aria-label={`Excluir paciente ${displayName}`}
                                                    className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-700 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                                                >
                                                    <Trash2
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                            ariaLabel="Paginação de pacientes"
                        />
                    )}
                </>
            )}

            <ConfirmDialog
                open={Boolean(deletingPatient)}
                onClose={() => setDeletingPatient(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir paciente"
                description="Esta ação remove permanentemente o cadastro do paciente da base de dados."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                <p>
                    Deseja remover{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        {deletingPatient ? getPatientDisplayName(deletingPatient) : ''}
                    </strong>{' '}
                    (CPF{' '}
                    <span className="font-mono tabular-nums">
                        {deletingPatient ? formatCpfDisplay(deletingPatient.cpf) : ''}
                    </span>
                    )?
                </p>
            </ConfirmDialog>
            <PatientAccessGrantsModal
                open={grantsModalOpen}
                onClose={() => setGrantsModalOpen(false)}
            />
        </div>
    );
}

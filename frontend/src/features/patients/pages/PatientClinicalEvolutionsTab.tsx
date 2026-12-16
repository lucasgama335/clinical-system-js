import { useCurrentUser, useMyDepartments } from '@/features/auth/api/authQueries';
import { apiClient, getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { formatDateTime, toLocalDayBoundaryIso } from '@/shared/utils/date';
import { useQueryClient } from '@tanstack/react-query';
import {
    ChevronDown,
    ClipboardPlus,
    Eye,
    Filter,
    KeyRound,
    Loader2,
    Plus,
    RefreshCw,
    RotateCcw,
    ShieldAlert,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
    PATIENT_EVOLUTIONS_DEFAULT_LIMIT,
    patientKeys,
    useClinicalEvolutionDepartments,
    useDeletePatientClinicalEvolution,
    usePatientClinicalEvolutionsInfinite,
} from '../api/patientsQueries';
import { ClinicalEvolutionCard } from '../components/clinical-evolutions/ClinicalEvolutionCard';
import { ClinicalEvolutionForm } from '../components/clinical-evolutions/ClinicalEvolutionForm';
import { EvolutionGrantsModal } from '../components/clinical-evolutions/EvolutionGrantsModal';
import { patientClinicalEvolutionResponseSchema } from '../schemas/patientResponseSchemas';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientClinicalEvolution,
    PatientConsultationType,
} from '../types';
import { getPatientDisplayName } from '../utils/clinical';
import {
    CONSULTATION_TYPE_LABELS,
    CONSULTATION_TYPE_OPTIONS,
    VISIBILITY_SCOPE_LABELS,
} from '../utils/clinicalEvolutions';
import { usePatientRecordContext } from './patientRecordContext';

type EvolutionViewMode = 'list' | 'create' | 'edit';

interface EvolutionsFilterState {
    search: string;
    consultationType: '' | PatientConsultationType;
    departmentId: string;
    onlyMine: boolean;
    startDate: string;
    endDate: string;
}

const INITIAL_FILTERS: EvolutionsFilterState = {
    search: '',
    consultationType: '',
    departmentId: '',
    onlyMine: false,
    startDate: '',
    endDate: '',
};

export function PatientClinicalEvolutionsTab() {
    const {
        patient,
        canViewEvolutions,
        canCreateEvolution,
        canUpdateOwnEvolution,
        canUpdateAllEvolutions,
        canDeleteOwnEvolution,
        canDeleteAllEvolutions,
        canManageEvolutionGrants,
        evolutionVisibilityScope,
    } = usePatientRecordContext();

    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();

    const { data: evolutionDepartments = [] } = useClinicalEvolutionDepartments(
        canViewEvolutions || canCreateEvolution || canManageEvolutionGrants,
    );
    const { data: myDepartments = [] } = useMyDepartments(
        evolutionVisibilityScope === 'department' ||
            (!canUpdateAllEvolutions && (canCreateEvolution || canUpdateOwnEvolution)),
    );

    const [viewMode, setViewMode] = useState<EvolutionViewMode>('list');
    const [grantsModalOpen, setGrantsModalOpen] = useState(false);
    const [editingEvolution, setEditingEvolution] = useState<ApiPatientClinicalEvolution | null>(
        null,
    );
    const [preparingEditId, setPreparingEditId] = useState<string | null>(null);
    const [reloadVersion, setReloadVersion] = useState(0);
    const [isReloadingLatest, setIsReloadingLatest] = useState(false);
    const [deletingEvolution, setDeletingEvolution] = useState<ApiPatientClinicalEvolution | null>(
        null,
    );
    const [filters, setFilters] = useState<EvolutionsFilterState>(INITIAL_FILTERS);
    const [showDateFilters, setShowDateFilters] = useState(false);
    const editRequestIdRef = useRef(0);

    const debouncedSearch = useDebounce(filters.search.trim(), 300);
    const isDateRangeInvalid = Boolean(
        filters.startDate && filters.endDate && filters.startDate > filters.endDate,
    );

    const queryParams = {
        limit: PATIENT_EVOLUTIONS_DEFAULT_LIMIT,
        ...(filters.consultationType ? { consultationType: filters.consultationType } : {}),
        ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
        ...(filters.onlyMine ? { onlyMine: true } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(isDateRangeInvalid
            ? {}
            : {
                  startDate: toLocalDayBoundaryIso(filters.startDate, 'start'),
                  endDate: toLocalDayBoundaryIso(filters.endDate, 'end'),
              }),
    };

    const canRunEvolutionsQuery = !isDateRangeInvalid;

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
    } = usePatientClinicalEvolutionsInfinite(patient.id, queryParams, canRunEvolutionsQuery);

    const deleteMutation = useDeletePatientClinicalEvolution();

    const pages = data?.pages;
    const evolutions = useMemo(() => {
        const seen = new Set<string>();
        const merged: ApiPatientClinicalEvolution[] = [];
        for (const page of pages ?? []) {
            for (const item of page.evolutions) {
                if (!seen.has(item.id)) {
                    seen.add(item.id);
                    merged.push(item);
                }
            }
        }
        return merged;
    }, [pages]);

    const effectiveScope =
        data?.pages[0]?.meta.visibilityScope ?? evolutionVisibilityScope ?? 'none';
    const hasActiveGrants = Boolean(data?.pages[0]?.meta.hasActiveGrants);
    const hasReadAccess = canViewEvolutions || effectiveScope !== 'none' || hasActiveGrants;

    const { data: grantedDepartments = [] } = useClinicalEvolutionDepartments(
        hasActiveGrants && !canViewEvolutions && !canCreateEvolution && !canManageEvolutionGrants,
    );

    const resolvedEvolutionDepartments =
        evolutionDepartments.length > 0 ? evolutionDepartments : grantedDepartments;

    const formDepartments: ApiClinicalEvolutionDepartmentOption[] = useMemo(
        () =>
            canUpdateAllEvolutions
                ? resolvedEvolutionDepartments
                : myDepartments.map((dept) => ({ id: dept.id, name: dept.name })),
        [canUpdateAllEvolutions, myDepartments, resolvedEvolutionDepartments],
    );

    const myDepartmentIds = useMemo(
        () => new Set(myDepartments.map((dept) => dept.id)),
        [myDepartments],
    );

    const filterDepartments = useMemo(() => {
        const filterDepartmentsMap = new Map<string, ApiClinicalEvolutionDepartmentOption>();
        for (const dept of resolvedEvolutionDepartments) {
            filterDepartmentsMap.set(dept.id, dept);
        }
        for (const ev of evolutions) {
            if (ev.department?.id && !filterDepartmentsMap.has(ev.department.id)) {
                filterDepartmentsMap.set(ev.department.id, {
                    id: ev.department.id,
                    name: ev.department.name,
                });
            }
        }
        return Array.from(filterDepartmentsMap.values()).sort((a, b) =>
            a.name.localeCompare(b.name, 'pt-BR'),
        );
    }, [resolvedEvolutionDepartments, evolutions]);

    const defaultDepartmentId =
        !canUpdateAllEvolutions && myDepartments.length === 1 ? myDepartments[0].id : '';

    const hasActiveFilters = Boolean(
        debouncedSearch ||
        filters.consultationType ||
        filters.departmentId ||
        filters.onlyMine ||
        filters.startDate ||
        filters.endDate,
    );

    const fetchFreshEvolution = async (
        evolutionId: string,
    ): Promise<ApiPatientClinicalEvolution> => {
        const fresh = await queryClient.fetchQuery({
            queryKey: patientKeys.evolutionDetail(patient.id, evolutionId),
            queryFn: async () => {
                const { data: response } = await apiClient.get<unknown>(
                    `/patients/${patient.id}/evolutions/${evolutionId}`,
                );
                return patientClinicalEvolutionResponseSchema.parse(response).evolution;
            },
            staleTime: 0,
        });
        return fresh;
    };

    const handleStartEdit = async (evolution: ApiPatientClinicalEvolution) => {
        if (preparingEditId !== null) return;
        const requestId = ++editRequestIdRef.current;
        setPreparingEditId(evolution.id);
        try {
            const latest = await fetchFreshEvolution(evolution.id);
            if (editRequestIdRef.current !== requestId) return;
            setEditingEvolution(latest);
            setReloadVersion((prev) => prev + 1);
            setViewMode('edit');
        } catch (err) {
            if (editRequestIdRef.current !== requestId) return;
            addToast({
                variant: 'error',
                title: 'Não foi possível abrir a evolução para edição',
                description: getApiErrorMessage(err),
            });
        } finally {
            if (editRequestIdRef.current === requestId) {
                setPreparingEditId(null);
            }
        }
    };

    const handleReloadLatest = async () => {
        if (!editingEvolution || isReloadingLatest) return;
        const requestId = ++editRequestIdRef.current;
        setIsReloadingLatest(true);
        try {
            const latest = await fetchFreshEvolution(editingEvolution.id);
            if (editRequestIdRef.current !== requestId) return;
            setEditingEvolution(latest);
            setReloadVersion((prev) => prev + 1);
            addToast({
                variant: 'info',
                title: 'Versão atual carregada',
                description: 'O formulário foi atualizado com os dados mais recentes do servidor.',
            });
        } catch (err) {
            if (editRequestIdRef.current !== requestId) return;
            addToast({
                variant: 'error',
                title: 'Não foi possível recarregar a evolução',
                description: getApiErrorMessage(
                    err,
                    'Suas alterações em tela foram mantidas. Tente novamente em instantes.',
                ),
            });
        } finally {
            if (editRequestIdRef.current === requestId) {
                setIsReloadingLatest(false);
            }
        }
    };

    const handleConfirmDelete = async () => {
        if (!deletingEvolution) return;
        try {
            await deleteMutation.mutateAsync({
                patientId: patient.id,
                evolutionId: deletingEvolution.id,
            });
            addToast({
                variant: 'info',
                title: 'Evolução clínica removida',
                description: 'O registro foi excluído e a remoção registrada na auditoria.',
            });
            setDeletingEvolution(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Não foi possível excluir a evolução clínica',
                description: getApiErrorMessage(err),
            });
        }
    };

    const handleCloseForm = () => {
        if (isReloadingLatest) return;
        editRequestIdRef.current += 1;
        setPreparingEditId(null);
        setViewMode('list');
        setEditingEvolution(null);
    };

    if (
        !isLoading &&
        !isError &&
        !canViewEvolutions &&
        !canCreateEvolution &&
        !canManageEvolutionGrants &&
        effectiveScope === 'none' &&
        !hasActiveGrants &&
        evolutions.length === 0
    ) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" aria-hidden="true" />}
                title="Acesso restrito"
                description="Você precisa de permissão de visualização de evoluções clínicas ou de uma autorização de leitura ativa para acessar esta seção do prontuário."
            />
        );
    }

    if (viewMode === 'create' && canCreateEvolution) {
        return (
            <ClinicalEvolutionForm
                key={`create:${patient.id}`}
                patientId={patient.id}
                currentUserId={currentUser?.id}
                existingEvolution={null}
                availableDepartments={formDepartments}
                defaultDepartmentId={defaultDepartmentId}
                isReloadingLatest={false}
                onReloadLatest={async () => undefined}
                onCancel={handleCloseForm}
                onSaved={handleCloseForm}
            />
        );
    }

    if (viewMode === 'edit' && editingEvolution) {
        return (
            <ClinicalEvolutionForm
                key={`edit:${editingEvolution.id}:${reloadVersion}`}
                patientId={patient.id}
                currentUserId={currentUser?.id}
                existingEvolution={editingEvolution}
                availableDepartments={formDepartments}
                isReloadingLatest={isReloadingLatest}
                onReloadLatest={handleReloadLatest}
                onCancel={handleCloseForm}
                onSaved={handleCloseForm}
            />
        );
    }

    const scopeCopy = VISIBILITY_SCOPE_LABELS[effectiveScope];
    const showExtendedFilters =
        effectiveScope === 'department' || effectiveScope === 'all' || hasActiveGrants;
    const isDeletingThirdParty = Boolean(
        deletingEvolution &&
        currentUser?.id &&
        deletingEvolution.author?.id &&
        deletingEvolution.author.id !== currentUser.id,
    );

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        Evoluções clínicas (SOAP)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Histórico de consultas, evoluções, diagnósticos CID-10 e sinais vitais sob
                        sigilo clínico.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
                    {canManageEvolutionGrants && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setGrantsModalOpen(true)}
                            leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Autorizações de leitura
                        </Button>
                    )}
                    {canCreateEvolution && (
                        <Button
                            type="button"
                            size="sm"
                            disabled={preparingEditId !== null}
                            onClick={() => setViewMode('create')}
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                        >
                            Nova evolução
                        </Button>
                    )}
                </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <Eye
                    className="h-4 w-4 shrink-0 mt-0.5 text-brand-700 dark:text-brand-400"
                    aria-hidden="true"
                />
                <p>
                    <strong className="font-semibold text-slate-900 dark:text-white">
                        Escopo de visualização ({scopeCopy.label}
                        {hasActiveGrants ? ' + concessões ativas' : ''}):
                    </strong>{' '}
                    {scopeCopy.description}
                    {hasActiveGrants
                        ? ' Você também possui autorizações pontuais de leitura concedidas por um administrador (somente leitura).'
                        : ''}
                </p>
            </div>

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <SearchInput
                        surface="subtle"
                        value={filters.search}
                        maxLength={100}
                        onChange={(e) =>
                            setFilters((prev) => ({ ...prev, search: e.target.value }))
                        }
                        placeholder="Buscar por queixa, CID-10 ou texto SOAP..."
                        aria-label="Buscar nas evoluções clínicas"
                        containerClassName="flex-1"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={filters.consultationType}
                            onChange={(e) =>
                                setFilters((prev) => ({
                                    ...prev,
                                    consultationType: e.target.value as
                                        '' | PatientConsultationType,
                                }))
                            }
                            aria-label="Filtrar por tipo de atendimento"
                            className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                            <option value="">Todos os tipos</option>
                            {CONSULTATION_TYPE_OPTIONS.map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>

                        {showExtendedFilters && filterDepartments.length > 0 && (
                            <select
                                value={filters.departmentId}
                                onChange={(e) =>
                                    setFilters((prev) => ({
                                        ...prev,
                                        departmentId: e.target.value,
                                    }))
                                }
                                aria-label="Filtrar por departamento"
                                className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                                <option value="">Todos os departamentos</option>
                                {filterDepartments.map((dept) => (
                                    <option key={dept.id} value={dept.id}>
                                        {dept.name}
                                    </option>
                                ))}
                            </select>
                        )}

                        {showExtendedFilters && (
                            <button
                                type="button"
                                aria-pressed={filters.onlyMine}
                                onClick={() =>
                                    setFilters((prev) => ({ ...prev, onlyMine: !prev.onlyMine }))
                                }
                                className={cn(
                                    'min-h-11 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                                    filters.onlyMine
                                        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/20 dark:text-brand-200'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300',
                                )}
                            >
                                Apenas minhas
                            </button>
                        )}

                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-expanded={showDateFilters}
                            onClick={() => setShowDateFilters((prev) => !prev)}
                            leftIcon={<Filter className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Período
                        </Button>

                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setFilters(INITIAL_FILTERS)}
                                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Limpar
                            </Button>
                        )}
                    </div>
                </div>

                {showDateFilters && (
                    <div className="grid grid-cols-1 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1">
                            <label
                                htmlFor="evolutions-start-date"
                                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                            >
                                Data inicial
                            </label>
                            <input
                                id="evolutions-start-date"
                                type="date"
                                value={filters.startDate}
                                onChange={(e) =>
                                    setFilters((prev) => ({ ...prev, startDate: e.target.value }))
                                }
                                aria-invalid={isDateRangeInvalid || undefined}
                                aria-describedby={
                                    isDateRangeInvalid ? 'evolutions-date-range-error' : undefined
                                }
                                className={cn(
                                    'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                    isDateRangeInvalid
                                        ? 'border-red-500 focus:border-red-600'
                                        : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                                )}
                            />
                        </div>
                        <div className="space-y-1">
                            <label
                                htmlFor="evolutions-end-date"
                                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                            >
                                Data final
                            </label>
                            <input
                                id="evolutions-end-date"
                                type="date"
                                value={filters.endDate}
                                onChange={(e) =>
                                    setFilters((prev) => ({ ...prev, endDate: e.target.value }))
                                }
                                aria-invalid={isDateRangeInvalid || undefined}
                                aria-describedby={
                                    isDateRangeInvalid ? 'evolutions-date-range-error' : undefined
                                }
                                className={cn(
                                    'block w-full min-h-10 rounded-lg border bg-slate-50 px-3 text-xs text-slate-900 focus:bg-white dark:bg-slate-950 dark:text-slate-100',
                                    isDateRangeInvalid
                                        ? 'border-red-500 focus:border-red-600'
                                        : 'border-slate-200 focus:border-brand-600 dark:border-slate-700',
                                )}
                            />
                            {isDateRangeInvalid && (
                                <p
                                    id="evolutions-date-range-error"
                                    role="alert"
                                    className="text-[11px] text-red-600 dark:text-red-400"
                                >
                                    A data final deve ser igual ou posterior à inicial.
                                </p>
                            )}
                        </div>
                    </div>
                )}
                {isDateRangeInvalid && !showDateFilters && (
                    <p
                        id="evolutions-date-range-error"
                        role="alert"
                        className="text-xs text-red-600 dark:text-red-400"
                    >
                        A data final deve ser igual ou posterior à data inicial. Ajuste o período nos
                        filtros para atualizar a listagem.
                    </p>
                )}
            </section>

            {isLoading ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <span>Carregando evoluções clínicas...</span>
                </div>
            ) : isError && evolutions.length === 0 ? (
                <EmptyState
                    icon={
                        <ShieldAlert
                            className="h-6 w-6 text-red-600 dark:text-red-400"
                            aria-hidden="true"
                        />
                    }
                    title="Não foi possível carregar as evoluções clínicas"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : !hasReadAccess && evolutions.length === 0 ? (
                <EmptyState
                    icon={<ClipboardPlus className="h-6 w-6" aria-hidden="true" />}
                    title="Sem permissão de leitura do histórico clínico"
                    description="Seu perfil não permite visualizar evoluções anteriores neste escopo, mas você pode executar as ações habilitadas acima."
                    action={
                        canCreateEvolution ? (
                            <Button
                                size="sm"
                                disabled={preparingEditId !== null}
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setViewMode('create')}
                            >
                                Nova evolução
                            </Button>
                        ) : undefined
                    }
                />
            ) : evolutions.length === 0 ? (
                <EmptyState
                    icon={<ClipboardPlus className="h-6 w-6" aria-hidden="true" />}
                    title={
                        hasActiveFilters
                            ? 'Nenhuma evolução encontrada com os filtros atuais'
                            : 'Nenhuma evolução clínica registrada neste escopo'
                    }
                    description={
                        hasActiveFilters
                            ? 'Ajuste ou limpe os filtros para visualizar outras evoluções disponíveis.'
                            : 'Registre a primeira evolução SOAP deste paciente para iniciar o histórico clínico.'
                    }
                    action={
                        hasActiveFilters ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setFilters(INITIAL_FILTERS)}
                            >
                                Limpar filtros
                            </Button>
                        ) : canCreateEvolution ? (
                            <Button
                                size="sm"
                                disabled={preparingEditId !== null}
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setViewMode('create')}
                            >
                                Nova evolução
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="space-y-4">
                        {evolutions.map((evolution, index) => {
                            const isOwn = Boolean(
                                currentUser?.id && evolution.author?.id === currentUser.id,
                            );
                            const isWithinStaticReadScope =
                                effectiveScope === 'all' ||
                                (effectiveScope === 'department' &&
                                    (isOwn ||
                                        Boolean(
                                            evolution.department?.id &&
                                            myDepartmentIds.has(evolution.department.id),
                                        ))) ||
                                (effectiveScope === 'own' && isOwn);
                            const canEdit =
                                isWithinStaticReadScope &&
                                (canUpdateAllEvolutions || (canUpdateOwnEvolution && isOwn));
                            const canDelete =
                                isWithinStaticReadScope &&
                                (canDeleteAllEvolutions || (canDeleteOwnEvolution && isOwn));
                            return (
                                <ClinicalEvolutionCard
                                    key={evolution.id}
                                    evolution={evolution}
                                    isOwn={isOwn}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    defaultExpanded={index === 0}
                                    isPreparingEdit={preparingEditId === evolution.id}
                                    disableEdit={
                                        preparingEditId !== null && preparingEditId !== evolution.id
                                    }
                                    onEdit={(ev) => void handleStartEdit(ev)}
                                    onDelete={setDeletingEvolution}
                                />
                            );
                        })}
                    </div>

                    {isError && (
                        <div
                            role="alert"
                            className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
                        >
                            <span>
                                Não foi possível carregar mais evoluções: {getApiErrorMessage(error)}
                            </span>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => void fetchNextPage()}
                            >
                                Tentar novamente
                            </Button>
                        </div>
                    )}

                    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {hasNextPage
                                ? `Exibindo ${evolutions.length} evoluções. Há mais registros anteriores disponíveis.`
                                : `Exibindo todas as ${evolutions.length} ${evolutions.length === 1 ? 'evolução encontrada' : 'evoluções encontradas'}.`}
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
                                Carregar mais evoluções
                            </Button>
                        )}
                    </div>
                </>
            )}

            <EvolutionGrantsModal
                open={grantsModalOpen}
                patientId={patient.id}
                patientDisplayName={getPatientDisplayName(patient)}
                departments={resolvedEvolutionDepartments}
                onClose={() => setGrantsModalOpen(false)}
            />

            <ConfirmDialog
                open={Boolean(deletingEvolution)}
                onClose={() => setDeletingEvolution(null)}
                onConfirm={handleConfirmDelete}
                title="Excluir evolução clínica"
                description="Esta ação remove permanentemente o registro SOAP e fica registrada na trilha de auditoria e na timeline."
                confirmLabel="Confirmar exclusão"
                variant="danger"
                loading={deleteMutation.isPending}
            >
                {deletingEvolution && (
                    <div className="space-y-2">
                        <p>
                            Deseja excluir a evolução de{' '}
                            <strong className="font-semibold text-slate-900 dark:text-white">
                                {CONSULTATION_TYPE_LABELS[deletingEvolution.consultationType]}
                            </strong>{' '}
                            registrada em{' '}
                            <span className="font-mono tabular-nums">
                                {formatDateTime(deletingEvolution.occurredAt)}
                            </span>
                            ?
                        </p>
                        {isDeletingThirdParty && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                                Atenção: esta evolução pertence a{' '}
                                <strong>{deletingEvolution.author?.name}</strong>.
                            </p>
                        )}
                    </div>
                )}
            </ConfirmDialog>
        </div>
    );
}

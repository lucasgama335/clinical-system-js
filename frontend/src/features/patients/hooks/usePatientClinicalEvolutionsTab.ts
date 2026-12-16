import { useCurrentUser, useMyDepartments } from '@/features/auth/api/authQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { toLocalDayBoundaryIso } from '@/shared/utils/date';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import {
    fetchPatientClinicalEvolution,
    PATIENT_EVOLUTIONS_DEFAULT_LIMIT,
    useClinicalEvolutionDepartments,
    useDeletePatientClinicalEvolution,
    usePatientClinicalEvolutionsInfinite,
} from '@/features/patients/api/clinicalEvolutionsApi';
import { patientKeys } from '@/features/patients/api/patientKeys';
import type {
    ApiClinicalEvolutionDepartmentOption,
    ApiPatientClinicalEvolution,
    ClinicalEvolutionVisibilityScope,
    PatientConsultationType,
} from '../types';

export type EvolutionViewMode = 'list' | 'create' | 'edit';

export interface EvolutionsFilterState {
    search: string;
    consultationType: '' | PatientConsultationType;
    departmentId: string;
    onlyMine: boolean;
    startDate: string;
    endDate: string;
}

export const INITIAL_EVOLUTION_FILTERS: EvolutionsFilterState = {
    search: '',
    consultationType: '',
    departmentId: '',
    onlyMine: false,
    startDate: '',
    endDate: '',
};

interface UsePatientClinicalEvolutionsTabParams {
    patientId: string;
    canViewEvolutions: boolean;
    canCreateEvolution: boolean;
    canUpdateOwnEvolution: boolean;
    canUpdateAllEvolutions: boolean;
    canManageEvolutionGrants: boolean;
    evolutionVisibilityScope: ClinicalEvolutionVisibilityScope | null;
}

export function usePatientClinicalEvolutionsTab({
    patientId,
    canViewEvolutions,
    canCreateEvolution,
    canUpdateOwnEvolution,
    canUpdateAllEvolutions,
    canManageEvolutionGrants,
    evolutionVisibilityScope,
}: UsePatientClinicalEvolutionsTabParams) {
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
    const [filters, setFilters] = useState<EvolutionsFilterState>(INITIAL_EVOLUTION_FILTERS);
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
    } = usePatientClinicalEvolutionsInfinite(patientId, queryParams, !isDateRangeInvalid);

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
        return queryClient.fetchQuery({
            queryKey: patientKeys.evolutionDetail(patientId, evolutionId),
            queryFn: () => fetchPatientClinicalEvolution(patientId, evolutionId),
            staleTime: 0,
        });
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
                patientId,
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

    const resetFilters = () => setFilters(INITIAL_EVOLUTION_FILTERS);

    return {
        currentUser,
        viewMode,
        setViewMode,
        grantsModalOpen,
        setGrantsModalOpen,
        editingEvolution,
        preparingEditId,
        reloadVersion,
        isReloadingLatest,
        deletingEvolution,
        setDeletingEvolution,
        filters,
        setFilters,
        resetFilters,
        showDateFilters,
        setShowDateFilters,
        isDateRangeInvalid,
        hasActiveFilters,
        evolutions,
        effectiveScope,
        hasActiveGrants,
        hasReadAccess,
        resolvedEvolutionDepartments,
        formDepartments,
        myDepartmentIds,
        filterDepartments,
        defaultDepartmentId,
        isLoading,
        isFetching,
        isFetchingNextPage,
        hasNextPage,
        fetchNextPage,
        isError,
        error,
        refetch,
        isDeleting: deleteMutation.isPending,
        handleStartEdit,
        handleReloadLatest,
        handleConfirmDelete,
        handleCloseForm,
    };
}

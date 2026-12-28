import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import {
    AsyncSearchCombobox,
    type AsyncSearchComboboxOption,
} from '@/shared/components/ui/AsyncSearchCombobox';
import { Button } from '@/shared/components/ui/Button';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Select } from '@/shared/components/ui/FormFields';
import { Pagination } from '@/shared/components/ui/Pagination';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { Building2, Edit2, Loader2, Plus, ShieldAlert, Stethoscope, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    useClinicalServicesList,
    useDeleteClinicalService,
    useFinancialLinkableProfessionals,
    useFinancialServiceDepartments,
} from '../api/financialApi';
import type { ApiClinicalService, ClinicalServiceCategory, ClinicalServiceType } from '../types';
import {
    CLINICAL_SERVICE_CATEGORY_BADGE_CLASSES,
    CLINICAL_SERVICE_CATEGORY_LABELS,
    CLINICAL_SERVICE_TYPE_LABELS,
    formatCentsToBRL,
} from '../utils/money';
import { ClinicalServiceFormModal } from './ClinicalServiceFormModal';

function normalizeTextForSearch(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

export function ClinicalServicesSection() {
    const addToast = useAppStore((s) => s.addToast);
    const { can } = useMyPermissions();
    const canManage = can(PERMISSIONS.SERVICES_MANAGE);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search, 300);
    const [categoryFilter, setCategoryFilter] = useState<'' | ClinicalServiceCategory>('');
    const [serviceTypeFilter, setServiceTypeFilter] = useState<'' | ClinicalServiceType>('');
    const [departmentFilter, setDepartmentFilter] = useState('');
    const [departmentSearch, setDepartmentSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [modalOpen, setModalOpen] = useState(false);
    const [editingService, setEditingService] = useState<ApiClinicalService | null>(null);
    const [deletingService, setDeletingService] = useState<ApiClinicalService | null>(null);
    const { data: departments = [] } = useFinancialServiceDepartments();
    const { data: professionals = [] } = useFinancialLinkableProfessionals();

    const selectedDepartmentOption: AsyncSearchComboboxOption | null = useMemo(() => {
        if (!departmentFilter) return null;
        const matched = departments.find((d) => d.id === departmentFilter);
        if (!matched) return null;
        return { id: matched.id, label: matched.name };
    }, [departmentFilter, departments]);

    const filteredDepartmentOptions: AsyncSearchComboboxOption[] = useMemo(() => {
        const needle = normalizeTextForSearch(departmentSearch);
        if (!needle) return [];
        return departments
            .filter((d) => normalizeTextForSearch(d.name).includes(needle))
            .map((d) => ({ id: d.id, label: d.name }));
    }, [departmentSearch, departments]);

    const queryParams = {
        page,
        limit: 15,
        search: debouncedSearch.trim() || undefined,
        category: categoryFilter || undefined,
        serviceType: serviceTypeFilter || undefined,
        departmentId: departmentFilter || undefined,
        isActive: statusFilter === 'all' ? undefined : statusFilter === 'active',
    };
    const { data, isLoading, isFetching, isError, error, refetch } =
        useClinicalServicesList(queryParams);
    const deleteMutation = useDeleteClinicalService();
    const services = data?.services ?? [];
    const meta = data?.meta;
    const handleConfirmDelete = async () => {
        if (!deletingService) return;
        try {
            await deleteMutation.mutateAsync(deletingService.id);
            addToast({
                variant: 'success',
                title: 'Serviço excluído',
                description: `${deletingService.name} foi removido do catálogo.`,
            });
            setDeletingService(null);
        } catch (err) {
            addToast({
                variant: 'error',
                title: 'Falha ao excluir serviço',
                description: getApiErrorMessage(err),
            });
        }
    };
    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                            Catálogo de Serviços Clínicos
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Cadastre consultas, exames, procedimentos e sessões com tabela à vista,
                            a prazo e custo dedutível de material/laboratório.
                        </p>
                    </div>
                    {canManage && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => {
                                setEditingService(null);
                                setModalOpen(true);
                            }}
                        >
                            Novo serviço
                        </Button>
                    )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-start">
                    <div className="sm:col-span-2 space-y-1.5">
                        <label
                            htmlFor="filter-service-search"
                            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
                        >
                            Buscar serviço
                        </label>
                        <SearchInput
                            id="filter-service-search"
                            surface="subtle"
                            placeholder="Buscar serviço por nome..."
                            loading={isFetching && !isLoading}
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setPage(1);
                            }}
                        />
                    </div>
                    <Select
                        id="filter-service-category"
                        label="Categoria"
                        value={categoryFilter}
                        onChange={(e) => {
                            setCategoryFilter(e.target.value as '' | ClinicalServiceCategory);
                            setPage(1);
                        }}
                    >
                        <option value="">Todas as categorias</option>
                        {Object.entries(CLINICAL_SERVICE_CATEGORY_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <Select
                        id="filter-service-type"
                        label="Tipo de serviço"
                        value={serviceTypeFilter}
                        onChange={(e) => {
                            setServiceTypeFilter(e.target.value as '' | ClinicalServiceType);
                            setPage(1);
                        }}
                    >
                        <option value="">Todos os tipos</option>
                        {Object.entries(CLINICAL_SERVICE_TYPE_LABELS).map(([val, label]) => (
                            <option key={val} value={val}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <AsyncSearchCombobox
                        label="Departamento"
                        minSearchLength={1}
                        searchValue={departmentSearch}
                        onSearchChange={setDepartmentSearch}
                        selectedOption={selectedDepartmentOption}
                        onSelect={(option) => {
                            setDepartmentFilter(option?.id ?? '');
                            setPage(1);
                        }}
                        options={filteredDepartmentOptions}
                        placeholder="Digite o departamento..."
                        emptyMessage="Nenhum departamento encontrado."
                        icon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    />
                    <Select
                        id="filter-service-status"
                        label="Situação"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                            setPage(1);
                        }}
                    >
                        <option value="all">Todos</option>
                        <option value="active">Somente ativos</option>
                        <option value="inactive">Somente inativos</option>
                    </Select>
                </div>
            </div>
            {isLoading ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando serviços...</span>
                </div>
            ) : isError ? (
                <EmptyState
                    icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                    title="Não foi possível carregar o catálogo"
                    description={getApiErrorMessage(error)}
                    action={
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                            Tentar novamente
                        </Button>
                    }
                />
            ) : services.length === 0 ? (
                <EmptyState
                    icon={<Stethoscope className="h-6 w-6" aria-hidden="true" />}
                    title="Nenhum serviço encontrado"
                    description="Cadastre consultas, exames, procedimentos ou sessões para utilizá-los na agenda e no faturamento."
                    action={
                        canManage ? (
                            <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => {
                                    setEditingService(null);
                                    setModalOpen(true);
                                }}
                            >
                                Cadastrar primeiro serviço
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <>
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    <th className="py-3 px-4">Serviço</th>
                                    <th className="py-3 px-4">Categoria</th>
                                    <th className="py-3 px-4">Tipo</th>
                                    <th className="py-3 px-4">Vínculos</th>
                                    <th className="py-3 px-4 text-right">À Vista</th>
                                    <th className="py-3 px-4 text-right">A Prazo</th>
                                    <th className="py-3 px-4 text-right">Material/Lab</th>
                                    <th className="py-3 px-4">Status</th>
                                    {canManage && <th className="py-3 px-4 text-right">Ações</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                                {services.map((service) => (
                                    <tr
                                        key={service.id}
                                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                                    >
                                        <td className="py-3 px-4">
                                            <div className="font-medium text-slate-900 dark:text-white">
                                                {service.name}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4">
                                            <span
                                                className={cn(
                                                    'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                                    CLINICAL_SERVICE_CATEGORY_BADGE_CLASSES[
                                                        service.category
                                                    ],
                                                )}
                                            >
                                                {CLINICAL_SERVICE_CATEGORY_LABELS[service.category]}
                                            </span>
                                        </td>
                                        <td className="py-3 px-4">
                                            {service.serviceType ? (
                                                <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                    {
                                                        CLINICAL_SERVICE_TYPE_LABELS[
                                                            service.serviceType
                                                        ]
                                                    }
                                                </span>
                                            ) : (
                                                <span className="text-xs text-slate-400 dark:text-slate-500">
                                                    —
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                            {service.departments.length === 0 &&
                                            service.professionals.length === 0 ? (
                                                <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                                    Geral (todos)
                                                </span>
                                            ) : (
                                                <div className="flex flex-wrap gap-1">
                                                    {service.departments.slice(0, 2).map((dept) => (
                                                        <span
                                                            key={`dept-${dept.id}`}
                                                            className="inline-flex rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200"
                                                        >
                                                            {dept.name}
                                                        </span>
                                                    ))}
                                                    {service.departments.length > 2 && (
                                                        <span className="inline-flex rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200">
                                                            +{service.departments.length - 2} dept.
                                                        </span>
                                                    )}
                                                    {service.professionals
                                                        .slice(0, 2)
                                                        .map((prof) => (
                                                            <span
                                                                key={`prof-${prof.id}`}
                                                                className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                                                            >
                                                                {prof.name}
                                                            </span>
                                                        ))}
                                                    {service.professionals.length > 2 && (
                                                        <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                                                            +{service.professionals.length - 2}{' '}
                                                            prof.
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                                            {formatCentsToBRL(service.cashPriceCents)}
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                            {formatCentsToBRL(service.installmentPriceCents)}
                                        </td>
                                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                            {service.defaultMaterialCostCents > 0
                                                ? formatCentsToBRL(service.defaultMaterialCostCents)
                                                : '—'}
                                        </td>
                                        <td className="py-3 px-4">
                                            <span
                                                className={cn(
                                                    'inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    service.isActive
                                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
                                                )}
                                            >
                                                {service.isActive ? 'Ativo' : 'Inativo'}
                                            </span>
                                        </td>
                                        {canManage && (
                                            <td className="py-3 px-4 text-right">
                                                <div className="inline-flex items-center gap-1">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        aria-label={`Editar ${service.name}`}
                                                        onClick={() => {
                                                            setEditingService(service);
                                                            setModalOpen(true);
                                                        }}
                                                    >
                                                        <Edit2
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        aria-label={`Excluir ${service.name}`}
                                                        className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                                                        onClick={() => setDeletingService(service)}
                                                    >
                                                        <Trash2
                                                            className="h-3.5 w-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    </Button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {meta && (
                        <Pagination
                            page={meta.page}
                            totalPages={meta.totalPages}
                            onPageChange={setPage}
                        />
                    )}
                </>
            )}
            <ClinicalServiceFormModal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                editingService={editingService}
                departments={departments}
                professionals={professionals}
            />
            <ConfirmDialog
                open={deletingService !== null}
                onClose={() => setDeletingService(null)}
                onConfirm={() => void handleConfirmDelete()}
                title="Excluir serviço clínico?"
                description={`Tem certeza que deseja excluir "${deletingService?.name ?? ''}"? Esta ação é registrada na auditoria e não poderá ser desfeita.`}
                confirmLabel="Excluir serviço"
                cancelLabel="Cancelar"
                variant="danger"
                loading={deleteMutation.isPending}
            />
        </div>
    );
}

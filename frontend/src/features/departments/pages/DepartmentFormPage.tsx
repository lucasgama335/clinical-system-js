import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import {
    permissionKeys,
    usePermissionCatalog,
} from '@/features/permissions/api/permissionsQueries';
import type {
    ApiPermission,
    PaginatedPermissionsCatalogResponse,
} from '@/features/permissions/types';
import { PermissionTemplateApplyModal } from '@/features/permissions/components/PermissionTemplateApplyModal';
import { extractPermissionResource } from '@/features/permissions/utils/permissionUtils';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeWords } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
    ArrowLeft,
    ArrowRight,
    Building2,
    Check,
    Loader2,
    Plus,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import { useMemo, useState, type FocusEvent } from 'react';
import { useForm, useWatch, type FieldErrors } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import {
    useCreateDepartment,
    useDepartmentDetail,
    useUpdateDepartment,
} from '../api/departmentsQueries';
import { DepartmentPermissionsSelector } from '../components/DepartmentPermissionsSelector';
import { DepartmentSummaryAside } from '../components/DepartmentSummaryAside';
import { departmentSchema, type DepartmentFormValues } from '../schemas/departmentSchemas';
import type { ApiDepartmentWithPermissions } from '../types';

interface DepartmentFormContentProps {
    departmentId?: string;
    departmentDetail?: ApiDepartmentWithPermissions;
    canViewPermissions: boolean;
    can: (permissionCode: string) => boolean;
}

type DepartmentTab = 'identification' | 'permissions';

function DepartmentFormContent({
    departmentId,
    departmentDetail,
    canViewPermissions,
    can,
}: DepartmentFormContentProps) {
    const isEditing = Boolean(departmentId);
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);

    const [activeTab, setActiveTab] = useState<DepartmentTab>('identification');
    const [permSearch, setPermSearch] = useState('');
    const debouncedPermSearch = useDebounce(permSearch.trim(), 250);
    const [permissionResource, setPermissionResource] = useState('all');
    const [permissionsPage, setPermissionsPage] = useState(1);
    const [templateModalOpen, setTemplateModalOpen] = useState(false);

    const {
        data: catalogData,
        isLoading: loadingOptions,
        isFetching: fetchingOptions,
        isError: optionsError,
        error: optionsErrorObj,
        refetch: refetchOptions,
    } = usePermissionCatalog(
        {
            page: permissionsPage,
            limit: 25,
            search: debouncedPermSearch,
            resource: permissionResource === 'all' ? undefined : permissionResource,
        },
        canViewPermissions,
    );
    const optionPermissions = useMemo(
        () => catalogData?.permissions ?? [],
        [catalogData?.permissions],
    );
    const permissionsMeta = catalogData?.meta;
    const permissionResources = useMemo(
        () => catalogData?.resources ?? [],
        [catalogData?.resources],
    );

    const createMutation = useCreateDepartment();
    const updateMutation = useUpdateDepartment();

    const serverValues = useMemo<DepartmentFormValues>(
        () => ({
            name: departmentDetail?.name ?? '',
            description: departmentDetail?.description ?? '',
            permissions: (departmentDetail?.permissions ?? []).map((p) => p.id),
            hideInExternalMessages: departmentDetail?.hideInExternalMessages ?? false,
        }),
        [
            departmentDetail?.name,
            departmentDetail?.description,
            departmentDetail?.permissions,
            departmentDetail?.hideInExternalMessages,
        ],
    );

    const form = useForm<DepartmentFormValues>({
        resolver: zodResolver(departmentSchema),
        values: serverValues,
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });

    const watchedName = useWatch({ control: form.control, name: 'name' }) ?? '';
    const watchedDescription = useWatch({ control: form.control, name: 'description' }) ?? '';
    const watchedPermissions = useWatch({ control: form.control, name: 'permissions' });
    const watchedHideInExternalMessages =
        useWatch({ control: form.control, name: 'hideInExternalMessages' }) ?? false;
    const selectedPermissionIds = useMemo(() => watchedPermissions ?? [], [watchedPermissions]);

    // Combina permissões do detalhe com todas as páginas do catálogo já carregadas no cache
    const knownPermissionsById = useMemo(() => {
        const map = new Map<string, ApiPermission>();
        const cachedCatalogQueries = queryClient.getQueriesData<PaginatedPermissionsCatalogResponse>({
            queryKey: permissionKeys.catalogAll(),
        });

        for (const [, pageData] of cachedCatalogQueries) {
            for (const permission of pageData?.permissions ?? []) {
                map.set(permission.id, permission);
            }
        }
        for (const p of departmentDetail?.permissions ?? []) {
            map.set(p.id, p);
        }
        for (const p of optionPermissions) {
            map.set(p.id, p);
        }
        return map;
    }, [queryClient, departmentDetail?.permissions, optionPermissions]);

    const selectedKnownPermissions = useMemo(
        () =>
            selectedPermissionIds
                .map((id) => knownPermissionsById.get(id))
                .filter((permission): permission is ApiPermission => Boolean(permission)),
        [selectedPermissionIds, knownPermissionsById],
    );

    const selectedSummaryByResource = useMemo(() => {
        const counts = new Map<string, number>();

        for (const permId of selectedPermissionIds) {
            const perm = knownPermissionsById.get(permId);
            const resource = perm ? extractPermissionResource(perm.code) : 'outras';
            counts.set(resource, (counts.get(resource) ?? 0) + 1);
        }

        return Array.from(counts.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [selectedPermissionIds, knownPermissionsById]);

    const { onBlur: handleNameBlur, ...nameField } = form.register('name');
    const { onBlur: handleDescriptionBlur, ...descriptionField } = form.register('description');

    const handleCapitalizeOnBlur = (
        fieldName: 'name' | 'description',
        rhfOnBlur: (
            event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
        ) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            const formatted = capitalizeWords(event.target.value);
            if (formatted !== event.target.value) {
                form.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        form.formState.isSubmitted || Boolean(form.formState.errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const togglePermissionId = (permId: string) => {
        const next = new Set(form.getValues('permissions'));
        if (next.has(permId)) {
            next.delete(permId);
        } else {
            next.add(permId);
        }
        form.setValue('permissions', Array.from(next), { shouldDirty: true, shouldValidate: true });
    };

    const toggleResourceGroup = (perms: readonly ApiPermission[]) => {
        const manageable = perms.filter((p) => can(p.code));
        if (manageable.length === 0) return;

        const current = new Set(form.getValues('permissions'));
        const allManageableSelected = manageable.every((p) => current.has(p.id));

        for (const p of manageable) {
            if (allManageableSelected) {
                current.delete(p.id);
            } else {
                current.add(p.id);
            }
        }

        form.setValue('permissions', Array.from(current), {
            shouldDirty: true,
            shouldValidate: true,
        });
    };

    const handleApplyTemplate = (permissions: ApiPermission[]) => {
        form.setValue(
            'permissions',
            permissions.map((permission) => permission.id),
            { shouldDirty: true, shouldValidate: true },
        );
        addToast({
            variant: 'success',
            title: 'Modelo aplicado',
            description: `${permissions.length} ${permissions.length === 1 ? 'permissão copiada' : 'permissões copiadas'} para o departamento. Salve para confirmar.`,
        });
    };

    const handleInvalidSubmit = (formErrors: FieldErrors<DepartmentFormValues>) => {
        if (formErrors.name || formErrors.description) {
            setActiveTab('identification');
        }
    };

    const onSubmit = async (values: DepartmentFormValues) => {
        const normalizedDescription = values.description ? values.description : null;

        try {
            if (isEditing && departmentId) {
                await updateMutation.mutateAsync({
                    id: departmentId,
                    payload: {
                        name: values.name,
                        description: normalizedDescription,
                        hideInExternalMessages: values.hideInExternalMessages,
                        // Sem permissions:show, omitimos o campo para preservar vínculos existentes no servidor
                        ...(canViewPermissions ? { permissions: values.permissions } : {}),
                    },
                });
                addToast({
                    variant: 'success',
                    title: 'Departamento atualizado',
                    description: `${values.name} foi salvo com sucesso.`,
                });
            } else {
                await createMutation.mutateAsync({
                    name: values.name,
                    description: normalizedDescription,
                    hideInExternalMessages: values.hideInExternalMessages,
                    ...(canViewPermissions ? { permissions: values.permissions } : {}),
                });
                addToast({
                    variant: 'success',
                    title: 'Departamento criado',
                    description: `${values.name} já está disponível para vinculação de usuários.`,
                });
            }

            navigate(APP_ROUTES.departments);
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (isApiErrorStatus(err, 409)) {
                setActiveTab('identification');
                form.setError('name', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: isEditing
                    ? 'Não foi possível atualizar o departamento'
                    : 'Não foi possível criar o departamento',
                description: message,
            });
        }
    };

    const isSubmitting = createMutation.isPending || updateMutation.isPending;
    const hasIdentificationErrors = Boolean(
        form.formState.errors.name || form.formState.errors.description,
    );

    return (
        <div className="space-y-6">
            <section className="space-y-3">
                <Link
                    to={APP_ROUTES.departments}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Departamentos</span>
                </Link>

                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {isEditing ? 'Editar departamento' : 'Novo departamento'}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {isEditing
                            ? 'Atualize a identificação e o conjunto de permissões herdadas pelos membros desta área.'
                            : 'Crie uma área organizacional e selecione quais permissões seus integrantes herdarão.'}
                    </p>
                </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                <form
                    onSubmit={form.handleSubmit(onSubmit, handleInvalidSubmit)}
                    noValidate
                    className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                >
                    <nav
                        role="tablist"
                        aria-label="Seções do departamento"
                        className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-5 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'identification'}
                            onClick={() => setActiveTab('identification')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'identification'
                                    ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Identificação</span>
                            {hasIdentificationErrors && (
                                <span
                                    aria-label="Contém campos inválidos"
                                    className="h-2 w-2 rounded-full bg-red-500"
                                />
                            )}
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'permissions'}
                            onClick={() => setActiveTab('permissions')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'permissions'
                                    ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Permissões</span>
                            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {selectedPermissionIds.length}
                            </span>
                        </button>
                    </nav>

                    {/* Aba 1: Identificação */}
                    <div
                        role="tabpanel"
                        className={cn(
                            'p-5 sm:p-6 space-y-5',
                            activeTab !== 'identification' && 'hidden',
                        )}
                    >
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Identificação
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Nome único e descrição das responsabilidades da equipe.
                            </p>
                        </div>

                        <Input
                            label="Nome do departamento"
                            placeholder="Ex.: Odontologia, Financeiro, Recepção"
                            requiredMark
                            error={form.formState.errors.name?.message}
                            {...nameField}
                            onBlur={handleCapitalizeOnBlur('name', handleNameBlur)}
                        />

                        <Textarea
                            label="Descrição"
                            placeholder="Descreva brevemente o escopo de atuação da área (opcional)..."
                            rows={4}
                            error={form.formState.errors.description?.message}
                            {...descriptionField}
                            onBlur={handleCapitalizeOnBlur('description', handleDescriptionBlur)}
                        />

                        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Ocultar nome em mensagens externas
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Quando ativado, mensagens de WhatsApp para pacientes não exibem
                                    o nome deste departamento (a variável {'{{departamento}}'} passa
                                    a mostrar o nome da clínica). Útil para áreas cujo nome pode
                                    revelar informação sensível, como Psiquiatria.
                                </p>
                            </div>
                            <Switch
                                checked={watchedHideInExternalMessages}
                                onChange={(checked) =>
                                    form.setValue('hideInExternalMessages', checked, {
                                        shouldDirty: true,
                                        shouldValidate: true,
                                    })
                                }
                                ariaLabel="Ocultar nome do departamento em mensagens externas"
                            />
                        </div>
                    </div>

                    {/* Aba 2: Permissões */}
                    <div role="tabpanel" className={cn(activeTab !== 'permissions' && 'hidden')}>
                        <DepartmentPermissionsSelector
                            embedded
                            canViewPermissions={canViewPermissions}
                            can={can}
                            searchInput={permSearch}
                            onSearchChange={(value) => {
                                setPermSearch(value);
                                setPermissionsPage(1);
                            }}
                            optionPermissions={optionPermissions}
                            meta={permissionsMeta}
                            resources={permissionResources}
                            resourceFilter={permissionResource}
                            onResourceFilterChange={(resource) => {
                                setPermissionResource(resource);
                                setPermissionsPage(1);
                            }}
                            onPageChange={setPermissionsPage}
                            isLoading={loadingOptions}
                            isFetching={fetchingOptions}
                            isError={optionsError}
                            errorMessage={getApiErrorMessage(optionsErrorObj)}
                            onRetry={() => void refetchOptions()}
                            selectedPermissionIds={selectedPermissionIds}
                            selectedPermissions={selectedKnownPermissions}
                            onTogglePermission={togglePermissionId}
                            onToggleResourceGroup={toggleResourceGroup}
                            onApplyTemplate={
                                canViewPermissions ? () => setTemplateModalOpen(true) : undefined
                            }
                        />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                        <div className="flex items-center gap-2">
                            {activeTab === 'identification' ? (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    rightIcon={
                                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setActiveTab('permissions')}
                                >
                                    Configurar permissões
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={
                                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setActiveTab('identification')}
                                >
                                    Voltar para identificação
                                </Button>
                            )}
                        </div>
                        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={isSubmitting}
                                onClick={() => navigate(APP_ROUTES.departments)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                loading={isSubmitting}
                                leftIcon={
                                    isEditing ? (
                                        <Check className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                    )
                                }
                            >
                                {isEditing ? 'Salvar alterações' : 'Criar departamento'}
                            </Button>
                        </div>
                    </div>
                </form>

                <DepartmentSummaryAside
                    name={watchedName}
                    description={watchedDescription}
                    selectedCount={selectedPermissionIds.length}
                    summaryByResource={selectedSummaryByResource}
                />
            </div>

            {templateModalOpen && (
                <PermissionTemplateApplyModal
                    open
                    mode="department"
                    canManagePermission={can}
                    onClose={() => setTemplateModalOpen(false)}
                    onApply={handleApplyTemplate}
                />
            )}
        </div>
    );
}

export function DepartmentFormPage() {
    const { departmentId } = useParams<{ departmentId?: string }>();
    const isEditing = Boolean(departmentId);

    const { isLoading: loadingMyPermissions, can } = useMyPermissions();
    const canAccessForm = isEditing
        ? can(PERMISSIONS.DEPARTMENTS_SHOW) && can(PERMISSIONS.DEPARTMENTS_UPDATE)
        : can(PERMISSIONS.DEPARTMENTS_CREATE);
    const canViewPermissions = can(PERMISSIONS.PERMISSIONS_SHOW);

    const {
        data: departmentDetail,
        isLoading: loadingDetail,
        isError: detailError,
        error: detailErrorObj,
    } = useDepartmentDetail(departmentId, isEditing && !loadingMyPermissions && canAccessForm);

    if (loadingMyPermissions || (isEditing && loadingDetail)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>
                    {isEditing
                        ? 'Carregando dados do departamento...'
                        : 'Verificando permissões...'}
                </span>
            </div>
        );
    }

    if (!canAccessForm) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você precisa das permissões departments:show e departments:update para editar departamentos.'
                        : 'Você precisa da permissão departments:create para criar novos departamentos.'
                }
                action={
                    <Link to={APP_ROUTES.departments}>
                        <Button variant="secondary" size="sm">
                            Voltar para Departamentos
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !departmentDetail)) {
        return (
            <EmptyState
                icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
                title="Departamento não encontrado"
                description={getApiErrorMessage(
                    detailErrorObj,
                    'O departamento solicitado não está disponível ou foi removido.',
                )}
                action={
                    <Link to={APP_ROUTES.departments}>
                        <Button variant="secondary" size="sm">
                            Voltar para Departamentos
                        </Button>
                    </Link>
                }
            />
        );
    }

    return (
        <DepartmentFormContent
            key={departmentId ?? 'new'}
            departmentId={departmentId}
            departmentDetail={departmentDetail}
            canViewPermissions={canViewPermissions}
            can={can}
        />
    );
}

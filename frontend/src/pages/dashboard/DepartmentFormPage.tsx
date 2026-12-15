import { useMyPermissions } from '@/hooks/useAuthQueries';
import {
    useCreateDepartment,
    useDepartmentDetail,
    useUpdateDepartment,
} from '@/hooks/useDepartmentsQueries';
import { usePermissionOptions, type ApiPermission } from '@/hooks/usePermissionsQueries';
import { getApiErrorMessage } from '@/lib/api';
import { departmentSchema, type DepartmentFormValues } from '@/lib/validation';
import { useAppStore } from '@/store/useAppStore';
import { capitalizeWords } from '@/utils/capitalizeWords';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
    ArrowLeft,
    Building2,
    Check,
    Loader2,
    Lock,
    Plus,
    Search,
    ShieldAlert,
    ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FocusEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Textarea } from '../../components/ui/FormFields';
import { Switch } from '../../components/ui/Switch';

function extractResource(code: string): string {
    const [resource] = code.split(':');
    return resource || 'geral';
}

export function DepartmentFormPage() {
    const { departmentId } = useParams<{ departmentId?: string }>();
    const isEditing = Boolean(departmentId);
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);

    const { isLoading: loadingMyPermissions, can } = useMyPermissions();
    const canAccessForm = isEditing
        ? can('departments:show') && can('departments:update')
        : can('departments:create');
    const canViewPermissions = can('permissions:show');

    const {
        data: departmentDetail,
        isLoading: loadingDetail,
        isError: detailError,
        error: detailErrorObj,
    } = useDepartmentDetail(departmentId, isEditing && !loadingMyPermissions && canAccessForm);

    const [permSearch, setPermSearch] = useState('');
    const [debouncedPermSearch, setDebouncedPermSearch] = useState('');

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedPermSearch(permSearch.trim());
        }, 250);
        return () => window.clearTimeout(timer);
    }, [permSearch]);

    const {
        data: optionPermissions = [],
        isLoading: loadingOptions,
        isFetching: fetchingOptions,
    } = usePermissionOptions(
        debouncedPermSearch,
        !loadingMyPermissions && canAccessForm && canViewPermissions,
    );

    const createMutation = useCreateDepartment();
    const updateMutation = useUpdateDepartment();

    const form = useForm<DepartmentFormValues>({
        resolver: zodResolver(departmentSchema),
        defaultValues: {
            name: '',
            description: '',
            permissions: [],
        },
    });

    useEffect(() => {
        if (isEditing && departmentDetail) {
            form.reset({
                name: departmentDetail.name,
                description: departmentDetail.description ?? '',
                permissions: (departmentDetail.permissions ?? []).map((p) => p.id),
            });
        }
    }, [isEditing, departmentDetail, form]);

    const watchedName = useWatch({ control: form.control, name: 'name' });
    const watchedDescription = useWatch({ control: form.control, name: 'description' });
    const watchedPermissions = useWatch({ control: form.control, name: 'permissions' });

    const formattedPreviewName = capitalizeWords(watchedName ?? '');
    const formattedPreviewDescription = capitalizeWords(watchedDescription ?? '');

    const selectedPermissionIds = useMemo(() => watchedPermissions ?? [], [watchedPermissions]);
    const selectedSet = useMemo(() => new Set(selectedPermissionIds), [selectedPermissionIds]);

    // Deriva o mapa de permissões conhecidas a partir do detalhe do departamento e das opções carregadas
    const knownPermissionsById = useMemo(() => {
        const map = new Map<string, ApiPermission>();
        for (const p of departmentDetail?.permissions ?? []) {
            map.set(p.id, p);
        }
        for (const p of optionPermissions) {
            map.set(p.id, p);
        }
        return map;
    }, [departmentDetail?.permissions, optionPermissions]);

    // Agrupa as permissões retornadas pela busca atual no servidor
    const groupedPermissions = useMemo(() => {
        const map = new Map<string, ApiPermission[]>();
        for (const perm of optionPermissions) {
            const resource = extractResource(perm.code);
            const list = map.get(resource) ?? [];
            list.push(perm);
            map.set(resource, list);
        }

        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [optionPermissions]);

    // Resumo lateral considera todos os IDs selecionados, mesmo os que não estão na página/filtro atual
    const selectedSummaryByResource = useMemo(() => {
        const counts = new Map<string, number>();

        for (const permId of selectedPermissionIds) {
            const perm = knownPermissionsById.get(permId);
            const resource = perm ? extractResource(perm.code) : 'outras';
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

    const toggleResourceGroup = (perms: ApiPermission[]) => {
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

    const onSubmit = async (values: DepartmentFormValues) => {
        const normalizedDescription = values.description ? values.description : null;

        try {
            if (isEditing && departmentId) {
                await updateMutation.mutateAsync({
                    id: departmentId,
                    payload: {
                        name: values.name,
                        description: normalizedDescription,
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
                    ...(canViewPermissions ? { permissions: values.permissions } : {}),
                });
                addToast({
                    variant: 'success',
                    title: 'Departamento criado',
                    description: `${values.name} já está disponível para vinculação de usuários.`,
                });
            }

            navigate('/app/departamentos');
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (axios.isAxiosError(err) && err.response?.status === 409) {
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
                    <Link to="/app/departamentos">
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
                    <Link to="/app/departamentos">
                        <Button variant="secondary" size="sm">
                            Voltar para Departamentos
                        </Button>
                    </Link>
                }
            />
        );
    }

    return (
        <div className="space-y-6">
            {/* Back navigation + Title */}
            <section className="space-y-3">
                <Link
                    to="/app/departamentos"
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
                {/* Main Form Surface */}
                <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    noValidate
                    className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                >
                    {/* Section 1: Basic Info */}
                    <div className="p-5 sm:p-6 space-y-5">
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                01. Identificação
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Nome único e descrição das responsabilidades da equipe.
                            </p>
                        </div>

                        <Input
                            label="Nome do departamento"
                            placeholder="Ex.: Engenharia, Financeiro, Suporte"
                            requiredMark
                            error={form.formState.errors.name?.message}
                            {...nameField}
                            onBlur={handleCapitalizeOnBlur('name', handleNameBlur)}
                        />

                        <Textarea
                            label="Descrição"
                            placeholder="Descreva brevemente o escopo de atuação da área (opcional)..."
                            rows={3}
                            error={form.formState.errors.description?.message}
                            {...descriptionField}
                            onBlur={handleCapitalizeOnBlur('description', handleDescriptionBlur)}
                        />
                    </div>

                    {/* Section 2: Permissions Matrix */}
                    <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                    02. Permissões do departamento
                                </h2>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    Usuários vinculados a este departamento herdam automaticamente
                                    as permissões selecionadas.
                                </p>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                                {selectedPermissionIds.length} selecionada
                                {selectedPermissionIds.length === 1 ? '' : 's'}
                            </span>
                        </div>

                        {!canViewPermissions ? (
                            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                                <Lock
                                    className="h-4 w-4 shrink-0 mt-0.5 text-slate-400"
                                    aria-hidden="true"
                                />
                                <span>
                                    Você não possui a permissão{' '}
                                    <code className="font-mono">permissions:show</code> para listar
                                    o catálogo. Ao salvar, as permissões já vinculadas a este
                                    departamento serão preservadas intactas.
                                </span>
                            </div>
                        ) : loadingOptions ? (
                            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span>Carregando permissões...</span>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="relative">
                                    <Search
                                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                        aria-hidden="true"
                                    />
                                    <input
                                        type="search"
                                        value={permSearch}
                                        onChange={(e) => setPermSearch(e.target.value)}
                                        placeholder="Buscar por código (ex.: users, departments:create)..."
                                        aria-label="Buscar permissões por código"
                                        className="block w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    />
                                    {fetchingOptions && !loadingOptions && (
                                        <Loader2
                                            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                                            aria-hidden="true"
                                        />
                                    )}
                                </div>

                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Exibindo até 30 resultados por busca. Digite um prefixo ou
                                    código para localizar permissões específicas.
                                </p>

                                {groupedPermissions.length === 0 ? (
                                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                        {debouncedPermSearch
                                            ? 'Nenhuma permissão corresponde ao código informado.'
                                            : 'Nenhuma permissão cadastrada no catálogo ainda.'}
                                    </p>
                                ) : (
                                    <div className="space-y-4">
                                        {groupedPermissions.map(([resource, perms]) => {
                                            const manageable = perms.filter((p) => can(p.code));
                                            const allManageableSelected =
                                                manageable.length > 0 &&
                                                manageable.every((p) => selectedSet.has(p.id));

                                            return (
                                                <div
                                                    key={resource}
                                                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                                                >
                                                    <div className="flex items-center justify-between gap-2 bg-slate-50/90 px-4 py-2.5 border-b border-slate-200 dark:bg-slate-950/60 dark:border-slate-800">
                                                        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                                                            {resource}
                                                        </span>
                                                        {manageable.length > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    toggleResourceGroup(perms)
                                                                }
                                                                className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                                            >
                                                                {allManageableSelected
                                                                    ? 'Desmarcar grupo'
                                                                    : 'Selecionar grupo'}
                                                            </button>
                                                        )}
                                                    </div>

                                                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                                                        {perms.map((perm) => {
                                                            const checked = selectedSet.has(
                                                                perm.id,
                                                            );
                                                            const canToggle = can(perm.code);

                                                            return (
                                                                <div
                                                                    key={perm.id}
                                                                    className="flex items-center justify-between gap-4 px-4 py-3"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <div className="flex items-center gap-1.5">
                                                                            <code className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                                                {perm.code}
                                                                            </code>
                                                                            {!canToggle && (
                                                                                <Lock
                                                                                    className="h-3 w-3 text-slate-400 shrink-0"
                                                                                    aria-label="Você não possui esta permissão para alterá-la"
                                                                                />
                                                                            )}
                                                                        </div>
                                                                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                                            {perm.description}
                                                                        </p>
                                                                    </div>

                                                                    <Switch
                                                                        checked={checked}
                                                                        disabled={!canToggle}
                                                                        onChange={() =>
                                                                            togglePermissionId(
                                                                                perm.id,
                                                                            )
                                                                        }
                                                                        ariaLabel={`Vincular permissão ${perm.code}`}
                                                                    />
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Form Footer Actions */}
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Campos marcados com{' '}
                            <span className="text-red-600 dark:text-red-400">*</span> são
                            obrigatórios.
                        </p>
                        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => navigate('/app/departamentos')}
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

                {/* Live Department Summary Aside */}
                <aside
                    aria-label="Resumo do departamento"
                    className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
                >
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Resumo do departamento
                    </h2>

                    <div className="flex items-start gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                            <Building2 className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {formattedPreviewName || 'Nome do departamento'}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-3">
                                {formattedPreviewDescription ||
                                    'Sem descrição informada até o momento.'}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-3">
                            <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Permissões vinculadas</span>
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {selectedPermissionIds.length}
                            </span>
                        </div>

                        {selectedSummaryByResource.length > 0 && (
                            <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                                {selectedSummaryByResource.map(([resource, count]) => (
                                    <li
                                        key={resource}
                                        className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300"
                                    >
                                        <span className="font-mono">{resource}</span>
                                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                            {count}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
}
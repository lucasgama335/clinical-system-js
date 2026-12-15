import { useCurrentUser, useMyPermissions } from '@/hooks/useAuthQueries';
import {
    departmentKeys,
    useDepartmentOptions,
    type ApiDepartment,
} from '@/hooks/useDepartmentsQueries';
import { useRegisterUser, useUpdateUser, useUserDetail } from '@/hooks/useUsersQueries';
import { getApiErrorMessage } from '@/lib/api';
import {
    createUserSchema,
    evaluatePasswordStrength,
    updateUserSchema,
    type CreateUserFormValues,
    type UpdateUserFormValues,
} from '@/lib/validation';
import { useAppStore } from '@/store/useAppStore';
import { capitalizeWords } from '@/utils/capitalizeWords';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    CheckCircle2,
    Clock,
    Loader2,
    Mail,
    Phone,
    Plus,
    Search,
    ShieldAlert,
    ShieldCheck,
    User as UserIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FocusEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/FormFields';
import { TwoFactorStatusText } from '../../components/ui/StatusIndicator';
import { Switch } from '../../components/ui/Switch';
import { UserAccessPanel } from '../../components/users/UserAccessPanel';
import { UserConsentsCard } from '../../components/users/UserConsentsCard';

export function UserFormPage() {
    const { userId } = useParams<{ userId?: string }>();
    const isEditing = Boolean(userId);
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const queryClient = useQueryClient();

    const { data: currentUser } = useCurrentUser();
    const { data: myPermissions, isLoading: loadingMyPermissions, can } = useMyPermissions();

    const isActorSuperAdmin = Boolean(myPermissions?.isSuperUser || can('*'));
    const canViewUser = can('users:show');
    const canCreateUser = can('users:create');
    const canUpdateUser = can('users:update');
    const canChangeUserEmail = can('users:change-email');
    const canViewAccess = can('user-access:show');
    const canViewDepartments = can('departments:show');

    const canAccessPage = isEditing
        ? canViewUser && (canUpdateUser || canViewAccess)
        : canCreateUser;

    const {
        data: userDetail,
        isLoading: loadingDetail,
        isError: detailError,
        error: detailErrorObj,
    } = useUserDetail(userId, isEditing && !loadingMyPermissions && canAccessPage);

    const [deptSearch, setDeptSearch] = useState('');
    const [debouncedDeptSearch, setDebouncedDeptSearch] = useState('');

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedDeptSearch(deptSearch.trim());
        }, 250);
        return () => window.clearTimeout(timer);
    }, [deptSearch]);

    const {
        data: optionDepartments = [],
        isLoading: loadingDepartments,
        isFetching: fetchingDepartments,
    } = useDepartmentOptions(
        debouncedDeptSearch,
        !isEditing && !loadingMyPermissions && canCreateUser && canViewDepartments,
    );

    const registerMutation = useRegisterUser();
    const updateMutation = useUpdateUser();

    const createForm = useForm<CreateUserFormValues>({
        resolver: zodResolver(createUserSchema),
        defaultValues: {
            firstName: '',
            lastName: '',
            email: '',
            phone: '',
            password: '',
            passwordConfirmation: '',
            departments: [],
        },
    });

    const editForm = useForm<UpdateUserFormValues>({
        resolver: zodResolver(updateUserSchema),
        defaultValues: {
            firstName: '',
            lastName: '',
            email: '',
            phone: '',
        },
    });

    useEffect(() => {
        if (isEditing && userDetail) {
            editForm.reset({
                firstName: userDetail.firstName,
                lastName: userDetail.lastName,
                email: userDetail.email,
                phone: userDetail.phone ?? '',
            });
        }
    }, [isEditing, userDetail, editForm]);

    const watchedCreate = useWatch({ control: createForm.control });
    const watchedEdit = useWatch({ control: editForm.control });
    const passwordStrength = evaluatePasswordStrength(watchedCreate.password || '');

    const { onBlur: handleCreateFirstNameBlur, ...createFirstNameField } =
        createForm.register('firstName');
    const { onBlur: handleCreateLastNameBlur, ...createLastNameField } =
        createForm.register('lastName');
    const { onBlur: handleEditFirstNameBlur, ...editFirstNameField } =
        editForm.register('firstName');
    const { onBlur: handleEditLastNameBlur, ...editLastNameField } = editForm.register('lastName');

    const handleCreateCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeWords(event.target.value);
            if (formatted !== event.target.value) {
                createForm.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        createForm.formState.isSubmitted ||
                        Boolean(createForm.formState.errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const handleEditCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeWords(event.target.value);
            if (formatted !== event.target.value) {
                editForm.setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate:
                        editForm.formState.isSubmitted ||
                        Boolean(editForm.formState.errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const selectedCreateDeptSet = useMemo(
        () =>
            new Set(
                (watchedCreate.departments ?? []).filter(
                    (id): id is string => typeof id === 'string',
                ),
            ),
        [watchedCreate.departments],
    );

    // Recupera departamentos já consultados no cache do TanStack Query sem disparar setState em efeito
    const seenDepartmentsById = useMemo(() => {
        const map = new Map<string, ApiDepartment>();
        const cachedOptionQueries = queryClient.getQueriesData<ApiDepartment[]>({
            queryKey: [...departmentKeys.all, 'options'],
        });

        for (const [, departments] of cachedOptionQueries) {
            for (const dept of departments ?? []) {
                map.set(dept.id, dept);
            }
        }

        for (const dept of optionDepartments) {
            map.set(dept.id, dept);
        }

        return map;
    }, [queryClient, optionDepartments]);

    // Preserva departamentos já selecionados mesmo quando o filtro de busca não os retorna
    const displayCreateDepartments = useMemo(() => {
        const byId = new Map<string, ApiDepartment>();
        for (const deptId of selectedCreateDeptSet) {
            const cached = seenDepartmentsById.get(deptId);
            if (cached) byId.set(cached.id, cached);
        }
        for (const dept of optionDepartments) {
            byId.set(dept.id, dept);
        }

        const query = debouncedDeptSearch.toLowerCase();
        const list = Array.from(byId.values()).filter((dept) => {
            if (selectedCreateDeptSet.has(dept.id)) return true;
            if (!query) return true;
            return (
                dept.name.toLowerCase().includes(query) ||
                (dept.description ?? '').toLowerCase().includes(query)
            );
        });

        return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [optionDepartments, seenDepartmentsById, selectedCreateDeptSet, debouncedDeptSearch]);

    const toggleCreateDepartment = (deptId: string) => {
        const next = new Set(createForm.getValues('departments'));
        if (next.has(deptId)) {
            next.delete(deptId);
        } else {
            next.add(deptId);
        }
        createForm.setValue('departments', Array.from(next), {
            shouldDirty: true,
            shouldValidate: true,
        });
    };

    const onCreateSubmit = async (values: CreateUserFormValues) => {
        try {
            const created = await registerMutation.mutateAsync({
                firstName: values.firstName,
                lastName: values.lastName,
                email: values.email.trim().toLowerCase(),
                phone: values.phone.trim() ? values.phone.trim() : null,
                password: values.password,
                passwordConfirmation: values.passwordConfirmation,
                ...(values.departments.length > 0 ? { departments: values.departments } : {}),
            });

            addToast({
                variant: 'success',
                title: 'Usuário cadastrado',
                description: `${created.firstName} ${created.lastName} criado. Um link de confirmação de e-mail foi gerado.`,
            });

            navigate('/app/usuarios');
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (axios.isAxiosError(err) && err.response?.status === 409) {
                createForm.setError('email', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível cadastrar o usuário',
                description: message,
            });
        }
    };

    const onEditSubmit = async (values: UpdateUserFormValues) => {
        if (!userId || !userDetail) return;

        const isEditingSelf = userDetail.id === currentUser?.id;
        const canEditEmailNow = canUpdateUser && canChangeUserEmail && !isEditingSelf;
        const normalizedEmail = values.email.trim().toLowerCase();
        const emailChanged = canEditEmailNow && normalizedEmail !== userDetail.email;

        try {
            await updateMutation.mutateAsync({
                id: userId,
                payload: {
                    firstName: values.firstName,
                    lastName: values.lastName,
                    ...(emailChanged ? { email: normalizedEmail } : {}),
                    phone: values.phone.trim() ? values.phone.trim() : null,
                },
            });

            addToast({
                variant: 'success',
                title: 'Usuário atualizado',
                description: emailChanged
                    ? 'Dados salvos. Como o e-mail foi alterado, as sessões do usuário foram encerradas e uma nova confirmação será exigida.'
                    : 'Dados cadastrais atualizados com sucesso.',
            });
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (axios.isAxiosError(err) && err.response?.status === 409) {
                editForm.setError('email', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o usuário',
                description: message,
            });
        }
    };

    if (loadingMyPermissions || (isEditing && loadingDetail)) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>
                    {isEditing ? 'Carregando dados do usuário...' : 'Verificando permissões...'}
                </span>
            </div>
        );
    }

    if (!canAccessPage) {
        return (
            <EmptyState
                icon={<ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400" />}
                title="Acesso restrito"
                description={
                    isEditing
                        ? 'Você não possui permissão para editar ou visualizar os acessos deste usuário.'
                        : 'Você precisa da permissão users:create para cadastrar novos usuários.'
                }
                action={
                    <Link to="/app/usuarios">
                        <Button variant="secondary" size="sm">
                            Voltar para Usuários
                        </Button>
                    </Link>
                }
            />
        );
    }

    if (isEditing && (detailError || !userDetail)) {
        return (
            <EmptyState
                icon={<UserIcon className="h-6 w-6" aria-hidden="true" />}
                title="Usuário não encontrado"
                description={getApiErrorMessage(
                    detailErrorObj,
                    'O usuário solicitado não está disponível ou foi removido.',
                )}
                action={
                    <Link to="/app/usuarios">
                        <Button variant="secondary" size="sm">
                            Voltar para Usuários
                        </Button>
                    </Link>
                }
            />
        );
    }

    const isEditingSelf = isEditing && Boolean(userDetail) && userDetail?.id === currentUser?.id;
    const canEditTargetProfile =
        canUpdateUser &&
        (!userDetail?.isSuperUser || isActorSuperAdmin || userDetail.id === currentUser?.id);
    const canEditEmail = canEditTargetProfile && canChangeUserEmail && !isEditingSelf;

    const previewName = isEditing
        ? `${capitalizeWords(watchedEdit.firstName || '')} ${capitalizeWords(watchedEdit.lastName || '')}`.trim() ||
          'Usuário'
        : `${capitalizeWords(watchedCreate.firstName || '')} ${capitalizeWords(watchedCreate.lastName || '')}`.trim() ||
          'Novo usuário';
    const previewEmail = isEditing ? watchedEdit.email : watchedCreate.email;
    const previewPhone = isEditing ? watchedEdit.phone : watchedCreate.phone;
    const isEmailDirtyOnEdit =
        isEditing &&
        canEditEmail &&
        Boolean(userDetail) &&
        (watchedEdit.email ?? '').trim().toLowerCase() !== userDetail?.email;

    return (
        <div className="space-y-6">
            {/* Back navigation + Title */}
            <section className="space-y-3">
                <Link
                    to="/app/usuarios"
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar para Usuários</span>
                </Link>

                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {isEditing ? 'Gerenciar usuário' : 'Novo usuário'}
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                        {isEditing
                            ? 'Atualize os dados cadastrais e gerencie departamentos e permissões efetivas da conta.'
                            : 'Cadastre uma nova conta corporativa, defina a senha inicial e vincule os departamentos iniciais.'}
                    </p>
                </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                {/* Main Column */}
                <div className="lg:col-span-8 space-y-6">
                    {!isEditing ? (
                        <form
                            onSubmit={createForm.handleSubmit(onCreateSubmit)}
                            noValidate
                            className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                        >
                            {/* Section 1: Basic Info */}
                            <div className="p-5 sm:p-6 space-y-5">
                                <div>
                                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                        01. Dados cadastrais
                                    </h2>
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                        Informações básicas de identificação da conta.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <Input
                                        label="Primeiro nome"
                                        placeholder="Ex.: Mariana"
                                        requiredMark
                                        error={createForm.formState.errors.firstName?.message}
                                        {...createFirstNameField}
                                        onBlur={handleCreateCapitalizeOnBlur(
                                            'firstName',
                                            handleCreateFirstNameBlur,
                                        )}
                                    />
                                    <Input
                                        label="Último nome"
                                        placeholder="Ex.: Silva"
                                        requiredMark
                                        error={createForm.formState.errors.lastName?.message}
                                        {...createLastNameField}
                                        onBlur={handleCreateCapitalizeOnBlur(
                                            'lastName',
                                            handleCreateLastNameBlur,
                                        )}
                                    />
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <Input
                                        label="E-mail"
                                        type="email"
                                        autoComplete="off"
                                        placeholder="nome@empresa.com.br"
                                        requiredMark
                                        error={createForm.formState.errors.email?.message}
                                        {...createForm.register('email')}
                                    />
                                    <Input
                                        label="Telefone"
                                        type="tel"
                                        placeholder="(11) 99999-9999"
                                        helperText="Opcional."
                                        error={createForm.formState.errors.phone?.message}
                                        {...createForm.register('phone')}
                                    />
                                </div>
                            </div>

                            {/* Section 2: Initial Password */}
                            <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
                                <div>
                                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                        02. Credencial inicial
                                    </h2>
                                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                        Mínimo de 8 caracteres, com letra maiúscula e símbolo
                                        especial.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Input
                                            label="Senha"
                                            type="password"
                                            autoComplete="new-password"
                                            placeholder="Digite uma senha forte"
                                            requiredMark
                                            error={createForm.formState.errors.password?.message}
                                            {...createForm.register('password')}
                                        />
                                        {watchedCreate.password && (
                                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                                Força estimada:{' '}
                                                <strong className="font-medium text-slate-800 dark:text-slate-200">
                                                    {passwordStrength.label}
                                                </strong>
                                            </p>
                                        )}
                                    </div>
                                    <Input
                                        label="Confirmar senha"
                                        type="password"
                                        autoComplete="new-password"
                                        placeholder="Repita a senha"
                                        requiredMark
                                        error={
                                            createForm.formState.errors.passwordConfirmation
                                                ?.message
                                        }
                                        {...createForm.register('passwordConfirmation')}
                                    />
                                </div>
                            </div>

                            {/* Section 3: Initial Departments */}
                            {canViewDepartments && (
                                <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                                03. Departamentos iniciais
                                            </h2>
                                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                Opcional. O usuário herdará as permissões dos
                                                departamentos marcados.
                                            </p>
                                        </div>
                                        <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                                            {selectedCreateDeptSet.size} selecionado
                                            {selectedCreateDeptSet.size === 1 ? '' : 's'}
                                        </span>
                                    </div>

                                    {loadingDepartments ? (
                                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
                                            <Loader2
                                                className="h-4 w-4 animate-spin"
                                                aria-hidden="true"
                                            />
                                            <span>Carregando departamentos...</span>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <div className="relative">
                                                <Search
                                                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                                    aria-hidden="true"
                                                />
                                                <input
                                                    type="search"
                                                    value={deptSearch}
                                                    onChange={(e) => setDeptSearch(e.target.value)}
                                                    placeholder="Buscar departamento por nome..."
                                                    aria-label="Buscar departamentos"
                                                    className="block w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                                />
                                                {fetchingDepartments && !loadingDepartments && (
                                                    <Loader2
                                                        className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>

                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                Exibindo até 30 resultados por busca. Departamentos
                                                selecionados continuam visíveis.
                                            </p>

                                            {displayCreateDepartments.length === 0 ? (
                                                <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                                                    {debouncedDeptSearch
                                                        ? 'Nenhum departamento corresponde à busca.'
                                                        : 'Nenhum departamento cadastrado.'}
                                                </p>
                                            ) : (
                                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                    {displayCreateDepartments.map((dept) => (
                                                        <div
                                                            key={dept.id}
                                                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/40"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                                                    {dept.name}
                                                                </p>
                                                                {dept.description && (
                                                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                                                        {dept.description}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <Switch
                                                                checked={selectedCreateDeptSet.has(
                                                                    dept.id,
                                                                )}
                                                                onChange={() =>
                                                                    toggleCreateDepartment(dept.id)
                                                                }
                                                                ariaLabel={`Vincular ao departamento ${dept.name}`}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Footer */}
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
                                        onClick={() => navigate('/app/usuarios')}
                                    >
                                        Cancelar
                                    </Button>
                                    <Button
                                        type="submit"
                                        loading={registerMutation.isPending}
                                        leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                                    >
                                        Criar usuário
                                    </Button>
                                </div>
                            </div>
                        </form>
                    ) : (
                        <>
                            {/* Edit Mode: Card 1 - Profile Info */}
                            <form
                                onSubmit={editForm.handleSubmit(onEditSubmit)}
                                noValidate
                                className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                            >
                                <div className="p-5 sm:p-6 space-y-5">
                                    <div>
                                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                            01. Dados cadastrais
                                        </h2>
                                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                            {canEditTargetProfile
                                                ? 'Atualize as informações principais da conta.'
                                                : 'Visualização somente leitura dos dados cadastrais.'}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <Input
                                            label="Primeiro nome"
                                            requiredMark
                                            disabled={!canEditTargetProfile}
                                            error={editForm.formState.errors.firstName?.message}
                                            {...editFirstNameField}
                                            onBlur={handleEditCapitalizeOnBlur(
                                                'firstName',
                                                handleEditFirstNameBlur,
                                            )}
                                        />
                                        <Input
                                            label="Último nome"
                                            requiredMark
                                            disabled={!canEditTargetProfile}
                                            error={editForm.formState.errors.lastName?.message}
                                            {...editLastNameField}
                                            onBlur={handleEditCapitalizeOnBlur(
                                                'lastName',
                                                handleEditLastNameBlur,
                                            )}
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <Input
                                            label="E-mail"
                                            type="email"
                                            requiredMark
                                            disabled={!canEditEmail}
                                            helperText={
                                                isEditingSelf
                                                    ? 'Por segurança, você não pode alterar seu próprio e-mail por esta tela.'
                                                    : !canChangeUserEmail
                                                      ? 'Permissão users:change-email necessária para alterar o e-mail desta conta.'
                                                      : undefined
                                            }
                                            error={editForm.formState.errors.email?.message}
                                            {...editForm.register('email')}
                                        />
                                        <Input
                                            label="Telefone"
                                            type="tel"
                                            placeholder="(11) 99999-9999"
                                            disabled={!canEditTargetProfile}
                                            error={editForm.formState.errors.phone?.message}
                                            {...editForm.register('phone')}
                                        />
                                    </div>

                                    {isEmailDirtyOnEdit && (
                                        <div
                                            role="alert"
                                            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                                        >
                                            <AlertTriangle
                                                className="h-4 w-4 shrink-0 mt-0.5"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Alterar o e-mail revoga imediatamente todas as
                                                sessões ativas deste usuário e exige nova
                                                confirmação no endereço informado.
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {canEditTargetProfile && (
                                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                            {editForm.formState.isDirty
                                                ? 'Existem alterações cadastrais não salvas.'
                                                : 'Dados cadastrais sincronizados.'}
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                disabled={
                                                    !editForm.formState.isDirty ||
                                                    updateMutation.isPending
                                                }
                                                onClick={() => editForm.reset()}
                                            >
                                                Restaurar
                                            </Button>
                                            <Button
                                                type="submit"
                                                size="sm"
                                                disabled={!editForm.formState.isDirty}
                                                loading={updateMutation.isPending}
                                                leftIcon={
                                                    <Check className="h-4 w-4" aria-hidden="true" />
                                                }
                                            >
                                                Salvar dados
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </form>

                            {/* Edit Mode: Cards 2 & 3 - User Access Panel */}
                            {userId && <UserAccessPanel key={userId} userId={userId} />}
                            {userId && (
                                <UserConsentsCard key={`consents-${userId}`} userId={userId} />
                            )}
                        </>
                    )}
                </div>

                {/* Live Summary Aside */}
                <aside
                    aria-label="Resumo do usuário"
                    className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
                >
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        Resumo da conta
                    </h2>

                    <div className="flex items-center gap-3.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                        <Avatar name={previewName} size="lg" />
                        <div className="min-w-0">
                            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {previewName}
                            </p>
                            {isEditing && userDetail?.isSuperUser && (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-300">
                                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                    Super Administrador
                                </span>
                            )}
                        </div>
                    </div>

                    <dl className="space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-3">
                            <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>E-mail</span>
                            </dt>
                            <dd className="text-right font-medium text-slate-900 dark:text-slate-100 truncate">
                                {previewEmail || '—'}
                            </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <dt className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Telefone</span>
                            </dt>
                            <dd className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                                {previewPhone || '—'}
                            </dd>
                        </div>

                        {isEditing && userDetail && (
                            <>
                                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Status da conta
                                    </dt>
                                    <dd>
                                        {userDetail.isActive ? (
                                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                                <CheckCircle2
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Ativa
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                                <ShieldAlert
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Suspensa
                                            </span>
                                        )}
                                    </dd>
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Confirmação
                                    </dt>
                                    <dd>
                                        {userDetail.isEmailConfirmed ? (
                                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                                <CheckCircle2
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Confirmado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                                Pendente
                                            </span>
                                        )}
                                    </dd>
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-slate-500 dark:text-slate-400">
                                        Segundo fator
                                    </dt>
                                    <dd>
                                        <TwoFactorStatusText
                                            enabled={userDetail.isTwoFactorEnabled}
                                        />
                                    </dd>
                                </div>
                            </>
                        )}
                    </dl>
                </aside>
            </div>
        </div>
    );
}
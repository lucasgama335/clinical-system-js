import { APP_ROUTES } from '@/app/router/routeMeta';
import { departmentKeys } from '@/features/departments/api/departmentKeys';
import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import type { ApiDepartment } from '@/features/departments/types';
import { ProfessionalCouncilDocumentUploadControl } from '@/features/uploads/components/ProfessionalCouncilDocumentUploadControl';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/FormFields';
import { PasswordStrengthMeter } from '@/shared/components/ui/PasswordStrengthMeter';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import {
    BRAZILIAN_UFS,
    formatProfessionalCouncilLabel,
    HEALTH_COUNCILS,
} from '@/shared/constants/healthCouncils';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { cn } from '@/shared/utils/cn';
import { getTodayIsoDate } from '@/shared/utils/date';
import { formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
    ArrowLeft,
    ArrowRight,
    Building2,
    FileCheck2,
    Loader2,
    Lock,
    Plus,
    ShieldCheck,
    Stethoscope,
    User,
} from 'lucide-react';
import { useMemo, useState, type FocusEvent } from 'react';
import { Controller, useForm, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { useRegisterUser } from '../api/usersQueries';
import { createUserSchema, type CreateUserFormValues } from '../schemas/userSchemas';
import { InitialUserPermissionsSection } from './InitialUserPermissionsSection';
import { UserSummaryAside } from './UserSummaryAside';

interface CreateUserViewProps {
    canViewDepartments: boolean;
    canViewPermissions: boolean;
    can: (permissionCode: string) => boolean;
}

type CreateUserTab = 'profile' | 'professional' | 'credentials' | 'departments' | 'permissions';

function CreateProfessionalPreview({ control }: { control: Control<CreateUserFormValues> }) {
    const [
        firstName = '',
        lastName = '',
        councilType = '',
        councilState = '',
        councilNumber = '',
        rqe = '',
    ] = useWatch({
        control,
        name: [
            'firstName',
            'lastName',
            'professionalCouncilType',
            'professionalCouncilState',
            'professionalCouncilNumber',
            'professionalRqe',
        ],
    });

    const displayName = `${firstName} ${lastName}`.trim() || 'Profissional';
    const previewStamp = formatProfessionalCouncilLabel({
        professionalCouncilType: councilType,
        professionalCouncilState: councilState,
        professionalCouncilNumber: councilNumber,
        professionalRqe: rqe,
    });

    return (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pré-visualização nos documentos e PDFs</span>
            </div>
            <div className="mt-2.5 text-sm">
                <p className="font-semibold text-slate-900 dark:text-white">{displayName}</p>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {previewStamp ?? 'Nenhum registro profissional configurado'}
                </p>
            </div>
        </div>
    );
}

function CreatePasswordStrength({ control }: { control: Control<CreateUserFormValues> }) {
    const password = useWatch({ control, name: 'password' }) ?? '';
    return <PasswordStrengthMeter password={password} compact />;
}

function CreateUserSummary({ control }: { control: Control<CreateUserFormValues> }) {
    const [firstName = '', lastName = '', email = '', phone = '', departments = []] = useWatch({
        control,
        name: ['firstName', 'lastName', 'email', 'phone', 'departments'],
    });

    return (
        <UserSummaryAside
            firstName={firstName}
            lastName={lastName}
            email={email}
            phone={phone}
            fallbackName="Novo usuário"
            selectedDepartmentsCount={departments.length}
        />
    );
}

function InitialDepartmentsSection({
    control,
    onToggleDepartment,
}: {
    control: Control<CreateUserFormValues>;
    onToggleDepartment: (departmentId: string) => void;
}) {
    const queryClient = useQueryClient();
    const [deptSearch, setDeptSearch] = useState('');
    const debouncedDeptSearch = useDebounce(deptSearch.trim(), 250);

    const {
        data: optionDepartments = [],
        isLoading: loadingDepartments,
        isFetching: fetchingDepartments,
    } = useDepartmentOptions(debouncedDeptSearch, true);

    const selectedDepartments = useWatch({ control, name: 'departments' });
    const selectedDeptSet = useMemo(
        () => new Set(selectedDepartments ?? []),
        [selectedDepartments],
    );

    // Preserva departamentos já selecionados mesmo quando o filtro de busca não os retorna
    const displayDepartments = useMemo(() => {
        const byId = new Map<string, ApiDepartment>();
        const cachedOptionQueries = queryClient.getQueriesData<ApiDepartment[]>({
            queryKey: departmentKeys.optionsAll(),
        });

        for (const [, departments] of cachedOptionQueries) {
            for (const dept of departments ?? []) {
                if (selectedDeptSet.has(dept.id)) {
                    byId.set(dept.id, dept);
                }
            }
        }
        for (const dept of optionDepartments) {
            byId.set(dept.id, dept);
        }

        const query = debouncedDeptSearch.toLowerCase();
        const list = Array.from(byId.values()).filter((dept) => {
            if (selectedDeptSet.has(dept.id)) return true;
            if (!query) return true;
            return (
                dept.name.toLowerCase().includes(query) ||
                (dept.description ?? '').toLowerCase().includes(query)
            );
        });

        return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }, [queryClient, optionDepartments, selectedDeptSet, debouncedDeptSearch]);

    return (
        <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Departamentos iniciais
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Opcional. O usuário herdará automaticamente as permissões dos departamentos
                        marcados.
                    </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                    {selectedDeptSet.size} selecionado{selectedDeptSet.size === 1 ? '' : 's'}
                </span>
            </div>

            {loadingDepartments ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Carregando departamentos...</span>
                </div>
            ) : (
                <div className="space-y-3">
                    <SearchInput
                        surface="subtle"
                        loading={fetchingDepartments && !loadingDepartments}
                        value={deptSearch}
                        onChange={(e) => setDeptSearch(e.target.value)}
                        placeholder="Buscar departamento por nome..."
                        aria-label="Buscar departamentos"
                    />

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Exibindo até 30 resultados por busca. Departamentos selecionados continuam
                        visíveis.
                    </p>

                    {displayDepartments.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            {debouncedDeptSearch
                                ? 'Nenhum departamento corresponde à busca.'
                                : 'Nenhum departamento cadastrado.'}
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {displayDepartments.map((dept) => {
                                const isChecked = selectedDeptSet.has(dept.id);
                                return (
                                    <div
                                        key={dept.id}
                                        className={cn(
                                            'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors',
                                            isChecked
                                                ? 'border-brand-300 bg-brand-50/50 dark:border-brand-500/40 dark:bg-brand-500/10'
                                                : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40',
                                        )}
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
                                            checked={isChecked}
                                            onChange={() => onToggleDepartment(dept.id)}
                                            ariaLabel={`Vincular ao departamento ${dept.name}`}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export function CreateUserView({
    canViewDepartments,
    canViewPermissions,
    can,
}: CreateUserViewProps) {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const registerMutation = useRegisterUser();
    const [activeTab, setActiveTab] = useState<CreateUserTab>('profile');
    const [professionalCouncilDocument, setProfessionalCouncilDocument] = useState<{
        uploadId: string;
        url: string | null;
        name: string;
    } | null>(null);

    const form = useForm<CreateUserFormValues>({
        resolver: zodResolver(createUserSchema),
        defaultValues: {
            firstName: '',
            lastName: '',
            email: '',
            phone: '',
            birthDate: '',
            password: '',
            passwordConfirmation: '',
            departments: [],
            permissions: [],
            professionalCouncilType: '',
            professionalCouncilState: '',
            professionalCouncilNumber: '',
            professionalRqe: '',
        },
    });

    const watchedDepartments = useWatch({ control: form.control, name: 'departments' }) ?? [];
    const watchedPermissions = useWatch({ control: form.control, name: 'permissions' }) ?? [];
    const { onBlur: handleFirstNameBlur, ...firstNameField } = form.register('firstName');
    const { onBlur: handleLastNameBlur, ...lastNameField } = form.register('lastName');

    const handleCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeName(event.target.value);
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

    const toggleDepartment = (deptId: string) => {
        const next = new Set(form.getValues('departments'));
        if (next.has(deptId)) {
            next.delete(deptId);
        } else {
            next.add(deptId);
        }
        form.setValue('departments', Array.from(next), {
            shouldDirty: true,
            shouldValidate: true,
        });
    };

    const handleInvalidSubmit = (formErrors: FieldErrors<CreateUserFormValues>) => {
        if (
            formErrors.firstName ||
            formErrors.lastName ||
            formErrors.email ||
            formErrors.phone ||
            formErrors.birthDate
        ) {
            setActiveTab('profile');
            return;
        }
        if (
            formErrors.professionalCouncilType ||
            formErrors.professionalCouncilState ||
            formErrors.professionalCouncilNumber ||
            formErrors.professionalRqe
        ) {
            setActiveTab('professional');
            return;
        }
        if (formErrors.password || formErrors.passwordConfirmation) {
            setActiveTab('credentials');
        }
    };

    const onSubmit = async (values: CreateUserFormValues) => {
        try {
            const created = await registerMutation.mutateAsync({
                firstName: values.firstName,
                lastName: values.lastName,
                email: values.email.trim().toLowerCase(),
                phone: values.phone.trim() ? values.phone.trim() : null,
                birthDate: values.birthDate.trim() || null,
                password: values.password,
                passwordConfirmation: values.passwordConfirmation,
                ...(values.departments.length > 0 ? { departments: values.departments } : {}),
                ...(canViewPermissions && values.permissions.length > 0
                    ? { permissions: values.permissions }
                    : {}),
                professionalCouncilType: values.professionalCouncilType.trim() || null,
                professionalCouncilState: values.professionalCouncilState.trim()
                    ? values.professionalCouncilState.trim().toUpperCase()
                    : null,
                professionalCouncilNumber: values.professionalCouncilNumber.trim() || null,
                professionalRqe: values.professionalRqe.trim() || null,
                ...(professionalCouncilDocument
                    ? { professionalCouncilDocumentUploadId: professionalCouncilDocument.uploadId }
                    : {}),
            });

            addToast({
                variant: 'success',
                title: 'Usuário cadastrado',
                description: `${created.firstName} ${created.lastName} criado. Um link de confirmação de e-mail foi gerado.`,
            });

            navigate(APP_ROUTES.users);
        } catch (err) {
            const message = getApiErrorMessage(err);
            if (isApiErrorStatus(err, 409)) {
                setActiveTab('profile');
                form.setError('email', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível cadastrar o usuário',
                description: message,
            });
        }
    };

    const tabsOrder: CreateUserTab[] = [
        'profile',
        'professional',
        'credentials',
        ...(canViewDepartments ? (['departments'] as const) : []),
        ...(canViewPermissions ? (['permissions'] as const) : []),
    ];
    const currentIndex = tabsOrder.indexOf(activeTab);
    const prevTab = currentIndex > 0 ? tabsOrder[currentIndex - 1] : null;
    const nextTab =
        currentIndex !== -1 && currentIndex < tabsOrder.length - 1
            ? tabsOrder[currentIndex + 1]
            : null;

    const hasProfileErrors = Boolean(
        form.formState.errors.firstName ||
        form.formState.errors.lastName ||
        form.formState.errors.email ||
        form.formState.errors.phone ||
        form.formState.errors.birthDate,
    );
    const hasProfessionalErrors = Boolean(
        form.formState.errors.professionalCouncilType ||
        form.formState.errors.professionalCouncilState ||
        form.formState.errors.professionalCouncilNumber ||
        form.formState.errors.professionalRqe,
    );
    const hasCredentialErrors = Boolean(
        form.formState.errors.password || form.formState.errors.passwordConfirmation,
    );

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-8">
                <form
                    onSubmit={form.handleSubmit(onSubmit, handleInvalidSubmit)}
                    noValidate
                    className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                >
                    <nav
                        role="tablist"
                        aria-label="Etapas do cadastro de usuário"
                        className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-5 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'profile'}
                            onClick={() => setActiveTab('profile')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'profile'
                                    ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <User className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Dados cadastrais</span>
                            {hasProfileErrors && (
                                <span
                                    aria-label="Contém campos inválidos"
                                    className="h-2 w-2 rounded-full bg-red-500"
                                />
                            )}
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'professional'}
                            onClick={() => setActiveTab('professional')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'professional'
                                    ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Dados profissionais</span>
                            {hasProfessionalErrors && (
                                <span
                                    aria-label="Contém campos inválidos"
                                    className="h-2 w-2 rounded-full bg-red-500"
                                />
                            )}
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'credentials'}
                            onClick={() => setActiveTab('credentials')}
                            className={cn(
                                'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                activeTab === 'credentials'
                                    ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                    : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                            )}
                        >
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Credencial inicial</span>
                            {hasCredentialErrors && (
                                <span
                                    aria-label="Contém campos inválidos"
                                    className="h-2 w-2 rounded-full bg-red-500"
                                />
                            )}
                        </button>

                        {canViewDepartments && (
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'departments'}
                                onClick={() => setActiveTab('departments')}
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                                    activeTab === 'departments'
                                        ? 'bg-white text-brand-800 shadow-xs ring-1 ring-inset ring-brand-200 dark:bg-slate-900 dark:text-brand-200 dark:ring-brand-500/40'
                                        : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
                                )}
                            >
                                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Departamentos</span>
                                <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {watchedDepartments.length}
                                </span>
                            </button>
                        )}

                        {canViewPermissions && (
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
                                <span>Permissões iniciais</span>
                                <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold leading-none text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                    {watchedPermissions.length}
                                </span>
                            </button>
                        )}
                    </nav>

                    {/* Aba 1: Dados cadastrais */}
                    <div
                        role="tabpanel"
                        className={cn('p-5 sm:p-6 space-y-5', activeTab !== 'profile' && 'hidden')}
                    >
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Dados cadastrais
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Informações básicas de identificação e contato da conta.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Primeiro nome"
                                placeholder="Ex.: Mariana"
                                requiredMark
                                error={form.formState.errors.firstName?.message}
                                {...firstNameField}
                                onBlur={handleCapitalizeOnBlur('firstName', handleFirstNameBlur)}
                            />
                            <Input
                                label="Último nome"
                                placeholder="Ex.: Silva"
                                requiredMark
                                error={form.formState.errors.lastName?.message}
                                {...lastNameField}
                                onBlur={handleCapitalizeOnBlur('lastName', handleLastNameBlur)}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="E-mail"
                                type="email"
                                autoComplete="off"
                                placeholder="nome@empresa.com.br"
                                requiredMark
                                error={form.formState.errors.email?.message}
                                {...form.register('email')}
                            />
                            <Controller
                                control={form.control}
                                name="phone"
                                render={({ field, fieldState }) => (
                                    <Input
                                        ref={field.ref}
                                        name={field.name}
                                        label="Telefone"
                                        type="tel"
                                        inputMode="tel"
                                        maxLength={15}
                                        autoComplete="tel"
                                        placeholder="(79) 99568-8563"
                                        helperText="Opcional."
                                        error={fieldState.error?.message}
                                        value={field.value}
                                        onChange={(e) =>
                                            field.onChange(formatPhoneMask(e.target.value))
                                        }
                                        onBlur={field.onBlur}
                                    />
                                )}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="Data de nascimento"
                                type="date"
                                max={getTodayIsoDate()}
                                autoComplete="bday"
                                helperText="Opcional. Usada para exibir aniversariantes na dashboard."
                                error={form.formState.errors.birthDate?.message}
                                {...form.register('birthDate')}
                            />
                        </div>
                    </div>

                    {/* Aba 2: Dados profissionais */}
                    <div
                        role="tabpanel"
                        className={cn(
                            'p-5 sm:p-6 space-y-5',
                            activeTab !== 'professional' && 'hidden',
                        )}
                    >
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Registro em Conselho Profissional
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Opcional. Informe o conselho de classe, estado de atuação e número
                                de registro para preenchimento automático em documentos e PDFs.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Select
                                id="create-user-council-type"
                                label="Conselho profissional"
                                error={form.formState.errors.professionalCouncilType?.message}
                                {...form.register('professionalCouncilType')}
                            >
                                <option value="">Não informado</option>
                                {HEALTH_COUNCILS.map((council) => (
                                    <option key={council.code} value={council.code}>
                                        {council.code} — {council.name}
                                    </option>
                                ))}
                            </Select>

                            <Select
                                id="create-user-council-state"
                                label="Estado de atuação (UF)"
                                error={form.formState.errors.professionalCouncilState?.message}
                                {...form.register('professionalCouncilState')}
                            >
                                <option value="">Selecione a UF</option>
                                {BRAZILIAN_UFS.map((uf) => (
                                    <option key={uf} value={uf}>
                                        {uf}
                                    </option>
                                ))}
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                id="create-user-council-number"
                                label="Número de registro no conselho"
                                placeholder="Ex.: 123456"
                                helperText="Informe apenas o número de inscrição (sem sigla ou UF)."
                                error={form.formState.errors.professionalCouncilNumber?.message}
                                {...form.register('professionalCouncilNumber')}
                            />
                            <Input
                                id="create-user-rqe"
                                label="Número de RQE"
                                placeholder="Ex.: 45678"
                                helperText="Opcional. Registro de Qualificação de Especialista."
                                error={form.formState.errors.professionalRqe?.message}
                                {...form.register('professionalRqe')}
                            />
                        </div>

                        <CreateProfessionalPreview control={form.control} />

                        <ProfessionalCouncilDocumentUploadControl
                            documentUrl={professionalCouncilDocument?.url ?? null}
                            documentName={professionalCouncilDocument?.name ?? null}
                            disabled={registerMutation.isPending}
                            onUploadComplete={async (upload) => {
                                setProfessionalCouncilDocument({
                                    uploadId: upload.id,
                                    url: upload.contentUrl,
                                    name: upload.originalFilename,
                                });
                                return upload.contentUrl;
                            }}
                            onRemove={async () => {
                                setProfessionalCouncilDocument(null);
                            }}
                        />
                    </div>

                    {/* Aba 3: Credencial inicial */}
                    <div
                        role="tabpanel"
                        className={cn(
                            'p-5 sm:p-6 space-y-5',
                            activeTab !== 'credentials' && 'hidden',
                        )}
                    >
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Credencial inicial
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Mínimo de 8 caracteres, com letra maiúscula, número e símbolo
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
                                    error={form.formState.errors.password?.message}
                                    {...form.register('password')}
                                />
                                <CreatePasswordStrength control={form.control} />
                            </div>
                            <Input
                                label="Confirmar senha"
                                type="password"
                                autoComplete="new-password"
                                placeholder="Repita a senha"
                                requiredMark
                                error={form.formState.errors.passwordConfirmation?.message}
                                {...form.register('passwordConfirmation')}
                            />
                        </div>
                    </div>

                    {/* Aba 3: Departamentos iniciais */}
                    {canViewDepartments && (
                        <div
                            role="tabpanel"
                            className={cn(activeTab !== 'departments' && 'hidden')}
                        >
                            <InitialDepartmentsSection
                                control={form.control}
                                onToggleDepartment={toggleDepartment}
                            />
                        </div>
                    )}

                    {/* Aba 4: Permissões iniciais */}
                    {canViewPermissions && (
                        <div
                            role="tabpanel"
                            className={cn(activeTab !== 'permissions' && 'hidden')}
                        >
                            <InitialUserPermissionsSection
                                control={form.control}
                                can={can}
                                canViewPermissions={canViewPermissions}
                            />
                        </div>
                    )}

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                        <div className="flex items-center gap-2">
                            {prevTab && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={
                                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setActiveTab(prevTab)}
                                >
                                    Anterior
                                </Button>
                            )}
                            {nextTab && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    rightIcon={
                                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    }
                                    onClick={() => setActiveTab(nextTab)}
                                >
                                    Próxima etapa
                                </Button>
                            )}
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-2.5">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={registerMutation.isPending}
                                onClick={() => navigate(APP_ROUTES.users)}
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
            </div>

            <CreateUserSummary control={form.control} />
        </div>
    );
}

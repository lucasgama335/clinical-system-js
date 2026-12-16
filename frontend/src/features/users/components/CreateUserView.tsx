import { departmentKeys } from '@/features/departments/api/departmentKeys';
import { useDepartmentOptions } from '@/features/departments/api/departmentsQueries';
import type { ApiDepartment } from '@/features/departments/types';
import { getApiErrorMessage, isApiErrorStatus } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { PasswordStrengthMeter } from '@/shared/components/ui/PasswordStrengthMeter';
import { SearchInput } from '@/shared/components/ui/SearchInput';
import { Switch } from '@/shared/components/ui/Switch';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { useMemo, useState, type FocusEvent } from 'react';
import { Controller, useForm, useWatch, type Control } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { useRegisterUser } from '../api/usersQueries';
import { createUserSchema, type CreateUserFormValues } from '../schemas/userSchemas';
import { UserSummaryAside } from './UserSummaryAside';

interface CreateUserViewProps {
    canViewDepartments: boolean;
}

function CreatePasswordStrength({ control }: { control: Control<CreateUserFormValues> }) {
    const password = useWatch({ control, name: 'password' }) ?? '';
    return <PasswordStrengthMeter password={password} compact />;
}

function CreateUserSummary({ control }: { control: Control<CreateUserFormValues> }) {
    const [firstName = '', lastName = '', email = '', phone = ''] = useWatch({
        control,
        name: ['firstName', 'lastName', 'email', 'phone'],
    });

    return (
        <UserSummaryAside
            firstName={firstName}
            lastName={lastName}
            email={email}
            phone={phone}
            fallbackName="Novo usuário"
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
        <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
                <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        03. Departamentos iniciais
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Opcional. O usuário herdará as permissões dos departamentos marcados.
                    </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-brand-700 dark:text-brand-300 shrink-0">
                    {selectedDeptSet.size} selecionado{selectedDeptSet.size === 1 ? '' : 's'}
                </span>
            </div>

            {loadingDepartments ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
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
                        <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                            {debouncedDeptSearch
                                ? 'Nenhum departamento corresponde à busca.'
                                : 'Nenhum departamento cadastrado.'}
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {displayDepartments.map((dept) => (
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
                                        checked={selectedDeptSet.has(dept.id)}
                                        onChange={() => onToggleDepartment(dept.id)}
                                        ariaLabel={`Vincular ao departamento ${dept.name}`}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export function CreateUserView({ canViewDepartments }: CreateUserViewProps) {
    const navigate = useNavigate();
    const addToast = useAppStore((s) => s.addToast);
    const registerMutation = useRegisterUser();

    const form = useForm<CreateUserFormValues>({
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

    const onSubmit = async (values: CreateUserFormValues) => {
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
            if (isApiErrorStatus(err, 409)) {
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

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-8">
                <form
                    onSubmit={form.handleSubmit(onSubmit)}
                    noValidate
                    className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden"
                >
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
                    </div>

                    <div className="border-t border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
                        <div>
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                02. Credencial inicial
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                Mínimo de 8 caracteres, com letra maiúscula e símbolo especial.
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

                    {canViewDepartments && (
                        <InitialDepartmentsSection
                            control={form.control}
                            onToggleDepartment={toggleDepartment}
                        />
                    )}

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
                                disabled={registerMutation.isPending}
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
            </div>

            <CreateUserSummary control={form.control} />
        </div>
    );
}

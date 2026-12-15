import { UserConsentsCard } from '@/features/consents/components/UserConsentsCard';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { AlertTriangle, Check } from 'lucide-react';
import { useMemo, type FocusEvent } from 'react';
import { Controller, useForm, useWatch, type Control } from 'react-hook-form';
import { useUpdateUser } from '../api/usersQueries';
import { updateUserSchema, type UpdateUserFormValues } from '../schemas/userSchemas';
import type { ApiUser } from '../types';
import { UserAccessPanel } from './access/UserAccessPanel';
import { UserSummaryAside } from './UserSummaryAside';

interface EditUserViewProps {
    userDetail: ApiUser;
    isEditingSelf: boolean;
    canEditTargetProfile: boolean;
    canChangeUserEmail: boolean;
    canViewAccess: boolean;
}

function EditUserSummary({
    control,
    userDetail,
}: {
    control: Control<UpdateUserFormValues>;
    userDetail: ApiUser;
}) {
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
            fallbackName="Usuário"
            userDetail={userDetail}
        />
    );
}

function EmailChangeWarning({
    control,
    originalEmail,
    canEditEmail,
}: {
    control: Control<UpdateUserFormValues>;
    originalEmail: string;
    canEditEmail: boolean;
}) {
    const watchedEmail = useWatch({ control, name: 'email' }) ?? '';
    const isDirtyEmail =
        canEditEmail && watchedEmail.trim().toLowerCase() !== originalEmail.toLowerCase();

    if (!isDirtyEmail) return null;

    return (
        <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
                Alterar o e-mail revoga imediatamente todas as sessões ativas deste usuário e exige
                nova confirmação no endereço informado.
            </span>
        </div>
    );
}

export function EditUserView({
    userDetail,
    isEditingSelf,
    canEditTargetProfile,
    canChangeUserEmail,
    canViewAccess,
}: EditUserViewProps) {
    const addToast = useAppStore((s) => s.addToast);
    const updateMutation = useUpdateUser();

    const canEditEmail = canEditTargetProfile && canChangeUserEmail && !isEditingSelf;
    const consentsSectionNumber = !canViewAccess ? '02' : userDetail.isSuperUser ? '03' : '04';

    const serverValues = useMemo<UpdateUserFormValues>(
        () => ({
            firstName: userDetail.firstName,
            lastName: userDetail.lastName,
            email: userDetail.email,
            phone: userDetail.phone ? formatPhoneMask(userDetail.phone) : '',
        }),
        [userDetail.firstName, userDetail.lastName, userDetail.email, userDetail.phone],
    );

    const form = useForm<UpdateUserFormValues>({
        resolver: zodResolver(updateUserSchema),
        values: serverValues,
        // Preserva edições em andamento caso uma revalidação em segundo plano atualize o cache
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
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

    const onSubmit = async (values: UpdateUserFormValues) => {
        const normalizedEmail = values.email.trim().toLowerCase();
        const emailChanged = canEditEmail && normalizedEmail !== userDetail.email.toLowerCase();

        try {
            const updatedUser = await updateMutation.mutateAsync({
                id: userDetail.id,
                payload: {
                    firstName: values.firstName,
                    lastName: values.lastName,
                    ...(emailChanged ? { email: normalizedEmail } : {}),
                    phone: values.phone.trim() ? values.phone.trim() : null,
                },
            });

            form.reset(
                {
                    firstName: updatedUser.firstName,
                    lastName: updatedUser.lastName,
                    email: updatedUser.email,
                    phone: updatedUser.phone ? formatPhoneMask(updatedUser.phone) : '',
                },
                { keepDirtyValues: false, keepErrors: false },
            );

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
                form.setError('email', { message });
                return;
            }
            addToast({
                variant: 'error',
                title: 'Não foi possível atualizar o usuário',
                description: message,
            });
        }
    };

    const emailHelperText = isEditingSelf
        ? 'Por segurança, você não pode alterar seu próprio e-mail por esta tela.'
        : !canChangeUserEmail
          ? 'Permissão users:change-email necessária para alterar o e-mail desta conta.'
          : undefined;

    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-8 space-y-6">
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
                                error={form.formState.errors.firstName?.message}
                                {...firstNameField}
                                onBlur={handleCapitalizeOnBlur('firstName', handleFirstNameBlur)}
                            />
                            <Input
                                label="Último nome"
                                requiredMark
                                disabled={!canEditTargetProfile}
                                error={form.formState.errors.lastName?.message}
                                {...lastNameField}
                                onBlur={handleCapitalizeOnBlur('lastName', handleLastNameBlur)}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Input
                                label="E-mail"
                                type="email"
                                requiredMark
                                disabled={!canEditEmail}
                                helperText={emailHelperText}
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
                                        disabled={!canEditTargetProfile}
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

                        <EmailChangeWarning
                            control={form.control}
                            originalEmail={userDetail.email}
                            canEditEmail={canEditEmail}
                        />
                    </div>

                    {canEditTargetProfile && (
                        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {form.formState.isDirty
                                    ? 'Existem alterações cadastrais não salvas.'
                                    : 'Dados cadastrais sincronizados.'}
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={!form.formState.isDirty || updateMutation.isPending}
                                    onClick={() =>
                                        form.reset(serverValues, {
                                            keepDirtyValues: false,
                                            keepErrors: false,
                                        })
                                    }
                                >
                                    Restaurar
                                </Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={!form.formState.isDirty}
                                    loading={updateMutation.isPending}
                                    leftIcon={<Check className="h-4 w-4" aria-hidden="true" />}
                                >
                                    Salvar dados
                                </Button>
                            </div>
                        </div>
                    )}
                </form>

                <UserAccessPanel key={userDetail.id} userId={userDetail.id} />
                <UserConsentsCard
                    key={`consents-${userDetail.id}`}
                    userId={userDetail.id}
                    sectionNumber={consentsSectionNumber}
                />
            </div>

            <EditUserSummary control={form.control} userDetail={userDetail} />
        </div>
    );
}

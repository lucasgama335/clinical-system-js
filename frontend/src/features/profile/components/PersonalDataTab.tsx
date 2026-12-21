import { useCurrentUser } from '@/features/auth/api/authQueries';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { capitalizeName } from '@/shared/utils/capitalizeWords';
import { getTodayIsoDate } from '@/shared/utils/date';
import { formatPhoneMask } from '@/shared/utils/masks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, type FocusEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useUpdateOwnProfile } from '../api/profileQueries';
import { profileSchema, type ProfileFormValues } from '../schemas/profileSchemas';

export function PersonalDataTab() {
    const addToast = useAppStore((s) => s.addToast);
    const { data: currentUser } = useCurrentUser();
    const updateProfileMutation = useUpdateOwnProfile();

    const serverValues = useMemo<ProfileFormValues>(
        () => ({
            firstName: currentUser?.firstName ?? '',
            lastName: currentUser?.lastName ?? '',
            phone: currentUser?.phone ?? '',
            birthDate: currentUser?.birthDate ?? '',
        }),
        [
            currentUser?.firstName,
            currentUser?.lastName,
            currentUser?.phone,
            currentUser?.birthDate,
        ],
    );

    const {
        register,
        handleSubmit,
        reset,
        setValue,
        trigger,
        control,
        formState: { errors, isDirty, isSubmitted },
    } = useForm<ProfileFormValues>({
        resolver: zodResolver(profileSchema),
        values: serverValues,
        // Preserva o que o usuário está digitando quando useCurrentUser revalida no foco da aba
        resetOptions: {
            keepDirtyValues: true,
            keepErrors: true,
        },
    });

    const phoneValue = useWatch({ control, name: 'phone' }) ?? '';

    const { onBlur: handleFirstNameBlur, ...firstNameField } = register('firstName');
    const { onBlur: handleLastNameBlur, ...lastNameField } = register('lastName');
    const { ref: phoneRef, name: phoneName, onBlur: handlePhoneBlur } = register('phone');

    const handleCapitalizeOnBlur = (
        fieldName: 'firstName' | 'lastName',
        rhfOnBlur: (event: FocusEvent<HTMLInputElement>) => Promise<boolean | void>,
    ) => {
        return (event: FocusEvent<HTMLInputElement>) => {
            const formatted = capitalizeName(event.target.value);
            if (formatted !== event.target.value) {
                setValue(fieldName, formatted, {
                    shouldDirty: true,
                    shouldTouch: true,
                    shouldValidate: isSubmitted || Boolean(errors[fieldName]),
                });
            }
            void rhfOnBlur(event);
        };
    };

    const onSubmit = async (values: ProfileFormValues) => {
        try {
            const updatedUser = await updateProfileMutation.mutateAsync({
                firstName: values.firstName,
                lastName: values.lastName,
                phone: values.phone.trim() ? values.phone.trim() : null,
                birthDate: values.birthDate.trim() || null,
            });
            reset(
                {
                    firstName: updatedUser.firstName,
                    lastName: updatedUser.lastName,
                    phone: updatedUser.phone ?? '',
                    birthDate: updatedUser.birthDate ?? '',
                },
                { keepDirtyValues: false, keepErrors: false },
            );
            addToast({
                variant: 'success',
                title: 'Perfil atualizado',
                description: 'Suas informações pessoais foram salvas e sincronizadas.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar',
                description: getApiErrorMessage(error, 'Verifique os campos e tente novamente.'),
            });
        }
    };

    return (
        <section
            role="tabpanel"
            id="profile-panel-personal"
            aria-labelledby="profile-tab-personal"
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Primeiro Nome"
                        autoComplete="given-name"
                        requiredMark
                        error={errors.firstName?.message}
                        {...firstNameField}
                        onBlur={handleCapitalizeOnBlur('firstName', handleFirstNameBlur)}
                    />
                    <Input
                        label="Último Nome"
                        autoComplete="family-name"
                        requiredMark
                        error={errors.lastName?.message}
                        {...lastNameField}
                        onBlur={handleCapitalizeOnBlur('lastName', handleLastNameBlur)}
                    />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="E-mail"
                        type="email"
                        autoComplete="email"
                        value={currentUser?.email ?? ''}
                        disabled
                        readOnly
                        helperText="Para alterar o e-mail, solicite à administração."
                    />
                    <Input
                        ref={phoneRef}
                        name={phoneName}
                        label="Telefone"
                        type="tel"
                        inputMode="tel"
                        maxLength={15}
                        autoComplete="tel"
                        placeholder="(79) 99568-8563"
                        helperText="Opcional. Usado para contato interno da administração."
                        error={errors.phone?.message}
                        value={phoneValue}
                        onChange={(e) => {
                            setValue('phone', formatPhoneMask(e.target.value), {
                                shouldDirty: true,
                                shouldTouch: true,
                                shouldValidate: isSubmitted || Boolean(errors.phone),
                            });
                        }}
                        onBlur={(e) => {
                            void handlePhoneBlur(e);
                            void trigger('phone');
                        }}
                    />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                        label="Data de nascimento"
                        type="date"
                        max={getTodayIsoDate()}
                        autoComplete="bday"
                        helperText="Opcional. Usada para exibir aniversariantes na dashboard."
                        error={errors.birthDate?.message}
                        {...register('birthDate')}
                    />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={!isDirty || updateProfileMutation.isPending}
                        onClick={() =>
                            reset(serverValues, { keepDirtyValues: false, keepErrors: false })
                        }
                    >
                        Restaurar
                    </Button>
                    <Button
                        type="submit"
                        disabled={!isDirty}
                        loading={updateProfileMutation.isPending}
                    >
                        Salvar alterações
                    </Button>
                </div>
            </form>
        </section>
    );
}
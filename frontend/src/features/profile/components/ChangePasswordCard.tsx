import { useChangePassword } from '@/features/auth/api/authQueries';
import { PasswordStrengthMeter } from '@/features/auth/components/PasswordStrengthMeter';
import {
    changePasswordSchema,
    type ChangePasswordFormValues,
} from '@/features/auth/schemas/authSchemas';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

export function ChangePasswordCard() {
    const addToast = useAppStore((s) => s.addToast);
    const changePasswordMutation = useChangePassword();

    const {
        register,
        handleSubmit,
        reset,
        control,
        formState: { errors },
    } = useForm<ChangePasswordFormValues>({
        resolver: zodResolver(changePasswordSchema),
        defaultValues: {
            currentPassword: '',
            newPassword: '',
            confirmPassword: '',
        },
    });

    const watchedNewPassword = useWatch({ control, name: 'newPassword' }) || '';

    const onSubmit = async (values: ChangePasswordFormValues) => {
        try {
            await changePasswordMutation.mutateAsync({
                oldPassword: values.currentPassword,
                newPassword: values.newPassword,
                passwordConfirmation: values.confirmPassword,
            });
            reset();
            addToast({
                variant: 'success',
                title: 'Senha alterada',
                description:
                    'Sua nova senha já está ativa e as sessões em outros dispositivos foram encerradas.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Falha ao alterar senha',
                description: getApiErrorMessage(
                    error,
                    'Verifique sua senha atual e tente novamente.',
                ),
            });
        }
    };

    return (
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Alterar senha
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Use uma combinação forte com letras maiúsculas, números e símbolos.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
                <Input
                    label="Senha atual"
                    type="password"
                    autoComplete="current-password"
                    requiredMark
                    error={errors.currentPassword?.message}
                    {...register('currentPassword')}
                />

                <div className="space-y-2">
                    <Input
                        label="Nova senha"
                        type="password"
                        autoComplete="new-password"
                        requiredMark
                        error={errors.newPassword?.message}
                        {...register('newPassword')}
                    />
                    <PasswordStrengthMeter password={watchedNewPassword} compact />
                </div>

                <Input
                    label="Confirmar nova senha"
                    type="password"
                    autoComplete="new-password"
                    requiredMark
                    error={errors.confirmPassword?.message}
                    {...register('confirmPassword')}
                />

                <Button type="submit" loading={changePasswordMutation.isPending}>
                    Atualizar senha
                </Button>
            </form>
        </section>
    );
}
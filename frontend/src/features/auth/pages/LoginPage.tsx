import { APP_ROUTES } from '@/app/router/routeMeta';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { AuthLayout } from '@/shared/components/layout/AuthLayout';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/FormFields';
import { useAppStore } from '@/shared/stores/appStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { useLogin } from '../api/authQueries';
import { loginSchema, type LoginFormValues } from '../schemas/authSchemas';

export function LoginPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const addToast = useAppStore((s) => s.addToast);
    const loginMutation = useLogin();

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: '',
            password: '',
            rememberMe: true,
        },
    });

    const onSubmit = async (values: LoginFormValues) => {
        try {
            const data = await loginMutation.mutateAsync({
                email: values.email,
                password: values.password,
                rememberMe: values.rememberMe,
            });

            if (data.requiresTwoFactor) {
                const from = (location.state as { from?: Location } | null)?.from;
                navigate(APP_ROUTES.twoFactor, {
                    state: {
                        challengeToken: data.challengeToken,
                        email: values.email,
                        from,
                    },
                });
                return;
            }

            addToast({
                variant: data.user.isEmailConfirmed ? 'success' : 'info',
                title: data.user.isEmailConfirmed
                    ? `Bem-vindo, ${data.user.firstName}!`
                    : 'Confirme seu e-mail para continuar',
                description: data.user.isEmailConfirmed
                    ? 'Sessão iniciada com sucesso.'
                    : 'Verifique sua caixa de entrada ou solicite um novo link na próxima tela.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Falha ao entrar',
                description: getApiErrorMessage(error, 'Verifique seu e-mail e senha.'),
            });
        }
    };

    return (
        <AuthLayout
            title="Acesse o painel da clínica"
            subtitle="Agenda, prontuários e fila de atendimento prontos para o seu expediente."
        >
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
                <Input
                    label="E-mail"
                    type="email"
                    autoComplete="email"
                    placeholder="seu@email.com.br"
                    requiredMark
                    error={errors.email?.message}
                    {...register('email')}
                />

                <Input
                    label="Senha"
                    labelAction={
                        <Link
                            to={APP_ROUTES.forgotPassword}
                            className="text-xs font-medium text-brand-700 hover:text-brand-800 dark:text-brand-400 dark:hover:text-brand-300 underline-offset-4 hover:underline"
                        >
                            Esqueceu a senha?
                        </Link>
                    }
                    type="password"
                    autoComplete="current-password"
                    placeholder="Digite sua senha"
                    requiredMark
                    error={errors.password?.message}
                    {...register('password')}
                />

                <div className="flex items-center justify-between gap-3 pt-1">
                    <label className="inline-flex min-h-11 items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            className="h-4 w-4 rounded border-slate-300 accent-brand-700 dark:accent-brand-400 text-brand-700 focus:ring-brand-600 dark:border-slate-600 dark:bg-slate-800"
                            {...register('rememberMe')}
                        />
                        <span>Manter conectado neste dispositivo</span>
                    </label>
                </div>

                <Button
                    type="submit"
                    size="lg"
                    loading={loginMutation.isPending}
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    className="w-full"
                >
                    Entrar no painel
                </Button>
            </form>
        </AuthLayout>
    );
}

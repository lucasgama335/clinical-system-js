import { authKeys, type AuthenticatedUser } from '@/hooks/useAuthQueries';
import { apiClient, getApiErrorMessage, syncAccessToken } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import { loginSchema, type LoginFormValues } from '../../lib/validation';

type LoginResponse =
    | {
          requiresTwoFactor: true;
          challengeToken: string;
      }
    | {
          requiresTwoFactor?: false;
          user: AuthenticatedUser;
          accessToken: string;
      };

export function LoginPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const queryClient = useQueryClient();
    const addToast = useAppStore((s) => s.addToast);
    const [submitting, setSubmitting] = useState(false);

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
        setSubmitting(true);
        try {
            const { data } = await apiClient.post<LoginResponse>('/auth/login', {
                email: values.email,
                password: values.password,
                rememberMe: values.rememberMe,
            });

            if (data.requiresTwoFactor) {
                const from = (location.state as { from?: Location } | null)?.from;
                navigate('/autenticacao-dois-fatores', {
                    state: {
                        challengeToken: data.challengeToken,
                        email: values.email,
                        from,
                    },
                });
                return;
            }

            // Hidrata o cache do usuário imediatamente e ativa a sessão
            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken);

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
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthLayout
            title="Acessar sua conta"
            subtitle="Entre com suas credenciais de acesso para entrar no sistema."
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
                            to="/recuperar-senha"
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
                    loading={submitting}
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    className="w-full"
                >
                    Entrar
                </Button>
            </form>
        </AuthLayout>
    );
}

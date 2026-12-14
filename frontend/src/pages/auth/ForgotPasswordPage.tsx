import { FullScreenSpinner } from '@/components/ui/FullScreenSpinner';
import { apiClient, getApiErrorMessage, invalidateLocalSession } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import {
    evaluatePasswordStrength,
    forgotPasswordSchema,
    resetPasswordSchema,
    type ForgotPasswordFormValues,
    type ResetPasswordFormValues,
} from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';

type RecoveryStep = 'request' | 'sent' | 'reset' | 'done';

export function ForgotPasswordPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const resetToken = searchParams.get('token')?.trim() || '';
    const authStatus = useAuthStore((s) => s.status);
    const addToast = useAppStore((s) => s.addToast);

    const [step, setStep] = useState<'request' | 'sent' | 'done'>('request');
    const [targetEmail, setTargetEmail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [cooldown, setCooldown] = useState(0);

    const activeStep: RecoveryStep = resetToken ? 'reset' : step;

    const requestForm = useForm<ForgotPasswordFormValues>({
        resolver: zodResolver(forgotPasswordSchema),
        defaultValues: { email: '' },
    });

    const resetForm = useForm<ResetPasswordFormValues>({
        resolver: zodResolver(resetPasswordSchema),
        defaultValues: { password: '', confirmPassword: '' },
    });

    const watchedPassword = useWatch({ control: resetForm.control, name: 'password' }) || '';
    const strength = evaluatePasswordStrength(watchedPassword);

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = window.setInterval(() => {
            setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    // Sem ?token= na URL, comporta-se como rota de visitante (redireciona quem já está logado)
    if (!resetToken && activeStep !== 'done') {
        if (authStatus === 'loading') return <FullScreenSpinner />;
        if (authStatus === 'authenticated') return <Navigate to="/app" replace />;
    }

    const onRequestSubmit = async (values: ForgotPasswordFormValues) => {
        setSubmitting(true);
        try {
            await apiClient.post('/auth/forgot-password', { email: values.email });
            setTargetEmail(values.email);
            setStep('sent');
            setCooldown(30);
            addToast({
                variant: 'info',
                title: 'Solicitação recebida',
                description: 'Se o e-mail estiver cadastrado, enviaremos o link de recuperação.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível enviar o link',
                description: getApiErrorMessage(error, 'Tente novamente em alguns instantes.'),
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleResend = async () => {
        if (cooldown > 0 || !targetEmail) return;
        setSubmitting(true);
        try {
            await apiClient.post('/auth/forgot-password', { email: targetEmail });
            setCooldown(30);
            addToast({
                variant: 'info',
                title: 'Solicitação reenviada',
                description: 'Verifique sua caixa de entrada e a pasta de spam.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Falha ao reenviar',
                description: getApiErrorMessage(
                    error,
                    'Aguarde alguns instantes antes de tentar novamente.',
                ),
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleRequestNewLink = () => {
        resetForm.reset();
        setSearchParams({}, { replace: true });
        setStep('request');
    };

    const onResetSubmit = async (values: ResetPasswordFormValues) => {
        if (!resetToken) {
            handleRequestNewLink();
            addToast({
                variant: 'error',
                title: 'Token ausente',
                description: 'Solicite um novo link de recuperação por e-mail.',
            });
            return;
        }

        setSubmitting(true);
        try {
            await apiClient.post('/auth/reset-password', {
                resetPasswordToken: resetToken,
                password: values.password,
                passwordConfirmation: values.confirmPassword,
            });

            // O backend revoga todas as sessões ao redefinir a senha; limpamos eventual sessão local e o token da URL
            invalidateLocalSession();
            queryClient.clear();
            setSearchParams({}, { replace: true });
            setStep('done');

            addToast({
                variant: 'success',
                title: 'Senha redefinida',
                description: 'Sua nova senha já está ativa para acesso.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível redefinir a senha',
                description: getApiErrorMessage(
                    error,
                    'O link pode ter expirado ou já ter sido utilizado. Solicite um novo link.',
                ),
            });
        } finally {
            setSubmitting(false);
        }
    };

    const strengthBarColors = [
        'bg-slate-200 dark:bg-slate-700',
        'bg-red-500',
        'bg-amber-500',
        'bg-brand-500',
        'bg-emerald-600',
    ];

    const headerCopy: Record<RecoveryStep, { title: string; subtitle: string }> = {
        request: {
            title: 'Recuperar senha',
            subtitle: 'Informe seu e-mail cadastrado para receber um link seguro de redefinição.',
        },
        sent: {
            title: 'Verifique seu e-mail',
            subtitle: 'Enviamos as instruções de recuperação com validade de 30 minutos.',
        },
        reset: {
            title: 'Definir nova senha',
            subtitle: 'Escolha uma senha forte que você não utilize em outros serviços.',
        },
        done: {
            title: 'Senha atualizada',
            subtitle: 'Tudo pronto. Você já pode acessar sua conta com a nova credencial.',
        },
    };

    return (
        <AuthLayout title={headerCopy[activeStep].title} subtitle={headerCopy[activeStep].subtitle}>
            {activeStep === 'request' && (
                <form
                    onSubmit={requestForm.handleSubmit(onRequestSubmit)}
                    noValidate
                    className="space-y-5"
                >
                    <Input
                        label="E-mail da conta"
                        type="email"
                        autoComplete="email"
                        placeholder="nome@empresa.com.br"
                        requiredMark
                        error={requestForm.formState.errors.email?.message}
                        {...requestForm.register('email')}
                    />

                    <Button type="submit" size="lg" loading={submitting} className="w-full">
                        Enviar link de recuperação
                    </Button>

                    <div className="pt-2 text-center">
                        <Link
                            to="/login"
                            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            <span>Voltar para o login</span>
                        </Link>
                    </div>
                </form>
            )}

            {activeStep === 'sent' && (
                <div className="space-y-5">
                    <div className="flex items-start gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                        <MailCheck
                            className="h-5 w-5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <div className="text-sm text-slate-700 dark:text-slate-300">
                            <p>
                                Se o endereço{' '}
                                <strong className="font-semibold text-slate-900 dark:text-white">
                                    {targetEmail}
                                </strong>{' '}
                                estiver cadastrado, você receberá o link de redefinição em
                                instantes.
                            </p>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Caso não encontre na caixa de entrada, verifique também a pasta de
                                spam ou lixo eletrônico.
                            </p>
                        </div>
                    </div>

                    <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        className="w-full"
                        onClick={() => navigate('/login')}
                    >
                        Voltar para o login
                    </Button>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={cooldown > 0 || submitting}
                            onClick={handleResend}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            className="tabular-nums"
                        >
                            {cooldown > 0 ? `Reenviar em ${cooldown}s` : 'Reenviar e-mail'}
                        </Button>

                        <button
                            type="button"
                            onClick={() => setStep('request')}
                            className="min-h-10 px-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                        >
                            Alterar e-mail
                        </button>
                    </div>
                </div>
            )}

            {activeStep === 'reset' && (
                <form
                    onSubmit={resetForm.handleSubmit(onResetSubmit)}
                    noValidate
                    className="space-y-5"
                >
                    <div className="space-y-3">
                        <Input
                            label="Nova senha"
                            type="password"
                            autoComplete="new-password"
                            placeholder="Mínimo de 8 caracteres"
                            requiredMark
                            error={resetForm.formState.errors.password?.message}
                            {...resetForm.register('password')}
                        />

                        {/* Accessible password strength meter */}
                        <div className="space-y-2" aria-live="polite">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-slate-500 dark:text-slate-400">
                                    Força da senha
                                </span>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                    {strength.label}
                                </span>
                            </div>
                            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                                {[1, 2, 3, 4].map((index) => (
                                    <div
                                        key={index}
                                        className={`h-1.5 rounded-full transition-colors duration-150 ${
                                            strength.score >= index
                                                ? strengthBarColors[strength.score]
                                                : 'bg-slate-200 dark:bg-slate-800'
                                        }`}
                                    />
                                ))}
                            </div>
                            <ul className="grid grid-cols-2 gap-1.5 pt-1 text-xs text-slate-600 dark:text-slate-400">
                                {[
                                    { ok: strength.checks.minLength, text: '8+ caracteres' },
                                    { ok: strength.checks.hasUppercase, text: '1 letra maiúscula' },
                                    { ok: strength.checks.hasNumber, text: '1 número' },
                                    { ok: strength.checks.hasSymbol, text: '1 símbolo especial' },
                                ].map((rule) => (
                                    <li key={rule.text} className="flex items-center gap-1.5">
                                        <Check
                                            className={`h-3.5 w-3.5 shrink-0 ${
                                                rule.ok
                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                    : 'text-slate-300 dark:text-slate-700'
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span
                                            className={
                                                rule.ok ? 'text-slate-900 dark:text-slate-200' : ''
                                            }
                                        >
                                            {rule.text}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    <Input
                        label="Confirmar nova senha"
                        type="password"
                        autoComplete="new-password"
                        placeholder="Repita a nova senha"
                        requiredMark
                        error={resetForm.formState.errors.confirmPassword?.message}
                        {...resetForm.register('confirmPassword')}
                    />

                    <Button type="submit" size="lg" loading={submitting} className="w-full">
                        Salvar nova senha
                    </Button>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={handleRequestNewLink}
                            className="min-h-10 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                        >
                            Solicitar novo link
                        </button>

                        <Link
                            to="/login"
                            className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Login</span>
                        </Link>
                    </div>
                </form>
            )}

            {activeStep === 'done' && (
                <div className="space-y-5 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        A senha da conta <strong>{targetEmail || 'cadastrada'}</strong> foi
                        atualizada com segurança.
                    </p>
                    <Button
                        type="button"
                        size="lg"
                        className="w-full"
                        onClick={() => navigate('/login')}
                    >
                        Ir para o login
                    </Button>
                </div>
            )}
        </AuthLayout>
    );
}

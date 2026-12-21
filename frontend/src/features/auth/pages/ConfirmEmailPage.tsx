import { APP_ROUTES } from '@/app/router/routeMeta';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { AuthLayout } from '@/shared/components/layout/AuthLayout';
import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { AlertCircle, CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useConfirmEmail, useCurrentUser, useResendConfirmationEmail } from '../api/authQueries';
import { useLogout } from '../hooks/useLogout';

type ConfirmStep = 'verifying' | 'verified' | 'failed' | 'pending';

interface VerificationResult {
    status: 'verified' | 'failed';
    errorMessage?: string;
}

export function ConfirmEmailPage() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const confirmToken = searchParams.get('token')?.trim() || '';

    const authStatus = useAuthStore((s) => s.status);
    const addToast = useAppStore((s) => s.addToast);
    const { logout, isLoggingOut } = useLogout();

    const {
        data: currentUser,
        isLoading: isLoadingUser,
        isError: isUserError,
        error: userError,
        isFetching: isRefetchingUser,
        refetch: refetchCurrentUser,
    } = useCurrentUser();

    const { mutateAsync: confirmEmail } = useConfirmEmail();
    const resendMutation = useResendConfirmationEmail();

    const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
    const [cooldown, setCooldown] = useState(0);
    const processedTokenRef = useRef<string | null>(null);

    const step: ConfirmStep = verificationResult
        ? verificationResult.status
        : confirmToken
          ? 'verifying'
          : 'pending';

    useEffect(() => {
        if (cooldown <= 0) return;
        const timer = window.setInterval(() => {
            setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    useEffect(() => {
        if (!confirmToken || processedTokenRef.current === confirmToken) return;
        processedTokenRef.current = confirmToken;

        void confirmEmail(confirmToken)
            .then(() => {
                setVerificationResult({ status: 'verified' });
                setSearchParams({}, { replace: true });
                addToast({
                    variant: 'success',
                    title: 'E-mail confirmado',
                    description: 'Seu endereço foi verificado com sucesso.',
                });
            })
            .catch((error: unknown) => {
                const message = getApiErrorMessage(
                    error,
                    'O link de confirmação é inválido ou expirou.',
                );
                setVerificationResult({ status: 'failed', errorMessage: message });
                setSearchParams({}, { replace: true });
            });
    }, [confirmToken, confirmEmail, setSearchParams, addToast]);

    // Sem ?token= na URL: apenas usuários autenticados e ainda não confirmados ficam nesta tela
    if (step === 'pending') {
        if (authStatus === 'loading') return <FullScreenSpinner />;
        if (authStatus === 'unauthenticated') return <Navigate to={APP_ROUTES.login} replace />;
        if (isLoadingUser) return <FullScreenSpinner />;
        if (currentUser?.isEmailConfirmed) return <Navigate to={APP_ROUTES.home} replace />;
    }

    const handleResendAuthenticated = async () => {
        if (cooldown > 0) return;
        try {
            await resendMutation.mutateAsync();
            setVerificationResult(null);
            setCooldown(30);
            addToast({
                variant: 'success',
                title: 'Link reenviado',
                description: 'Verifique sua caixa de entrada e a pasta de spam.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível reenviar o link',
                description: getApiErrorMessage(
                    error,
                    'Aguarde alguns instantes e tente novamente.',
                ),
            });
        }
    };

    const handleCheckConfirmed = async () => {
        const result = await refetchCurrentUser();
        if (result.data?.isEmailConfirmed) {
            addToast({
                variant: 'success',
                title: 'E-mail confirmado',
                description: 'Acesso ao painel liberado.',
            });
            navigate(APP_ROUTES.home, { replace: true });
            return;
        }
        addToast({
            variant: 'info',
            title: 'Confirmação ainda pendente',
            description: 'Abra o link enviado para o seu e-mail antes de continuar.',
        });
    };

    const isAuthenticated = authStatus === 'authenticated';

    const headerCopy: Record<ConfirmStep, { title: string; subtitle: string }> = {
        verifying: {
            title: 'Validando confirmação',
            subtitle: 'Aguarde um instante enquanto verificamos seu link de segurança.',
        },
        verified: {
            title: 'E-mail confirmado',
            subtitle:
                'Seu endereço de e-mail foi validado e sua conta já está liberada para acesso.',
        },
        failed: {
            title: 'Não foi possível confirmar',
            subtitle: isAuthenticated
                ? 'Solicite um novo link abaixo para liberar o acesso à sua conta.'
                : 'Entre na sua conta para solicitar um novo link de confirmação.',
        },
        pending: {
            title: 'Confirme seu e-mail',
            subtitle:
                'Para sua segurança, confirme seu endereço de e-mail antes de acessar o sistema.',
        },
    };

    return (
        <AuthLayout title={headerCopy[step].title} subtitle={headerCopy[step].subtitle}>
            {step === 'verifying' && (
                <div
                    role="status"
                    aria-live="polite"
                    className="flex flex-col items-center justify-center gap-3 py-6 text-center"
                >
                    <Loader2
                        className="h-8 w-8 animate-spin text-brand-700 dark:text-brand-400"
                        aria-hidden="true"
                    />
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Confirmando seu endereço de e-mail...
                    </p>
                </div>
            )}

            {step === 'verified' && (
                <div className="space-y-5 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Verificação concluída com sucesso. Você já pode usar o sistema normalmente.
                    </p>
                    <Button
                        type="button"
                        size="lg"
                        className="w-full"
                        onClick={() =>
                            navigate(isAuthenticated ? APP_ROUTES.home : APP_ROUTES.login, {
                                replace: true,
                            })
                        }
                    >
                        {isAuthenticated ? 'Acessar o painel' : 'Ir para o login'}
                    </Button>
                </div>
            )}

            {step === 'failed' && (
                <div className="space-y-5">
                    {verificationResult?.errorMessage && (
                        <div
                            role="alert"
                            className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                        >
                            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{verificationResult.errorMessage}</span>
                        </div>
                    )}

                    {isAuthenticated && currentUser && !currentUser.isEmailConfirmed ? (
                        <div className="space-y-3">
                            <Button
                                type="button"
                                size="lg"
                                className="w-full tabular-nums"
                                disabled={cooldown > 0}
                                loading={resendMutation.isPending}
                                onClick={handleResendAuthenticated}
                                leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                            >
                                {cooldown > 0
                                    ? `Reenviar em ${cooldown}s`
                                    : `Reenviar link para ${currentUser.email}`}
                            </Button>

                            <Button
                                type="button"
                                variant="ghost"
                                size="md"
                                className="w-full"
                                loading={isLoggingOut}
                                onClick={() => void logout()}
                                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                            >
                                Sair da conta
                            </Button>
                        </div>
                    ) : (
                        <Button
                            type="button"
                            size="lg"
                            className="w-full"
                            onClick={() =>
                                navigate(isAuthenticated ? APP_ROUTES.home : APP_ROUTES.login, {
                                    replace: true,
                                })
                            }
                        >
                            {isAuthenticated ? 'Voltar ao painel' : 'Ir para o login'}
                        </Button>
                    )}
                </div>
            )}

            {step === 'pending' && (isUserError || !currentUser) && (
                <div className="space-y-5">
                    <div
                        role="alert"
                        className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            {getApiErrorMessage(
                                userError,
                                'Não foi possível carregar os dados da sua conta. Tente novamente.',
                            )}
                        </span>
                    </div>

                    <div className="space-y-2.5">
                        <Button
                            type="button"
                            size="lg"
                            className="w-full"
                            loading={isRefetchingUser}
                            onClick={() => void refetchCurrentUser()}
                            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        >
                            Tentar novamente
                        </Button>

                        <Button
                            type="button"
                            variant="ghost"
                            size="md"
                            className="w-full"
                            loading={isLoggingOut}
                            onClick={() => void logout()}
                            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                        >
                            Sair da conta
                        </Button>
                    </div>
                </div>
            )}

            {step === 'pending' && currentUser && (
                <div className="space-y-5">
                    <div className="flex items-start gap-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                        <MailCheck
                            className="h-5 w-5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                        />
                        <div className="text-sm text-slate-700 dark:text-slate-300">
                            <p>
                                Enviamos um link de confirmação para{' '}
                                <strong className="font-semibold text-slate-900 dark:text-white break-all">
                                    {currentUser.email}
                                </strong>
                                .
                            </p>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Abra o link recebido (inclusive pelo celular) para liberar seu
                                acesso. Se o endereço estiver incorreto, solicite o ajuste ao
                                administrador.
                            </p>
                        </div>
                    </div>

                    <div className="space-y-2.5">
                        <Button
                            type="button"
                            size="lg"
                            className="w-full"
                            loading={isRefetchingUser}
                            onClick={handleCheckConfirmed}
                        >
                            Já confirmei meu e-mail
                        </Button>

                        <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            className="w-full tabular-nums"
                            disabled={cooldown > 0}
                            loading={resendMutation.isPending}
                            onClick={handleResendAuthenticated}
                            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                        >
                            {cooldown > 0
                                ? `Reenviar em ${cooldown}s`
                                : 'Reenviar e-mail de confirmação'}
                        </Button>
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-center">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            loading={isLoggingOut}
                            onClick={() => void logout()}
                            leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Sair da conta
                        </Button>
                    </div>
                </div>
            )}
        </AuthLayout>
    );
}

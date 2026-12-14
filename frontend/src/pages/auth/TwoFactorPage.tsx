import { authKeys, type AuthenticatedUser } from '@/hooks/useAuthQueries';
import { apiClient, getApiErrorMessage, syncAccessToken } from '@/lib/api';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { AlertCircle, ArrowLeft, KeyRound, Smartphone } from 'lucide-react';
import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate, type Location } from 'react-router';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/FormFields';
import { cn } from '../../lib/cn';
import {
    twoFactorBackupSchema,
    twoFactorOtpSchema,
    type TwoFactorBackupValues,
} from '../../lib/validation';
import { useAppStore } from '../../store/useAppStore';

type TwoFactorMethod = 'authenticator' | 'backup';

interface TwoFactorLocationState {
    challengeToken?: string;
    email?: string;
    from?: Location;
}

interface VerifyTwoFactorResponse {
    user: AuthenticatedUser;
    accessToken: string;
}

export function TwoFactorPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const queryClient = useQueryClient();
    const state = location.state as TwoFactorLocationState | null;
    const challengeToken = state?.challengeToken || '';
    const targetEmail = state?.email || '';
    const addToast = useAppStore((s) => s.addToast);

    const [method, setMethod] = useState<TwoFactorMethod>('authenticator');
    const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
    const [trustDevice, setTrustDevice] = useState(true);
    const [otpError, setOtpError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

    const backupForm = useForm<TwoFactorBackupValues>({
        resolver: zodResolver(twoFactorBackupSchema),
        defaultValues: { recoveryCode: '' },
    });

    if (!challengeToken) {
        return <Navigate to="/login" replace />;
    }

    const handleDigitChange = (index: number, rawValue: string) => {
        const numeric = rawValue.replace(/\D/g, '');
        setOtpError(null);

        if (numeric.length > 1) {
            const next = [...digits];
            for (let i = 0; i < numeric.length && index + i < 6; i += 1) {
                next[index + i] = numeric[i];
            }
            setDigits(next);
            const focusIdx = Math.min(index + numeric.length, 5);
            inputRefs.current[focusIdx]?.focus();
            return;
        }

        const next = [...digits];
        next[index] = numeric;
        setDigits(next);

        if (numeric && index < 5) {
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handleDigitKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Backspace' && !digits[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        } else if (event.key === 'ArrowLeft' && index > 0) {
            event.preventDefault();
            inputRefs.current[index - 1]?.focus();
        } else if (event.key === 'ArrowRight' && index < 5) {
            event.preventDefault();
            inputRefs.current[index + 1]?.focus();
        }
    };

    const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
        const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        event.preventDefault();
        const next = ['', '', '', '', '', ''];
        for (let i = 0; i < pasted.length; i += 1) {
            next[i] = pasted[i];
        }
        setDigits(next);
        setOtpError(null);
        inputRefs.current[Math.min(pasted.length, 5)]?.focus();
    };

    const submitVerification = async (
        payload:
            { code: string; trustDevice: boolean } | { recoveryCode: string; trustDevice: boolean },
    ) => {
        setSubmitting(true);
        try {
            const { data } = await apiClient.post<VerifyTwoFactorResponse>('/auth/2fa/verify', {
                challengeToken,
                ...payload,
            });

            queryClient.setQueryData(authKeys.me(), data.user);
            syncAccessToken(data.accessToken);

            addToast({
                variant: data.user.isEmailConfirmed ? 'success' : 'info',
                title: data.user.isEmailConfirmed
                    ? `Bem-vindo, ${data.user.firstName}!`
                    : 'Confirme seu e-mail para continuar',
                description: data.user.isEmailConfirmed
                    ? 'Autenticação em dois fatores concluída.'
                    : 'Verifique sua caixa de entrada ou solicite um novo link na próxima tela.',
            });
            // <GuestRoute /> detecta status === 'authenticated' e redireciona preservando state.from
        } catch (error) {
            const message = getApiErrorMessage(
                error,
                'Não foi possível validar o código. Tente novamente.',
            );

            if (axios.isAxiosError(error)) {
                const status = error.response?.status;
                if (status === 401 || status === 403 || status === 429) {
                    addToast({
                        variant: 'error',
                        title:
                            status === 403
                                ? 'Conta suspensa'
                                : status === 429
                                  ? 'Verificação bloqueada'
                                  : 'Verificação expirada',
                        description: message,
                    });
                    navigate('/login', { replace: true });
                    return;
                }
            }

            if ('code' in payload) {
                setOtpError(message);
            } else {
                backupForm.setError('recoveryCode', { message });
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleOtpSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const code = digits.join('');
        const parsed = twoFactorOtpSchema.safeParse({ code, trustDevice });
        if (!parsed.success) {
            setOtpError(parsed.error.issues[0]?.message || 'Código inválido.');
            return;
        }
        await submitVerification({ code: parsed.data.code, trustDevice });
    };

    const handleBackupSubmit = async (values: TwoFactorBackupValues) => {
        await submitVerification({
            recoveryCode: values.recoveryCode.trim().toUpperCase(),
            trustDevice: false,
        });
    };

    return (
        <AuthLayout
            title="Autenticação em dois fatores"
            subtitle={`Proteção adicional ativa para ${targetEmail || 'sua conta'}. Informe o código gerado no seu autenticador.`}
        >
            <div className="space-y-5">
                <div
                    role="tablist"
                    aria-label="Método de verificação em dois fatores"
                    className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                >
                    <button
                        type="button"
                        role="tab"
                        aria-selected={method === 'authenticator'}
                        onClick={() => setMethod('authenticator')}
                        className={cn(
                            'flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            method === 'authenticator'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                        )}
                    >
                        <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Aplicativo</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={method === 'backup'}
                        onClick={() => setMethod('backup')}
                        className={cn(
                            'flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                            method === 'backup'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
                        )}
                    >
                        <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Recuperação</span>
                    </button>
                </div>

                {method === 'authenticator' ? (
                    <form onSubmit={handleOtpSubmit} noValidate className="space-y-5">
                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                Código de 6 dígitos
                            </legend>
                            <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                                {digits.map((digit, index) => (
                                    <input
                                        key={index}
                                        ref={(el) => {
                                            inputRefs.current[index] = el;
                                        }}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        maxLength={6}
                                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                                        aria-label={`Dígito ${index + 1} de 6`}
                                        aria-invalid={Boolean(otpError) || undefined}
                                        value={digit}
                                        onChange={(e) => handleDigitChange(index, e.target.value)}
                                        onKeyDown={(e) => handleDigitKeyDown(index, e)}
                                        onPaste={handlePaste}
                                        className={cn(
                                            'h-12 sm:h-14 w-full rounded-xl border bg-white text-center font-mono text-lg font-semibold tabular-nums text-slate-900 transition-colors dark:bg-slate-900 dark:text-white',
                                            otpError
                                                ? 'border-red-500 dark:border-red-500'
                                                : 'border-slate-300 focus:border-brand-600 dark:border-slate-700 dark:focus:border-brand-500',
                                        )}
                                    />
                                ))}
                            </div>
                            {otpError && (
                                <p
                                    role="alert"
                                    className="flex items-start gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                                >
                                    <AlertCircle
                                        className="h-3.5 w-3.5 mt-0.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{otpError}</span>
                                </p>
                            )}
                        </fieldset>

                        <label className="inline-flex min-h-11 items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={trustDevice}
                                onChange={(e) => setTrustDevice(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 accent-brand-700 dark:accent-brand-400 text-brand-700 focus:ring-brand-600 dark:border-slate-600 dark:bg-slate-800"
                            />
                            <span>Confiar neste dispositivo por 30 dias</span>
                        </label>

                        <Button type="submit" size="lg" loading={submitting} className="w-full">
                            Verificar e entrar no painel
                        </Button>
                    </form>
                ) : (
                    <form
                        onSubmit={backupForm.handleSubmit(handleBackupSubmit)}
                        noValidate
                        className="space-y-5"
                    >
                        <Input
                            label="Código de recuperação de uso único"
                            placeholder="XXXX-XXXX-XX"
                            className="font-mono uppercase tracking-wider"
                            helperText="Use um dos códigos salvos durante a ativação do 2FA."
                            error={backupForm.formState.errors.recoveryCode?.message}
                            {...backupForm.register('recoveryCode')}
                        />

                        <Button type="submit" size="lg" loading={submitting} className="w-full">
                            Validar código de recuperação
                        </Button>
                    </form>
                )}

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-center">
                    <Link
                        to="/login"
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Voltar para o login</span>
                    </Link>
                </div>
            </div>
        </AuthLayout>
    );
}

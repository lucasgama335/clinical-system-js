import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useLogout } from '@/features/auth/hooks/useLogout';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { AuthLayout } from '@/shared/components/layout/AuthLayout';
import { Button } from '@/shared/components/ui/Button';
import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { cn } from '@/shared/utils/cn';
import { AlertCircle, CheckCircle2, FileText, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useMyConsents, useRegisterConsentsBatch } from '../api/consentsQueries';
import { ConsentPolicyModal } from '../components/ConsentPolicyModal';
import type { ConsentPolicyDefinition, ConsentType } from '../types';
import { indexActiveConsentsByType } from '../utils/consentHelpers';

export function AcceptConsentsPage() {
    const navigate = useNavigate();
    const authStatus = useAuthStore((s) => s.status);
    const addToast = useAppStore((s) => s.addToast);
    const { logout, isLoggingOut } = useLogout();

    const {
        data: currentUser,
        isLoading: isLoadingUser,
        isError: isUserError,
        error: userError,
        refetch: refetchUser,
    } = useCurrentUser();

    const {
        data: overview,
        isLoading: isLoadingConsents,
        isError: isConsentsError,
        error: consentsError,
        isFetching: isRefetchingConsents,
        refetch: refetchConsents,
    } = useMyConsents(Boolean(currentUser?.isEmailConfirmed));

    const batchMutation = useRegisterConsentsBatch();

    const [checkedMap, setCheckedMap] = useState<Partial<Record<ConsentType, boolean>>>({});
    const [readingPolicy, setReadingPolicy] = useState<ConsentPolicyDefinition | null>(null);

    const policiesToDisplay = useMemo(() => {
        if (!overview) return { requiredPending: [], optionalPending: [] };

        const activeByType = indexActiveConsentsByType(overview.active);
        const requiredPending = overview.pendingRequired;
        const optionalPending = overview.policies.filter(
            (policy) => !policy.required && activeByType.get(policy.type)?.version !== policy.version,
        );

        return { requiredPending, optionalPending };
    }, [overview]);

    if (authStatus === 'loading') return <FullScreenSpinner />;
    if (authStatus === 'unauthenticated') return <Navigate to={APP_ROUTES.login} replace />;
    if (isLoadingUser) return <FullScreenSpinner />;

    if (currentUser && !currentUser.isEmailConfirmed) {
        return <Navigate to={APP_ROUTES.confirmEmail} replace />;
    }

    if (!isUserError && currentUser && isLoadingConsents) {
        return <FullScreenSpinner />;
    }

    if (overview?.isCompliant) {
        return <Navigate to={APP_ROUTES.home} replace />;
    }

    const allRequiredChecked =
        policiesToDisplay.requiredPending.length > 0 &&
        policiesToDisplay.requiredPending.every((policy) => Boolean(checkedMap[policy.type]));

    const togglePolicy = (type: ConsentType) => {
        setCheckedMap((prev) => ({ ...prev, [type]: !prev[type] }));
    };

    const handleAcceptSelected = async (event: FormEvent) => {
        event.preventDefault();
        if (!allRequiredChecked) return;

        const selectedPolicies = [
            ...policiesToDisplay.requiredPending,
            ...policiesToDisplay.optionalPending,
        ].filter((policy) => Boolean(checkedMap[policy.type]));

        try {
            await batchMutation.mutateAsync({
                consents: selectedPolicies.map((policy) => ({
                    type: policy.type,
                    version: policy.version,
                })),
            });

            addToast({
                variant: 'success',
                title: 'Termos aceitos',
                description: 'Seus consentimentos foram registrados. Bem-vindo ao painel.',
            });
            navigate(APP_ROUTES.home, { replace: true });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível registrar o aceite',
                description: getApiErrorMessage(error),
            });
        }
    };

    const hasLoadError = isUserError || isConsentsError || !currentUser || !overview;

    return (
        <AuthLayout
            title="Termos e Privacidade"
            subtitle="Revise e aceite as políticas obrigatórias vigentes para liberar seu acesso ao sistema."
        >
            {hasLoadError ? (
                <div className="space-y-5">
                    <div
                        role="alert"
                        className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            {getApiErrorMessage(
                                userError ?? consentsError,
                                'Não foi possível carregar os termos vigentes. Tente novamente.',
                            )}
                        </span>
                    </div>

                    <div className="space-y-2.5">
                        <Button
                            type="button"
                            size="lg"
                            className="w-full"
                            loading={isRefetchingConsents}
                            onClick={() => {
                                void refetchUser();
                                void refetchConsents();
                            }}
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
            ) : (
                <form onSubmit={handleAcceptSelected} className="space-y-5">
                    <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/70 p-3.5 text-xs text-brand-900 dark:border-brand-800/70 dark:bg-brand-950/40 dark:text-brand-200">
                        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                            Registramos a data, hora, versão aceita e origem técnica para sua
                            segurança e conformidade com a LGPD. Você poderá consultar ou gerenciar
                            suas preferências a qualquer momento no Perfil.
                        </span>
                    </div>

                    {/* Obrigatórios pendentes */}
                    <div className="space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Termos obrigatórios ({policiesToDisplay.requiredPending.length})
                        </p>

                        {policiesToDisplay.requiredPending.map((policy) => {
                            const checked = Boolean(checkedMap[policy.type]);
                            return (
                                <div
                                    key={policy.type}
                                    className={cn(
                                        'rounded-xl border p-3.5 transition-colors space-y-2',
                                        checked
                                            ? 'border-brand-300 bg-brand-50/40 dark:border-brand-700 dark:bg-brand-500/10'
                                            : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50',
                                    )}
                                >
                                    <label className="flex items-start gap-3 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => togglePolicy(policy.type)}
                                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-brand-700 dark:accent-brand-400 shrink-0"
                                        />
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                    {policy.title}
                                                    <span
                                                        className="ml-0.5 text-red-600 dark:text-red-400"
                                                        aria-hidden="true"
                                                    >
                                                        *
                                                    </span>
                                                </span>
                                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                                    v{policy.version}
                                                </span>
                                            </div>
                                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                                {policy.summary}
                                            </p>
                                        </div>
                                    </label>

                                    <div className="pl-7">
                                        <button
                                            type="button"
                                            onClick={() => setReadingPolicy(policy)}
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                        >
                                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                            <span>Ler texto completo</span>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Opcionais (opt-in explícito, nunca pré-marcados) */}
                    {policiesToDisplay.optionalPending.length > 0 && (
                        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Preferências opcionais
                            </p>

                            {policiesToDisplay.optionalPending.map((policy) => {
                                const checked = Boolean(checkedMap[policy.type]);
                                return (
                                    <div
                                        key={policy.type}
                                        className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60 space-y-2"
                                    >
                                        <label className="flex items-start gap-3 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => togglePolicy(policy.type)}
                                                className="mt-1 h-4 w-4 rounded border-slate-300 accent-brand-700 dark:accent-brand-400 shrink-0"
                                            />
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-sm font-medium text-slate-900 dark:text-white">
                                                        {policy.title}
                                                    </span>
                                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        Opcional · v{policy.version}
                                                    </span>
                                                </div>
                                                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                                    {policy.summary}
                                                </p>
                                            </div>
                                        </label>

                                        <div className="pl-7">
                                            <button
                                                type="button"
                                                onClick={() => setReadingPolicy(policy)}
                                                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400 cursor-pointer"
                                            >
                                                <FileText
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                <span>Ler detalhes</span>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        disabled={!allRequiredChecked}
                        loading={batchMutation.isPending}
                        leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                    >
                        Aceitar e continuar
                    </Button>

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
                </form>
            )}

            <ConsentPolicyModal
                policy={readingPolicy}
                onClose={() => setReadingPolicy(null)}
                onAccept={
                    readingPolicy && !checkedMap[readingPolicy.type]
                        ? (policy) => {
                              setCheckedMap((prev) => ({ ...prev, [policy.type]: true }));
                              setReadingPolicy(null);
                          }
                        : undefined
                }
            />
        </AuthLayout>
    );
}
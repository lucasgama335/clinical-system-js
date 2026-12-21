import { APP_ROUTES } from '@/app/router/routeMeta';
import { useCurrentUser } from '@/features/auth/api/authQueries';
import { useLogout } from '@/features/auth/hooks/useLogout';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { FullScreenSpinner } from '@/shared/components/feedback/FullScreenSpinner';
import { Button } from '@/shared/components/ui/Button';
import { APP_NAME, APP_NAME_INITIAL } from '@/shared/config/appConfig';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { cn } from '@/shared/utils/cn';
import {
    AlertCircle,
    CheckCircle2,
    Clock,
    FileText,
    LogOut,
    Moon,
    RefreshCw,
    ShieldCheck,
    Sun,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useMyConsents, useRegisterConsentsBatch } from '../api/consentsQueries';
import { ConsentPolicyModal } from '../components/ConsentPolicyModal';
import type { ConsentPolicyDefinition, ConsentType } from '../types';
import { indexActiveConsentsByType } from '../utils/consentHelpers';

const HOW_IT_WORKS_STEPS = [
    {
        title: 'Revise os termos',
        description: 'Leia os resumos e abra o texto completo quando quiser entender melhor.',
    },
    {
        title: 'Marque e aceite',
        description: 'Selecione os termos obrigatórios e, se desejar, as preferências opcionais.',
    },
    {
        title: 'Acesse o sistema',
        description: 'Seu aceite é registrado e você é levado direto para o painel.',
    },
] as const;

export function AcceptConsentsPage() {
    const navigate = useNavigate();
    const authStatus = useAuthStore((s) => s.status);
    const addToast = useAppStore((s) => s.addToast);
    const { logout, isLoggingOut } = useLogout();
    const { isDark, toggleTheme } = useResolvedTheme();

    const {
        data: currentUser,
        isLoading: isLoadingUser,
        error: userError,
        refetch: refetchUser,
    } = useCurrentUser();

    const {
        data: overview,
        isLoading: isLoadingConsents,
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
            (policy) =>
                !policy.required && activeByType.get(policy.type)?.version !== policy.version,
        );

        return { requiredPending, optionalPending };
    }, [overview]);

    if (authStatus === 'loading') return <FullScreenSpinner />;
    if (authStatus === 'unauthenticated') return <Navigate to={APP_ROUTES.login} replace />;
    if (isLoadingUser) return <FullScreenSpinner />;

    if (currentUser && !currentUser.isEmailConfirmed) {
        return <Navigate to={APP_ROUTES.confirmEmail} replace />;
    }

    if (currentUser && isLoadingConsents) {
        return <FullScreenSpinner />;
    }

    if (overview?.isCompliant) {
        return <Navigate to={APP_ROUTES.home} replace />;
    }

    const requiredPending = policiesToDisplay.requiredPending;
    const optionalPending = policiesToDisplay.optionalPending;
    const requiredChecked = requiredPending.filter((policy) =>
        Boolean(checkedMap[policy.type]),
    ).length;
    const requiredTotal = requiredPending.length;
    const remainingRequired = Math.max(0, requiredTotal - requiredChecked);
    const allRequiredChecked = requiredTotal > 0 && requiredChecked === requiredTotal;
    const progressPct = requiredTotal > 0 ? Math.round((requiredChecked / requiredTotal) * 100) : 0;

    const fullName = `${currentUser?.firstName ?? ''} ${currentUser?.lastName ?? ''}`.trim();
    const firstName = currentUser?.firstName?.trim() || '';
    const initials =
        `${currentUser?.firstName?.charAt(0) ?? ''}${currentUser?.lastName?.charAt(0) ?? ''}`
            .toUpperCase()
            .trim() || '?';

    const togglePolicy = (type: ConsentType) => {
        setCheckedMap((prev) => ({ ...prev, [type]: !prev[type] }));
    };

    const handleAcceptSelected = async (event: FormEvent) => {
        event.preventDefault();
        if (!allRequiredChecked) return;

        const selectedPolicies = [...requiredPending, ...optionalPending].filter((policy) =>
            Boolean(checkedMap[policy.type]),
        );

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

    const hasLoadError = !currentUser || !overview;

    return (
        <div className="relative min-h-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
            <a
                href="#consent-main"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
            >
                Pular para os termos
            </a>

            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-linear-to-b from-brand-50/90 via-sky-50/35 to-transparent dark:from-brand-950/40 dark:via-slate-950/10 dark:to-transparent"
            />

            <div className="relative z-10 flex min-h-screen flex-col">
                <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-950/80">
                    <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
                        <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-base font-display font-bold text-white shadow-sm">
                                {APP_NAME_INITIAL}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
                                    {APP_NAME}
                                </p>
                                <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                                    Área de termos e privacidade
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={toggleTheme}
                                aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
                                title={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
                                className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                                {isDark ? (
                                    <Sun className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Moon className="h-4 w-4" aria-hidden="true" />
                                )}
                                <span className="hidden sm:inline">
                                    {isDark ? 'Tema claro' : 'Tema escuro'}
                                </span>
                            </button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-9 px-2.5 text-xs"
                                loading={isLoggingOut}
                                onClick={() => void logout()}
                                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                            >
                                <span className="hidden sm:inline">Sair da conta</span>
                                <span className="sm:hidden">Sair</span>
                            </Button>
                        </div>
                    </div>
                </header>

                <main
                    id="consent-main"
                    className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
                >
                    <div className="mb-6 max-w-2xl">
                        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                            Revisão de privacidade
                        </p>
                        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                            Termos e privacidade
                        </h1>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                            {firstName ? `Olá, ${firstName}. ` : ''}
                            Falta pouco para liberar seu acesso ao sistema. Revise os termos abaixo,
                            marque os itens obrigatórios e, se quiser, escolha suas preferências
                            opcionais.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                        <aside className="space-y-4 lg:col-span-4">
                            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                    Sua conta
                                </p>
                                <div className="mt-3 flex items-center gap-3">
                                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
                                        {initials}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                            {fullName || 'Usuário'}
                                        </p>
                                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                            {currentUser?.email ?? 'Conta corporativa'}
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800/70">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        E-mail confirmado
                                    </span>
                                </div>
                            </section>

                            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                                <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                                    Como funciona
                                </h2>
                                <ol className="mt-4 space-y-3.5">
                                    {HOW_IT_WORKS_STEPS.map((step, index) => (
                                        <li key={step.title} className="flex items-start gap-3">
                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                                                {index + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                                    {step.title}
                                                </p>
                                                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                                    {step.description}
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>

                                <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">
                                    <Clock
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Registramos data, hora, versão aceita e origem técnica para
                                        sua segurança e conformidade com a LGPD. Você pode revisar
                                        suas preferências depois no perfil.
                                    </span>
                                </div>
                            </section>
                        </aside>

                        <div className="space-y-4 lg:col-span-8">
                            {hasLoadError ? (
                                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                                    <div
                                        role="alert"
                                        className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                                    >
                                        <AlertCircle
                                            className="mt-0.5 h-5 w-5 shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {getApiErrorMessage(
                                                userError ?? consentsError,
                                                'Não foi possível carregar os termos vigentes. Tente novamente.',
                                            )}
                                        </span>
                                    </div>

                                    <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="md"
                                            loading={isLoggingOut}
                                            onClick={() => void logout()}
                                            leftIcon={
                                                <LogOut className="h-4 w-4" aria-hidden="true" />
                                            }
                                        >
                                            Sair da conta
                                        </Button>
                                        <Button
                                            type="button"
                                            size="md"
                                            loading={isRefetchingConsents}
                                            onClick={() => {
                                                void refetchUser();
                                                void refetchConsents();
                                            }}
                                            leftIcon={
                                                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                            }
                                        >
                                            Tentar novamente
                                        </Button>
                                    </div>
                                </section>
                            ) : (
                                <form onSubmit={handleAcceptSelected} className="space-y-4">
                                    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                                        <header className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800/70">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                                        Termos obrigatórios
                                                    </h2>
                                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                                        {requiredTotal}{' '}
                                                        {requiredTotal === 1 ? 'item' : 'itens'}
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                    Estes itens precisam ser aceitos para liberar o
                                                    seu acesso.
                                                </p>
                                            </div>

                                            {requiredTotal > 0 && (
                                                <div className="shrink-0 rounded-xl bg-slate-50 px-3 py-2 sm:min-w-40 dark:bg-slate-950/50">
                                                    <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                                        Progresso
                                                    </p>
                                                    <p className="mt-0.5 text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                                                        {requiredChecked} de {requiredTotal} marcado
                                                        {requiredTotal === 1 ? '' : 's'}
                                                    </p>
                                                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                                        <div
                                                            className="h-full rounded-full bg-brand-600 transition-all duration-300 dark:bg-brand-400"
                                                            style={{ width: `${progressPct}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </header>

                                        <div className="mt-4 space-y-3">
                                            {requiredPending.map((policy) => {
                                                const checked = Boolean(checkedMap[policy.type]);
                                                return (
                                                    <div
                                                        key={policy.type}
                                                        className={cn(
                                                            'rounded-xl border p-3.5 transition-colors',
                                                            checked
                                                                ? 'border-brand-200 bg-brand-50/50 dark:border-brand-500/30 dark:bg-brand-500/10'
                                                                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40',
                                                        )}
                                                    >
                                                        <label className="flex cursor-pointer select-none items-start gap-3">
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() =>
                                                                    togglePolicy(policy.type)
                                                                }
                                                                className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 accent-brand-700 dark:accent-brand-400"
                                                            />
                                                            <div className="min-w-0 flex-1 space-y-1.5">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                                                        {policy.title}
                                                                    </span>
                                                                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                                                        Obrigatório
                                                                    </span>
                                                                    <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500">
                                                                        versão {policy.version}
                                                                    </span>
                                                                </div>
                                                                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                                                    {policy.summary}
                                                                </p>
                                                            </div>
                                                        </label>

                                                        <div className="mt-2 pl-8">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setReadingPolicy(policy)
                                                                }
                                                                className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
                                                            >
                                                                <FileText
                                                                    className="h-3.5 w-3.5"
                                                                    aria-hidden="true"
                                                                />
                                                                <span>Ler texto completo</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>

                                    {optionalPending.length > 0 && (
                                        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-slate-800 dark:bg-slate-900">
                                            <header className="border-b border-slate-100 pb-4 dark:border-slate-800/70">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                                                        Preferências opcionais
                                                    </h2>
                                                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                                                        Opcional
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                                    Você pode aceitar agora ou deixar para depois.
                                                    Nada aqui vem marcado por padrão.
                                                </p>
                                            </header>

                                            <div className="mt-4 space-y-3">
                                                {optionalPending.map((policy) => {
                                                    const checked = Boolean(
                                                        checkedMap[policy.type],
                                                    );
                                                    return (
                                                        <div
                                                            key={policy.type}
                                                            className={cn(
                                                                'rounded-xl border p-3.5 transition-colors',
                                                                checked
                                                                    ? 'border-brand-200 bg-brand-50/50 dark:border-brand-500/30 dark:bg-brand-500/10'
                                                                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40',
                                                            )}
                                                        >
                                                            <label className="flex cursor-pointer select-none items-start gap-3">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={checked}
                                                                    onChange={() =>
                                                                        togglePolicy(policy.type)
                                                                    }
                                                                    className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-slate-300 accent-brand-700 dark:accent-brand-400"
                                                                />
                                                                <div className="min-w-0 flex-1 space-y-1.5">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <span className="text-sm font-medium text-slate-900 dark:text-white">
                                                                            {policy.title}
                                                                        </span>
                                                                        <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500">
                                                                            versão {policy.version}
                                                                        </span>
                                                                    </div>
                                                                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                                                        {policy.summary}
                                                                    </p>
                                                                </div>
                                                            </label>

                                                            <div className="mt-2 pl-8">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setReadingPolicy(policy)
                                                                    }
                                                                    className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline dark:text-brand-400"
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
                                        </section>
                                    )}

                                    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div>
                                                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                                    {allRequiredChecked
                                                        ? 'Tudo pronto para continuar'
                                                        : `Faltam ${remainingRequired} ${
                                                              remainingRequired === 1
                                                                  ? 'termo obrigatório'
                                                                  : 'termos obrigatórios'
                                                          } para continuar`}
                                                </p>
                                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                                    Ao continuar, seu aceite é registrado com data,
                                                    hora e versão.
                                                </p>
                                            </div>
                                            <Button
                                                type="submit"
                                                size="lg"
                                                className="w-full shrink-0 sm:w-auto"
                                                disabled={!allRequiredChecked}
                                                loading={batchMutation.isPending}
                                                leftIcon={
                                                    <CheckCircle2
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                {batchMutation.isPending
                                                    ? 'Registrando aceite...'
                                                    : 'Aceitar e continuar'}
                                            </Button>
                                        </div>
                                    </section>
                                </form>
                            )}
                        </div>
                    </div>
                </main>

                <footer className="border-t border-slate-200/80 px-4 py-4 text-center text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                    Ambiente seguro · {APP_NAME}
                </footer>
            </div>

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
        </div>
    );
}

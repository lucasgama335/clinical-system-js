import { Button } from '@/shared/components/ui/Button';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';
import { useResolvedTheme } from '@/shared/hooks/useResolvedTheme';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import {
    ArrowLeft,
    Check,
    Copy,
    FileQuestion,
    Home,
    LockKeyhole,
    LogIn,
    Moon,
    RefreshCw,
    ServerCrash,
    ShieldAlert,
    Sun,
    Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ERROR_CODE_LIST, ERROR_PAGE_CONFIGS, type ErrorCode } from './errorConfigs';

const ERROR_ICONS: Record<ErrorCode, typeof FileQuestion> = {
    '401': LockKeyhole,
    '403': ShieldAlert,
    '404': FileQuestion,
    '500': ServerCrash,
    '503': Wrench,
};

interface ErrorPageProps {
    code: ErrorCode;
    /** Identificador real de correlação (ex.: requestId retornado pelo backend), quando disponível */
    referenceId?: string;
}

export function ErrorPage({ code, referenceId }: ErrorPageProps) {
    const location = useLocation();
    const navigate = useNavigate();
    const { isDark, toggleTheme } = useResolvedTheme();
    const addToast = useAppStore((s) => s.addToast);
    const { isCopied, copy } = useCopyToClipboard(1800);

    const config = ERROR_PAGE_CONFIGS[code];
    const Icon = ERROR_ICONS[code];

    const homePath = '/app';
    const showAttemptedPath = code === '404' && location.pathname !== '/erro/404';
    const showReferenceBox = Boolean(referenceId) && (code === '500' || code === '503');

    const handleRetry = () => {
        window.location.reload();
    };

    const handleCopyReference = async () => {
        if (!referenceId) return;
        const ok = await copy(referenceId, 'ref');
        addToast({
            variant: ok ? 'info' : 'error',
            title: ok ? 'Código copiado' : 'Não foi possível copiar',
            description: ok
                ? `Referência ${referenceId} copiada para a área de transferência.`
                : 'Selecione o código manualmente para copiar.',
        });
    };

    const handleGoBack = () => {
        if (window.history.length > 1) {
            navigate(-1);
        } else {
            navigate(homePath);
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
            <a
                href="#error-main"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-brand-fg"
            >
                Pular para o conteúdo principal
            </a>

            <header className="flex h-16 items-center justify-between px-5 sm:px-8 border-b border-slate-200/80 bg-white/90 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-950/90">
                <Link
                    to={homePath}
                    className="flex items-center gap-2.5 text-slate-900 dark:text-white"
                >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-brand-fg font-display font-bold text-sm">
                        V
                    </span>
                    <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                        Vértice
                    </span>
                </Link>

                <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                    {isDark ? (
                        <>
                            <Sun className="h-4 w-4" aria-hidden="true" />
                            <span>Tema claro</span>
                        </>
                    ) : (
                        <>
                            <Moon className="h-4 w-4" aria-hidden="true" />
                            <span>Tema escuro</span>
                        </>
                    )}
                </button>
            </header>

            <main
                id="error-main"
                className="flex flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8"
            >
                <motion.section
                    key={code}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    aria-labelledby="error-page-title"
                    className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 sm:p-9 dark:border-slate-800 dark:bg-slate-900"
                >
                    <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-4">
                            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300 shrink-0">
                                <Icon className="h-6 w-6" aria-hidden="true" />
                            </div>
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Erro HTTP
                                </p>
                                <p className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-brand-700 dark:text-brand-300 tabular-nums leading-none mt-1">
                                    {config.code}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="mt-6 space-y-3">
                        <h1
                            id="error-page-title"
                            className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                        >
                            {config.title}
                        </h1>
                        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                            {config.description}
                        </p>
                    </div>

                    {showAttemptedPath && (
                        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Rota solicitada
                            </p>
                            <p className="mt-0.5 font-mono text-xs font-medium text-slate-800 dark:text-slate-200 break-all">
                                {location.pathname}
                            </p>
                        </div>
                    )}

                    {showReferenceBox && referenceId && (
                        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                            <div className="min-w-0">
                                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                    Código de referência
                                </p>
                                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums truncate">
                                    {referenceId}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => void handleCopyReference()}
                                aria-label="Copiar código de referência"
                                className="inline-flex min-h-9.5 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/20 cursor-pointer transition-colors shrink-0"
                            >
                                {isCopied('ref') ? (
                                    <>
                                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Copiado</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Copiar</span>
                                    </>
                                )}
                            </button>
                        </div>
                    )}

                    <p className="mt-5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {config.guidance}
                    </p>

                    <div className="mt-7 flex flex-col sm:flex-row sm:items-center gap-2.5 pt-5 border-t border-slate-100 dark:border-slate-800">
                        {config.primaryAction === 'login' && (
                            <Button
                                type="button"
                                onClick={() => navigate('/login')}
                                leftIcon={<LogIn className="h-4 w-4" aria-hidden="true" />}
                                className="w-full sm:w-auto"
                            >
                                Ir para o login
                            </Button>
                        )}

                        {config.primaryAction === 'home' && (
                            <Button
                                type="button"
                                onClick={() => navigate(homePath)}
                                leftIcon={<Home className="h-4 w-4" aria-hidden="true" />}
                                className="w-full sm:w-auto"
                            >
                                Ir para o início
                            </Button>
                        )}

                        {config.primaryAction === 'retry' && (
                            <>
                                <Button
                                    type="button"
                                    onClick={handleRetry}
                                    leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                                    className="w-full sm:w-auto"
                                >
                                    Tentar novamente
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => navigate(homePath)}
                                    leftIcon={<Home className="h-4 w-4" aria-hidden="true" />}
                                    className="w-full sm:w-auto"
                                >
                                    Ir para o início
                                </Button>
                            </>
                        )}

                        {config.primaryAction !== 'retry' && (
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={handleGoBack}
                                leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
                                className="w-full sm:w-auto"
                            >
                                Voltar
                            </Button>
                        )}
                    </div>
                </motion.section>
            </main>

            {import.meta.env.DEV && (
                <footer className="border-t border-slate-200/80 dark:border-slate-800/80 px-5 py-4 sm:px-8">
                    <nav
                        aria-label="Visualizar páginas de erro (desenvolvimento)"
                        className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-slate-500 dark:text-slate-400"
                    >
                        {ERROR_CODE_LIST.map((errCode, idx) => {
                            const active = code === errCode;
                            return (
                                <span key={errCode} className="inline-flex items-center gap-3">
                                    {idx > 0 && (
                                        <span
                                            aria-hidden="true"
                                            className="text-slate-300 dark:text-slate-700"
                                        >
                                            ·
                                        </span>
                                    )}
                                    <Link
                                        to={`/erro/${errCode}`}
                                        aria-current={active ? 'page' : undefined}
                                        className={cn(
                                            'py-1 font-mono tabular-nums transition-colors whitespace-nowrap',
                                            active
                                                ? 'font-semibold text-brand-700 dark:text-brand-300 underline underline-offset-4'
                                                : 'hover:text-slate-900 dark:hover:text-slate-200',
                                        )}
                                    >
                                        {errCode}
                                    </Link>
                                </span>
                            );
                        })}
                    </nav>
                </footer>
            )}
        </div>
    );
}

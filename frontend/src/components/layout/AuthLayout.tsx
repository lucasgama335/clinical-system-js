import { KeyRound, Layers, Moon, ShieldCheck, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import authBgImage from '../../assets/images/auth_architectural_bg_1796845381485.jpg';
import { cn } from '../../lib/cn';
import { useAppStore } from '../../store/useAppStore';
import { useAuthStore } from '../../store/useAuthStore';

interface AuthLayoutProps {
    title: string;
    subtitle: string;
    children: ReactNode;
}

const AUTH_NAV_LINKS = [
    { to: '/login', label: 'Login' },
    { to: '/recuperar-senha', label: 'Recuperar senha' },
];

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
    const location = useLocation();
    const theme = useAppStore((s) => s.theme);
    const setTheme = useAppStore((s) => s.setTheme);
    const authStatus = useAuthStore((s) => s.status);
    const [bgFailed, setBgFailed] = useState(false);

    const isAuthenticated = authStatus === 'authenticated';
    const isDark =
        theme === 'dark' ||
        (theme === 'system' &&
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches);

    const toggleTheme = () => {
        setTheme(isDark ? 'light' : 'dark');
    };

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 lg:grid lg:grid-cols-12">
            <a
                href="#auth-main"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
            >
                Pular para o formulário principal
            </a>

            {/* Left architectural showcase panel (desktop) */}
            <aside className="relative hidden lg:flex lg:col-span-5 xl:col-span-5 flex-col justify-between overflow-hidden bg-slate-900 p-10 xl:p-12 text-white">
                {!bgFailed ? (
                    <img
                        src={authBgImage}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        onError={() => setBgFailed(true)}
                        className="absolute inset-0 h-full w-full object-cover"
                    />
                ) : (
                    <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-linear-to-br from-slate-900 via-brand-900 to-slate-950"
                    />
                )}
                <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-linear-to-t from-brand-950/95 via-brand-900/70 to-brand-900/50"
                />

                <div className="relative z-10 flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 ring-1 ring-white/25 text-white font-display font-bold text-base shadow-sm">
                        V
                    </div>
                    <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
                        Vértice
                    </span>
                </div>

                <div className="relative z-10 max-w-md space-y-6">
                    <h2 className="font-display text-3xl xl:text-4xl font-bold leading-tight tracking-tight text-white">
                        Arquitetura base pronta para escalar seus produtos.
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-200/90">
                        Fluxos completos de autenticação, controle de acesso por perfis e gestão de
                        equipes com foco em clareza, resposta tátil e acessibilidade.
                    </p>

                    <div className="grid grid-cols-1 gap-3 pt-4 border-t border-white/15 text-sm text-slate-200">
                        <div className="flex items-center gap-3">
                            <ShieldCheck
                                className="h-4 w-4 text-brand-300 shrink-0"
                                aria-hidden="true"
                            />
                            <span>Validação tipada com Zod e proteção em dois fatores</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <Layers
                                className="h-4 w-4 text-brand-300 shrink-0"
                                aria-hidden="true"
                            />
                            <span>Estrutura modular mobile-first preparada para API Node.js</span>
                        </div>
                        <div className="flex items-center gap-3">
                            <KeyRound
                                className="h-4 w-4 text-brand-300 shrink-0"
                                aria-hidden="true"
                            />
                            <span>Matriz granular de permissões por módulo e departamento</span>
                        </div>
                    </div>
                </div>

                <div className="relative z-10 text-xs text-slate-300/80">
                    Vértice · Base Frontend React &amp; TypeScript
                </div>
            </aside>

            {/* Right form viewport */}
            <div className="flex min-h-screen flex-col lg:col-span-7 xl:col-span-7">
                <header className="flex h-16 items-center justify-between px-5 sm:px-8 lg:px-10 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur-sm">
                    <Link
                        to={isAuthenticated ? '/app' : '/login'}
                        className="flex items-center gap-2.5 text-slate-900 dark:text-white lg:invisible"
                    >
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white font-display font-bold text-sm">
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
                    id="auth-main"
                    className="flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-8 sm:py-12"
                >
                    <motion.div
                        key={location.pathname}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full max-w-110"
                    >
                        <div className="mb-7">
                            <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
                                {title}
                            </h1>
                            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                                {subtitle}
                            </p>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
                            {children}
                        </div>
                    </motion.div>
                </main>

                {!isAuthenticated && (
                    <footer className="border-t border-slate-200/80 dark:border-slate-800/80 px-5 py-4 sm:px-8">
                        <nav
                            aria-label="Navegação entre telas de autenticação"
                            className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-slate-500 dark:text-slate-400"
                        >
                            {AUTH_NAV_LINKS.map((item, idx) => {
                                const active = location.pathname === item.to;
                                return (
                                    <span key={item.to} className="inline-flex items-center gap-3">
                                        {idx > 0 && (
                                            <span
                                                aria-hidden="true"
                                                className="text-slate-300 dark:text-slate-700"
                                            >
                                                ·
                                            </span>
                                        )}
                                        <Link
                                            to={item.to}
                                            aria-current={active ? 'page' : undefined}
                                            className={cn(
                                                'py-1 transition-colors whitespace-nowrap',
                                                active
                                                    ? 'font-semibold text-brand-700 dark:text-brand-300 underline underline-offset-4'
                                                    : 'hover:text-slate-900 dark:hover:text-slate-200',
                                            )}
                                        >
                                            {item.label}
                                        </Link>
                                    </span>
                                );
                            })}
                        </nav>
                    </footer>
                )}
            </div>
        </div>
    );
}

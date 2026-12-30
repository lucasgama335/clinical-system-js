import { Button } from '@/shared/components/ui/Button';
import { APP_NAME } from '@/shared/config/appConfig';
import { usePwaInstallPrompt } from '@/shared/hooks/usePwaInstallPrompt';
import { cn } from '@/shared/utils/cn';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';

export function MobileInstallAppCard() {
    const { canShowInstallCard, platform, isInstalling, promptInstall, dismiss } =
        usePwaInstallPrompt();

    if (!canShowInstallCard) {
        return null;
    }

    const isPromptPlatform = platform === 'prompt';

    return (
        <section
            aria-label={`Atalho e instalação do ${APP_NAME}`}
            data-testid="mobile-install-app-card"
            className={cn(
                'mb-4 rounded-2xl border border-brand-200/80 bg-white p-4 shadow-sm dark:border-brand-800/70 dark:bg-slate-900',
                !isPromptPlatform && 'lg:hidden',
            )}
        >
            <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                    {isPromptPlatform ? (
                        <>
                            <Smartphone className="h-5 w-5 lg:hidden" aria-hidden="true" />
                            <Monitor className="hidden h-5 w-5 lg:block" aria-hidden="true" />
                        </>
                    ) : (
                        <Smartphone className="h-5 w-5" aria-hidden="true" />
                    )}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                            {isPromptPlatform ? (
                                <>
                                    <span className="lg:hidden">
                                        Instalar {APP_NAME} no celular
                                    </span>
                                    <span className="hidden lg:inline">
                                        Adicionar atalho na área de trabalho
                                    </span>
                                </>
                            ) : (
                                `Instalar ${APP_NAME} no celular`
                            )}
                        </h2>
                        <button
                            type="button"
                            onClick={dismiss}
                            aria-label="Fechar aviso de instalação"
                            className="-mt-1 -mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer transition-colors"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>

                    {isPromptPlatform ? (
                        <>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                <span className="lg:hidden">
                                    Adicione à tela inicial para abrir em tela cheia e com acesso
                                    mais rápido no dia a dia.
                                </span>
                                <span className="hidden lg:inline">
                                    Crie um atalho com o ícone do {APP_NAME} para abrir o sistema em
                                    1 clique, em janela própria.
                                </span>
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    loading={isInstalling}
                                    leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                                    onClick={() => void promptInstall()}
                                >
                                    <span className="lg:hidden">Instalar app</span>
                                    <span className="hidden lg:inline">Criar atalho</span>
                                </Button>
                                <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
                                    Agora não
                                </Button>
                            </div>
                        </>
                    ) : (
                        <>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                                Toque em{' '}
                                <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                                    <Share className="h-3.5 w-3.5" aria-hidden="true" />
                                    Compartilhar
                                </span>{' '}
                                e depois em{' '}
                                <strong className="font-semibold text-slate-800 dark:text-slate-200">
                                    &ldquo;Adicionar à Tela de Início&rdquo;
                                </strong>
                                .
                            </p>
                            <div className="mt-3">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={dismiss}
                                >
                                    Entendi
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}

import { APP_ROUTES } from '@/app/router/routeMeta';
import { Loader2, MonitorPlay, RefreshCw, Smartphone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { TvPairingRequestResult } from '../types';

interface TvPairingScreenProps {
    status: 'loading' | 'pending' | 'expired' | 'error';
    request: TvPairingRequestResult | null;
    error: string | null;
    notice: string | null;
}

export function TvPairingScreen({ status, request, error, notice }: TvPairingScreenProps) {
    const pairingUrl =
        request && typeof window !== 'undefined'
            ? `${window.location.origin}${APP_ROUTES.queuePanel}?pairCode=${encodeURIComponent(request.pairingCode)}`
            : '';

    return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_20%,#1e293b_0%,#020617_70%)] px-6 py-8 text-slate-100">
            <div className="flex w-full max-w-4xl flex-col items-center gap-6 text-center">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-900/70 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-slate-300">
                    <MonitorPlay className="h-4 w-4 text-sky-400" aria-hidden="true" />
                    <span>Painel de Chamadas</span>
                </div>
                <div className="space-y-2">
                    <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                        Pareamento da TV
                    </h1>
                    <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                        Esta tela ainda não está vinculada a um painel. Informe o código abaixo em{' '}
                        <strong className="font-semibold text-white">
                            Painel TV → Painéis de TV → Parear nova TV
                        </strong>{' '}
                        ou escaneie o QR Code com um usuário autorizado.
                    </p>
                </div>

                {notice && (
                    <div
                        role="status"
                        className="max-w-xl rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
                    >
                        {notice}
                    </div>
                )}

                <div className="grid w-full grid-cols-1 items-center gap-6 rounded-3xl border border-white/10 bg-slate-900/65 p-6 shadow-2xl backdrop-blur sm:grid-cols-[1fr_auto] sm:p-8">
                    <div className="flex flex-col items-center gap-4 sm:items-start sm:text-left">
                        {status === 'loading' && (
                            <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-slate-300 sm:items-start">
                                <Loader2
                                    className="h-8 w-8 animate-spin text-sky-400"
                                    aria-hidden="true"
                                />
                                <p className="text-sm">Gerando código de pareamento...</p>
                            </div>
                        )}

                        {status === 'error' && (
                            <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-slate-300 sm:items-start">
                                <RefreshCw className="h-8 w-8 text-amber-400" aria-hidden="true" />
                                <p className="text-sm text-amber-100">
                                    {error ?? 'Não foi possível gerar o código agora.'}
                                </p>
                                <p className="text-xs text-slate-400">
                                    Tentando novamente automaticamente...
                                </p>
                            </div>
                        )}

                        {(status === 'pending' || status === 'expired') && request && (
                            <>
                                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">
                                    Código de pareamento
                                </p>
                                <p className="font-mono text-5xl font-black tracking-[0.08em] text-white tabular-nums sm:text-7xl">
                                    {request.pairingCode}
                                </p>
                                <p
                                    className={
                                        status === 'expired'
                                            ? 'text-sm font-medium text-amber-300'
                                            : 'text-sm text-slate-300'
                                    }
                                >
                                    {status === 'expired'
                                        ? 'Código expirado. Gerando um novo código...'
                                        : 'Válido por 10 minutos. Aguardando aprovação...'}
                                </p>
                                <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/20 bg-sky-500/10 px-3 py-1 text-xs text-sky-200">
                                    <Loader2
                                        className="h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    <span>Aguardando aprovação do administrador</span>
                                </div>
                            </>
                        )}

                        <div className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left text-xs leading-relaxed text-slate-300">
                            <p className="flex items-center gap-2 font-semibold text-white">
                                <Smartphone
                                    className="h-4 w-4 shrink-0 text-sky-300"
                                    aria-hidden="true"
                                />
                                Como parear
                            </p>
                            <ol className="mt-2 list-decimal space-y-1 pl-5">
                                <li>Acesse o sistema com um usuário autorizado.</li>
                                <li>
                                    Abra <strong>Painel TV → Painéis de TV</strong>.
                                </li>
                                <li>
                                    Clique em <strong>Parear nova TV</strong>, selecione o painel e
                                    digite o código.
                                </li>
                            </ol>
                        </div>
                    </div>

                    <div className="flex flex-col items-center gap-2">
                        {pairingUrl ? (
                            <div className="rounded-2xl bg-white p-3 shadow-lg">
                                <QRCodeSVG
                                    value={pairingUrl}
                                    size={208}
                                    bgColor="#ffffff"
                                    fgColor="#0f172a"
                                />
                            </div>
                        ) : (
                            <div className="flex h-56 w-56 items-center justify-center rounded-2xl border border-dashed border-white/15 text-xs text-slate-400">
                                QR Code indisponível
                            </div>
                        )}
                        <span className="text-[11px] text-slate-400">
                            Escaneie para abrir o pareamento
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}

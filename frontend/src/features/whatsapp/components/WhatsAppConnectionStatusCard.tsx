import { Button } from '@/shared/components/ui/Button';
import { cn } from '@/shared/utils/cn';
import { formatDateTime } from '@/shared/utils/date';
import {
    AlertTriangle,
    Clock,
    Loader2,
    LogOut,
    MessageCircle,
    Pause,
    Power,
    QrCode,
    Wifi,
    WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
    WhatsappSessionStatus,
    WhatsappSessionView,
} from '../schemas/whatsappResponseSchemas';
import { WhatsAppCard } from './WhatsAppPage';

const STATUS_UI: Record<
    WhatsappSessionStatus,
    {
        label: string;
        title: string;
        description: string;
        icon: typeof MessageCircle;
        iconClass: string;
    }
> = {
    disconnected: {
        label: 'Desconectado',
        title: 'WhatsApp desconectado',
        description:
            'Conecte o número exclusivo da clínica para começar a enviar mensagens aos pacientes.',
        icon: WifiOff,
        iconClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
    initializing: {
        label: 'Conectando',
        title: 'Conectando o WhatsApp...',
        description: 'Aguarde alguns instantes enquanto preparamos a conexão.',
        icon: Loader2,
        iconClass: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200',
    },
    qr_ready: {
        label: 'Aguardando leitura',
        title: 'Escaneie o QR Code para conectar',
        description: 'Use o celular do número exclusivo da clínica para ler o código abaixo.',
        icon: QrCode,
        iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200',
    },
    authenticated: {
        label: 'Quase pronto',
        title: 'Quase pronto...',
        description: 'Número reconhecido. Aguardando a conexão ficar disponível.',
        icon: Loader2,
        iconClass: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-200',
    },
    ready: {
        label: 'Conectado',
        title: 'WhatsApp conectado',
        description: 'O número está pronto para receber e enviar mensagens.',
        icon: MessageCircle,
        iconClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200',
    },
    paused: {
        label: 'Pausado',
        title: 'Envios pausados',
        description: 'A conexão está ativa, mas nenhuma mensagem será enviada até você retomar.',
        icon: Pause,
        iconClass: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200',
    },
    error: {
        label: 'Com problema',
        title: 'Não foi possível conectar',
        description: 'Confira o aviso acima e tente conectar novamente.',
        icon: AlertTriangle,
        iconClass: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-200',
    },
};

const STATUS_BADGE_CLASSES: Record<WhatsappSessionStatus, string> = {
    disconnected:
        'bg-slate-100 text-slate-700 ring-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    initializing:
        'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    qr_ready:
        'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    authenticated:
        'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30',
    ready: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30',
    paused: 'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30',
    error: 'bg-red-50 text-red-700 ring-red-200/70 dark:bg-red-500/15 dark:text-red-200 dark:ring-red-500/30',
};

interface WhatsAppConnectionStatusCardProps {
    session: WhatsappSessionView;
    qrSecondsLeft: number | null;
    canConnect: boolean;
    canPause: boolean;
    canLogout: boolean;
    sessionBusy: boolean;
    connecting: boolean;
    onConnect: () => void;
    onPause: () => void;
    onLogout: () => void;
    className?: string;
}

export function WhatsAppConnectionStatusCard({
    session,
    qrSecondsLeft,
    canConnect,
    canPause,
    canLogout,
    sessionBusy,
    connecting,
    onConnect,
    onPause,
    onLogout,
    className,
}: WhatsAppConnectionStatusCardProps) {
    const ui = STATUS_UI[session.status];
    const Icon = ui.icon;
    const spinning = session.status === 'initializing' || session.status === 'authenticated';
    const description =
        session.status === 'ready'
            ? `Número conectado com final ${session.connectedPhoneLast4 ?? '••••'}. Tudo pronto para enviar mensagens.`
            : session.status === 'paused' && session.pausedReason
              ? session.pausedReason
              : ui.description;

    const windowText = session.withinBusinessHours
        ? 'Envios liberados agora'
        : session.nextWindowStartsAt
          ? `Fora do horário de envio · próxima janela em ${formatDateTime(session.nextWindowStartsAt)}`
          : 'Fora do horário de envio';

    return (
        <WhatsAppCard
            className={className}
            title="Conexão do número"
            description="Veja se o WhatsApp está pronto para enviar mensagens."
            icon={<MessageCircle className="h-5 w-5" aria-hidden="true" />}
        >
            <div className="space-y-5">
                <div className="space-y-4">
                    <div className="flex items-start gap-4">
                        <span
                            className={cn(
                                'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
                                ui.iconClass,
                            )}
                        >
                            <Icon
                                className={cn('h-6 w-6', spinning && 'animate-spin')}
                                aria-hidden="true"
                            />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                                    {ui.title}
                                </h3>
                                <span
                                    className={cn(
                                        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
                                        STATUS_BADGE_CLASSES[session.status],
                                    )}
                                >
                                    {ui.label}
                                </span>
                            </div>
                            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                {description}
                            </p>
                        </div>
                    </div>

                    {(canConnect || canPause || canLogout) && (
                        <div className="flex flex-wrap gap-2 sm:justify-end">
                            {canConnect && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={onConnect}
                                    loading={connecting}
                                    disabled={sessionBusy}
                                    leftIcon={<Power className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Conectar WhatsApp
                                </Button>
                            )}
                            {canPause && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={onPause}
                                    disabled={sessionBusy}
                                    leftIcon={<Pause className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                    Pausar envios
                                </Button>
                            )}
                            {canLogout && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={onLogout}
                                    disabled={sessionBusy}
                                    leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                                    className="text-red-700 hover:border-red-200 hover:bg-red-50 dark:text-red-300 dark:hover:border-red-900 dark:hover:bg-red-950/30"
                                >
                                    Desconectar número
                                </Button>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                        {session.workerOnline ? (
                            <Wifi
                                className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                            />
                        ) : (
                            <WifiOff
                                className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400"
                                aria-hidden="true"
                            />
                        )}
                        <span>
                            Sistema de envio:{' '}
                            <strong className="font-semibold">
                                {session.workerOnline ? 'funcionando' : 'indisponível'}
                            </strong>
                        </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {windowText}
                    </span>
                    {session.lastHeartbeatAt && (
                        <span className="text-slate-500 dark:text-slate-400">
                            Atualizado em {formatDateTime(session.lastHeartbeatAt)}
                        </span>
                    )}
                </div>

                {session.qrCode && (
                    <div className="grid grid-cols-1 items-center gap-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 md:grid-cols-[1fr_auto] dark:border-slate-700 dark:bg-slate-950/40">
                        <div className="space-y-3">
                            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                                Como conectar
                            </h4>
                            <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                                <li className="flex gap-2.5">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800 dark:bg-brand-500/20 dark:text-brand-100">
                                        1
                                    </span>
                                    <span>Abra o WhatsApp no celular do número da clínica.</span>
                                </li>
                                <li className="flex gap-2.5">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800 dark:bg-brand-500/20 dark:text-brand-100">
                                        2
                                    </span>
                                    <span>
                                        Toque em <strong>Dispositivos conectados</strong> e depois
                                        em <strong>Conectar um dispositivo</strong>.
                                    </span>
                                </li>
                                <li className="flex gap-2.5">
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800 dark:bg-brand-500/20 dark:text-brand-100">
                                        3
                                    </span>
                                    <span>Aponte a câmera do celular para o QR Code ao lado.</span>
                                </li>
                            </ol>
                            <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {qrSecondsLeft !== null && qrSecondsLeft > 0
                                    ? `O código expira em ${qrSecondsLeft}s — renovamos automaticamente.`
                                    : 'Código expirado. Aguardando um novo código...'}
                            </p>
                        </div>
                        <div className="mx-auto rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                            <QRCodeSVG value={session.qrCode} size={220} marginSize={2} />
                        </div>
                    </div>
                )}
            </div>
        </WhatsAppCard>
    );
}

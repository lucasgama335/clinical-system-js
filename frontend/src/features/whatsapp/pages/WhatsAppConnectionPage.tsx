import { APP_ROUTES } from '@/app/router/routeMeta';
import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { buttonVariants } from '@/shared/components/ui/buttonVariants';
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog';
import { EmptyState } from '@/shared/components/ui/EmptyState';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Modal } from '@/shared/components/ui/Modal';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import {
    AlertTriangle,
    MessageCircle,
    Play,
    RefreshCw,
    Send,
    ShieldAlert,
    WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router';
import {
    useConnectWhatsApp,
    useLogoutWhatsApp,
    usePauseWhatsApp,
    useResumeWhatsApp,
    useSendTestMessage,
    useWhatsAppSession,
} from '../api/whatsappApi';
import { WhatsAppConnectionStatusCard } from '../components/WhatsAppConnectionStatusCard';
import { WhatsAppDailyUsageCard } from '../components/WhatsAppDailyUsageCard';
import { WhatsAppInfoNote, WhatsAppPageHeader } from '../components/WhatsAppPage';
import { WhatsAppSettingsCard } from '../components/WhatsAppSettingsCard';

export function WhatsAppConnectionPage() {
    const addToast = useAppStore((s) => s.addToast);
    const { isLoading: loadingPermissions, can } = useMyPermissions();
    const canManageSession = can(PERMISSIONS.WHATSAPP_SESSION_MANAGE);
    const canManageRules = can(PERMISSIONS.WHATSAPP_RULES_MANAGE);
    const canManageTemplates = can(PERMISSIONS.WHATSAPP_TEMPLATES_MANAGE);
    const canManageCampaigns = can(PERMISSIONS.WHATSAPP_CAMPAIGNS_MANAGE);
    const canViewMessages = can(PERMISSIONS.WHATSAPP_MESSAGES_SHOW);
    const canSendTestMessage = can(PERMISSIONS.WHATSAPP_MESSAGES_SEND);

    const sessionQuery = useWhatsAppSession(!loadingPermissions && canManageSession);
    const connectMutation = useConnectWhatsApp();
    const pauseMutation = usePauseWhatsApp();
    const resumeMutation = useResumeWhatsApp();
    const logoutMutation = useLogoutWhatsApp();
    const sendTestMutation = useSendTestMessage();
    const [confirmAction, setConfirmAction] = useState<'pause' | 'logout' | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [testModalOpen, setTestModalOpen] = useState(false);
    const [testPhone, setTestPhone] = useState('');
    const [testMessage, setTestMessage] = useState('');
    const [settingsExpanded, setSettingsExpanded] = useState(false);
    const settingsRef = useRef<HTMLDivElement>(null);

    const session = sessionQuery.data;

    useEffect(() => {
        if (session?.status !== 'qr_ready') return;
        const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [session?.status]);

    const qrSecondsLeft =
        session?.qrExpiresAt !== null && session?.qrExpiresAt !== undefined
            ? Math.max(0, Math.ceil((new Date(session.qrExpiresAt).getTime() - nowMs) / 1000))
            : null;

    if (!loadingPermissions && !canManageSession) {
        if (canManageRules) {
            return <Navigate to={APP_ROUTES.whatsappAutomations} replace />;
        }
        if (canManageTemplates) {
            return <Navigate to={APP_ROUTES.whatsappTemplates} replace />;
        }
        if (canManageCampaigns) {
            return <Navigate to={APP_ROUTES.whatsappCampaigns} replace />;
        }
        if (canViewMessages) {
            return <Navigate to={APP_ROUTES.whatsappMessages} replace />;
        }
        return (
            <EmptyState
                icon={
                    <ShieldAlert
                        className="h-6 w-6 text-red-600 dark:text-red-400"
                        aria-hidden="true"
                    />
                }
                title="Acesso restrito"
                description="Você não tem permissão para conectar ou configurar o WhatsApp da clínica."
                action={
                    <Link
                        to={APP_ROUTES.home}
                        className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                    >
                        Voltar ao início
                    </Link>
                }
            />
        );
    }

    const runAction = async (
        action: () => Promise<unknown>,
        successTitle: string,
        successDescription: string,
    ) => {
        try {
            await action();
            addToast({ variant: 'success', title: successTitle, description: successDescription });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível concluir a ação',
                description: getApiErrorMessage(error),
            });
        }
    };

    const handleConnect = () =>
        runAction(
            () => connectMutation.mutateAsync(),
            'Conectando o WhatsApp',
            'Aguarde alguns instantes. Se for a primeira vez, o QR Code aparecerá na tela.',
        );

    const handleResume = () =>
        runAction(
            () => resumeMutation.mutateAsync(),
            'Envios retomados',
            'As mensagens voltarão a ser enviadas dentro do horário permitido.',
        );

    const handlePause = async () => {
        setConfirmAction(null);
        await runAction(
            () => pauseMutation.mutateAsync({ reason: 'Pausa manual solicitada pelo painel' }),
            'Envios pausados',
            'A conexão continua ativa, mas nenhuma mensagem será enviada até você retomar.',
        );
    };

    const handleLogout = async () => {
        setConfirmAction(null);
        await runAction(
            () => logoutMutation.mutateAsync(),
            'Número desconectado',
            'Para voltar a enviar, será preciso conectar novamente lendo um QR Code.',
        );
    };

    const handleSendTest = async () => {
        try {
            await sendTestMutation.mutateAsync({
                phone: testPhone.trim(),
                message: testMessage.trim() || undefined,
            });
            addToast({
                variant: 'success',
                title: 'Mensagem de teste enviada para a fila',
                description:
                    'Ela será enviada dentro do horário permitido e respeitando o limite diário.',
            });
            setTestModalOpen(false);
            setTestPhone('');
            setTestMessage('');
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível enviar a mensagem de teste',
                description: getApiErrorMessage(error),
            });
        }
    };

    const openSettingsFromUsage = () => {
        setSettingsExpanded(true);
        window.requestAnimationFrame(() => {
            settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    };

    if (loadingPermissions || sessionQuery.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500 dark:text-slate-400">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando WhatsApp...</span>
            </div>
        );
    }

    if (sessionQuery.isError || !session) {
        return (
            <EmptyState
                icon={<MessageCircle className="h-6 w-6" aria-hidden="true" />}
                title="Não foi possível carregar o WhatsApp da clínica"
                description={getApiErrorMessage(
                    sessionQuery.error,
                    'Verifique sua conexão e tente novamente.',
                )}
                action={
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void sessionQuery.refetch()}
                    >
                        Tentar novamente
                    </Button>
                }
            />
        );
    }

    const hasConnectedNumber =
        session.desiredState !== 'logged_out' &&
        (session.status === 'ready' || session.status === 'paused') &&
        Boolean(session.connectedPhoneLast4);
    const isPaused =
        hasConnectedNumber && (Boolean(session.pausedAt) || session.desiredState === 'paused');
    const canConnect =
        !isPaused &&
        (session.desiredState !== 'running' || ['disconnected', 'error'].includes(session.status));
    const canPause =
        hasConnectedNumber && session.desiredState === 'running' && !session.pausedAt;
    const canLogout = session.desiredState === 'running' && !session.pausedAt;
    const sessionBusy =
        connectMutation.isPending ||
        pauseMutation.isPending ||
        resumeMutation.isPending ||
        logoutMutation.isPending;

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <WhatsAppPageHeader
                active="connection"
                title="WhatsApp da clínica"
                description="Conecte o número exclusivo da clínica para enviar avisos, confirmações, lembretes e mensagens aos pacientes."
                actions={
                    <>
                        {canSendTestMessage && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setTestModalOpen(true)}
                                leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                            >
                                Enviar teste
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void sessionQuery.refetch()}
                            loading={sessionQuery.isFetching}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Atualizar
                        </Button>
                    </>
                }
            />

            {!session.workerOnline && (
                <WhatsAppInfoNote
                    tone="warning"
                    icon={<WifiOff className="h-5 w-5" aria-hidden="true" />}
                    title="Sistema de envio indisponível"
                >
                    Nenhuma mensagem está sendo enviada agora. As mensagens continuam guardadas na
                    fila e serão enviadas quando o serviço voltar. Se o problema continuar, peça ao
                    responsável técnico para verificar o WhatsApp no servidor.
                </WhatsAppInfoNote>
            )}

            {isPaused && (
                <WhatsAppInfoNote
                    tone="warning"
                    icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
                    title="Envios pausados"
                    action={
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => void handleResume()}
                            loading={resumeMutation.isPending}
                            leftIcon={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                            Retomar envios
                        </Button>
                    }
                >
                    {session.pausedReason ??
                        'Nenhuma mensagem será enviada até você clicar em Retomar envios.'}
                </WhatsAppInfoNote>
            )}

            {session.status === 'error' && session.pausedReason && !isPaused && (
                <WhatsAppInfoNote
                    tone="warning"
                    icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
                    title="Não foi possível conectar"
                >
                    {session.pausedReason}
                </WhatsAppInfoNote>
            )}

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5">
                <WhatsAppConnectionStatusCard
                    className="lg:col-span-3"
                    session={session}
                    qrSecondsLeft={qrSecondsLeft}
                    canConnect={canConnect}
                    canPause={canPause}
                    canLogout={canLogout}
                    sessionBusy={sessionBusy}
                    connecting={connectMutation.isPending}
                    onConnect={() => void handleConnect()}
                    onPause={() => setConfirmAction('pause')}
                    onLogout={() => setConfirmAction('logout')}
                />
                <WhatsAppDailyUsageCard
                    className="lg:col-span-2"
                    session={session}
                    onOpenSettings={openSettingsFromUsage}
                />
            </div>

            <div ref={settingsRef} className="scroll-mt-6">
                <WhatsAppSettingsCard
                    session={session}
                    expanded={settingsExpanded}
                    onToggle={() => setSettingsExpanded((current) => !current)}
                />
            </div>

            <ConfirmDialog
                open={confirmAction === 'pause'}
                onClose={() => setConfirmAction(null)}
                onConfirm={() => void handlePause()}
                title="Pausar todos os envios?"
                description="A conexão continua ativa, mas nenhuma mensagem sai até você clicar em Retomar. Use em caso de suspeita de bloqueio, denúncias ou manutenção."
                confirmLabel="Pausar envios"
                cancelLabel="Cancelar"
                variant="danger"
            />

            <ConfirmDialog
                open={confirmAction === 'logout'}
                onClose={() => setConfirmAction(null)}
                onConfirm={() => void handleLogout()}
                title="Desconectar o número da clínica?"
                description="O aparelho será desvinculado. Para voltar a enviar, será preciso ler um novo QR Code no celular do número exclusivo."
                confirmLabel="Desconectar número"
                cancelLabel="Cancelar"
                variant="danger"
            />

            <Modal
                open={testModalOpen}
                onClose={() => {
                    if (!sendTestMutation.isPending) setTestModalOpen(false);
                }}
                title="Enviar mensagem de teste"
                description="Confira se o número está funcionando. A mensagem entra na fila e segue as mesmas regras de horário e limite."
                size="md"
                dismissible={!sendTestMutation.isPending}
            >
                <div className="space-y-4">
                    <Input
                        label="Telefone com DDD"
                        value={testPhone}
                        placeholder="(11) 99999-9999"
                        maxLength={30}
                        helperText="Durante testes, apenas números autorizados recebem mensagens."
                        onChange={(event) => setTestPhone(event.target.value)}
                    />
                    <Textarea
                        label="Mensagem (opcional)"
                        value={testMessage}
                        maxLength={700}
                        rows={3}
                        helperText="Se deixar em branco, enviamos um texto padrão de teste. O rodapé da clínica é acrescentado automaticamente."
                        onChange={(event) => setTestMessage(event.target.value)}
                    />
                    <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setTestModalOpen(false)}
                            disabled={sendTestMutation.isPending}
                        >
                            Cancelar
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleSendTest()}
                            loading={sendTestMutation.isPending}
                            disabled={testPhone.trim().length < 8}
                        >
                            Enviar teste
                        </Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

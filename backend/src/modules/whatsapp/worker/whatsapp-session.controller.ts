import { sanitizeSensitiveErrorText } from '@/common/utils/sanitize-sentry-event';
import { logger } from '@/common/utils/logger';
import * as Sentry from '@sentry/node';
import type { IWhatsAppProvider, WhatsAppConnectionEvent } from '../providers/whatsapp.provider';
import { DEFAULT_WHATSAPP_SESSION_KEY, type IWhatsappSessionsRepository, type WhatsappSessionUpdate } from '../repositories/whatsapp-sessions.repository';

const RECONCILE_INTERVAL_MS = 3_000;
const HEARTBEAT_INTERVAL_MS = 10_000;
const QR_TTL_MS = 90_000;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_BACKOFF_MINUTES = [1, 5, 15] as const;

export interface WhatsappSessionControllerDeps {
    provider: IWhatsAppProvider;
    sessionsRepository: IWhatsappSessionsRepository;
    sessionKey?: string;
}

function sanitizeReason(reason: string | undefined): string {
    const sanitized = sanitizeSensitiveErrorText(reason ?? 'Erro desconhecido no WhatsApp.').trim();
    return sanitized.length > 280 ? `${sanitized.slice(0, 277)}...` : sanitized;
}

function backoffMsForAttempt(attempt: number): number {
    const index = Math.min(Math.max(attempt - 1, 0), RECONNECT_BACKOFF_MINUTES.length - 1);
    return RECONNECT_BACKOFF_MINUTES[index] * 60_000;
}

function normalizeInitError(error: unknown): string {
    if (error instanceof Error) {
        if (/Waiting failed: \d+ms exceeded/i.test(error.message)) {
            return 'Tempo esgotado ao carregar o WhatsApp Web. Verifique a conexão do servidor e tente conectar novamente.';
        }
        return error.message;
    }
    return 'Falha ao inicializar o cliente do WhatsApp';
}

/**
 * Aplica o `desired_state` da sessão (escrito pela API), mantém o cliente do WhatsApp vivo,
 * grava status/QR/heartbeat no PostgreSQL e controla reconexão com backoff (1, 5 e 15 minutos).
 */
export class WhatsappSessionController {
    private readonly provider: IWhatsAppProvider;
    private readonly sessionsRepository: IWhatsappSessionsRepository;
    private readonly sessionKey: string;

    private started = false;
    private stopped = false;
    private clientStarted = false;
    private reconnectAttempts = 0;
    private nextReconnectAt = 0;
    private reconciling = false;
    private reconcileTimer: NodeJS.Timeout | null = null;
    private heartbeatTimer: NodeJS.Timeout | null = null;
    private lastObservedPausedAt: number | null = null;
    private lastObservedUpdatedAt: number | null = null;
    private loggedOutCleaned = false;
    private initEpoch = 0;

    constructor(deps: WhatsappSessionControllerDeps) {
        this.provider = deps.provider;
        this.sessionsRepository = deps.sessionsRepository;
        this.sessionKey = deps.sessionKey ?? DEFAULT_WHATSAPP_SESSION_KEY;
    }

    start(): void {
        if (this.started || this.stopped) {
            return;
        }
        this.started = true;
        this.provider.onConnection((event) => {
            void this.handleConnectionEvent(event).catch((error) => {
                logger.error({ err: error, event: event.type }, '[WhatsAppSessionController] Erro ao persistir evento de conexão');
            });
        });

        // Timers com ref mantêm o processo dedicado vivo mesmo quando o pool do PostgreSQL fecha conexões ociosas
        this.reconcileTimer = setInterval(() => {
            void this.reconcile();
        }, RECONCILE_INTERVAL_MS);

        this.heartbeatTimer = setInterval(() => {
            void this.writeHeartbeat();
        }, HEARTBEAT_INTERVAL_MS);

        logSafe('info', '[WhatsAppSessionController] Controlador de sessão iniciado; aguardando comando desired_state="running".');
        void this.reconcile();
    }

    async stop(): Promise<void> {
        this.stopped = true;
        this.initEpoch += 1;
        if (this.reconcileTimer) {
            clearInterval(this.reconcileTimer);
            this.reconcileTimer = null;
        }
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
        await this.provider.destroy();
        this.clientStarted = false;
    }

    private async writeHeartbeat(): Promise<void> {
        if (this.stopped) {
            return;
        }
        try {
            if (typeof this.sessionsRepository.touchHeartbeat === 'function') {
                await this.sessionsRepository.touchHeartbeat(this.sessionKey, new Date());
            } else {
                const updated = await this.sessionsRepository.updateBySessionKey(this.sessionKey, { lastHeartbeatAt: new Date() });
                if (updated?.updatedAt) {
                    this.lastObservedUpdatedAt = updated.updatedAt.getTime();
                }
            }
        } catch (error) {
            logger.error({ err: error }, '[WhatsAppSessionController] Falha ao gravar heartbeat');
        }
    }

    private async updateSession(data: WhatsappSessionUpdate): Promise<void> {
        try {
            const updated = await this.sessionsRepository.updateBySessionKey(this.sessionKey, data);
            if (updated?.updatedAt) {
                this.lastObservedUpdatedAt = updated.updatedAt.getTime();
            }
        } catch (error) {
            logger.error({ err: error }, '[WhatsAppSessionController] Falha ao atualizar sessão do WhatsApp');
        }
    }

    private scheduleReconnect(): void {
        this.reconnectAttempts += 1;
        if (this.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
            this.nextReconnectAt = Number.POSITIVE_INFINITY;
            return;
        }
        this.nextReconnectAt = Date.now() + backoffMsForAttempt(this.reconnectAttempts);
    }

    private async reconcile(): Promise<void> {
        if (this.stopped || this.reconciling) {
            return;
        }
        this.reconciling = true;
        try {
            const session = await this.sessionsRepository.getOrCreateDefault();

            if (session.desiredState === 'logged_out') {
                this.initEpoch += 1;
                if (!this.loggedOutCleaned || this.clientStarted) {
                    if (this.clientStarted) {
                        await this.provider.logout().catch(() => undefined);
                    }
                    await this.provider.destroy();
                    await this.provider.resetAuthSession().catch((error) => {
                        logger.warn({ err: error }, '[WhatsAppSessionController] Falha ao limpar sessão local após logout');
                    });
                    this.loggedOutCleaned = true;
                }
                this.clientStarted = false;
                this.reconnectAttempts = 0;
                this.nextReconnectAt = 0;
                if (session.status !== 'disconnected' || session.qrCode || session.connectedPhoneLast4 || session.lastReadyAt) {
                    await this.updateSession({
                        status: 'disconnected',
                        qrCode: null,
                        qrExpiresAt: null,
                        connectedPhoneLast4: null,
                        lastReadyAt: null,
                        pausedReason: null,
                    });
                }
                return;
            }
            this.loggedOutCleaned = false;

            if (session.desiredState !== 'running') {
                // Pausado: mantém a sessão viva (sem enviar) para não gerar ciclos de reconexão
                return;
            }
            const currentPausedAt = session.pausedAt ? session.pausedAt.getTime() : null;
            const currentUpdatedAt = session.updatedAt ? session.updatedAt.getTime() : null;
            if (currentPausedAt !== null) {
                this.lastObservedPausedAt = currentPausedAt;
                this.lastObservedUpdatedAt = currentUpdatedAt;
                // Circuit breaker / pausa técnica: só sai com "retomar" no painel (que limpa pausedAt)
                return;
            }
            const resumedFromPause = this.lastObservedPausedAt !== null;
            const externallyUpdatedWhileIdle =
                !this.clientStarted && this.lastObservedUpdatedAt !== null && currentUpdatedAt !== null && currentUpdatedAt > this.lastObservedUpdatedAt;
            this.lastObservedPausedAt = null;
            this.lastObservedUpdatedAt = currentUpdatedAt;
            if (resumedFromPause || externallyUpdatedWhileIdle) {
                this.reconnectAttempts = 0;
                this.nextReconnectAt = 0;
            }
            if (this.clientStarted) {
                // Retomada após pausa técnica/circuit breaker: o cliente já está pronto, restaura o status exibido no painel
                if (this.provider.isReady() && session.status !== 'ready') {
                    await this.updateSession({ status: 'ready', pausedReason: null, qrCode: null, qrExpiresAt: null });
                }
                return;
            }
            if (Date.now() < this.nextReconnectAt) {
                return;
            }

            // Sem número vinculado, descarta qualquer perfil/cache antigo do navegador antes de iniciar:
            // um perfil obsoleto pode redirecionar para /login/ e travar a inicialização em timeout.
            if (!session.connectedPhoneLast4) {
                await this.provider.destroy();
                await this.provider.resetAuthSession();
            }

            this.clientStarted = true;
            const attemptEpoch = ++this.initEpoch;
            await this.updateSession({
                status: 'initializing',
                qrCode: null,
                qrExpiresAt: null,
                pausedReason: null,
            });
            if (this.stopped || attemptEpoch !== this.initEpoch) {
                return;
            }
            void this.provider.initialize().catch((error: unknown) => {
                if (this.stopped || attemptEpoch !== this.initEpoch) {
                    return;
                }
                const reason = normalizeInitError(error);
                logger.warn({ err: error }, '[WhatsAppSessionController] Falha ao inicializar o cliente do WhatsApp.');
                void this.handleConnectionLoss('init_error', reason, attemptEpoch);
            });
        } catch (error) {
            logger.error({ err: error }, '[WhatsAppSessionController] Falha ao reconciliar estado da sessão');
        } finally {
            this.reconciling = false;
        }
    }

    private async handleConnectionLoss(kind: 'init_error' | 'auth_failure' | 'disconnected', reason: string, expectedEpoch?: number): Promise<void> {
        if (this.stopped || (expectedEpoch !== undefined && expectedEpoch !== this.initEpoch)) {
            return;
        }
        this.clientStarted = false;
        await this.provider.destroy();
        if (this.stopped || (expectedEpoch !== undefined && expectedEpoch !== this.initEpoch)) {
            return;
        }
        this.scheduleReconnect();
        const exhausted = this.reconnectAttempts > MAX_RECONNECT_ATTEMPTS;
        const sanitized = sanitizeReason(reason);
        const status = kind === 'disconnected' ? 'disconnected' : 'error';
        await this.updateSession({
            status,
            qrCode: null,
            qrExpiresAt: null,
            // Falha de inicialização pode ser transitória (rede/lentidão): mantém o vínculo para
            // tentar reconectar sem apagar a sessão local de um número já conectado.
            ...(kind === 'init_error' ? {} : { connectedPhoneLast4: null }),
            ...(exhausted
                ? {
                      pausedAt: new Date(),
                      pausedReason: `Falha ao reconectar após ${MAX_RECONNECT_ATTEMPTS} tentativas: ${sanitized}`.slice(0, 300),
                  }
                : { pausedReason: sanitized }),
        });
        if (exhausted) {
            logSafe('error', `[WhatsAppSessionController] Reconexão esgotada (${kind}); sessão pausada aguardando ação humana.`, { kind });
            Sentry.captureMessage('WhatsApp: reconexão esgotada, sessão pausada aguardando ação humana.', {
                level: 'error',
                tags: { component: 'whatsapp-session-controller', kind },
            });
        } else {
            const delayMinutes = Math.round(backoffMsForAttempt(this.reconnectAttempts) / 60_000);
            logSafe('warn', `[WhatsAppSessionController] Conexão perdida (${kind}); nova tentativa em ${delayMinutes} minuto(s). Motivo: ${sanitized}`, {
                kind,
                attempt: this.reconnectAttempts,
                reason: sanitized,
            });
        }
    }

    private async handleConnectionEvent(event: WhatsAppConnectionEvent): Promise<void> {
        if (this.stopped) {
            return;
        }
        switch (event.type) {
            case 'qr': {
                this.reconnectAttempts = 0;
                await this.updateSession({
                    status: 'qr_ready',
                    qrCode: event.qr,
                    qrExpiresAt: new Date(Date.now() + QR_TTL_MS),
                    connectedPhoneLast4: null,
                });
                return;
            }
            case 'authenticated': {
                await this.updateSession({ status: 'authenticated', qrCode: null, qrExpiresAt: null });
                return;
            }
            case 'ready': {
                this.reconnectAttempts = 0;
                this.nextReconnectAt = 0;
                this.clientStarted = true;
                await this.updateSession({
                    status: 'ready',
                    qrCode: null,
                    qrExpiresAt: null,
                    connectedPhoneLast4: event.phoneLast4 || null,
                    lastReadyAt: new Date(),
                    consecutiveFailures: 0,
                    pausedReason: null,
                });
                logSafe('info', '[WhatsAppSessionController] Sessão do WhatsApp conectada e pronta.', { phoneLast4: event.phoneLast4 });
                return;
            }
            case 'auth_failure': {
                logSafe('error', '[WhatsAppSessionController] Falha de autenticação no WhatsApp.', { reason: sanitizeReason(event.reason) });
                await this.handleConnectionLoss('auth_failure', event.reason);
                return;
            }
            case 'disconnected': {
                logSafe('warn', '[WhatsAppSessionController] WhatsApp desconectado.', { reason: sanitizeReason(event.reason) });
                await this.handleConnectionLoss('disconnected', event.reason);
                return;
            }
            default:
                return;
        }
    }
}

function logSafe(level: 'info' | 'warn' | 'error', message: string, context: Record<string, unknown> = {}): void {
    if (level === 'error') {
        logger.error(context, message);
    } else if (level === 'warn') {
        logger.warn(context, message);
    } else {
        logger.info(context, message);
    }
}

import fs from 'node:fs';
import path from 'node:path';
import { Client, LocalAuth, MessageAck } from 'whatsapp-web.js';
import { logger } from '@/common/utils/logger';
import {
    type IWhatsAppProvider,
    type WhatsAppAckEvent,
    WhatsAppProviderError,
    type WhatsAppConnectionEvent,
    type WhatsAppIncomingEvent,
    type WhatsAppSendTextOptions,
} from './whatsapp.provider';

const DEFAULT_SEND_TIMEOUT_MS = 60_000;

export interface WhatsAppWebJsProviderOptions {
    clientId?: string;
    dataPath: string;
    executablePath?: string;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPhoneLast4FromWid(wid: string | null | undefined): string {
    if (!wid) {
        return '';
    }
    const digits = wid.split('@')[0].replace(/\D/g, '');
    return digits.slice(-4);
}

function mapAck(ack: MessageAck | number): WhatsAppAckEvent['ack'] | null {
    if (ack === MessageAck.ACK_DEVICE) {
        return 'device';
    }
    if (ack === MessageAck.ACK_READ || (MessageAck as unknown as { ACK_PLAYED?: number }).ACK_PLAYED === ack) {
        return 'read';
    }
    if (ack === MessageAck.ACK_SERVER) {
        return 'server';
    }
    if (ack === MessageAck.ACK_ERROR) {
        return 'error';
    }
    return null;
}

export class WhatsAppWebJsProvider implements IWhatsAppProvider {
    private client: Client | null = null;
    private ready = false;
    private readonly connectionListeners: Array<(event: WhatsAppConnectionEvent) => void> = [];
    private readonly ackListeners: Array<(event: WhatsAppAckEvent) => void> = [];
    private readonly incomingListeners: Array<(event: WhatsAppIncomingEvent) => void> = [];

    constructor(private readonly options: WhatsAppWebJsProviderOptions) {}

    onConnection(listener: (event: WhatsAppConnectionEvent) => void): void {
        this.connectionListeners.push(listener);
    }

    onAck(listener: (event: WhatsAppAckEvent) => void): void {
        this.ackListeners.push(listener);
    }

    onIncoming(listener: (event: WhatsAppIncomingEvent) => void): void {
        this.incomingListeners.push(listener);
    }

    private emitConnection(event: WhatsAppConnectionEvent): void {
        for (const listener of this.connectionListeners) {
            try {
                listener(event);
            } catch (error) {
                logger.error({ err: error, event: event.type }, '[WhatsAppWebJsProvider] Erro em listener de conexão');
            }
        }
    }

    isReady(): boolean {
        return this.ready && this.client !== null;
    }

    async initialize(): Promise<void> {
        if (this.client) {
            return;
        }
        const client = new Client({
            authStrategy: new LocalAuth({ clientId: this.options.clientId ?? 'clinic-default', dataPath: this.options.dataPath }),
            puppeteer: {
                headless: true,
                ...(this.options.executablePath ? { executablePath: this.options.executablePath } : {}),
                args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'],
            },
        });

        client.on('qr', (qr: string) => {
            this.ready = false;
            this.emitConnection({ type: 'qr', qr });
        });
        client.on('authenticated', () => {
            this.emitConnection({ type: 'authenticated' });
        });
        client.on('ready', () => {
            this.ready = true;
            const wid = (client.info as { wid?: { _serialized?: string; user?: string } } | undefined)?.wid;
            const phone = wid?._serialized ?? wid?.user ?? '';
            this.emitConnection({ type: 'ready', phoneLast4: getPhoneLast4FromWid(phone) });
        });
        client.on('auth_failure', (message: string) => {
            this.ready = false;
            this.emitConnection({ type: 'auth_failure', reason: typeof message === 'string' && message.trim() ? message.trim().slice(0, 300) : 'Falha de autenticação' });
        });
        client.on('disconnected', (reason: string) => {
            this.ready = false;
            this.emitConnection({ type: 'disconnected', reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : 'Desconectado' });
        });
        client.on('message_ack', (message, ack) => {
            const mapped = mapAck(ack);
            if (!mapped) {
                return;
            }
            const waMessageId = message?.id?._serialized;
            if (!waMessageId) {
                return;
            }
            for (const listener of this.ackListeners) {
                try {
                    listener({ waMessageId, ack: mapped });
                } catch (error) {
                    logger.error({ err: error }, '[WhatsAppWebJsProvider] Erro em listener de ACK');
                }
            }
        });
        client.on('message', (message) => {
            const isGroup = typeof message.from === 'string' && (message.from.endsWith('@g.us') || message.from === 'status@broadcast');
            const event: WhatsAppIncomingEvent = {
                fromWid: message.from ?? '',
                body: typeof message.body === 'string' ? message.body : '',
                isGroup,
                fromMe: Boolean(message.fromMe),
            };
            for (const listener of this.incomingListeners) {
                try {
                    listener(event);
                } catch (error) {
                    logger.error({ err: error }, '[WhatsAppWebJsProvider] Erro em listener de mensagem recebida');
                }
            }
        });

        this.client = client;
        await client.initialize();
    }

    async destroy(): Promise<void> {
        const client = this.client;
        this.client = null;
        this.ready = false;
        if (!client) {
            return;
        }
        try {
            await client.destroy();
        } catch (error) {
            logger.warn({ err: error }, '[WhatsAppWebJsProvider] Erro ao destruir cliente do WhatsApp');
        }
    }

    async logout(): Promise<void> {
        const client = this.client;
        if (!client) {
            return;
        }
        this.ready = false;
        await client.logout();
    }

    private getSessionDir(): string {
        const clientId = this.options.clientId ?? 'clinic-default';
        return path.join(path.resolve(this.options.dataPath || './.wwebjs_auth'), `session-${clientId}`);
    }

    /**
     * Remove o perfil local usado pelo LocalAuth. Necessário quando não há número vinculado
     * (ou após logout) para evitar reaproveitar cache/sessão antiga do WhatsApp Web que
     * redireciona para /login/ e trava a inicialização com timeout.
     */
    async resetAuthSession(): Promise<void> {
        const sessionDir = this.getSessionDir();
        try {
            await fs.promises.rm(sessionDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
        } catch (error) {
            logger.warn({ err: error, sessionDir }, '[WhatsAppWebJsProvider] Falha ao limpar sessão local do WhatsApp');
            throw error;
        }
    }

    private requireReadyClient(): Client {
        if (!this.client || !this.isReady()) {
            throw new WhatsAppProviderError('Cliente do WhatsApp não está pronto.', 'not_ready');
        }
        return this.client;
    }

    async resolveNumberId(e164Digits: string): Promise<string | null> {
        const client = this.requireReadyClient();
        try {
            const numberId = await client.getNumberId(e164Digits);
            return numberId?._serialized ?? null;
        } catch (error) {
            if (error instanceof WhatsAppProviderError) {
                throw error;
            }
            throw new WhatsAppProviderError(`Falha ao validar número no WhatsApp: ${error instanceof Error ? error.message : 'erro desconhecido'}`, 'resolve_failed');
        }
    }

    async sendText(wid: string, text: string, options: WhatsAppSendTextOptions = {}): Promise<{ waMessageId: string }> {
        const client = this.requireReadyClient();
        const timeoutMs = options.timeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;
        const typingMs = options.typingMs ?? 0;
        let chat: Awaited<ReturnType<Client['getChatById']>> | null = null;
        try {
            chat = await client.getChatById(wid);
            if (typingMs > 0) {
                await chat.sendStateTyping().catch(() => undefined);
                await sleep(typingMs);
            }
            const sendPromise = client.sendMessage(wid, text);
            // Evita unhandledRejection caso sendMessage falhe depois que o timeout já rejeitou o race
            sendPromise.catch(() => undefined);
            let timeoutId: NodeJS.Timeout | undefined;
            const message = await Promise.race([
                sendPromise,
                new Promise<never>((_resolve, reject) => {
                    timeoutId = setTimeout(() => reject(new WhatsAppProviderError('Tempo limite excedido ao enviar mensagem pelo WhatsApp.', 'timeout')), timeoutMs);
                    timeoutId.unref?.();
                }),
            ]).finally(() => {
                if (timeoutId) {
                    clearTimeout(timeoutId);
                }
            });
            const waMessageId = message?.id?._serialized;
            if (!waMessageId) {
                throw new WhatsAppProviderError('WhatsApp não retornou o identificador da mensagem.', 'send_failed');
            }
            return { waMessageId };
        } catch (error) {
            if (error instanceof WhatsAppProviderError) {
                throw error;
            }
            throw new WhatsAppProviderError(`Falha ao enviar mensagem pelo WhatsApp: ${error instanceof Error ? error.message : 'erro desconhecido'}`, 'send_failed');
        } finally {
            if (chat) {
                await chat.clearState().catch(() => undefined);
            }
        }
    }
}

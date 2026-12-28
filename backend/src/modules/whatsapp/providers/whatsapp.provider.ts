export type WhatsAppConnectionEvent =
    | { type: 'qr'; qr: string }
    | { type: 'authenticated' }
    | { type: 'ready'; phoneLast4: string }
    | { type: 'auth_failure'; reason: string }
    | { type: 'disconnected'; reason: string };

export type WhatsAppAckEvent = {
    waMessageId: string;
    ack: 'server' | 'device' | 'read' | 'error';
};

/** Evento de mensagem recebida: usado apenas para opt-out passivo. O bot nunca responde. */
export type WhatsAppIncomingEvent = {
    fromWid: string;
    body: string;
    isGroup: boolean;
    fromMe: boolean;
};

export interface WhatsAppSendTextOptions {
    typingMs?: number;
    timeoutMs?: number;
}

export interface IWhatsAppProvider {
    initialize(): Promise<void>;
    destroy(): Promise<void>;
    logout(): Promise<void>;
    /** Remove os dados locais da sessão (perfil do navegador e sessão do WhatsApp Web). */
    resetAuthSession(): Promise<void>;
    isReady(): boolean;
    /** Retorna o WID serializado (ex.: 5511999999999@c.us) ou null se o número não tiver conta no WhatsApp. */
    resolveNumberId(e164Digits: string): Promise<string | null>;
    sendText(wid: string, text: string, options?: WhatsAppSendTextOptions): Promise<{ waMessageId: string }>;
    onConnection(listener: (event: WhatsAppConnectionEvent) => void): void;
    onAck(listener: (event: WhatsAppAckEvent) => void): void;
    onIncoming(listener: (event: WhatsAppIncomingEvent) => void): void;
}

export type WhatsAppProviderErrorCode = 'not_ready' | 'timeout' | 'send_failed' | 'resolve_failed';

export class WhatsAppProviderError extends Error {
    constructor(
        message: string,
        public readonly code: WhatsAppProviderErrorCode,
    ) {
        super(message);
        this.name = 'WhatsAppProviderError';
    }
}

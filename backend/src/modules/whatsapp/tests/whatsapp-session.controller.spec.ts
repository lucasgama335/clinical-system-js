import { describe, expect, it, vi } from 'vitest';
import type { IWhatsAppProvider } from '../providers/whatsapp.provider';
import type { IWhatsappSessionsRepository, WhatsappSession, WhatsappSessionUpdate } from '../repositories/whatsapp-sessions.repository';
import { WhatsappSessionController } from '../worker/whatsapp-session.controller';

const BASE_SESSION: WhatsappSession = {
    id: 'session-1',
    sessionKey: 'default',
    status: 'disconnected',
    desiredState: 'running',
    qrCode: null,
    qrExpiresAt: null,
    connectedPhoneLast4: null,
    lastReadyAt: null,
    lastHeartbeatAt: null,
    pausedAt: null,
    pausedReason: null,
    consecutiveFailures: 0,
    updatedById: null,
    updatedAt: new Date('2026-12-28T00:00:00.000Z'),
    createdAt: new Date('2026-12-28T00:00:00.000Z'),
} as unknown as WhatsappSession;

function makeController(sessionOverrides: Partial<WhatsappSession> = {}, initializeImpl?: () => Promise<void>) {
    const session = { ...BASE_SESSION, ...sessionOverrides };
    const updateBySessionKey = vi.fn(async (_sessionKey: string, data: WhatsappSessionUpdate) => ({ ...session, ...data }));
    const sessionsRepository = {
        getOrCreateDefault: vi.fn(async () => session),
        updateBySessionKey,
    } as unknown as IWhatsappSessionsRepository;
    const provider = {
        initialize: vi.fn(initializeImpl ?? (async () => undefined)),
        destroy: vi.fn(async () => undefined),
        logout: vi.fn(async () => undefined),
        resetAuthSession: vi.fn(async () => undefined),
        isReady: vi.fn(() => false),
        sendText: vi.fn(),
        resolveNumberId: vi.fn(),
        onConnection: vi.fn(),
        onAck: vi.fn(),
        onIncoming: vi.fn(),
    } as unknown as IWhatsAppProvider;
    const controller = new WhatsappSessionController({ provider, sessionsRepository });
    const reconcile = async () => {
        await (controller as unknown as { reconcile(): Promise<void> }).reconcile();
    };
    return { controller, provider, sessionsRepository, updateBySessionKey, reconcile };
}

describe('[UNIT TEST]: Controlador de sessão do WhatsApp', () => {
    it('limpa a sessão local antes de inicializar quando não há número conectado', async () => {
        const { provider, updateBySessionKey, reconcile } = makeController({
            status: 'error',
            desiredState: 'running',
            connectedPhoneLast4: null,
        });

        await reconcile();

        expect(provider.destroy).toHaveBeenCalled();
        expect(provider.resetAuthSession).toHaveBeenCalledTimes(1);
        expect(provider.initialize).toHaveBeenCalledTimes(1);
        expect(updateBySessionKey).toHaveBeenCalledWith(
            'default',
            expect.objectContaining({ status: 'initializing', qrCode: null, pausedReason: null }),
        );
    });

    it('mantém a sessão local ao reiniciar com número já conectado', async () => {
        const { provider, reconcile } = makeController({
            status: 'ready',
            desiredState: 'running',
            connectedPhoneLast4: '1234',
        });

        await reconcile();

        expect(provider.resetAuthSession).not.toHaveBeenCalled();
        expect(provider.initialize).toHaveBeenCalledTimes(1);
    });

    it('limpa a sessão local no logout mesmo quando o processo do worker reiniciou sem cliente ativo', async () => {
        const { provider, updateBySessionKey, reconcile } = makeController({
            status: 'ready',
            desiredState: 'logged_out',
            connectedPhoneLast4: '1234',
            lastReadyAt: new Date('2026-12-27T12:00:00.000Z'),
        });

        await reconcile();

        expect(provider.logout).not.toHaveBeenCalled();
        expect(provider.destroy).toHaveBeenCalled();
        expect(provider.resetAuthSession).toHaveBeenCalledTimes(1);
        expect(updateBySessionKey).toHaveBeenCalledWith(
            'default',
            expect.objectContaining({
                status: 'disconnected',
                connectedPhoneLast4: null,
                lastReadyAt: null,
                pausedReason: null,
            }),
        );
    });

    it('traduz timeout de inicialização e preserva o número vinculado em falha transitória', async () => {
        const { provider, updateBySessionKey, reconcile } = makeController(
            { status: 'ready', desiredState: 'running', connectedPhoneLast4: '1234' },
            async () => {
                throw new Error('Waiting failed: 30000ms exceeded');
            },
        );

        await reconcile();
        await vi.waitFor(() => {
            expect(updateBySessionKey).toHaveBeenCalledWith(
                'default',
                expect.objectContaining({
                    status: 'error',
                    pausedReason: expect.stringContaining('Tempo esgotado ao carregar o WhatsApp Web'),
                }),
            );
        });

        const errorUpdate = updateBySessionKey.mock.calls.find((call) => call[1]?.status === 'error')?.[1];
        expect(errorUpdate).toBeDefined();
        expect(errorUpdate).not.toHaveProperty('connectedPhoneLast4');
        expect(provider.resetAuthSession).not.toHaveBeenCalled();
    });
});

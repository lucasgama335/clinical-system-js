import { noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { describe, expect, it, vi } from 'vitest';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository, WhatsappSession, WhatsappSessionUpdate } from '../repositories/whatsapp-sessions.repository';
import { WhatsappSessionService } from '../services/whatsapp-session.service';

function makeSession(overrides: Partial<WhatsappSession> = {}): WhatsappSession {
    return {
        id: 'session-1',
        sessionKey: 'default',
        status: 'ready',
        desiredState: 'running',
        qrCode: null,
        qrExpiresAt: null,
        connectedPhoneLast4: '1234',
        dailyLimit: 20,
        hourlyLimit: 15,
        dailyRecommendationLimit: 25,
        dailyRecallLimit: 30,
        minDelaySeconds: 45,
        maxDelaySeconds: 120,
        batchPauseEveryMin: 8,
        batchPauseEveryMax: 12,
        batchPauseMinutesMin: 8,
        batchPauseMinutesMax: 15,
        businessHours: {
            timezone: 'America/Sao_Paulo',
            weekly: {
                '0': [],
                '1': [{ start: '08:00', end: '18:00' }],
                '2': [{ start: '08:00', end: '18:00' }],
                '3': [{ start: '08:00', end: '18:00' }],
                '4': [{ start: '08:00', end: '18:00' }],
                '5': [{ start: '08:00', end: '18:00' }],
                '6': [],
            },
            holidays: [],
        },
        footerText: null,
        clinicDisplayName: null,
        clinicContactPhone: null,
        googleReviewUrl: null,
        passiveOptOutEnabled: true,
        pausedAt: null,
        pausedReason: null,
        consecutiveFailures: 0,
        lastHeartbeatAt: new Date('2026-12-28T12:00:00.000Z'),
        lastReadyAt: null,
        updatedById: null,
        createdAt: new Date('2026-12-28T00:00:00.000Z'),
        updatedAt: new Date('2026-12-28T00:00:00.000Z'),
        ...overrides,
    } as WhatsappSession;
}

function makeService(session: WhatsappSession) {
    let current = session;
    const updateBySessionKey = vi.fn(async (_key: string, data: WhatsappSessionUpdate) => {
        current = { ...current, ...data, updatedAt: new Date('2026-12-28T13:00:00.000Z') } as WhatsappSession;
        return current;
    });
    const sessionsRepository = {
        getOrCreateDefault: vi.fn(async () => current),
        updateBySessionKey,
    } as unknown as IWhatsappSessionsRepository;
    const outboxRepository = {
        countSentByCategorySince: vi.fn(async () => ({ today: 3, todayByCategory: { alert: 1, recommendation: 1, recall: 1 } })),
        countSentSince: vi.fn(async () => 2),
    } as unknown as Pick<IWhatsappOutboxRepository, 'countSentByCategorySince' | 'countSentSince'>;
    const service = new WhatsappSessionService(sessionsRepository, outboxRepository as unknown as IWhatsappOutboxRepository, noopAuditLogger);
    return { service, updateBySessionKey };
}

describe('[UNIT TEST]: Serviço de sessão do WhatsApp', () => {
    it('persiste limites diários nulos e expõe o máximo configurável de mensagens por dia', async () => {
        const { service, updateBySessionKey } = makeService(makeSession());

        const view = await service.updateSettings(
            {
                dailyLimit: null,
                dailyRecommendationLimit: null,
                dailyRecallLimit: null,
            },
            'actor-1',
        );

        expect(updateBySessionKey).toHaveBeenCalledWith(
            'default',
            expect.objectContaining({
                dailyLimit: null,
                dailyRecommendationLimit: null,
                dailyRecallLimit: null,
            }),
        );
        expect(view.limits).toMatchObject({
            daily: null,
            hourly: 15,
            recommendation: null,
            recall: null,
            maxDaily: 1000,
        });
    });

    it('persiste mensagens por dia acima de 100', async () => {
        const { service, updateBySessionKey } = makeService(makeSession());

        const view = await service.updateSettings({ dailyLimit: 350 }, 'actor-1');

        expect(updateBySessionKey).toHaveBeenCalledWith('default', expect.objectContaining({ dailyLimit: 350 }));
        expect(view.limits.daily).toBe(350);
    });
});

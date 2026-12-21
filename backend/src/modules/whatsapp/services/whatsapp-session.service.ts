import { AppError } from '@/common/exceptions/AppError';
import { env } from '@/env';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { getZonedParts, isWithinBusinessHours, findNextWindowStart, zonedDateTimeToUtc } from '../domain/business-hours';
import { computeEffectiveDailyLimit } from '../domain/quota';
import { DEFAULT_WHATSAPP_SESSION_KEY, type IWhatsappSessionsRepository, type WhatsappSession, type WhatsappSessionUpdate } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import { normalizeBrazilianPhone } from '../domain/phone';
import { composeMessage } from '../domain/template-renderer';
import { encryptWhatsappPayload } from '../providers/whatsapp-payload.crypto';
import type { UpdateWhatsappSessionSettingsDTO, WhatsappTestMessageDTO } from '../whatsapp.schemas';

const DEFAULT_TEST_MESSAGE = 'Teste de envio do WhatsApp da clínica. Se você recebeu esta mensagem, o número está configurado corretamente.';

const WORKER_ONLINE_THRESHOLD_MS = 30_000;

export interface WhatsappConnectionStatusView {
    connected: boolean;
    status: WhatsappSession['status'];
    desiredState: WhatsappSession['desiredState'];
    phoneLast4: string | null;
    workerOnline: boolean;
    pausedAt: string | null;
    pausedReason: string | null;
    updatedAt: string;
}

export interface WhatsappSessionView {
    status: WhatsappSession['status'];
    desiredState: WhatsappSession['desiredState'];
    qrCode: string | null;
    qrExpiresAt: string | null;
    connectedPhoneLast4: string | null;
    workerOnline: boolean;
    lastHeartbeatAt: string | null;
    pausedReason: string | null;
    pausedAt: string | null;
    consecutiveFailures: number;
    limits: {
        daily: number;
        hourly: number;
        recommendation: number;
        recall: number;
        effectiveDaily: number;
        hardCap: number;
    };
    usage: {
        today: number;
        thisHour: number;
        todayByCategory: { alert: number; recommendation: number; recall: number };
    };
    pacing: {
        minDelaySeconds: number;
        maxDelaySeconds: number;
        batchPauseEveryMin: number;
        batchPauseEveryMax: number;
        batchPauseMinutesMin: number;
        batchPauseMinutesMax: number;
    };
    settings: {
        businessHours: WhatsappSession['businessHours'];
        footerText: string | null;
        clinicDisplayName: string | null;
        clinicContactPhone: string | null;
        googleReviewUrl: string | null;
        passiveOptOutEnabled: boolean;
    };
    withinBusinessHours: boolean;
    nextWindowStartsAt: string | null;
    updatedAt: string;
}

export class WhatsappSessionService {
    constructor(
        private readonly sessionsRepository: IWhatsappSessionsRepository,
        private readonly outboxRepository: IWhatsappOutboxRepository,
        private readonly auditLogger: IAuditLogger = noopAuditLogger,
        private readonly hardCap: number = env.WHATSAPP_MAX_DAILY_HARD_CAP,
    ) {}

    private validatePacing(current: WhatsappSession, data: UpdateWhatsappSessionSettingsDTO): void {
        const minDelay = data.minDelaySeconds ?? current.minDelaySeconds;
        const maxDelay = data.maxDelaySeconds ?? current.maxDelaySeconds;
        if (maxDelay <= minDelay) {
            throw new AppError('maxDelaySeconds deve ser maior que minDelaySeconds.', 400);
        }
        const everyMin = data.batchPauseEveryMin ?? current.batchPauseEveryMin;
        const everyMax = data.batchPauseEveryMax ?? current.batchPauseEveryMax;
        if (everyMax < everyMin) {
            throw new AppError('batchPauseEveryMax deve ser maior ou igual a batchPauseEveryMin.', 400);
        }
        const minutesMin = data.batchPauseMinutesMin ?? current.batchPauseMinutesMin;
        const minutesMax = data.batchPauseMinutesMax ?? current.batchPauseMinutesMax;
        if (minutesMax < minutesMin) {
            throw new AppError('batchPauseMinutesMax deve ser maior ou igual a batchPauseMinutesMin.', 400);
        }
    }

    private async buildView(session: WhatsappSession): Promise<WhatsappSessionView> {
        const now = new Date();
        const timezone = session.businessHours.timezone || 'America/Sao_Paulo';
        const dayStart = zonedDateTimeToUtc(getZonedParts(now, timezone).dateIso, 0, timezone);
        const hourStart = new Date(now.getTime() - 60 * 60 * 1000);

        const [dayUsage, hourlyUsage] = await Promise.all([this.outboxRepository.countSentByCategorySince(dayStart), this.outboxRepository.countSentSince(hourStart)]);

        const qrValid = session.status === 'qr_ready' && Boolean(session.qrCode) && (!session.qrExpiresAt || session.qrExpiresAt.getTime() > now.getTime());
        const withinBusinessHours = isWithinBusinessHours(session.businessHours, now);
        const nextWindow = withinBusinessHours ? null : findNextWindowStart(session.businessHours, now);
        const workerOnline = Boolean(session.lastHeartbeatAt) && now.getTime() - session.lastHeartbeatAt!.getTime() <= WORKER_ONLINE_THRESHOLD_MS;

        return {
            status: session.status,
            desiredState: session.desiredState,
            qrCode: qrValid ? session.qrCode : null,
            qrExpiresAt: qrValid && session.qrExpiresAt ? session.qrExpiresAt.toISOString() : null,
            connectedPhoneLast4: session.connectedPhoneLast4,
            workerOnline,
            lastHeartbeatAt: session.lastHeartbeatAt ? session.lastHeartbeatAt.toISOString() : null,
            pausedReason: session.pausedReason,
            pausedAt: session.pausedAt ? session.pausedAt.toISOString() : null,
            consecutiveFailures: session.consecutiveFailures,
            limits: {
                daily: session.dailyLimit,
                hourly: session.hourlyLimit,
                recommendation: session.dailyRecommendationLimit,
                recall: session.dailyRecallLimit,
                effectiveDaily: computeEffectiveDailyLimit(session.dailyLimit, this.hardCap),
                hardCap: this.hardCap,
            },
            usage: {
                today: dayUsage.today,
                thisHour: hourlyUsage,
                todayByCategory: dayUsage.todayByCategory,
            },
            pacing: {
                minDelaySeconds: session.minDelaySeconds,
                maxDelaySeconds: session.maxDelaySeconds,
                batchPauseEveryMin: session.batchPauseEveryMin,
                batchPauseEveryMax: session.batchPauseEveryMax,
                batchPauseMinutesMin: session.batchPauseMinutesMin,
                batchPauseMinutesMax: session.batchPauseMinutesMax,
            },
            settings: {
                businessHours: session.businessHours,
                footerText: session.footerText,
                clinicDisplayName: session.clinicDisplayName,
                clinicContactPhone: session.clinicContactPhone,
                googleReviewUrl: session.googleReviewUrl,
                passiveOptOutEnabled: session.passiveOptOutEnabled,
            },
            withinBusinessHours,
            nextWindowStartsAt: nextWindow ? nextWindow.toISOString() : null,
            updatedAt: session.updatedAt.toISOString(),
        };
    }

    async getSessionView(): Promise<WhatsappSessionView> {
        const session = await this.sessionsRepository.getOrCreateDefault();
        return this.buildView(session);
    }

    /**
     * Resumo leve para alertas em outras telas (ex.: dashboard administrativa),
     * sem consultar uso/cota nem expor configurações da sessão.
     */
    async getConnectionStatus(): Promise<WhatsappConnectionStatusView> {
        const session = await this.sessionsRepository.getOrCreateDefault();
        const now = new Date();
        const workerOnline = Boolean(session.lastHeartbeatAt) && now.getTime() - session.lastHeartbeatAt!.getTime() <= WORKER_ONLINE_THRESHOLD_MS;
        return {
            connected: session.status === 'ready',
            status: session.status,
            desiredState: session.desiredState,
            phoneLast4: session.connectedPhoneLast4,
            workerOnline,
            pausedAt: session.pausedAt ? session.pausedAt.toISOString() : null,
            pausedReason: session.pausedReason,
            updatedAt: session.updatedAt.toISOString(),
        };
    }

    async updateSettings(data: UpdateWhatsappSessionSettingsDTO, actorId: string): Promise<WhatsappSessionView> {
        const current = await this.sessionsRepository.getOrCreateDefault();
        this.validatePacing(current, data);

        const update: WhatsappSessionUpdate = {
            updatedById: actorId,
        };
        if (data.dailyLimit !== undefined) update.dailyLimit = data.dailyLimit;
        if (data.hourlyLimit !== undefined) update.hourlyLimit = data.hourlyLimit;
        if (data.dailyRecommendationLimit !== undefined) update.dailyRecommendationLimit = data.dailyRecommendationLimit;
        if (data.dailyRecallLimit !== undefined) update.dailyRecallLimit = data.dailyRecallLimit;
        if (data.minDelaySeconds !== undefined) update.minDelaySeconds = data.minDelaySeconds;
        if (data.maxDelaySeconds !== undefined) update.maxDelaySeconds = data.maxDelaySeconds;
        if (data.batchPauseEveryMin !== undefined) update.batchPauseEveryMin = data.batchPauseEveryMin;
        if (data.batchPauseEveryMax !== undefined) update.batchPauseEveryMax = data.batchPauseEveryMax;
        if (data.batchPauseMinutesMin !== undefined) update.batchPauseMinutesMin = data.batchPauseMinutesMin;
        if (data.batchPauseMinutesMax !== undefined) update.batchPauseMinutesMax = data.batchPauseMinutesMax;
        if (data.businessHours !== undefined) {
            // Garante as 7 chaves do formato semanal esperado pelo domínio
            update.businessHours = {
                timezone: data.businessHours.timezone,
                weekly: {
                    '0': data.businessHours.weekly['0'] ?? [],
                    '1': data.businessHours.weekly['1'] ?? [],
                    '2': data.businessHours.weekly['2'] ?? [],
                    '3': data.businessHours.weekly['3'] ?? [],
                    '4': data.businessHours.weekly['4'] ?? [],
                    '5': data.businessHours.weekly['5'] ?? [],
                    '6': data.businessHours.weekly['6'] ?? [],
                },
                holidays: data.businessHours.holidays,
            };
        }
        if (data.footerText !== undefined) update.footerText = data.footerText;
        if (data.clinicDisplayName !== undefined) update.clinicDisplayName = data.clinicDisplayName;
        if (data.clinicContactPhone !== undefined) update.clinicContactPhone = data.clinicContactPhone;
        if (data.googleReviewUrl !== undefined) update.googleReviewUrl = data.googleReviewUrl;
        if (data.passiveOptOutEnabled !== undefined) update.passiveOptOutEnabled = data.passiveOptOutEnabled;

        const updated = await this.sessionsRepository.updateBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY, update);
        if (!updated) {
            throw new AppError('Sessão do WhatsApp não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_SESSION_SETTINGS_UPDATED,
            entityType: 'whatsapp_session',
            entityId: updated.id,
            metadata: {
                changedFields: Object.keys(data).filter((key) => data[key as keyof UpdateWhatsappSessionSettingsDTO] !== undefined),
            },
        });
        return this.buildView(updated);
    }

    async requestConnect(actorId: string): Promise<WhatsappSessionView> {
        await this.sessionsRepository.getOrCreateDefault();
        const updated = await this.sessionsRepository.updateBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY, {
            desiredState: 'running',
            pausedAt: null,
            pausedReason: null,
            consecutiveFailures: 0,
            updatedById: actorId,
        });
        if (!updated) {
            throw new AppError('Sessão do WhatsApp não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_SESSION_CONNECT_REQUESTED,
            entityType: 'whatsapp_session',
            entityId: updated.id,
        });
        return this.buildView(updated);
    }

    async pause(actorId: string, reason?: string): Promise<WhatsappSessionView> {
        await this.sessionsRepository.getOrCreateDefault();
        const updated = await this.sessionsRepository.updateBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY, {
            desiredState: 'paused',
            pausedAt: new Date(),
            pausedReason: reason?.trim() || 'Pausa manual solicitada pelo painel',
            updatedById: actorId,
        });
        if (!updated) {
            throw new AppError('Sessão do WhatsApp não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_SESSION_PAUSED,
            entityType: 'whatsapp_session',
            entityId: updated.id,
        });
        return this.buildView(updated);
    }

    async resume(actorId: string): Promise<WhatsappSessionView> {
        await this.sessionsRepository.getOrCreateDefault();
        const updated = await this.sessionsRepository.updateBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY, {
            desiredState: 'running',
            pausedAt: null,
            pausedReason: null,
            consecutiveFailures: 0,
            updatedById: actorId,
        });
        if (!updated) {
            throw new AppError('Sessão do WhatsApp não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_SESSION_RESUMED,
            entityType: 'whatsapp_session',
            entityId: updated.id,
        });
        return this.buildView(updated);
    }

    /**
     * Enfileira uma mensagem de teste para um número informado. O worker aplica as mesmas travas de
     * janela de horário, cota, pacing e proteção de development das demais mensagens.
     */
    async sendTestMessage(data: WhatsappTestMessageDTO, actorId: string): Promise<{ message: { id: string; status: string; scheduledFor: string } }> {
        const normalizedPhone = normalizeBrazilianPhone(data.phone);
        if (!normalizedPhone) {
            throw new AppError('Informe um telefone brasileiro válido com DDD.', 400);
        }
        const session = await this.sessionsRepository.getOrCreateDefault();
        const body = data.message?.trim() || DEFAULT_TEST_MESSAGE;
        const text = composeMessage({ body, footerText: session.footerText });
        const encryptedPayload = encryptWhatsappPayload({ phone: normalizedPhone, text });
        const created = await this.outboxRepository.enqueue({
            patientId: null,
            category: 'alert',
            priority: 1,
            recipientType: 'adhoc',
            encryptedPayload,
            scheduledFor: new Date(),
            maxAttempts: 2,
            createdById: actorId,
        });
        if (!created) {
            throw new AppError('Não foi possível enfileirar a mensagem de teste.', 500);
        }
        return {
            message: {
                id: created.id,
                status: created.status,
                scheduledFor: created.scheduledFor.toISOString(),
            },
        };
    }

    async requestLogout(actorId: string): Promise<WhatsappSessionView> {
        await this.sessionsRepository.getOrCreateDefault();
        const updated = await this.sessionsRepository.updateBySessionKey(DEFAULT_WHATSAPP_SESSION_KEY, {
            desiredState: 'logged_out',
            pausedAt: new Date(),
            pausedReason: 'Desconexão solicitada pelo painel',
            updatedById: actorId,
        });
        if (!updated) {
            throw new AppError('Sessão do WhatsApp não encontrada.', 404);
        }
        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.WHATSAPP_SESSION_LOGOUT_REQUESTED,
            entityType: 'whatsapp_session',
            entityId: updated.id,
        });
        return this.buildView(updated);
    }
}

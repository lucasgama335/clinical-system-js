import { logger } from '@/common/utils/logger';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import * as Sentry from '@sentry/node';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type { WhatsAppAckEvent, WhatsAppIncomingEvent } from '../providers/whatsapp.provider';

const OPT_OUT_KEYWORDS = new Set(['PARAR', 'SAIR', 'CANCELAR', 'STOP', 'PARE', 'DESCADASTRAR', 'NAO QUERO', 'NAO QUERO RECEBER']);

export function normalizeOptOutKeyword(body: string): string {
    return body
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function extractLocalPhoneDigits(fromWid: string): string | null {
    const digits = fromWid.split('@')[0].replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) {
        return digits;
    }
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        return digits.slice(2);
    }
    return null;
}

export interface WhatsappEventsHandlerDeps {
    outboxRepository: IWhatsappOutboxRepository;
    sessionsRepository: IWhatsappSessionsRepository;
    automationRepository: IWhatsappAutomationRepository;
    timelineRecorder: IPatientTimelineRecorder;
    auditLogger: IAuditLogger;
}

/**
 * Trata eventos do WhatsApp fora do fluxo de envio:
 * - ACK: atualiza `delivered`/`read` no outbox;
 * - mensagens recebidas: apenas detecta palavras-chave de opt-out (PARAR/SAIR/CANCELAR/STOP).
 *   O bot NUNCA responde mensagens.
 */
export class WhatsappEventsHandler {
    constructor(private readonly deps: WhatsappEventsHandlerDeps) {}

    handleAck = async (event: WhatsAppAckEvent): Promise<void> => {
        try {
            if (event.ack === 'device') {
                await this.deps.outboxRepository.updateAck(event.waMessageId, 'delivered');
            } else if (event.ack === 'read') {
                await this.deps.outboxRepository.updateAck(event.waMessageId, 'read');
            } else if (event.ack === 'error') {
                logger.warn({ waMessageId: event.waMessageId }, '[WhatsappEventsHandler] WhatsApp reportou erro de entrega (ACK_ERROR).');
            }
        } catch (error) {
            logger.error({ err: error }, '[WhatsappEventsHandler] Falha ao processar ACK.');
            Sentry.captureException(error, { tags: { component: 'whatsapp-events-handler', event: 'ack' } });
        }
    };

    handleIncoming = async (event: WhatsAppIncomingEvent): Promise<void> => {
        try {
            if (event.isGroup || event.fromMe) {
                return;
            }
            const keyword = normalizeOptOutKeyword(event.body);
            if (!OPT_OUT_KEYWORDS.has(keyword)) {
                return;
            }
            const session = await this.deps.sessionsRepository.getOrCreateDefault();
            if (!session.passiveOptOutEnabled) {
                return;
            }
            const localDigits = extractLocalPhoneDigits(event.fromWid);
            if (!localDigits) {
                return;
            }
            const matchedPatients = await this.deps.automationRepository.findPatientsForOptOut(event.fromWid, localDigits);
            if (matchedPatients.length === 0) {
                return;
            }
            const now = new Date();
            for (const patient of matchedPatients) {
                if (!patient.whatsappOptIn) {
                    continue;
                }
                await this.deps.automationRepository.revokeWhatsappConsentByReply(patient.id, now);
                const cancelled = await this.deps.outboxRepository.cancelPendingByPatient(patient.id);

                try {
                    await this.deps.timelineRecorder.record({
                        patientId: patient.id,
                        actorId: null,
                        actorName: 'Sistema',
                        category: 'communication',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_OPT_OUT,
                        title: 'Consentimento revogado por mensagem no WhatsApp',
                        summary: 'O paciente respondeu com pedido de descadastro; os envios foram bloqueados automaticamente.',
                        entityType: 'patient',
                        entityId: patient.id,
                        metadata: { via: 'whatsapp_keyword' },
                        occurredAt: now,
                    });
                } catch (error) {
                    logger.error({ err: error, patientId: patient.id }, '[WhatsappEventsHandler] Falha ao gravar timeline do opt-out.');
                }
                await this.deps.auditLogger.recordBestEffort({
                    actorId: null,
                    action: AUDIT_ACTIONS.PATIENT_WHATSAPP_OPT_OUT,
                    entityType: 'patient',
                    entityId: patient.id,
                    subjectId: patient.id,
                    metadata: { source: 'whatsapp_reply' },
                });
                logger.info({ patientId: patient.id, cancelledPending: cancelled }, '[WhatsappEventsHandler] Opt-out passivo registrado por palavra-chave.');
            }
        } catch (error) {
            logger.error({ err: error }, '[WhatsappEventsHandler] Falha ao processar mensagem recebida.');
            Sentry.captureException(error, { tags: { component: 'whatsapp-events-handler', event: 'incoming' } });
        }
    };
}

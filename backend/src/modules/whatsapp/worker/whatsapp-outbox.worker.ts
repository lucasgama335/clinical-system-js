import { logger } from '@/common/utils/logger';
import { sanitizeSensitiveErrorText } from '@/common/utils/sanitize-sentry-event';
import { env } from '@/env';
import type { IAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import type { Patient } from '@/modules/patients/registration/patients.types';
import type { IPatientTimelineRecorder } from '@/modules/patients/timeline/patient-timeline.service';
import { PATIENT_TIMELINE_ACTIONS } from '@/modules/patients/timeline/patient-timeline.types';
import * as Sentry from '@sentry/node';
import crypto from 'node:crypto';
import os from 'node:os';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappCampaignsRepository } from '../repositories/whatsapp-campaigns.repository';
import type { IWhatsappOutboxRepository, WhatsappMessageCategory, WhatsappOutboxRecord } from '../repositories/whatsapp-outbox.repository';
import { DEFAULT_WHATSAPP_SESSION_KEY, type IWhatsappSessionsRepository, type WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository, WhatsappTemplate } from '../repositories/whatsapp-templates.repository';
import {
    getAppointmentAlertKind,
    isAppointmentAlertStillValid,
    isMinorBirthDate,
    isReminderStillValid,
    MAX_CONSECUTIVE_IGNORED_RECALLS,
    REMINDER_FATIGUE_DAYS,
} from '../domain/appointment-reminder';
import { getZonedParts, isWithinBusinessHours, zonedDateTimeToUtc } from '../domain/business-hours';
import { pickBatchPauseMs, pickBatchSize, pickSendDelayMs, pickTypingMs } from '../domain/pacing';
import { getPhoneLast4, normalizeBrazilianPhone } from '../domain/phone';
import { evaluateQuota, type QuotaLimits, type QuotaUsage } from '../domain/quota';
import { composeMessage, pickVariantIndex, renderTemplate } from '../domain/template-renderer';
import { buildTemplateVariables } from '../domain/template-variables';
import { decryptWhatsappPayload } from '../providers/whatsapp-payload.crypto';
import { WhatsAppProviderError, type IWhatsAppProvider } from '../providers/whatsapp.provider';
import type { WhatsappEmailFallbackService } from '../services/whatsapp-email-fallback.service';

function widMatchesBrazilianPhone(wid: string, normalizedPhone: string): boolean {
    const widDigits = wid.split('@')[0]?.replace(/\D/g, '') ?? '';
    const phoneDigits = normalizedPhone.replace(/\D/g, '');
    if (!widDigits || !phoneDigits) return false;
    if (widDigits === phoneDigits) return true;
    const stripNine = (digits: string): string => (digits.startsWith('55') && digits.length === 13 && digits[4] === '9' ? digits.slice(0, 4) + digits.slice(5) : digits);
    return stripNine(widDigits) === stripNine(phoneDigits);
}

const DEFAULT_POLL_INTERVAL_MS = 15_000;
const MAX_WORKER_ID_LENGTH = 120;
const MAX_CONSECUTIVE_FAILURES = 3;
/** Máximo de 1 pedido de avaliação pós-consulta por paciente a cada 90 dias. */
const REVIEW_FATIGUE_DAYS = 90;
const RETRY_BACKOFF_MINUTES = [1, 5, 15] as const;
const MARK_SENT_ATTEMPTS = 3;
const MARK_SENT_RETRY_DELAY_MS = 200;
const ALL_CATEGORIES: readonly WhatsappMessageCategory[] = ['alert', 'recommendation', 'recall'];

export interface WhatsappOutboxWorkerOptions {
    pollIntervalMs?: number;
    testAllowedNumbers?: readonly string[];
    /** Em development, bloqueia destinatários fora de WHATSAPP_TEST_ALLOWED_NUMBERS. */
    developmentGuardEnabled?: boolean;
    workerId?: string;
    random?: () => number;
    sessionKey?: string;
}

export interface WhatsappOutboxWorkerHandle {
    start(): void;
    stop(): Promise<void>;
    tick(): Promise<void>;
}

export interface WhatsappOutboxWorkerDeps {
    provider: IWhatsAppProvider;
    outboxRepository: IWhatsappOutboxRepository;
    sessionsRepository: IWhatsappSessionsRepository;
    templatesRepository: IWhatsappTemplatesRepository;
    patientsRepository: Pick<IPatientsRepository, 'findById' | 'update'>;
    automationRepository: IWhatsappAutomationRepository;
    campaignsRepository?: Pick<IWhatsappCampaignsRepository, 'findById'>;
    timelineRecorder: IPatientTimelineRecorder;
    auditLogger: IAuditLogger;
    emailFallbackService?: WhatsappEmailFallbackService;
    options?: WhatsappOutboxWorkerOptions;
}

interface PreparedPatientMessage {
    kind: 'patient';
    job: WhatsappOutboxRecord;
    patient: Patient;
    recipientType: 'patient' | 'guardian';
    normalizedPhone: string;
    text: string;
    template: WhatsappTemplate | null;
    variantIndex: number | null;
    appointment: Awaited<ReturnType<IWhatsappAutomationRepository['findAppointmentContextById']>>;
}

interface PreparedAdhocMessage {
    kind: 'adhoc';
    job: WhatsappOutboxRecord;
    normalizedPhone: string;
    text: string;
}

interface PreparedSignatureMessage {
    kind: 'signature';
    job: WhatsappOutboxRecord;
    normalizedPhone: string;
    text: string;
    recipientType: string;
}

type PreparedMessage = PreparedPatientMessage | PreparedAdhocMessage | PreparedSignatureMessage;

function buildDefaultWorkerId(): string {
    const suffix = `${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
    const maxHostLength = Math.max(1, MAX_WORKER_ID_LENGTH - suffix.length - 1);
    return `${os.hostname().slice(0, maxHostLength)}-${suffix}`;
}

function sanitizeError(error: unknown): string {
    const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : 'Erro desconhecido no envio pelo WhatsApp.';
    return sanitizeSensitiveErrorText(raw).slice(0, 500);
}

function retryDelayMs(attempts: number): number {
    const index = Math.min(Math.max(attempts - 1, 0), RETRY_BACKOFF_MINUTES.length - 1);
    return RETRY_BACKOFF_MINUTES[index] * 60_000;
}

const TIMELINE_TITLES: Record<WhatsappMessageCategory, string> = {
    alert: 'Lembrete de consulta enviado por WhatsApp',
    recommendation: 'Recomendação enviada por WhatsApp',
    recall: 'Chamada de retorno enviada por WhatsApp',
};

/**
 * Loop de envio do WhatsApp: estritamente sequencial (concorrência 1), com cota diária/horária por categoria,
 * janela de horário, pacing humano (jitter + pausa de lote), revalidação no envio, cache de número válido
 * (getNumberId), circuit breaker e entrega no máximo uma vez (nunca reenvia após possível aceite do WhatsApp).
 */
export function startWhatsappOutboxWorker(deps: WhatsappOutboxWorkerDeps): WhatsappOutboxWorkerHandle {
    const {
        provider,
        outboxRepository,
        sessionsRepository,
        templatesRepository,
        patientsRepository,
        automationRepository,
        campaignsRepository,
        timelineRecorder,
        auditLogger,
        emailFallbackService,
    } = deps;
    const options = deps.options ?? {};
    const pollIntervalMs = options.pollIntervalMs ?? env.WHATSAPP_WORKER_POLL_INTERVAL_MS ?? DEFAULT_POLL_INTERVAL_MS;
    const developmentGuardEnabled = options.developmentGuardEnabled ?? env.NODE_ENV === 'development';
    const workerId = (options.workerId ?? buildDefaultWorkerId()).slice(0, MAX_WORKER_ID_LENGTH);
    const sessionKey = options.sessionKey ?? DEFAULT_WHATSAPP_SESSION_KEY;
    const random = options.random ?? Math.random;

    const rawAllowed = options.testAllowedNumbers ?? env.WHATSAPP_TEST_ALLOWED_NUMBERS ?? [];
    const allowedNumbers = new Set(rawAllowed.map((number) => normalizeBrazilianPhone(number) ?? number.replace(/\D/g, '')));

    let started = false;
    let stopped = false;
    let timer: NodeJS.Timeout | null = null;
    let activeRun: Promise<void> | null = null;
    let nextSendAt = 0;
    let batchSentCount = 0;
    let batchLimit = 0;

    const scheduleNext = (delayMs: number) => {
        if (stopped) {
            return;
        }
        if (timer) {
            clearTimeout(timer);
        }
        // Timer com ref mantém o processo do worker vivo (mesmo com o pool do PostgreSQL ocioso)
        timer = setTimeout(
            () => {
                void tick();
            },
            Math.max(250, delayMs),
        );
    };

    const isBlockedByDevelopmentGuard = (normalizedPhone: string): boolean => {
        if (!developmentGuardEnabled) {
            return false;
        }
        return !allowedNumbers.has(normalizedPhone);
    };

    const logSkip = (job: WhatsappOutboxRecord, reason: string): void => {
        logger.info({ jobId: job.id, category: job.category, skipReason: reason }, '[WhatsappOutboxWorker] Item pulado na revalidação.');
    };

    const markSkipped = async (job: WhatsappOutboxRecord, session: WhatsappSession, reason: string): Promise<'continue'> => {
        await outboxRepository.markSkipped(job.id, workerId, reason);
        logSkip(job, reason);
        if (emailFallbackService && reason !== 'dev_recipient_not_allowed') {
            await emailFallbackService.tryEnqueueFallback({ job, session, reason });
        }
        return 'continue';
    };

    const auditMessageResult = async (job: WhatsappOutboxRecord, action: string, input: { patientId: string | null; metadata: Record<string, unknown> }): Promise<void> => {
        await auditLogger.recordBestEffort({
            actorId: null,
            action,
            entityType: 'whatsapp_message',
            entityId: job.id,
            subjectId: input.patientId,
            metadata: { category: job.category, ...input.metadata },
        });
    };

    const handleFailure = async (job: WhatsappOutboxRecord, session: WhatsappSession, error: unknown): Promise<'continue' | 'stop'> => {
        const message = sanitizeError(error);
        const code = error instanceof WhatsAppProviderError ? error.code : 'send_failed';
        const now = new Date();

        // Erros antes de chamar sendText (número/validação/cliente ainda não pronto) podem ser repetidos com backoff
        const retryableBeforeSend = code === 'not_ready' || code === 'resolve_failed';
        if (retryableBeforeSend && job.attempts < job.maxAttempts) {
            const retryAt = new Date(now.getTime() + retryDelayMs(job.attempts));
            await outboxRepository.markRetryableFailure(job.id, workerId, { error: message, retryAt });
            logger.warn({ jobId: job.id, attempts: job.attempts, code, retryAt }, '[WhatsappOutboxWorker] Falha antes do envio; item reagendado com backoff.');
            return 'continue';
        }

        // Falha definitiva (inclui timeout/erro do sendText): não reenvia para evitar duplicidade.
        await outboxRepository.markDefinitiveFailure(job.id, workerId, { error: message });
        await auditMessageResult(job, AUDIT_ACTIONS.WHATSAPP_MESSAGE_FAILED, {
            patientId: job.patientId,
            metadata: { errorCode: code, attempts: job.attempts, error: message.slice(0, 200) },
        });
        if (emailFallbackService) {
            await emailFallbackService.tryEnqueueFallback({ job, session, reason: code });
        }

        const failures = session.consecutiveFailures + 1;
        if (failures >= MAX_CONSECUTIVE_FAILURES) {
            await sessionsRepository.updateBySessionKey(sessionKey, {
                status: 'paused',
                pausedAt: now,
                pausedReason: `Circuit breaker: ${failures} falhas consecutivas de envio`,
                consecutiveFailures: failures,
            });
            logger.error({ jobId: job.id, failures, code }, '[WhatsappOutboxWorker] Circuit breaker pausou a sessão após falhas consecutivas.');
            Sentry.captureMessage('WhatsApp: circuit breaker pausou a sessão após falhas consecutivas de envio.', {
                level: 'error',
                tags: { component: 'whatsapp-outbox-worker' },
                extra: { jobId: job.id, failures, code },
            });
            return 'stop';
        }
        await sessionsRepository.updateBySessionKey(sessionKey, { consecutiveFailures: failures });
        logger.error({ jobId: job.id, attempts: job.attempts, code, failures }, '[WhatsappOutboxWorker] Falha definitiva ao enviar mensagem.');
        return 'continue';
    };

    const markSentWithRetry = async (job: WhatsappOutboxRecord, input: Parameters<IWhatsappOutboxRepository['markSent']>[2]): Promise<boolean> => {
        for (let attempt = 1; attempt <= MARK_SENT_ATTEMPTS; attempt += 1) {
            try {
                const marked = await outboxRepository.markSent(job.id, workerId, input);
                if (!marked) {
                    logger.warn({ jobId: job.id, workerId }, '[WhatsappOutboxWorker] Lease perdida antes de marcar como sent.');
                    return false;
                }
                return true;
            } catch (dbError) {
                if (attempt < MARK_SENT_ATTEMPTS) {
                    await new Promise((resolve) => setTimeout(resolve, attempt * MARK_SENT_RETRY_DELAY_MS));
                    continue;
                }
                logger.error({ err: dbError, jobId: job.id }, '[WhatsappOutboxWorker] Mensagem enviada, mas falhou ao marcar como sent.');
                Sentry.captureException(dbError, {
                    tags: { component: 'whatsapp-outbox-worker', action: 'mark-sent-failed' },
                    extra: { jobId: job.id },
                });
            }
        }
        return false;
    };

    const prepareAdhoc = async (job: WhatsappOutboxRecord): Promise<PreparedAdhocMessage | 'handled'> => {
        const payload = job.encryptedPayload ? decryptWhatsappPayload(job.encryptedPayload) : null;
        if (!payload) {
            await outboxRepository.markDefinitiveFailure(job.id, workerId, { error: 'Payload avulso ausente ou ilegível.' });
            logger.error({ jobId: job.id }, '[WhatsappOutboxWorker] Payload avulso inválido; item falhou.');
            return 'handled';
        }
        const normalizedPhone = normalizeBrazilianPhone(payload.phone) ?? payload.phone.replace(/\D/g, '');
        return { kind: 'adhoc', job, normalizedPhone, text: payload.text };
    };

    /**
     * Link de assinatura digital: mensagem transacional, entregue sem exigir opt-in do paciente
     * e sem passar pelas travas de fadiga/categoria das automações.
     */
    const prepareSignature = async (job: WhatsappOutboxRecord): Promise<PreparedSignatureMessage | 'handled'> => {
        const payload = job.encryptedPayload ? decryptWhatsappPayload(job.encryptedPayload) : null;
        if (!payload || !payload.text.trim()) {
            await outboxRepository.markDefinitiveFailure(job.id, workerId, { error: 'Payload de assinatura ausente ou ilegível.' });
            logger.error({ jobId: job.id }, '[WhatsappOutboxWorker] Payload de assinatura inválido; item falhou.');
            return 'handled';
        }
        const normalizedPhone = normalizeBrazilianPhone(payload.phone) ?? payload.phone.replace(/\D/g, '');
        return { kind: 'signature', job, normalizedPhone, text: payload.text, recipientType: job.recipientType };
    };

    const preparePatient = async (job: WhatsappOutboxRecord, session: WhatsappSession): Promise<PreparedPatientMessage | 'handled'> => {
        if (!job.patientId) {
            await markSkipped(job, session, 'patient_deleted');
            return 'handled';
        }
        const patient = await patientsRepository.findById(job.patientId);
        if (!patient) {
            await markSkipped(job, session, 'patient_deleted');
            return 'handled';
        }
        if (patient.whatsappOptIn !== true) {
            await markSkipped(job, session, 'no_opt_in');
            return 'handled';
        }
        if (patient.whatsappOptOutAt) {
            await markSkipped(job, session, 'opted_out');
            return 'handled';
        }
        const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate);
        const rawPhone = guardianRequired ? patient.legalGuardianPhone : patient.phone;
        if (!rawPhone) {
            await markSkipped(job, session, guardianRequired ? 'missing_guardian_phone' : 'invalid_phone_format');
            return 'handled';
        }
        const normalizedPhone = normalizeBrazilianPhone(rawPhone);
        if (!normalizedPhone) {
            await markSkipped(job, session, 'invalid_phone_format');
            return 'handled';
        }
        if (patient.whatsappInvalidNumberAt) {
            await markSkipped(job, session, 'no_whatsapp_account');
            return 'handled';
        }

        const now = new Date();
        if (job.expiresAt && job.expiresAt.getTime() <= now.getTime()) {
            await markSkipped(job, session, 'expired');
            return 'handled';
        }

        const jobKey = job.idempotencyKey ?? '';
        const isReviewJob = jobKey.startsWith('review:');
        const isBirthdayJob = jobKey.startsWith('birthday:');

        let appointment: PreparedPatientMessage['appointment'] = null;
        if (job.category === 'alert' && job.appointmentId) {
            appointment = await automationRepository.findAppointmentContextById(job.appointmentId);
            const appointmentSnapshot = appointment ? { appointmentStatus: appointment.appointmentStatus, startsAt: appointment.startsAt } : null;
            if (!isAppointmentAlertStillValid(appointmentSnapshot, job.idempotencyKey)) {
                const kind = getAppointmentAlertKind(job.idempotencyKey);
                const statusChangedButStillActive = appointment !== null && isReminderStillValid(appointmentSnapshot, job.idempotencyKey);
                const skipReason =
                    statusChangedButStillActive && kind === 'confirmation'
                        ? 'appointment_already_confirmed'
                        : statusChangedButStillActive && kind === 'reminder'
                          ? 'appointment_not_confirmed'
                          : 'appointment_changed';
                await markSkipped(job, session, skipReason);
                return 'handled';
            }
        } else if (job.category === 'recommendation' && job.appointmentId) {
            appointment = await automationRepository.findAppointmentContextById(job.appointmentId);
            if (!appointment || appointment.appointmentStatus !== 'completed') {
                await markSkipped(job, session, 'appointment_changed');
                return 'handled';
            }
        }
        // Avaliação pós-consulta tem fadiga própria (1 a cada 90 dias) e exige o link de avaliação configurado;
        // aniversário não entra na fadiga de recomendações.
        if (isReviewJob) {
            if (!session.googleReviewUrl || !session.googleReviewUrl.trim()) {
                await markSkipped(job, session, 'review_link_missing');
                return 'handled';
            }
            if (patient.whatsappLastReviewRequestAt) {
                const cooldownMs = REVIEW_FATIGUE_DAYS * 86_400_000;
                if (now.getTime() - patient.whatsappLastReviewRequestAt.getTime() < cooldownMs) {
                    await markSkipped(job, session, 'fatigue_cooldown');
                    return 'handled';
                }
            }
        }
        if (job.category === 'recommendation' && !isReviewJob && !isBirthdayJob && patient.whatsappLastRecommendationAt) {
            const cooldownMs = REMINDER_FATIGUE_DAYS.recommendation * 86_400_000;
            if (now.getTime() - patient.whatsappLastRecommendationAt.getTime() < cooldownMs) {
                await markSkipped(job, session, 'fatigue_cooldown');
                return 'handled';
            }
        }
        if (job.category === 'recall') {
            if ((patient.whatsappConsecutiveIgnoredRecalls ?? 0) >= MAX_CONSECUTIVE_IGNORED_RECALLS) {
                await markSkipped(job, session, 'ignored_recalls_limit');
                return 'handled';
            }
            if (patient.whatsappLastRecallAt) {
                const cooldownMs = REMINDER_FATIGUE_DAYS.recall * 86_400_000;
                if (now.getTime() - patient.whatsappLastRecallAt.getTime() < cooldownMs) {
                    await markSkipped(job, session, 'fatigue_cooldown');
                    return 'handled';
                }
            }
            if (job.campaignId && automationRepository.hasActiveFutureAppointment) {
                const campaign = campaignsRepository ? await campaignsRepository.findById(job.campaignId) : null;
                const excludeWithFutureAppointment = campaign ? campaign.filters?.excludeWithFutureAppointment !== false : true;
                if (excludeWithFutureAppointment && (await automationRepository.hasActiveFutureAppointment(patient.id, now))) {
                    await markSkipped(job, session, 'has_future_appointment');
                    return 'handled';
                }
            }
        }

        // Mensagem com texto próprio criptografado no outbox (ex.: solicitação de confirmação com link assinado):
        // o conteúdo já foi renderizado pela API e não depende de template no momento do envio.
        if (job.encryptedPayload) {
            const payload = decryptWhatsappPayload(job.encryptedPayload);
            if (!payload || !payload.text.trim()) {
                await outboxRepository.markDefinitiveFailure(job.id, workerId, { error: 'Payload criptografado ausente ou ilegível.' });
                logger.error({ jobId: job.id }, '[WhatsappOutboxWorker] Payload criptografado inválido em mensagem de paciente.');
                return 'handled';
            }
            return {
                kind: 'patient',
                job,
                patient,
                recipientType: guardianRequired ? 'guardian' : 'patient',
                normalizedPhone,
                text: payload.text,
                template: null,
                variantIndex: null,
                appointment,
            };
        }

        const template = job.templateId ? await templatesRepository.findById(job.templateId) : null;
        if (!template || !template.isActive) {
            await markSkipped(job, session, 'template_unavailable');
            return 'handled';
        }
        const variants = guardianRequired && template.guardianVariants.length > 0 ? template.guardianVariants : template.variants;
        if (variants.length === 0) {
            await markSkipped(job, session, 'template_unavailable');
            return 'handled';
        }
        const variantIndex = pickVariantIndex(variants.length, random);
        const variables = buildTemplateVariables({
            patient: { fullName: patient.fullName, socialName: patient.socialName },
            appointment: appointment
                ? {
                      startsAt: appointment.startsAt,
                      professionalName: appointment.professionalName,
                      departmentName: appointment.departmentName,
                      departmentHidden: appointment.departmentHideInExternalMessages,
                  }
                : null,
            clinicDisplayName: session.clinicDisplayName,
            clinicContactPhone: session.clinicContactPhone,
            googleReviewUrl: session.googleReviewUrl,
            timezone: session.businessHours.timezone,
        });
        const reviewUrl = session.googleReviewUrl?.trim() || '';
        let body = renderTemplate(variants[variantIndex], variables);
        // Garantia extra: mesmo que o template editado tenha removido a variável, o link de avaliação é incluído
        if (isReviewJob && reviewUrl && !body.includes(reviewUrl)) {
            body = `${body}\n\n${reviewUrl}`;
        }
        const text = composeMessage({ body, footerText: session.footerText });

        return {
            kind: 'patient',
            job,
            patient,
            recipientType: guardianRequired ? 'guardian' : 'patient',
            normalizedPhone,
            text,
            template,
            variantIndex,
            appointment,
        };
    };

    const processJob = async (job: WhatsappOutboxRecord, session: WhatsappSession): Promise<'continue' | 'stop'> => {
        let prepared: PreparedMessage | 'handled';
        if (job.recipientType === 'adhoc') {
            prepared = await prepareAdhoc(job);
        } else if (job.recipientType.startsWith('signature_')) {
            prepared = await prepareSignature(job);
        } else {
            prepared = await preparePatient(job, session);
        }
        if (prepared === 'handled') {
            return 'continue';
        }

        if (isBlockedByDevelopmentGuard(prepared.normalizedPhone)) {
            return markSkipped(job, session, 'dev_recipient_not_allowed');
        }

        // 1) Resolver/confirmar a conta WhatsApp do destinatário (cache em patients.whatsapp_wid)
        let wid: string | null;
        const cachedWid = prepared.kind === 'patient' ? (prepared.patient.whatsappWid ?? null) : null;
        if (cachedWid && widMatchesBrazilianPhone(cachedWid, prepared.normalizedPhone)) {
            wid = cachedWid;
        } else {
            try {
                wid = await provider.resolveNumberId(prepared.normalizedPhone);
            } catch (error) {
                return handleFailure(job, session, error);
            }
            if (prepared.kind === 'patient') {
                await automationRepository.markNumberChecked(prepared.patient.id, { valid: Boolean(wid), wid, checkedAt: new Date() });
            }
            if (!wid) {
                return markSkipped(job, session, 'no_whatsapp_account');
            }
        }

        // 2) Enviar com "digitando..." proporcional ao texto
        const typingMs = pickTypingMs(prepared.text.length, random);
        let waMessageId: string;
        try {
            const result = await provider.sendText(wid, prepared.text, { typingMs });
            waMessageId = result.waMessageId;
        } catch (error) {
            return handleFailure(job, session, error);
        }

        // 3) Registrar sucesso (nunca reenviar após este ponto)
        const sentAt = new Date();
        await markSentWithRetry(job, {
            waMessageId,
            recipientType: prepared.kind === 'patient' ? prepared.recipientType : prepared.kind === 'signature' ? prepared.recipientType : 'adhoc',
            recipientPhoneLast4: getPhoneLast4(prepared.normalizedPhone),
            templateVariantIndex: prepared.kind === 'patient' ? prepared.variantIndex : null,
            sentAt,
        });

        if (prepared.kind === 'patient') {
            const jobKey = job.idempotencyKey ?? '';
            const isReviewJob = jobKey.startsWith('review:');
            const isBirthdayJob = jobKey.startsWith('birthday:');
            const timelineTitle = jobKey.startsWith('alert:confirm-')
                ? 'Solicitação de confirmação de consulta enviada por WhatsApp'
                : jobKey.startsWith('alert:notice-')
                  ? 'Aviso de agendamento enviado por WhatsApp'
                  : isReviewJob
                    ? 'Avaliação pós-consulta solicitada por WhatsApp'
                    : isBirthdayJob
                      ? 'Mensagem de aniversário enviada por WhatsApp'
                      : TIMELINE_TITLES[job.category];
            const templateSlug = prepared.template?.slug ?? null;
            try {
                if (isReviewJob) {
                    await automationRepository.markReviewRequestSent(prepared.patient.id, sentAt);
                } else if (!isBirthdayJob) {
                    await automationRepository.markCategorySent(prepared.patient.id, job.category, sentAt);
                }
            } catch (error) {
                logger.error({ err: error, jobId: job.id }, '[WhatsappOutboxWorker] Falha ao atualizar contadores de fadiga do paciente.');
            }
            try {
                await timelineRecorder.record({
                    patientId: prepared.patient.id,
                    actorId: null,
                    actorName: 'Sistema',
                    category: 'communication',
                    visibility: 'administrative',
                    action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_MESSAGE_SENT,
                    title: timelineTitle,
                    entityType: 'whatsapp_message',
                    entityId: job.id,
                    metadata: {
                        category: job.category,
                        recipientType: prepared.recipientType,
                        templateSlug,
                    },
                    occurredAt: sentAt,
                });
            } catch (error) {
                logger.error({ err: error, jobId: job.id }, '[WhatsappOutboxWorker] Falha ao gravar evento na timeline do paciente.');
            }
            await auditMessageResult(job, AUDIT_ACTIONS.WHATSAPP_MESSAGE_SENT, {
                patientId: prepared.patient.id,
                metadata: { recipientType: prepared.recipientType, templateSlug },
            });
        } else if (prepared.kind === 'signature') {
            if (job.patientId) {
                try {
                    await timelineRecorder.record({
                        patientId: job.patientId,
                        actorId: null,
                        actorName: 'Sistema',
                        category: 'communication',
                        visibility: 'administrative',
                        action: PATIENT_TIMELINE_ACTIONS.WHATSAPP_MESSAGE_SENT,
                        title: 'Link de assinatura enviado por WhatsApp',
                        entityType: 'whatsapp_message',
                        entityId: job.id,
                        metadata: { category: job.category, recipientType: prepared.recipientType, purpose: 'document_signature' },
                        occurredAt: sentAt,
                    });
                } catch (error) {
                    logger.error({ err: error, jobId: job.id }, '[WhatsappOutboxWorker] Falha ao gravar evento de assinatura na timeline do paciente.');
                }
            }
            await auditMessageResult(job, AUDIT_ACTIONS.WHATSAPP_MESSAGE_SENT, {
                patientId: job.patientId,
                metadata: { recipientType: prepared.recipientType, purpose: 'document_signature' },
            });
        } else {
            await auditMessageResult(job, AUDIT_ACTIONS.WHATSAPP_MESSAGE_SENT, {
                patientId: null,
                metadata: { recipientType: 'adhoc', test: true },
            });
        }

        if (session.consecutiveFailures > 0) {
            await sessionsRepository.updateBySessionKey(sessionKey, { consecutiveFailures: 0 });
        }
        logger.info(
            {
                jobId: job.id,
                category: job.category,
                recipientType: prepared.kind === 'patient' ? prepared.recipientType : prepared.kind === 'signature' ? prepared.recipientType : 'adhoc',
            },
            '[WhatsappOutboxWorker] Mensagem enviada.',
        );
        return 'continue';
    };

    const runCycle = async (): Promise<void> => {
        const session = await sessionsRepository.getOrCreateDefault();
        if (session.desiredState !== 'running' || session.pausedAt || !provider.isReady()) {
            scheduleNext(pollIntervalMs);
            return;
        }
        const now = new Date();
        if (!isWithinBusinessHours(session.businessHours, now)) {
            scheduleNext(pollIntervalMs);
            return;
        }
        if (nextSendAt > now.getTime()) {
            scheduleNext(nextSendAt - now.getTime());
            return;
        }

        const timezone = session.businessHours.timezone || 'America/Sao_Paulo';
        const dayStart = zonedDateTimeToUtc(getZonedParts(now, timezone).dateIso, 0, timezone);
        const hourStart = new Date(now.getTime() - 60 * 60_000);
        const [dayUsage, hourlyUsage] = await Promise.all([outboxRepository.countSentByCategorySince(dayStart), outboxRepository.countSentSince(hourStart)]);
        const limits: QuotaLimits = {
            dailyLimit: session.dailyLimit,
            hourlyLimit: session.hourlyLimit,
            dailyRecommendationLimit: session.dailyRecommendationLimit,
            dailyRecallLimit: session.dailyRecallLimit,
        };
        const usage: QuotaUsage = {
            today: dayUsage.today,
            thisHour: hourlyUsage,
            todayByCategory: dayUsage.todayByCategory,
        };
        const excludedCategories = ALL_CATEGORIES.filter((category) => !evaluateQuota(limits, usage, category).allowed);
        if (excludedCategories.length === ALL_CATEGORIES.length) {
            scheduleNext(pollIntervalMs);
            return;
        }

        const job = await outboxRepository.claimNext({ now, excludedCategories: [...excludedCategories], workerId });
        if (!job) {
            scheduleNext(pollIntervalMs);
            return;
        }

        const outcome = await processJob(job, session);
        if (outcome === 'stop') {
            scheduleNext(pollIntervalMs);
            return;
        }

        if (batchLimit <= 0) {
            batchLimit = pickBatchSize({ batchPauseEveryMin: session.batchPauseEveryMin, batchPauseEveryMax: session.batchPauseEveryMax }, random);
        }
        batchSentCount += 1;
        if (batchSentCount >= batchLimit) {
            batchSentCount = 0;
            batchLimit = 0;
            nextSendAt = Date.now() + pickBatchPauseMs({ batchPauseMinutesMin: session.batchPauseMinutesMin, batchPauseMinutesMax: session.batchPauseMinutesMax }, random);
        } else {
            nextSendAt = Date.now() + pickSendDelayMs({ minSeconds: session.minDelaySeconds, maxSeconds: session.maxDelaySeconds }, random);
        }
        scheduleNext(nextSendAt - Date.now());
    };

    const tick = async (): Promise<void> => {
        if (stopped) {
            return;
        }
        if (activeRun) {
            return activeRun;
        }
        const run = (async () => {
            try {
                await runCycle();
            } catch (error) {
                logger.error({ err: error }, '[WhatsappOutboxWorker] Erro inesperado no ciclo de envio.');
                Sentry.captureException(error, { tags: { component: 'whatsapp-outbox-worker' } });
                scheduleNext(pollIntervalMs);
            }
        })();
        activeRun = run;
        try {
            await run;
        } finally {
            activeRun = null;
        }
    };

    return {
        start(): void {
            if (started || stopped) {
                return;
            }
            started = true;
            scheduleNext(1_000);
        },
        async stop(): Promise<void> {
            stopped = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            if (activeRun) {
                await activeRun;
            }
        },
        tick,
    };
}

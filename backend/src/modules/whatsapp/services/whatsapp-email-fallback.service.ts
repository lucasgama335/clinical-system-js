import { sanitizeEmailHtmlFragment } from '@/common/mail/mail-html';
import { escapeHtml } from '@/common/utils/escape-html';
import { logger } from '@/common/utils/logger';
import { type IMailProvider } from '@/common/infra/providers/mail.provider';
import * as Sentry from '@sentry/node';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import { isAppointmentAlertStillValid } from '../domain/appointment-reminder';
import { renderTemplate } from '../domain/template-renderer';
import { buildTemplateVariables } from '../domain/template-variables';
import type { IWhatsappAutomationRepository } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappOutboxRepository, WhatsappOutboxRecord } from '../repositories/whatsapp-outbox.repository';
import type { WhatsappSession } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository } from '../repositories/whatsapp-templates.repository';

/** Fallback de lembrete por e-mail só é enviado se ainda houver esta antecedência antes da consulta. */
export const ALERT_FALLBACK_CUTOFF_MINUTES = 120;

export interface WhatsappEmailFallbackDeps {
    templatesRepository: Pick<IWhatsappTemplatesRepository, 'findById'>;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    automationRepository: Pick<IWhatsappAutomationRepository, 'findAppointmentContextById' | 'markReviewRequestSent'>;
    outboxRepository: Pick<IWhatsappOutboxRepository, 'markFallbackEnqueued'>;
    mailProvider: Pick<IMailProvider, 'sendMail'>;
    auditLogger?: IAuditLogger;
    now?: () => Date;
}

export interface TryWhatsappEmailFallbackInput {
    job: WhatsappOutboxRecord;
    session: WhatsappSession;
    reason: string;
}

/**
 * Fallback por e-mail para lembretes (alert) e recomendações (recommendation) que tenham versão de e-mail
 * no template. Só enfileira quando:
 * - o paciente tem consentimento ativo (opt-in, sem opt-out) e e-mail cadastrado;
 * - para lembretes, a consulta continua válida e ainda há mais de 2h de antecedência;
 * - o template possui assunto e corpo HTML de e-mail.
 * A marcação `fallback_email_enqueued_at` é atômica para nunca gerar dois e-mails para o mesmo item.
 */
export class WhatsappEmailFallbackService {
    private readonly auditLogger: IAuditLogger;
    private readonly now: () => Date;

    constructor(private readonly deps: WhatsappEmailFallbackDeps) {
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
        this.now = deps.now ?? (() => new Date());
    }

    async tryEnqueueFallback(input: TryWhatsappEmailFallbackInput): Promise<boolean> {
        const { job, session, reason } = input;
        try {
            if (job.recipientType === 'adhoc' || job.recipientType.startsWith('signature_')) {
                return false;
            }
            if (job.category !== 'alert' && job.category !== 'recommendation') {
                return false;
            }
            if (!job.patientId) {
                return false;
            }
            const patient = await this.deps.patientsRepository.findById(job.patientId);
            if (!patient || patient.whatsappOptIn !== true || patient.whatsappOptOutAt) {
                return false;
            }
            const email = patient.email?.trim();
            if (!email) {
                return false;
            }

            const now = this.now();
            const appointment = job.appointmentId ? await this.deps.automationRepository.findAppointmentContextById(job.appointmentId) : null;
            if (job.category === 'alert') {
                if (!job.appointmentId) {
                    return false;
                }
                if (
                    !isAppointmentAlertStillValid(
                        appointment ? { appointmentStatus: appointment.appointmentStatus, startsAt: appointment.startsAt } : null,
                        job.idempotencyKey,
                    )
                ) {
                    return false;
                }
                const cutoff = appointment!.startsAt.getTime() - ALERT_FALLBACK_CUTOFF_MINUTES * 60_000;
                if (now.getTime() > cutoff) {
                    return false;
                }
            } else if (job.appointmentId) {
                if (!appointment || appointment.appointmentStatus !== 'completed') {
                    return false;
                }
            }

            const template = job.templateId ? await this.deps.templatesRepository.findById(job.templateId) : null;
            if (!template || !template.isActive || !template.emailSubject || !template.emailHtmlBody) {
                return false;
            }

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
            // Templates com link de avaliação só geram e-mail quando o link do Google está configurado
            if ((template.emailSubject.includes('link_avaliacao') || template.emailHtmlBody.includes('link_avaliacao')) && !variables.link_avaliacao) {
                return false;
            }
            const escapedVariables = Object.fromEntries(
                Object.entries(variables).map(([key, value]) => [key, typeof value === 'string' ? escapeHtml(value) : value]),
            ) as typeof variables;
            const subject = renderTemplate(template.emailSubject, variables).trim();
            // O fragmento HTML é sanitizado e persistido na outbox; o worker dedicado envolve no layout MJML compartilhado.
            const html = sanitizeEmailHtmlFragment(renderTemplate(template.emailHtmlBody, escapedVariables));
            if (!subject || !html) {
                return false;
            }

            // Reivindica o fallback de forma atômica antes de enfileirar o e-mail (evita duplicidade)
            const claimed = await this.deps.outboxRepository.markFallbackEnqueued(job.id, reason.slice(0, 60));
            if (!claimed) {
                return false;
            }

            await this.deps.mailProvider.sendMail(email, subject, html, {
                layout: {
                    preheader: subject,
                    clinicName: session.clinicDisplayName ?? undefined,
                    footerText: session.footerText ?? undefined,
                },
            });
            if ((job.idempotencyKey ?? '').startsWith('review:')) {
                // Fallback por e-mail também conta para a trava de 1 pedido de avaliação a cada 90 dias
                try {
                    await this.deps.automationRepository.markReviewRequestSent(patient.id, now);
                } catch (markError) {
                    logger.error({ err: markError, jobId: job.id }, '[WhatsappEmailFallback] Falha ao registrar envio de avaliação por e-mail.');
                }
            }
            await this.auditLogger.recordBestEffort({
                actorId: null,
                action: AUDIT_ACTIONS.WHATSAPP_FALLBACK_EMAIL_ENQUEUED,
                entityType: 'whatsapp_message',
                entityId: job.id,
                subjectId: patient.id,
                metadata: { category: job.category, reason: reason.slice(0, 60), templateSlug: template.slug },
            });
            logger.info({ jobId: job.id, category: job.category, reason }, '[WhatsappEmailFallback] E-mail de fallback enfileirado.');
            return true;
        } catch (error) {
            logger.error({ err: error, jobId: job.id, reason }, '[WhatsappEmailFallback] Falha ao enfileirar e-mail de fallback.');
            Sentry.captureException(error, { tags: { component: 'whatsapp-email-fallback' } });
            return false;
        }
    }
}

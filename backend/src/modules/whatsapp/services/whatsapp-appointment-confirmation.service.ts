import crypto from 'node:crypto';
import { AppError } from '@/common/exceptions/AppError';
import { redisClient } from '@/common/infra/redis-client.provider';
import { env } from '@/env';
import { IAuditLogger, noopAuditLogger } from '@/modules/audit-logs/audit-logs.service';
import { AUDIT_ACTIONS } from '@/modules/audit-logs/types/audit-logs.types';
import { buildAppointmentConfirmationLink, createAppointmentConfirmationToken } from '@/modules/appointments/shared/appointment-confirmation-token';
import type { AppointmentStatus } from '@/modules/appointments/types/appointments.types';
import type { IDepartmentsRepository } from '@/modules/departments/repositories/departments.repository';
import type { IPatientsRepository } from '@/modules/patients/registration/patients.repository';
import { isMinorBirthDate } from '../domain/appointment-reminder';
import { findNextWindowStart, isWithinBusinessHours } from '../domain/business-hours';
import { getPhoneLast4, normalizeBrazilianPhone } from '../domain/phone';
import { composeMessage, pickVariantIndex, renderTemplate } from '../domain/template-renderer';
import { buildTemplateVariables } from '../domain/template-variables';
import { encryptWhatsappPayload } from '../providers/whatsapp-payload.crypto';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository, WhatsappTemplate } from '../repositories/whatsapp-templates.repository';

/** Dados mínimos do agendamento necessários para montar a solicitação de confirmação. */
export interface AppointmentConfirmationSource {
    id: string;
    patientId: string | null;
    patientName: string;
    professionalName: string;
    departmentId: string | null;
    departmentName: string | null;
    status: AppointmentStatus;
    startsAt: Date;
}

export const APPOINTMENT_CONFIRMATION_TEMPLATE_SLUG = 'appointment-confirm-request';

const FALLBACK_VARIANTS = [
    'Olá, {{primeiro_nome}}! Sua consulta com {{profissional}} está marcada para {{data}} às {{hora}}. Para confirmar sua presença, acesse o link: {{link_confirmacao}}',
    'Oi, {{primeiro_nome}}! Confirme sua consulta de {{data}} às {{hora}} com {{profissional}} pelo link: {{link_confirmacao}}',
];

const FALLBACK_GUARDIAN_VARIANTS = [
    'Olá! A consulta de {{primeiro_nome}} com {{profissional}} está marcada para {{data}} às {{hora}}. Para confirmar a presença, acesse: {{link_confirmacao}}',
];

export interface AppointmentWhatsappConfirmationPreview {
    appointmentId: string;
    patientName: string;
    recipientName: string;
    recipientType: 'patient' | 'guardian';
    phoneLast4: string | null;
    message: string;
    link: string;
    waMeUrl: string;
    withinBusinessHours: boolean;
    nextWindowStartsAt: string | null;
    expiresAt: string;
    templateSlug: string | null;
}

export interface AppointmentWhatsappConfirmationSendResult {
    message: {
        id: string;
        status: string;
        scheduledFor: string;
        link: string;
        expiresAt: string;
    };
}

export interface WhatsappAppointmentConfirmationDeps {
    templatesRepository: Pick<IWhatsappTemplatesRepository, 'findBySlug'>;
    patientsRepository: Pick<IPatientsRepository, 'findById'>;
    departmentsRepository?: Pick<IDepartmentsRepository, 'findById'>;
    outboxRepository: Pick<IWhatsappOutboxRepository, 'enqueue' | 'hasConfirmationRequest' | 'cancelPendingConfirmationRequests'>;
    sessionsRepository: Pick<IWhatsappSessionsRepository, 'getOrCreateDefault'>;
    auditLogger?: IAuditLogger;
    now?: () => Date;
    frontendUrl?: string;
    secret?: string;
}

interface PreparedConfirmationRequest {
    patientId: string;
    recipientType: 'patient' | 'guardian';
    recipientName: string;
    normalizedPhone: string;
    message: string;
    link: string;
    waMeUrl: string;
    withinBusinessHours: boolean;
    nextWindowStartsAt: Date | null;
    templateSlug: string | null;
}

/**
 * Monta a pré-visualização e enfileira a solicitação de confirmação de consulta com link assinado.
 * A mensagem final (já renderizada com o link) vai criptografada no outbox; o worker só entrega.
 */
export class WhatsappAppointmentConfirmationService {
    private readonly auditLogger: IAuditLogger;
    private readonly now: () => Date;
    private readonly frontendUrl: string;
    private readonly secret: string;

    constructor(private readonly deps: WhatsappAppointmentConfirmationDeps) {
        this.auditLogger = deps.auditLogger ?? noopAuditLogger;
        this.now = deps.now ?? (() => new Date());
        this.frontendUrl = deps.frontendUrl ?? env.FRONTEND_URL;
        this.secret = deps.secret ?? env.JWT_SECRET;
    }

    private async prepare(record: AppointmentConfirmationSource, templateOverride?: WhatsappTemplate): Promise<PreparedConfirmationRequest> {
        if (record.status !== 'scheduled' && record.status !== 'rescheduled') {
            throw new AppError('Somente consultas com situação "Agendado" podem ser confirmadas pelo paciente.', 400, 'APPOINTMENT_NOT_AWAITING_CONFIRMATION');
        }
        if (this.now().getTime() >= record.startsAt.getTime()) {
            throw new AppError('A consulta já iniciou ou passou do horário; não é possível enviar a confirmação.', 400, 'APPOINTMENT_ALREADY_STARTED');
        }
        const patientId = record.patientId;
        if (!patientId) {
            throw new AppError('Agendamento sem paciente vinculado. Vincule um paciente cadastrado para enviar a confirmação.', 400, 'APPOINTMENT_WITHOUT_PATIENT');
        }
        const patient = await this.deps.patientsRepository.findById(patientId);
        if (!patient) {
            throw new AppError('Paciente não encontrado.', 404);
        }
        if (patient.whatsappOptIn !== true || patient.whatsappOptOutAt) {
            throw new AppError(
                'O paciente não possui consentimento ativo para receber mensagens por WhatsApp. Registre o consentimento no prontuário antes de enviar.',
                400,
                'PATIENT_WHATSAPP_CONSENT_REQUIRED',
            );
        }
        const guardianRequired = patient.isIncapable === true || isMinorBirthDate(patient.birthDate, this.now());
        const rawPhone = guardianRequired ? patient.legalGuardianPhone : patient.phone;
        const normalizedPhone = normalizeBrazilianPhone(rawPhone);
        if (!normalizedPhone) {
            throw new AppError(
                guardianRequired ? 'O responsável legal não possui um telefone válido cadastrado.' : 'O paciente não possui um telefone válido cadastrado.',
                400,
                'PATIENT_PHONE_INVALID',
            );
        }

        let departmentHidden = false;
        if (record.departmentId && this.deps.departmentsRepository) {
            const department = await this.deps.departmentsRepository.findById(record.departmentId, false);
            departmentHidden = department?.hideInExternalMessages === true;
        }

        const token = createAppointmentConfirmationToken({ appointmentId: record.id, startsAt: record.startsAt, secret: this.secret });
        const link = buildAppointmentConfirmationLink(token, this.frontendUrl);

        const session = await this.deps.sessionsRepository.getOrCreateDefault();
        const template = templateOverride !== undefined ? templateOverride : await this.deps.templatesRepository.findBySlug(APPOINTMENT_CONFIRMATION_TEMPLATE_SLUG);
        if (template && !template.isActive) {
            throw new AppError('O template de solicitação de confirmação está inativo. Ative-o em WhatsApp → Templates antes de enviar.', 400, 'CONFIRMATION_TEMPLATE_INACTIVE');
        }
        let variants: string[];
        if (template) {
            variants = guardianRequired && template.guardianVariants.length > 0 ? template.guardianVariants : template.variants;
        } else {
            variants = guardianRequired ? FALLBACK_GUARDIAN_VARIANTS : FALLBACK_VARIANTS;
        }
        if (variants.length === 0) {
            variants = guardianRequired ? FALLBACK_GUARDIAN_VARIANTS : FALLBACK_VARIANTS;
        }

        const variantIndex = pickVariantIndex(variants.length);
        const variables = {
            ...buildTemplateVariables({
                patient: { fullName: patient.fullName, socialName: patient.socialName },
                appointment: {
                    startsAt: record.startsAt,
                    professionalName: record.professionalName,
                    departmentName: record.departmentName,
                    departmentHidden,
                },
                clinicDisplayName: session.clinicDisplayName,
                clinicContactPhone: session.clinicContactPhone,
                timezone: session.businessHours.timezone,
            }),
            link_confirmacao: link,
        };
        let body = renderTemplate(variants[variantIndex], variables).trim();
        // Garantia extra: mesmo que o template editado tenha removido a variável, o link é incluído
        if (!body.includes(link)) {
            body = `${body}\n\n${link}`;
        }
        const message = composeMessage({ body, footerText: session.footerText });
        const now = this.now();
        const withinBusinessHours = isWithinBusinessHours(session.businessHours, now);
        const nextWindowStart = withinBusinessHours ? null : findNextWindowStart(session.businessHours, now);
        const waMeUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;

        return {
            patientId,
            recipientType: guardianRequired ? 'guardian' : 'patient',
            recipientName: guardianRequired ? patient.legalGuardianName?.trim() || patient.fullName : patient.fullName,
            normalizedPhone,
            message,
            link,
            waMeUrl,
            withinBusinessHours,
            nextWindowStartsAt: nextWindowStart,
            templateSlug: template?.slug ?? null,
        };
    }

    async preview(record: AppointmentConfirmationSource): Promise<{ preview: AppointmentWhatsappConfirmationPreview }> {
        const prepared = await this.prepare(record);
        return {
            preview: {
                appointmentId: record.id,
                patientName: record.patientName,
                recipientName: prepared.recipientName,
                recipientType: prepared.recipientType,
                phoneLast4: getPhoneLast4(prepared.normalizedPhone),
                message: prepared.message,
                link: prepared.link,
                waMeUrl: prepared.waMeUrl,
                withinBusinessHours: prepared.withinBusinessHours,
                nextWindowStartsAt: prepared.nextWindowStartsAt ? prepared.nextWindowStartsAt.toISOString() : null,
                expiresAt: record.startsAt.toISOString(),
                templateSlug: prepared.templateSlug,
            },
        };
    }

    /**
     * Envio manual pelo botão "Confirmar por WhatsApp". Continua livre para reenvios (sujeito apenas
     * ao cooldown), mas registra uma solicitação de confirmação que impede o envio automático posterior
     * para o mesmo agendamento e horário.
     */
    async send(record: AppointmentConfirmationSource, actorId: string): Promise<AppointmentWhatsappConfirmationSendResult> {
        const prepared = await this.prepare(record);
        const now = this.now();
        const startsAtEpoch = Math.floor(record.startsAt.getTime() / 1000);
        const cooldownKey = `wa:confirm-cooldown:${record.id}:${startsAtEpoch}`;
        let cooldownAcquired = true;
        try {
            const setResult = await redisClient.set(cooldownKey, '1', 'EX', 300, 'NX');
            cooldownAcquired = setResult === 'OK';
        } catch {
            // Fail-open caso o Redis esteja temporariamente indisponível
        }
        if (!cooldownAcquired) {
            throw new AppError(
                'Uma confirmação para este agendamento já foi enviada recentemente. Aguarde alguns minutos antes de reenviar.',
                429,
                'WHATSAPP_CONFIRMATION_COOLDOWN',
            );
        }
        const nonce = crypto.randomUUID().slice(0, 8);
        // Chave no formato `alert:<nonce>:<appointmentId>:<startsAtEpoch>`:
        // é única por envio (permite reenviar), o worker revalida consulta/horário e remarcar invalida o envio.
        const idempotencyKey = `alert:confirm-${nonce}:${record.id}:${startsAtEpoch}`;
        const encryptedPayload = encryptWhatsappPayload({ phone: prepared.normalizedPhone, text: prepared.message });

        const created = await this.deps.outboxRepository.enqueue({
            patientId: prepared.patientId,
            appointmentId: record.id,
            templateId: null,
            category: 'alert',
            priority: 1,
            idempotencyKey,
            recipientType: 'patient',
            encryptedPayload,
            scheduledFor: now,
            expiresAt: record.startsAt,
            maxAttempts: 3,
            createdById: actorId,
        });
        if (!created) {
            throw new AppError('Não foi possível enfileirar a solicitação de confirmação.', 500);
        }
        // O envio manual já atende a solicitação de confirmação: evita que uma confirmação
        // automática que já estava pendente para o mesmo horário seja enviada depois.
        await this.deps.outboxRepository.cancelPendingConfirmationRequests(record.id, startsAtEpoch, created.id);

        await this.auditLogger.recordBestEffort({
            actorId,
            action: AUDIT_ACTIONS.APPOINTMENT_WHATSAPP_CONFIRMATION_SENT,
            entityType: 'appointment',
            entityId: record.id,
            subjectId: prepared.patientId,
            metadata: {
                recipientType: prepared.recipientType,
                expiresAt: record.startsAt.toISOString(),
                templateSlug: prepared.templateSlug,
            },
        });

        return {
            message: {
                id: created.id,
                status: created.status,
                scheduledFor: created.scheduledFor.toISOString(),
                link: prepared.link,
                expiresAt: record.startsAt.toISOString(),
            },
        };
    }

    /**
     * Usado pela automação "Confirmação de consulta": enfileira a solicitação com link assinado
     * respeitando a antecedência configurada na regra. Retorna null quando já existe solicitação de
     * confirmação (manual ou automática) para o mesmo agendamento e horário.
     */
    async enqueueAutomated(
        source: AppointmentConfirmationSource,
        options: { ruleId: string; template: WhatsappTemplate; scheduledFor: Date; expiresAt: Date },
    ): Promise<{ id: string } | null> {
        const startsAtEpoch = Math.floor(source.startsAt.getTime() / 1000);
        if (await this.deps.outboxRepository.hasConfirmationRequest(source.id, startsAtEpoch)) {
            return null;
        }
        const prepared = await this.prepare(source, options.template);
        // Formato reconhecido pelo worker/agendador: alert:confirm-<ruleId>:<appointmentId>:<startsAtEpoch>
        const idempotencyKey = `alert:confirm-${options.ruleId}:${source.id}:${startsAtEpoch}`;
        const encryptedPayload = encryptWhatsappPayload({ phone: prepared.normalizedPhone, text: prepared.message });
        const created = await this.deps.outboxRepository.enqueue({
            patientId: prepared.patientId,
            appointmentId: source.id,
            templateId: null,
            category: 'alert',
            priority: 1,
            idempotencyKey,
            recipientType: 'patient',
            encryptedPayload,
            scheduledFor: options.scheduledFor,
            expiresAt: options.expiresAt,
            maxAttempts: 3,
            createdById: null,
        });
        return created ? { id: created.id } : null;
    }
}

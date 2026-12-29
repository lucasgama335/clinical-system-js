import { logger } from '@/common/utils/logger';
import type { WhatsappBusinessHours } from '@/database/schemas/whatsapp.schema';
import * as Sentry from '@sentry/node';
import { adjustToBusinessHoursBefore, findNextWindowStart, getZonedParts, isWithinBusinessHours, zonedDateTimeToUtc } from '../domain/business-hours';
import { buildReminderIdempotencyKey, isAppointmentAlertStillValid, isMinorBirthDate, REMINDER_EXPIRES_BEFORE_MINUTES } from '../domain/appointment-reminder';
import { normalizeBrazilianPhone } from '../domain/phone';
import type { AppointmentConfirmationSource, WhatsappAppointmentConfirmationService } from '../services/whatsapp-appointment-confirmation.service';
import type { IWhatsappAutomationRepository, WhatsappBirthdayCandidate, WhatsappReminderCandidate } from '../repositories/whatsapp-automation.repository';
import type { IWhatsappAutomationRulesRepository, WhatsappAutomationRule } from '../repositories/whatsapp-automation-rules.repository';
import type { IWhatsappOutboxRepository } from '../repositories/whatsapp-outbox.repository';
import type { IWhatsappSessionsRepository } from '../repositories/whatsapp-sessions.repository';
import type { IWhatsappTemplatesRepository, WhatsappTemplate } from '../repositories/whatsapp-templates.repository';
import type { WhatsappEmailFallbackService } from '../services/whatsapp-email-fallback.service';

// Ciclo de 1 minuto: aviso de agendamento sai logo após a criação da consulta e as demais regras
// entram na janela programada sem atraso perceptível.
const DEFAULT_INTERVAL_MS = 60_000;
const INITIAL_DELAY_MS = 5_000;
const ENQUEUE_LOOKAHEAD_MS = 48 * 60 * 60_000;
const ENQUEUE_PAST_TOLERANCE_MS = 5 * 60_000;
/** Aviso de agendamento: considera consultas criadas nas últimas 24h e ainda futuras. */
const NOTICE_LOOKBACK_MS = 24 * 60 * 60_000;
/** Avaliação pós-consulta: considera atendimentos cuja antecedência (completed_at + offset) venceu nas últimas 24h. */
const REVIEW_LOOKBACK_MS = 24 * 60 * 60_000;
/** Máximo de 1 pedido de avaliação por paciente a cada 90 dias. */
const REVIEW_FATIGUE_DAYS = 90;
/** Lembretes/recomendações pendentes há mais que isso com a sessão indisponível caem para e-mail. */
const STALE_PENDING_FALLBACK_MINUTES = 20;
const STALE_PENDING_FALLBACK_BATCH = 50;
const BIRTHDAY_CHECK_INTERVAL_MS = 15 * 60_000;

export interface WhatsappAutomationSchedulerDeps {
    rulesRepository: IWhatsappAutomationRulesRepository;
    templatesRepository: IWhatsappTemplatesRepository;
    outboxRepository: IWhatsappOutboxRepository;
    automationRepository: IWhatsappAutomationRepository;
    sessionsRepository: IWhatsappSessionsRepository;
    appointmentConfirmationService?: WhatsappAppointmentConfirmationService;
    emailFallbackService?: WhatsappEmailFallbackService;
    intervalMs?: number;
    initialDelayMs?: number;
    now?: () => Date;
}

export interface WhatsappAutomationSchedulerCycleResult {
    remindersCreated: number;
    recommendationsCreated: number;
    cancelled: number;
}

export interface WhatsappAutomationSchedulerHandle {
    stop(): Promise<void>;
    runOnce(): Promise<WhatsappAutomationSchedulerCycleResult>;
}

type PatientEligibilityFields = Pick<
    WhatsappReminderCandidate,
    'patientId' | 'patientPhone' | 'patientIsIncapable' | 'patientBirthDate' | 'patientLegalGuardianPhone' | 'whatsappOptIn' | 'whatsappOptOutAt' | 'whatsappInvalidNumberAt'
>;

function addDaysToIsoDate(dateIso: string, days: number): string {
    const [year, month, day] = dateIso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function isBusinessDay(businessHours: WhatsappBusinessHours, dateIso: string): boolean {
    if (businessHours.holidays.includes(dateIso)) {
        return false;
    }
    const timezone = businessHours.timezone || 'America/Sao_Paulo';
    const weekday = getZonedParts(zonedDateTimeToUtc(dateIso, 12 * 60, timezone), timezone).weekday;
    return (businessHours.weekly[String(weekday)] ?? []).length > 0;
}

/**
 * Datas-alvo de aniversário que devem ser processadas hoje: o próprio dia (se for dia útil)
 * e dias futuros sem janela de envio (fim de semana/feriado) cujo último dia útil é hoje.
 * Assim um aniversário no domingo é enviado no sábado anterior, dentro da janela permitida.
 */
function resolveBirthdayTargetDates(businessHours: WhatsappBusinessHours, todayIso: string): string[] {
    if (!isBusinessDay(businessHours, todayIso)) {
        return [];
    }
    const targetDates = [todayIso];
    for (let futureOffset = 1; futureOffset <= 7; futureOffset += 1) {
        const futureIso = addDaysToIsoDate(todayIso, futureOffset);
        if (isBusinessDay(businessHours, futureIso)) {
            continue;
        }
        let previousIso = addDaysToIsoDate(futureIso, -1);
        while (previousIso >= todayIso && !isBusinessDay(businessHours, previousIso)) {
            previousIso = addDaysToIsoDate(previousIso, -1);
        }
        if (previousIso === todayIso) {
            targetDates.push(futureIso);
        }
    }
    return targetDates;
}

function resolveRecipientPhone(candidate: PatientEligibilityFields, now: Date): string | null {
    const guardianRequired = candidate.patientIsIncapable === true || isMinorBirthDate(candidate.patientBirthDate, now);
    const phone = guardianRequired ? candidate.patientLegalGuardianPhone : candidate.patientPhone;
    return normalizeBrazilianPhone(phone);
}

function isBaseEligible(candidate: PatientEligibilityFields | WhatsappBirthdayCandidate, now: Date): boolean {
    if (!candidate.patientId) {
        return false;
    }
    if (candidate.whatsappOptIn !== true || candidate.whatsappOptOutAt !== null || candidate.whatsappInvalidNumberAt !== null) {
        return false;
    }
    return resolveRecipientPhone(candidate, now) !== null;
}

function matchesRuleFilters(rule: WhatsappAutomationRule, candidate: WhatsappReminderCandidate): boolean {
    if (rule.departmentIds && rule.departmentIds.length > 0) {
        if (!candidate.departmentId || !rule.departmentIds.includes(candidate.departmentId)) {
            return false;
        }
    }
    if (rule.professionalIds && rule.professionalIds.length > 0) {
        if (!candidate.professionalId || !rule.professionalIds.includes(candidate.professionalId)) {
            return false;
        }
    }
    if (rule.appointmentTypes && rule.appointmentTypes.length > 0) {
        if (!rule.appointmentTypes.includes(candidate.appointmentType)) {
            return false;
        }
    }
    return true;
}

function isInSessionUnavailableState(session: { desiredState: string; pausedAt: Date | null; status: string }): boolean {
    return session.desiredState !== 'running' || session.pausedAt !== null || session.status !== 'ready';
}

function warnInvalidTemplate(rule: WhatsappAutomationRule, expectedCategory: 'alert' | 'recommendation'): boolean {
    logger.warn(
        { ruleId: rule.id, trigger: rule.trigger, templateId: rule.templateId },
        `[WhatsappAutomationScheduler] Regra ignorada: template ausente, inativo ou de categoria incompatível (esperado: ${expectedCategory}).`,
    );
    return false;
}

async function runSchedulerCycle(
    deps: WhatsappAutomationSchedulerDeps,
    options?: { skipBirthdayScan?: boolean },
): Promise<WhatsappAutomationSchedulerCycleResult> {
    const now = deps.now ? deps.now() : new Date();
    const session = await deps.sessionsRepository.getOrCreateDefault();
    const businessHours = session.businessHours;
    const timezone = businessHours.timezone || 'America/Sao_Paulo';
    let cancelled = 0;
    let remindersCreated = 0;
    let recommendationsCreated = 0;

    // 0) Pacientes com novo agendamento ativo voltam a ser elegíveis para chamadas de retorno
    await deps.automationRepository.resetIgnoredRecallsForScheduledPatients(now);

    // 1) Reconciliação: cancelar pendências de consultas canceladas/remarcadas/excluídas ou que
    // deixaram de fazer sentido para a situação atual (ex.: lembrete após voltar para Agendado,
    // pedido de confirmação após a consulta já estar Confirmada).
    const pending = await deps.automationRepository.findPendingAppointmentMessages();
    if (pending.length > 0) {
        const uniqueAppointmentIds = [...new Set(pending.map((row) => row.appointmentId))];
        const contextsById = deps.automationRepository.findAppointmentContextsByIds
            ? await deps.automationRepository.findAppointmentContextsByIds(uniqueAppointmentIds)
            : null;
        for (const row of pending) {
            const appointment = contextsById
                ? (contextsById.get(row.appointmentId) ?? null)
                : await deps.automationRepository.findAppointmentContextById(row.appointmentId);
            if (row.category === 'alert') {
                const valid = isAppointmentAlertStillValid(
                    appointment ? { appointmentStatus: appointment.appointmentStatus, startsAt: appointment.startsAt } : null,
                    row.idempotencyKey,
                );
                if (!valid) {
                    if (await deps.outboxRepository.cancelPending(row.id)) {
                        cancelled += 1;
                    }
                }
            } else if (row.category === 'recommendation') {
                if (!appointment || appointment.appointmentStatus !== 'completed') {
                    if (await deps.outboxRepository.cancelPending(row.id)) {
                        cancelled += 1;
                    }
                }
            }
        }
    }

    const templatesById = new Map<string, WhatsappTemplate>();
    for (const template of await deps.templatesRepository.findAll()) {
        templatesById.set(template.id, template);
    }

    // 2) Aviso de agendamento (assim que a consulta é criada)
    for (const rule of await deps.rulesRepository.findActiveByTrigger('appointment_created')) {
        const template = templatesById.get(rule.templateId);
        if (!template || !template.isActive || template.category !== 'alert') {
            warnInvalidTemplate(rule, 'alert');
            continue;
        }
        const candidates = await deps.automationRepository.findCreatedCandidates({
            createdAtFrom: new Date(now.getTime() - NOTICE_LOOKBACK_MS),
            createdAtTo: now,
            startsAtAfter: now,
        });
        for (const candidate of candidates) {
            if (!matchesRuleFilters(rule, candidate) || !isBaseEligible(candidate, now)) {
                continue;
            }
            const startsAtEpoch = Math.floor(candidate.startsAt.getTime() / 1000);
            const created = await deps.outboxRepository.enqueue({
                patientId: candidate.patientId,
                appointmentId: candidate.appointmentId,
                automationRuleId: rule.id,
                templateId: template.id,
                category: 'alert',
                priority: 1,
                idempotencyKey: `alert:notice-${rule.id}:${candidate.appointmentId}:${startsAtEpoch}`,
                scheduledFor: now,
                expiresAt: candidate.startsAt,
                maxAttempts: 3,
            });
            if (created) {
                remindersCreated += 1;
            }
        }
    }

    // 3) Confirmação de consulta com link (X antes; padrão 1 dia antes)
    for (const rule of await deps.rulesRepository.findActiveByTrigger('appointment_confirmation_before')) {
        const template = templatesById.get(rule.templateId);
        if (!template || !template.isActive || template.category !== 'alert') {
            warnInvalidTemplate(rule, 'alert');
            continue;
        }
        if (!deps.appointmentConfirmationService || rule.offsetMinutes <= 0) {
            continue;
        }
        const offsetMs = rule.offsetMinutes * 60_000;
        const candidates = await deps.automationRepository.findReminderCandidates({
            startsAtFrom: new Date(now.getTime() + offsetMs - ENQUEUE_PAST_TOLERANCE_MS),
            startsAtTo: new Date(now.getTime() + offsetMs + ENQUEUE_LOOKAHEAD_MS),
            statuses: ['scheduled', 'rescheduled'],
        });
        for (const candidate of candidates) {
            if (!matchesRuleFilters(rule, candidate) || !isBaseEligible(candidate, now) || !candidate.patientId) {
                continue;
            }
            const target = new Date(candidate.startsAt.getTime() - offsetMs);
            const scheduledFor = adjustToBusinessHoursBefore(businessHours, target);
            const expiresAt = candidate.startsAt;
            if (!scheduledFor || scheduledFor.getTime() <= now.getTime() || expiresAt.getTime() <= now.getTime() || scheduledFor.getTime() >= expiresAt.getTime()) {
                continue;
            }
            try {
                const created = await deps.appointmentConfirmationService.enqueueAutomated(
                    {
                        id: candidate.appointmentId,
                        patientId: candidate.patientId,
                        patientName: candidate.patientFullName ?? '',
                        professionalName: candidate.professionalName,
                        departmentId: candidate.departmentId,
                        departmentName: candidate.departmentName,
                        status: candidate.appointmentStatus as AppointmentConfirmationSource['status'],
                        startsAt: candidate.startsAt,
                    },
                    { ruleId: rule.id, template, scheduledFor, expiresAt },
                );
                if (created) {
                    remindersCreated += 1;
                }
            } catch (error) {
                logger.debug({ err: error, ruleId: rule.id, appointmentId: candidate.appointmentId }, '[WhatsappAutomationScheduler] Confirmação automática não enfileirada.');
            }
        }
    }

    // 4) Lembrete de consulta (somente consultas já confirmadas; padrão 3 horas antes)
    for (const rule of await deps.rulesRepository.findActiveByTrigger('appointment_reminder_before')) {
        const template = templatesById.get(rule.templateId);
        if (!template || !template.isActive || template.category !== 'alert') {
            warnInvalidTemplate(rule, 'alert');
            continue;
        }
        if (rule.offsetMinutes <= 0) {
            continue;
        }
        const offsetMs = rule.offsetMinutes * 60_000;
        const candidates = await deps.automationRepository.findReminderCandidates({
            startsAtFrom: new Date(now.getTime() + offsetMs - ENQUEUE_PAST_TOLERANCE_MS),
            startsAtTo: new Date(now.getTime() + offsetMs + ENQUEUE_LOOKAHEAD_MS),
            statuses: ['confirmed'],
        });
        for (const candidate of candidates) {
            if (!matchesRuleFilters(rule, candidate) || !isBaseEligible(candidate, now)) {
                continue;
            }
            const target = new Date(candidate.startsAt.getTime() - offsetMs);
            const scheduledFor = adjustToBusinessHoursBefore(businessHours, target);
            const expiresAt = new Date(candidate.startsAt.getTime() - REMINDER_EXPIRES_BEFORE_MINUTES * 60_000);
            if (!scheduledFor || scheduledFor.getTime() <= now.getTime() || expiresAt.getTime() <= now.getTime() || scheduledFor.getTime() >= expiresAt.getTime()) {
                continue;
            }
            const created = await deps.outboxRepository.enqueue({
                patientId: candidate.patientId,
                appointmentId: candidate.appointmentId,
                automationRuleId: rule.id,
                templateId: template.id,
                category: 'alert',
                priority: 1,
                idempotencyKey: buildReminderIdempotencyKey(rule.id, candidate.appointmentId, candidate.startsAt),
                scheduledFor,
                expiresAt,
                maxAttempts: 3,
            });
            if (created) {
                remindersCreated += 1;
            }
        }
    }

    // 5) Aniversário do paciente (no dia ou N dias antes, configurável por regra)
    const todayParts = getZonedParts(now, timezone);
    const endOfToday = zonedDateTimeToUtc(todayParts.dateIso, 24 * 60 - 1, timezone);
    const birthdayTargetDates = !options?.skipBirthdayScan && endOfToday.getTime() > now.getTime() ? resolveBirthdayTargetDates(businessHours, todayParts.dateIso) : [];
    if (birthdayTargetDates.length > 0) {
        for (const rule of await deps.rulesRepository.findActiveByTrigger('patient_birthday')) {
            const template = templatesById.get(rule.templateId);
            if (!template || !template.isActive || template.category !== 'recommendation') {
                warnInvalidTemplate(rule, 'recommendation');
                continue;
            }
            const offsetDays = Math.max(0, Math.round(rule.offsetMinutes / 1440));
            for (const targetDateIso of birthdayTargetDates) {
                // Data de nascimento (mês/dia) cujo envio deve ocorrer na data-alvo (aniversário - N dias)
                const targetBirthdayIso = addDaysToIsoDate(targetDateIso, offsetDays);
                const [, targetMonth, targetDay] = targetBirthdayIso.split('-').map(Number);
                const candidates = await deps.automationRepository.findBirthdayCandidates({ month: targetMonth, day: targetDay });
                for (const candidate of candidates) {
                    if (!isBaseEligible(candidate, now)) {
                        continue;
                    }
                    const created = await deps.outboxRepository.enqueue({
                        patientId: candidate.patientId,
                        appointmentId: null,
                        automationRuleId: rule.id,
                        templateId: template.id,
                        category: 'recommendation',
                        priority: 2,
                        idempotencyKey: `birthday:${rule.id}:${candidate.patientId}:${targetDateIso}`,
                        scheduledFor: now,
                        expiresAt: endOfToday,
                        maxAttempts: 3,
                    });
                    if (created) {
                        recommendationsCreated += 1;
                    }
                }
            }
        }
    }

    // 6) Avaliação pós-consulta (após atendimento concluído; máximo 1 pedido por paciente a cada 90 dias)
    const reviewRules = await deps.rulesRepository.findActiveByTrigger('appointment_completed_after');
    const googleReviewUrl = session.googleReviewUrl?.trim() || '';
    for (const rule of reviewRules) {
        const template = templatesById.get(rule.templateId);
        if (!template || !template.isActive || template.category !== 'recommendation') {
            warnInvalidTemplate(rule, 'recommendation');
            continue;
        }
        if (!googleReviewUrl || rule.offsetMinutes <= 0) {
            // Sem link de avaliação configurado (WhatsApp → Conexão) não há como pedir avaliação
            continue;
        }
        const offsetMs = rule.offsetMinutes * 60_000;
        const completedAtFrom = new Date(now.getTime() - offsetMs - REVIEW_LOOKBACK_MS);
        const completedAtTo = new Date(now.getTime() - offsetMs);
        if (completedAtFrom.getTime() > completedAtTo.getTime()) {
            continue;
        }
        const candidates = await deps.automationRepository.findRecommendationCandidates({ completedAtFrom, completedAtTo });
        const intoBusinessHours = isWithinBusinessHours(businessHours, now);
        const nextWindow = intoBusinessHours ? now : findNextWindowStart(businessHours, now);
        if (!nextWindow) {
            continue;
        }
        const cooldownMs = REVIEW_FATIGUE_DAYS * 86_400_000;
        const enqueuedPatientsThisCycle = new Set<string>();
        // Também bloqueia pacientes com pedido de avaliação pendente ou enviado nos últimos 90 dias
        const patientsWithOpenOrSentReviews = await deps.outboxRepository.findPatientIdsWithOpenOrSentReviewRequests(new Date(now.getTime() - cooldownMs));
        for (const candidate of candidates) {
            if (!matchesRuleFilters(rule, candidate) || !isBaseEligible(candidate, now) || !candidate.patientId) {
                continue;
            }
            if (enqueuedPatientsThisCycle.has(candidate.patientId) || patientsWithOpenOrSentReviews.has(candidate.patientId)) {
                continue;
            }
            if (candidate.whatsappLastReviewRequestAt && now.getTime() - candidate.whatsappLastReviewRequestAt.getTime() < cooldownMs) {
                continue;
            }
            const created = await deps.outboxRepository.enqueue({
                patientId: candidate.patientId,
                appointmentId: candidate.appointmentId,
                automationRuleId: rule.id,
                templateId: template.id,
                category: 'recommendation',
                priority: 2,
                idempotencyKey: `review:${rule.id}:${candidate.appointmentId}`,
                scheduledFor: nextWindow,
                expiresAt: null,
                maxAttempts: 3,
            });
            if (created) {
                recommendationsCreated += 1;
                enqueuedPatientsThisCycle.add(candidate.patientId);
            }
        }
    }

    // 7) Watchdog de fallback: com a sessão indisponível, itens vencidos há mais de 20 min caem para e-mail
    if (deps.emailFallbackService && isInSessionUnavailableState(session)) {
        const staleCutoff = new Date(now.getTime() - STALE_PENDING_FALLBACK_MINUTES * 60_000);
        const stalePending = await deps.outboxRepository.findStalePending(staleCutoff, STALE_PENDING_FALLBACK_BATCH);
        for (const job of stalePending) {
            if (job.category === 'alert' && job.expiresAt && job.expiresAt.getTime() <= now.getTime()) {
                continue;
            }
            const fallbackEnqueued = await deps.emailFallbackService.tryEnqueueFallback({ job, session, reason: 'session_unavailable' });
            if (fallbackEnqueued && (await deps.outboxRepository.cancelPending(job.id))) {
                cancelled += 1;
            }
        }
    }

    return { remindersCreated, recommendationsCreated, cancelled };
}

/**
 * Job de automação executado dentro do worker (que já possui advisory lock de instância única).
 * A cada ciclo: cancela pendências inválidas, enfileira as automações padrão (aviso, confirmação,
 * lembrete de consulta confirmada, aniversário e avaliação pós-consulta) respeitando janela de envio,
 * antecedência, filtros e elegibilidade, e aciona o fallback por e-mail quando a sessão está indisponível.
 */
export function startWhatsappAutomationScheduler(deps: WhatsappAutomationSchedulerDeps): WhatsappAutomationSchedulerHandle {
    const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
    const initialDelayMs = deps.initialDelayMs ?? INITIAL_DELAY_MS;

    let stopped = false;
    let timer: NodeJS.Timeout | null = null;
    let activeRun: Promise<WhatsappAutomationSchedulerCycleResult> | null = null;
    let lastErrorReportedAt = 0;
    let lastBirthdayScanAt = 0;
    let lastBirthdayScanDateIso: string | null = null;

    const runOnce = async (): Promise<WhatsappAutomationSchedulerCycleResult> => {
        if (activeRun) {
            return activeRun;
        }
        const run = (async () => {
            try {
                const cycleNow = deps.now ? deps.now() : new Date();
                const currentDateIso = cycleNow.toISOString().slice(0, 10);
                const shouldScanBirthdays =
                    lastBirthdayScanDateIso !== currentDateIso || cycleNow.getTime() - lastBirthdayScanAt >= BIRTHDAY_CHECK_INTERVAL_MS;
                const result = await runSchedulerCycle(deps, { skipBirthdayScan: !shouldScanBirthdays });
                if (shouldScanBirthdays) {
                    lastBirthdayScanAt = cycleNow.getTime();
                    lastBirthdayScanDateIso = currentDateIso;
                }
                if (result.remindersCreated > 0 || result.recommendationsCreated > 0 || result.cancelled > 0) {
                    logger.info(result, '[WhatsappAutomationScheduler] Ciclo concluído.');
                }
                return result;
            } catch (error) {
                logger.error({ err: error }, '[WhatsappAutomationScheduler] Falha ao executar ciclo de automação.');
                const now = Date.now();
                if (now - lastErrorReportedAt > 60_000) {
                    lastErrorReportedAt = now;
                    Sentry.captureException(error, { tags: { component: 'whatsapp-automation-scheduler' } });
                }
                return { remindersCreated: 0, recommendationsCreated: 0, cancelled: 0 };
            }
        })();
        activeRun = run;
        try {
            return await run;
        } finally {
            activeRun = null;
        }
    };

    const scheduleNext = (delayMs: number) => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            void tick();
        }, delayMs);
        timer.unref?.();
    };

    const tick = async () => {
        if (stopped) return;
        await runOnce();
        if (!stopped) {
            scheduleNext(intervalMs);
        }
    };

    scheduleNext(initialDelayMs);

    return {
        runOnce,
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
    };
}

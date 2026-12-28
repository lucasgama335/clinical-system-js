import type { AppointmentContext } from '../repositories/whatsapp-automation.repository';

export const ACTIVE_APPOINTMENT_STATUSES = ['scheduled', 'rescheduled', 'confirmed'] as const;

export const REMINDER_EXPIRES_BEFORE_MINUTES = 30;
export const REMINDER_FATIGUE_DAYS = { recall: 45, recommendation: 14 } as const;
export const MAX_CONSECUTIVE_IGNORED_RECALLS = 2;

export function buildReminderIdempotencyKey(ruleId: string, appointmentId: string, startsAt: Date): string {
    return `alert:${ruleId}:${appointmentId}:${Math.floor(startsAt.getTime() / 1000)}`;
}

/** Extrai o epoch (segundos) de `starts_at` embutido na chave de idempotência do lembrete. */
export function parseReminderStartsAtEpoch(idempotencyKey: string | null | undefined): number | null {
    if (!idempotencyKey) {
        return null;
    }
    const parts = idempotencyKey.split(':');
    if (parts.length !== 4 || parts[0] !== 'alert') {
        return null;
    }
    const epoch = Number(parts[3]);
    return Number.isInteger(epoch) && epoch > 0 ? epoch : null;
}

export function isActiveAppointmentStatus(status: string): boolean {
    return (ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(status);
}

/**
 * O lembrete ainda corresponde ao estado atual da consulta?
 * Exige consulta ativa e o mesmo `starts_at` usado quando o lembrete foi enfileirado (remarcação invalida o antigo).
 */
export function isReminderStillValid(appointment: Pick<AppointmentContext, 'appointmentStatus' | 'startsAt'> | null, idempotencyKey: string | null | undefined): boolean {
    if (!appointment || !isActiveAppointmentStatus(appointment.appointmentStatus)) {
        return false;
    }
    const expectedEpoch = parseReminderStartsAtEpoch(idempotencyKey);
    if (expectedEpoch === null) {
        return false;
    }
    return Math.floor(appointment.startsAt.getTime() / 1000) === expectedEpoch;
}

export type AppointmentAlertKind = 'confirmation' | 'notice' | 'reminder';

export function getAppointmentAlertKind(idempotencyKey: string | null | undefined): AppointmentAlertKind {
    if (idempotencyKey?.startsWith('alert:confirm-')) {
        return 'confirmation';
    }
    if (idempotencyKey?.startsWith('alert:notice-')) {
        return 'notice';
    }
    return 'reminder';
}

/**
 * Valida se uma mensagem automática de consulta (aviso, confirmação ou lembrete) ainda faz sentido
 * para o estado atual do agendamento. Avisos valem para qualquer situação ativa; pedidos de
 * confirmação só valem para Agendado/Remarcado; lembretes só valem para Confirmado.
 */
export function isAppointmentAlertStillValid(
    appointment: Pick<AppointmentContext, 'appointmentStatus' | 'startsAt'> | null,
    idempotencyKey: string | null | undefined,
): boolean {
    if (!appointment || !isReminderStillValid(appointment, idempotencyKey)) {
        return false;
    }
    const kind = getAppointmentAlertKind(idempotencyKey);
    if (kind === 'confirmation') {
        return appointment.appointmentStatus === 'scheduled' || appointment.appointmentStatus === 'rescheduled';
    }
    if (kind === 'reminder') {
        return appointment.appointmentStatus === 'confirmed';
    }
    return true;
}

export function isMinorBirthDate(birthDate: string | null | undefined, now: Date = new Date()): boolean {
    if (!birthDate) {
        return false;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
    if (!match) {
        return false;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-').map(Number);
    let age = today[0] - year;
    if (today[1] < month || (today[1] === month && today[2] < day)) {
        age -= 1;
    }
    return age < 18;
}

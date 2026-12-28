import { describe, expect, it } from 'vitest';
import {
    buildReminderIdempotencyKey,
    getAppointmentAlertKind,
    isAppointmentAlertStillValid,
    parseReminderStartsAtEpoch,
} from '../domain/appointment-reminder';

const STARTS_AT = new Date('2026-12-30T15:00:00.000Z');
const STARTS_AT_EPOCH = Math.floor(STARTS_AT.getTime() / 1000);

function appointment(appointmentStatus: string, startsAt: Date = STARTS_AT) {
    return { appointmentStatus, startsAt };
}

describe('[UNIT TEST]: Domínio de lembretes do WhatsApp', () => {
    it('identifica o tipo de alerta pela chave de idempotência', () => {
        expect(getAppointmentAlertKind(`alert:confirm-rule-1:appt-1:${STARTS_AT_EPOCH}`)).toBe('confirmation');
        expect(getAppointmentAlertKind(`alert:notice-rule-1:appt-1:${STARTS_AT_EPOCH}`)).toBe('notice');
        expect(getAppointmentAlertKind(buildReminderIdempotencyKey('rule-1', 'appt-1', STARTS_AT))).toBe('reminder');
        expect(getAppointmentAlertKind(null)).toBe('reminder');
    });

    it('mantém o lembrete válido apenas enquanto a consulta está Confirmada', () => {
        const key = buildReminderIdempotencyKey('rule-1', 'appt-1', STARTS_AT);

        expect(isAppointmentAlertStillValid(appointment('confirmed'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('scheduled'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('rescheduled'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('cancelled'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('completed'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('no_show'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('waitlist'), key)).toBe(false);
    });

    it('invalida lembrete, aviso e confirmação quando o horário de início mudou', () => {
        const later = new Date(STARTS_AT.getTime() + 60_000);
        const reminderKey = buildReminderIdempotencyKey('rule-1', 'appt-1', STARTS_AT);
        const confirmationKey = `alert:confirm-rule-1:appt-1:${STARTS_AT_EPOCH}`;
        const noticeKey = `alert:notice-rule-1:appt-1:${STARTS_AT_EPOCH}`;

        expect(isAppointmentAlertStillValid(appointment('confirmed', later), reminderKey)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('scheduled', later), confirmationKey)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('scheduled', later), noticeKey)).toBe(false);
    });

    it('mantém a confirmação válida apenas para Agendado/Remarcado', () => {
        const key = `alert:confirm-rule-1:appt-1:${STARTS_AT_EPOCH}`;

        expect(isAppointmentAlertStillValid(appointment('scheduled'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('rescheduled'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('confirmed'), key)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('cancelled'), key)).toBe(false);
    });

    it('mantém o aviso de agendamento válido em qualquer situação ativa', () => {
        const key = `alert:notice-rule-1:appt-1:${STARTS_AT_EPOCH}`;

        expect(isAppointmentAlertStillValid(appointment('scheduled'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('rescheduled'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('confirmed'), key)).toBe(true);
        expect(isAppointmentAlertStillValid(appointment('cancelled'), key)).toBe(false);
    });

    it('considera inválido quando o agendamento não existe ou a chave não tem epoch', () => {
        expect(isAppointmentAlertStillValid(null, `alert:confirm-rule-1:appt-1:${STARTS_AT_EPOCH}`)).toBe(false);
        expect(isAppointmentAlertStillValid(appointment('confirmed'), 'alert:sem-epoch')).toBe(false);
        expect(parseReminderStartsAtEpoch(`alert:confirm-rule-1:appt-1:${STARTS_AT_EPOCH}`)).toBe(STARTS_AT_EPOCH);
    });
});

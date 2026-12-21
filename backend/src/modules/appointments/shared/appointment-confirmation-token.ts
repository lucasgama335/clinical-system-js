import crypto from 'node:crypto';

const TOKEN_VERSION = 'v1';
const PAYLOAD_REGEX = /^v1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,12})$/;

export interface AppointmentConfirmationTokenPayload {
    appointmentId: string;
    startsAtEpoch: number;
}

function signPayload(payload: string, secret: string): string {
    return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('base64url');
}

/**
 * Token sem estado para confirmação de consulta pelo paciente.
 * O payload assinado amarra o agendamento ao horário de início (`starts_at` em segundos):
 * remarcar a consulta invalida automaticamente links antigos. A expiração é o próprio início da consulta.
 */
export function createAppointmentConfirmationToken(input: { appointmentId: string; startsAt: Date; secret: string }): string {
    const payload = `${TOKEN_VERSION}.${input.appointmentId}.${Math.floor(input.startsAt.getTime() / 1000)}`;
    const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
    return `${encodedPayload}.${signPayload(payload, input.secret)}`;
}

export function verifyAppointmentConfirmationToken(token: string, secret: string): AppointmentConfirmationTokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) {
        return null;
    }
    const [encodedPayload, signature] = parts;
    if (!encodedPayload || !signature) {
        return null;
    }
    const payload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    // Garante que o payload decodificado é exatamente o que foi codificado (base64url canônico)
    if (Buffer.from(payload, 'utf8').toString('base64url') !== encodedPayload) {
        return null;
    }
    const match = PAYLOAD_REGEX.exec(payload);
    if (!match) {
        return null;
    }
    const expected = Buffer.from(signPayload(payload, secret), 'utf8');
    const actual = Buffer.from(signature, 'utf8');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
        return null;
    }
    const startsAtEpoch = Number(match[2]);
    if (!Number.isInteger(startsAtEpoch) || startsAtEpoch <= 0) {
        return null;
    }
    return { appointmentId: match[1], startsAtEpoch };
}

export function buildAppointmentConfirmationLink(token: string, frontendUrl: string): string {
    return `${frontendUrl.replace(/\/+$/, '')}/confirmar-consulta/${encodeURIComponent(token)}`;
}

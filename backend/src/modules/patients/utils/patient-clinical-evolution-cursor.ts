import z from 'zod';
import { PatientClinicalEvolutionCursor } from '../types/patient-clinical-evolutions.types';

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const MAX_CURSOR_LENGTH = 512;

const rawCursorPayloadSchema = z.object({
    o: z.string().trim().min(1).max(128),
    i: z.uuid(),
});

export function encodePatientClinicalEvolutionCursor(cursor: PatientClinicalEvolutionCursor): string {
    const payload = JSON.stringify({
        o: cursor.occurredAtRaw || cursor.occurredAt.toISOString(),
        i: cursor.id,
    });
    return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodePatientClinicalEvolutionCursor(raw: string): PatientClinicalEvolutionCursor | null {
    if (!raw || raw.length > MAX_CURSOR_LENGTH || !BASE64URL_REGEX.test(raw)) {
        return null;
    }
    try {
        const parsedJson: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        const validated = rawCursorPayloadSchema.safeParse(parsedJson);
        if (!validated.success) {
            return null;
        }
        const occurredAt = new Date(validated.data.o);
        if (Number.isNaN(occurredAt.getTime())) {
            return null;
        }
        return {
            occurredAt,
            occurredAtRaw: validated.data.o,
            id: validated.data.i,
        };
    } catch {
        return null;
    }
}

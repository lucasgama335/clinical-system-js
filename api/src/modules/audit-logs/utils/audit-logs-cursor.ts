import z from 'zod';

export interface AuditLogsCursor {
    createdAt: Date;
    createdAtRaw: string;
    id: string;
}

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const MAX_CURSOR_LENGTH = 512;

// Aceita ISO 8601 com offset ou formato textual do PostgreSQL `timestamptz` (com microssegundos)
const rawCursorPayloadSchema = z.object({
    c: z.string().trim().min(1).max(128),
    i: z.uuid(),
});

export function encodeAuditLogsCursor(cursor: AuditLogsCursor): string {
    const payload = JSON.stringify({
        c: cursor.createdAtRaw || cursor.createdAt.toISOString(),
        i: cursor.id,
    });
    return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeAuditLogsCursor(raw: string): AuditLogsCursor | null {
    if (!raw || raw.length > MAX_CURSOR_LENGTH || !BASE64URL_REGEX.test(raw)) {
        return null;
    }

    try {
        const parsedJson: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        const validated = rawCursorPayloadSchema.safeParse(parsedJson);
        if (!validated.success) {
            return null;
        }

        const createdAt = new Date(validated.data.c);
        if (Number.isNaN(createdAt.getTime())) {
            return null;
        }

        return {
            createdAt,
            createdAtRaw: validated.data.c,
            id: validated.data.i,
        };
    } catch {
        return null;
    }
}

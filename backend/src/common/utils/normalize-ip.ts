import { Request } from 'express';
import net from 'node:net';

const FALLBACK_IP = '0.0.0.0';

function stripPortAndBrackets(value: string): string {
    // IPv6 com colchetes e porta opcional: [::1]:12345 ou [2001:db8::1]
    if (value.startsWith('[')) {
        const closingIndex = value.indexOf(']');
        if (closingIndex !== -1) {
            return value.slice(1, closingIndex);
        }
    }

    // IPv4 com porta: 203.0.113.10:54321 (exatamente um ':' e sem formato IPv6)
    const firstColon = value.indexOf(':');
    if (firstColon !== -1 && value.indexOf(':', firstColon + 1) === -1) {
        return value.slice(0, firstColon);
    }

    return value;
}

/**
 * Normaliza e valida um endereço IP para persistência segura em colunas `inet` do PostgreSQL.
 * - Remove espaços, colchetes, porta anexa, zone ID IPv6 (%eth0) e prefixo IPv4-mapped (::ffff:).
 * - Valida estritamente com `net.isIP()` para evitar SQLSTATE 22P02.
 */
export function normalizeIpAddress(raw: unknown): string | null {
    if (typeof raw !== 'string') {
        return null;
    }

    let candidate = raw.trim();
    if (candidate.length === 0) {
        return null;
    }

    candidate = stripPortAndBrackets(candidate);

    // Remove scope/zone ID de IPv6 link-local (ex: fe80::1%eth0)
    const zoneIndex = candidate.indexOf('%');
    if (zoneIndex !== -1) {
        candidate = candidate.slice(0, zoneIndex);
    }

    // Converte IPv4 mapeado em IPv6 (ex: ::ffff:127.0.0.1 -> 127.0.0.1)
    if (candidate.toLowerCase().startsWith('::ffff:')) {
        const ipv4Part = candidate.slice(7);
        if (net.isIPv4(ipv4Part)) {
            candidate = ipv4Part;
        }
    }

    return net.isIP(candidate) !== 0 ? candidate : null;
}

export function resolveRequestIp(req: Pick<Request, 'ip' | 'socket'>): string | null {
    return normalizeIpAddress(req.ip) ?? normalizeIpAddress(req.socket?.remoteAddress);
}

export function resolveRequiredRequestIp(req: Pick<Request, 'ip' | 'socket'>): string {
    return resolveRequestIp(req) ?? FALLBACK_IP;
}

/**
 * Normalização de telefone brasileiro para o formato usado pelo WhatsApp: 55 + DDD + número (somente dígitos).
 * `patients.phone` é gravado com 10 ou 11 dígitos (DDD + número), podendo já vir com 55 quando informado com "+".
 */
export function normalizeBrazilianPhone(raw: string | null | undefined): string | null {
    if (!raw) {
        return null;
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) {
        return `55${digits}`;
    }
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        return digits;
    }
    return null;
}

export function getPhoneLast4(phone: string | null | undefined): string | null {
    if (!phone) {
        return null;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 4) {
        return null;
    }
    return digits.slice(-4);
}

export function toWhatsappJid(normalizedPhone: string): string {
    return `${normalizedPhone}@c.us`;
}

export function isSameBrazilianPhone(a: string | null | undefined, b: string | null | undefined): boolean {
    const normalizedA = normalizeBrazilianPhone(a);
    const normalizedB = normalizeBrazilianPhone(b);
    return normalizedA !== null && normalizedA === normalizedB;
}

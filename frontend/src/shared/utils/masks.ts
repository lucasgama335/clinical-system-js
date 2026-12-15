export type MaskType = 'cpf' | 'phone' | 'zipCode';

export function normalizeDigits(value: string): string {
    return value.replace(/\D/g, '');
}

export function formatCpfMask(value: string): string {
    const digits = normalizeDigits(value).slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/**
 * Exibe CPF já mascarado pelo backend (ex.: ***.982.247-**) sem corrompê-lo,
 * ou aplica a máscara completa quando recebe os 11 dígitos.
 */
export function formatCpfDisplay(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (trimmed.includes('*')) return trimmed;
    return formatCpfMask(trimmed);
}

/**
 * Valida CPF brasileiro usando os dígitos verificadores oficiais (módulo 11)
 * e rejeita sequências de 11 dígitos repetidos (ex.: 000.000.000-00).
 */
export function isValidCpf(value: string): boolean {
    const digits = normalizeDigits(value);
    if (digits.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(digits)) return false;

    let sum = 0;
    for (let i = 0; i < 9; i += 1) {
        sum += Number(digits[i]) * (10 - i);
    }
    let remainder = (sum * 10) % 11;
    const firstDigit = remainder === 10 ? 0 : remainder;
    if (firstDigit !== Number(digits[9])) return false;

    sum = 0;
    for (let i = 0; i < 10; i += 1) {
        sum += Number(digits[i]) * (11 - i);
    }
    remainder = (sum * 10) % 11;
    const secondDigit = remainder === 10 ? 0 : remainder;

    return secondDigit === Number(digits[10]);
}

export function formatPhoneMask(value: string): string {
    const digits = normalizeDigits(value).slice(0, 11);
    if (digits.length === 0) return '';
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) {
        return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatZipCodeMask(value: string): string {
    const digits = normalizeDigits(value).slice(0, 8);
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export const MASK_FORMATTERS: Record<MaskType, (value: string) => string> = {
    cpf: formatCpfMask,
    phone: formatPhoneMask,
    zipCode: formatZipCodeMask,
};

export function applyMask(value: string, type: MaskType): string {
    return MASK_FORMATTERS[type](value);
}

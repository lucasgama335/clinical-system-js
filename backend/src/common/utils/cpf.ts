/**
 * Remove qualquer caractere não numérico de uma string.
 */
export function normalizeDigits(value: string): string {
    return value.replace(/\D/g, '');
}

/**
 * Valida CPF brasileiro usando o algoritmo oficial dos dois dígitos verificadores (módulo 11)
 * e rejeita sequências de 11 dígitos idênticos (ex: 00000000000, 11111111111).
 */
export function isValidCpf(rawValue: string): boolean {
    const digits = normalizeDigits(rawValue);
    if (digits.length !== 11) {
        return false;
    }

    if (/^(\d)\1{10}$/.test(digits)) {
        return false;
    }

    let sum = 0;
    for (let i = 0; i < 9; i++) {
        sum += Number(digits[i]) * (10 - i);
    }
    let remainder = (sum * 10) % 11;
    const firstCheckDigit = remainder === 10 ? 0 : remainder;
    if (firstCheckDigit !== Number(digits[9])) {
        return false;
    }

    sum = 0;
    for (let i = 0; i < 10; i++) {
        sum += Number(digits[i]) * (11 - i);
    }
    remainder = (sum * 10) % 11;
    const secondCheckDigit = remainder === 10 ? 0 : remainder;

    return secondCheckDigit === Number(digits[10]);
}

/**
 * Mascara parcialmente o CPF para listagens paginadas (minimização LGPD),
 * preservando apenas os 6 dígitos centrais (ex: ***.982.247-**).
 */
export function maskCpfForList(rawValue: string): string {
    const digits = normalizeDigits(rawValue);
    if (digits.length !== 11) {
        return '***.***.***-**';
    }

    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

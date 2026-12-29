import { isValidCpf, normalizeDigits } from './cpf';

export function isValidCnpj(rawValue: string): boolean {
    const digits = normalizeDigits(rawValue);
    if (digits.length !== 14) {
        return false;
    }
    if (/^(\d)\1{13}$/.test(digits)) {
        return false;
    }

    const calcDigit = (length: number): number => {
        let weight = length - 7;
        let sum = 0;
        for (let index = 0; index < length; index += 1) {
            sum += Number(digits[index]) * weight;
            weight -= 1;
            if (weight === 1) {
                weight = 9;
            }
        }
        const remainder = sum % 11;
        return remainder < 2 ? 0 : 11 - remainder;
    };

    return calcDigit(12) === Number(digits[12]) && calcDigit(13) === Number(digits[13]);
}

export function normalizeDocument(value: string | null | undefined): string | null {
    if (!value) return null;
    const digits = normalizeDigits(value);
    return digits.length > 0 ? digits : null;
}

export function isValidDocumentForPersonType(document: string | null, personType: 'individual' | 'company'): boolean {
    if (!document) return true;
    return personType === 'individual' ? isValidCpf(document) : isValidCnpj(document);
}

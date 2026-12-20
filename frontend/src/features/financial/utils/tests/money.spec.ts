import { describe, expect, it } from 'vitest';
import {
    bpsToInput,
    bpsToPercentInput,
    centsToBrlInput,
    centsToInput,
    COMMISSION_BASE_LABELS,
    FINANCIAL_ORDER_STATUS_LABELS,
    formatBpsToPercent,
    formatBrlCurrencyMask,
    formatCentsToBRL,
    formatPercentageMask,
    parseInputToBps,
    parseInputToCents,
} from '../money';

describe('[UNIT TEST]: utilitários monetários', () => {
    it('formata centavos em reais', () => {
        expect(formatCentsToBRL(123456)).toMatch(/R\$\s?1\.234,56/);
        expect(formatCentsToBRL(0)).toMatch(/R\$\s?0,00/);
    });

    it('converte centavos para campos de entrada', () => {
        expect(centsToInput(123456)).toBe('1234,56');
        expect(centsToInput(5)).toBe('0,05');
        expect(centsToBrlInput(123456)).toBe('R$ 1.234,56');
        expect(centsToBrlInput(0)).toBe('R$ 0,00');
    });

    it('mascara digitação de valores em reais', () => {
        expect(formatBrlCurrencyMask('')).toBe('');
        expect(formatBrlCurrencyMask('5')).toBe('R$ 0,05');
        expect(formatBrlCurrencyMask('000123')).toBe('R$ 1,23');
        expect(formatBrlCurrencyMask('R$ 1.234,56')).toBe('R$ 1.234,56');
        expect(formatBrlCurrencyMask('999999999999')).toBe('R$ 1.000.000,00');
        expect(formatBrlCurrencyMask('999999999999', 'R$ 10,00')).toBe('R$ 10,00');
    });

    it('interpreta valores digitados em centavos', () => {
        expect(parseInputToCents('R$ 1.234,56')).toBe(123456);
        expect(parseInputToCents('1234.56')).toBe(123456);
        expect(parseInputToCents('10,5')).toBe(1050);
        expect(parseInputToCents('')).toBeNull();
        expect(parseInputToCents('-5')).toBeNull();
        expect(parseInputToCents('abc')).toBeNull();
    });

    it('converte e formata pontos-base', () => {
        expect(formatBpsToPercent(1250)).toBe('12,50%');
        expect(bpsToInput(1250)).toBe('12,50');
        expect(bpsToPercentInput(10000)).toBe('100,00%');
    });

    it('mascara digitação de percentuais', () => {
        expect(formatPercentageMask('')).toBe('');
        expect(formatPercentageMask('12,50%')).toBe('12,50%');
        expect(formatPercentageMask('125')).toBe('1,25%');
        expect(formatPercentageMask('000250')).toBe('2,50%');
        expect(formatPercentageMask('999999')).toBe('100,00%');
        expect(formatPercentageMask('999999', '50,00%')).toBe('50,00%');
    });

    it('interpreta percentuais digitados em pontos-base', () => {
        expect(parseInputToBps('12,5%')).toBe(1250);
        expect(parseInputToBps('12.5')).toBe(1250);
        expect(parseInputToBps('0')).toBe(0);
        expect(parseInputToBps('')).toBeNull();
        expect(parseInputToBps('150')).toBeNull();
        expect(parseInputToBps('abc')).toBeNull();
    });

    it('expõe rótulos de status e comissão', () => {
        expect(FINANCIAL_ORDER_STATUS_LABELS.paid).toBe('Pago');
        expect(COMMISSION_BASE_LABELS.net).toContain('líquido');
    });
});

import { describe, expect, it } from 'vitest';
import {
    buildDueDatePreview,
    dateInputToIso,
    formatCompetenceMonthLabel,
    formatDocument,
    formatPeriodLabel,
    formatPhone,
    getCurrentMonthRange,
    isValidCnpj,
    isValidDocumentForPersonType,
    isoToDateInput,
} from '../expenses';

describe('[UNIT TEST]: utilitários de despesas financeiras', () => {
    it('valida e formata documentos de pessoa física e jurídica', () => {
        expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
        expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
        expect(isValidCnpj('00000000000000')).toBe(false);
        expect(isValidDocumentForPersonType('529.982.247-25', 'individual')).toBe(true);
        expect(isValidDocumentForPersonType('529.982.247-24', 'individual')).toBe(false);
        expect(isValidDocumentForPersonType('11.222.333/0001-81', 'company')).toBe(true);
        expect(isValidDocumentForPersonType('', 'company')).toBe(true);

        expect(formatDocument('52998224725')).toBe('529.982.247-25');
        expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81');
        expect(formatDocument(null)).toBe('—');
        expect(formatPhone('79999990000')).toBe('(79) 99999-0000');
        expect(formatPhone('7935222143')).toBe('(79) 3522-2143');
        expect(formatPhone(null)).toBe('—');
    });

    it('calcula período do mês atual, competência e vencimento ajustado', () => {
        const range = getCurrentMonthRange();
        expect(range.start).toMatch(/^\d{4}-\d{2}-01$/);
        expect(range.end >= range.start).toBe(true);
        expect(range.end.endsWith('-01') || Number(range.end.slice(8, 10)) >= 28).toBe(true);

        expect(buildDueDatePreview('2027-02', 31)).toBe('2027-02-28');
        expect(buildDueDatePreview('2028-02', 31)).toBe('2028-02-29');
        expect(buildDueDatePreview('2026-12', 15)).toBe('2026-12-15');
        expect(buildDueDatePreview('invalido', 10)).toBe('');

        expect(formatCompetenceMonthLabel('2027-02')).toBe('Fevereiro de 2027');
        expect(formatPeriodLabel('2026-12-01', '2026-12-31')).toBe('01/12/2026 a 31/12/2026');
        expect(formatPeriodLabel(null, null)).toBe('Todo o período');
    });

    it('converte datas entre input date e ISO', () => {
        const iso = dateInputToIso('2026-12-29');
        expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(isoToDateInput(iso)).toBe('2026-12-29');
        expect(isoToDateInput(null)).toBe('');
        expect(isoToDateInput('data-invalida')).toBe('');
    });
});

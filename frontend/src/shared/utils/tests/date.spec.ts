import { describe, expect, it } from 'vitest';
import {
    formatDate,
    formatDateBr,
    formatDateTime,
    getTodayIsoDate,
    toLocalDayBoundaryIso,
} from '../date';

describe('[UNIT TEST]: utilitários de data', () => {
    it('formata data ISO no padrão brasileiro', () => {
        expect(formatDate('2024-03-05T12:00:00.000Z')).toMatch(/^\d{2}\/\d{2}\/2024$/);
        expect(formatDate('data-invalida')).toBe('—');
    });

    it('formata data e hora, opcionalmente com segundos', () => {
        const withoutSeconds = formatDateTime('2024-03-05T15:30:45');
        expect(withoutSeconds).toContain('05/03/2024');
        expect(withoutSeconds).toContain('15:30');
        expect(withoutSeconds).not.toContain('45');

        const withSeconds = formatDateTime('2024-03-05T15:30:45', { withSeconds: true });
        expect(withSeconds).toContain('15:30:45');
        expect(formatDateTime('invalida')).toBe('—');
    });

    it('converte limites do dia local para ISO UTC', () => {
        const start = toLocalDayBoundaryIso('2024-03-05', 'start');
        const end = toLocalDayBoundaryIso('2024-03-05', 'end');

        expect(start).toBeDefined();
        expect(end).toBeDefined();
        expect(new Date(start as string).getTime()).toBeLessThan(new Date(end as string).getTime());
        expect(start).toMatch(/Z$/);
        expect(end).toMatch(/Z$/);
    });

    it('retorna undefined para limites vazios ou inválidos', () => {
        expect(toLocalDayBoundaryIso('', 'start')).toBeUndefined();
        expect(toLocalDayBoundaryIso('2024-13-45', 'end')).toBeUndefined();
    });

    it('produz a data de hoje no formato YYYY-MM-DD', () => {
        expect(getTodayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('formata data civil sem deslocamento de fuso', () => {
        expect(formatDateBr('2024-03-05')).toBe('05/03/2024');
        expect(formatDateBr('2024-03-05T23:00:00.000Z')).toBe('05/03/2024');
        expect(formatDateBr('')).toBe('—');
        expect(formatDateBr('05/03/2024')).toBe('05/03/2024');
    });
});

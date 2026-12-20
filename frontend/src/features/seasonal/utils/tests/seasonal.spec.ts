import { describe, expect, it } from 'vitest';
import {
    getActiveSeasonalThemeForDate,
    getBuntingFlags,
    getEasterSunday,
    getGarlandBulbs,
    getSeasonalParticles,
    getSeasonalStatusMessage,
    resolveActiveSeasonalTheme,
    SEASONAL_THEME_ORDER,
    SEASONAL_THEMES,
} from '../seasonal';

describe('[UNIT TEST]: temas sazonais', () => {
    it('calcula o domingo de Páscoa', () => {
        const easter2024 = getEasterSunday(2024);
        expect([easter2024.getFullYear(), easter2024.getMonth(), easter2024.getDate()]).toEqual([
            2024, 2, 31,
        ]);

        const easter2025 = getEasterSunday(2025);
        expect([easter2025.getFullYear(), easter2025.getMonth(), easter2025.getDate()]).toEqual([
            2025, 3, 20,
        ]);

        const easter2026 = getEasterSunday(2026);
        expect([easter2026.getFullYear(), easter2026.getMonth(), easter2026.getDate()]).toEqual([
            2026, 3, 5,
        ]);

        const easter2027 = getEasterSunday(2027);
        expect([easter2027.getFullYear(), easter2027.getMonth(), easter2027.getDate()]).toEqual([
            2027, 2, 28,
        ]);
    });

    it('detecta períodos festivos fixos', () => {
        expect(getActiveSeasonalThemeForDate(new Date(2024, 11, 25))).toBe('christmas');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 11, 1))).toBe('christmas');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 11, 31))).toBe('new-year');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 0, 1))).toBe('new-year');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 0, 7))).toBe('new-year');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 0, 8))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 5, 15))).toBe('sao-joao');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 9, 24))).toBe('halloween');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 9, 23))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 10, 1))).toBe('halloween');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 10, 2))).toBeNull();
    });

    it('detecta períodos móveis de Carnaval e Páscoa', () => {
        // Páscoa 2024 em 31/03: Carnaval de 09/02 a 14/02 e Semana Santa de 24/03 a 01/04.
        expect(getActiveSeasonalThemeForDate(new Date(2024, 1, 9))).toBe('carnival');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 1, 13))).toBe('carnival');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 1, 14))).toBe('carnival');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 1, 8))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 1, 15))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 2, 23))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 2, 24))).toBe('easter');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 2, 31))).toBe('easter');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 3, 1))).toBe('easter');
        expect(getActiveSeasonalThemeForDate(new Date(2024, 3, 2))).toBeNull();
    });

    it('retorna nulo fora de períodos festivos', () => {
        expect(getActiveSeasonalThemeForDate(new Date(2024, 7, 15))).toBeNull();
        expect(getActiveSeasonalThemeForDate(new Date(2024, 4, 10))).toBeNull();
    });

    it('resolve o tema ativo conforme preferência e override', () => {
        const christmas = new Date(2024, 11, 25);
        expect(resolveActiveSeasonalTheme(false, 'auto', christmas)).toBeNull();
        expect(resolveActiveSeasonalTheme(false, 'easter', christmas)).toBeNull();
        expect(resolveActiveSeasonalTheme(true, 'easter', christmas)).toBe('easter');
        expect(resolveActiveSeasonalTheme(true, 'auto', christmas)).toBe('christmas');
        expect(resolveActiveSeasonalTheme(true, 'auto', new Date(2024, 7, 15))).toBeNull();
    });

    it('descreve o status sazonal atual', () => {
        expect(getSeasonalStatusMessage(false, 'auto', new Date(2024, 11, 25))).toBe(
            'Efeitos sazonais desativados nas suas preferências.',
        );
        expect(getSeasonalStatusMessage(true, 'easter', new Date(2024, 7, 15))).toContain(
            'Modo de teste ativo: visualizando Páscoa (Semana Santa (móvel)).',
        );
        expect(getSeasonalStatusMessage(true, 'auto', new Date(2024, 11, 25))).toBe(
            'Ativo automaticamente pelo calendário: Natal (1 – 30 dez).',
        );
        expect(getSeasonalStatusMessage(true, 'auto', new Date(2024, 7, 15))).toBe(
            'Modo automático ativo: nenhum período festivo hoje. Escolha um tema abaixo para testar.',
        );
    });

    it('gera partículas com paleta do tema e limites de quantidade', () => {
        const particles = getSeasonalParticles('christmas', 5);
        expect(particles).toHaveLength(5);
        expect(particles.map((particle) => particle.id)).toEqual([0, 1, 2, 3, 4]);
        expect(particles.map((particle) => particle.shapeIndex)).toEqual([0, 1, 2, 0, 1]);
        expect(particles.map((particle) => particle.color)).toEqual([
            '#38bdf8',
            '#93c5fd',
            '#bae6fd',
            '#38bdf8',
            '#93c5fd',
        ]);
        particles.forEach((particle) => {
            expect(particle.leftPercent).toBeGreaterThanOrEqual(2);
            expect(particle.leftPercent).toBeLessThanOrEqual(98);
            expect(particle.sizePx).toBeGreaterThan(0);
            expect(particle.durationSec).toBeGreaterThan(0);
            expect(particle.delaySec).toBeLessThanOrEqual(0);
            expect(particle.opacity).toBeGreaterThan(0);
        });

        expect(getSeasonalParticles('christmas', 0)).toEqual([]);
        expect(getSeasonalParticles('christmas', -10)).toEqual([]);
        expect(getSeasonalParticles('christmas', 100)).toHaveLength(50);
    });

    it('gera bulbos de guirlanda respeitando limites e paleta', () => {
        const bulbs = getGarlandBulbs('new-year', 4);
        expect(bulbs).toHaveLength(4);
        expect(bulbs.map((bulb) => bulb.id)).toEqual([0, 1, 2, 3]);
        expect(bulbs[0].x).toBe(28);
        expect(bulbs[bulbs.length - 1].x).toBe(1412);
        expect(bulbs.every((bulb) => bulb.y >= 7)).toBe(true);
        expect(bulbs.map((bulb) => bulb.color)).toEqual([
            '#f59e0b',
            '#fde047',
            '#38bdf8',
            '#fbbf24',
        ]);

        expect(getGarlandBulbs('christmas', 1)).toHaveLength(2);
        expect(getGarlandBulbs('christmas', 100)).toHaveLength(40);
    });

    it('gera bandeirinhas respeitando limites e paleta', () => {
        const flags = getBuntingFlags('sao-joao', 4);
        expect(flags).toHaveLength(4);
        expect(flags.map((flag) => flag.id)).toEqual([0, 1, 2, 3]);
        expect(flags[0].x).toBe(24);
        expect(flags[flags.length - 1].x).toBe(1416);
        expect(flags.map((flag) => flag.color)).toEqual([
            '#dc2626',
            '#f59e0b',
            '#16a34a',
            '#2563eb',
        ]);
        expect(flags.every((flag) => flag.y >= 4)).toBe(true);

        expect(getBuntingFlags('carnival', 1)).toHaveLength(4);
        expect(getBuntingFlags('easter', 100)).toHaveLength(40);
    });

    it('mantém metadados para todos os temas sazonais', () => {
        expect(SEASONAL_THEME_ORDER).toHaveLength(6);
        SEASONAL_THEME_ORDER.forEach((id) => {
            expect(SEASONAL_THEMES[id].id).toBe(id);
            expect(SEASONAL_THEMES[id].label).toBeTruthy();
        });
    });
});

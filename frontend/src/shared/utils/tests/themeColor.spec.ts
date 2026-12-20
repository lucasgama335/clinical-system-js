import { describe, expect, it } from 'vitest';
import {
    applyPrimaryColorToDocument,
    buildBrandPalette,
    DEFAULT_PRIMARY_COLOR,
    getAccessibleForeground,
    normalizeHex,
    PRIMARY_COLOR_PRESETS,
} from '../themeColor';

describe('[UNIT TEST]: utilitários de cor do tema', () => {
    it('normaliza hex em 3 ou 6 dígitos', () => {
        expect(normalizeHex('#abc')).toBe('#aabbcc');
        expect(normalizeHex('ABC')).toBe('#aabbcc');
        expect(normalizeHex('aabbcc')).toBe('#aabbcc');
        expect(normalizeHex('  #AABBCC  ')).toBe('#aabbcc');
        expect(normalizeHex('zzz')).toBeNull();
        expect(normalizeHex('#12345')).toBeNull();
    });

    it('escolhe a cor de texto com melhor contraste', () => {
        expect(getAccessibleForeground('#ffffff')).toBe('#0f172a');
        expect(getAccessibleForeground('#000000')).toBe('#ffffff');
    });

    it('retorna a paleta padrão para a cor padrão', () => {
        const palette = buildBrandPalette(DEFAULT_PRIMARY_COLOR);
        expect(palette[700]).toBe(DEFAULT_PRIMARY_COLOR);
        expect(palette.fg).toBe('#ffffff');
    });

    it('gera uma paleta completa para cores customizadas', () => {
        const palette = buildBrandPalette('#ff0000');
        expect(palette[700]).toBe('#ff0000');
        expect(Object.keys(palette)).toHaveLength(12);
        Object.values(palette).forEach((value) => {
            expect(value).toMatch(/^#[0-9a-f]{6}$/);
        });
    });

    it('cai na cor padrão quando o hex é inválido', () => {
        expect(buildBrandPalette('invalido')[700]).toBe(DEFAULT_PRIMARY_COLOR);
    });

    it('aplica as variáveis CSS no documento', () => {
        applyPrimaryColorToDocument('#3730a3');
        expect(document.documentElement.style.getPropertyValue('--color-brand-700')).toBe(
            '#3730a3',
        );
        expect(document.documentElement.style.getPropertyValue('--color-brand-50')).not.toBe('');
    });

    it('expõe os presets com ids únicos', () => {
        const ids = PRIMARY_COLOR_PRESETS.map((preset) => preset.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(PRIMARY_COLOR_PRESETS[0].hex).toBe(DEFAULT_PRIMARY_COLOR);
    });
});

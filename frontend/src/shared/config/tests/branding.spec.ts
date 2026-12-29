import { applyBrandDocumentIcons } from '@/shared/config/branding';
import { afterEach, describe, expect, it } from 'vitest';

describe('[UNIT TEST]: Ícones de documento da marca', () => {
    afterEach(() => {
        document.head.querySelectorAll('link[data-brand-icon]').forEach((element) => element.remove());
    });

    it('não cria links quando não há favicon disponível (mantém comportamento atual)', () => {
        applyBrandDocumentIcons(document, { faviconUrl: null, appleTouchIconUrl: null });

        expect(document.head.querySelectorAll('link[data-brand-icon]')).toHaveLength(0);
    });

    it('injeta favicon e apple-touch-icon quando disponíveis e substitui ao reaplicar', () => {
        applyBrandDocumentIcons(document, {
            faviconUrl: '/assets/brand/favicon.svg',
            appleTouchIconUrl: '/assets/brand/apple-touch-icon.png',
        });

        const icon = document.head.querySelector<HTMLLinkElement>('link[data-brand-icon="favicon"]');
        const appleIcon = document.head.querySelector<HTMLLinkElement>('link[data-brand-icon="apple-touch-icon"]');
        expect(icon?.getAttribute('rel')).toBe('icon');
        expect(icon?.getAttribute('href')).toBe('/assets/brand/favicon.svg');
        expect(icon?.getAttribute('type')).toBe('image/svg+xml');
        expect(appleIcon?.getAttribute('rel')).toBe('apple-touch-icon');
        expect(appleIcon?.getAttribute('href')).toBe('/assets/brand/apple-touch-icon.png');

        applyBrandDocumentIcons(document, {
            faviconUrl: '/assets/brand/favicon.ico',
            appleTouchIconUrl: null,
        });

        const links = document.head.querySelectorAll<HTMLLinkElement>('link[data-brand-icon]');
        expect(links).toHaveLength(1);
        expect(links[0]?.getAttribute('href')).toBe('/assets/brand/favicon.ico');
        expect(links[0]?.getAttribute('type')).toBe('image/x-icon');
    });
});

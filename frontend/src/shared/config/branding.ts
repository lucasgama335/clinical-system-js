import { APP_NAME } from './appConfig';

/**
 * Arquivos estáticos de identidade visual da clínica.
 *
 * Basta adicionar os arquivos em `frontend/src/assets/brand/` com os nomes abaixo.
 * Quando nenhum arquivo existir, os componentes usam o fallback atual (inicial + nome).
 * Formatos aceitos e ordem de preferência:
 * - logo completo: `logo.svg`, `logo.png`, `logo.webp`
 * - logo para fundo escuro (opcional): `logo-on-dark.svg`, `logo-on-dark.png`, `logo-on-dark.webp`
 * - símbolo compacto: `logo-mark.svg`, `logo-mark.png`, `logo-mark.webp`
 * - símbolo para fundo escuro (opcional): `logo-mark-on-dark.*`
 * - favicon: `favicon.svg`, `favicon.ico`, `favicon.png`, `favicon-master.png`
 * - ícone iOS: `apple-touch-icon.png`
 */
const BRAND_ASSET_MODULES = import.meta.glob('../../assets/brand/*.{svg,png,webp,ico}', {
    eager: true,
    query: '?url',
    import: 'default',
}) as Record<string, string>;

const LOGO_FILES = ['logo.svg', 'logo.png', 'logo.webp'] as const;
const LOGO_ON_DARK_FILES = ['logo-on-dark.svg', 'logo-on-dark.png', 'logo-on-dark.webp'] as const;
const LOGO_MARK_FILES = ['logo-mark.svg', 'logo-mark.png', 'logo-mark.webp'] as const;
const LOGO_MARK_ON_DARK_FILES = ['logo-mark-on-dark.svg', 'logo-mark-on-dark.png', 'logo-mark-on-dark.webp'] as const;
const FAVICON_FILES = ['favicon.svg', 'favicon.ico', 'favicon.png', 'favicon-master.png'] as const;
const APPLE_TOUCH_ICON_FILES = ['apple-touch-icon.png'] as const;

function getFileName(path: string): string {
    return path.split(/[\\/]/).pop()?.toLowerCase() ?? '';
}

function pickBrandAsset(preferredFileNames: readonly string[]): string | null {
    const entries = Object.entries(BRAND_ASSET_MODULES).map(([path, url]) => [getFileName(path), url] as const);
    for (const fileName of preferredFileNames) {
        const found = entries.find(([name]) => name === fileName);
        if (found) return found[1];
    }
    return null;
}

export const BRAND_LOGO_URL = pickBrandAsset(LOGO_FILES);
export const BRAND_LOGO_ON_DARK_URL = pickBrandAsset(LOGO_ON_DARK_FILES);
export const BRAND_LOGO_MARK_URL = pickBrandAsset(LOGO_MARK_FILES);
export const BRAND_LOGO_MARK_ON_DARK_URL = pickBrandAsset(LOGO_MARK_ON_DARK_FILES);
export const BRAND_FAVICON_URL = pickBrandAsset(FAVICON_FILES);
export const BRAND_APPLE_TOUCH_ICON_URL = pickBrandAsset(APPLE_TOUCH_ICON_FILES);

export type BrandLogoVariant = 'full' | 'mark';
export type BrandLogoTone = 'light' | 'dark';

export interface BrandDocIcons {
    faviconUrl: string | null;
    appleTouchIconUrl: string | null;
}

export function getBrandLogoSrc(variant: BrandLogoVariant, tone: BrandLogoTone): string | null {
    if (variant === 'full') {
        return tone === 'dark' ? (BRAND_LOGO_ON_DARK_URL ?? BRAND_LOGO_URL) : BRAND_LOGO_URL;
    }
    return tone === 'dark' ? (BRAND_LOGO_MARK_ON_DARK_URL ?? BRAND_LOGO_MARK_URL) : BRAND_LOGO_MARK_URL;
}

/** Indica se existe uma variação própria para fundo escuro (evita adaptar o logo claro com contraste). */
export function hasDedicatedDarkBrandAsset(variant: BrandLogoVariant): boolean {
    return variant === 'full' ? Boolean(BRAND_LOGO_ON_DARK_URL) : Boolean(BRAND_LOGO_MARK_ON_DARK_URL);
}

function getFaviconType(url: string): string | undefined {
    const lower = url.toLowerCase();
    if (lower.startsWith('data:image/svg+xml')) return 'image/svg+xml';
    if (lower.startsWith('data:image/png')) return 'image/png';
    if (lower.startsWith('data:image/x-icon') || lower.startsWith('data:image/vnd.microsoft.icon')) {
        return 'image/x-icon';
    }
    const path = lower.split('?')[0] ?? '';
    if (path.endsWith('.svg')) return 'image/svg+xml';
    if (path.endsWith('.ico')) return 'image/x-icon';
    if (path.endsWith('.png')) return 'image/png';
    if (path.endsWith('.webp')) return 'image/webp';
    return undefined;
}

/**
 * Aplica os ícones da marca no documento quando houver arquivos disponíveis.
 * Sem imagem, não cria nenhum link — o navegador mantém o comportamento atual (sem favicon customizado).
 */
export function applyBrandDocumentIcons(
    doc: Document = document,
    icons: BrandDocIcons = {
        faviconUrl: BRAND_FAVICON_URL,
        appleTouchIconUrl: BRAND_APPLE_TOUCH_ICON_URL,
    },
): void {
    doc.querySelectorAll('link[data-brand-icon]').forEach((element) => element.remove());

    if (icons.faviconUrl) {
        const link = doc.createElement('link');
        link.rel = 'icon';
        link.href = icons.faviconUrl;
        const type = getFaviconType(icons.faviconUrl);
        if (type) link.type = type;
        link.dataset.brandIcon = 'favicon';
        doc.head.appendChild(link);
    }

    if (icons.appleTouchIconUrl) {
        const link = doc.createElement('link');
        link.rel = 'apple-touch-icon';
        link.href = icons.appleTouchIconUrl;
        link.dataset.brandIcon = 'apple-touch-icon';
        doc.head.appendChild(link);
    }
}

export const BRAND_LOGO_ALT = APP_NAME;

/**
 * URL absoluta (ou data URI) do logo completo para uso em documentos/impressões gerados em iframe/new window.
 * Retorna null quando não há imagem, permitindo manter o cabeçalho textual atual.
 */
export function getBrandPrintLogoUrl(): string | null {
    if (!BRAND_LOGO_URL) return null;
    if (/^(data:|blob:|https?:)/i.test(BRAND_LOGO_URL)) return BRAND_LOGO_URL;
    if (typeof window === 'undefined') return BRAND_LOGO_URL;
    try {
        return new URL(BRAND_LOGO_URL, window.location.origin).href;
    } catch {
        return BRAND_LOGO_URL;
    }
}

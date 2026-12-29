import { APP_NAME, APP_NAME_INITIAL } from '@/shared/config/appConfig';
import {
    BRAND_LOGO_ALT,
    getBrandLogoSrc,
    hasDedicatedDarkBrandAsset,
    type BrandLogoTone,
    type BrandLogoVariant,
} from '@/shared/config/branding';
import { cn } from '@/shared/utils/cn';
import type { ReactNode } from 'react';

export interface BrandLogoProps {
    /** `full` = logo com nome; `mark` = apenas o símbolo compacto. */
    variant?: BrandLogoVariant;
    /** Tom do fundo onde o logo será exibido (permite usar a variação `logo-on-dark`). */
    tone?: BrandLogoTone;
    className?: string;
    /** Classes de tamanho/posição da caixa do símbolo (funciona com imagem e com fallback). */
    markBoxClassName?: string;
    /** Classes visuais do quadrado de fallback com a inicial (fundo, borda, arredondamento). */
    markFallbackClassName?: string;
    /** Classes do nome textual no fallback do logo completo. */
    textClassName?: string;
    /** Classes da imagem do logo completo (altura/largura máxima). */
    imageClassName?: string;
    /** Elemento decorativo opcional sobre o símbolo (ex.: adorno sazonal). */
    accent?: ReactNode;
    alt?: string;
}

const DEFAULT_MARK_BOX_CLASS = 'relative flex h-10 w-10 shrink-0 items-center justify-center';
const DEFAULT_MARK_FALLBACK_CLASS = 'rounded-xl bg-brand-700 font-display text-sm font-bold text-brand-fg shadow-sm';
const DEFAULT_TEXT_CLASS = 'font-display text-base font-bold tracking-tight whitespace-nowrap';
const DEFAULT_IMAGE_CLASS = 'h-10 w-auto max-w-[180px] shrink-0 object-contain';

/**
 * Renderiza o logo estático da clínica quando houver imagem em `src/assets/brand/`.
 * Sem imagem disponível, mantém exatamente o fallback visual atual (inicial + nome).
 */
export function BrandLogo({
    variant = 'full',
    tone = 'light',
    className,
    markBoxClassName,
    markFallbackClassName,
    textClassName,
    imageClassName,
    accent,
    alt = BRAND_LOGO_ALT,
}: BrandLogoProps) {
    const fullSrc = getBrandLogoSrc('full', tone);
    const markSrc = getBrandLogoSrc('mark', tone);
    const markBox = markBoxClassName ?? DEFAULT_MARK_BOX_CLASS;
    const fullNeedsLightChip = tone === 'dark' && Boolean(fullSrc) && !hasDedicatedDarkBrandAsset('full');
    const markNeedsLightChip = tone === 'dark' && Boolean(markSrc) && !hasDedicatedDarkBrandAsset('mark');

    const renderMark = (markAlt: string) => {
        if (markSrc) {
            return (
                <span
                    className={cn(
                        'relative inline-flex shrink-0 items-center justify-center',
                        markBox,
                        markNeedsLightChip && 'rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-white/30',
                    )}
                >
                    <img
                        src={markSrc}
                        alt={markAlt}
                        className="h-full w-full object-contain"
                        draggable={false}
                    />
                    {accent}
                </span>
            );
        }

        return (
            <span
                className={cn(
                    markBox,
                    DEFAULT_MARK_FALLBACK_CLASS,
                    markFallbackClassName,
                )}
                role={markAlt ? 'img' : undefined}
                aria-label={markAlt || undefined}
                aria-hidden={markAlt ? undefined : true}
            >
                {APP_NAME_INITIAL}
                {accent}
            </span>
        );
    };

    if (variant === 'mark') {
        return renderMark(alt);
    }

    if (fullSrc) {
        return (
            <span
                className={cn(
                    'inline-flex min-w-0 items-center',
                    fullNeedsLightChip && 'rounded-xl bg-white px-2.5 py-1 shadow-md ring-1 ring-white/40',
                    className,
                )}
            >
                <img
                    src={fullSrc}
                    alt={alt}
                    className={cn(
                        fullNeedsLightChip
                            ? 'h-8 w-auto max-w-[170px] shrink-0 object-contain'
                            : DEFAULT_IMAGE_CLASS,
                        imageClassName,
                    )}
                    draggable={false}
                />
            </span>
        );
    }

    return (
        <span className={cn('inline-flex min-w-0 items-center gap-2.5 whitespace-nowrap', className)}>
            {renderMark('')}
            <span className={cn(DEFAULT_TEXT_CLASS, textClassName)}>{APP_NAME}</span>
        </span>
    );
}

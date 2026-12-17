import type { SeasonalThemeId } from '@/shared/types/ui';
import { useId } from 'react';

export type SeasonalLogoAccentTone = 'on-light' | 'on-dark';

export interface SeasonalLogoAccentProps {
    theme: SeasonalThemeId;
    tone?: SeasonalLogoAccentTone;
    className?: string;
}

const TONE_FILTER_STYLE: Record<SeasonalLogoAccentTone, string> = {
    'on-dark':
        'drop-shadow(0 0 1px rgba(255, 255, 255, 0.72)) drop-shadow(0 1px 2px rgba(2, 6, 23, 0.5))',
    'on-light': 'drop-shadow(0 1px 1.5px rgba(15, 23, 42, 0.28))',
};

export function SeasonalLogoAccent({
    theme,
    tone = 'on-dark',
    className = '',
}: SeasonalLogoAccentProps) {
    const uid = useId();
    const isOnDark = tone === 'on-dark';
    const baseClass = `pointer-events-none select-none overflow-visible ${className}`;
    const svgStyle = { filter: TONE_FILTER_STYLE[tone] };

    if (theme === 'christmas') {
        const whiteTrimStroke = isOnDark ? '#cbd5e1' : '#94a3b8';
        const whiteTrimWidth = isOnDark ? '0.9' : '1.15';

        return (
            <svg
                data-testid="seasonal-logo-accent"
                data-theme="christmas"
                data-tone={tone}
                viewBox="0 0 28 24"
                preserveAspectRatio="xMidYMax meet"
                fill="none"
                aria-hidden="true"
                className={baseClass}
                style={svgStyle}
            >
                <path
                    d="M4 17C5.8 8.8 11.4 4.2 19 4.5C21.6 4.6 23.6 6.2 24.4 8.5C21.4 8.2 19.2 9.4 18.2 11.4C17.4 13 17.7 15.1 18.4 16.8L4 17Z"
                    fill="#dc2626"
                    stroke={isOnDark ? 'rgba(255, 255, 255, 0.85)' : '#991b1b'}
                    strokeWidth={isOnDark ? '1.1' : '0.9'}
                    strokeLinejoin="round"
                    style={{ paintOrder: 'stroke fill' }}
                />
                <path
                    d="M12.5 6.4C15.8 5.2 19.6 5.2 22.8 7.1C20.2 7.3 18.2 8.7 17.2 11C15.5 8.8 14 7.4 12.5 6.4Z"
                    fill="#b91c1c"
                    opacity="0.6"
                />
                <rect
                    x="2"
                    y="15.2"
                    width="18.2"
                    height="4.4"
                    rx="2.2"
                    fill="#ffffff"
                    stroke={whiteTrimStroke}
                    strokeWidth={whiteTrimWidth}
                />
                <circle
                    cx="24.2"
                    cy="9.2"
                    r="2.6"
                    fill="#ffffff"
                    stroke={whiteTrimStroke}
                    strokeWidth={whiteTrimWidth}
                />
            </svg>
        );
    }

    if (theme === 'sao-joao') {
        const strawStroke = isOnDark ? '#ca8a04' : '#a16207';

        return (
            <svg
                data-testid="seasonal-logo-accent"
                data-theme="sao-joao"
                data-tone={tone}
                viewBox="0 0 28 24"
                preserveAspectRatio="xMidYMax meet"
                fill="none"
                aria-hidden="true"
                className={baseClass}
                style={svgStyle}
            >
                <g transform="translate(0.5 3.1) scale(0.9)">
                    <path
                        d="M8.5 14L10.5 5.5C11 3.8 12.6 3 15 3C17.4 3 19 3.8 19.5 5.5L21.5 14H8.5Z"
                        fill="#facc15"
                        stroke={strawStroke}
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                    />
                    <path d="M9.1 11.2H20.9L21.4 13.4H8.6L9.1 11.2Z" fill="#dc2626" />
                    <ellipse
                        cx="15"
                        cy="14.8"
                        rx="13.2"
                        ry="3.6"
                        fill="#fde047"
                        stroke={strawStroke}
                        strokeWidth="1.2"
                    />
                </g>
            </svg>
        );
    }

    if (theme === 'halloween') {
        const hatStroke = isOnDark ? '#c4b5fd' : '#1e1b4b';
        const hatStrokeWidth = isOnDark ? '1.2' : '1.05';

        return (
            <svg
                data-testid="seasonal-logo-accent"
                data-theme="halloween"
                data-tone={tone}
                viewBox="0 0 28 24"
                preserveAspectRatio="xMidYMax meet"
                fill="none"
                aria-hidden="true"
                className={baseClass}
                style={svgStyle}
            >
                <g transform="translate(0.5 1.6) scale(0.9)">
                    <path
                        d="M8 16L13.5 3.2C14.2 1.8 16 1.8 16.9 3L21 8.2L18 9.2L21.8 16H8Z"
                        fill={isOnDark ? '#6d28d9' : '#4c1d95'}
                        stroke={hatStroke}
                        strokeWidth={hatStrokeWidth}
                        strokeLinejoin="round"
                    />
                    <path d="M9 13.4H21L21.6 15.8H8.4L9 13.4Z" fill="#ea580c" />
                    <rect
                        x="13.2"
                        y="13.1"
                        width="3.6"
                        height="3"
                        rx="0.6"
                        stroke="#fde047"
                        strokeWidth="1.05"
                        fill="none"
                    />
                    <ellipse
                        cx="15"
                        cy="16.8"
                        rx="13"
                        ry="3.2"
                        fill={isOnDark ? '#7c3aed' : '#5b21b6'}
                        stroke={hatStroke}
                        strokeWidth={isOnDark ? '1.15' : '1.05'}
                    />
                </g>
            </svg>
        );
    }

    if (theme === 'easter') {
        const earStroke = isOnDark ? '#cbd5e1' : '#94a3b8';
        const earStrokeWidth = isOnDark ? '1' : '1.2';

        return (
            <svg
                data-testid="seasonal-logo-accent"
                data-theme="easter"
                data-tone={tone}
                viewBox="0 0 28 24"
                preserveAspectRatio="xMidYMax meet"
                fill="none"
                aria-hidden="true"
                className={baseClass}
                style={svgStyle}
            >
                <ellipse
                    cx="9.5"
                    cy="11.5"
                    rx="4.2"
                    ry="9.5"
                    transform="rotate(-14 9.5 11.5)"
                    fill="#ffffff"
                    stroke={earStroke}
                    strokeWidth={earStrokeWidth}
                />
                <ellipse
                    cx="9.7"
                    cy="12"
                    rx="2.1"
                    ry="6"
                    transform="rotate(-14 9.7 12)"
                    fill="#f9a8d4"
                />
                <ellipse
                    cx="18.5"
                    cy="11.5"
                    rx="4.2"
                    ry="9.5"
                    transform="rotate(14 18.5 11.5)"
                    fill="#ffffff"
                    stroke={earStroke}
                    strokeWidth={earStrokeWidth}
                />
                <ellipse
                    cx="18.3"
                    cy="12"
                    rx="2.1"
                    ry="6"
                    transform="rotate(14 18.3 12)"
                    fill="#f9a8d4"
                />
            </svg>
        );
    }

    if (theme === 'carnival') {
        const carnivalMaskId = `seasonal-carnival-eye-mask-${uid}`;

        return (
            <svg
                data-testid="seasonal-logo-accent"
                data-theme="carnival"
                data-tone={tone}
                viewBox="0 0 28 24"
                preserveAspectRatio="xMidYMax meet"
                fill="none"
                aria-hidden="true"
                className={baseClass}
                style={svgStyle}
            >
                <defs>
                    <mask
                        id={carnivalMaskId}
                        maskUnits="userSpaceOnUse"
                        x="0"
                        y="0"
                        width="30"
                        height="22"
                    >
                        <rect x="0" y="0" width="30" height="22" fill="#ffffff" />
                        <ellipse cx="9.2" cy="13" rx="2.6" ry="1.6" fill="#000000" />
                        <ellipse cx="18.8" cy="13" rx="2.6" ry="1.6" fill="#000000" />
                    </mask>
                </defs>
                <g transform="translate(0.5 3.2) scale(0.9)">
                    <g mask={`url(#${carnivalMaskId})`}>
                        <path
                            d="M18 11C21.5 5 26 3 27.5 4.5C27 8.5 23.5 11 19 12.2Z"
                            fill="#ec4899"
                            stroke={isOnDark ? 'none' : '#be185d'}
                            strokeWidth="0.65"
                        />
                        <path
                            d="M16 10.5C18.2 4.8 21.5 2 23 3.2C22.8 6.8 20.2 9.8 17 11.5Z"
                            fill="#eab308"
                            stroke={isOnDark ? 'none' : '#a16207'}
                            strokeWidth="0.65"
                        />
                        <path
                            d="M3 12.5C3 9.2 6.8 8 11 9.5C12.8 10.1 15.2 10.1 17 9.5C21.2 8 25 9.2 25 12.5C25 16.5 21 18.5 17 16.8C15.4 16.1 12.6 16.1 11 16.8C7 18.5 3 16.5 3 12.5Z"
                            fill="#7c3aed"
                            stroke="#facc15"
                            strokeWidth="1.15"
                        />
                    </g>
                    <ellipse
                        cx="9.2"
                        cy="13"
                        rx="2.6"
                        ry="1.6"
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="0.5"
                    />
                    <ellipse
                        cx="18.8"
                        cy="13"
                        rx="2.6"
                        ry="1.6"
                        fill="none"
                        stroke="#facc15"
                        strokeWidth="0.5"
                    />
                </g>
            </svg>
        );
    }

    return (
        <svg
            data-testid="seasonal-logo-accent"
            data-theme="new-year"
            data-tone={tone}
            viewBox="0 0 28 24"
            preserveAspectRatio="xMidYMax meet"
            fill="none"
            aria-hidden="true"
            className={baseClass}
            style={svgStyle}
        >
            <path
                d="M12 2L14.3 8.7L21 11L14.3 13.3L12 20L9.7 13.3L3 11L9.7 8.7L12 2Z"
                fill="#f59e0b"
                stroke={isOnDark ? '#fef08a' : '#b45309'}
                strokeWidth={isOnDark ? '0.9' : '1.15'}
                strokeLinejoin="round"
            />
            <path
                d="M22 3L23 5.8L25.8 6.8L23 7.8L22 10.6L21 7.8L18.2 6.8L21 5.8L22 3Z"
                fill="#fde047"
                stroke={isOnDark ? '#fef9c3' : '#d97706'}
                strokeWidth={isOnDark ? '0.5' : '0.95'}
                strokeLinejoin="round"
            />
        </svg>
    );
}

import { resolveActiveSeasonalTheme } from '@/features/seasonal/utils/seasonal';
import type { SeasonalOverrideMode } from '@/shared/types/ui';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MASCOT_THEME_CONFIGS, type MascotThemeKey } from './mascotThemes';

export interface WelcomeMascotProps {
    todayCount?: number;
    seasonalEnabled?: boolean;
    seasonalOverride?: SeasonalOverrideMode;
    reducedMotion?: boolean;
}

function FloatingSeasonalProps({
    themeKey,
    disableMotion,
}: {
    themeKey: MascotThemeKey;
    disableMotion: boolean;
}) {
    if (themeKey === 'christmas') {
        return (
            <>
                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -6, 0], rotate: [0, 22, 0] }}
                    transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <g stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round">
                        <line x1="42" y1="42" x2="42" y2="66" />
                        <line x1="30" y1="54" x2="54" y2="54" />
                        <line x1="33.5" y1="45.5" x2="50.5" y2="62.5" />
                        <line x1="50.5" y1="45.5" x2="33.5" y2="62.5" />
                    </g>
                    <circle cx="42" cy="54" r="3" fill="#BAE6FD" />
                </motion.g>

                <motion.g
                    animate={
                        disableMotion
                            ? undefined
                            : { y: [0, -5, 0], scale: [1, 1.14, 1], opacity: [0.85, 1, 0.85] }
                    }
                    transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <path
                        d="M182 37L185 45L193 48L185 51L182 59L179 51L171 48L179 45L182 37Z"
                        fill="#F59E0B"
                    />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -6, 0] }}
                    transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
                >
                    <ellipse
                        cx="182"
                        cy="118"
                        rx="7"
                        ry="3.5"
                        transform="rotate(-25 182 118)"
                        fill="#15803D"
                    />
                    <circle cx="188" cy="121" r="3" fill="#DC2626" />
                    <circle cx="183" cy="124" r="2.6" fill="#EF4444" />
                </motion.g>
            </>
        );
    }

    if (themeKey === 'new-year') {
        return (
            <>
                <motion.g
                    animate={
                        disableMotion
                            ? undefined
                            : { scale: [0.92, 1.12, 0.92], rotate: [0, 15, 0] }
                    }
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <g stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round">
                        <line x1="40" y1="39" x2="40" y2="46" />
                        <line x1="40" y1="58" x2="40" y2="65" />
                        <line x1="27" y1="52" x2="34" y2="52" />
                        <line x1="46" y1="52" x2="53" y2="52" />
                        <line x1="31" y1="43" x2="35.5" y2="47.5" />
                        <line x1="44.5" y1="56.5" x2="49" y2="61" />
                        <line x1="49" y1="43" x2="44.5" y2="47.5" />
                        <line x1="35.5" y1="56.5" x2="31" y2="61" />
                    </g>
                    <circle cx="40" cy="52" r="3.2" fill="#FDE047" />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [4, -8, 4], opacity: [0.7, 1, 0.7] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
                >
                    <circle cx="182" cy="50" r="5" fill="#FDE047" opacity="0.85" />
                    <circle cx="192" cy="64" r="3.2" fill="#38BDF8" opacity="0.8" />
                    <circle cx="184" cy="116" r="4.5" fill="#F59E0B" opacity="0.75" />
                </motion.g>
            </>
        );
    }

    if (themeKey === 'carnival') {
        return (
            <>
                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -7, 0], rotate: [-8, 8, -8] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <path
                        d="M28 62C34 52 40 60 48 46"
                        fill="none"
                        stroke="#EC4899"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                    />
                    <rect
                        x="30"
                        y="42"
                        width="7"
                        height="7"
                        rx="1.5"
                        transform="rotate(18 33 45)"
                        fill="#EAB308"
                    />
                    <circle cx="49" cy="62" r="3.5" fill="#06B6D4" />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -6, 0], rotate: [6, -10, 6] }}
                    transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <path
                        d="M174 52C180 42 187 52 192 40"
                        fill="none"
                        stroke="#16A34A"
                        strokeWidth="3"
                        strokeLinecap="round"
                    />
                    <rect
                        x="180"
                        y="60"
                        width="7"
                        height="7"
                        rx="1.5"
                        transform="rotate(-22 183 63)"
                        fill="#F97316"
                    />
                    <circle cx="186" cy="116" r="4.5" fill="#EC4899" opacity="0.85" />
                </motion.g>
            </>
        );
    }

    if (themeKey === 'easter') {
        return (
            <>
                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -6, 0], rotate: [-6, 8, -6] }}
                    transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <circle cx="40" cy="49" r="5" fill="#F472B6" />
                    <circle cx="46" cy="54" r="5" fill="#F472B6" />
                    <circle cx="43" cy="61" r="5" fill="#F472B6" />
                    <circle cx="36" cy="61" r="5" fill="#F472B6" />
                    <circle cx="34" cy="54" r="5" fill="#F472B6" />
                    <circle cx="40" cy="56" r="4" fill="#FDE047" />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -6, 0], rotate: [5, -6, 5] }}
                    transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <ellipse cx="184" cy="56" rx="9" ry="11.5" fill="#34D399" />
                    <path
                        d="M175.5 55L180 58L184 54L188 58L192.5 55"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                        strokeLinecap="round"
                    />
                </motion.g>

                <motion.ellipse
                    cx="184"
                    cy="118"
                    rx="6"
                    ry="3.5"
                    transform="rotate(-25 184 118)"
                    fill="#A78BFA"
                    opacity="0.85"
                    animate={disableMotion ? undefined : { y: [0, -7, 0] }}
                    transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
                />
            </>
        );
    }

    if (themeKey === 'sao-joao') {
        return (
            <>
                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -4, 0], rotate: [-2, 2, -2] }}
                    transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <path d="M22 44Q44 52 64 42" fill="none" stroke="#94A3B8" strokeWidth="1.4" />
                    <polygon points="27,45 36,47 31,56" fill="#DC2626" />
                    <polygon points="39,48 48,48 43,58" fill="#EAB308" />
                    <polygon points="51,46 60,44 56,55" fill="#16A34A" />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -7, 0], rotate: [-4, 4, -4] }}
                    transition={{ duration: 4.1, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <polygon points="184,38 194,52 184,65 174,52" fill="#EA580C" />
                    <polygon points="184,38 189,52 184,65 179,52" fill="#FACC15" />
                    <rect x="181" y="65" width="6" height="3" rx="1" fill="#78350F" />
                </motion.g>

                <motion.circle
                    cx="184"
                    cy="118"
                    r="4.2"
                    fill="#F97316"
                    opacity="0.85"
                    animate={
                        disableMotion ? undefined : { y: [2, -9, 2], opacity: [0.4, 0.95, 0.4] }
                    }
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                />
            </>
        );
    }

    if (themeKey === 'halloween') {
        return (
            <>
                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -5, 0], rotate: [-4, 4, -4] }}
                    transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                >
                    <path d="M45 41A12 12 0 1 0 52 60A9.5 9.5 0 1 1 45 41Z" fill="#FBBF24" />
                </motion.g>

                <motion.g
                    animate={disableMotion ? undefined : { y: [0, -7, 0], x: [0, -3, 0] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
                >
                    <path
                        d="M170 52C174 45 179 47 182 51C185 47 190 45 194 52C190 52 187 55 182 54C177 55 174 52 170 52Z"
                        fill="#1E1B4B"
                        className="dark:fill-violet-300"
                    />
                    <circle cx="180.5" cy="51.2" r="0.9" fill="#FBBF24" />
                    <circle cx="183.5" cy="51.2" r="0.9" fill="#FBBF24" />
                </motion.g>

                <motion.path
                    d="M184 111L186 116L191 118L186 120L184 125L182 120L177 118L182 116L184 111Z"
                    fill="#A855F7"
                    animate={
                        disableMotion
                            ? undefined
                            : { scale: [0.9, 1.2, 0.9], opacity: [0.6, 1, 0.6] }
                    }
                    transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ originX: 0.5, originY: 0.5 }}
                />
            </>
        );
    }

    return (
        <>
            <motion.g
                animate={disableMotion ? undefined : { y: [0, -6, 0], rotate: [-3, 2, -3] }}
                transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut' }}
                style={{ originX: 0.5, originY: 0.5 }}
            >
                <rect
                    x="24"
                    y="40"
                    width="34"
                    height="32"
                    rx="8"
                    className="fill-white stroke-slate-200 dark:fill-slate-800 dark:stroke-slate-700"
                    strokeWidth="1.5"
                />
                <rect x="24" y="40" width="34" height="10" rx="4" fill="var(--color-brand-600)" />
                <circle cx="33" cy="45" r="1.5" fill="white" opacity="0.85" />
                <circle cx="49" cy="45" r="1.5" fill="white" opacity="0.85" />
                <path
                    d="M35 60.5L39.5 65L48 56"
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </motion.g>

            <motion.g
                animate={
                    disableMotion
                        ? undefined
                        : { y: [0, -5, 0], scale: [1, 1.12, 1], opacity: [0.8, 1, 0.8] }
                }
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
                style={{ originX: 0.5, originY: 0.5 }}
            >
                <path
                    d="M180 41L182.6 48.4L190 51L182.6 53.6L180 61L177.4 53.6L170 51L177.4 48.4L180 41Z"
                    fill="var(--color-brand-400)"
                />
            </motion.g>

            <motion.circle
                cx="184"
                cy="118"
                r="4.5"
                fill="var(--color-brand-300)"
                opacity="0.7"
                animate={disableMotion ? undefined : { y: [0, -7, 0] }}
                transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 1.1 }}
            />
        </>
    );
}

function OutfitDetails({ themeKey }: { themeKey: MascotThemeKey }) {
    if (themeKey === 'christmas') {
        return (
            <>
                <rect x="107" y="92" width="10" height="52" rx="4" fill="#FFFFFF" opacity="0.95" />
                <path
                    d="M92 94Q112 106 132 94"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="7"
                    strokeLinecap="round"
                />
                <rect x="82" y="120" width="60" height="8" rx="3" fill="#1E293B" />
                <rect
                    x="105"
                    y="118.5"
                    width="14"
                    height="11"
                    rx="2.5"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.6"
                />
            </>
        );
    }

    if (themeKey === 'new-year') {
        return (
            <>
                <path
                    d="M98 92L112 114L126 92"
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                />
                <polygon points="103,95 112,99.5 103,104" fill="#F59E0B" />
                <polygon points="121,95 112,99.5 121,104" fill="#F59E0B" />
                <circle cx="112" cy="99.5" r="2.8" fill="#B45309" />
                <circle cx="112" cy="122" r="2.2" fill="#D97706" />
                <circle cx="112" cy="132" r="2.2" fill="#D97706" />
            </>
        );
    }

    if (themeKey === 'carnival') {
        return (
            <>
                <path
                    d="M90 95Q96 105 102 96Q107 105 112 97Q117 105 122 96Q128 105 134 95"
                    fill="none"
                    stroke="#FACC15"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <circle cx="96" cy="116" r="3" fill="#F472B6" />
                <circle cx="126" cy="114" r="2.8" fill="#38BDF8" />
                <circle cx="112" cy="126" r="3.2" fill="#FACC15" />
                <circle cx="101" cy="133" r="2.5" fill="#4ADE80" />
                <circle cx="125" cy="131" r="2.5" fill="#FB923C" />
            </>
        );
    }

    if (themeKey === 'easter') {
        return (
            <>
                <ellipse cx="112" cy="123" rx="17" ry="18" fill="#F5F3FF" opacity="0.92" />
                <polygon points="103,94 112,99 103,104" fill="#F472B6" />
                <polygon points="121,94 112,99 121,104" fill="#F472B6" />
                <circle cx="112" cy="99" r="2.8" fill="#DB2777" />
            </>
        );
    }

    if (themeKey === 'sao-joao') {
        return (
            <>
                <line
                    x1="94"
                    y1="94"
                    x2="94"
                    y2="142"
                    stroke="#FACC15"
                    strokeWidth="2"
                    opacity="0.55"
                />
                <line
                    x1="112"
                    y1="94"
                    x2="112"
                    y2="142"
                    stroke="#FACC15"
                    strokeWidth="2"
                    opacity="0.55"
                />
                <line
                    x1="130"
                    y1="94"
                    x2="130"
                    y2="142"
                    stroke="#FACC15"
                    strokeWidth="2"
                    opacity="0.55"
                />
                <line
                    x1="84"
                    y1="108"
                    x2="140"
                    y2="108"
                    stroke="#FACC15"
                    strokeWidth="2"
                    opacity="0.55"
                />
                <line
                    x1="84"
                    y1="124"
                    x2="140"
                    y2="124"
                    stroke="#FACC15"
                    strokeWidth="2"
                    opacity="0.55"
                />
                <rect x="96" y="92" width="7" height="32" rx="3" fill="#1D4ED8" />
                <rect x="121" y="92" width="7" height="32" rx="3" fill="#1D4ED8" />
                <rect x="85" y="122" width="54" height="22" rx="10" fill="#1D4ED8" />
                <circle cx="99.5" cy="125" r="2.2" fill="#FACC15" />
                <circle cx="124.5" cy="125" r="2.2" fill="#FACC15" />
                <rect x="115" y="130" width="11" height="9" rx="2" fill="#16A34A" />
            </>
        );
    }

    if (themeKey === 'halloween') {
        return (
            <>
                <path d="M96 93L112 108L128 93Z" fill="#EA580C" />
                <circle cx="112" cy="107" r="4" fill="#FBBF24" />
                <circle cx="96" cy="124" r="2" fill="#FBBF24" opacity="0.85" />
                <circle cx="127" cy="120" r="2.2" fill="#FBBF24" opacity="0.85" />
                <circle cx="114" cy="133" r="1.8" fill="#C4B5FD" opacity="0.8" />
            </>
        );
    }

    return (
        <>
            <path d="M100 92L112 108L124 92Z" fill="#FFFFFF" />
            <path
                d="M104 92L112 103L120 92"
                fill="none"
                stroke="var(--color-brand-200)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <rect x="120" y="109" width="13" height="13" rx="4" fill="white" fillOpacity="0.18" />
            <path
                d="M124 113L126.5 118.5L129 113"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </>
    );
}

function HeldSeasonalProp({ themeKey }: { themeKey: MascotThemeKey }) {
    if (themeKey === 'christmas') {
        return (
            <g transform="rotate(-8 75 124)">
                <rect x="62" y="112" width="26" height="24" rx="5" fill="#16A34A" />
                <rect x="72.5" y="112" width="5" height="24" fill="#F59E0B" />
                <rect x="62" y="121.5" width="26" height="5" fill="#F59E0B" />
                <circle cx="72" cy="110" r="3" fill="#FBBF24" />
                <circle cx="78" cy="110" r="3" fill="#FBBF24" />
            </g>
        );
    }

    if (themeKey === 'new-year') {
        return (
            <g transform="rotate(-10 75 122)">
                <path
                    d="M68 108H82L78.5 123H71.5L68 108Z"
                    fill="#FEF08A"
                    stroke="#D97706"
                    strokeWidth="1.6"
                />
                <line x1="75" y1="123" x2="75" y2="133" stroke="#D97706" strokeWidth="2" />
                <line
                    x1="69"
                    y1="133"
                    x2="81"
                    y2="133"
                    stroke="#D97706"
                    strokeWidth="2"
                    strokeLinecap="round"
                />
                <circle cx="73" cy="103" r="1.8" fill="#F59E0B" />
                <circle cx="78" cy="100" r="1.4" fill="#38BDF8" />
            </g>
        );
    }

    if (themeKey === 'carnival') {
        return (
            <g>
                <circle cx="74" cy="124" r="13" fill="#FEF3C7" stroke="#EC4899" strokeWidth="3.5" />
                <circle cx="64" cy="116" r="2.2" fill="#FACC15" />
                <circle cx="84" cy="116" r="2.2" fill="#FACC15" />
                <circle cx="64" cy="132" r="2.2" fill="#FACC15" />
                <circle cx="84" cy="132" r="2.2" fill="#FACC15" />
            </g>
        );
    }

    if (themeKey === 'easter') {
        return (
            <g transform="rotate(-10 75 124)">
                <ellipse cx="75" cy="124" rx="11.5" ry="14.5" fill="#F472B6" />
                <path
                    d="M64 123L69.5 127L75 121.5L80.5 127L86 123"
                    fill="none"
                    stroke="#FEF08A"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                />
                <circle cx="75" cy="115" r="2.2" fill="#FFFFFF" opacity="0.85" />
            </g>
        );
    }

    if (themeKey === 'sao-joao') {
        return (
            <g transform="rotate(-12 75 124)">
                <ellipse cx="75" cy="121" rx="8.5" ry="13.5" fill="#FACC15" />
                <path
                    d="M67 125C68 134 73 137 75 137C77 137 82 134 83 125C79 130 71 130 67 125Z"
                    fill="#16A34A"
                />
                <circle cx="72" cy="116" r="1.4" fill="#CA8A04" />
                <circle cx="78" cy="116" r="1.4" fill="#CA8A04" />
                <circle cx="75" cy="121" r="1.4" fill="#CA8A04" />
            </g>
        );
    }

    if (themeKey === 'halloween') {
        return (
            <g>
                <path
                    d="M75 109C75 106 78 105 79 107"
                    fill="none"
                    stroke="#15803D"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                />
                <ellipse cx="75" cy="123" rx="13" ry="11.5" fill="#F97316" />
                <polygon points="70,120 73,120 71.5,117" fill="#1E1B4B" />
                <polygon points="77,120 80,120 78.5,117" fill="#1E1B4B" />
                <path
                    d="M69 125Q75 130 81 125"
                    fill="none"
                    stroke="#1E1B4B"
                    strokeWidth="2"
                    strokeLinecap="round"
                />
            </g>
        );
    }

    return (
        <>
            <rect
                x="63"
                y="110"
                width="26"
                height="30"
                rx="6"
                transform="rotate(-10 76 125)"
                className="fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600"
                strokeWidth="1.5"
            />
            <rect
                x="69"
                y="117"
                width="14"
                height="3"
                rx="1.5"
                transform="rotate(-10 76 125)"
                fill="var(--color-brand-500)"
            />
            <rect
                x="69"
                y="123"
                width="10"
                height="2.5"
                rx="1.25"
                transform="rotate(-10 76 125)"
                className="fill-slate-300 dark:fill-slate-600"
            />
            <rect
                x="69"
                y="128"
                width="12"
                height="2.5"
                rx="1.25"
                transform="rotate(-10 76 125)"
                className="fill-slate-300 dark:fill-slate-600"
            />
        </>
    );
}

function SeasonalHeadwear({
    themeKey,
    disableMotion,
}: {
    themeKey: MascotThemeKey;
    disableMotion: boolean;
}) {
    if (themeKey === 'christmas') {
        return (
            <g>
                <path d="M82 44C88 18 122 14 146 36C136 37 129 41 124 44Z" fill="#DC2626" />
                <path
                    d="M135 28C145 28 152 34 153 41"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="8"
                    strokeLinecap="round"
                />
                <rect
                    x="78"
                    y="37"
                    width="68"
                    height="11"
                    rx="5.5"
                    fill="#FFFFFF"
                    stroke="#E2E8F0"
                    strokeWidth="1"
                />
                <motion.circle
                    cx="154"
                    cy="43"
                    r="6"
                    fill="#FFFFFF"
                    stroke="#E2E8F0"
                    strokeWidth="1"
                    animate={disableMotion ? undefined : { y: [0, 2.5, 0] }}
                    transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                />
            </g>
        );
    }

    if (themeKey === 'new-year') {
        return (
            <g>
                <rect x="92" y="13" width="40" height="26" rx="5" fill="#1E293B" />
                <rect x="92" y="30" width="40" height="6" fill="#F59E0B" />
                <rect x="82" y="35" width="60" height="7" rx="3.5" fill="#0F172A" />
                <path
                    d="M112 18L113.5 22L117.5 23.5L113.5 25L112 29L110.5 25L106.5 23.5L110.5 22L112 18Z"
                    fill="#FDE047"
                />
            </g>
        );
    }

    if (themeKey === 'carnival') {
        return (
            <g>
                <ellipse
                    cx="104"
                    cy="23"
                    rx="5.5"
                    ry="12"
                    transform="rotate(-18 104 23)"
                    fill="#EC4899"
                />
                <ellipse cx="113" cy="20" rx="5.5" ry="13" fill="#FACC15" />
                <ellipse
                    cx="122"
                    cy="23"
                    rx="5.5"
                    ry="12"
                    transform="rotate(18 122 23)"
                    fill="#06B6D4"
                />
                <circle
                    cx="113"
                    cy="31"
                    r="4.5"
                    fill="#9333EA"
                    stroke="#FACC15"
                    strokeWidth="1.5"
                />
            </g>
        );
    }

    if (themeKey === 'easter') {
        return (
            <g>
                <motion.g
                    style={{ originX: 0.6, originY: 0.92 }}
                    animate={disableMotion ? undefined : { rotate: [-4, 4, -4] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                >
                    <ellipse
                        cx="96"
                        cy="18"
                        rx="9"
                        ry="20"
                        transform="rotate(-12 96 18)"
                        fill="#FFFFFF"
                        stroke="#E2E8F0"
                        strokeWidth="1.5"
                    />
                    <ellipse
                        cx="96"
                        cy="19"
                        rx="4.5"
                        ry="13"
                        transform="rotate(-12 96 19)"
                        fill="#F9A8D4"
                    />
                </motion.g>
                <motion.g
                    style={{ originX: 0.4, originY: 0.92 }}
                    animate={disableMotion ? undefined : { rotate: [4, -5, 4] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: 0.35 }}
                >
                    <ellipse
                        cx="128"
                        cy="18"
                        rx="9"
                        ry="20"
                        transform="rotate(12 128 18)"
                        fill="#FFFFFF"
                        stroke="#E2E8F0"
                        strokeWidth="1.5"
                    />
                    <ellipse
                        cx="128"
                        cy="19"
                        rx="4.5"
                        ry="13"
                        transform="rotate(12 128 19)"
                        fill="#F9A8D4"
                    />
                </motion.g>
            </g>
        );
    }

    if (themeKey === 'sao-joao') {
        return (
            <g>
                <ellipse
                    cx="112"
                    cy="39"
                    rx="44"
                    ry="8.5"
                    fill="#FDE047"
                    stroke="#CA8A04"
                    strokeWidth="1.5"
                />
                <path
                    d="M88 37C90 19 100 14 112 14C124 14 134 19 136 37Z"
                    fill="#FACC15"
                    stroke="#CA8A04"
                    strokeWidth="1.5"
                />
                <path
                    d="M89 33Q112 37 135 33"
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                />
            </g>
        );
    }

    if (themeKey === 'halloween') {
        return (
            <g>
                <ellipse cx="112" cy="40" rx="44" ry="8" fill="#3B0764" />
                <path d="M86 39L110 7L136 39Z" fill="#4C1D95" />
                <path
                    d="M90 34Q112 38 134 34"
                    fill="none"
                    stroke="#EA580C"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                />
                <rect
                    x="108"
                    y="32"
                    width="8"
                    height="7"
                    rx="1.5"
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth="2"
                />
            </g>
        );
    }

    return null;
}

function SeasonalFaceOverlay({ themeKey }: { themeKey: MascotThemeKey }) {
    if (themeKey === 'carnival') {
        return (
            <path
                d="M86 58C91 52 103 52 112 57C121 52 133 52 138 58C136 67 125 70 116 65C113.5 63.5 110.5 63.5 108 65C99 70 88 67 86 58Z"
                fill="#EC4899"
                fillOpacity="0.28"
                stroke="#DB2777"
                strokeWidth="1.6"
            />
        );
    }

    if (themeKey === 'easter') {
        return (
            <g>
                <ellipse cx="112" cy="66.5" rx="3" ry="2.2" fill="#F472B6" />
                <line
                    x1="87"
                    y1="67"
                    x2="94"
                    y2="68"
                    stroke="#94A3B8"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                />
                <line
                    x1="88"
                    y1="71"
                    x2="94"
                    y2="70.5"
                    stroke="#94A3B8"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                />
                <line
                    x1="130"
                    y1="68"
                    x2="137"
                    y2="67"
                    stroke="#94A3B8"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                />
                <line
                    x1="130"
                    y1="70.5"
                    x2="136"
                    y2="71"
                    stroke="#94A3B8"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                />
            </g>
        );
    }

    if (themeKey === 'sao-joao') {
        return (
            <g fill="#78350F" opacity="0.65">
                <circle cx="92" cy="68" r="1.2" />
                <circle cx="96" cy="70.5" r="1.2" />
                <circle cx="98" cy="67.5" r="1.1" />
                <circle cx="126" cy="67.5" r="1.1" />
                <circle cx="128" cy="70.5" r="1.2" />
                <circle cx="132" cy="68" r="1.2" />
            </g>
        );
    }

    if (themeKey === 'christmas') {
        return (
            <path
                d="M92 75C96 87 104 92 112 92C120 92 128 87 132 75C126 79 119 80 112 80C105 80 98 79 92 75Z"
                fill="#FFFFFF"
                opacity="0.96"
            />
        );
    }

    return null;
}

export function WelcomeMascot({
    todayCount = 0,
    seasonalEnabled = true,
    seasonalOverride = 'auto',
    reducedMotion = false,
}: WelcomeMascotProps) {
    const uid = useId();
    const osReducedMotion = useReducedMotion();
    const disableMotion = reducedMotion || Boolean(osReducedMotion);

    const activeSeasonalTheme = useMemo(
        () => resolveActiveSeasonalTheme(seasonalEnabled, seasonalOverride),
        [seasonalEnabled, seasonalOverride],
    );

    const themeKey: MascotThemeKey = activeSeasonalTheme ?? 'default';
    const themeConfig = MASCOT_THEME_CONFIGS[themeKey];

    const [isWaving, setIsWaving] = useState(true);
    const [isHappy, setIsHappy] = useState(false);
    const [bubbleIndex, setBubbleIndex] = useState(0);
    const [showBubble, setShowBubble] = useState(true);
    const clickTimerRef = useRef<number | null>(null);

    useEffect(() => {
        if (disableMotion) return;
        const startTimer = window.setTimeout(() => {
            setIsWaving(true);
            setShowBubble(true);
            setBubbleIndex(0);
        }, 0);
        const waveTimer = window.setTimeout(() => setIsWaving(false), 2600);
        const bubbleTimer = window.setTimeout(() => setShowBubble(false), 4400);
        return () => {
            window.clearTimeout(startTimer);
            window.clearTimeout(waveTimer);
            window.clearTimeout(bubbleTimer);
        };
    }, [disableMotion, themeKey]);

    useEffect(() => {
        return () => {
            if (clickTimerRef.current !== null) {
                window.clearTimeout(clickTimerRef.current);
            }
        };
    }, []);

    const triggerGreeting = () => {
        setBubbleIndex((prev) => (prev + 1) % themeConfig.bubbles.length);
        setShowBubble(true);
        setIsWaving(true);
        setIsHappy(true);

        if (clickTimerRef.current !== null) {
            window.clearTimeout(clickTimerRef.current);
        }
        clickTimerRef.current = window.setTimeout(() => {
            setIsWaving(false);
            setIsHappy(false);
        }, 1800);
    };

    const bubbleText =
        bubbleIndex === 0 && themeKey === 'default' && todayCount > 0
            ? `${todayCount} ${todayCount === 1 ? 'atendimento' : 'atendimentos'} hoje!`
            : themeConfig.bubbles[bubbleIndex % themeConfig.bubbles.length];

    const coatGradId = `vertice-mascot-coat-${themeKey}-${uid}`;
    const haloGradId = `vertice-mascot-halo-${themeKey}-${uid}`;

    return (
        <div
            data-mascot-theme={themeKey}
            className="relative flex items-center justify-center pt-5 md:pt-0 select-none"
        >
            <AnimatePresence mode="wait">
                {showBubble && (
                    <motion.div
                        key={`${themeKey}-${bubbleText}`}
                        data-mascot-bubble="true"
                        initial={disableMotion ? false : { opacity: 0, y: 6, scale: 0.92 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={disableMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.94 }}
                        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        aria-live="polite"
                        className="pointer-events-none absolute -top-1 right-2 md:top-3 md:right-46.5 z-10 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap"
                    >
                        {bubbleText}
                        <span
                            aria-hidden="true"
                            className="absolute -bottom-1 right-6 h-2 w-2 rotate-45 border-b border-r border-slate-200/90 bg-white dark:border-slate-700 dark:bg-slate-800 md:hidden"
                        />
                        <span
                            aria-hidden="true"
                            className="hidden md:block absolute top-1/2 -right-1 -translate-y-1/2 h-2 w-2 rotate-45 border-t border-r border-slate-200/90 bg-white dark:border-slate-700 dark:bg-slate-800"
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            <motion.button
                type="button"
                onClick={triggerGreeting}
                onMouseEnter={() => {
                    if (!disableMotion) {
                        setIsWaving(true);
                        setIsHappy(true);
                        setShowBubble(true);
                    }
                }}
                onMouseLeave={() => {
                    setIsWaving(false);
                    setIsHappy(false);
                    setShowBubble(false);
                }}
                whileTap={disableMotion ? undefined : { scale: 0.96 }}
                aria-label={`Acenar para o ${themeConfig.characterName}`}
                title="Clique para cumprimentar"
                className="group relative flex h-39 w-48 sm:h-41.5 sm:w-52 items-center justify-center rounded-2xl focus-visible:outline-2 focus-visible:outline-brand-600 cursor-pointer"
            >
                <svg
                    viewBox="0 -12 220 192"
                    className="h-full w-full overflow-visible"
                    role="img"
                    aria-hidden="true"
                >
                    <defs>
                        <linearGradient id={haloGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop
                                offset="0%"
                                stopColor={themeConfig.haloStart}
                                stopOpacity="0.45"
                            />
                            <stop
                                offset="100%"
                                stopColor={themeConfig.haloEnd}
                                stopOpacity="0.14"
                            />
                        </linearGradient>
                        <linearGradient id={coatGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor={themeConfig.coatTop} />
                            <stop offset="100%" stopColor={themeConfig.coatBottom} />
                        </linearGradient>
                    </defs>

                    <circle cx="112" cy="96" r="64" fill={`url(#${haloGradId})`} />

                    <FloatingSeasonalProps themeKey={themeKey} disableMotion={disableMotion} />

                    <motion.ellipse
                        cx="112"
                        cy="160"
                        rx="38"
                        ry="7"
                        className="fill-slate-900/10 dark:fill-black/35"
                        animate={
                            disableMotion
                                ? undefined
                                : {
                                      scaleX: [1, 0.9, 1],
                                      opacity: [0.85, 0.55, 0.85],
                                  }
                        }
                        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                        style={{ originX: 0.5, originY: 0.5 }}
                    />

                    <motion.g
                        key={themeKey}
                        initial={disableMotion ? false : { y: 12, opacity: 0, scale: 0.92 }}
                        animate={
                            disableMotion
                                ? { y: 0, opacity: 1, scale: 1 }
                                : {
                                      y: isHappy ? [-4, -10, -4] : [0, -5, 0],
                                      opacity: 1,
                                      scale: 1,
                                  }
                        }
                        transition={
                            isHappy
                                ? { duration: 0.55, ease: 'easeInOut' }
                                : {
                                      opacity: { duration: 0.35 },
                                      scale: { type: 'spring', stiffness: 260, damping: 20 },
                                      y: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' },
                                  }
                        }
                    >
                        <rect
                            x="94"
                            y="138"
                            width="12"
                            height="16"
                            rx="6"
                            fill={themeConfig.shoeColor}
                        />
                        <rect
                            x="118"
                            y="138"
                            width="12"
                            height="16"
                            rx="6"
                            fill={themeConfig.shoeColor}
                        />

                        <motion.g
                            style={{ originX: 0.08, originY: 0.92 }}
                            animate={
                                disableMotion
                                    ? { rotate: -4 }
                                    : isWaving
                                      ? { rotate: [-14, 12, -16, 10, -14] }
                                      : { rotate: [-4, 6, -4] }
                            }
                            transition={
                                isWaving
                                    ? { duration: 1.15, repeat: Infinity, ease: 'easeInOut' }
                                    : { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
                            }
                        >
                            <path
                                d="M140 104C152 98 161 88 166 76"
                                fill="none"
                                stroke={`url(#${coatGradId})`}
                                strokeWidth="12"
                                strokeLinecap="round"
                            />
                            {themeKey === 'christmas' && (
                                <circle cx="164" cy="79" r="5" fill="#FFFFFF" opacity="0.95" />
                            )}
                            <circle cx="168" cy="72" r="7.5" fill="#FDE1C9" />
                        </motion.g>
                        {isWaving && !disableMotion && (
                            <motion.g
                                initial={{ opacity: 0 }}
                                animate={{ opacity: [0.3, 1, 0.3] }}
                                transition={{ duration: 0.8, repeat: Infinity }}
                                stroke={themeConfig.waveStroke}
                                strokeWidth="2"
                                strokeLinecap="round"
                                fill="none"
                            >
                                <path d="M178 62C181 65 182 69 181 73" />
                                <path d="M183 58C187 63 188 69 187 75" opacity="0.6" />
                            </motion.g>
                        )}

                        <rect
                            x="82"
                            y="92"
                            width="60"
                            height="52"
                            rx="22"
                            fill={`url(#${coatGradId})`}
                            stroke={themeKey === 'new-year' ? '#CBD5E1' : 'none'}
                            strokeWidth={themeKey === 'new-year' ? 1.2 : 0}
                        />

                        <OutfitDetails themeKey={themeKey} />

                        <g>
                            <path
                                d="M84 104C74 110 73 121 82 125"
                                fill="none"
                                stroke={`url(#${coatGradId})`}
                                strokeWidth="12"
                                strokeLinecap="round"
                            />
                            <HeldSeasonalProp themeKey={themeKey} />
                            <circle cx="83" cy="126" r="6" fill="#FDE1C9" />
                        </g>

                        <motion.g
                            style={{ originX: 0.5, originY: 0.9 }}
                            animate={
                                disableMotion
                                    ? undefined
                                    : isWaving
                                      ? { rotate: [0, 5, -2, 4, 0] }
                                      : { rotate: [-1.5, 2, -1.5] }
                            }
                            transition={{
                                duration: isWaving ? 1.4 : 4.2,
                                repeat: Infinity,
                                ease: 'easeInOut',
                            }}
                        >
                            {themeKey === 'easter' && (
                                <SeasonalHeadwear themeKey="easter" disableMotion={disableMotion} />
                            )}

                            <rect x="106" y="84" width="12" height="12" rx="5" fill="#F5CFAF" />
                            <circle cx="80" cy="63" r="7" fill="#F5CFAF" />
                            <circle cx="144" cy="63" r="7" fill="#F5CFAF" />

                            <rect x="82" y="34" width="60" height="56" rx="28" fill="#FDE1C9" />

                            <path
                                d="M80 56C80 37 94 26 113 26C131 26 144 37 144 55C144 55 137 45 124 44C111 43 102 48 92 47C85 46 82 52 80 56Z"
                                fill={themeKey === 'christmas' ? '#E2E8F0' : '#1E293B'}
                            />
                            {themeKey !== 'christmas' && (
                                <path
                                    d="M98 34C106 31 116 31 124 34"
                                    fill="none"
                                    stroke="#475569"
                                    strokeWidth="2.2"
                                    strokeLinecap="round"
                                />
                            )}

                            <ellipse
                                cx="95"
                                cy="69"
                                rx="5.5"
                                ry="3.2"
                                fill="#FDA4AF"
                                opacity="0.45"
                            />
                            <ellipse
                                cx="129"
                                cy="69"
                                rx="5.5"
                                ry="3.2"
                                fill="#FDA4AF"
                                opacity="0.45"
                            />

                            <SeasonalFaceOverlay themeKey={themeKey} />

                            {isHappy ? (
                                <g
                                    fill="none"
                                    stroke="#0F172A"
                                    strokeWidth="2.6"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <path d="M96 62C98 58 103 58 105 62" />
                                    <path d="M119 62C121 58 126 58 128 62" />
                                </g>
                            ) : (
                                <motion.g
                                    style={{ originX: 0.5, originY: 0.5 }}
                                    animate={
                                        disableMotion
                                            ? undefined
                                            : {
                                                  scaleY: [1, 1, 1, 0.08, 1, 1],
                                              }
                                    }
                                    transition={{
                                        duration: 4.2,
                                        repeat: Infinity,
                                        times: [0, 0.84, 0.88, 0.91, 0.94, 1],
                                        ease: 'easeInOut',
                                    }}
                                >
                                    <circle cx="101" cy="61" r="3.6" fill="#0F172A" />
                                    <circle cx="123" cy="61" r="3.6" fill="#0F172A" />
                                    <circle cx="102.3" cy="59.7" r="1.2" fill="#FFFFFF" />
                                    <circle cx="124.3" cy="59.7" r="1.2" fill="#FFFFFF" />
                                </motion.g>
                            )}

                            <path
                                d={
                                    isHappy
                                        ? 'M103 71C106 77 118 77 121 71'
                                        : 'M105 72C108 76 116 76 119 72'
                                }
                                fill="none"
                                stroke="#0F172A"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                            />

                            {themeKey !== 'easter' && (
                                <SeasonalHeadwear
                                    themeKey={themeKey}
                                    disableMotion={disableMotion}
                                />
                            )}
                        </motion.g>
                    </motion.g>
                </svg>
            </motion.button>
        </div>
    );
}

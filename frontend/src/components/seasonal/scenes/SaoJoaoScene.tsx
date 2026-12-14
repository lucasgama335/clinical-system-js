import { useMemo } from 'react';
import { getBuntingFlags } from '../../../utils/seasonal';

const BONFIRE_EMBERS = [
    { id: 1, right: '42px', size: 4.5, color: '#f97316', dur: 6.4, delay: -0.8, drift: -28 },
    { id: 2, right: '62px', size: 3.5, color: '#facc15', dur: 7.8, delay: -2.9, drift: -18 },
    { id: 3, right: '50px', size: 5, color: '#ef4444', dur: 8.5, delay: -4.2, drift: -42 },
    { id: 4, right: '76px', size: 3.5, color: '#fbbf24', dur: 6.9, delay: -1.7, drift: -24 },
    { id: 5, right: '36px', size: 4, color: '#f97316', dur: 9.1, delay: -5.6, drift: -36 },
    { id: 6, right: '58px', size: 3, color: '#fde047', dur: 7.2, delay: -3.5, drift: -14 },
    { id: 7, right: '68px', size: 4.5, color: '#ea580c', dur: 8.2, delay: -6.1, drift: -48 },
];

const JUNINA_BALLOONS = [
    {
        id: 1,
        left: '14%',
        size: 22,
        colorA: '#dc2626',
        colorB: '#facc15',
        dur: 19,
        delay: -4,
        drift: 26,
    },
    {
        id: 2,
        left: '78%',
        size: 26,
        colorA: '#2563eb',
        colorB: '#f97316',
        dur: 22,
        delay: -12,
        drift: -24,
    },
    {
        id: 3,
        left: '48%',
        size: 18,
        colorA: '#16a34a',
        colorB: '#fde047',
        dur: 24,
        delay: -17,
        drift: 18,
    },
];

export function SaoJoaoScene({ reducedMotion }: { reducedMotion: boolean }) {
    const topFlags = useMemo(() => getBuntingFlags('sao-joao', 24), []);
    const secondaryFlags = useMemo(() => getBuntingFlags('sao-joao', 18), []);

    return (
        <>
            {/* Crisscrossed Double-Arc Authentic Brazilian Bandeirinhas Juninas */}
            <div className="absolute top-0 inset-x-0 h-11 overflow-hidden">
                <svg viewBox="0 0 1440 48" preserveAspectRatio="none" className="h-full w-full">
                    {/* Back rustic cord (slight offset arc) */}
                    <path
                        d="M0 10 Q 240 24 480 8 T 960 8 T 1440 16"
                        fill="none"
                        className="stroke-amber-900/35 dark:stroke-amber-300/35"
                        strokeWidth="1.1"
                    />
                    {secondaryFlags.map((flag, i) => (
                        <g
                            key={`back-${flag.id}`}
                            transform={`translate(${flag.x + 14}, ${flag.y + 6}) rotate(${-flag.rotationDeg})`}
                            opacity="0.58"
                        >
                            <polygon
                                points="-7,0 7,0 7,12 0,7.5 -7,12"
                                fill={secondaryFlags[(i + 2) % secondaryFlags.length].color}
                            />
                        </g>
                    ))}

                    {/* Front main rustic cord */}
                    <path
                        d="M0 3 Q 180 18 360 4 T 720 4 T 1080 4 T 1440 9"
                        fill="none"
                        className="stroke-amber-900/55 dark:stroke-amber-300/55"
                        strokeWidth="1.4"
                    />
                    {topFlags.map((flag) => (
                        <g
                            key={`front-${flag.id}`}
                            transform={`translate(${flag.x}, ${flag.y}) rotate(${flag.rotationDeg})`}
                        >
                            <polygon
                                points="-9,0 9,0 9,15 0,9.5 -9,15"
                                fill={flag.color}
                                fillOpacity="0.86"
                            />
                        </g>
                    ))}
                </svg>
            </div>

            {/* Authorial Bottom-Right Fogueira Junina (Crossed Logs + Flickering Warm Flames) */}
            <div className="fixed bottom-0 right-4 sm:right-8 h-24 w-28 sm:h-28 sm:w-32">
                <svg viewBox="0 0 120 110" fill="none" className="h-full w-full">
                    {/* Warm radial hearth aura */}
                    <ellipse cx="60" cy="84" rx="46" ry="24" fill="#f97316" fillOpacity="0.16" />

                    {/* Animated layered flames */}
                    <g className={reducedMotion ? undefined : 'seasonal-flame-flicker'}>
                        <path
                            d="M60 22 C 74 42, 82 58, 76 76 C 72 86, 48 86, 44 76 C 38 58, 46 42, 60 22 Z"
                            fill="#ea580c"
                            fillOpacity="0.82"
                        />
                        <path
                            d="M60 36 C 69 50, 73 62, 69 76 C 66 83, 54 83, 51 76 C 47 62, 51 50, 60 36 Z"
                            fill="#f59e0b"
                            fillOpacity="0.9"
                        />
                        <path
                            d="M60 52 C 65 61, 67 69, 64 77 C 62 81, 58 81, 56 77 C 53 69, 55 61, 60 52 Z"
                            fill="#fef08a"
                            fillOpacity="0.95"
                        />
                    </g>

                    {/* Stacked crossed logs (fogueira junina) */}
                    <rect
                        x="24"
                        y="84"
                        width="72"
                        height="10"
                        rx="5"
                        transform="rotate(-12 60 89)"
                        fill="#78350f"
                    />
                    <rect
                        x="24"
                        y="84"
                        width="72"
                        height="10"
                        rx="5"
                        transform="rotate(12 60 89)"
                        fill="#92400e"
                    />
                    <rect x="30" y="92" width="60" height="9" rx="4.5" fill="#713f12" />
                    <circle cx="90" cy="96.5" r="3.6" fill="#d97706" fillOpacity="0.55" />
                </svg>
            </div>

            {/* Rising Bonfire Embers + Gently Ascending Striped Balões Juninos */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {BONFIRE_EMBERS.map((e) => (
                        <span
                            key={e.id}
                            className="seasonal-ember-rise absolute bottom-12 rounded-full"
                            style={{
                                right: e.right,
                                width: `${e.size}px`,
                                height: `${e.size}px`,
                                backgroundColor: e.color,
                                boxShadow: `0 0 8px ${e.color}`,
                                animationDuration: `${e.dur}s`,
                                animationDelay: `${e.delay}s`,
                                ['--drift-x' as string]: `${e.drift}px`,
                            }}
                        />
                    ))}

                    {JUNINA_BALLOONS.map((b) => (
                        <svg
                            key={b.id}
                            width={b.size}
                            height={Math.round(b.size * 1.45)}
                            viewBox="0 0 26 38"
                            fill="none"
                            className="seasonal-balloon-float absolute bottom-0"
                            style={{
                                left: b.left,
                                animationDuration: `${b.dur}s`,
                                animationDelay: `${b.delay}s`,
                                ['--drift-x' as string]: `${b.drift}px`,
                            }}
                        >
                            <path
                                d="M13 2 L 24 14 L 18 28 H 8 L 2 14 L 13 2 Z"
                                fill={b.colorA}
                                fillOpacity="0.65"
                            />
                            <path
                                d="M13 2 L 18 14 L 15 28 H 11 L 8 14 L 13 2 Z"
                                fill={b.colorB}
                                fillOpacity="0.72"
                            />
                            <rect x="9.5" y="28" width="7" height="2.4" rx="0.8" fill="#78350f" />
                            {/* Paper tassels */}
                            <path
                                d="M10.5 31 L 9 36 M13 31 V 37 M15.5 31 L 17 36"
                                stroke={b.colorB}
                                strokeWidth="1.2"
                                strokeLinecap="round"
                            />
                        </svg>
                    ))}
                </div>
            )}
        </>
    );
}

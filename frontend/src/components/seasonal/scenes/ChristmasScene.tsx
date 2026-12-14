import { useMemo } from 'react';
import { getGarlandBulbs, getSeasonalParticles } from '../../../utils/seasonal';

function SnowflakeCrystal({ size }: { size: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
        >
            <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
            <path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M4.5 9.5L7 12l-2.5 2.5M19.5 9.5L17 12l2.5 2.5" />
        </svg>
    );
}

function PineHollyCorner({ mirror = false }: { mirror?: boolean }) {
    return (
        <svg
            viewBox="0 0 130 76"
            fill="none"
            className={`absolute top-0 ${mirror ? 'right-0 -scale-x-100' : 'left-0'} h-16 w-28 sm:h-20 sm:w-32 opacity-85 dark:opacity-80`}
        >
            {/* Evergreen pine bough */}
            <path
                d="M-4 6 C 28 12, 62 14, 108 4"
                stroke="#15803d"
                strokeWidth="2.2"
                strokeLinecap="round"
            />
            <path
                d="M12 8 L 24 22 M22 9 L 36 24 M34 10 L 48 25 M48 11 L 60 24 M64 10 L 74 22 M78 8 L 88 18 M20 8 L 32 0 M38 10 L 52 1 M58 10 L 72 2"
                stroke="#166534"
                strokeWidth="1.8"
                strokeLinecap="round"
            />
            <path
                d="M16 10 L 20 26 M40 12 L 42 28 M68 10 L 70 25"
                stroke="#22c55e"
                strokeOpacity="0.65"
                strokeWidth="1.4"
                strokeLinecap="round"
            />
            {/* Holly leaves & crimson berries */}
            <path d="M22 14 C 16 24, 24 34, 34 28 C 30 22, 28 16, 22 14 Z" fill="#15803d" />
            <path d="M30 14 C 38 18, 44 26, 36 32 C 32 26, 28 20, 30 14 Z" fill="#166534" />
            <circle cx="28" cy="18" r="3.4" fill="#dc2626" />
            <circle cx="34" cy="21" r="3" fill="#ef4444" />
            <circle cx="26" cy="24" r="2.8" fill="#b91c1c" />
            <circle cx="27" cy="17" r="0.9" fill="#ffffff" fillOpacity="0.8" />
        </svg>
    );
}

export function ChristmasScene({ reducedMotion }: { reducedMotion: boolean }) {
    const bulbs = useMemo(() => getGarlandBulbs('christmas', 22), []);
    const flakes = useMemo(() => getSeasonalParticles('christmas', 24), []);

    return (
        <>
            {/* Evergreen Pine & Holly Berry Corner Accent (top-right, clear of sidebar logo) */}
            <PineHollyCorner mirror />

            {/* Warm Twinkling Fairy-Light Wire across the Top Edge */}
            <div className="absolute top-0 inset-x-0 h-7 overflow-hidden">
                <svg viewBox="0 0 1440 30" preserveAspectRatio="none" className="h-full w-full">
                    <path
                        d="M0 3 Q 160 15 320 4 T 640 4 T 960 4 T 1280 4 T 1440 10"
                        fill="none"
                        className="stroke-slate-400/50 dark:stroke-slate-600/70"
                        strokeWidth="1.2"
                    />
                    {bulbs.map((bulb) => (
                        <g key={bulb.id} transform={`translate(${bulb.x}, ${bulb.y})`}>
                            <rect
                                x="-1.6"
                                y="-3.5"
                                width="3.2"
                                height="2.6"
                                rx="0.6"
                                className="fill-slate-500/70 dark:fill-slate-400/70"
                            />
                            <circle
                                cx="0"
                                cy="2.2"
                                r="6"
                                fill={bulb.glow}
                                className={reducedMotion ? 'opacity-30' : 'seasonal-glow'}
                                style={
                                    reducedMotion
                                        ? undefined
                                        : {
                                              animationDuration: `${bulb.durationSec}s`,
                                              animationDelay: `${bulb.delaySec}s`,
                                          }
                                }
                            />
                            <ellipse
                                cx="0"
                                cy="2.2"
                                rx="2.6"
                                ry="3.6"
                                fill={bulb.color}
                                className={reducedMotion ? 'opacity-85' : 'seasonal-twinkle'}
                                style={
                                    reducedMotion
                                        ? undefined
                                        : {
                                              animationDuration: `${bulb.durationSec}s`,
                                              animationDelay: `${bulb.delaySec}s`,
                                          }
                                }
                            />
                        </g>
                    ))}
                </svg>
            </div>

            {/* Whisper-thin icy frost shimmer along bottom rim */}
            <div className="absolute bottom-0 inset-x-0 h-8 bg-linear-to-t from-sky-200/18 to-transparent dark:from-sky-300/10" />

            {/* Multi-depth Crystalline Snowfall */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {flakes.map((f) => (
                        <span
                            key={f.id}
                            className="seasonal-snowfall absolute top-0 left-0 text-sky-500/55 dark:text-sky-100/65"
                            style={{
                                left: `${f.leftPercent}%`,
                                opacity: f.opacity,
                                animationDuration: `${f.durationSec}s`,
                                animationDelay: `${f.delaySec}s`,
                                ['--drift-x' as string]: `${f.driftPx}px`,
                            }}
                        >
                            {f.shapeIndex === 0 ? (
                                <SnowflakeCrystal size={f.sizePx} />
                            ) : (
                                <span
                                    className="block rounded-full bg-sky-400/60 dark:bg-white/75"
                                    style={{ width: `${f.sizePx}px`, height: `${f.sizePx}px` }}
                                />
                            )}
                        </span>
                    ))}
                </div>
            )}
        </>
    );
}

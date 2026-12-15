const SWOOPING_BATS = [
    { id: 1, top: '12%', size: 24, dur: 15.5, delay: -2.2, waveY: 28 },
    { id: 2, top: '21%', size: 18, dur: 18.2, delay: -7.6, waveY: -22 },
    { id: 3, top: '34%', size: 21, dur: 16.8, delay: -11.4, waveY: 24 },
    { id: 4, top: '17%', size: 15, dur: 20.0, delay: -14.8, waveY: -18 },
];

export function HalloweenScene({ reducedMotion }: { reducedMotion: boolean }) {
    return (
        <>
            {/* Top-Left Delicate Corner Cobweb (compact so sidebar logo stays crisp) */}
            <div className="absolute top-0 left-0 h-16 w-16">
                <svg viewBox="0 0 80 80" fill="none" className="h-full w-full">
                    <g className="stroke-slate-400/45 dark:stroke-slate-400/35" strokeWidth="1">
                        <path d="M0 0 L 76 14 M0 0 L 62 44 M0 0 L 40 66 M0 0 L 14 76" />
                        <path d="M20 4 Q 16 14 12 17 Q 7 20 3 20" />
                        <path d="M42 8 Q 34 26 24 34 Q 14 42 7 42" />
                        <path d="M64 12 Q 52 38 38 50 Q 24 62 11 64" />
                    </g>
                </svg>
            </div>

            {/* Top-Right Cobweb with Gently Dangling Little Spider */}
            <div className="absolute top-0 right-0 h-32 w-32">
                <svg viewBox="0 0 128 128" fill="none" className="h-full w-full">
                    <g className="stroke-slate-400/45 dark:stroke-slate-400/35" strokeWidth="1">
                        <path d="M128 0 L 10 22 M128 0 L 32 68 M128 0 L 66 104 M128 0 L 104 118" />
                        <path d="M102 5 Q 106 18 112 22 Q 118 26 123 26" />
                        <path d="M74 10 Q 84 34 96 44 Q 108 54 118 54" />
                        <path d="M44 16 Q 60 50 78 66 Q 96 82 112 84" />
                    </g>

                    {/* Silk thread + cute stylized spider bobbing gently on far right */}
                    <g className={reducedMotion ? undefined : 'seasonal-spider-bob'}>
                        <line
                            x1="98"
                            y1="38"
                            x2="98"
                            y2="76"
                            className="stroke-slate-400/55 dark:stroke-slate-300/45"
                            strokeWidth="0.9"
                        />
                        <circle
                            cx="98"
                            cy="80"
                            r="4.6"
                            fill="#1e1b4b"
                            className="dark:fill-slate-200"
                        />
                        <circle
                            cx="98"
                            cy="85.2"
                            r="2.6"
                            fill="#312e81"
                            className="dark:fill-slate-300"
                        />
                        <path
                            d="M93.5 79 L 88 76 M93.5 81 L 87.5 82 M94.5 83 L 89 87 M102.5 79 L 108 76 M102.5 81 L 108.5 82 M101.5 83 L 107 87"
                            stroke="#312e81"
                            className="dark:stroke-slate-300"
                            strokeWidth="1.1"
                            strokeLinecap="round"
                        />
                        <circle cx="96.8" cy="85.5" r="0.7" fill="#f97316" />
                        <circle cx="99.2" cy="85.5" r="0.7" fill="#f97316" />
                    </g>
                </svg>
            </div>

            {/* Bottom-Right Glowing Harvest Moon & Silhouetted Night Cloud (clear of topbar avatar) */}
            <div className="fixed bottom-3 right-5 sm:right-8 h-24 w-28 sm:h-28 sm:w-32">
                <svg viewBox="0 0 128 112" fill="none" className="h-full w-full">
                    {/* Outer atmospheric halo */}
                    <circle cx="72" cy="52" r="42" fill="#f59e0b" fillOpacity="0.12" />
                    <circle cx="72" cy="52" r="28" fill="#fbbf24" fillOpacity="0.2" />
                    {/* Luminous Harvest Moon */}
                    <circle cx="72" cy="52" r="22" fill="#fde68a" fillOpacity="0.82" />
                    <circle cx="65" cy="47" r="3.6" fill="#f59e0b" fillOpacity="0.22" />
                    <circle cx="79" cy="57" r="4.8" fill="#f59e0b" fillOpacity="0.18" />
                    <circle cx="73" cy="41" r="2.4" fill="#f59e0b" fillOpacity="0.2" />
                    {/* Tiny bat silhouette crossing moon */}
                    <path
                        d="M58 48 C 56 46, 53 45.5, 50 47 C 52 48, 52.5 49.5, 50.5 50.5 C 53.5 50.2, 55.5 51.2, 58 52.2 C 60.5 51.2, 62.5 50.2, 65.5 50.5 C 63.5 49.5, 64 48, 66 47 C 63 45.5, 60 46, 58 48 Z"
                        fill="#3b0764"
                        fillOpacity="0.78"
                    />
                    {/* Subtle drifting mist cloud across lower moon */}
                    <path
                        d="M32 74 H 108 C 112 74, 114 69, 109 67 C 107 62, 99 61, 94 64 C 88 58, 74 58, 69 65 C 61 63, 52 65, 49 69 C 39 68, 30 70, 32 74 Z"
                        className="fill-purple-900/25 dark:fill-purple-300/20"
                    />
                </svg>
            </div>

            {/* Subtle Bottom Horizon Violet/Amber Night Mist */}
            <div className="absolute bottom-0 inset-x-0 h-16 bg-linear-to-t from-purple-700/10 via-orange-500/4 to-transparent dark:from-purple-600/16 dark:via-orange-500/6" />

            {/* Horizontally Swooping Bat Silhouettes across the upper sky */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {SWOOPING_BATS.map((bat) => (
                        <svg
                            key={bat.id}
                            width={bat.size + 8}
                            height={bat.size}
                            viewBox="0 0 32 18"
                            fill="none"
                            className="seasonal-bat-swoop absolute left-0 text-purple-950/65 dark:text-purple-200/55"
                            style={{
                                top: bat.top,
                                animationDuration: `${bat.dur}s`,
                                animationDelay: `${bat.delay}s`,
                                ['--wave-y' as string]: `${bat.waveY}px`,
                            }}
                        >
                            <path
                                d="M16 6.5 C 14 4, 10 2, 4.5 3.8 C 6.6 6, 6.2 8.8, 2.5 10.4 C 6.8 10, 9.6 11.8, 11.2 14.2 C 12.8 12.5, 14.2 12, 16 13.4 C 17.8 12, 19.2 12.5, 20.8 14.2 C 22.4 11.8, 25.2 10, 29.5 10.4 C 25.8 8.8, 25.4 6, 27.5 3.8 C 22 2, 18 4, 16 6.5 Z"
                                fill="currentColor"
                            />
                        </svg>
                    ))}
                </div>
            )}
        </>
    );
}

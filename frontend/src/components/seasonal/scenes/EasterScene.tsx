const SPRING_PETALS = [
    { id: 1, left: '10%', size: 12, color: '#f9a8d4', dur: 12.4, delay: -2.1, drift: 56 },
    { id: 2, left: '26%', size: 10, color: '#c4b5fd', dur: 14.2, delay: -6.8, drift: 48 },
    { id: 3, left: '44%', size: 13, color: '#fbcfe8', dur: 13.1, delay: -4.4, drift: 64 },
    { id: 4, left: '62%', size: 11, color: '#fde68a', dur: 15.0, delay: -8.9, drift: 52 },
    { id: 5, left: '78%', size: 12, color: '#a7f3d0', dur: 12.8, delay: -1.6, drift: 60 },
    { id: 6, left: '88%', size: 10, color: '#f9a8d4', dur: 14.6, delay: -5.5, drift: 44 },
    { id: 7, left: '34%', size: 9, color: '#93c5fd', dur: 13.8, delay: -9.4, drift: 54 },
    { id: 8, left: '70%', size: 11, color: '#ddd6fe', dur: 11.9, delay: -3.2, drift: 58 },
];

export function EasterScene({ reducedMotion }: { reducedMotion: boolean }) {
    return (
        <>
            {/* Minimalist Top-Left Botanical Spring Sprig */}
            <svg
                viewBox="0 0 140 84"
                fill="none"
                className="absolute top-0 left-0 h-20 w-36 opacity-75 dark:opacity-65"
            >
                <path
                    d="M-6 8 C 28 18, 62 24, 112 16"
                    stroke="#10b981"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeOpacity="0.65"
                />
                <path
                    d="M24 15 C 32 4, 44 4, 40 16 C 34 18, 28 18, 24 15 Z"
                    fill="#34d399"
                    fillOpacity="0.6"
                />
                <path
                    d="M56 20 C 64 30, 76 30, 72 19 C 66 17, 60 17, 56 20 Z"
                    fill="#34d399"
                    fillOpacity="0.55"
                />
                <path
                    d="M84 18 C 92 8, 104 8, 100 18 C 94 20, 88 20, 84 18 Z"
                    fill="#34d399"
                    fillOpacity="0.6"
                />
                {/* Delicate pastel buds */}
                <circle cx="48" cy="14" r="3.4" fill="#f472b6" fillOpacity="0.78" />
                <circle cx="80" cy="23" r="3.2" fill="#a78bfa" fillOpacity="0.78" />
                <circle cx="114" cy="16" r="3.8" fill="#fbbf24" fillOpacity="0.82" />
            </svg>

            {/* Authorial Bottom-Right Peekaboo Easter Garden Vignette (Bunny + Eggs + Grass) */}
            <div className="fixed bottom-0 right-4 sm:right-8 h-24 w-48 sm:h-28 sm:w-56">
                <svg viewBox="0 0 220 110" fill="none" className="h-full w-full">
                    {/* Peeking Bunny behind the meadow */}
                    <g className={reducedMotion ? undefined : 'seasonal-bunny-peek'}>
                        {/* Left ear */}
                        <ellipse
                            cx="148"
                            cy="46"
                            rx="8.5"
                            ry="24"
                            transform="rotate(-12 148 46)"
                            fill="#ffffff"
                            stroke="#cbd5e1"
                            strokeWidth="1.3"
                        />
                        <ellipse
                            cx="148.5"
                            cy="47"
                            rx="4.2"
                            ry="15"
                            transform="rotate(-12 148.5 47)"
                            fill="#fbcfe8"
                        />
                        {/* Right ear */}
                        <ellipse
                            cx="172"
                            cy="46"
                            rx="8.5"
                            ry="24"
                            transform="rotate(11 172 46)"
                            fill="#ffffff"
                            stroke="#cbd5e1"
                            strokeWidth="1.3"
                        />
                        <ellipse
                            cx="171.5"
                            cy="47"
                            rx="4.2"
                            ry="15"
                            transform="rotate(11 171.5 47)"
                            fill="#fbcfe8"
                        />
                        {/* Peeking bunny head */}
                        <circle
                            cx="160"
                            cy="78"
                            r="22"
                            fill="#ffffff"
                            stroke="#cbd5e1"
                            strokeWidth="1.3"
                        />
                        <circle cx="152.5" cy="75" r="2.2" fill="#334155" />
                        <circle cx="167.5" cy="75" r="2.2" fill="#334155" />
                        <ellipse cx="160" cy="80.5" rx="3" ry="2" fill="#f472b6" />
                    </g>

                    {/* Decorated Pastel Easter Egg #1 (left) */}
                    <g transform="translate(86, 68) rotate(-8)">
                        <ellipse
                            cx="12"
                            cy="17"
                            rx="11"
                            ry="14.5"
                            fill="#c4b5fd"
                            stroke="#a78bfa"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M2 15 L 7 11 L 12 15 L 17 11 L 22 15"
                            stroke="#ffffff"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        <circle cx="7.5" cy="22" r="1.6" fill="#fef08a" />
                        <circle cx="12" cy="22" r="1.6" fill="#fef08a" />
                        <circle cx="16.5" cy="22" r="1.6" fill="#fef08a" />
                    </g>

                    {/* Decorated Pastel Easter Egg #2 (center) */}
                    <g transform="translate(114, 74) rotate(9)">
                        <ellipse
                            cx="10"
                            cy="14"
                            rx="9.5"
                            ry="12.5"
                            fill="#fbcfe8"
                            stroke="#f472b6"
                            strokeWidth="1.2"
                        />
                        <path d="M1.5 14 H 18.5" stroke="#ffffff" strokeWidth="2.4" />
                        <circle cx="6.5" cy="9" r="1.4" fill="#60a5fa" />
                        <circle cx="13.5" cy="9" r="1.4" fill="#60a5fa" />
                    </g>

                    {/* Botanical Spring Grass Foreground */}
                    <path
                        d="M36 110 Q 50 86 62 110 M52 110 Q 68 78 80 110 M74 110 Q 86 84 96 110 M98 110 Q 112 88 124 110 M122 110 Q 138 82 152 110 M148 110 Q 162 86 174 110 M168 110 Q 186 78 200 110 M188 110 Q 204 88 216 110"
                        stroke="#10b981"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeOpacity="0.55"
                    />
                    <path
                        d="M30 110 C 66 94, 152 92, 220 110 Z"
                        fill="#10b981"
                        fillOpacity="0.22"
                    />
                    {/* Tiny meadow blossoms */}
                    <circle cx="66" cy="96" r="2.8" fill="#fbbf24" fillOpacity="0.85" />
                    <circle cx="136" cy="97" r="2.6" fill="#f472b6" fillOpacity="0.85" />
                    <circle cx="192" cy="94" r="2.8" fill="#a78bfa" fillOpacity="0.85" />
                </svg>
            </div>

            {/* Organic Drifting Spring Blossom Petals */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {SPRING_PETALS.map((p) => (
                        <svg
                            key={p.id}
                            width={p.size}
                            height={Math.round(p.size * 1.35)}
                            viewBox="0 0 16 22"
                            fill="none"
                            className="seasonal-petal-drift absolute top-0"
                            style={{
                                left: p.left,
                                animationDuration: `${p.dur}s`,
                                animationDelay: `${p.delay}s`,
                                ['--drift-x' as string]: `${p.drift}px`,
                            }}
                        >
                            <path
                                d="M8 1 C 14 5, 15 14, 8 21 C 1 14, 2 5, 8 1 Z"
                                fill={p.color}
                                fillOpacity="0.72"
                            />
                        </svg>
                    ))}
                </div>
            )}
        </>
    );
}

const CONFETTI_PIECES = [
    {
        id: 1,
        left: '12%',
        w: 9,
        h: 4,
        color: '#16a34a',
        dur: 8.6,
        delay: -1.4,
        drift: 48,
        shape: 'ribbon',
    },
    {
        id: 2,
        left: '22%',
        w: 6,
        h: 6,
        color: '#eab308',
        dur: 10.2,
        delay: -4.1,
        drift: 36,
        shape: 'diamond',
    },
    {
        id: 3,
        left: '34%',
        w: 10,
        h: 4,
        color: '#ec4899',
        dur: 9.4,
        delay: -6.8,
        drift: 54,
        shape: 'ribbon',
    },
    {
        id: 4,
        left: '46%',
        w: 6,
        h: 6,
        color: '#0284c7',
        dur: 11.0,
        delay: -2.9,
        drift: 42,
        shape: 'circle',
    },
    {
        id: 5,
        left: '58%',
        w: 9,
        h: 4,
        color: '#9333ea',
        dur: 8.9,
        delay: -5.3,
        drift: 50,
        shape: 'ribbon',
    },
    {
        id: 6,
        left: '68%',
        w: 7,
        h: 7,
        color: '#f97316',
        dur: 10.6,
        delay: -7.7,
        drift: 40,
        shape: 'diamond',
    },
    {
        id: 7,
        left: '78%',
        w: 10,
        h: 4,
        color: '#16a34a',
        dur: 9.2,
        delay: -3.2,
        drift: 44,
        shape: 'ribbon',
    },
    {
        id: 8,
        left: '86%',
        w: 6,
        h: 6,
        color: '#eab308',
        dur: 11.4,
        delay: -8.5,
        drift: 32,
        shape: 'circle',
    },
    {
        id: 9,
        left: '16%',
        w: 8,
        h: 4,
        color: '#ec4899',
        dur: 12.0,
        delay: -9.1,
        drift: 58,
        shape: 'ribbon',
    },
    {
        id: 10,
        left: '52%',
        w: 6,
        h: 6,
        color: '#0284c7',
        dur: 9.8,
        delay: -0.8,
        drift: 46,
        shape: 'diamond',
    },
    {
        id: 11,
        left: '73%',
        w: 9,
        h: 4,
        color: '#9333ea',
        dur: 10.4,
        delay: -4.9,
        drift: 52,
        shape: 'ribbon',
    },
    {
        id: 12,
        left: '92%',
        w: 7,
        h: 7,
        color: '#ec4899',
        dur: 8.8,
        delay: -2.2,
        drift: 30,
        shape: 'circle',
    },
];

function CoiledSerpentines({
    mirror = false,
    reducedMotion,
}: {
    mirror?: boolean;
    reducedMotion: boolean;
}) {
    return (
        <svg
            viewBox="0 0 180 140"
            fill="none"
            className={`absolute top-0 ${mirror ? 'right-0 -scale-x-100' : 'left-0'} h-32 w-40 sm:h-36 sm:w-44 ${
                reducedMotion ? '' : 'seasonal-serpentine-bob'
            }`}
        >
            {/* Coiled emerald serpentine */}
            <path
                d="M22 -4 C 6 18, 42 26, 24 48 C 8 68, 40 78, 22 102"
                stroke="#16a34a"
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeOpacity="0.72"
            />
            {/* Coiled carnival gold serpentine */}
            <path
                d="M66 -4 C 48 16, 84 26, 62 46 C 46 62, 74 74, 58 92"
                stroke="#eab308"
                strokeWidth="3.8"
                strokeLinecap="round"
                strokeOpacity="0.78"
            />
            {/* Coiled magenta serpentine */}
            <path
                d="M110 -4 C 94 14, 128 24, 110 42 C 96 56, 120 64, 108 78"
                stroke="#ec4899"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeOpacity="0.72"
            />
            {/* Coiled royal violet accent curl */}
            <path
                d="M148 -4 C 136 12, 162 20, 148 36"
                stroke="#9333ea"
                strokeWidth="3"
                strokeLinecap="round"
                strokeOpacity="0.65"
            />
            {/* Crisp confetti dots tucked near the coils */}
            <circle cx="44" cy="24" r="3" fill="#0284c7" fillOpacity="0.7" />
            <circle cx="90" cy="34" r="2.5" fill="#f97316" fillOpacity="0.75" />
            <rect
                x="128"
                y="20"
                width="6"
                height="3.5"
                rx="1"
                transform="rotate(24 128 20)"
                fill="#16a34a"
                fillOpacity="0.7"
            />
        </svg>
    );
}

export function CarnivalScene({ reducedMotion }: { reducedMotion: boolean }) {
    return (
        <>
            {/* Coiled Hanging Paper Serpentines framing the right side cleanly */}
            <CoiledSerpentines mirror reducedMotion={reducedMotion} />

            {/* Subtle colorful curling ribbon trail along the top rim */}
            <svg
                viewBox="0 0 1440 24"
                preserveAspectRatio="none"
                fill="none"
                className="absolute top-0 inset-x-0 h-5 w-full opacity-70"
            >
                <path
                    d="M0 6 Q 90 16 180 6 T 360 6 T 540 6 T 720 6 T 900 6 T 1080 6 T 1260 6 T 1440 6"
                    stroke="#eab308"
                    strokeWidth="2"
                    strokeDasharray="16 14"
                    strokeLinecap="round"
                />
                <path
                    d="M0 10 Q 110 2 220 11 T 440 11 T 660 11 T 880 11 T 1100 11 T 1320 11 T 1440 8"
                    stroke="#ec4899"
                    strokeWidth="1.6"
                    strokeDasharray="12 18"
                    strokeLinecap="round"
                />
            </svg>

            {/* Subtle feathered Carnival mask watermark tucked in bottom-right corner */}
            <svg
                viewBox="0 0 130 90"
                fill="none"
                className="hidden sm:block absolute bottom-3 right-5 h-20 w-28 opacity-25 dark:opacity-35"
            >
                {/* Plumed feathers */}
                <path d="M74 44 C 86 18, 108 8, 122 14 C 116 32, 98 44, 78 48 Z" fill="#ec4899" />
                <path d="M68 42 C 76 14, 94 4, 106 8 C 102 26, 88 38, 72 46 Z" fill="#eab308" />
                <path d="M62 42 C 66 18, 78 8, 88 10 C 86 24, 76 36, 66 44 Z" fill="#16a34a" />
                {/* Venetian mask silhouette */}
                <path
                    d="M14 54 C 14 38, 32 34, 48 42 C 56 46, 64 46, 72 42 C 88 34, 106 38, 106 54 C 106 72, 88 82, 70 74 C 63 71, 57 71, 50 74 C 32 82, 14 72, 14 54 Z"
                    fill="#7c3aed"
                    stroke="#facc15"
                    strokeWidth="2.2"
                />
                <ellipse
                    cx="40"
                    cy="56"
                    rx="10"
                    ry="6"
                    fill="currentColor"
                    className="text-slate-100 dark:text-slate-950"
                />
                <ellipse
                    cx="80"
                    cy="56"
                    rx="10"
                    ry="6"
                    fill="currentColor"
                    className="text-slate-100 dark:text-slate-950"
                />
            </svg>

            {/* Diagonal Wind-Swept Confetti Parade */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {CONFETTI_PIECES.map((c) => (
                        <span
                            key={c.id}
                            className="seasonal-confetti-tumble absolute top-0"
                            style={{
                                left: c.left,
                                animationDuration: `${c.dur}s`,
                                animationDelay: `${c.delay}s`,
                                ['--drift-x' as string]: `${c.drift}px`,
                            }}
                        >
                            {c.shape === 'ribbon' && (
                                <span
                                    className="block rounded-xs"
                                    style={{
                                        width: `${c.w}px`,
                                        height: `${c.h}px`,
                                        backgroundColor: c.color,
                                    }}
                                />
                            )}
                            {c.shape === 'diamond' && (
                                <span
                                    className="block rotate-45 rounded-[1px]"
                                    style={{
                                        width: `${c.w}px`,
                                        height: `${c.h}px`,
                                        backgroundColor: c.color,
                                    }}
                                />
                            )}
                            {c.shape === 'circle' && (
                                <span
                                    className="block rounded-full"
                                    style={{
                                        width: `${c.w}px`,
                                        height: `${c.h}px`,
                                        backgroundColor: c.color,
                                    }}
                                />
                            )}
                        </span>
                    ))}
                </div>
            )}
        </>
    );
}

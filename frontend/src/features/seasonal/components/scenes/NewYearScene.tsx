interface FireworkBurstSpec {
    id: string;
    positionClass: string;
    size: number;
    primaryColor: string;
    secondaryColor: string;
    durationSec: number;
    delaySec: number;
}

const FIREWORK_BURSTS: FireworkBurstSpec[] = [
    {
        id: 'fw-br-1',
        positionClass: 'bottom-6 right-6 sm:right-10',
        size: 136,
        primaryColor: '#f59e0b',
        secondaryColor: '#fef08a',
        durationSec: 4.4,
        delaySec: 0,
    },
    {
        id: 'fw-br-2',
        positionClass: 'bottom-28 right-24 sm:right-36',
        size: 92,
        primaryColor: '#38bdf8',
        secondaryColor: '#bae6fd',
        durationSec: 5.1,
        delaySec: 1.7,
    },
    {
        id: 'fw-tc-1',
        positionClass: 'hidden sm:block top-0 left-[54%]',
        size: 74,
        primaryColor: '#eab308',
        secondaryColor: '#fde68a',
        durationSec: 4.9,
        delaySec: 2.6,
    },
];

const CHAMPAGNE_BUBBLES = [
    { id: 1, left: '2.5%', size: 7, dur: 9.2, delay: -2.1, drift: 8 },
    { id: 2, left: '5.5%', size: 4.5, dur: 11.4, delay: -6.4, drift: -6 },
    { id: 3, left: '8.2%', size: 6, dur: 10.1, delay: -4.2, drift: 10 },
    { id: 4, left: '91.5%', size: 5.5, dur: 9.8, delay: -1.5, drift: -9 },
    { id: 5, left: '94.2%', size: 8, dur: 11.8, delay: -5.3, drift: 7 },
    { id: 6, left: '96.8%', size: 4.5, dur: 8.6, delay: -3.7, drift: -8 },
    { id: 7, left: '93.0%', size: 6.5, dur: 12.6, delay: -8.1, drift: 5 },
    { id: 8, left: '4.0%', size: 5, dur: 12.1, delay: -7.5, drift: 9 },
    { id: 9, left: '95.6%', size: 5, dur: 10.5, delay: -0.9, drift: -5 },
    { id: 10, left: '6.8%', size: 7.5, dur: 13.0, delay: -9.2, drift: -7 },
];

const RAY_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

function FireworkBurstSvg({
    spec,
    reducedMotion,
}: {
    spec: FireworkBurstSpec;
    reducedMotion: boolean;
}) {
    return (
        <svg
            width={spec.size}
            height={spec.size}
            viewBox="0 0 120 120"
            fill="none"
            className={`absolute ${spec.positionClass} ${
                reducedMotion ? 'opacity-45' : 'seasonal-firework'
            }`}
            style={
                reducedMotion
                    ? undefined
                    : {
                          animationDuration: `${spec.durationSec}s`,
                          animationDelay: `${spec.delaySec}s`,
                      }
            }
        >
            {/* Inner core shimmer */}
            <circle cx="60" cy="60" r="4" fill={spec.secondaryColor} fillOpacity="0.9" />
            <circle
                cx="60"
                cy="60"
                r="14"
                stroke={spec.primaryColor}
                strokeWidth="0.8"
                strokeOpacity="0.35"
                strokeDasharray="2 4"
            />

            {/* 12 radiating firework trails */}
            {RAY_ANGLES.map((angle, idx) => {
                const isLong = idx % 2 === 0;
                const innerR = isLong ? 14 : 18;
                const outerR = isLong ? 48 : 36;
                const rad = (angle * Math.PI) / 180;
                const x1 = 60 + Math.cos(rad) * innerR;
                const y1 = 60 + Math.sin(rad) * innerR;
                const x2 = 60 + Math.cos(rad) * outerR;
                const y2 = 60 + Math.sin(rad) * outerR;
                const tipX = 60 + Math.cos(rad) * (outerR + 5);
                const tipY = 60 + Math.sin(rad) * (outerR + 5);
                return (
                    <g key={angle}>
                        <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={isLong ? spec.primaryColor : spec.secondaryColor}
                            strokeWidth={isLong ? '1.7' : '1.2'}
                            strokeLinecap="round"
                            strokeOpacity="0.85"
                        />
                        <circle
                            cx={tipX}
                            cy={tipY}
                            r={isLong ? '2.1' : '1.4'}
                            fill={spec.secondaryColor}
                            fillOpacity="0.95"
                        />
                    </g>
                );
            })}
        </svg>
    );
}

export function NewYearScene({ reducedMotion }: { reducedMotion: boolean }) {
    return (
        <>
            {/* Subtle golden champagne glow wash along the very top edge */}
            <div className="absolute top-0 inset-x-0 h-16 bg-linear-to-b from-amber-400/10 via-amber-300/4 to-transparent dark:from-amber-400/12 dark:via-transparent" />

            {/* Authorial Radial Fireworks Bursts */}
            {FIREWORK_BURSTS.map((spec) => (
                <FireworkBurstSvg key={spec.id} spec={spec} reducedMotion={reducedMotion} />
            ))}

            {/* Rising Champagne Effervescence Bubbles along viewport margins */}
            {!reducedMotion && (
                <div className="seasonal-motion-layer absolute inset-0 overflow-hidden">
                    {CHAMPAGNE_BUBBLES.map((b) => (
                        <span
                            key={b.id}
                            className="seasonal-champagne-rise absolute bottom-0 rounded-full border border-amber-500/60 bg-amber-300/25 dark:border-amber-300/70 dark:bg-amber-200/20"
                            style={{
                                left: b.left,
                                width: `${b.size}px`,
                                height: `${b.size}px`,
                                animationDuration: `${b.dur}s`,
                                animationDelay: `${b.delay}s`,
                                ['--drift-x' as string]: `${b.drift}px`,
                            }}
                        />
                    ))}
                </div>
            )}
        </>
    );
}

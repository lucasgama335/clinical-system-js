import type { BiologicalSex } from '../types';
import type { BmiResult } from '../utils/anthropometry';
import { cn } from '@/shared/utils/cn';

export type AnthropometryBiotype = 'neutral' | 'underweight' | 'normal' | 'overweight' | 'obese';
type BodyBuild = Exclude<AnthropometryBiotype, 'neutral'>;

interface AnthropometryBodySilhouetteProps {
    biologicalSex: BiologicalSex;
    bmi: BmiResult | null;
}

interface BiotypeMeta {
    biotype: AnthropometryBiotype;
    label: string;
    tone: 'neutral' | 'good' | 'warn' | 'alert';
}

interface SilhouetteProportions {
    neckHalf: number;
    shoulderHalf: number;
    chestHalf: number;
    waistHalf: number;
    hipHalf: number;
    thighOuter: number;
    calfOuter: number;
    innerLegGap: number;
    armWidth: number;
    armSpread: number;
    shadowRx: number;
}

const SEX_LABELS: Record<BiologicalSex, string> = {
    male: 'Masculino',
    female: 'Feminino',
    intersex: 'Intersexo',
};

const BIOTYPE_BAR_SEGMENTS: readonly {
    key: BodyBuild;
    shortLabel: string;
    activeClass: string;
}[] = [
    { key: 'underweight', shortLabel: '<18,5', activeClass: 'bg-amber-500' },
    { key: 'normal', shortLabel: '18,5–24,9', activeClass: 'bg-emerald-500' },
    { key: 'overweight', shortLabel: '25–29,9', activeClass: 'bg-amber-500' },
    { key: 'obese', shortLabel: '≥30', activeClass: 'bg-red-500' },
];

const TONE_STYLES = {
    neutral: {
        figure: 'text-slate-400 dark:text-slate-500',
        pill: 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300',
    },
    good: {
        figure: 'text-emerald-600 dark:text-emerald-400',
        pill: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200',
    },
    warn: {
        figure: 'text-amber-500 dark:text-amber-400',
        pill: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200',
    },
    alert: {
        figure: 'text-red-500 dark:text-red-400',
        pill: 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200',
    },
} as const;

const SILHOUETTE_TABLE: Record<'male' | 'female', Record<BodyBuild, SilhouetteProportions>> = {
    male: {
        underweight: {
            neckHalf: 5,
            shoulderHalf: 21,
            chestHalf: 14.5,
            waistHalf: 11.5,
            hipHalf: 13.5,
            thighOuter: 13,
            calfOuter: 10,
            innerLegGap: 2.5,
            armWidth: 5.5,
            armSpread: 7,
            shadowRx: 21,
        },
        normal: {
            neckHalf: 6.5,
            shoulderHalf: 24.5,
            chestHalf: 17.5,
            waistHalf: 15,
            hipHalf: 16.5,
            thighOuter: 16,
            calfOuter: 11.5,
            innerLegGap: 2,
            armWidth: 7,
            armSpread: 8.5,
            shadowRx: 25,
        },
        overweight: {
            neckHalf: 7.5,
            shoulderHalf: 26.5,
            chestHalf: 21.5,
            waistHalf: 22.5,
            hipHalf: 21.5,
            thighOuter: 19,
            calfOuter: 13,
            innerLegGap: 1.5,
            armWidth: 8.5,
            armSpread: 10.5,
            shadowRx: 29,
        },
        obese: {
            neckHalf: 8.5,
            shoulderHalf: 28.5,
            chestHalf: 25.5,
            waistHalf: 28.5,
            hipHalf: 26.5,
            thighOuter: 22.5,
            calfOuter: 14.5,
            innerLegGap: 1,
            armWidth: 10,
            armSpread: 12.5,
            shadowRx: 34,
        },
    },
    female: {
        underweight: {
            neckHalf: 4.5,
            shoulderHalf: 18,
            chestHalf: 13.5,
            waistHalf: 9.5,
            hipHalf: 15.5,
            thighOuter: 14,
            calfOuter: 9.5,
            innerLegGap: 2.5,
            armWidth: 4.8,
            armSpread: 6.5,
            shadowRx: 20,
        },
        normal: {
            neckHalf: 5.5,
            shoulderHalf: 20,
            chestHalf: 16,
            waistHalf: 12,
            hipHalf: 19,
            thighOuter: 17,
            calfOuter: 11,
            innerLegGap: 2,
            armWidth: 6,
            armSpread: 8,
            shadowRx: 24,
        },
        overweight: {
            neckHalf: 6.5,
            shoulderHalf: 22,
            chestHalf: 19.5,
            waistHalf: 18,
            hipHalf: 24,
            thighOuter: 20.5,
            calfOuter: 12.5,
            innerLegGap: 1.5,
            armWidth: 7.5,
            armSpread: 10,
            shadowRx: 28,
        },
        obese: {
            neckHalf: 7.5,
            shoulderHalf: 24.5,
            chestHalf: 23.5,
            waistHalf: 24.5,
            hipHalf: 28.5,
            thighOuter: 24.5,
            calfOuter: 14,
            innerLegGap: 1,
            armWidth: 9,
            armSpread: 12,
            shadowRx: 33,
        },
    },
};

function resolveBmiBiotype(bmi: BmiResult | null): BiotypeMeta {
    if (!bmi) {
        return { biotype: 'neutral', label: 'Aguardando IMC', tone: 'neutral' };
    }
    if (bmi.value < 18.5) {
        return { biotype: 'underweight', label: 'Abaixo do peso', tone: 'warn' };
    }
    if (bmi.value < 25) {
        return { biotype: 'normal', label: 'Peso adequado', tone: 'good' };
    }
    if (bmi.value < 30) {
        return { biotype: 'overweight', label: 'Sobrepeso', tone: 'warn' };
    }
    return { biotype: 'obese', label: 'Obesidade', tone: 'alert' };
}

function buildTorsoLegsPath(p: SilhouetteProportions): string {
    const cx = 60;
    const neckLeft = cx - p.neckHalf;
    const neckRight = cx + p.neckHalf;
    const shoulderLeft = cx - p.shoulderHalf;
    const shoulderRight = cx + p.shoulderHalf;
    const chestLeft = cx - p.chestHalf;
    const chestRight = cx + p.chestHalf;
    const waistLeft = cx - p.waistHalf;
    const waistRight = cx + p.waistHalf;
    const hipLeft = cx - p.hipHalf;
    const hipRight = cx + p.hipHalf;
    const thighLeft = cx - p.thighOuter;
    const thighRight = cx + p.thighOuter;
    const calfLeft = cx - p.calfOuter;
    const calfRight = cx + p.calfOuter;
    const ankleLeft = cx - (p.calfOuter - 2.5);
    const ankleRight = cx + (p.calfOuter - 2.5);
    const innerLeft = cx - p.innerLegGap;
    const innerRight = cx + p.innerLegGap;

    return [
        `M ${neckLeft} 40`,
        `L ${neckRight} 40`,
        `L ${neckRight} 47`,
        `C ${neckRight + 4} 50, ${shoulderRight - 3} 50, ${shoulderRight} 55`,
        `C ${shoulderRight - 2} 66, ${chestRight} 74, ${waistRight} 87`,
        `C ${waistRight} 97, ${hipRight} 104, ${hipRight} 114`,
        `C ${hipRight} 126, ${thighRight} 138, ${calfRight} 164`,
        `L ${ankleRight} 196`,
        `Q ${ankleRight + 2} 204, ${ankleRight - 4} 204`,
        `L ${innerRight + 1} 204`,
        `Q ${innerRight} 198, ${innerRight} 192`,
        `L ${innerRight + 1} 130`,
        `Q ${cx} 123, ${innerLeft - 1} 130`,
        `L ${innerLeft} 192`,
        `Q ${innerLeft} 198, ${innerLeft - 1} 204`,
        `L ${ankleLeft + 4} 204`,
        `Q ${ankleLeft - 2} 204, ${ankleLeft} 196`,
        `L ${calfLeft} 164`,
        `C ${thighLeft} 138, ${hipLeft} 126, ${hipLeft} 114`,
        `C ${hipLeft} 104, ${waistLeft} 97, ${waistLeft} 87`,
        `C ${chestLeft} 74, ${shoulderLeft + 2} 66, ${shoulderLeft} 55`,
        `C ${shoulderLeft + 3} 50, ${neckLeft - 4} 50, ${neckLeft} 47`,
        'Z',
    ].join(' ');
}

function buildArmPath(side: 'left' | 'right', p: SilhouetteProportions): string {
    const cx = 60;
    const sign = side === 'left' ? -1 : 1;
    const maxBodyHalf = Math.max(p.shoulderHalf, p.hipHalf);
    const startX = cx + sign * (p.shoulderHalf - 2.5);
    const elbowX = cx + sign * (maxBodyHalf + p.armSpread * 0.55);
    const handX = cx + sign * (maxBodyHalf + p.armSpread);

    return `M ${startX} 57 Q ${elbowX} 86, ${handX} 118`;
}

export function AnthropometryBodySilhouette({
    biologicalSex,
    bmi,
}: AnthropometryBodySilhouetteProps) {
    const meta = resolveBmiBiotype(bmi);
    const activeBuild: BodyBuild = meta.biotype === 'neutral' ? 'normal' : meta.biotype;
    const anatomySex: 'male' | 'female' = biologicalSex === 'female' ? 'female' : 'male';
    const proportions = SILHOUETTE_TABLE[anatomySex][activeBuild];
    const styles = TONE_STYLES[meta.tone];

    const torsoLegsPath = buildTorsoLegsPath(proportions);
    const leftArmPath = buildArmPath('left', proportions);
    const rightArmPath = buildArmPath('right', proportions);

    const ariaLabel = bmi
        ? `Silhueta corporal (${SEX_LABELS[biologicalSex]}): ${meta.label}, IMC ${bmi.value.toFixed(1)} kg/m²`
        : `Silhueta corporal (${SEX_LABELS[biologicalSex]}): aguardando peso e estatura para calcular IMC`;

    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40 flex flex-col items-center justify-between gap-2.5">
            <div className="w-full flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Biotipo (IMC)
                </span>
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
                    {SEX_LABELS[biologicalSex]}
                </span>
            </div>

            <svg
                viewBox="0 0 120 216"
                role="img"
                aria-label={ariaLabel}
                className={cn('h-44 w-auto select-none transition-colors duration-300', styles.figure)}
            >
                <ellipse
                    cx="60"
                    cy="207"
                    rx={proportions.shadowRx}
                    ry="4"
                    className="fill-slate-300/70 dark:fill-slate-700/70 transition-all duration-300"
                />

                {anatomySex === 'female' ? (
                    <path
                        d="M 45 27 C 45 14, 75 14, 75 27 L 77 41 C 74 44, 70 43, 69 39 L 51 39 C 50 43, 46 44, 43 41 Z"
                        fill="currentColor"
                        opacity="0.4"
                    />
                ) : (
                    <path
                        d="M 46 25 C 46 14, 74 14, 74 25 C 72 20, 48 20, 46 25 Z"
                        fill="currentColor"
                        opacity="0.45"
                    />
                )}

                <circle cx="60" cy="27" r="13.5" fill="currentColor" />

                <path
                    d={torsoLegsPath}
                    fill="currentColor"
                    className="transition-all duration-300"
                />

                <path
                    d={leftArmPath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={proportions.armWidth}
                    strokeLinecap="round"
                    className="transition-all duration-300"
                />
                <path
                    d={rightArmPath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={proportions.armWidth}
                    strokeLinecap="round"
                    className="transition-all duration-300"
                />
            </svg>

            <div className="w-full space-y-1.5">
                <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                    {BIOTYPE_BAR_SEGMENTS.map((segment) => {
                        const isActive = meta.biotype === segment.key;
                        return (
                            <div key={segment.key} className="space-y-0.5 text-center">
                                <div
                                    className={cn(
                                        'h-1.5 rounded-full transition-colors duration-300',
                                        isActive
                                            ? segment.activeClass
                                            : 'bg-slate-200 dark:bg-slate-800',
                                    )}
                                />
                                <span
                                    className={cn(
                                        'block text-[9px] font-mono tabular-nums',
                                        isActive
                                            ? 'font-semibold text-slate-800 dark:text-slate-100'
                                            : 'text-slate-400 dark:text-slate-500',
                                    )}
                                >
                                    {segment.shortLabel}
                                </span>
                            </div>
                        );
                    })}
                </div>

                <div
                    className={cn(
                        'w-full rounded-lg border px-2 py-1 text-center text-[11px] font-semibold transition-colors duration-300',
                        styles.pill,
                    )}
                >
                    {bmi ? `${meta.label} · ${bmi.value.toFixed(1)}` : meta.label}
                </div>
            </div>
        </div>
    );
}

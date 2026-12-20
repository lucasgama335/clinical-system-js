import type { OdontogramDentitionMode } from '@/features/patients/types';
import {
    getOdontogram3DMaxPosition,
    getOdontogram3DModelKey,
    getOdontogram3DQuadrant,
    type ToothArch,
    type ToothModelKey,
    type ToothSide,
} from './toothModelCatalog';

export const ODONTOGRAM_3D_TOOTH_SCALE = 0.92;
export const ODONTOGRAM_3D_DECIDUOUS_TOOTH_SCALE = 0.74;

const TOOTH_GAP = 0.035;
const OCCLUSAL_GAP = 0.32;
const ARCH_THETA_MAX = 1.62;
const BASE_ARCH_HALF_WIDTH = 2.05;
const BASE_ARCH_DEPTH = 1.82;
const BASE_ARC_SAMPLES = 400;
const FALLBACK_TOOTH_WIDTH = 0.45;

interface BaseArcLut {
    readonly arcs: readonly number[];
    readonly total: number;
}

function buildBaseArcLut(): BaseArcLut {
    const arcs: number[] = new Array<number>(BASE_ARC_SAMPLES + 1).fill(0);
    let previousX = 0;
    let previousZ = BASE_ARCH_DEPTH;
    for (let index = 1; index <= BASE_ARC_SAMPLES; index++) {
        const theta = (index / BASE_ARC_SAMPLES) * ARCH_THETA_MAX;
        const x = BASE_ARCH_HALF_WIDTH * Math.sin(theta);
        const z = BASE_ARCH_DEPTH * Math.cos(theta);
        arcs[index] = arcs[index - 1] + Math.hypot(x - previousX, z - previousZ);
        previousX = x;
        previousZ = z;
    }
    return { arcs, total: arcs[BASE_ARC_SAMPLES] };
}

const BASE_ARC_LUT = buildBaseArcLut();

export interface Odontogram3DToothPlacement {
    code: string;
    modelKey: ToothModelKey;
    arch: ToothArch;
    side: ToothSide;
    position: number;
    x: number;
    y: number;
    z: number;
    /** Rotação em torno de Y já assinada para o grupo de posicionamento do dente. */
    rotationY: number;
    scale: number;
    upper: boolean;
}

function thetaForBaseArcLength(targetLength: number): number {
    const { arcs } = BASE_ARC_LUT;
    let low = 0;
    let high = BASE_ARC_SAMPLES;
    while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (arcs[middle] < targetLength) {
            low = middle;
        } else {
            high = middle;
        }
    }
    const segmentLength = Math.max(arcs[high] - arcs[low], 1e-6);
    const fraction = (targetLength - arcs[low]) / segmentLength;
    return ((low + fraction) / BASE_ARC_SAMPLES) * ARCH_THETA_MAX;
}

function getOdontogram3DToothSizeScale(mode: OdontogramDentitionMode): number {
    return (
        ODONTOGRAM_3D_TOOTH_SCALE * (mode === 'deciduous' ? ODONTOGRAM_3D_DECIDUOUS_TOOTH_SCALE : 1)
    );
}

export function computeOdontogram3DArchLayout(
    mode: OdontogramDentitionMode,
    widthsByModel: Partial<Record<ToothModelKey, number>>,
): Odontogram3DToothPlacement[] {
    const maxPosition = getOdontogram3DMaxPosition(mode);
    const sizeScale = getOdontogram3DToothSizeScale(mode);
    const placements: Odontogram3DToothPlacement[] = [];

    for (const arch of ['upper', 'lower'] as const) {
        for (const side of ['left', 'right'] as const) {
            const sideSign = side === 'left' ? 1 : -1;
            const quadrant = getOdontogram3DQuadrant(arch, side, mode);
            const widths: number[] = [];

            for (let position = 1; position <= maxPosition; position++) {
                const modelKey = getOdontogram3DModelKey(mode, arch, position);
                const width = modelKey
                    ? (widthsByModel[modelKey] ?? FALLBACK_TOOTH_WIDTH)
                    : FALLBACK_TOOTH_WIDTH;
                widths.push(width * sizeScale);
            }

            const neededArc =
                widths.reduce((total, width) => total + width, 0) + TOOTH_GAP * (maxPosition - 1);
            const factor = neededArc / BASE_ARC_LUT.total;
            const halfWidth = BASE_ARCH_HALF_WIDTH * factor;
            const depth = BASE_ARCH_DEPTH * factor;

            let cursor = 0;
            for (let position = 1; position <= maxPosition; position++) {
                const modelKey = getOdontogram3DModelKey(mode, arch, position);
                if (!modelKey) continue;

                const width = widths[position - 1];
                if (position > 1) cursor += TOOTH_GAP;
                const arcCenter = cursor + width / 2;
                cursor += width;

                const theta = thetaForBaseArcLength(arcCenter / factor);
                const x = sideSign * halfWidth * Math.sin(theta);
                const z = depth * Math.cos(theta);
                const yawMagnitude = Math.atan2(
                    Math.sin(theta) / halfWidth,
                    Math.cos(theta) / depth,
                );
                const upper = arch === 'upper';
                const y = (upper ? 1 : -1) * (0.5 * sizeScale + OCCLUSAL_GAP / 2);

                placements.push({
                    code: `${quadrant}${position}`,
                    modelKey,
                    arch,
                    side,
                    position,
                    x,
                    y,
                    z,
                    rotationY: sideSign * yawMagnitude,
                    scale: sizeScale,
                    upper,
                });
            }
        }
    }

    return placements;
}

export interface Odontogram3DLabelPosition {
    x: number;
    y: number;
    z: number;
}

const LABEL_OUTWARD_OFFSET = 0.3;
const LABEL_VERTICAL_OFFSET = 0.6;

export function getOdontogram3DLabelPosition(
    placement: Pick<Odontogram3DToothPlacement, 'x' | 'y' | 'z' | 'rotationY' | 'upper' | 'scale'>,
): Odontogram3DLabelPosition {
    const outward = LABEL_OUTWARD_OFFSET * placement.scale;
    return {
        x: placement.x + Math.sin(placement.rotationY) * outward,
        y: placement.y + (placement.upper ? 1 : -1) * LABEL_VERTICAL_OFFSET * placement.scale,
        z: placement.z + Math.cos(placement.rotationY) * outward,
    };
}

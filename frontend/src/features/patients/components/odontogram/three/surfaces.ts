import type { OdontogramSurfaceKey } from '@/features/patients/types';

export const ODONTOGRAM_3D_SURFACE_KEYS = [
    'occlusal',
    'vestibular',
    'lingual',
    'mesial',
    'distal',
] as const satisfies readonly OdontogramSurfaceKey[];

/**
 * Limites (em coordenadas locais canônicas do dente, altura total = 1, coroa em +Y)
 * usados para exibir a coloração clínica apenas na região da coroa.
 */
export const ODONTOGRAM_3D_CROWN_COLOR_START_Y = 0;
export const ODONTOGRAM_3D_CROWN_COLOR_FULL_Y = 0.14;

/** Abaixo deste Y o clique é tratado como corpo/raiz do dente (seleciona sem marcar face). */
export const ODONTOGRAM_3D_SURFACE_HIT_MIN_Y = -0.02;

/** Linha de corte da porção coronária usada no implante (geometria natural vira coroa protética). */
export const ODONTOGRAM_3D_IMPLANT_CROWN_CUT_Y = 0.055;

export interface Odontogram3DVectorLike {
    x: number;
    y: number;
    z: number;
}

export type Odontogram3DSurfaceWeights = Record<OdontogramSurfaceKey, number>;

export function computeOdontogram3DSurfaceWeights(
    normal: Odontogram3DVectorLike,
): Odontogram3DSurfaceWeights {
    const length = Math.hypot(normal.x, normal.y, normal.z) || 1;
    const nx = normal.x / length;
    const ny = normal.y / length;
    const nz = normal.z / length;

    const occlusal = Math.pow(Math.max(ny, 0), 2);
    const vestibular = Math.pow(Math.max(nz, 0), 2);
    const lingual = Math.pow(Math.max(-nz, 0), 2);
    const mesial = Math.pow(Math.max(-nx, 0), 2);
    const distal = Math.pow(Math.max(nx, 0), 2);

    const sum = occlusal + vestibular + lingual + mesial + distal;
    if (sum < 1e-6) {
        return {
            occlusal: 0,
            vestibular: 0.25,
            lingual: 0.25,
            mesial: 0.25,
            distal: 0.25,
        };
    }

    return {
        occlusal: occlusal / sum,
        vestibular: vestibular / sum,
        lingual: lingual / sum,
        mesial: mesial / sum,
        distal: distal / sum,
    };
}

export function classifyOdontogram3DSurfaceFromHit(
    localPoint: Odontogram3DVectorLike,
    localNormal: Odontogram3DVectorLike,
): OdontogramSurfaceKey | null {
    if (localPoint.y < ODONTOGRAM_3D_SURFACE_HIT_MIN_Y) {
        return null;
    }

    const weights = computeOdontogram3DSurfaceWeights(localNormal);
    let bestKey: OdontogramSurfaceKey = 'occlusal';
    let bestWeight = -1;

    for (const key of ODONTOGRAM_3D_SURFACE_KEYS) {
        if (weights[key] > bestWeight) {
            bestWeight = weights[key];
            bestKey = key;
        }
    }

    if (bestWeight <= 1e-6) {
        return null;
    }

    return bestKey;
}

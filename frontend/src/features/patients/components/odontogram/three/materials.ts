import type {
    OdontogramSurfaceCondition,
    OdontogramSurfaceKey,
    OdontogramSurfaces,
    OdontogramToothStatus,
} from '@/features/patients/types';
import { SURFACE_CONDITION_META } from '@/features/patients/utils/odontogram';
import * as THREE from 'three';
import {
    ODONTOGRAM_3D_CROWN_COLOR_FULL_Y,
    ODONTOGRAM_3D_CROWN_COLOR_START_Y,
    ODONTOGRAM_3D_IMPLANT_CROWN_CUT_Y,
    ODONTOGRAM_3D_SURFACE_KEYS,
} from './surfaces';

export const ODONTOGRAM_3D_ENAMEL_HEX = '#f6f2e8';

const SELECTION_EMISSIVE_HEX = '#2563eb';
const HOVER_EMISSIVE_HEX = '#60a5fa';
const HOVER_FACE_COLOR_HEX = '#22d3ee';
const HOVER_FACE_STRENGTH = 0.86;

const NO_CLIP_Y = -2;

const STATUS_PRESENTATION: Record<
    OdontogramToothStatus,
    { colorHex: string; intensity: number; opacity: number; depthWrite: boolean }
> = {
    present: { colorHex: '#000000', intensity: 0, opacity: 1, depthWrite: true },
    missing: { colorHex: '#64748b', intensity: 0.2, opacity: 0.16, depthWrite: false },
    extraction_indicated: { colorHex: '#dc2626', intensity: 0.68, opacity: 1, depthWrite: true },
    endodontics: { colorHex: '#9333ea', intensity: 0.16, opacity: 0.56, depthWrite: false },
    crown: { colorHex: '#000000', intensity: 0, opacity: 1, depthWrite: true },
    implant: { colorHex: '#000000', intensity: 0, opacity: 1, depthWrite: true },
    unerupted: { colorHex: '#0d9488', intensity: 0.35, opacity: 0.46, depthWrite: false },
};

const PROSTHETIC_STYLES: Record<
    'crown' | 'implant',
    {
        strength: number;
        gloss: number;
        margin: number;
        colorHex: string;
        marginColorHex: string;
    }
> = {
    crown: {
        strength: 0.68,
        gloss: 1,
        margin: 1,
        colorHex: '#e0e7ff',
        marginColorHex: '#4f46e5',
    },
    implant: {
        strength: 0.88,
        gloss: 1,
        margin: 0.9,
        colorHex: '#e8fbff',
        marginColorHex: '#22d3ee',
    },
};

const HOVER_FACE_INDEX: Record<OdontogramSurfaceKey, number> = {
    occlusal: 0,
    vestibular: 1,
    lingual: 2,
    mesial: 3,
    distal: 4,
};

export interface ToothPresentationState {
    selected: boolean;
    hovered: boolean;
    hoveredSurface: OdontogramSurfaceKey | null;
    status: OdontogramToothStatus;
}

export interface ToothMaterialHandle {
    material: THREE.MeshStandardMaterial;
    setSurfaceColors: (surfaces: OdontogramSurfaces) => void;
    applyPresentation: (state: ToothPresentationState) => void;
}

const SURFACE_COLOR_UNIFORM_NAMES: Record<OdontogramSurfaceKey, string> = {
    occlusal: 'uColorOcclusal',
    vestibular: 'uColorVestibular',
    lingual: 'uColorLingual',
    mesial: 'uColorMesial',
    distal: 'uColorDistal',
};

function colorForCondition(condition: OdontogramSurfaceCondition): THREE.Color {
    if (condition === 'healthy') {
        return new THREE.Color(ODONTOGRAM_3D_ENAMEL_HEX);
    }
    return new THREE.Color(SURFACE_CONDITION_META[condition].fillHex);
}

export function createToothMaterial(): ToothMaterialHandle {
    const enamelColor = new THREE.Color(ODONTOGRAM_3D_ENAMEL_HEX);
    const surfaceColorUniforms: Record<OdontogramSurfaceKey, { value: THREE.Color }> = {
        occlusal: { value: enamelColor.clone() },
        vestibular: { value: enamelColor.clone() },
        lingual: { value: enamelColor.clone() },
        mesial: { value: enamelColor.clone() },
        distal: { value: enamelColor.clone() },
    };
    const hoveredFaceUniform = { value: -1 };
    const hoverFaceStrengthUniform = { value: 0 };
    const hoverFaceColorUniform = { value: new THREE.Color(HOVER_FACE_COLOR_HEX) };
    const clipBelowYUniform = { value: NO_CLIP_Y };
    const prostheticStrengthUniform = { value: 0 };
    const prostheticGlossUniform = { value: 0 };
    const prostheticMarginUniform = { value: 0 };
    const prostheticColorUniform = { value: new THREE.Color(PROSTHETIC_STYLES.crown.colorHex) };
    const prostheticMarginColorUniform = {
        value: new THREE.Color(PROSTHETIC_STYLES.crown.marginColorHex),
    };

    const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.46,
        metalness: 0.02,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
        depthWrite: true,
    });

    material.onBeforeCompile = (shader) => {
        shader.uniforms.uEnamelColor = { value: enamelColor.clone() };
        shader.uniforms.uCrownColorStart = { value: ODONTOGRAM_3D_CROWN_COLOR_START_Y };
        shader.uniforms.uCrownColorFull = { value: ODONTOGRAM_3D_CROWN_COLOR_FULL_Y };
        shader.uniforms.uHoveredFace = hoveredFaceUniform;
        shader.uniforms.uHoverFaceStrength = hoverFaceStrengthUniform;
        shader.uniforms.uHoverFaceColor = hoverFaceColorUniform;
        shader.uniforms.uClipBelowY = clipBelowYUniform;
        shader.uniforms.uProstheticStrength = prostheticStrengthUniform;
        shader.uniforms.uProstheticGloss = prostheticGlossUniform;
        shader.uniforms.uProstheticMargin = prostheticMarginUniform;
        shader.uniforms.uProstheticColor = prostheticColorUniform;
        shader.uniforms.uProstheticMarginColor = prostheticMarginColorUniform;
        for (const key of ODONTOGRAM_3D_SURFACE_KEYS) {
            shader.uniforms[SURFACE_COLOR_UNIFORM_NAMES[key]] = surfaceColorUniforms[key];
        }

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                varying vec3 vToothLocalPosition;
                varying vec3 vToothLocalNormal;`,
            )
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vToothLocalPosition = position;
                vToothLocalNormal = normal;`,
            );

        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                varying vec3 vToothLocalPosition;
                varying vec3 vToothLocalNormal;
                uniform vec3 uEnamelColor;
                uniform vec3 uColorOcclusal;
                uniform vec3 uColorVestibular;
                uniform vec3 uColorLingual;
                uniform vec3 uColorMesial;
                uniform vec3 uColorDistal;
                uniform float uCrownColorStart;
                uniform float uCrownColorFull;
                uniform float uHoveredFace;
                uniform float uHoverFaceStrength;
                uniform vec3 uHoverFaceColor;
                uniform float uClipBelowY;
                uniform float uProstheticStrength;
                uniform float uProstheticGloss;
                uniform float uProstheticMargin;
                uniform vec3 uProstheticColor;
                uniform vec3 uProstheticMarginColor;

                vec3 odontogramToothSurfaceColor() {
                    vec3 n = normalize(vToothLocalNormal);
                    float rawO = pow(max(n.y, 0.0), 2.0);
                    float rawV = pow(max(n.z, 0.0), 2.0);
                    float rawL = pow(max(-n.z, 0.0), 2.0);
                    float rawD = pow(max(n.x, 0.0), 2.0);
                    float rawM = pow(max(-n.x, 0.0), 2.0);
                    float total = rawO + rawV + rawL + rawD + rawM;
                    float sharpO = rawO * rawO;
                    float sharpV = rawV * rawV;
                    float sharpL = rawL * rawL;
                    float sharpD = rawD * rawD;
                    float sharpM = rawM * rawM;
                    float sharpTotal = sharpO + sharpV + sharpL + sharpD + sharpM;
                    float faceWeight = 0.0;
                    if (sharpTotal > 0.0000001) {
                        if (abs(uHoveredFace - 0.0) < 0.5) {
                            faceWeight = sharpO / sharpTotal;
                        } else if (abs(uHoveredFace - 1.0) < 0.5) {
                            faceWeight = sharpV / sharpTotal;
                        } else if (abs(uHoveredFace - 2.0) < 0.5) {
                            faceWeight = sharpL / sharpTotal;
                        } else if (abs(uHoveredFace - 3.0) < 0.5) {
                            faceWeight = sharpM / sharpTotal;
                        } else if (abs(uHoveredFace - 4.0) < 0.5) {
                            faceWeight = sharpD / sharpTotal;
                        }
                    }
                    vec3 blend = uColorVestibular;
                    if (total > 0.00001) {
                        blend = (
                            rawO * uColorOcclusal +
                            rawV * uColorVestibular +
                            rawL * uColorLingual +
                            rawD * uColorDistal +
                            rawM * uColorMesial
                        ) / total;
                    }
                    float crown = smoothstep(uCrownColorStart, uCrownColorFull, vToothLocalPosition.y);
                    vec3 color = mix(uEnamelColor, blend, crown);
                    color = mix(color, uProstheticColor, clamp(crown * uProstheticStrength, 0.0, 1.0));
                    float marginBand =
                        smoothstep(uCrownColorStart, uCrownColorStart + 0.035, vToothLocalPosition.y) *
                        (1.0 - smoothstep(uCrownColorStart + 0.04, uCrownColorStart + 0.085, vToothLocalPosition.y));
                    color = mix(color, uProstheticMarginColor, clamp(marginBand * uProstheticMargin, 0.0, 1.0));
                    color = mix(color, uHoverFaceColor, clamp(faceWeight * uHoverFaceStrength * crown, 0.0, 0.9));
                    return color;
                }`,
            )
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                if (vToothLocalPosition.y < uClipBelowY) discard;
                diffuseColor.rgb = odontogramToothSurfaceColor();`,
            )
            .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
                float odontogramCrownGloss = smoothstep(uCrownColorStart, uCrownColorFull, vToothLocalPosition.y);
                roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.38, odontogramCrownGloss * uProstheticGloss);`,
            );
    };
    material.customProgramCacheKey = () => 'odontogram-3d-tooth-material-v2';

    const selectionColor = new THREE.Color(SELECTION_EMISSIVE_HEX);
    const hoverColor = new THREE.Color(HOVER_EMISSIVE_HEX);
    const statusColor = new THREE.Color('#000000');

    const setSurfaceColors = (surfaces: OdontogramSurfaces) => {
        for (const key of ODONTOGRAM_3D_SURFACE_KEYS) {
            surfaceColorUniforms[key].value.copy(colorForCondition(surfaces[key]));
        }
    };

    const applyPresentation = ({
        selected,
        hovered,
        hoveredSurface,
        status,
    }: ToothPresentationState) => {
        const presentation = STATUS_PRESENTATION[status];
        material.opacity = presentation.opacity;
        material.depthWrite = presentation.depthWrite;

        clipBelowYUniform.value =
            status === 'implant' ? ODONTOGRAM_3D_IMPLANT_CROWN_CUT_Y : NO_CLIP_Y;

        const prostheticStyle =
            status === 'crown' || status === 'implant' ? PROSTHETIC_STYLES[status] : null;
        prostheticStrengthUniform.value = prostheticStyle ? prostheticStyle.strength : 0;
        prostheticGlossUniform.value = prostheticStyle ? prostheticStyle.gloss : 0;
        prostheticMarginUniform.value = prostheticStyle ? prostheticStyle.margin : 0;
        if (prostheticStyle) {
            prostheticColorUniform.value.set(prostheticStyle.colorHex);
            prostheticMarginColorUniform.value.set(prostheticStyle.marginColorHex);
        }

        const activeHoverSurface = hovered ? hoveredSurface : null;
        hoveredFaceUniform.value = activeHoverSurface ? HOVER_FACE_INDEX[activeHoverSurface] : -1;
        hoverFaceStrengthUniform.value = activeHoverSurface ? HOVER_FACE_STRENGTH : 0;

        statusColor.set(presentation.colorHex);
        if (selected) {
            statusColor.lerp(selectionColor, 0.7);
        } else if (hovered) {
            statusColor.lerp(hoverColor, 0.45);
        }

        let intensity = presentation.intensity;
        if (selected) {
            intensity = Math.max(intensity, 0.55);
        } else if (hovered) {
            intensity = Math.max(intensity, 0.16);
        }
        if (status === 'present' && !selected && !hovered) {
            intensity = 0;
        }

        material.emissive.copy(statusColor);
        material.emissiveIntensity = intensity;
    };

    return { material, setSurfaceColors, applyPresentation };
}

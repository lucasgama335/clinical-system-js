import type { AnthropometryMeasurements, BiologicalSex } from '@/features/patients/types';
import { BIOLOGICAL_SEX_LABELS } from '@/features/patients/utils/clinical';
import type { BmiResult } from '@/features/patients/utils/anthropometry';
import { cn } from '@/shared/utils/cn';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Anthropometry3DScene, type Anthropometry3DCameraPreset } from './three/bodyScene';
import { buildAnthropometryBodyProfile } from './three/bodyProfile';

interface Anthropometry3DViewportProps {
    biologicalSex: BiologicalSex;
    bmi: BmiResult | null;
    measurements: AnthropometryMeasurements;
    onRequest2D?: () => void;
}

const CAMERA_PRESETS: readonly { id: Anthropometry3DCameraPreset; label: string }[] = [
    { id: 'frontal', label: 'Frontal' },
    { id: 'lateral', label: 'Lateral' },
    { id: 'posterior', label: 'Costas' },
];

const SCENE_ERROR_FALLBACK =
    'Não foi possível iniciar a visualização 3D neste dispositivo. A silhueta 2D continua disponível.';

const BMI_TONE_BADGE_CLASSES: Record<BmiResult['tone'], string> = {
    good: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100',
    warn: 'border-amber-400/40 bg-amber-500/15 text-amber-100',
    alert: 'border-rose-400/40 bg-rose-500/15 text-rose-100',
};

export function Anthropometry3DViewport({
    biologicalSex,
    bmi,
    measurements,
    onRequest2D,
}: Anthropometry3DViewportProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<Anthropometry3DScene | null>(null);
    const [sceneError, setSceneError] = useState<string | null>(null);

    const bmiValue = bmi?.value ?? null;

    const profile = useMemo(
        () =>
            buildAnthropometryBodyProfile({
                biologicalSex,
                bmi: bmiValue !== null ? { value: bmiValue } : null,
                measurements,
            }),
        [biologicalSex, bmiValue, measurements],
    );
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        let scene: Anthropometry3DScene;
        try {
            scene = new Anthropometry3DScene(container, {
                onContextLost: () => setSceneError(SCENE_ERROR_FALLBACK),
            });
        } catch (error) {
            console.error('Falha ao iniciar a cena 3D do biotipo corporal', error);
            queueMicrotask(() => setSceneError(SCENE_ERROR_FALLBACK));
            return;
        }

        sceneRef.current = scene;

        return () => {
            scene.dispose();
            sceneRef.current = null;
        };
    }, []);

    useEffect(() => {
        sceneRef.current?.setBodyProfile(profile);
    }, [profile]);

    const shortClassification = bmi ? bmi.classification.split(' (')[0] : null;

    return (
        <div className="flex h-full flex-col gap-2">
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[radial-gradient(circle_at_50%_35%,#1e293b_0%,#0b1220_72%)]">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/60 px-3 py-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-sky-200">
                            Biotipo 3D
                        </span>
                        <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            {BIOLOGICAL_SEX_LABELS[biologicalSex]}
                        </span>
                    </div>
                    <button
                        type="button"
                        aria-label="Redefinir câmera"
                        title="Redefinir câmera"
                        onClick={() => sceneRef.current?.resetView()}
                        className="inline-flex shrink-0 cursor-pointer items-center rounded-md border border-white/10 bg-slate-900/75 p-1.5 text-slate-200 backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
                    >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                </div>

                <div className="relative">
                    <div
                        ref={containerRef}
                        className="relative h-[360px] w-full sm:h-[400px] xl:h-[420px]"
                    />

                    <div className="absolute top-2 right-2 z-10 flex flex-wrap justify-end gap-1">
                        {CAMERA_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => sceneRef.current?.setCameraPreset(preset.id)}
                                className="cursor-pointer rounded-md border border-white/10 bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-slate-200 backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
                            >
                                {preset.label}
                            </button>
                        ))}
                    </div>

                    <div className="pointer-events-none absolute bottom-2 left-2 z-10 max-w-[calc(100%-1rem)]">
                        <span
                            className={cn(
                                'inline-flex max-w-full rounded-lg border px-2 py-1 text-[10px] font-semibold leading-snug shadow-lg backdrop-blur',
                                bmi
                                    ? BMI_TONE_BADGE_CLASSES[bmi.tone]
                                    : 'border-white/15 bg-slate-900/75 text-slate-200',
                            )}
                        >
                            {bmi
                                ? `IMC ${bmi.value.toFixed(1)} · ${shortClassification}`
                                : 'Informe peso e estatura para calcular o IMC'}
                        </span>
                    </div>

                    {sceneError && (
                        <div
                            role="alert"
                            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-4 text-center text-xs text-slate-200"
                        >
                            <TriangleAlert className="h-6 w-6 text-amber-400" aria-hidden="true" />
                            <div className="max-w-xs space-y-1">
                                <p className="text-sm font-semibold text-white">
                                    Visualização 3D indisponível
                                </p>
                                <p className="text-slate-300">{sceneError}</p>
                            </div>
                            {onRequest2D && (
                                <button
                                    type="button"
                                    onClick={onRequest2D}
                                    className="cursor-pointer rounded-lg border border-white/15 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                                >
                                    Usar silhueta 2D
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <p className="px-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Arraste para girar · role para aproximar · use os botões para frontal, lateral e
                costas.
            </p>
        </div>
    );
}

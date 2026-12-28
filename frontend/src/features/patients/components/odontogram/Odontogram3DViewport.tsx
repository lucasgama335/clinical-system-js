import type {
    OdontogramDentitionMode,
    OdontogramSurfaceKey,
    OdontogramTeethMap,
} from '@/features/patients/types';
import {
    getToothAnatomicalName,
    getToothData,
    SURFACE_CONDITION_META,
    SURFACE_LABELS,
    TOOTH_STATUS_META,
} from '@/features/patients/utils/odontogram';
import { Eye, Loader2, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    ODONTOGRAM_3D_ATTRIBUTION,
    listToothModelKeysForDentition,
    type ToothModelKey,
} from './three/toothModelCatalog';
import { loadToothModels, type LoadedToothModel } from './three/toothModelLoader';
import {
    Odontogram3DScene,
    type Odontogram3DCameraPreset,
    type Odontogram3DHit,
} from './three/scene';

interface Odontogram3DViewportProps {
    dentitionMode: OdontogramDentitionMode;
    teeth: OdontogramTeethMap;
    selectedToothCode: string;
    canEdit: boolean;
    isBrushing: boolean;
    onSelectTooth: (code: string) => void;
    onIsolateTooth: (code: string) => void;
    onClickSurface: (code: string, surface: OdontogramSurfaceKey) => void;
    onRequest2D?: () => void;
}

const CAMERA_PRESETS: readonly { id: Odontogram3DCameraPreset; label: string }[] = [
    { id: 'frontal', label: 'Frontal' },
    { id: 'superior', label: 'Superior' },
    { id: 'inferior', label: 'Inferior' },
    { id: 'lateral', label: 'Lateral' },
];

const LOAD_ERROR_FALLBACK =
    'Não foi possível carregar os modelos 3D do odontograma. Verifique a conexão e tente novamente.';
const SCENE_ERROR_FALLBACK =
    'Não foi possível iniciar a visualização 3D neste dispositivo. O mapa 2D continua disponível.';

export function Odontogram3DViewport({
    dentitionMode,
    teeth,
    selectedToothCode,
    canEdit,
    isBrushing,
    onSelectTooth,
    onIsolateTooth,
    onClickSurface,
    onRequest2D,
}: Odontogram3DViewportProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<Odontogram3DScene | null>(null);
    const loadedModelsRef = useRef<Map<ToothModelKey, LoadedToothModel>>(new Map());
    const callbacksRef = useRef({ onSelectTooth, onClickSurface, onIsolateTooth });
    const teethRef = useRef(teeth);
    const selectedCodeRef = useRef(selectedToothCode);
    const isolatedCodeRef = useRef<string | null>(null);
    const canEditRef = useRef(canEdit);
    const isBrushingRef = useRef(isBrushing);

    const [hoveredHit, setHoveredHit] = useState<Odontogram3DHit | null>(null);
    const [isolatedToothCode, setIsolatedToothCode] = useState<string | null>(null);
    const [isLoadingModels, setIsLoadingModels] = useState(true);
    const [loadProgress, setLoadProgress] = useState<{ completed: number; total: number } | null>(
        null,
    );
    const [loadError, setLoadError] = useState<string | null>(null);
    const [sceneError, setSceneError] = useState<string | null>(null);
    const [retryNonce, setRetryNonce] = useState(0);

    useEffect(() => {
        callbacksRef.current = { onSelectTooth, onClickSurface, onIsolateTooth };
    }, [onSelectTooth, onClickSurface, onIsolateTooth]);

    useEffect(() => {
        teethRef.current = teeth;
        sceneRef.current?.setTeeth(teeth);
    }, [teeth]);

    useEffect(() => {
        selectedCodeRef.current = selectedToothCode;
        sceneRef.current?.setSelectedTooth(selectedToothCode);
    }, [selectedToothCode]);

    useEffect(() => {
        isolatedCodeRef.current = isolatedToothCode;
        sceneRef.current?.setIsolatedTooth(isolatedToothCode);
    }, [isolatedToothCode]);

    useEffect(() => {
        canEditRef.current = canEdit;
        sceneRef.current?.setEditable(canEdit);
    }, [canEdit]);

    useEffect(() => {
        isBrushingRef.current = isBrushing;
        sceneRef.current?.setBrushing(isBrushing);
    }, [isBrushing]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        let cancelled = false;
        let scene: Odontogram3DScene;
        try {
            scene = new Odontogram3DScene(container, {
                onSelectTooth: (code) => callbacksRef.current.onSelectTooth(code),
                onClickSurface: (code, surface) =>
                    callbacksRef.current.onClickSurface(code, surface),
                onClickToothLabel: (code) => {
                    callbacksRef.current.onIsolateTooth(code);
                    setIsolatedToothCode(code);
                },
                onHover: (hit) => setHoveredHit(hit),
                onContextLost: () => setSceneError(SCENE_ERROR_FALLBACK),
            });
        } catch (error) {
            console.error('Falha ao iniciar a cena 3D do odontograma', error);
            queueMicrotask(() => {
                if (cancelled) return;
                setSceneError(SCENE_ERROR_FALLBACK);
                setIsLoadingModels(false);
            });
            return () => {
                cancelled = true;
            };
        }

        sceneRef.current = scene;
        const loadedModels = loadedModelsRef.current;
        const activeScene = scene;

        return () => {
            cancelled = true;
            activeScene.dispose();
            sceneRef.current = null;
            for (const model of loadedModels.values()) {
                model.geometry.dispose();
            }
            loadedModels.clear();
        };
    }, []);

    useEffect(() => {
        const scene = sceneRef.current;
        if (!scene || sceneError) return;

        const keys = listToothModelKeysForDentition(dentitionMode);
        let cancelled = false;

        const ensureModels = async () => {
            try {
                setLoadError(null);
                const missing = keys.filter((key) => !loadedModelsRef.current.has(key));
                if (missing.length > 0) {
                    setIsLoadingModels(true);
                    setLoadProgress({ completed: 0, total: missing.length });
                    const loaded = await loadToothModels(missing, (completed, total) => {
                        if (!cancelled) {
                            setLoadProgress({ completed, total });
                        }
                    });
                    if (cancelled) {
                        for (const model of Object.values(loaded)) {
                            model?.geometry.dispose();
                        }
                        return;
                    }
                    for (const [key, model] of Object.entries(loaded)) {
                        if (model) {
                            loadedModelsRef.current.set(key as ToothModelKey, model);
                        }
                    }
                }

                if (cancelled) return;
                const models: Partial<Record<ToothModelKey, LoadedToothModel>> = {};
                for (const key of keys) {
                    const model = loadedModelsRef.current.get(key);
                    if (model) models[key] = model;
                }

                scene.setDentition(dentitionMode, models);
                scene.setTeeth(teethRef.current);
                scene.setSelectedTooth(selectedCodeRef.current);
                isolatedCodeRef.current = null;
                setIsolatedToothCode(null);
                scene.setIsolatedTooth(null);
                scene.setEditable(canEditRef.current);
                scene.setBrushing(isBrushingRef.current);
                setIsLoadingModels(false);
                setLoadProgress(null);
            } catch (error) {
                if (cancelled) return;
                console.error('Falha ao carregar modelos 3D do odontograma', error);
                setIsLoadingModels(false);
                setLoadProgress(null);
                setLoadError(LOAD_ERROR_FALLBACK);
            }
        };

        void ensureModels();
        return () => {
            cancelled = true;
        };
    }, [dentitionMode, retryNonce, sceneError]);

    const hoveredToothData = hoveredHit ? getToothData(teeth, hoveredHit.code) : null;
    const hasBlockingError = Boolean(loadError || sceneError);
    const errorMessage = sceneError ?? loadError;
    const retry = () => {
        setLoadError(null);
        setRetryNonce((value) => value + 1);
    };

    return (
        <div className="space-y-2.5">
            <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[radial-gradient(circle_at_50%_35%,#1e293b_0%,#0b1220_72%)]">
                <div ref={containerRef} className="relative h-[440px] w-full sm:h-[540px]" />

                {hoveredHit && hoveredToothData && (
                    <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border border-white/10 bg-slate-950/85 px-2.5 py-1.5 text-[11px] text-slate-100 shadow-lg backdrop-blur">
                        {hoveredHit.surface && (
                            <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]"
                            />
                        )}
                        <span className="font-mono font-bold text-white">{hoveredHit.code}</span>
                        <span className="text-slate-300">
                            {getToothAnatomicalName(hoveredHit.code)}
                        </span>
                        {hoveredToothData.status !== 'present' && (
                            <span
                                className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                    color: TOOTH_STATUS_META[hoveredToothData.status].colorHex,
                                    borderColor: `${TOOTH_STATUS_META[hoveredToothData.status].colorHex}66`,
                                }}
                            >
                                {TOOTH_STATUS_META[hoveredToothData.status].shortLabel}
                            </span>
                        )}
                        {hoveredHit.surface && (
                            <span className="text-slate-200">
                                <span className="text-slate-400">
                                    {SURFACE_LABELS[hoveredHit.surface]}:
                                </span>{' '}
                                <span className="font-medium">
                                    {
                                        SURFACE_CONDITION_META[
                                            hoveredToothData.surfaces[hoveredHit.surface]
                                        ].label
                                    }
                                </span>
                            </span>
                        )}
                    </div>
                )}

                {isolatedToothCode && (
                    <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-7rem)] flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-slate-950/85 px-2.5 py-1.5 text-[11px] font-semibold text-sky-100 shadow-lg backdrop-blur">
                            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                                Dente {isolatedToothCode} ·{' '}
                                {getToothAnatomicalName(isolatedToothCode)}
                            </span>
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsolatedToothCode(null)}
                            className="cursor-pointer rounded-lg border border-white/15 bg-slate-900/85 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 shadow-lg backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
                        >
                            Ver arcada completa
                        </button>
                    </div>
                )}

                <div className="absolute right-3 top-3 z-10 flex flex-wrap justify-end gap-1.5">
                    {!isolatedToothCode &&
                        CAMERA_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => sceneRef.current?.setCameraPreset(preset.id)}
                                className="cursor-pointer rounded-md border border-white/10 bg-slate-900/75 px-2 py-1 text-[11px] font-medium text-slate-200 backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
                            >
                                {preset.label}
                            </button>
                        ))}
                    <button
                        type="button"
                        aria-label={isolatedToothCode ? 'Recentralizar dente' : 'Redefinir câmera'}
                        title={isolatedToothCode ? 'Recentralizar dente' : 'Redefinir câmera'}
                        onClick={() => sceneRef.current?.resetView()}
                        className="inline-flex cursor-pointer items-center rounded-md border border-white/10 bg-slate-900/75 p-1.5 text-slate-200 backdrop-blur transition-colors hover:bg-slate-800 hover:text-white"
                    >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                </div>

                {isLoadingModels && !hasBlockingError && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-slate-950/60 text-xs text-slate-200 backdrop-blur-[2px]">
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        <span>
                            Carregando modelos 3D
                            {loadProgress
                                ? ` (${loadProgress.completed}/${loadProgress.total})`
                                : ''}
                            ...
                        </span>
                    </div>
                )}

                {hasBlockingError && (
                    <div
                        role="alert"
                        className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-5 text-center text-xs text-slate-200"
                    >
                        <TriangleAlert className="h-6 w-6 text-amber-400" aria-hidden="true" />
                        <div className="max-w-md space-y-1">
                            <p className="text-sm font-semibold text-white">
                                Visualização 3D indisponível
                            </p>
                            <p className="text-slate-300">{errorMessage ?? LOAD_ERROR_FALLBACK}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            {loadError && !sceneError && (
                                <button
                                    type="button"
                                    onClick={retry}
                                    className="cursor-pointer rounded-lg border border-blue-400/50 bg-blue-500/20 px-3 py-1.5 text-xs font-semibold text-blue-100 transition-colors hover:bg-blue-500/30"
                                >
                                    Tentar novamente
                                </button>
                            )}
                            {onRequest2D && (
                                <button
                                    type="button"
                                    onClick={onRequest2D}
                                    className="cursor-pointer rounded-lg border border-white/15 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700"
                                >
                                    Usar mapa 2D
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-1 px-1 text-[11px] leading-relaxed text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:text-slate-400">
                <span>
                    {isolatedToothCode
                        ? `Dente ${isolatedToothCode} isolado · arraste para girar · role para aproximar.`
                        : 'Arraste para girar · role para aproximar · passe o mouse para destacar a face · clique no dente para marcar · clique no número para isolar o dente.'}
                </span>
                <span
                    className="text-slate-400 dark:text-slate-500"
                    title={ODONTOGRAM_3D_ATTRIBUTION.modificationsNote}
                >
                    Modelos 3D © {ODONTOGRAM_3D_ATTRIBUTION.author} —{' '}
                    <a
                        href={ODONTOGRAM_3D_ATTRIBUTION.licenseUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline decoration-slate-400 underline-offset-2 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                        {ODONTOGRAM_3D_ATTRIBUTION.licenseLabel}
                    </a>{' '}
                    · adaptados
                </span>
            </div>
        </div>
    );
}

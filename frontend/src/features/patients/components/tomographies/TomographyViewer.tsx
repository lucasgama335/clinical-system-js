import { useMyPermissions } from '@/features/auth/hooks/useMyPermissions';
import { apiClient, getApiErrorMessage } from '@/shared/api/httpClient';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useAppStore } from '@/shared/stores/appStore';
import { useAuthStore } from '@/shared/stores/authStore';
import { cn } from '@/shared/utils/cn';
import * as cornerstone from '@cornerstonejs/core';
import dicomImageLoader from '@cornerstonejs/dicom-image-loader';
import * as cornerstoneTools from '@cornerstonejs/tools';
import { useQueryClient } from '@tanstack/react-query';
import {
    AlertTriangle,
    Check,
    ChevronDown,
    CircleQuestionMark,
    Crosshair,
    Hand,
    Loader2,
    Maximize2,
    Palette,
    Ruler,
    RotateCcw,
    Sun,
    ZoomIn,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { savePatientTomographyAnnotations } from '../../api/patientTomographyApi';
import { patientKeys } from '../../api/patientKeys';
import type { PatientTomographyDetail, PatientTomographyInstance, PatientTomographySeries } from '../../types';
import { ensureCornerstoneReady } from './cornerstoneSetup';
import { TomographyAnnotationOverlay } from './TomographyAnnotationOverlay';
import { TomographyAnnotationToolbar } from './TomographyAnnotationToolbar';
import {
    DEFAULT_ANNOTATION_COLOR,
    DEFAULT_ANNOTATION_LINE_WIDTH,
    type AnnotationTool,
    type ViewerAnnotation,
} from './tomographyAnnotations';
import { TomographyViewerHelpModal } from './TomographyViewerHelpModal';

type ViewerMode = 'stack' | 'mpr';
type ViewerTool = 'window' | 'zoom' | 'pan' | 'measure' | 'crosshairs';

interface TomographyViewerProps {
    patientId: string;
    tomography: PatientTomographyDetail;
}

interface WindowPreset {
    id: string;
    label: string;
    lower: number;
    upper: number;
}

interface AnnotationHistoryState {
    past: ViewerAnnotation[][];
    present: ViewerAnnotation[];
    future: ViewerAnnotation[][];
}

const WINDOW_PRESETS: readonly WindowPreset[] = [
    { id: 'lung', label: 'Pulmão', lower: -1350, upper: 150 },
    { id: 'mediastinum', label: 'Mediastino', lower: -160, upper: 240 },
    { id: 'bone', label: 'Osso', lower: -700, upper: 1300 },
    { id: 'brain', label: 'Encéfalo', lower: 0, upper: 80 },
    { id: 'tooth', label: 'Dente', lower: -900, upper: 2100 },
    { id: 'endodontics', label: 'Endodontia', lower: -500, upper: 1500 },
    { id: 'panoramic', label: 'Panorâmico', lower: -1050, upper: 2450 },
];

const MPR_MAX_VOLUME_BYTES = 300 * 1024 * 1024;
const MPR_LOW_MEMORY_MAX_VOLUME_BYTES = 150 * 1024 * 1024;
const MPR_DECODE_BATCH_SIZE = 6;

function getEffectiveMprMaxVolumeBytes(): number {
    if (typeof navigator === 'undefined') {
        return MPR_MAX_VOLUME_BYTES;
    }
    const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    if (typeof deviceMemory === 'number' && deviceMemory <= 4) {
        return MPR_LOW_MEMORY_MAX_VOLUME_BYTES;
    }
    return MPR_MAX_VOLUME_BYTES;
}

function sortInstancesForViewing(instances: PatientTomographyInstance[]): PatientTomographyInstance[] {
    const sorted = [...instances];
    const positions = sorted.map((item) => item.imagePositionPatient);
    const hasAllPositions = positions.every(
        (position): position is number[] =>
            Array.isArray(position) && position.length >= 3 && position.every(Number.isFinite),
    );
    if (hasAllPositions) {
        let bestAxis = 0;
        let bestRange = -1;
        for (let axis = 0; axis < 3; axis += 1) {
            const values = positions.map((position) => position![axis]!);
            const range = Math.max(...values) - Math.min(...values);
            if (range > bestRange) {
                bestRange = range;
                bestAxis = axis;
            }
        }
        sorted.sort((a, b) => {
            const diff =
                (a.imagePositionPatient?.[bestAxis] ?? 0) - (b.imagePositionPatient?.[bestAxis] ?? 0);
            if (diff !== 0) return diff;
            return (a.instanceNumber ?? 0) - (b.instanceNumber ?? 0);
        });
    } else {
        sorted.sort((a, b) => (a.instanceNumber ?? 0) - (b.instanceNumber ?? 0));
    }
    return sorted;
}

function isSeriesMprEligible(series: PatientTomographySeries): boolean {
    if (series.instances.length < 3 || !series.rows || !series.columns) {
        return false;
    }
    if (!series.instances.every((instance) => Array.isArray(instance.imagePositionPatient))) {
        return false;
    }
    const estimatedBytes = series.rows * series.columns * series.instances.length * 2;
    return estimatedBytes <= getEffectiveMprMaxVolumeBytes();
}

function buildSeriesLabel(series: PatientTomographySeries, index: number): string {
    const parts: string[] = [];
    parts.push(series.seriesNumber !== null ? `Série ${series.seriesNumber}` : `Série ${index + 1}`);
    if (series.description) parts.push(series.description);
    if (series.modality) parts.push(series.modality);
    parts.push(`${series.instanceCount} ${series.instanceCount === 1 ? 'corte' : 'cortes'}`);
    return parts.join(' · ');
}

async function fetchSeriesImageIds(
    patientId: string,
    tomographyId: string,
    instances: PatientTomographyInstance[],
    signal: AbortSignal,
    onProgress: (percent: number) => void,
): Promise<string[]> {
    const orderedInstances = sortInstancesForViewing(instances);
    const results = new Array<string>(orderedInstances.length);
    const internalController = new AbortController();
    const onExternalAbort = () => internalController.abort();
    if (signal.aborted) {
        throw new DOMException('Carregamento cancelado.', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });

    let nextIndex = 0;
    let completed = 0;

    const worker = async (): Promise<void> => {
        while (!internalController.signal.aborted) {
            const index = nextIndex;
            nextIndex += 1;
            if (index >= orderedInstances.length) {
                return;
            }
            const instance = orderedInstances[index]!;
            try {
                const { data } = await apiClient.get<ArrayBuffer>(
                    `/patients/${patientId}/tomographies/${tomographyId}/instances/${instance.id}/file`,
                    {
                        responseType: 'arraybuffer',
                        signal: internalController.signal,
                        timeout: 0,
                    },
                );
                if (internalController.signal.aborted) {
                    return;
                }
                const blob = new Blob([data], { type: 'application/dicom' });
                results[index] = dicomImageLoader.wadouri.fileManager.add(blob);
                completed += 1;
                onProgress(Math.round((completed / orderedInstances.length) * 100));
            } catch (error) {
                internalController.abort();
                throw error;
            }
        }
    };

    try {
        const concurrency = Math.min(4, orderedInstances.length);
        await Promise.all(Array.from({ length: concurrency }, () => worker()));
    } finally {
        signal.removeEventListener('abort', onExternalAbort);
    }
    if (signal.aborted) {
        throw new DOMException('Carregamento cancelado.', 'AbortError');
    }
    return results;
}

type ViewerToolGroup = NonNullable<
    ReturnType<typeof cornerstoneTools.ToolGroupManager.createToolGroup>
>;

function setupToolGroup(
    toolGroupId: string,
    viewportIds: string[],
    renderingEngineId: string,
): ViewerToolGroup {
    const toolGroup = cornerstoneTools.ToolGroupManager.createToolGroup(toolGroupId);
    if (!toolGroup) {
        throw new Error('Não foi possível criar o grupo de ferramentas do visualizador.');
    }

    const toolNames = [
        cornerstoneTools.WindowLevelTool.toolName,
        cornerstoneTools.ZoomTool.toolName,
        cornerstoneTools.PanTool.toolName,
        cornerstoneTools.StackScrollTool.toolName,
        cornerstoneTools.LengthTool.toolName,
        cornerstoneTools.AngleTool.toolName,
        ...(viewportIds.length >= 2 ? [cornerstoneTools.CrosshairsTool.toolName] : []),
    ];
    for (const toolName of toolNames) {
        if (!toolGroup.hasTool(toolName)) {
            if (toolName === cornerstoneTools.CrosshairsTool.toolName) {
                toolGroup.addTool(toolName, {
                    getReferenceLineColor: () => '#38bdf8',
                    getReferenceLineControllable: () => true,
                    getReferenceLineDraggableRotatable: () => true,
                    getReferenceLineSlabThicknessControlsOn: () => true,
                });
            } else {
                toolGroup.addTool(toolName);
            }
        }
    }

    for (const viewportId of viewportIds) {
        toolGroup.addViewport(viewportId, renderingEngineId);
    }

    toolGroup.setToolActive(cornerstoneTools.StackScrollTool.toolName, {
        bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Wheel }],
    });
    return toolGroup;
}

function setupVolume3DToolGroup(
    toolGroupId: string,
    viewportId: string,
    renderingEngineId: string,
): ViewerToolGroup {
    const toolGroup = cornerstoneTools.ToolGroupManager.createToolGroup(toolGroupId);
    if (!toolGroup) {
        throw new Error('Não foi possível criar o grupo de ferramentas do modelo 3D.');
    }

    const toolNames = [
        cornerstoneTools.TrackballRotateTool.toolName,
        cornerstoneTools.ZoomTool.toolName,
        cornerstoneTools.PanTool.toolName,
    ];
    for (const toolName of toolNames) {
        if (!toolGroup.hasTool(toolName)) {
            toolGroup.addTool(toolName);
        }
    }
    toolGroup.addViewport(viewportId, renderingEngineId);

    const mouseBindings = cornerstoneTools.Enums.MouseBindings;
    toolGroup.setToolActive(cornerstoneTools.TrackballRotateTool.toolName, {
        bindings: [{ mouseButton: mouseBindings.Primary }],
    });
    toolGroup.setToolActive(cornerstoneTools.ZoomTool.toolName, {
        bindings: [
            { mouseButton: mouseBindings.Secondary },
            { mouseButton: mouseBindings.Wheel },
        ],
    });
    toolGroup.setToolActive(cornerstoneTools.PanTool.toolName, {
        bindings: [{ mouseButton: mouseBindings.Auxiliary }],
    });
    return toolGroup;
}

function applyToolToGroup(toolGroup: ViewerToolGroup, tool: ViewerTool): void {
    const mouseBindings = cornerstoneTools.Enums.MouseBindings;
    const managedTools = [
        cornerstoneTools.WindowLevelTool.toolName,
        cornerstoneTools.ZoomTool.toolName,
        cornerstoneTools.PanTool.toolName,
        cornerstoneTools.LengthTool.toolName,
        cornerstoneTools.AngleTool.toolName,
        cornerstoneTools.CrosshairsTool.toolName,
    ];
    for (const toolName of managedTools) {
        if (toolGroup.hasTool(toolName)) {
            toolGroup.setToolPassive(toolName);
        }
    }

    const setActive = (toolName: string, mouseButton: number) => {
        toolGroup.setToolActive(toolName, { bindings: [{ mouseButton }] });
    };

    if (tool === 'window') {
        setActive(cornerstoneTools.WindowLevelTool.toolName, mouseBindings.Primary);
        setActive(cornerstoneTools.ZoomTool.toolName, mouseBindings.Secondary);
        setActive(cornerstoneTools.PanTool.toolName, mouseBindings.Auxiliary);
    } else if (tool === 'zoom') {
        setActive(cornerstoneTools.ZoomTool.toolName, mouseBindings.Primary);
        setActive(cornerstoneTools.WindowLevelTool.toolName, mouseBindings.Secondary);
    } else if (tool === 'pan') {
        setActive(cornerstoneTools.PanTool.toolName, mouseBindings.Primary);
        setActive(cornerstoneTools.WindowLevelTool.toolName, mouseBindings.Secondary);
    } else if (tool === 'measure') {
        setActive(cornerstoneTools.LengthTool.toolName, mouseBindings.Primary);
        setActive(cornerstoneTools.WindowLevelTool.toolName, mouseBindings.Secondary);
        setActive(cornerstoneTools.ZoomTool.toolName, mouseBindings.Auxiliary);
    } else {
        setActive(cornerstoneTools.CrosshairsTool.toolName, mouseBindings.Primary);
        setActive(cornerstoneTools.WindowLevelTool.toolName, mouseBindings.Secondary);
        setActive(cornerstoneTools.ZoomTool.toolName, mouseBindings.Auxiliary);
    }
}

const VOLUME_3D_PRESET = 'CT-Bone';

function configureVolume3DView(viewport: cornerstone.Types.IVolumeViewport): void {
    try {
        viewport.setProperties({ preset: VOLUME_3D_PRESET });
    } catch (error) {
        if (import.meta.env.DEV) {
            console.warn('[TomographyViewer] Falha ao aplicar preset do modelo 3D', error);
        }
    }
    const camera = viewport.getCamera();
    const focalPoint = camera.focalPoint;
    const position = camera.position;
    if (focalPoint && position) {
        const offset = [
            position[0] - focalPoint[0],
            position[1] - focalPoint[1],
            position[2] - focalPoint[2],
        ];
        const distance = Math.hypot(offset[0], offset[1], offset[2]);
        if (distance > 0) {
            const direction = [0.45, -1, 0.35];
            const norm = Math.hypot(direction[0], direction[1], direction[2]);
            viewport.setCamera({
                focalPoint,
                position: [
                    focalPoint[0] + (direction[0] / norm) * distance,
                    focalPoint[1] + (direction[1] / norm) * distance,
                    focalPoint[2] + (direction[2] / norm) * distance,
                ],
                viewUp: [0, 0, 1],
            });
        }
    }
    // Reenquadra o volume já na direção oblíqua e guarda essa câmera como inicial.
    viewport.resetCamera();
    viewport.render();
}

export default function TomographyViewer({ patientId, tomography }: TomographyViewerProps) {
    const { can } = useMyPermissions();
    const canAnnotate = can(PERMISSIONS.TOMOGRAPHIES_EDIT);
    const queryClient = useQueryClient();
    const addToast = useAppStore((state) => state.addToast);
    const selectableSeries = useMemo(
        () => tomography.series.filter((series) => series.instances.length > 0),
        [tomography.series],
    );
    const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
        () => selectableSeries[0]?.id ?? '',
    );
    const [mode, setMode] = useState<ViewerMode>('mpr');
    const [activeTool, setActiveTool] = useState<ViewerTool>('window');
    const [imageIds, setImageIds] = useState<string[]>([]);
    const [imagesLoading, setImagesLoading] = useState(false);
    const [imagesProgress, setImagesProgress] = useState(0);
    const [viewerError, setViewerError] = useState<string | null>(null);
    const [isReady, setIsReady] = useState(false);
    const [currentSlice, setCurrentSlice] = useState(0);
    const [presetsOpen, setPresetsOpen] = useState(false);
    const [activePresetId, setActivePresetId] = useState<string | null>(null);
    const [helpOpen, setHelpOpen] = useState(false);
    const [annotationMode, setAnnotationMode] = useState(false);
    const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('pen');
    const [annotationColor, setAnnotationColor] = useState(DEFAULT_ANNOTATION_COLOR);
    const [annotationLineWidth, setAnnotationLineWidth] = useState(
        DEFAULT_ANNOTATION_LINE_WIDTH,
    );
    const [annotationHistory, setAnnotationHistory] = useState<AnnotationHistoryState>(() => ({
        past: [],
        present: [...(tomography.annotations ?? [])],
        future: [],
    }));
    const pendingAnnotationsRef = useRef<ViewerAnnotation[] | null>(null);
    const savingAnnotationsRef = useRef(false);
    const annotationSaveTimerRef = useRef<number | null>(null);
    const presetsMenuRef = useRef<HTMLDivElement>(null);

    const stackElementRef = useRef<HTMLDivElement>(null);
    const axialElementRef = useRef<HTMLDivElement>(null);
    const sagittalElementRef = useRef<HTMLDivElement>(null);
    const coronalElementRef = useRef<HTMLDivElement>(null);
    const volume3dElementRef = useRef<HTMLDivElement>(null);
    const viewportAreaRef = useRef<HTMLDivElement>(null);
    const viewerInstanceId = useId();
    const engineIdRef = useRef(`tomography-engine-${viewerInstanceId}`);
    const toolGroupCounter = useRef(0);
    const activeToolRef = useRef<ViewerTool>(activeTool);
    const toolGroupRef = useRef<ViewerToolGroup | undefined>(undefined);
    const renderingEngineRef = useRef<cornerstone.RenderingEngine | null>(null);
    const stackViewportRef = useRef<cornerstone.Types.IStackViewport | null>(null);
    const currentSliceRef = useRef(currentSlice);
    const viewerEpochRef = useRef(0);

    useEffect(() => {
        activeToolRef.current = activeTool;
    }, [activeTool]);

    useEffect(() => {
        if (!presetsOpen) return;
        const handleMouseDown = (event: MouseEvent) => {
            if (!presetsMenuRef.current?.contains(event.target as Node)) {
                setPresetsOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setPresetsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [presetsOpen]);

    useEffect(() => {
        currentSliceRef.current = currentSlice;
    }, [currentSlice]);

    const effectiveSeriesId = useMemo(
        () =>
            selectableSeries.some((series) => series.id === selectedSeriesId)
                ? selectedSeriesId
                : (selectableSeries[0]?.id ?? ''),
        [selectableSeries, selectedSeriesId],
    );
    const selectedSeries = useMemo(
        () =>
            selectableSeries.find((series) => series.id === effectiveSeriesId) ??
            selectableSeries[0],
        [selectableSeries, effectiveSeriesId],
    );
    const selectedSeriesKey = useMemo(
        () =>
            selectedSeries
                ? `${selectedSeries.id}:${selectedSeries.instances.map((i) => i.id).join(',')}`
                : '',
        [selectedSeries],
    );
    const selectedSeriesRef = useRef(selectedSeries);
    useEffect(() => {
        selectedSeriesRef.current = selectedSeries;
    }, [selectedSeries]);
    const mprEligible = selectedSeries ? isSeriesMprEligible(selectedSeries) : false;
    const effectiveMode: ViewerMode = mode === 'mpr' && mprEligible ? 'mpr' : 'stack';

    // Carrega os arquivos DICOM da série selecionada via API autenticada e registra no fileManager local.
    useEffect(() => {
        const seriesToLoad = selectedSeriesRef.current;
        if (!seriesToLoad || !selectedSeriesKey) {
            return;
        }
        let cancelled = false;
        const controller = new AbortController();

        void (async () => {
            await Promise.resolve();
            if (cancelled) return;
            setImageIds([]);
            setViewerError(null);
            setImagesLoading(true);
            setImagesProgress(0);
            setCurrentSlice(0);
            setIsReady(false);
            try {
                await ensureCornerstoneReady();
                if (cancelled) return;
                dicomImageLoader.wadouri.fileManager.purge();
                cornerstone.cache.purgeCache();

                const ids = await fetchSeriesImageIds(
                    patientId,
                    tomography.id,
                    seriesToLoad.instances,
                    controller.signal,
                    (percent) => {
                        if (!cancelled) setImagesProgress(percent);
                    },
                );
                if (cancelled) return;
                setImageIds(ids);
            } catch (error) {
                controller.abort();
                dicomImageLoader.wadouri.fileManager.purge();
                cornerstone.cache.purgeCache();
                if (cancelled || (error instanceof DOMException && error.name === 'AbortError')) {
                    return;
                }
                setViewerError(
                    getApiErrorMessage(
                        error,
                        'Não foi possível carregar os arquivos DICOM desta série.',
                    ),
                );
            } finally {
                if (!cancelled) setImagesLoading(false);
            }
        })();

        return () => {
            cancelled = true;
            controller.abort();
            dicomImageLoader.wadouri.fileManager.purge();
            cornerstone.cache.purgeCache();
        };
    }, [patientId, selectedSeriesKey, tomography.id]);

    const handleStackNewImage = useCallback(() => {
        const viewport = stackViewportRef.current;
        if (viewport) {
            setCurrentSlice(viewport.getCurrentImageIdIndex());
        }
    }, []);

    // Inicializa o viewport 2D ou as quatro vistas (axial, sagital, coronal e 3D) da série/modo atual.
    useEffect(() => {
        if (imageIds.length === 0) {
            return;
        }

        let cancelled = false;
        const myEpoch = ++viewerEpochRef.current;
        let renderingEngine: cornerstone.RenderingEngine | null = null;
        let registeredToolGroup: ViewerToolGroup | undefined;
        let registeredVolume3DToolGroup: ViewerToolGroup | undefined;
        let stackElement: HTMLDivElement | null = null;
        let resizeObserver: ResizeObserver | null = null;

        const observeViewportResize = () => {
            const target = viewportAreaRef.current;
            if (!target || typeof ResizeObserver === 'undefined') {
                return;
            }
            resizeObserver = new ResizeObserver(() => {
                if (cancelled || !renderingEngine || renderingEngine.hasBeenDestroyed) {
                    return;
                }
                renderingEngine.resize(true, true);
            });
            resizeObserver.observe(target);
        };

        const initialize = async () => {
            await ensureCornerstoneReady();
            if (cancelled) return;

            const renderingEngineId = `${engineIdRef.current}-${toolGroupCounter.current}`;
            const toolGroupId = `tomography-tools-${viewerInstanceId}-${toolGroupCounter.current}`;
            toolGroupCounter.current += 1;

            try {
                setIsReady(false);
                setViewerError(null);

                if (effectiveMode === 'stack') {
                    stackElement = stackElementRef.current;
                    if (!stackElement) return;
                    renderingEngine = new cornerstone.RenderingEngine(renderingEngineId);
                    renderingEngineRef.current = renderingEngine;
                    const viewportId = `${renderingEngineId}-stack`;
                    renderingEngine.setViewports([
                        {
                            element: stackElement,
                            viewportId,
                            type: cornerstone.Enums.ViewportType.STACK,
                        },
                    ]);
                    const viewport = renderingEngine.getViewport(
                        viewportId,
                    ) as cornerstone.Types.IStackViewport;
                    stackViewportRef.current = viewport;
                    const initialIndex = Math.min(
                        Math.max(0, currentSliceRef.current),
                        imageIds.length - 1,
                    );
                    await viewport.setStack(imageIds, initialIndex);
                    if (cancelled) return;
                    viewport.render();
                    stackElement.addEventListener(
                        cornerstone.Enums.Events.STACK_NEW_IMAGE,
                        handleStackNewImage,
                    );

                    registeredToolGroup = setupToolGroup(
                        toolGroupId,
                        [viewportId],
                        renderingEngineId,
                    );
                    toolGroupRef.current = registeredToolGroup;
                    applyToolToGroup(registeredToolGroup, activeToolRef.current);
                    setCurrentSlice(viewport.getCurrentImageIdIndex());
                    observeViewportResize();
                    setIsReady(true);
                    return;
                }

                const axialElement = axialElementRef.current;
                const sagittalElement = sagittalElementRef.current;
                const coronalElement = coronalElementRef.current;
                const volume3dElement = volume3dElementRef.current;
                if (!axialElement || !sagittalElement || !coronalElement || !volume3dElement) {
                    return;
                }

                renderingEngine = new cornerstone.RenderingEngine(renderingEngineId);
                renderingEngineRef.current = renderingEngine;
                const axialViewportId = `${renderingEngineId}-axial`;
                const sagittalViewportId = `${renderingEngineId}-sagittal`;
                const coronalViewportId = `${renderingEngineId}-coronal`;
                const volume3dViewportId = `${renderingEngineId}-volume3d`;
                const orthographicViewportIds = [
                    axialViewportId,
                    sagittalViewportId,
                    coronalViewportId,
                ];
                const viewportIds = [...orthographicViewportIds, volume3dViewportId];
                renderingEngine.setViewports([
                    {
                        element: axialElement,
                        viewportId: axialViewportId,
                        type: cornerstone.Enums.ViewportType.ORTHOGRAPHIC,
                    },
                    {
                        element: sagittalElement,
                        viewportId: sagittalViewportId,
                        type: cornerstone.Enums.ViewportType.ORTHOGRAPHIC,
                    },
                    {
                        element: coronalElement,
                        viewportId: coronalViewportId,
                        type: cornerstone.Enums.ViewportType.ORTHOGRAPHIC,
                    },
                    {
                        element: volume3dElement,
                        viewportId: volume3dViewportId,
                        type: cornerstone.Enums.ViewportType.VOLUME_3D,
                    },
                ]);

                // O loader naturalizado do Cornerstone só publica imagePlaneModule após a imagem
                // ser carregada/decodificada. Pré-carregamos em lotes com concorrência limitada
                // para evitar pico de memória em estudos CBCT grandes.
                for (let offset = 0; offset < imageIds.length; offset += MPR_DECODE_BATCH_SIZE) {
                    if (cancelled) break;
                    const batch = imageIds.slice(offset, offset + MPR_DECODE_BATCH_SIZE);
                    await Promise.all(cornerstone.imageLoader.loadAndCacheImages(batch));
                }
                if (cancelled) {
                    if (viewerEpochRef.current === myEpoch) {
                        cornerstone.cache.purgeCache();
                    }
                    return;
                }

                const volumeId = `cornerstoneStreamingImageVolume:${tomography.id}-${selectedSeries?.id ?? 'series'}-${toolGroupCounter.current}`;
                await cornerstone.volumeLoader.createAndCacheVolumeFromImages(
                    volumeId,
                    imageIds,
                );
                // Libera as imagens individuais decodificadas após o volume 3D assumir a memória
                for (const id of imageIds) {
                    try {
                        cornerstone.cache.removeImageLoadObject(id);
                    } catch {
                        // ignora caso a entrada já tenha sido removida pelo cache LRU
                    }
                }
                if (cancelled) {
                    try {
                        cornerstone.cache.removeVolumeLoadObject(volumeId);
                    } catch {
                        // ignora caso já tenha sido removido
                    }
                    if (viewerEpochRef.current === myEpoch) {
                        cornerstone.cache.purgeCache();
                    }
                    return;
                }
                await cornerstone.setVolumesForViewports(
                    renderingEngine,
                    [{ volumeId }],
                    viewportIds,
                );
                if (cancelled) {
                    try {
                        cornerstone.cache.removeVolumeLoadObject(volumeId);
                    } catch {
                        // ignora caso já tenha sido removido
                    }
                    return;
                }

                const orientations = [
                    cornerstone.Enums.OrientationAxis.AXIAL,
                    cornerstone.Enums.OrientationAxis.SAGITTAL,
                    cornerstone.Enums.OrientationAxis.CORONAL,
                ];
                orthographicViewportIds.forEach((viewportId, index) => {
                    const viewport = renderingEngine!.getViewport(
                        viewportId,
                    ) as cornerstone.Types.IVolumeViewport;
                    viewport.setOrientation(orientations[index]!);
                    viewport.render();
                });

                const volume3dViewport = renderingEngine.getViewport(
                    volume3dViewportId,
                ) as cornerstone.Types.IVolumeViewport;
                volume3dViewport.resetCamera();
                configureVolume3DView(volume3dViewport);

                registeredToolGroup = setupToolGroup(
                    toolGroupId,
                    orthographicViewportIds,
                    renderingEngineId,
                );
                toolGroupRef.current = registeredToolGroup;
                applyToolToGroup(registeredToolGroup, activeToolRef.current);

                registeredVolume3DToolGroup = setupVolume3DToolGroup(
                    `${toolGroupId}-3d`,
                    volume3dViewportId,
                    renderingEngineId,
                );

                observeViewportResize();
                setIsReady(true);
            } catch (error) {
                if (cancelled) return;
                if (import.meta.env.DEV) {
                    console.error('[TomographyViewer] Falha ao inicializar viewport', error);
                }
                setViewerError(
                    getApiErrorMessage(
                        error,
                        effectiveMode === 'mpr'
                            ? 'Não foi possível reconstruir as vistas MPR e 3D desta série.'
                            : 'Não foi possível exibir a série DICOM selecionada.',
                    ),
                );
                setIsReady(false);
            }
        };

        void initialize();

        return () => {
            cancelled = true;
            resizeObserver?.disconnect();
            if (stackElement) {
                stackElement.removeEventListener(
                    cornerstone.Enums.Events.STACK_NEW_IMAGE,
                    handleStackNewImage,
                );
            }
            stackViewportRef.current = null;
            if (registeredToolGroup) {
                cornerstoneTools.ToolGroupManager.destroyToolGroup(registeredToolGroup.id);
            }
            if (registeredVolume3DToolGroup) {
                cornerstoneTools.ToolGroupManager.destroyToolGroup(
                    registeredVolume3DToolGroup.id,
                );
            }
            toolGroupRef.current = undefined;
            renderingEngineRef.current = null;
            if (renderingEngine) {
                renderingEngine.destroy();
            }
            cornerstone.cache.purgeCache();
        };
    }, [effectiveMode, handleStackNewImage, imageIds, selectedSeries?.id, tomography.id, viewerInstanceId]);

    useEffect(() => {
        if (toolGroupRef.current) {
            applyToolToGroup(toolGroupRef.current, activeTool);
        }
    }, [activeTool]);

    const applyWindowPreset = (preset: WindowPreset) => {
        if (!isReady) return;
        if (effectiveMode === 'stack' && stackViewportRef.current) {
            stackViewportRef.current.setProperties({
                voiRange: { lower: preset.lower, upper: preset.upper },
            });
            stackViewportRef.current.render();
            return;
        }
        const engine = renderingEngineRef.current;
        if (!engine) return;
        for (const viewport of engine.getViewports()) {
            if (viewport.type === cornerstone.Enums.ViewportType.VOLUME_3D) {
                continue;
            }
            const volumeViewport = viewport as cornerstone.Types.IVolumeViewport;
            volumeViewport.setProperties({
                voiRange: { lower: preset.lower, upper: preset.upper },
            });
            volumeViewport.render();
        }
    };

    const resetView = () => {
        if (!isReady) return;
        if (effectiveMode === 'stack' && stackViewportRef.current) {
            try {
                stackViewportRef.current.resetProperties();
            } catch {
                // Alguns decoders só expõem o csImage depois da primeira renderização.
            }
            stackViewportRef.current.resetCamera();
            stackViewportRef.current.render();
            return;
        }
        const engine = renderingEngineRef.current;
        if (!engine) return;
        for (const viewport of engine.getViewports()) {
            const volumeViewport = viewport as cornerstone.Types.IVolumeViewport;
            if (viewport.type !== cornerstone.Enums.ViewportType.VOLUME_3D) {
                try {
                    volumeViewport.resetProperties();
                } catch {
                    // Mantém a janela atual caso o volume ainda não tenha ator pronto.
                }
            }
            volumeViewport.resetCamera();
            volumeViewport.render();
        }
    };

    const handleResetView = () => {
        setActivePresetId(null);
        resetView();
    };

    const handleSliceChange = (nextIndex: number) => {
        setCurrentSlice(nextIndex);
        if (stackViewportRef.current) {
            void stackViewportRef.current.setImageIdIndex(nextIndex);
        }
    };

    const flushPendingAnnotations = useCallback(
        async (options?: { suppressErrorToast?: boolean }) => {
            if (!canAnnotate || savingAnnotationsRef.current) {
                return;
            }
            if (useAuthStore.getState().status !== 'authenticated') {
                pendingAnnotationsRef.current = null;
                return;
            }
            savingAnnotationsRef.current = true;
            try {
                while (pendingAnnotationsRef.current !== null) {
                    if (useAuthStore.getState().status !== 'authenticated') {
                        pendingAnnotationsRef.current = null;
                        break;
                    }
                    const annotationsToSave = pendingAnnotationsRef.current;
                    pendingAnnotationsRef.current = null;
                    try {
                        const saved = await savePatientTomographyAnnotations(
                            patientId,
                            tomography.id,
                            annotationsToSave,
                        );
                        queryClient.setQueryData<PatientTomographyDetail | undefined>(
                            patientKeys.tomographyDetail(patientId, tomography.id),
                            (current) => (current ? { ...current, annotations: saved } : current),
                        );
                    } catch (error) {
                        if (useAuthStore.getState().status !== 'authenticated') {
                            pendingAnnotationsRef.current = null;
                            break;
                        }
                        if (pendingAnnotationsRef.current === null) {
                            pendingAnnotationsRef.current = annotationsToSave;
                        }
                        if (!options?.suppressErrorToast) {
                            addToast({
                                variant: 'error',
                                title: 'Não foi possível salvar as anotações',
                                description: getApiErrorMessage(error),
                            });
                        }
                        break;
                    }
                }
            } finally {
                savingAnnotationsRef.current = false;
            }
        },
        [addToast, canAnnotate, patientId, queryClient, tomography.id],
    );

    const queueAnnotationSave = useCallback(
        (annotations: ViewerAnnotation[]) => {
            if (!canAnnotate) {
                return;
            }
            pendingAnnotationsRef.current = annotations;
            if (annotationSaveTimerRef.current !== null) {
                window.clearTimeout(annotationSaveTimerRef.current);
            }
            annotationSaveTimerRef.current = window.setTimeout(() => {
                annotationSaveTimerRef.current = null;
                void flushPendingAnnotations();
            }, 450);
        },
        [canAnnotate, flushPendingAnnotations],
    );

    useEffect(() => {
        return () => {
            if (annotationSaveTimerRef.current !== null) {
                window.clearTimeout(annotationSaveTimerRef.current);
                annotationSaveTimerRef.current = null;
            }
            if (
                pendingAnnotationsRef.current !== null &&
                useAuthStore.getState().status === 'authenticated'
            ) {
                void flushPendingAnnotations({ suppressErrorToast: true });
            }
        };
    }, [flushPendingAnnotations]);

    const commitAnnotationHistory = (next: AnnotationHistoryState) => {
        setAnnotationHistory(next);
        queueAnnotationSave(next.present);
    };

    const addAnnotation = (annotation: ViewerAnnotation) => {
        commitAnnotationHistory({
            past: [...annotationHistory.past, annotationHistory.present],
            present: [...annotationHistory.present, annotation],
            future: [],
        });
    };

    const handleUndoAnnotation = () => {
        if (annotationHistory.past.length === 0) {
            return;
        }
        const previous = annotationHistory.past[annotationHistory.past.length - 1]!;
        commitAnnotationHistory({
            past: annotationHistory.past.slice(0, -1),
            present: previous,
            future: [annotationHistory.present, ...annotationHistory.future],
        });
    };

    const handleRedoAnnotation = () => {
        if (annotationHistory.future.length === 0) {
            return;
        }
        const next = annotationHistory.future[0]!;
        commitAnnotationHistory({
            past: [...annotationHistory.past, annotationHistory.present],
            present: next,
            future: annotationHistory.future.slice(1),
        });
    };

    const handleClearAnnotations = () => {
        if (annotationHistory.present.length === 0) {
            return;
        }
        commitAnnotationHistory({
            past: [...annotationHistory.past, annotationHistory.present],
            present: [],
            future: [],
        });
    };

    if (selectableSeries.length === 0) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-950 px-6 py-16 text-center">
                <AlertTriangle className="h-8 w-8 text-amber-400" aria-hidden="true" />
                <p className="text-sm font-semibold text-white">
                    Nenhuma série com imagens DICOM disponível
                </p>
                <p className="max-w-md text-xs text-slate-400">
                    Esta tomografia não possui instâncias de imagem válidas para visualização.
                </p>
            </div>
        );
    }

    const toolButtons: Array<{
        id: ViewerTool;
        label: string;
        icon: typeof Sun;
        mprOnly?: boolean;
    }> = [
        { id: 'window', label: 'Janela/Nível', icon: Sun },
        { id: 'zoom', label: 'Zoom', icon: ZoomIn },
        { id: 'pan', label: 'Mover', icon: Hand },
        { id: 'measure', label: 'Medir', icon: Ruler },
        { id: 'crosshairs', label: 'Referência MPR', icon: Crosshair, mprOnly: true },
    ];

    const toolbarButtonClass = (active: boolean) =>
        cn(
            'inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            active
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700',
        );

    const annotationOverlayTool =
        annotationMode && canAnnotate && isReady && imageIds.length > 0 ? annotationTool : null;
    const annotationSeriesId = selectedSeries?.id ?? '';

    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-950 text-slate-100">
            <div className="flex shrink-0 flex-col gap-3 border-b border-slate-800 p-3 sm:p-4">
                <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Série
                        </label>
                        <select
                            value={effectiveSeriesId}
                            onChange={(event) => setSelectedSeriesId(event.target.value)}
                            className="min-h-9 max-w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-brand-500 sm:max-w-xl"
                        >
                            {selectableSeries.map((series, index) => (
                                <option key={series.id} value={series.id}>
                                    {buildSeriesLabel(series, index)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                            <button
                                type="button"
                                onClick={() => setMode('stack')}
                                className={cn(
                                    'rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                                    effectiveMode === 'stack'
                                        ? 'bg-brand-600 text-white'
                                        : 'text-slate-300 hover:text-white',
                                )}
                            >
                                2D
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('mpr')}
                                disabled={!mprEligible}
                                title={
                                    mprEligible
                                        ? 'Quatro vistas: axial, sagital, coronal e modelo 3D'
                                        : 'MPR + 3D indisponível para esta série (geometria incompatível ou volume muito grande)'
                                }
                                className={cn(
                                    'rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40',
                                    effectiveMode === 'mpr'
                                        ? 'bg-brand-600 text-white'
                                        : 'text-slate-300 hover:text-white',
                                )}
                            >
                                MPR + 3D
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => setHelpOpen(true)}
                            aria-label="Ajuda do visualizador"
                            title="Ajuda do visualizador"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
                        >
                            <CircleQuestionMark className="h-4 w-4" aria-hidden="true" />
                            Ajuda
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {toolButtons
                        .filter((item) => !item.mprOnly || effectiveMode === 'mpr')
                        .map((item) => {
                            const Icon = item.icon;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                        setAnnotationMode(false);
                                        setActiveTool(item.id);
                                    }}
                                    className={toolbarButtonClass(
                                        !annotationMode && activeTool === item.id,
                                    )}
                                >
                                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                    {item.label}
                                </button>
                            );
                        })}
                    <span className="mx-1 hidden h-5 w-px bg-slate-700 sm:inline-block" />
                    {canAnnotate && (
                        <>
                            <button
                                type="button"
                                onClick={() => setAnnotationMode((previous) => !previous)}
                                aria-pressed={annotationMode}
                                title="Ativar ou desativar anotações sobre as imagens"
                                className={toolbarButtonClass(annotationMode)}
                            >
                                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                                Anotação
                            </button>
                            <span className="mx-1 hidden h-5 w-px bg-slate-700 sm:inline-block" />
                        </>
                    )}
                    <div ref={presetsMenuRef} className="relative">
                        <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={presetsOpen}
                            onClick={() => setPresetsOpen((prev) => !prev)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
                        >
                            Presets
                            {activePresetId && (
                                <span className="text-[10px] font-medium text-brand-300">
                                    {WINDOW_PRESETS.find((preset) => preset.id === activePresetId)
                                        ?.label ?? ''}
                                </span>
                            )}
                            <ChevronDown
                                className={cn(
                                    'h-3.5 w-3.5 transition-transform',
                                    presetsOpen && 'rotate-180',
                                )}
                                aria-hidden="true"
                            />
                        </button>
                        {presetsOpen && (
                            <div
                                role="menu"
                                aria-label="Presets de janela e nível"
                                className="absolute left-0 top-full z-30 mt-1 w-56 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-xl"
                            >
                                {WINDOW_PRESETS.map((preset) => {
                                    const active = activePresetId === preset.id;
                                    return (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                applyWindowPreset(preset);
                                                setActivePresetId(preset.id);
                                                setPresetsOpen(false);
                                            }}
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer',
                                                active
                                                    ? 'bg-brand-600/20 text-brand-200'
                                                    : 'text-slate-200 hover:bg-slate-800',
                                            )}
                                        >
                                            <span>{preset.label}</span>
                                            {active && (
                                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    <span className="mx-1 hidden h-5 w-px bg-slate-700 sm:inline-block" />
                    <button
                        type="button"
                        onClick={handleResetView}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
                    >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Resetar
                    </button>
                </div>

                {canAnnotate && annotationMode && (
                    <TomographyAnnotationToolbar
                        activeTool={annotationTool}
                        onToolChange={setAnnotationTool}
                        color={annotationColor}
                        onColorChange={setAnnotationColor}
                        lineWidth={annotationLineWidth}
                        onLineWidthChange={setAnnotationLineWidth}
                        canUndo={annotationHistory.past.length > 0}
                        canRedo={annotationHistory.future.length > 0}
                        canClear={annotationHistory.present.length > 0}
                        onUndo={handleUndoAnnotation}
                        onRedo={handleRedoAnnotation}
                        onClear={handleClearAnnotations}
                    />
                )}
            </div>

            {imagesLoading && (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-brand-400" aria-hidden="true" />
                    <p className="text-sm text-slate-300">Carregando cortes DICOM... {imagesProgress}%</p>
                    <div className="h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                            className="h-full rounded-full bg-brand-500 transition-all"
                            style={{ width: `${imagesProgress}%` }}
                        />
                    </div>
                </div>
            )}

            {!imagesLoading && viewerError && (
                <div className="m-4 flex items-start gap-2 rounded-xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{viewerError}</span>
                </div>
            )}

            {!imagesLoading && (
                <div
                    ref={viewportAreaRef}
                    className={cn(
                        'min-h-0 flex-1 flex-col',
                        imageIds.length > 0 ? 'flex' : 'hidden',
                    )}
                >
                    {effectiveMode === 'stack' ? (
                        <div key="stack" className="relative flex min-h-0 flex-1 flex-col">
                            <div className="relative min-h-0 flex-1">
                                <div
                                    ref={stackElementRef}
                                    className="h-full w-full bg-black"
                                    aria-label="Visualizador DICOM 2D"
                                />
                                <TomographyAnnotationOverlay
                                    viewportRef={stackElementRef}
                                    view="stack"
                                    seriesId={annotationSeriesId}
                                    annotations={annotationHistory.present}
                                    tool={annotationOverlayTool}
                                    color={annotationColor}
                                    lineWidth={annotationLineWidth}
                                    onAddAnnotation={addAnnotation}
                                />
                                {!isReady && imageIds.length > 0 && (
                                    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70">
                                        <Loader2
                                            className="h-6 w-6 animate-spin text-brand-400"
                                            aria-hidden="true"
                                        />
                                    </div>
                                )}
                            </div>
                            <div className="flex shrink-0 flex-col gap-2 border-t border-slate-800 p-3 sm:flex-row sm:items-center">
                                <span className="text-xs font-medium tabular-nums text-slate-300">
                                    Corte {Math.min(currentSlice + 1, imageIds.length)} de{' '}
                                    {imageIds.length}
                                </span>
                                <input
                                    type="range"
                                    min={0}
                                    max={Math.max(0, imageIds.length - 1)}
                                    value={Math.min(currentSlice, Math.max(0, imageIds.length - 1))}
                                    onChange={(event) =>
                                        handleSliceChange(Number(event.target.value))
                                    }
                                    aria-label="Selecionar corte da tomografia"
                                    className="flex-1 accent-brand-500"
                                />
                            </div>
                        </div>
                    ) : (
                        <div
                            key="mpr"
                            className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2 bg-slate-900 p-2"
                        >
                            <div className="relative min-h-0 overflow-hidden rounded-lg border border-slate-700 bg-black shadow-sm">
                                <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-200">
                                    Axial
                                </span>
                                <div
                                    ref={axialElementRef}
                                    className="h-full w-full bg-black"
                                    aria-label="Reconstrução axial"
                                />
                                <TomographyAnnotationOverlay
                                    viewportRef={axialElementRef}
                                    view="axial"
                                    seriesId={annotationSeriesId}
                                    annotations={annotationHistory.present}
                                    tool={annotationOverlayTool}
                                    color={annotationColor}
                                    lineWidth={annotationLineWidth}
                                    onAddAnnotation={addAnnotation}
                                />
                            </div>
                            <div className="relative min-h-0 overflow-hidden rounded-lg border border-slate-700 bg-black shadow-sm">
                                <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-200">
                                    Sagital
                                </span>
                                <div
                                    ref={sagittalElementRef}
                                    className="h-full w-full bg-black"
                                    aria-label="Reconstrução sagital"
                                />
                                <TomographyAnnotationOverlay
                                    viewportRef={sagittalElementRef}
                                    view="sagittal"
                                    seriesId={annotationSeriesId}
                                    annotations={annotationHistory.present}
                                    tool={annotationOverlayTool}
                                    color={annotationColor}
                                    lineWidth={annotationLineWidth}
                                    onAddAnnotation={addAnnotation}
                                />
                            </div>
                            <div className="relative min-h-0 overflow-hidden rounded-lg border border-slate-700 bg-black shadow-sm">
                                <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-200">
                                    Coronal
                                </span>
                                <div
                                    ref={coronalElementRef}
                                    className="h-full w-full bg-black"
                                    aria-label="Reconstrução coronal"
                                />
                                <TomographyAnnotationOverlay
                                    viewportRef={coronalElementRef}
                                    view="coronal"
                                    seriesId={annotationSeriesId}
                                    annotations={annotationHistory.present}
                                    tool={annotationOverlayTool}
                                    color={annotationColor}
                                    lineWidth={annotationLineWidth}
                                    onAddAnnotation={addAnnotation}
                                />
                            </div>
                            <div className="relative min-h-0 overflow-hidden rounded-lg border border-slate-700 bg-black shadow-sm">
                                <span className="pointer-events-none absolute left-2 top-2 z-20 rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-200">
                                    3D
                                </span>
                                <div
                                    ref={volume3dElementRef}
                                    className="h-full w-full bg-black"
                                    aria-label="Modelo 3D da tomografia"
                                />
                                {isReady && (
                                    <span className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                                        Arraste para girar
                                    </span>
                                )}
                            </div>
                        </div>
                    )}
                    {!isReady && imageIds.length > 0 && effectiveMode === 'mpr' && (
                        <div className="flex shrink-0 items-center justify-center gap-2 border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
                            <Loader2 className="h-4 w-4 animate-spin text-brand-400" aria-hidden="true" />
                            Reconstruindo volume MPR e modelo 3D...
                        </div>
                    )}
                </div>
            )}

            {!imagesLoading && imageIds.length > 0 && effectiveMode === 'mpr' && (
                <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-4 py-2 text-[11px] text-slate-400">
                    <span>
                        Volume reconstruído com {selectedSeries?.instances.length ?? 0} cortes.
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        Role os planos para navegar e arraste o modelo 3D para girar
                    </span>
                </div>
            )}

            {helpOpen && <TomographyViewerHelpModal onClose={() => setHelpOpen(false)} />}
        </div>
    );
}

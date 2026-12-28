import * as cornerstone from '@cornerstonejs/core';
import {
    useEffect,
    useReducer,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type ReactElement,
    type RefObject,
} from 'react';
import {
    createAnnotationId,
    getTextAnnotationFontSize,
    MAX_ANNOTATION_POINTS,
    type AnnotationPoint,
    type AnnotationTool,
    type AnnotationViewKey,
    type ViewerAnnotation,
} from './tomographyAnnotations';

type InteractiveViewport = cornerstone.Types.IStackViewport | cornerstone.Types.IVolumeViewport;

interface TomographyAnnotationOverlayProps {
    viewportRef: RefObject<HTMLDivElement | null>;
    view: AnnotationViewKey;
    seriesId: string;
    annotations: ViewerAnnotation[];
    tool: AnnotationTool | null;
    color: string;
    lineWidth: number;
    onAddAnnotation: (annotation: ViewerAnnotation) => void;
}

type DraftState =
    | { tool: 'pen'; points: AnnotationPoint[] }
    | { tool: 'rect' | 'ellipse' | 'arrow'; points: [AnnotationPoint, AnnotationPoint] };

interface TextDraftState {
    world: AnnotationPoint;
    value: string;
}

function getViewportForElement(element: HTMLDivElement | null): InteractiveViewport | null {
    if (!element) {
        return null;
    }
    const enabledElement = cornerstone.getEnabledElement(element);
    const viewport = enabledElement?.viewport;
    if (!viewport) {
        return null;
    }
    return viewport as InteractiveViewport;
}

function getViewportSliceIndex(viewport: InteractiveViewport | null): number {
    if (!viewport) {
        return 0;
    }
    try {
        const getter = viewport.getCurrentImageIdIndex;
        if (typeof getter === 'function') {
            const value = getter.call(viewport);
            if (typeof value === 'number' && Number.isFinite(value)) {
                return Math.round(value);
            }
        }
    } catch {
        // Viewport ainda sem volume ou imagem carregados.
    }
    return 0;
}

function projectWorldPoint(
    viewport: InteractiveViewport | null,
    point: AnnotationPoint,
): [number, number] | null {
    if (!viewport) {
        return null;
    }
    try {
        const canvasPoint = viewport.worldToCanvas(point);
        if (
            Array.isArray(canvasPoint) &&
            canvasPoint.length >= 2 &&
            Number.isFinite(canvasPoint[0]) &&
            Number.isFinite(canvasPoint[1])
        ) {
            return [canvasPoint[0]!, canvasPoint[1]!];
        }
    } catch {
        // Ponto fora da projeção atual.
    }
    return null;
}

function roundCoordinate(value: number): number {
    return Math.round(value * 1000) / 1000;
}

function canvasToWorldPoint(
    viewport: InteractiveViewport | null,
    canvasPoint: [number, number],
): AnnotationPoint | null {
    if (!viewport) {
        return null;
    }
    try {
        const worldPoint = viewport.canvasToWorld(canvasPoint);
        if (
            Array.isArray(worldPoint) &&
            worldPoint.length >= 3 &&
            Number.isFinite(worldPoint[0]) &&
            Number.isFinite(worldPoint[1]) &&
            Number.isFinite(worldPoint[2])
        ) {
            return [
                roundCoordinate(worldPoint[0]!),
                roundCoordinate(worldPoint[1]!),
                roundCoordinate(worldPoint[2]!),
            ];
        }
    } catch {
        // Viewport ainda sem projeção válida.
    }
    return null;
}

function renderPenPath(
    key: string,
    points: Array<[number, number]>,
    color: string,
    lineWidth: number,
    opacity = 1,
): ReactElement {
    const path = points
        .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point[0].toFixed(2)} ${point[1].toFixed(2)}`)
        .join(' ');
    return (
        <path
            key={key}
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={lineWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={opacity}
            pointerEvents="none"
        />
    );
}

function renderTextElement(
    key: string,
    point: [number, number],
    text: string,
    color: string,
    fontSize: number,
    opacity = 1,
): ReactElement {
    return (
        <text
            key={key}
            x={point[0]}
            y={point[1]}
            fill={color}
            fontSize={fontSize}
            fontWeight={600}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            paintOrder="stroke"
            stroke="rgba(2, 6, 23, 0.7)"
            strokeWidth={Math.max(1, fontSize * 0.12)}
            strokeLinejoin="round"
            opacity={opacity}
            pointerEvents="none"
        >
            {text}
        </text>
    );
}

function renderShapeElement(
    key: string,
    tool: 'rect' | 'ellipse' | 'arrow',
    start: [number, number],
    end: [number, number],
    color: string,
    lineWidth: number,
    opacity = 1,
): ReactElement {
    if (tool === 'rect') {
        return (
            <rect
                key={key}
                x={Math.min(start[0], end[0])}
                y={Math.min(start[1], end[1])}
                width={Math.abs(end[0] - start[0])}
                height={Math.abs(end[1] - start[1])}
                fill="none"
                stroke={color}
                strokeWidth={lineWidth}
                strokeLinejoin="round"
                opacity={opacity}
                pointerEvents="none"
            />
        );
    }

    if (tool === 'ellipse') {
        return (
            <ellipse
                key={key}
                cx={(start[0] + end[0]) / 2}
                cy={(start[1] + end[1]) / 2}
                rx={Math.abs(end[0] - start[0]) / 2}
                ry={Math.abs(end[1] - start[1]) / 2}
                fill="none"
                stroke={color}
                strokeWidth={lineWidth}
                opacity={opacity}
                pointerEvents="none"
            />
        );
    }

    const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
    const headLength = Math.max(10, lineWidth * 3.5);
    const spread = Math.PI / 7;
    const head1: [number, number] = [
        end[0] - headLength * Math.cos(angle - spread),
        end[1] - headLength * Math.sin(angle - spread),
    ];
    const head2: [number, number] = [
        end[0] - headLength * Math.cos(angle + spread),
        end[1] - headLength * Math.sin(angle + spread),
    ];
    return (
        <g key={key} opacity={opacity} pointerEvents="none">
            <line
                x1={start[0]}
                y1={start[1]}
                x2={end[0]}
                y2={end[1]}
                stroke={color}
                strokeWidth={lineWidth}
                strokeLinecap="round"
            />
            <polygon
                points={`${end[0]},${end[1]} ${head1[0]},${head1[1]} ${head2[0]},${head2[1]}`}
                fill={color}
            />
        </g>
    );
}

export function TomographyAnnotationOverlay({
    viewportRef,
    view,
    seriesId,
    annotations,
    tool,
    color,
    lineWidth,
    onAddAnnotation,
}: TomographyAnnotationOverlayProps) {
    const [, forceRender] = useReducer((value: number) => value + 1, 0);
    const svgRef = useRef<SVGSVGElement>(null);
    const textInputRef = useRef<HTMLInputElement>(null);
    const rafRef = useRef<number | null>(null);
    const textDraftRef = useRef<TextDraftState | null>(null);
    const [draft, setDraft] = useState<DraftState | null>(null);
    const [textDraft, setTextDraftState] = useState<TextDraftState | null>(null);
    const [viewportState, setViewportState] = useState<{
        viewport: InteractiveViewport | null;
        sliceIndex: number;
    }>({ viewport: null, sliceIndex: 0 });

    const setTextDraft = (next: TextDraftState | null) => {
        textDraftRef.current = next;
        setTextDraftState(next);
    };

    // Atualiza a projeção das anotações quando a câmera, o corte ou o tamanho da vista mudam.
    useEffect(() => {
        const element = viewportRef.current;
        if (!element) {
            return;
        }

        const syncViewportState = () => {
            const currentViewport = getViewportForElement(viewportRef.current);
            const sliceIndex = getViewportSliceIndex(currentViewport);
            setViewportState((current) =>
                current.viewport === currentViewport && current.sliceIndex === sliceIndex
                    ? current
                    : { viewport: currentViewport, sliceIndex },
            );
            forceRender();
        };

        const scheduleUpdate = () => {
            if (rafRef.current !== null) {
                return;
            }
            rafRef.current = window.requestAnimationFrame(() => {
                rafRef.current = null;
                syncViewportState();
            });
        };

        const events = [
            cornerstone.Enums.Events.CAMERA_MODIFIED,
            cornerstone.Enums.Events.IMAGE_RENDERED,
            cornerstone.Enums.Events.STACK_NEW_IMAGE,
            cornerstone.Enums.Events.VOLUME_NEW_IMAGE,
        ];
        for (const eventName of events) {
            element.addEventListener(eventName, scheduleUpdate);
        }

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(scheduleUpdate);
            resizeObserver.observe(element);
        }
        scheduleUpdate();

        return () => {
            for (const eventName of events) {
                element.removeEventListener(eventName, scheduleUpdate);
            }
            resizeObserver?.disconnect();
            if (rafRef.current !== null) {
                window.cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, [viewportRef]);

    // Com a anotação ativa o overlay intercepta os eventos; a roda continua navegando os cortes.
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg || !tool) {
            return;
        }
        const handleWheel = (event: WheelEvent) => {
            const currentViewport = getViewportForElement(viewportRef.current);
            if (!currentViewport) {
                return;
            }
            event.preventDefault();
            const direction = event.deltaY < 0 ? -1 : 1;
            const volumeId =
                view === 'stack'
                    ? undefined
                    : (currentViewport as cornerstone.Types.IVolumeViewport).getVolumeId();
            cornerstone.utilities.scroll(
                currentViewport as Parameters<typeof cornerstone.utilities.scroll>[0],
                {
                    delta: direction,
                    debounceLoading: true,
                    volumeId,
                },
            );
            forceRender();
        };
        svg.addEventListener('wheel', handleWheel, { passive: false });
        return () => svg.removeEventListener('wheel', handleWheel);
    }, [tool, view, viewportRef]);

    const viewport = viewportState.viewport;
    const currentSliceIndex = viewportState.sliceIndex;
    const visibleAnnotations = annotations.filter(
        (annotation) =>
            annotation.seriesId === seriesId &&
            annotation.view === view &&
            annotation.sliceIndex === currentSliceIndex,
    );

    const pointerToCanvas = (event: ReactPointerEvent<SVGSVGElement>): [number, number] | null => {
        const svg = svgRef.current;
        if (!svg) {
            return null;
        }
        const rect = svg.getBoundingClientRect();
        return [event.clientX - rect.left, event.clientY - rect.top];
    };

    const pointerToWorld = (event: ReactPointerEvent<SVGSVGElement>): AnnotationPoint | null => {
        const canvasPoint = pointerToCanvas(event);
        if (!canvasPoint) {
            return null;
        }
        return canvasToWorldPoint(getViewportForElement(viewportRef.current), canvasPoint);
    };

    const finishDraft = (draftState: DraftState, endWorld?: AnnotationPoint) => {
        const currentViewport = getViewportForElement(viewportRef.current);
        if (!currentViewport) {
            return;
        }
        const sliceIndex = getViewportSliceIndex(currentViewport);

        if (draftState.tool === 'pen') {
            const points = draftState.points.slice(0, MAX_ANNOTATION_POINTS);
            if (points.length < 2) {
                return;
            }
            const first = projectWorldPoint(currentViewport, points[0]!);
            const last = projectWorldPoint(currentViewport, points[points.length - 1]!);
            if (!first || !last) {
                return;
            }
            if (points.length < 3 && Math.hypot(last[0] - first[0], last[1] - first[1]) < 3) {
                return;
            }
            onAddAnnotation({
                id: createAnnotationId(),
                seriesId,
                view,
                sliceIndex,
                tool: 'pen',
                color,
                lineWidth,
                points,
            });
            return;
        }

        const start = draftState.points[0];
        const end = endWorld ?? draftState.points[1];
        if (!start || !end) {
            return;
        }
        const startScreen = projectWorldPoint(currentViewport, start);
        const endScreen = projectWorldPoint(currentViewport, end);
        if (!startScreen || !endScreen) {
            return;
        }
        if (Math.hypot(endScreen[0] - startScreen[0], endScreen[1] - startScreen[1]) < 4) {
            return;
        }
        onAddAnnotation({
            id: createAnnotationId(),
            seriesId,
            view,
            sliceIndex,
            tool: draftState.tool,
            color,
            lineWidth,
            start,
            end,
        });
    };

    const commitTextDraft = () => {
        const current = textDraftRef.current;
        if (!current) {
            return;
        }
        textDraftRef.current = null;
        setTextDraftState(null);
        const text = current.value.trim();
        if (!text) {
            return;
        }
        const currentViewport = getViewportForElement(viewportRef.current);
        onAddAnnotation({
            id: createAnnotationId(),
            seriesId,
            view,
            sliceIndex: getViewportSliceIndex(currentViewport),
            tool: 'text',
            color,
            lineWidth,
            point: current.world,
            text,
            fontSize: getTextAnnotationFontSize(lineWidth),
        });
    };

    const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
        if (!tool || event.button !== 0) {
            return;
        }
        if (textDraftRef.current) {
            commitTextDraft();
            return;
        }
        const world = pointerToWorld(event);
        if (!world) {
            return;
        }
        event.preventDefault();
        if (tool === 'text') {
            setTextDraft({ world, value: '' });
            return;
        }
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // Captura de ponteiro indisponível (ex.: eventos sintéticos).
        }
        if (tool === 'pen') {
            setDraft({ tool: 'pen', points: [world] });
        } else {
            setDraft({ tool, points: [world, world] });
        }
    };

    const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
        if (!draft) {
            return;
        }
        const world = pointerToWorld(event);
        if (!world) {
            return;
        }
        if (draft.tool === 'pen') {
            const canvasPoint = pointerToCanvas(event);
            const currentViewport = getViewportForElement(viewportRef.current);
            const lastPoint = draft.points[draft.points.length - 1];
            const lastCanvas = lastPoint
                ? projectWorldPoint(currentViewport, lastPoint)
                : null;
            if (
                canvasPoint &&
                lastCanvas &&
                Math.hypot(canvasPoint[0] - lastCanvas[0], canvasPoint[1] - lastCanvas[1]) < 2
            ) {
                return;
            }
        }
        event.preventDefault();
        setDraft((current) => {
            if (!current) {
                return current;
            }
            if (current.tool === 'pen') {
                return { ...current, points: [...current.points, world] };
            }
            return { ...current, points: [current.points[0], world] };
        });
    };

    const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
        if (!draft) {
            return;
        }
        event.preventDefault();
        const endWorld = pointerToWorld(event) ?? undefined;
        const currentDraft = draft;
        setDraft(null);
        try {
            event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
            // Captura de ponteiro indisponível.
        }
        finishDraft(currentDraft, endWorld);
    };

    const handlePointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
        setDraft(null);
        try {
            event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
            // Captura de ponteiro indisponível.
        }
    };

    const draftScreenPoints = draft
        ? draft.points
              .map((point) => projectWorldPoint(viewport, point))
              .filter((point): point is [number, number] => point !== null)
        : [];
    const textDraftScreen = textDraft ? projectWorldPoint(viewport, textDraft.world) : null;
    const textFontSize = getTextAnnotationFontSize(lineWidth);

    return (
        <div
            className="absolute inset-0 z-10"
            data-annotation-overlay={view}
            style={{ pointerEvents: tool || textDraft ? 'auto' : 'none' }}
        >
            <svg
                ref={svgRef}
                className="absolute inset-0 h-full w-full"
                style={{
                    touchAction: 'none',
                    cursor: tool ? 'crosshair' : 'default',
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                aria-hidden="true"
            >
                {visibleAnnotations.map((annotation) => {
                    if (annotation.tool === 'pen') {
                        const points = annotation.points
                            .map((point) => projectWorldPoint(viewport, point))
                            .filter((point): point is [number, number] => point !== null);
                        if (points.length < 2) {
                            return null;
                        }
                        return renderPenPath(
                            annotation.id,
                            points,
                            annotation.color,
                            annotation.lineWidth,
                        );
                    }
                    if (annotation.tool === 'text') {
                        const point = projectWorldPoint(viewport, annotation.point);
                        if (!point) {
                            return null;
                        }
                        return renderTextElement(
                            annotation.id,
                            point,
                            annotation.text,
                            annotation.color,
                            annotation.fontSize,
                        );
                    }
                    const start = projectWorldPoint(viewport, annotation.start);
                    const end = projectWorldPoint(viewport, annotation.end);
                    if (!start || !end) {
                        return null;
                    }
                    return renderShapeElement(
                        annotation.id,
                        annotation.tool,
                        start,
                        end,
                        annotation.color,
                        annotation.lineWidth,
                    );
                })}

                {draft && draftScreenPoints.length > 0 && draft.tool === 'pen' && (
                    draftScreenPoints.length > 1
                        ? renderPenPath('annotation-draft', draftScreenPoints, color, lineWidth, 0.85)
                        : (
                            <circle
                                cx={draftScreenPoints[0]![0]}
                                cy={draftScreenPoints[0]![1]}
                                r={Math.max(1, lineWidth / 2)}
                                fill={color}
                                opacity={0.85}
                                pointerEvents="none"
                            />
                        )
                )}
                {draft && draftScreenPoints.length >= 2 && draft.tool !== 'pen'
                    ? renderShapeElement(
                          'annotation-draft',
                          draft.tool,
                          draftScreenPoints[0]!,
                          draftScreenPoints[1]!,
                          color,
                          lineWidth,
                          0.85,
                      )
                    : null}
            </svg>

            {textDraft && textDraftScreen && (
                <input
                    ref={textInputRef}
                    type="text"
                    autoFocus
                    value={textDraft.value}
                    onChange={(event) => {
                        const current = textDraftRef.current;
                        if (current) {
                            setTextDraft({ ...current, value: event.target.value });
                        }
                    }}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            commitTextDraft();
                        } else if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            setTextDraft(null);
                        }
                    }}
                    onBlur={commitTextDraft}
                    onPointerDown={(event) => event.stopPropagation()}
                    placeholder="Digite o texto..."
                    aria-label="Texto da anotação"
                    maxLength={120}
                    className="absolute z-30 rounded-md border bg-slate-950/95 px-2 py-1 font-semibold outline-none shadow-lg placeholder:text-slate-500"
                    style={{
                        left: textDraftScreen[0],
                        top: Math.max(0, textDraftScreen[1] - textFontSize),
                        minWidth: 140,
                        color,
                        fontSize: textFontSize,
                        borderColor: color,
                        lineHeight: 1.2,
                    }}
                />
            )}
        </div>
    );
}

import type {
    OdontogramDentitionMode,
    OdontogramSurfaceKey,
    OdontogramTeethMap,
    OdontogramToothStatus,
} from '@/features/patients/types';
import { getToothData, TOOTH_STATUS_META } from '@/features/patients/utils/odontogram';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import {
    computeOdontogram3DArchLayout,
    getOdontogram3DLabelPosition,
    type Odontogram3DToothPlacement,
} from './layout';
import { createToothMaterial, type ToothMaterialHandle } from './materials';
import { ToothStatusOverlayManager, type ToothStatusOverlayHandle } from './statusVisuals';
import { classifyOdontogram3DSurfaceFromHit } from './surfaces';
import { listToothModelKeysForDentition, type ToothModelKey } from './toothModelCatalog';
import type { LoadedToothModel } from './toothModelLoader';

export type Odontogram3DCameraPreset = 'frontal' | 'superior' | 'inferior' | 'lateral';

export interface Odontogram3DHit {
    code: string;
    surface: OdontogramSurfaceKey | null;
}

export interface Odontogram3DSceneCallbacks {
    onSelectTooth: (code: string) => void;
    onClickSurface: (code: string, surface: OdontogramSurfaceKey) => void;
    onClickToothLabel: (code: string) => void;
    onHover: (hit: Odontogram3DHit | null) => void;
    onContextLost?: () => void;
}

interface ToothEntry {
    placement: Odontogram3DToothPlacement;
    group: THREE.Group;
    mesh: THREE.Mesh;
    materialHandle: ToothMaterialHandle;
    overlay: ToothStatusOverlayHandle;
    labelObject: CSS2DObject;
    labelElement: HTMLButtonElement;
    labelCodeElement: HTMLSpanElement;
    labelStatusElement: HTMLSpanElement;
    status: OdontogramToothStatus;
}

type InternalCameraView = Odontogram3DCameraPreset | 'perspective';

const DEFAULT_FIT_DISTANCE = 8;
const DEFAULT_MIN_DISTANCE = 2.4;
const DEFAULT_MAX_DISTANCE = 28;
const HOVER_THROTTLE_MS = 30;
const CLICK_MAX_DISTANCE_PX = 6;
const CLICK_MAX_DURATION_MS = 700;

export class Odontogram3DScene {
    private readonly container: HTMLElement;
    private readonly callbacks: Odontogram3DSceneCallbacks;
    private readonly renderer: THREE.WebGLRenderer;
    private readonly labelRenderer: CSS2DRenderer;
    private readonly canvas: HTMLCanvasElement;
    private readonly scene: THREE.Scene;
    private readonly camera: THREE.PerspectiveCamera;
    private readonly controls: OrbitControls;
    private readonly resizeObserver: ResizeObserver;
    private readonly raycaster = new THREE.Raycaster();
    private readonly pointerNdc = new THREE.Vector2();
    private readonly cameraDirection = new THREE.Vector3();
    private readonly overlayManager = new ToothStatusOverlayManager();

    private teethRoot: THREE.Group | null = null;
    private readonly entries = new Map<string, ToothEntry>();
    private readonly pickMeshes: THREE.Mesh[] = [];
    private teeth: OdontogramTeethMap = {};
    private selectedCode: string | null = null;
    private isolatedCode: string | null = null;
    private hoveredCode: string | null = null;
    private hoveredSurface: OdontogramSurfaceKey | null = null;
    private hoveredKey: string | null = null;
    private canEdit = true;
    private isBrushing = false;
    private contextLost = false;
    private labelVisibilityMode: 'all' | 'lowerOnly' | 'upperOnly' = 'all';

    private readonly archCenter = new THREE.Vector3();
    private readonly archSize = new THREE.Vector3();
    private fitDistance = DEFAULT_FIT_DISTANCE;
    private cameraGoal: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
    private savedViewBeforeIsolation: {
        position: THREE.Vector3;
        target: THREE.Vector3;
        minDistance: number;
        maxDistance: number;
    } | null = null;
    private frameHandle: number | null = null;
    private lastFrameTime = 0;
    private isControlsActive = false;
    private readonly prevCameraPos = new THREE.Vector3();
    private readonly prevControlsTarget = new THREE.Vector3();
    private disposed = false;
    private pointerDown: {
        pointerId: number;
        x: number;
        y: number;
        time: number;
    } | null = null;
    private lastHoverCheck = 0;

    constructor(container: HTMLElement, callbacks: Odontogram3DSceneCallbacks) {
        this.container = container;
        this.callbacks = callbacks;

        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.08;
        this.renderer.setClearColor(0x000000, 0);

        this.canvas = this.renderer.domElement;
        this.canvas.style.display = 'block';
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
        this.canvas.style.touchAction = 'none';
        this.canvas.style.outline = 'none';
        this.canvas.style.cursor = 'grab';
        this.canvas.setAttribute('role', 'img');
        this.canvas.setAttribute('aria-label', 'Odontograma 3D interativo');
        container.appendChild(this.canvas);

        this.labelRenderer = new CSS2DRenderer();
        this.labelRenderer.domElement.style.position = 'absolute';
        this.labelRenderer.domElement.style.inset = '0';
        this.labelRenderer.domElement.style.pointerEvents = 'none';
        this.labelRenderer.domElement.style.overflow = 'hidden';
        container.appendChild(this.labelRenderer.domElement);

        this.scene = new THREE.Scene();
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 1.45));

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
        keyLight.position.set(3, 5, 6);
        this.scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xdbeafe, 1.2);
        fillLight.position.set(-5, 1, 4);
        this.scene.add(fillLight);

        const rimLight = new THREE.DirectionalLight(0xbfdbfe, 1.5);
        rimLight.position.set(0, 2, -6);
        this.scene.add(rimLight);

        const underLight = new THREE.DirectionalLight(0xffffff, 1.1);
        underLight.position.set(0, -5, 2);
        this.scene.add(underLight);

        this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);

        this.controls = new OrbitControls(this.camera, this.canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.09;
        this.controls.enablePan = false;
        this.controls.rotateSpeed = 0.85;
        this.controls.zoomSpeed = 0.85;
        this.controls.minDistance = DEFAULT_MIN_DISTANCE;
        this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
        this.controls.minPolarAngle = 0.05;
        this.controls.maxPolarAngle = Math.PI - 0.05;
        this.controls.addEventListener('start', this.handleControlStart);
        this.controls.addEventListener('change', this.handleControlChange);
        this.controls.addEventListener('end', this.handleControlEnd);

        this.canvas.addEventListener('pointerdown', this.handlePointerDown);
        this.canvas.addEventListener('pointerup', this.handlePointerUp);
        this.canvas.addEventListener('pointermove', this.handlePointerMove);
        this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
        this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
        this.canvas.addEventListener('wheel', this.handleControlStart, { passive: true });
        this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
        document.addEventListener('visibilitychange', this.handleVisibilityChange);

        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(container);
        this.handleResize();

        this.scheduleRender();
    }

    setDentition(
        mode: OdontogramDentitionMode,
        models: Partial<Record<ToothModelKey, LoadedToothModel>>,
    ): void {
        if (this.disposed) return;
        const isFirstBuild = this.entries.size === 0 && this.teethRoot === null;
        this.clearTeeth(true);

        const widthsByModel: Partial<Record<ToothModelKey, number>> = {};
        for (const key of listToothModelKeysForDentition(mode)) {
            const model = models[key];
            if (model) widthsByModel[key] = model.width;
        }

        const placements = computeOdontogram3DArchLayout(mode, widthsByModel);
        const root = new THREE.Group();
        root.name = 'odontogram-teeth-root';
        this.teethRoot = root;
        this.scene.add(root);

        for (const placement of placements) {
            const model = models[placement.modelKey];
            if (!model) continue;

            const materialHandle = createToothMaterial();
            const mesh = new THREE.Mesh(model.geometry, materialHandle.material);
            mesh.userData.odontogramToothCode = placement.code;

            const group = new THREE.Group();
            group.name = `odontogram-tooth-${placement.code}`;
            group.position.set(placement.x, placement.y, placement.z);
            group.rotation.y = placement.rotationY;
            group.scale.set(
                placement.side === 'left' ? placement.scale : -placement.scale,
                placement.upper ? -placement.scale : placement.scale,
                placement.scale,
            );
            group.add(mesh);
            root.add(group);
            this.pickMeshes.push(mesh);

            const labelParts = this.createLabelElement(placement);
            labelParts.element.addEventListener('click', (event) => {
                event.stopPropagation();
                this.callbacks.onClickToothLabel(placement.code);
            });
            labelParts.element.addEventListener('pointerenter', () => {
                if (this.isolatedCode === null) {
                    this.updateHover({ code: placement.code, surface: null });
                }
            });
            labelParts.element.addEventListener('pointerleave', () => {
                if (this.hoveredCode === placement.code) {
                    this.updateHover(null);
                }
            });
            const labelObject = new CSS2DObject(labelParts.element);
            const labelPosition = getOdontogram3DLabelPosition(placement);
            labelObject.position.set(labelPosition.x, labelPosition.y, labelPosition.z);
            this.scene.add(labelObject);

            this.entries.set(placement.code, {
                placement,
                group,
                mesh,
                materialHandle,
                overlay: this.overlayManager.createHandle({
                    outerGroup: group,
                    toothGeometry: model.geometry,
                    toothWidth: model.width,
                    toothDepth: model.depth,
                }),
                labelObject,
                labelElement: labelParts.element,
                labelCodeElement: labelParts.code,
                labelStatusElement: labelParts.status,
                status: 'present',
            });
        }

        const bounds = new THREE.Box3().setFromObject(root);
        if (!bounds.isEmpty()) {
            bounds.getSize(this.archSize);
            bounds.getCenter(this.archCenter);
        } else {
            this.archCenter.set(0, 0, 0);
            this.archSize.set(5, 2.4, 4.2);
        }
        this.recomputeFitDistance();
        this.applyIsolationVisibility();
        this.applyTeethData();
        this.updateLabelStyles();

        const isolatedEntry = this.isolatedCode ? this.entries.get(this.isolatedCode) : undefined;
        if (isolatedEntry) {
            this.focusIsolatedTooth(isolatedEntry, isFirstBuild);
        } else if (this.isolatedCode) {
            this.isolatedCode = null;
            this.applyIsolationVisibility();
            this.updateLabelVisibility();
            this.restoreViewAfterIsolation(isFirstBuild);
        } else if (isFirstBuild) {
            this.applyPreset('perspective', true);
        } else {
            this.applyPreset('perspective', false);
        }
        this.scheduleRender();
    }

    setTeeth(teeth: OdontogramTeethMap): void {
        this.teeth = teeth;
        if (this.disposed) return;
        this.applyTeethData();
        this.updateLabelStyles();
        this.scheduleRender();
    }

    setSelectedTooth(code: string | null): void {
        if (this.disposed || this.selectedCode === code) return;
        const previous = this.selectedCode;
        this.selectedCode = code;
        this.refreshEntryPresentation(previous);
        this.refreshEntryPresentation(code);
        this.updateLabelStyles();
        this.scheduleRender();
    }

    setIsolatedTooth(code: string | null): void {
        if (this.disposed) return;
        const nextCode = code && this.entries.has(code) ? code : null;
        if (nextCode === this.isolatedCode) return;

        if (nextCode !== null && this.isolatedCode === null) {
            this.savedViewBeforeIsolation = {
                position: this.camera.position.clone(),
                target: this.controls.target.clone(),
                minDistance: this.controls.minDistance,
                maxDistance: this.controls.maxDistance,
            };
        }

        this.isolatedCode = nextCode;
        this.applyIsolationVisibility();
        this.updateLabelStyles();

        if (nextCode) {
            const entry = this.entries.get(nextCode);
            if (entry) this.focusIsolatedTooth(entry, false);
            this.scheduleRender();
            return;
        }
        this.restoreViewAfterIsolation(false);
        this.scheduleRender();
    }

    setEditable(canEdit: boolean): void {
        this.canEdit = canEdit;
        this.updateCursor();
    }

    setBrushing(isBrushing: boolean): void {
        this.isBrushing = isBrushing;
        this.updateCursor();
    }

    setCameraPreset(preset: Odontogram3DCameraPreset): void {
        if (this.disposed || this.isolatedCode !== null) return;
        this.applyPreset(preset, false);
        this.scheduleRender();
    }

    resetView(): void {
        if (this.disposed) return;
        if (this.isolatedCode !== null) {
            const entry = this.entries.get(this.isolatedCode);
            if (entry) this.focusIsolatedTooth(entry, false);
            this.scheduleRender();
            return;
        }
        this.applyPreset('perspective', false);
        this.scheduleRender();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        if (this.frameHandle !== null) {
            cancelAnimationFrame(this.frameHandle);
            this.frameHandle = null;
        }

        this.resizeObserver.disconnect();
        this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
        this.canvas.removeEventListener('pointerup', this.handlePointerUp);
        this.canvas.removeEventListener('pointermove', this.handlePointerMove);
        this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
        this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
        this.canvas.removeEventListener('wheel', this.handleControlStart);
        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        this.controls.removeEventListener('start', this.handleControlStart);
        this.controls.removeEventListener('change', this.handleControlChange);
        this.controls.removeEventListener('end', this.handleControlEnd);
        this.controls.dispose();

        this.clearTeeth(false);
        this.overlayManager.dispose();
        this.scene.clear();
        this.renderer.dispose();
        this.canvas.remove();
        this.labelRenderer.domElement.remove();
    }

    private clearTeeth(notifyHover: boolean): void {
        if (this.teethRoot) {
            this.scene.remove(this.teethRoot);
            this.teethRoot = null;
        }
        for (const entry of this.entries.values()) {
            entry.materialHandle.material.dispose();
            entry.labelObject.removeFromParent();
            entry.labelElement.remove();
        }
        this.entries.clear();
        this.pickMeshes.length = 0;
        this.hoveredCode = null;
        this.hoveredSurface = null;
        this.hoveredKey = null;
        if (notifyHover) {
            this.callbacks.onHover(null);
        }
    }

    private applyTeethData(): void {
        if (this.entries.size === 0) return;
        for (const entry of this.entries.values()) {
            const code = entry.placement.code;
            const data = getToothData(this.teeth, code);
            entry.status = data.status;
            entry.materialHandle.setSurfaceColors(data.surfaces);
            entry.materialHandle.applyPresentation({
                selected: this.selectedCode === code,
                hovered: this.hoveredCode === code,
                hoveredSurface: this.hoveredCode === code ? this.hoveredSurface : null,
                status: data.status,
            });
            entry.overlay.setStatus(data.status);
        }
    }

    private refreshEntryPresentation(code: string | null): void {
        if (!code) return;
        const entry = this.entries.get(code);
        if (!entry) return;
        entry.materialHandle.applyPresentation({
            selected: this.selectedCode === code,
            hovered: this.hoveredCode === code,
            hoveredSurface: this.hoveredCode === code ? this.hoveredSurface : null,
            status: entry.status,
        });
    }

    private createLabelElement(placement: Odontogram3DToothPlacement): {
        element: HTMLButtonElement;
        code: HTMLSpanElement;
        status: HTMLSpanElement;
    } {
        const element = document.createElement('button');
        element.type = 'button';
        element.style.appearance = 'none';
        element.style.margin = '0';
        element.style.padding = '1px 5px 2px';
        element.style.borderRadius = '5px';
        element.style.border = '1px solid rgba(148, 163, 184, 0.32)';
        element.style.background = 'rgba(15, 23, 42, 0.72)';
        element.style.color = '#e2e8f0';
        element.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        element.style.lineHeight = '1.15';
        element.style.whiteSpace = 'nowrap';
        element.style.userSelect = 'none';
        element.style.backdropFilter = 'blur(4px)';
        element.style.pointerEvents = 'auto';
        element.style.cursor = 'pointer';

        const content = document.createElement('div');
        content.style.display = 'flex';
        content.style.flexDirection = 'column';
        content.style.alignItems = 'center';
        content.style.gap = '1px';

        const code = document.createElement('span');
        code.textContent = placement.code;
        code.style.fontSize = '10px';
        code.style.fontWeight = '700';
        code.style.letterSpacing = '0.02em';

        const status = document.createElement('span');
        status.style.fontSize = '8px';
        status.style.fontWeight = '600';
        status.style.display = 'none';

        content.append(code, status);
        element.append(content);
        return { element, code, status };
    }

    private updateLabelStyles(): void {
        for (const entry of this.entries.values()) {
            const code = entry.placement.code;
            const data = getToothData(this.teeth, code);
            const status = data.status;
            const isSelected = this.selectedCode === code;
            const isHovered = this.hoveredCode === code;
            const hasNotes = Boolean(data.notes?.trim());

            entry.labelStatusElement.textContent =
                status === 'present' ? '' : TOOTH_STATUS_META[status].shortLabel;
            entry.labelStatusElement.style.color = isSelected
                ? '#ffffff'
                : TOOTH_STATUS_META[status].colorHex;
            entry.labelStatusElement.style.display = status === 'present' ? 'none' : 'block';

            entry.labelCodeElement.textContent = hasNotes ? `${code} •` : code;
            entry.labelCodeElement.style.color = isSelected
                ? '#ffffff'
                : hasNotes
                  ? '#fbbf24'
                  : '#e2e8f0';
            entry.labelCodeElement.style.fontWeight = isSelected ? '800' : '700';

            entry.labelElement.style.borderColor = isSelected
                ? '#93c5fd'
                : isHovered
                  ? '#cbd5e1'
                  : 'rgba(148, 163, 184, 0.32)';
            entry.labelElement.style.background = isSelected
                ? '#2563eb'
                : isHovered
                  ? 'rgba(30, 41, 59, 0.94)'
                  : 'rgba(15, 23, 42, 0.72)';
            entry.labelElement.style.zIndex = isSelected ? '3' : isHovered ? '2' : '1';
            entry.labelElement.title = `Clique para visualizar o dente ${code} isolado`;
            entry.labelElement.setAttribute('aria-label', `Dente ${code}: visualizar isolado`);
        }
        this.updateLabelVisibility();
    }

    private updateLabelVisibility(): void {
        for (const entry of this.entries.values()) {
            if (this.isolatedCode !== null) {
                entry.labelObject.visible = false;
                continue;
            }
            const hiddenByView =
                (this.labelVisibilityMode === 'lowerOnly' && entry.placement.upper) ||
                (this.labelVisibilityMode === 'upperOnly' && !entry.placement.upper);
            entry.labelObject.visible = !hiddenByView;
        }
    }

    private applyIsolationVisibility(): void {
        const isolationActive = this.isolatedCode !== null;
        for (const entry of this.entries.values()) {
            entry.group.visible = !isolationActive || entry.placement.code === this.isolatedCode;
        }
        if (
            isolationActive &&
            this.hoveredCode !== null &&
            this.hoveredCode !== this.isolatedCode
        ) {
            this.updateHover(null);
        }
    }

    private focusIsolatedTooth(entry: ToothEntry, immediate: boolean): void {
        const bounds = new THREE.Box3().setFromObject(entry.group);
        if (bounds.isEmpty()) return;
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const radius = Math.max(size.x, size.y, size.z) * 0.5;
        const safeRadius = Math.max(radius, 0.12);
        const vFov = THREE.MathUtils.degToRad(this.camera.fov);
        const aspect = Math.max(this.camera.aspect, 0.2);
        const halfVertical = Math.tan(vFov / 2);
        const halfHorizontal = halfVertical * aspect;
        const distance = (safeRadius / Math.min(halfVertical, halfHorizontal)) * 1.35;
        const direction = new THREE.Vector3(0, 0.28, 1)
            .normalize()
            .applyAxisAngle(new THREE.Vector3(0, 1, 0), entry.placement.rotationY);
        const position = center.clone().add(direction.multiplyScalar(distance));

        this.controls.minDistance = Math.max(0.25, distance * 0.35);
        this.controls.maxDistance = Math.max(distance * 3.5, 6);

        if (immediate) {
            this.cameraGoal = null;
            this.camera.position.copy(position);
            this.controls.target.copy(center);
            this.controls.update();
        } else {
            this.cameraGoal = { position, target: center };
        }
    }

    private restoreViewAfterIsolation(immediate: boolean): void {
        const saved = this.savedViewBeforeIsolation;
        this.savedViewBeforeIsolation = null;
        if (!saved) {
            this.controls.minDistance = DEFAULT_MIN_DISTANCE;
            this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
            this.applyPreset('perspective', immediate);
            return;
        }
        this.controls.minDistance = saved.minDistance;
        this.controls.maxDistance = saved.maxDistance;
        if (immediate) {
            this.cameraGoal = null;
            this.camera.position.copy(saved.position);
            this.controls.target.copy(saved.target);
            this.controls.update();
        } else {
            this.cameraGoal = { position: saved.position, target: saved.target };
        }
    }

    private recomputeFitDistance(): void {
        if (this.archSize.lengthSq() <= 0) {
            this.fitDistance = DEFAULT_FIT_DISTANCE;
            return;
        }
        const vFov = THREE.MathUtils.degToRad(this.camera.fov);
        const halfHeightTangent = Math.tan(vFov / 2);
        const aspect = Math.max(this.camera.aspect, 0.2);
        const distByHeight = this.archSize.y / (2 * halfHeightTangent);
        const distByWidth = this.archSize.x / (2 * halfHeightTangent * aspect);
        this.fitDistance = Math.max(distByHeight, distByWidth) * 1.34 + this.archSize.z * 0.28;
    }

    private applyPreset(view: InternalCameraView, immediate: boolean): void {
        const center = this.archCenter;
        const dist = this.fitDistance;
        let position: THREE.Vector3;

        if (view === 'frontal') {
            position = center.clone().add(new THREE.Vector3(0, dist * 0.06, dist));
        } else if (view === 'superior') {
            position = center.clone().add(new THREE.Vector3(0, dist * 1.15, 0.001));
        } else if (view === 'inferior') {
            position = center.clone().add(new THREE.Vector3(0, -dist * 1.15, 0.001));
        } else if (view === 'lateral') {
            position = center.clone().add(new THREE.Vector3(dist, dist * 0.08, 0.001));
        } else {
            position = center.clone().add(new THREE.Vector3(dist * 0.32, dist * 0.34, dist * 0.86));
        }

        const target = center.clone();
        if (immediate) {
            this.cameraGoal = null;
            this.camera.position.copy(position);
            this.controls.target.copy(target);
            this.controls.update();
        } else {
            this.cameraGoal = { position, target };
        }
    }

    private readonly handleControlStart = () => {
        this.cameraGoal = null;
        this.isControlsActive = true;
        this.scheduleRender();
    };

    private readonly handleControlChange = () => {
        this.scheduleRender();
    };

    private readonly handleControlEnd = () => {
        this.isControlsActive = false;
        this.scheduleRender();
    };

    private readonly handleVisibilityChange = () => {
        if (document.hidden) {
            if (this.frameHandle !== null) {
                cancelAnimationFrame(this.frameHandle);
                this.frameHandle = null;
            }
            return;
        }
        this.scheduleRender();
    };

    private readonly handlePointerDown = (event: PointerEvent) => {
        if (event.button !== 0 || this.pointerDown) return;
        this.pointerDown = {
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            time: performance.now(),
        };
        this.cameraGoal = null;
    };

    private readonly handlePointerUp = (event: PointerEvent) => {
        const down = this.pointerDown;
        if (!down || down.pointerId !== event.pointerId) return;
        this.pointerDown = null;
        if (this.contextLost) return;

        const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
        const elapsed = performance.now() - down.time;
        if (moved > CLICK_MAX_DISTANCE_PX || elapsed > CLICK_MAX_DURATION_MS) {
            return;
        }

        const hit = this.pickAt(event.clientX, event.clientY);
        if (!hit) return;

        if (!this.canEdit) {
            this.callbacks.onSelectTooth(hit.code);
            return;
        }
        if (hit.surface) {
            this.callbacks.onClickSurface(hit.code, hit.surface);
        } else {
            this.callbacks.onSelectTooth(hit.code);
        }
    };

    private readonly handlePointerMove = (event: PointerEvent) => {
        if (event.pointerType === 'touch' || this.contextLost) return;
        const now = performance.now();
        if (now - this.lastHoverCheck < HOVER_THROTTLE_MS) return;
        this.lastHoverCheck = now;

        if (this.pointerDown) {
            this.updateHover(null);
            return;
        }
        this.updateHover(this.pickAt(event.clientX, event.clientY));
    };

    private readonly handlePointerLeave = () => {
        this.pointerDown = null;
        this.updateHover(null);
    };

    private readonly handlePointerCancel = (event: PointerEvent) => {
        if (this.pointerDown?.pointerId === event.pointerId) {
            this.pointerDown = null;
        }
    };

    private readonly handleContextLost = (event: Event) => {
        event.preventDefault();
        this.contextLost = true;
        this.updateHover(null);
        this.callbacks.onContextLost?.();
    };

    private updateHover(hit: Odontogram3DHit | null): void {
        const nextKey = hit ? `${hit.code}:${hit.surface ?? 'tooth'}` : null;
        if (nextKey === this.hoveredKey) return;

        const previousCode = this.hoveredCode;
        this.hoveredKey = nextKey;
        this.hoveredCode = hit?.code ?? null;
        this.hoveredSurface = hit?.surface ?? null;

        if (previousCode !== this.hoveredCode) {
            this.refreshEntryPresentation(previousCode);
            this.refreshEntryPresentation(this.hoveredCode);
            this.updateLabelStyles();
        } else if (this.hoveredCode) {
            this.refreshEntryPresentation(this.hoveredCode);
        }
        this.callbacks.onHover(hit);
        this.updateCursor();
        this.scheduleRender();
    }

    private updateCursor(): void {
        if (this.disposed) return;
        if (this.contextLost) {
            this.canvas.style.cursor = 'default';
            return;
        }
        if (this.hoveredCode) {
            this.canvas.style.cursor = this.isBrushing ? 'crosshair' : 'pointer';
            return;
        }
        this.canvas.style.cursor = 'grab';
    }

    private pickAt(clientX: number, clientY: number): Odontogram3DHit | null {
        if (this.contextLost || this.pickMeshes.length === 0) return null;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);

        const pickTargets =
            this.isolatedCode !== null
                ? this.pickMeshes.filter(
                      (mesh) => mesh.userData.odontogramToothCode === this.isolatedCode,
                  )
                : this.pickMeshes;
        const intersections = this.raycaster.intersectObjects(pickTargets, false);
        for (const intersection of intersections) {
            const code = intersection.object.userData.odontogramToothCode;
            if (typeof code !== 'string') continue;
            const entry = this.entries.get(code);
            if (!entry) continue;

            const localPoint = intersection.point.clone();
            entry.mesh.worldToLocal(localPoint);
            const localNormal = intersection.face
                ? intersection.face.normal
                : new THREE.Vector3(0, 0, 1);
            const surface = classifyOdontogram3DSurfaceFromHit(localPoint, localNormal);
            return { code, surface };
        }
        return null;
    }

    private handleResize(): void {
        if (this.disposed) return;
        const width = Math.max(this.container.clientWidth, 1);
        const height = Math.max(this.container.clientHeight, 1);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height, false);
        this.labelRenderer.setSize(width, height);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.recomputeFitDistance();
        this.scheduleRender();
    }

    private scheduleRender(): void {
        if (this.disposed || document.hidden || this.frameHandle !== null) return;
        this.lastFrameTime = performance.now();
        this.frameHandle = requestAnimationFrame(this.animate);
    }

    private readonly animate = () => {
        this.frameHandle = null;
        if (this.disposed || document.hidden) return;

        const now = performance.now();
        const deltaSeconds = Math.min((now - this.lastFrameTime) / 1000, 0.1);
        this.lastFrameTime = now;

        this.prevCameraPos.copy(this.camera.position);
        this.prevControlsTarget.copy(this.controls.target);

        if (this.cameraGoal) {
            const factor = 1 - Math.exp(-10 * deltaSeconds);
            this.camera.position.lerp(this.cameraGoal.position, factor);
            this.controls.target.lerp(this.cameraGoal.target, factor);
            if (
                this.camera.position.distanceToSquared(this.cameraGoal.position) < 1e-6 &&
                this.controls.target.distanceToSquared(this.cameraGoal.target) < 1e-6
            ) {
                this.cameraGoal = null;
            }
        }

        this.controls.update();
        if (!this.contextLost) {
            this.cameraDirection.subVectors(this.camera.position, this.controls.target);
            const directionLength = this.cameraDirection.length() || 1;
            const vertical = this.cameraDirection.y / directionLength;
            const nextVisibilityMode: 'all' | 'lowerOnly' | 'upperOnly' =
                vertical > 0.78 ? 'lowerOnly' : vertical < -0.78 ? 'upperOnly' : 'all';
            if (nextVisibilityMode !== this.labelVisibilityMode) {
                this.labelVisibilityMode = nextVisibilityMode;
                this.updateLabelVisibility();
            }
            this.renderer.render(this.scene, this.camera);
            this.labelRenderer.render(this.scene, this.camera);
        }

        const cameraMoved =
            this.camera.position.distanceToSquared(this.prevCameraPos) > 1e-7 ||
            this.controls.target.distanceToSquared(this.prevControlsTarget) > 1e-7;
        if (this.cameraGoal !== null || this.isControlsActive || cameraMoved) {
            this.frameHandle = requestAnimationFrame(this.animate);
        }
    };
}

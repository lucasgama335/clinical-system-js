import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Anthropometry3DBodyProfile } from './bodyProfile';

export type Anthropometry3DCameraPreset = 'frontal' | 'lateral' | 'posterior';

export interface Anthropometry3DSceneCallbacks {
    onContextLost?: () => void;
}

const FLOOR_Y = -2.06;
const DEFAULT_CAMERA_DISTANCE = 9.2;
const MIN_CAMERA_DISTANCE = 4.6;
const MAX_CAMERA_DISTANCE = 14;
const UPPER_ARM_LENGTH = 0.74;
const FOREARM_LENGTH = 0.62;
const THIGH_LENGTH = 0.95;
const CALF_LENGTH = 0.86;

function createEllipsoidMesh(material: THREE.Material, segments = 24): THREE.Mesh {
    const geometry = new THREE.SphereGeometry(
        1,
        segments,
        Math.max(12, Math.round(segments * 0.72)),
    );
    return new THREE.Mesh(geometry, material);
}

function createCapsuleMesh(
    radius: number,
    totalLength: number,
    material: THREE.Material,
): THREE.Mesh {
    const middleLength = Math.max(totalLength - radius * 2, 0.02);
    const geometry = new THREE.CapsuleGeometry(radius, middleLength, 8, 20);
    return new THREE.Mesh(geometry, material);
}

export class Anthropometry3DScene {
    private readonly container: HTMLElement;
    private readonly callbacks: Anthropometry3DSceneCallbacks;
    private readonly renderer: THREE.WebGLRenderer;
    private readonly canvas: HTMLCanvasElement;
    private readonly scene: THREE.Scene;
    private readonly camera: THREE.PerspectiveCamera;
    private readonly controls: OrbitControls;
    private readonly resizeObserver: ResizeObserver;

    private bodyRoot: THREE.Group | null = null;
    private cameraGoal: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
    private frameHandle: number | null = null;
    private lastFrameTime = 0;
    private isControlsActive = false;
    private readonly prevCameraPos = new THREE.Vector3();
    private readonly prevControlsTarget = new THREE.Vector3();
    private contextLost = false;
    private disposed = false;

    constructor(container: HTMLElement, callbacks: Anthropometry3DSceneCallbacks = {}) {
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
        this.canvas.setAttribute('aria-label', 'Visualização 3D interativa do biotipo corporal');
        container.appendChild(this.canvas);

        this.scene = new THREE.Scene();
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 1.5));

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.25);
        keyLight.position.set(3.5, 5, 6);
        this.scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xdbeafe, 1.15);
        fillLight.position.set(-5, 1.5, 4);
        this.scene.add(fillLight);

        const rimLight = new THREE.DirectionalLight(0xbfdbfe, 1.55);
        rimLight.position.set(0, 2.5, -6);
        this.scene.add(rimLight);

        const underLight = new THREE.DirectionalLight(0xffffff, 0.8);
        underLight.position.set(0, -5, 2);
        this.scene.add(underLight);

        this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

        this.controls = new OrbitControls(this.camera, this.canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.09;
        this.controls.enablePan = false;
        this.controls.rotateSpeed = 0.85;
        this.controls.zoomSpeed = 0.85;
        this.controls.minDistance = MIN_CAMERA_DISTANCE;
        this.controls.maxDistance = MAX_CAMERA_DISTANCE;
        this.controls.minPolarAngle = 0.55;
        this.controls.maxPolarAngle = 1.85;
        this.controls.addEventListener('start', this.handleControlStart);
        this.controls.addEventListener('change', this.handleControlChange);
        this.controls.addEventListener('end', this.handleControlEnd);

        this.controls.target.set(0, 0, 0);
        this.camera.position.set(3.2, 0.75, 8.9);
        this.controls.update();

        this.canvas.addEventListener('wheel', this.handleControlStart, { passive: true });
        this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
        document.addEventListener('visibilitychange', this.handleVisibilityChange);

        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(container);
        this.handleResize();

        this.scheduleRender();
    }

    setBodyProfile(profile: Anthropometry3DBodyProfile): void {
        if (this.disposed) return;
        this.clearBody();
        this.bodyRoot = this.createBody(profile);
        this.scene.add(this.bodyRoot);
        this.scheduleRender();
    }

    setCameraPreset(preset: Anthropometry3DCameraPreset): void {
        if (this.disposed) return;
        this.applyPreset(preset, false);
        this.scheduleRender();
    }

    resetView(): void {
        if (this.disposed) return;
        this.applyPreset('oblique', false);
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
        this.canvas.removeEventListener('wheel', this.handleControlStart);
        this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        this.controls.removeEventListener('start', this.handleControlStart);
        this.controls.removeEventListener('change', this.handleControlChange);
        this.controls.removeEventListener('end', this.handleControlEnd);
        this.controls.dispose();

        this.clearBody();
        this.scene.clear();
        this.renderer.dispose();
        this.canvas.remove();
    }

    private createBody(profile: Anthropometry3DBodyProfile): THREE.Group {
        const root = new THREE.Group();
        root.name = 'anthropometry-body-root';

        const toneColor = new THREE.Color(profile.bodyColor);
        const bodyMaterial = new THREE.MeshStandardMaterial({
            color: toneColor,
            roughness: 0.4,
            metalness: 0.12,
            emissive: toneColor,
            emissiveIntensity: 0.08,
        });

        const ringRadius = Math.min(
            Math.max(Math.max(profile.shoulderHalf, profile.hipHalf) * 1.35, 0.62),
            0.95,
        );
        const floorDisk = new THREE.Mesh(
            new THREE.CircleGeometry(ringRadius, 56),
            new THREE.MeshBasicMaterial({
                color: 0x020617,
                transparent: true,
                opacity: 0.38,
                depthWrite: false,
            }),
        );
        floorDisk.rotation.x = -Math.PI / 2;
        floorDisk.position.y = FLOOR_Y;
        root.add(floorDisk);

        const floorRing = new THREE.Mesh(
            new THREE.RingGeometry(ringRadius, ringRadius + 0.026, 72),
            new THREE.MeshBasicMaterial({
                color: toneColor,
                transparent: true,
                opacity: 0.72,
                side: THREE.DoubleSide,
                depthWrite: false,
            }),
        );
        floorRing.rotation.x = -Math.PI / 2;
        floorRing.position.y = FLOOR_Y + 0.002;
        root.add(floorRing);

        const torsoPoints = [
            new THREE.Vector2(0.001, -0.2),
            new THREE.Vector2(profile.hipHalf * 0.55, -0.16),
            new THREE.Vector2(profile.hipHalf, 0.02),
            new THREE.Vector2(profile.hipHalf * 0.95, 0.2),
            new THREE.Vector2(profile.waistHalf, 0.43),
            new THREE.Vector2(
                profile.waistHalf + (profile.chestHalf - profile.waistHalf) * 0.58,
                0.68,
            ),
            new THREE.Vector2(profile.chestHalf, 0.92),
            new THREE.Vector2(
                profile.chestHalf + (profile.shoulderHalf - profile.chestHalf) * 0.6,
                1.13,
            ),
            new THREE.Vector2(profile.shoulderHalf, 1.24),
            new THREE.Vector2(profile.shoulderHalf * 0.72, 1.34),
            new THREE.Vector2(
                Math.max(profile.neckRadius * 1.25, profile.shoulderHalf * 0.32),
                1.42,
            ),
            new THREE.Vector2(0.001, 1.47),
        ];
        const torsoCurve = new THREE.SplineCurve(torsoPoints);
        const smoothedTorsoPoints = torsoCurve.getPoints(80);
        const torsoGeometry = new THREE.LatheGeometry(smoothedTorsoPoints, 56);
        if (profile.bellyAmount > 0.02) {
            const positions = torsoGeometry.attributes.position;
            for (let index = 0; index < positions.count; index += 1) {
                const x = positions.getX(index);
                const y = positions.getY(index);
                const z = positions.getZ(index);
                const radial = Math.hypot(x, z);
                if (radial < 0.0001) continue;
                const frontFactor = Math.max(0, z / radial);
                if (frontFactor <= 0) continue;
                const verticalWeight = Math.exp(-Math.pow((y - 0.38) / 0.26, 2));
                const bulge =
                    profile.bellyAmount * 0.34 * verticalWeight * Math.pow(frontFactor, 1.35);
                positions.setZ(index, z + bulge);
            }
            positions.needsUpdate = true;
            torsoGeometry.computeVertexNormals();
        }
        const torso = new THREE.Mesh(torsoGeometry, bodyMaterial);
        torso.scale.z = 0.72;
        root.add(torso);

        const neck = new THREE.Mesh(
            new THREE.CapsuleGeometry(
                profile.neckRadius,
                Math.max(0.34 - profile.neckRadius * 2, 0.02),
                6,
                18,
            ),
            bodyMaterial,
        );
        neck.position.y = 1.51;
        root.add(neck);

        const head = createEllipsoidMesh(bodyMaterial, 32);
        head.position.y = 1.81;
        head.scale.set(
            profile.headRadius * 0.92,
            profile.headRadius * 1.16,
            profile.headRadius * 0.96,
        );
        root.add(head);

        for (const side of [-1, 1] as const) {
            const arm = new THREE.Group();
            arm.position.set(side * profile.shoulderHalf * 0.9, 1.17, 0);
            arm.rotation.z = side * 0.15;

            const shoulder = createEllipsoidMesh(bodyMaterial, 20);
            shoulder.scale.set(
                profile.upperArmRadius * 1.08,
                profile.upperArmRadius * 1.05,
                profile.upperArmRadius * 1.02,
            );
            arm.add(shoulder);

            const upperArm = createCapsuleMesh(
                profile.upperArmRadius,
                UPPER_ARM_LENGTH,
                bodyMaterial,
            );
            upperArm.position.y = -UPPER_ARM_LENGTH / 2;
            arm.add(upperArm);

            const elbow = createEllipsoidMesh(bodyMaterial, 18);
            elbow.position.y = -UPPER_ARM_LENGTH;
            elbow.scale.setScalar(profile.upperArmRadius * 0.9);
            arm.add(elbow);

            const forearm = createCapsuleMesh(profile.forearmRadius, FOREARM_LENGTH, bodyMaterial);
            forearm.position.y = -(UPPER_ARM_LENGTH + FOREARM_LENGTH / 2);
            arm.add(forearm);

            const hand = createEllipsoidMesh(bodyMaterial, 18);
            hand.position.set(0, -(UPPER_ARM_LENGTH + FOREARM_LENGTH + 0.15), 0.015);
            hand.scale.set(profile.forearmRadius * 0.95, 0.19, profile.forearmRadius * 0.6);
            arm.add(hand);

            root.add(arm);
        }

        for (const side of [-1, 1] as const) {
            const leg = new THREE.Group();
            leg.position.set(side * profile.hipHalf * 0.52, -0.05, 0);

            const hipJoint = createEllipsoidMesh(bodyMaterial, 20);
            hipJoint.scale.setScalar(profile.thighRadius * 1.05);
            leg.add(hipJoint);

            const thigh = createCapsuleMesh(profile.thighRadius, THIGH_LENGTH, bodyMaterial);
            thigh.position.y = -THIGH_LENGTH / 2;
            leg.add(thigh);

            const knee = createEllipsoidMesh(bodyMaterial, 18);
            knee.position.y = -THIGH_LENGTH;
            knee.scale.set(
                profile.thighRadius * 0.82,
                profile.calfRadius * 0.95,
                profile.thighRadius * 0.78,
            );
            leg.add(knee);

            const calf = createCapsuleMesh(profile.calfRadius, CALF_LENGTH, bodyMaterial);
            calf.position.y = -(THIGH_LENGTH + CALF_LENGTH / 2);
            leg.add(calf);

            const foot = createEllipsoidMesh(bodyMaterial, 20);
            foot.position.set(0, -(THIGH_LENGTH + CALF_LENGTH + 0.125), 0.11);
            foot.scale.set(Math.max(0.085, profile.calfRadius * 0.78), 0.075, 0.22);
            leg.add(foot);

            root.add(leg);
        }

        return root;
    }

    private clearBody(): void {
        if (!this.bodyRoot) return;
        this.scene.remove(this.bodyRoot);
        const geometries = new Set<THREE.BufferGeometry>();
        const materials = new Set<THREE.Material>();
        this.bodyRoot.traverse((object) => {
            if (object instanceof THREE.Mesh) {
                geometries.add(object.geometry);
                if (Array.isArray(object.material)) {
                    for (const material of object.material) materials.add(material);
                } else {
                    materials.add(object.material);
                }
            }
        });
        for (const geometry of geometries) geometry.dispose();
        for (const material of materials) material.dispose();
        this.bodyRoot = null;
    }

    private applyPreset(preset: 'oblique' | Anthropometry3DCameraPreset, immediate: boolean): void {
        const target = new THREE.Vector3(0, 0, 0);
        const distance = DEFAULT_CAMERA_DISTANCE;
        const position = new THREE.Vector3();

        if (preset === 'frontal') {
            position.set(0, 0.15, distance);
        } else if (preset === 'lateral') {
            position.set(distance, 0.15, 0.001);
        } else if (preset === 'posterior') {
            position.set(0, 0.15, -distance);
        } else {
            position.set(3.2, 0.75, 8.9);
        }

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

    private readonly handleContextLost = (event: Event) => {
        event.preventDefault();
        this.contextLost = true;
        this.callbacks.onContextLost?.();
    };

    private handleResize(): void {
        if (this.disposed) return;
        const width = Math.max(this.container.clientWidth, 1);
        const height = Math.max(this.container.clientHeight, 1);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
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
            this.renderer.render(this.scene, this.camera);
        }

        const cameraMoved =
            this.camera.position.distanceToSquared(this.prevCameraPos) > 1e-7 ||
            this.controls.target.distanceToSquared(this.prevControlsTarget) > 1e-7;
        if (this.cameraGoal !== null || this.isControlsActive || cameraMoved) {
            this.frameHandle = requestAnimationFrame(this.animate);
        }
    };
}

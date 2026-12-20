import type { OdontogramToothStatus } from '@/features/patients/types';
import * as THREE from 'three';
import { ODONTOGRAM_3D_IMPLANT_CROWN_CUT_Y } from './surfaces';

const CUT_Y = ODONTOGRAM_3D_IMPLANT_CROWN_CUT_Y;
const THREAD_Y_START = CUT_Y - 0.135;
const THREAD_Y_END = CUT_Y - 0.43;
const EXTRACTION_WIREFRAME_SCALE = 1.018;

interface ImplantResources {
    fixtureGeometry: THREE.BufferGeometry;
    threadGeometry: THREE.BufferGeometry;
    abutmentGeometry: THREE.BufferGeometry;
    capGeometry: THREE.BufferGeometry;
    titaniumMaterial: THREE.Material;
    threadMaterial: THREE.Material;
    abutmentMaterial: THREE.Material;
    capMaterial: THREE.Material;
}

interface EndodonticResources {
    canalGeometry: THREE.BufferGeometry;
    chamberGeometry: THREE.BufferGeometry;
    canalMaterial: THREE.Material;
}

interface ExtractionResources {
    wireframeMaterial: THREE.Material;
}

export interface ToothStatusOverlayTarget {
    outerGroup: THREE.Group;
    toothGeometry: THREE.BufferGeometry;
    toothWidth: number;
    toothDepth: number;
}

export interface ToothStatusOverlayHandle {
    setStatus: (status: OdontogramToothStatus) => void;
}

function createHelixThreadGeometry(): THREE.BufferGeometry {
    const points: THREE.Vector3[] = [];
    const turns = 4.25;
    const samples = 112;
    for (let index = 0; index <= samples; index++) {
        const t = index / samples;
        const angle = t * turns * Math.PI * 2;
        const radius = 0.94 - 0.5 * t;
        points.push(
            new THREE.Vector3(
                Math.cos(angle) * radius,
                THREE.MathUtils.lerp(THREAD_Y_START, THREAD_Y_END, t),
                Math.sin(angle) * radius,
            ),
        );
    }
    const curve = new THREE.CatmullRomCurve3(points);
    return new THREE.TubeGeometry(curve, 168, 0.105, 6, false);
}

class ToothOverlayHandle implements ToothStatusOverlayHandle {
    private readonly manager: ToothStatusOverlayManager;
    private readonly target: ToothStatusOverlayTarget;
    private container: THREE.Group | null = null;
    private implant: THREE.Group | null = null;
    private endodontic: THREE.Group | null = null;
    private extraction: THREE.Mesh | null = null;

    constructor(manager: ToothStatusOverlayManager, target: ToothStatusOverlayTarget) {
        this.manager = manager;
        this.target = target;
    }

    setStatus(status: OdontogramToothStatus): void {
        const wantsImplant = status === 'implant';
        const wantsEndodontic = status === 'endodontics';
        const wantsExtraction = status === 'extraction_indicated';

        if (!wantsImplant && !wantsEndodontic && !wantsExtraction) {
            if (this.implant) this.implant.visible = false;
            if (this.endodontic) this.endodontic.visible = false;
            if (this.extraction) this.extraction.visible = false;
            return;
        }

        const container = this.ensureContainer();

        if (wantsImplant) {
            this.ensureImplant(container);
            if (this.implant) this.implant.visible = true;
        } else if (this.implant) {
            this.implant.visible = false;
        }

        if (wantsEndodontic) {
            this.ensureEndodontic(container);
            if (this.endodontic) this.endodontic.visible = true;
        } else if (this.endodontic) {
            this.endodontic.visible = false;
        }

        if (wantsExtraction) {
            this.ensureExtraction(container);
            if (this.extraction) this.extraction.visible = true;
        } else if (this.extraction) {
            this.extraction.visible = false;
        }
    }

    private ensureContainer(): THREE.Group {
        if (!this.container) {
            this.container = new THREE.Group();
            this.container.name = 'odontogram-status-overlays';
            this.target.outerGroup.add(this.container);
        }
        return this.container;
    }

    private ensureImplant(container: THREE.Group): void {
        if (this.implant) return;
        const resources = this.manager.getImplantResources();
        const group = new THREE.Group();
        group.name = 'odontogram-implant-overlay';

        const radiusScale = Math.max(
            0.05,
            Math.min(this.target.toothWidth, this.target.toothDepth) * 0.27,
        );
        const core = new THREE.Group();
        core.scale.set(radiusScale, 1, radiusScale);
        core.add(
            new THREE.Mesh(resources.fixtureGeometry, resources.titaniumMaterial),
            new THREE.Mesh(resources.threadGeometry, resources.threadMaterial),
            new THREE.Mesh(resources.abutmentGeometry, resources.abutmentMaterial),
        );

        const cap = new THREE.Mesh(resources.capGeometry, resources.capMaterial);
        cap.position.y = CUT_Y - 0.006;
        cap.scale.set(
            Math.max(this.target.toothWidth * 0.34, 0.08),
            1,
            Math.max(this.target.toothDepth * 0.34, 0.08),
        );

        group.add(core, cap);
        container.add(group);
        this.implant = group;
    }

    private ensureEndodontic(container: THREE.Group): void {
        if (this.endodontic) return;
        const resources = this.manager.getEndodonticResources();
        const group = new THREE.Group();
        group.name = 'odontogram-endodontic-overlay';
        const minDimension = Math.min(this.target.toothWidth, this.target.toothDepth);
        const scaleXZ = Math.min(1.4, Math.max(0.72, minDimension / 0.38));
        group.scale.set(scaleXZ, 1, scaleXZ);
        group.add(
            new THREE.Mesh(resources.canalGeometry, resources.canalMaterial),
            new THREE.Mesh(resources.chamberGeometry, resources.canalMaterial),
        );
        container.add(group);
        this.endodontic = group;
    }

    private ensureExtraction(container: THREE.Group): void {
        if (this.extraction) return;
        const resources = this.manager.getExtractionResources();
        const wireframe = new THREE.Mesh(this.target.toothGeometry, resources.wireframeMaterial);
        wireframe.name = 'odontogram-extraction-wireframe';
        wireframe.scale.setScalar(EXTRACTION_WIREFRAME_SCALE);
        wireframe.renderOrder = 2;
        container.add(wireframe);
        this.extraction = wireframe;
    }
}

export class ToothStatusOverlayManager {
    private implantResources: ImplantResources | null = null;
    private endodonticResources: EndodonticResources | null = null;
    private extractionResources: ExtractionResources | null = null;
    private readonly geometries: THREE.BufferGeometry[] = [];
    private readonly materials: THREE.Material[] = [];

    createHandle(target: ToothStatusOverlayTarget): ToothStatusOverlayHandle {
        return new ToothOverlayHandle(this, target);
    }

    getImplantResources(): ImplantResources {
        if (this.implantResources) return this.implantResources;

        const fixtureGeometry = new THREE.CylinderGeometry(0.92, 0.4, 0.33, 24);
        fixtureGeometry.translate(0, CUT_Y - 0.28, 0);

        const abutmentGeometry = new THREE.CylinderGeometry(0.6, 0.98, 0.16, 24);
        abutmentGeometry.translate(0, CUT_Y - 0.04, 0);

        const capGeometry = new THREE.CylinderGeometry(1, 1, 0.012, 24);
        const threadGeometry = createHelixThreadGeometry();

        const titaniumMaterial = new THREE.MeshStandardMaterial({
            color: '#c2cfdf',
            roughness: 0.3,
            metalness: 0.45,
            emissive: '#5b6b80',
            emissiveIntensity: 0.1,
        });
        const threadMaterial = new THREE.MeshStandardMaterial({
            color: '#94a3b8',
            roughness: 0.28,
            metalness: 0.5,
            emissive: '#475569',
            emissiveIntensity: 0.1,
        });
        const abutmentMaterial = new THREE.MeshStandardMaterial({
            color: '#d9a441',
            roughness: 0.3,
            metalness: 0.35,
            emissive: '#7a5410',
            emissiveIntensity: 0.18,
        });
        const capMaterial = new THREE.MeshStandardMaterial({
            color: '#f1f5ff',
            roughness: 0.4,
            metalness: 0.05,
        });

        this.geometries.push(fixtureGeometry, abutmentGeometry, capGeometry, threadGeometry);
        this.materials.push(titaniumMaterial, threadMaterial, abutmentMaterial, capMaterial);

        this.implantResources = {
            fixtureGeometry,
            threadGeometry,
            abutmentGeometry,
            capGeometry,
            titaniumMaterial,
            threadMaterial,
            abutmentMaterial,
            capMaterial,
        };
        return this.implantResources;
    }

    getEndodonticResources(): EndodonticResources {
        if (this.endodonticResources) return this.endodonticResources;

        const canalGeometry = new THREE.CylinderGeometry(0.06, 0.012, 0.79, 14);
        canalGeometry.translate(0, -0.045, 0);
        const chamberGeometry = new THREE.SphereGeometry(0.072, 14, 10);
        chamberGeometry.translate(0, 0.28, 0);
        const canalMaterial = new THREE.MeshStandardMaterial({
            color: '#9333ea',
            roughness: 0.3,
            metalness: 0,
            emissive: '#a855f7',
            emissiveIntensity: 0.85,
        });

        this.geometries.push(canalGeometry, chamberGeometry);
        this.materials.push(canalMaterial);
        this.endodonticResources = { canalGeometry, chamberGeometry, canalMaterial };
        return this.endodonticResources;
    }

    getExtractionResources(): ExtractionResources {
        if (this.extractionResources) return this.extractionResources;

        const wireframeMaterial = new THREE.MeshBasicMaterial({
            color: '#ff4d4f',
            wireframe: true,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            toneMapped: false,
        });
        this.materials.push(wireframeMaterial);
        this.extractionResources = { wireframeMaterial };
        return this.extractionResources;
    }

    dispose(): void {
        for (const geometry of this.geometries) geometry.dispose();
        for (const material of this.materials) material.dispose();
        this.geometries.length = 0;
        this.materials.length = 0;
        this.implantResources = null;
        this.endodonticResources = null;
        this.extractionResources = null;
    }
}

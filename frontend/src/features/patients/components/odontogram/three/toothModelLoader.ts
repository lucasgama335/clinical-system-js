import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TOOTH_MODEL_URLS } from './toothModelAssets';
import type { ToothModelKey } from './toothModelCatalog';

export interface LoadedToothModel {
    geometry: THREE.BufferGeometry;
    width: number;
    height: number;
    depth: number;
}

export async function loadToothModels(
    keys: readonly ToothModelKey[],
    onProgress?: (loaded: number, total: number) => void,
): Promise<Partial<Record<ToothModelKey, LoadedToothModel>>> {
    const uniqueKeys = [...new Set(keys)];
    const loader = new GLTFLoader();
    let completed = 0;

    const loadedGeometries: THREE.BufferGeometry[] = [];
    const results = await Promise.allSettled(
        uniqueKeys.map(async (key) => {
            const gltf = await loader.loadAsync(TOOTH_MODEL_URLS[key]);
            const geometries: THREE.BufferGeometry[] = [];
            gltf.scene.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                const material = object.material;
                if (Array.isArray(material)) {
                    material.forEach((item) => item.dispose());
                } else {
                    material.dispose();
                }
                if (geometries.length === 0) {
                    geometries.push(object.geometry);
                    loadedGeometries.push(object.geometry);
                } else {
                    object.geometry.dispose();
                }
            });
            const geometry = geometries[0];
            if (!geometry) {
                throw new Error(`Modelo 3D sem geometria: ${key}`);
            }
            geometry.computeBoundingBox();
            const box = geometry.boundingBox ?? new THREE.Box3();
            const size = new THREE.Vector3();
            box.getSize(size);
            completed += 1;
            onProgress?.(completed, uniqueKeys.length);
            return [
                key,
                {
                    geometry,
                    width: Math.max(size.x, 0.01),
                    height: Math.max(size.y, 0.01),
                    depth: Math.max(size.z, 0.01),
                },
            ] as const;
        }),
    );

    const rejected = results.find(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (rejected) {
        for (const geometry of loadedGeometries) {
            geometry.dispose();
        }
        throw rejected.reason;
    }

    const entries = results.map(
        (result) => (result as PromiseFulfilledResult<readonly [ToothModelKey, LoadedToothModel]>).value,
    );
    return Object.fromEntries(entries) as Partial<Record<ToothModelKey, LoadedToothModel>>;
}

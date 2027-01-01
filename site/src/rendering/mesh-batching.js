import * as T from 'three';
import { junta as mergeGeometry } from './lod.js';

// Batch meshes with matching materials and shadow settings to reduce draw calls.
export function batchMeshes(group, fixed) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  const inverseWorldMatrix = group.matrixWorld.clone().invert();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const hasVertexColors = Object.keys(mesh.geometry.attributes).includes('color');
    const key = [mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, hasVertexColors].join();
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(mesh);
  });

  const result = new T.Group();
  result.name = group.name;
  Object.assign(result.userData, group.userData);
  for (const batch of batches.values()) {
    const first = batch[0];
    if (Array.isArray(first.material) || batch.some((mesh) => mesh.isInstancedMesh)) return group;
    // The merged vertices are computed on first access.
    const geometry = mergeGeometry(batch, inverseWorldMatrix, fixed && !group.name);
    geometry.userData.fixa = !!fixed;
    const mesh = new T.Mesh(geometry, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    result.add(mesh);
  }

  group.traverse((object) => {
    if (object.geometry && !object.geometry.userData.fixa) object.geometry.dispose();
  });
  return result;
}

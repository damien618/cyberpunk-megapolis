import * as THREE from 'three';

const CELL_SIZE = 8;
const cellAt = coordinate => Math.floor(coordinate / CELL_SIZE);
const cellKey = (x, z) => `${x},${z}`;

// The detached city meshes never move. Index their individual world-space
// bounds, but test the original geometry and material for every actual hit.
export function indexMegapolisCollisions(meshes) {
  const cells = new Map();
  const allEntries = [];
  const instanceMatrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    if (!mesh.isMesh || mesh.userData.skipCollide === true) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const ground = mesh.userData.prefab !== '__travel_car' &&
      (mesh.isInstancedMesh || !materials.some(material => material?.transparent));
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    for (let i = 0; i < count; i++) {
      const matrix = mesh.matrixWorld.clone();
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, instanceMatrix);
        matrix.multiply(instanceMatrix);
      }
      const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(matrix).expandByScalar(1e-5);
      if (bounds.isEmpty()) continue;
      const entry = { bounds, matrix, mesh, ground, order: allEntries.length, instanceId: mesh.isInstancedMesh ? i : undefined };
      allEntries.push(entry);
      for (let x = cellAt(bounds.min.x); x <= cellAt(bounds.max.x); x++) {
        for (let z = cellAt(bounds.min.z); z <= cellAt(bounds.max.z); z++) {
          const key = cellKey(x, z);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(entry);
        }
      }
    }
  }

  const proxy = new THREE.Mesh();
  const hitPoint = new THREE.Vector3();
  const end = new THREE.Vector3();
  const hits = [];
  const candidates = new Set();
  function getCandidates(raycaster) {
    const { ray, far } = raycaster;
    if (!Number.isFinite(far)) return allEntries;
    ray.at(far, end);
    const x0 = cellAt(Math.min(ray.origin.x, end.x));
    const x1 = cellAt(Math.max(ray.origin.x, end.x));
    const z0 = cellAt(Math.min(ray.origin.z, end.z));
    const z1 = cellAt(Math.max(ray.origin.z, end.z));
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > cells.size) return allEntries;
    if (x0 === x1 && z0 === z1) return cells.get(cellKey(x0, z0)) ?? [];
    candidates.clear();
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const entries = cells.get(cellKey(x, z));
        if (!entries) continue;
        for (const entry of entries) candidates.add(entry);
      }
    }
    return candidates;
  }

  return function intersectCity(raycaster, groundOnly, accepts) {
    const { ray, far } = raycaster;
    let best = null;
    let bestOrder = Infinity;
    let maxDistanceSq = far * far;
    for (const entry of getCandidates(raycaster)) {
      const { mesh, bounds, ground, instanceId } = entry;
      if ((groundOnly ? !ground : instanceId === undefined) || !mesh.layers.test(raycaster.layers)) continue;
      if (!bounds.containsPoint(ray.origin) &&
          (!ray.intersectBox(bounds, hitPoint) || ray.origin.distanceToSquared(hitPoint) > maxDistanceSq)) continue;
      if (instanceId === undefined) {
        mesh.raycast(raycaster, hits);
      } else {
        proxy.geometry = mesh.geometry;
        proxy.material = mesh.material;
        proxy.matrixWorld = entry.matrix;
        proxy.raycast(raycaster, hits);
      }
      for (const hit of hits) {
        if (!accepts(hit.point)) continue;
        if (best && (hit.distance > best.distance ||
            (hit.distance === best.distance && entry.order >= bestOrder))) continue;
        hit.object = mesh;
        if (instanceId !== undefined) hit.instanceId = instanceId;
        best = hit;
        bestOrder = entry.order;
        maxDistanceSq = hit.distance * hit.distance;
      }
      hits.length = 0;
    }
    return best;
  };
}

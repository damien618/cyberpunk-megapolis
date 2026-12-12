// Coordinates in the rendered city (Unity's X has already been mirrored).
// The western street is a single through lane between the charging bays and
// the parked van. The north approach ends at a physical checkpoint.
import * as THREE from 'three';

export const roadRoutes = [
  [
    [-117, -.5], [-61, -.5], [-55, -.45], [-42, -1], [-34, -.5], [-29, -.15], [-21, -.5], [-5, -1.5],
    [5, -1.95], [17, -1.8], [26, -1.8], [32, -1], [38, 3.9], [55, 3.9], [63, 2.3], [66.5, 2.3], [70, 3.45],
    [76, 3.65], [87.8, 3.65]
  ],
  [
    [33, -64.5], [33.5, -57], [33.7, -35], [33.7, -13], [33.7, -3], [34, 1], [38, 3.9], [55, 3.9], [63, 2.3],
    [66.5, 2.3], [70, 3.45], [76, 3.65], [87.8, 3.65]
  ],
];

export const footRoutes = [
  // Cross on the west side of the parked SUV. The through route stays on
  // the building side of it, past the end of the crossing.
  [[-64, 3.65], [-57, 3.55], [-55.65, 2.85], [-55.65, -6.5], [-51, -5], [-43.5, -5.5], [-42, -7]],
  [
    [-65, 4.6], [-57, 4.6], [-54, 4.85], [-49, 4.85], [-45, 5], [-38, 4.5], [-35, 2.5], [-33, 2.5], [-27, 2], [-21.5, 2.5],
    [-20, 4], [-15, 4]
  ],
  [
    [-12, -7], [4.5, -7], [7.5, -6], [13.5, -6.5], [15, -7], [22, -7], [23, -5.5], [22, -4.5], [22, 7],
    [24.5, 13], [24, 21], [25, 22], [25, 23.5], [24, 26.5], [24, 31]
  ],
  // Parallel promenades on the stadium approach, shopfronts and station plaza.
  [[-58.6,42],[-58.6,61]],
  [[-57.4,42],[-57.4,61]],
  [[-32,-28],[-26,-28],[-21,-28]],
  [[-71,3.8],[-59,3.8]],
];

// Detectors span the painted crossing and both curb ramps. A separate gate
// meters the two roads before their lanes merge at the east side of the junction.
export const crossings = [
  {x: -54.25, z: -1, halfX: 1.7, halfZ: 4.45},
  {x: 22.2, z: -1, halfX: 1.45, halfZ: 4.45},
  {x: 32, z: -11, halfX: 4.45, halfZ: 1.35},
];

export function airRoutes(markers) {
  // Offsets place the near lane above the residential street, the middle
  // service in the western skyline, and the express lane high above both.
  const offsets = [
    [[-151, -5], [41, -5], [49, -19], [49, -68], [-150, -68], [-162, -54], [-162, -19]],
    [[-20, 0], [65, 0], [292, -31], [307, -49], [307, -89], [-18, -89], [-34, -64]],
    [[-150, 0], [170, 0], [200, 43], [170, 118], [-157, 118], [-187, 68]],
  ];
  return [...markers].sort((a, b) => a.y - b.y).map((m, i) => ({
                                                      points:
                                                          offsets[i].map(([dx, dz]) => [m.x + dx, m.z + dz]),
                                                      y: m.y,
                                                    }));
}

// Bake distance, heading and support once. At runtime sampling is two array
// reads and interpolation, independent of city mesh and polygon counts.
export function makeTrack(points, {radius, closed = false, ground, altitude = 0}) {
  const vertices = points.map(([x, z]) => new THREE.Vector2(x, z));
  const path = new THREE.CurvePath();
  const corners = vertices.map((v, i) => {
    if (!closed && (i === 0 || i === vertices.length - 1)) return {enter: v, exit: v};
    const prev = vertices[(i + vertices.length - 1) % vertices.length];
    const next = vertices[(i + 1) % vertices.length];
    const cut = Math.min(radius, v.distanceTo(prev) * .46, v.distanceTo(next) * .46);
    return {
      enter: v.clone().lerp(prev, cut / v.distanceTo(prev)),
      exit: v.clone().lerp(next, cut / v.distanceTo(next))
    };
  });
  for (let i = 0; i < (closed ? vertices.length : vertices.length - 1); i++) {
    const j = (i + 1) % vertices.length;
    path.add(new THREE.LineCurve(corners[i].exit, corners[j].enter));
    if (corners[j].enter !== corners[j].exit)
      path.add(new THREE.QuadraticBezierCurve(corners[j].enter, vertices[j], corners[j].exit));
  }
  const length = path.getLength(), count = Math.ceil(length / (closed ? 1.5 : .35));
  const positions = [];
  for (let i = 0; i <= count; i++) {
    const v = path.getPoint(i / count);
    positions.push(new THREE.Vector3(v.x, ground ? ground(v.x, v.y) : altitude, v.y));
  }
  const step = length / count;
  const zones = [];
  if (!closed)
    for (const [index, c] of crossings.entries()) {
      const inside = positions.map(p => Math.abs(p.x - c.x) <= c.halfX && Math.abs(p.z - c.z) <= c.halfZ);
      const first = inside.indexOf(true);
      if (first >= 0) zones.push({index, start: first * step, end: inside.lastIndexOf(true) * step});
    }
  return {
    length,
    zones,
    nearest(x, z) {
      let best = Infinity, index = 0;
      for (let i = 0; i < positions.length; i++) {
        const p = positions[i], distance = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (distance < best) {
          best = distance;
          index = i;
        }
      }
      return index * step;
    },
    sample(distance, pos, dir) {
      const d = closed ? THREE.MathUtils.euclideanModulo(distance, length) :
                         THREE.MathUtils.clamp(distance, 0, length);
      const f = d / step, i = Math.min(count - 1, Math.floor(f));
      pos.lerpVectors(positions[i], positions[i + 1], f - i);
      dir.subVectors(positions[i + 1], positions[i]);
      dir.y = 0;
      dir.normalize();
    }
  };
}

// Index only surfaces used by these routes. Raycasting the entire city per
// footstep is especially expensive with the original instanced source meshes.
export function streetHeightSampler(groups) {
  const cells = new Map(), matrix = new THREE.Matrix4();
  const minX = -122, maxX = 151, minZ = -70, maxZ = 35, cell = 8;
  const key = (x, z) => x * 1000 + z;
  for (const group of groups)
    for (const mesh of group.children) {
      if (!mesh.isMesh || mesh.isBatchedMesh) continue;
      const mat = mesh.material?.name || '';
      if (!['CP_Sidewalk', 'CP_Asphalt', 'CP_Curbstone', 'CP_Deck', 'Road connection asphalt'].includes(mat))
        continue;
      const geo = mesh.geometry, pos = geo.attributes.position, idx = geo.index;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const box = new THREE.Box3(),
            vertices = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let j = 0; j < (mesh.isInstancedMesh ? mesh.count : 1); j++) {
        if (mesh.isInstancedMesh)
          mesh.getMatrixAt(j, matrix);
        else
          matrix.copy(mesh.matrixWorld);
        box.copy(geo.boundingBox).applyMatrix4(matrix);
        if (box.max.x < minX || box.min.x > maxX || box.min.z > maxZ || box.max.z < minZ || box.min.y > .18 ||
            box.max.y < -.3)
          continue;
        for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
          for (let k = 0; k < 3; k++)
            vertices[k].fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(matrix);
          const [a, b, c] = vertices;
          if (Math.max(a.y, b.y, c.y) > .18 || Math.min(a.y, b.y, c.y) < -.32) continue;
          const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - a.x, vz = c.z - a.z, det = ux * vz - uz * vx;
          if (det >= -.0001) continue;
          const tri = {x: a.x, z: a.z, y: a.y, uy: b.y - a.y, vy: c.y - a.y, ux, uz, vx, vz, det};
          for (let x = Math.floor(Math.max(minX, Math.min(a.x, b.x, c.x)) / cell);
               x <= Math.floor(Math.min(maxX, Math.max(a.x, b.x, c.x)) / cell); x++)
            for (let z = Math.floor(Math.max(minZ, Math.min(a.z, b.z, c.z)) / cell);
                 z <= Math.floor(Math.min(maxZ, Math.max(a.z, b.z, c.z)) / cell); z++) {
              const id = key(x, z);
              if (!cells.has(id)) cells.set(id, []);
              cells.get(id).push(tri);
            }
        }
      }
    }
  return (x, z) => {
    let y = -.13;
    for (const t of cells.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const dx = x - t.x, dz = z - t.z, u = (dx * t.vz - dz * t.vx) / t.det,
            v = (t.ux * dz - t.uz * dx) / t.det;
      if (u >= 0 && v >= 0 && u + v <= 1) y = Math.max(y, t.y + u * t.uy + v * t.vy);
    }
    return y;
  };
}

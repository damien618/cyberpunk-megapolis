/**
 * megapolisBuildings.js
 * Architectural enrichment, modular recomposition, grounded skyscraper tiers,
 * enhanced podiums, and distance LOD optimization for Cyberpunk Megapolis.
 */
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

const SLUMS_LOD1_DIST = 1050;
const SLUMS_LOD2_DIST = 1900;
const HERO_SKYSCRAPER_DIST = 460;

// World-space exclusion boxes where existing interactive interiors/storefronts live
const PROTECTED_ZONES = [
  // Level 7 Apartment (Building_07 at x=-60, z=7)
  { x0: -62.5, x1: -44.0, y0: -2.0, y1: 10.5, z0: 4.0, z1: 18.0 },
  // Neon Market / Hikari Konbini (Building_11 at x=-4.5, z=-33.36)
  { x0: -34.0, x1: -17.0, y0: -2.0, y1: 6.5, z0: -47.0, z1: -27.5 },
  // Megapolis Travel SUV curb
  { x0: -56.0, x1: -48.0, y0: -1.0, y1: 4.0, z0: -1.0, z1: 6.0 },
];

// Clean interior-lit window sub-UV regions inside CP_Windows_01 (flipY = false: v=0 top)
const WINDOW_01_TILES = [
  { u0: 0.018, u1: 0.322, v0: 0.212, v1: 0.388 }, // Office shelf + cyan strip
  { u0: 0.018, u1: 0.322, v0: 0.410, v1: 0.585 }, // Kitchenette warm light
  { u0: 0.018, u1: 0.322, v0: 0.615, v1: 0.790 }, // Warm room with plant
  { u0: 0.340, u1: 0.480, v0: 0.212, v1: 0.388 }, // Vertical neon kanji window
];

function hashInt(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function hash01(a, b = 0, c = 0) {
  return hashInt(a * 73856093 ^ b * 19349663 ^ c * 83492791) / 4294967295;
}

function inProtectedZone(x, y, z) {
  for (const b of PROTECTED_ZONES) {
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1) {
      return true;
    }
  }
  return false;
}

/**
 * Normalizes a BufferGeometry to match UrbanPropBatchManager's attribute contract
 * (indexed, position, normal, uv, uv2).
 */
function ensureBatchGeo(THREE, geo) {
  for (const k of Object.keys(geo.attributes)) {
    if (!['position', 'normal', 'uv', 'uv2'].includes(k)) geo.deleteAttribute(k);
  }
  const vCount = geo.attributes.position.count;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
  }
  if (!geo.attributes.uv2) {
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(geo.attributes.uv.array), 2));
  }
  if (!geo.index) {
    const idx = vCount > 65535 ? new Uint32Array(vCount) : new Uint16Array(vCount);
    for (let i = 0; i < vCount; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  geo.morphAttributes = {};
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an indexed box BufferGeometry with world-meter UV tiling on every face.
 */
export function createWorldBoxGeo(THREE, sx, sy, sz, tile = 4, {
  offsetY = 0,
  uvOffsetU = 0,
  uvOffsetV = 0,
  skipBottom = false,
  skipTop = false,
} = {}) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const tx = Array.isArray(tile) ? tile[0] : tile;
  const ty = Array.isArray(tile) ? tile[1] : tile;
  const tz = Array.isArray(tile) ? tile[2] : tile;

  const pushQuad = (p0, p1, p2, p3, n, w, h, ut, vt) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    for (let i = 0; i < 4; i++) norm.push(...n);
    const uMax = w / ut, vMax = h / vt;
    uv.push(
      uvOffsetU, uvOffsetV,
      uvOffsetU + uMax, uvOffsetV,
      uvOffsetU + uMax, uvOffsetV + vMax,
      uvOffsetU, uvOffsetV + vMax,
    );
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const y0 = offsetY - hy, y1 = offsetY + hy;
  // +Z
  pushQuad([-hx, y0, hz], [hx, y0, hz], [hx, y1, hz], [-hx, y1, hz], [0, 0, 1], sx, sy, tx, ty);
  // -Z
  pushQuad([hx, y0, -hz], [-hx, y0, -hz], [-hx, y1, -hz], [hx, y1, -hz], [0, 0, -1], sx, sy, tx, ty);
  // +X
  pushQuad([hx, y0, hz], [hx, y0, -hz], [hx, y1, -hz], [hx, y1, hz], [1, 0, 0], sz, sy, tz, ty);
  // -X
  pushQuad([-hx, y0, -hz], [-hx, y0, hz], [-hx, y1, hz], [-hx, y1, -hz], [-1, 0, 0], sz, sy, tz, ty);
  // +Y
  if (!skipTop) {
    pushQuad([-hx, y1, hz], [hx, y1, hz], [hx, y1, -hz], [-hx, y1, -hz], [0, 1, 0], sx, sz, tx, tz);
  }
  // -Y
  if (!skipBottom) {
    pushQuad([-hx, y0, -hz], [hx, y0, -hz], [hx, y0, hz], [-hx, y0, hz], [0, -1, 0], sx, sz, tx, tz);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('uv2', new THREE.Float32BufferAttribute(uv.slice(), 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Pre-filters SCENE.placements before city baking:
 * - Deduplicates stacked Slums_Pack_400x400_01 clones > 900 m.
 * - Routes distant Slums_Pack_400x400_01 / 200x200_01 tiles to lightweight LOD1/LOD2 virtual prefabs.
 * - Extracts Skyscraper placements into hero (<460 m, replaced by articulated towers) and distant (>=460 m).
 */
export function preprocessCityPlacements({ THREE, placements, convPos, convQuat, bakePrefab }) {
  const outPlacements = [];
  const heroSkyscrapers = [];
  const distSkyscrapers = [];
  const seenFarSlumsXZ = new Set();

  const _m = new THREE.Matrix4();
  const _s = new THREE.Vector3();
  const _bb = new THREE.Box3();
  const _tmp = new THREE.Box3();

  function computePrefabWorldBounds(prefabName, pl) {
    const baked = bakePrefab(prefabName);
    if (!baked || !baked.merged.length) return null;
    _m.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
    _bb.makeEmpty();
    for (const { geo } of baked.merged) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      _tmp.copy(geo.boundingBox).applyMatrix4(_m);
      _bb.union(_tmp);
    }
    return {
      min: _bb.min.clone(),
      max: _bb.max.clone(),
      center: _bb.getCenter(new THREE.Vector3()),
      size: _bb.getSize(new THREE.Vector3()),
      matrix: _m.clone(),
    };
  }

  let slumsDeduped = 0;
  let slumsLodded = 0;

  for (const pl of placements) {
    const pos = convPos(pl.t);
    const dist = Math.hypot(pos.x, pos.z);

    // 1. Distant Slums_Pack deduplication & LOD routing
    if (pl.p === 'CP_Slums_Pack_400x400_01' || pl.p === 'CP_Slums_Pack_200x200_01') {
      if (pl.p === 'CP_Slums_Pack_400x400_01' && dist > 900) {
        const key = `${Math.round(pos.x / 5)}_${Math.round(pos.z / 5)}`;
        if (seenFarSlumsXZ.has(key)) {
          slumsDeduped++;
          continue;
        }
        seenFarSlumsXZ.add(key);
      }
      if (dist >= SLUMS_LOD2_DIST) {
        slumsLodded++;
        outPlacements.push({ ...pl, p: `__LOD2_${pl.p}` });
        continue;
      }
      if (dist >= SLUMS_LOD1_DIST) {
        slumsLodded++;
        outPlacements.push({ ...pl, p: `__LOD1_${pl.p}` });
        continue;
      }
      outPlacements.push(pl);
      continue;
    }

    // 2. Skyscraper classification: hero (<460 m) vs distant (>=460 m)
    if (pl.p.startsWith('CP_Skyscraper_')) {
      const wb = computePrefabWorldBounds(pl.p, pl);
      if (wb) {
        const dCenter = Math.hypot(wb.center.x, wb.center.z);
        const q = convQuat(pl.r);
        // Extract Y-axis yaw while handling non-cardinal rotations cleanly
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        const yaw = Math.atan2(fwd.x, fwd.z);
        const entry = {
          prefab: pl.p,
          pl,
          bounds: wb,
          dist: dCenter,
          yaw,
        };
        if (dCenter < HERO_SKYSCRAPER_DIST) {
          heroSkyscrapers.push(entry);
          continue; // Replaced by articulated multi-tier skyscraper
        }
        distSkyscrapers.push(entry);
      }
    }

    outPlacements.push(pl);
  }

  console.log(
    `[MegapolisBuildings] Slums_Pack LOD: ${slumsDeduped} stacked dups dropped, ${slumsLodded} routed to LOD1/2; ` +
    `Skyscrapers: ${heroSkyscrapers.length} hero (<${HERO_SKYSCRAPER_DIST}m), ${distSkyscrapers.length} distant`
  );

  return {
    placements: outPlacements,
    heroSkyscrapers,
    distSkyscrapers,
  };
}

/**
 * Generates a simplified silhouette LOD bake for distant Slums_Pack_* tiles
 * by culling micro-clutter triangles below minTriArea while keeping building volumes.
 */
export function bakeSlumsPackLOD({ THREE, virtualPrefab, bakePrefab }) {
  const isLod2 = virtualPrefab.startsWith('__LOD2_');
  const baseName = virtualPrefab.replace(/^__LOD[12]_/, '');
  const minTriArea = isLod2 ? 12.0 : 3.5;
  const baseBaked = bakePrefab(baseName);
  if (!baseBaked) return null;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cr = new THREE.Vector3();

  const merged = [];
  for (const { geo, mat } of baseBaked.merged) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const pos = src.attributes.position;
    const norm = src.attributes.normal;
    const uv = src.attributes.uv;
    const kp = [];
    const kn = [];
    const ku = [];

    for (let t = 0; t < pos.count; t += 3) {
      vA.fromBufferAttribute(pos, t);
      vB.fromBufferAttribute(pos, t + 1);
      vC.fromBufferAttribute(pos, t + 2);
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      cr.crossVectors(e1, e2);
      const area = cr.length() * 0.5;
      if (area < minTriArea) continue;
      for (let k = 0; k < 3; k++) {
        const vi = t + k;
        kp.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
        if (norm) kn.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
        if (uv) ku.push(uv.getX(vi), uv.getY(vi));
      }
    }
    if (!kp.length) {
      if (geo.index) src.dispose();
      continue;
    }
    const outGeo = new THREE.BufferGeometry();
    outGeo.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3));
    if (kn.length) outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(kn, 3));
    if (ku.length) {
      outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ku, 2));
      outGeo.setAttribute('uv2', new THREE.Float32BufferAttribute(ku.slice(), 2));
    }
    if (geo.index) src.dispose();
    merged.push({ geo: ensureBatchGeo(THREE, outGeo), mat });
  }
  return { merged };
}

/**
 * Helper to normalize baked GLB module parts to a predictable local origin.
 * anchorMode:
 *  - 'bottom-center': (cx, minY, cz) -> (0,0,0)
 *  - 'wall-negX': (maxX, minY, cz) -> (0,0,0), item protrudes toward -X
 *  - 'wall-centerX': (cx, minY, cz) -> (0,0,0)
 */
function createModuleLibrary(THREE, bakePrefab) {
  const cache = new Map();

  function get(prefabName, anchorMode = 'bottom-center') {
    const key = `${prefabName}|${anchorMode}`;
    if (cache.has(key)) return cache.get(key);
    const baked = bakePrefab(prefabName);
    if (!baked || !baked.merged.length) {
      cache.set(key, null);
      return null;
    }

    const union = new THREE.Box3();
    for (const { geo } of baked.merged) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      union.union(geo.boundingBox);
    }
    const cx = (union.min.x + union.max.x) * 0.5;
    const cz = (union.min.z + union.max.z) * 0.5;
    let ox = cx;
    const oy = union.min.y;
    const oz = cz;
    if (anchorMode === 'wall-negX') ox = union.max.x;
    else if (anchorMode === 'wall-posX') ox = union.min.x;

    const parts = baked.merged.map(({ geo, mat }) => {
      const g = geo.clone();
      g.translate(-ox, -oy, -oz);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return { geo: ensureBatchGeo(THREE, g), mat };
    });

    const size = union.getSize(new THREE.Vector3());
    const entry = { parts, size };
    cache.set(key, entry);
    return entry;
  }

  return { get };
}

/**
 * Collector that accumulates instance matrices per (geo, material) pair and flushes
 * them into minimal InstancedMesh objects on `world`.
 */
function createInstanceCollector(THREE, world) {
  const buckets = new Map();

  function push(geo, mat, matrix, { skipBox = true, skipCollide = true, renderOrder = 0 } = {}) {
    if (!geo || !mat) return;
    const key = `${geo.uuid}|${mat.uuid}|${skipBox ? 1 : 0}|${skipCollide ? 1 : 0}|${renderOrder}`;
    let b = buckets.get(key);
    if (!b) {
      b = { geo, mat, skipBox, skipCollide, renderOrder, matrices: [] };
      buckets.set(key, b);
    }
    b.matrices.push(matrix);
  }

  function pushModule(modEntry, matrix, opts) {
    if (!modEntry) return;
    for (const { geo, mat } of modEntry.parts) {
      push(geo, mat, matrix, opts);
    }
  }

  function flush(tag = '__buildings_extra') {
    let meshes = 0;
    let instances = 0;
    for (const b of buckets.values()) {
      if (!b.matrices.length) continue;
      const im = new THREE.InstancedMesh(b.geo, b.mat, b.matrices.length);
      im.userData.prefab = tag;
      if (b.skipBox) im.userData.skipBox = true;
      if (b.skipCollide) im.userData.skipCollide = true;
      for (let i = 0; i < b.matrices.length; i++) {
        im.setMatrixAt(i, b.matrices[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      if (b.renderOrder) im.renderOrder = b.renderOrder;
      else if (b.mat.transparent) im.renderOrder = 2;
      world.add(im);
      meshes++;
      instances += b.matrices.length;
    }
    return { meshes, instances };
  }

  return { push, pushModule, flush };
}

/**
 * Builds articulated curtain-wall glazing + structural mullions + mechanical belts +
 * vertical neon fins for a single skyscraper tier.
 */
function buildTowerTierVisuals({
  THREE,
  collector,
  cx,
  cz,
  yBottom,
  yTop,
  w,
  d,
  yaw,
  archetype,
  seed,
  matFor,
  neonMat,
  addBelts = true,
  addVerticalNeon = true,
}) {
  const h = yTop - yBottom;
  if (h < 3 || w < 4 || d < 4) return;

  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  const composeLocal = (lx, ly, lz, rotY = 0) => {
    pos.set(lx, ly, lz).applyQuaternion(qYaw);
    pos.x += cx;
    pos.z += cz;
    const q = qYaw.clone();
    if (rotY !== 0) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY));
    return new THREE.Matrix4().compose(pos, q, scl);
  };

  // Structural core box (COLLIDABLE: enters cityBoxes + collisionWorld)
  const coreMatName = archetype === 1
    ? 'CP_Concrete_02'
    : archetype === 2
      ? 'CP_Metal_Panel_White'
      : archetype === 3
        ? 'CP_Concrete_01'
        : 'CP_Metal_Panel_Black';
  const coreMat = matFor(coreMatName);
  const coreGeo = createWorldBoxGeo(THREE, w, h, d, 5, { offsetY: h * 0.5, skipBottom: true });
  collector.push(coreGeo, coreMat, composeLocal(0, yBottom, 0), { skipBox: false, skipCollide: false });

  // Build recessed curtain wall & lit window mosaic + 3D pilasters on all 4 facades
  const trimMat = matFor('CP_Trim_Sheet');
  const frameMat = matFor(archetype === 2 ? 'CP_Concrete_02' : 'CP_Metal_Panel_Black');
  const glassMat = matFor('CP_Showcase');
  const winMat = matFor('CP_Windows_01');

  const winPos = [], winNorm = [], winUv = [], winIdx = [];
  const glassPos = [], glassNorm = [], glassUv = [], glassIdx = [];
  const trimPos = [], trimNorm = [], trimUv = [], trimIdx = [];

  const pushQuad = (arrP, arrN, arrU, arrI, p0, p1, p2, p3, n, u0, v0, u1, v1) => {
    const base = arrP.length / 3;
    arrP.push(...p0, ...p1, ...p2, ...p3);
    for (let i = 0; i < 4; i++) arrN.push(...n);
    arrU.push(u0, v0, u1, v0, u1, v1, u0, v1);
    arrI.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const addBoxToArrays = (arrP, arrN, arrU, arrI, bx0, by0, bz0, bx1, by1, bz1, tile = 4) => {
    const dx = bx1 - bx0, dy = by1 - by0, dz = bz1 - bz0;
    pushQuad(arrP, arrN, arrU, arrI, [bx0, by0, bz1], [bx1, by0, bz1], [bx1, by1, bz1], [bx0, by1, bz1], [0, 0, 1], 0, 0, dx / tile, dy / tile);
    pushQuad(arrP, arrN, arrU, arrI, [bx1, by0, bz0], [bx0, by0, bz0], [bx0, by1, bz0], [bx1, by1, bz0], [0, 0, -1], 0, 0, dx / tile, dy / tile);
    pushQuad(arrP, arrN, arrU, arrI, [bx1, by0, bz1], [bx1, by0, bz0], [bx1, by1, bz0], [bx1, by1, bz1], [1, 0, 0], 0, 0, dz / tile, dy / tile);
    pushQuad(arrP, arrN, arrU, arrI, [bx0, by0, bz0], [bx0, by0, bz1], [bx0, by1, bz1], [bx0, by1, bz0], [-1, 0, 0], 0, 0, dz / tile, dy / tile);
    pushQuad(arrP, arrN, arrU, arrI, [bx0, by1, bz1], [bx1, by1, bz1], [bx1, by1, bz0], [bx0, by1, bz0], [0, 1, 0], 0, 0, dx / tile, dz / tile);
  };

  const hx = w * 0.5, hz = d * 0.5;
  const storyH = 3.8;
  const stories = Math.max(2, Math.floor((h - 1.5) / storyH));
  const bayW = 4.2;

  // 4 corner structural pilasters (protruding 0.35 m)
  const pilW = Math.min(1.15, Math.min(w, d) * 0.08);
  const pilOut = 0.34;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px0 = sx * (hx + pilOut * 0.5) - pilW * 0.5;
      const pz0 = sz * (hz + pilOut * 0.5) - pilW * 0.5;
      addBoxToArrays(trimPos, trimNorm, trimUv, trimIdx, px0, 0, pz0, px0 + pilW, h + 0.3, pz0 + pilW, 4);
    }
  }

  // Horizontal mechanical floor ledges every ~5 stories
  if (addBelts) {
    const beltStep = 5;
    for (let st = beltStep; st < stories; st += beltStep) {
      const by = st * storyH;
      addBoxToArrays(trimPos, trimNorm, trimUv, trimIdx, -hx - 0.38, by - 0.35, -hz - 0.38, hx + 0.38, by + 0.35, hz + 0.38, 4);
    }
    // Crown cornice collar
    addBoxToArrays(trimPos, trimNorm, trimUv, trimIdx, -hx - 0.45, h - 0.85, -hz - 0.45, hx + 0.45, h + 0.45, hz + 0.45, 4);
  }

  // Facade window bays & intermediate vertical mullions on all 4 sides
  const faces = [
    { span: w - pilW * 2.2, halfDepth: hz, uAxis: [1, 0, 0], n: [0, 0, 1] },
    { span: w - pilW * 2.2, halfDepth: hz, uAxis: [-1, 0, 0], n: [0, 0, -1] },
    { span: d - pilW * 2.2, halfDepth: hx, uAxis: [0, 0, -1], n: [1, 0, 0] },
    { span: d - pilW * 2.2, halfDepth: hx, uAxis: [0, 0, 1], n: [-1, 0, 0] },
  ];

  faces.forEach((face, fIdx) => {
    const nBays = Math.max(2, Math.floor(face.span / bayW));
    const actualBayW = face.span / nBays;
    const ux = face.uAxis[0], uz = face.uAxis[2];
    const nx = face.n[0], nz = face.n[2];
    const surfOff = face.halfDepth + 0.06;

    // Vertical structural mullions between bays
    const mulStep = archetype === 0 ? 2 : 1;
    for (let bi = 1; bi < nBays; bi += mulStep) {
      const t = -face.span * 0.5 + bi * actualBayW;
      const mx = ux * t + nx * (face.halfDepth + 0.14);
      const mz = uz * t + nz * (face.halfDepth + 0.14);
      const mw = 0.22;
      addBoxToArrays(trimPos, trimNorm, trimUv, trimIdx,
        mx - mw, 0, mz - mw, mx + mw, h, mz + mw, 4);
    }

    // Glazed & interior-lit window bays per story
    for (let st = 0; st < stories; st++) {
      const y0 = 0.7 + st * storyH;
      const wy0 = y0 + 0.35;
      const wy1 = y0 + storyH - 0.45;
      if (wy1 > h - 0.9) break;

      for (let bi = 0; bi < nBays; bi++) {
        const uStart = -face.span * 0.5 + bi * actualBayW + 0.28;
        const uEnd = uStart + actualBayW - 0.56;
        if (uEnd <= uStart) continue;

        const p0 = [ux * uStart + nx * surfOff, wy0, uz * uStart + nz * surfOff];
        const p1 = [ux * uEnd + nx * surfOff, wy0, uz * uEnd + nz * surfOff];
        const p2 = [ux * uEnd + nx * surfOff, wy1, uz * uEnd + nz * surfOff];
        const p3 = [ux * uStart + nx * surfOff, wy1, uz * uStart + nz * surfOff];

        const rVal = hash01(seed + fIdx * 97, st, bi);
        const litThreshold = archetype === 0 ? 0.36 : archetype === 2 ? 0.44 : 0.30;
        if (rVal < litThreshold) {
          const tile = WINDOW_01_TILES[hashInt(seed + st * 31 + bi * 17 + fIdx) % WINDOW_01_TILES.length];
          pushQuad(winPos, winNorm, winUv, winIdx, p0, p1, p2, p3, face.n, tile.u0, tile.v1, tile.u1, tile.v0);
        } else {
          pushQuad(glassPos, glassNorm, glassUv, glassIdx, p0, p1, p2, p3, face.n, 0, 0, actualBayW / 4, (wy1 - wy0) / 4);
        }
      }
    }
  });

  const emitArrays = (p, n, u, i, mat) => {
    if (!p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute('uv2', new THREE.Float32BufferAttribute(u.slice(), 2));
    g.setIndex(i);
    collector.push(ensureBatchGeo(THREE, g), mat, composeLocal(0, yBottom, 0), { skipBox: true, skipCollide: true });
  };

  emitArrays(winPos, winNorm, winUv, winIdx, winMat);
  emitArrays(glassPos, glassNorm, glassUv, glassIdx, glassMat);
  emitArrays(trimPos, trimNorm, trimUv, trimIdx, archetype === 0 ? frameMat : trimMat);

  // Vertical HDR neon accent ribs & crown light band
  if (addVerticalNeon && neonMat) {
    const finGeo = createWorldBoxGeo(THREE, 0.24, h * 0.88, 0.24, 1, { offsetY: h * 0.44 });
    const cornerOffX = hx + pilOut * 0.9;
    const cornerOffZ = hz + pilOut * 0.9;
    if (archetype === 0 || archetype === 2) {
      collector.push(finGeo, neonMat, composeLocal(cornerOffX, yBottom + h * 0.06, cornerOffZ), { skipBox: true, skipCollide: true });
      collector.push(finGeo, neonMat, composeLocal(-cornerOffX, yBottom + h * 0.06, -cornerOffZ), { skipBox: true, skipCollide: true });
    } else {
      collector.push(finGeo, neonMat, composeLocal(0, yBottom + h * 0.06, hz + 0.42), { skipBox: true, skipCollide: true });
      collector.push(finGeo, neonMat, composeLocal(0, yBottom + h * 0.06, -hz - 0.42), { skipBox: true, skipCollide: true });
    }
    // Crown halo band
    const haloGeo = createWorldBoxGeo(THREE, w + 0.96, 0.26, d + 0.96, 1, { offsetY: 0, skipTop: true, skipBottom: true });
    collector.push(haloGeo, neonMat, composeLocal(0, yTop - 0.35, 0), { skipBox: true, skipCollide: true });
  }
}

/**
 * Rebuilds all <460m hero skyscrapers as grounded, articulated multi-tier towers
 * and grounds + beacons all >=460m skyline towers.
 */
export function buildArticulatedSkyscrapers({
  THREE,
  world,
  heroSkyscrapers,
  distSkyscrapers,
  towerAnchors,
  matFor,
  bakePrefab,
}) {
  const modLib = createModuleLibrary(THREE, bakePrefab);
  const collector = createInstanceCollector(THREE, world);

  const modPavilion = modLib.get('CP_Rooftop_Pavilion_01', 'bottom-center');
  const modAntenna = modLib.get('CP_Satellite_Antenna', 'bottom-center');
  const modCond7 = modLib.get('CP_Conditioner_07', 'bottom-center');
  const modCond8 = modLib.get('CP_Conditioner_08', 'bottom-center');
  const modShowcase = modLib.get('CP_Showcase_B_4x4m_01', 'wall-centerX');
  const modColumn = modLib.get('CP_Column_Concrete_A_01', 'bottom-center');
  const modCanopyInd = modLib.get('CP_Canopy_Industrial_8m_01', 'wall-negX');

  const signNames = [
    'CP_Signboard_Skyscraper_18',
    'CP_Signboard_Skyscraper_19',
    'CP_Signboard_Skyscraper_12',
    'CP_Signboard_Skyscraper_08',
    'CP_Signboard_Skyscraper_09',
  ];
  const signMods = signNames.map(n => modLib.get(n, 'wall-negX')).filter(Boolean);

  const neonNames = ['CP_Neon_Blue', 'CP_Neon_Red', 'CP_Neon_Yellow', 'CP_Neon_White'];
  const neonMats = neonNames.map(n => matFor(n));

  const concDarkMat = matFor('CP_Concrete_03');
  const metalBlackMat = matFor('CP_Metal_Panel_Black');
  const trimMat = matFor('CP_Trim_Sheet');

  // Shared unit geometries for distant skyscraper skirts and spires
  const unitSkirtGeo = createWorldBoxGeo(THREE, 1, 1, 1, 1, { offsetY: 0.5, skipTop: true, skipBottom: true });
  const spireGeo = createWorldBoxGeo(THREE, 0.55, 1, 0.55, 1, { offsetY: 0.5, skipBottom: true });
  const beaconGeo = createWorldBoxGeo(THREE, 0.72, 1.4, 0.72, 1, { offsetY: 0.7 });

  const _pos = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _scl = new THREE.Vector3();

  // --- 1. Hero & Mid-Range Skyscrapers (< 460m) ---
  heroSkyscrapers.forEach((sky, idx) => {
    const numMatch = sky.prefab.match(/(\d+)$/);
    const num = numMatch ? parseInt(numMatch[1], 10) : idx;
    const archetype = num % 4;
    const neonMat = neonMats[num % neonMats.length];

    const { bounds, yaw } = sky;
    const cx = bounds.center.x;
    const cz = bounds.center.z;
    const baseY = bounds.min.y;
    const topY = bounds.max.y;
    const totalH = Math.max(42, topY - Math.min(baseY, 0));

    // Align footprint dimensions cleanly along local yaw axes
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const localW = Math.min(48, Math.max(18, Math.abs(Math.cos(yaw)) * bounds.size.x + Math.abs(Math.sin(yaw)) * bounds.size.z));
    const localD = Math.min(48, Math.max(18, Math.abs(Math.sin(yaw)) * bounds.size.x + Math.abs(Math.cos(yaw)) * bounds.size.z));
    const w = THREE.MathUtils.clamp(localW * 0.92, 18, 44);
    const d = THREE.MathUtils.clamp(localD * 0.92, 18, 44);

    // Keep web-swing anchor at exact tower top
    towerAnchors.push(new THREE.Vector3(cx, topY, cz));

    const composeWorld = (lx, ly, lz, extraRotY = 0, sx = 1, sy = 1, sz = 1) => {
      _pos.set(lx, ly, lz).applyQuaternion(qYaw);
      _pos.x += cx;
      _pos.z += cz;
      _q.copy(qYaw);
      if (extraRotY !== 0) {
        _q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), extraRotY));
      }
      return new THREE.Matrix4().compose(_pos, _q, _scl.set(sx, sy, sz));
    };

    // Tier A: Grounded Commercial Podium (-1.35 m up to ~12–16 m)
    const groundY = -1.35;
    const podiumTop = Math.min(topY - 26, Math.max(11.5, baseY + 2.5));
    const podiumH = podiumTop - groundY;
    const podW = Math.min(54, w + 4.0);
    const podD = Math.min(54, d + 4.0);

    const podiumGeo = createWorldBoxGeo(THREE, podW, podiumH, podD, 4, { offsetY: podiumH * 0.5, skipBottom: true });
    collector.push(podiumGeo, concDarkMat, composeWorld(0, groundY, 0), { skipBox: false, skipCollide: false });

    // Podium cornice collar
    const podCollarGeo = createWorldBoxGeo(THREE, podW + 0.9, 0.75, podD + 0.9, 4, { offsetY: 0.375 });
    collector.push(podCollarGeo, trimMat, composeWorld(0, podiumTop - 0.4, 0), { skipBox: true, skipCollide: true });

    // Ground-floor perimeter columns + glass showcase bays (at y = 0..4m, only when podium extends down near y=0)
    if (podiumTop >= 5.0) {
      const colStep = 6.0;
      const nxCols = Math.max(2, Math.floor((podW - 2) / colStep));
      const nzCols = Math.max(2, Math.floor((podD - 2) / colStep));
      const colScaleY = Math.min(2.2, Math.max(1.0, (podiumTop - 0.5) / 4.0));

      for (let i = 0; i <= nxCols; i++) {
        const px = -podW * 0.5 + 0.8 + ((podW - 1.6) * i) / nxCols;
        for (const sz of [-1, 1]) {
          collector.pushModule(modColumn, composeWorld(px, 0, sz * (podD * 0.5 + 0.12), 0, 1, colScaleY, 1), { skipBox: true, skipCollide: true });
        }
      }
      for (let i = 1; i < nzCols; i++) {
        const pz = -podD * 0.5 + 0.8 + ((podD - 1.6) * i) / nzCols;
        for (const sx of [-1, 1]) {
          collector.pushModule(modColumn, composeWorld(sx * (podW * 0.5 + 0.12), 0, pz, Math.PI * 0.5, 1, colScaleY, 1), { skipBox: true, skipCollide: true });
        }
      }

      if (modShowcase) {
        const bayCountX = Math.max(1, Math.floor((podW - 3) / 4.5));
        for (let i = 0; i < bayCountX; i++) {
          const px = -(bayCountX - 1) * 2.1 + i * 4.2;
          collector.pushModule(modShowcase, composeWorld(px, 0, podD * 0.5 + 0.08, Math.PI * 0.5), { skipBox: true, skipCollide: true });
          collector.pushModule(modShowcase, composeWorld(px, 0, -podD * 0.5 - 0.08, -Math.PI * 0.5), { skipBox: true, skipCollide: true });
        }
        if (modCanopyInd) {
          collector.pushModule(modCanopyInd, composeWorld(0, 4.2, podD * 0.5 + 0.05, Math.PI * 0.5, 1.1, 1.0, 1.6), { skipBox: true, skipCollide: true });
          collector.pushModule(modCanopyInd, composeWorld(0, 4.2, -podD * 0.5 - 0.05, -Math.PI * 0.5, 1.1, 1.0, 1.6), { skipBox: true, skipCollide: true });
        }
      }
    }

    // Tier B: Main Tower Shaft + Upper Setback Crown
    const shaftH = (topY - podiumTop) * (archetype === 2 ? 0.66 : 0.74);
    const setbackY = podiumTop + shaftH;
    const crownH = topY - setbackY;

    buildTowerTierVisuals({
      THREE,
      collector,
      cx,
      cz,
      yBottom: podiumTop,
      yTop: setbackY,
      w,
      d,
      yaw,
      archetype,
      seed: idx * 131 + num * 17,
      matFor,
      neonMat,
      addBelts: true,
      addVerticalNeon: true,
    });

    const setbackFactor = archetype === 2 ? 0.74 : 0.80;
    const cw = Math.max(10, w * setbackFactor);
    const cd = Math.max(10, d * setbackFactor);
    buildTowerTierVisuals({
      THREE,
      collector,
      cx,
      cz,
      yBottom: setbackY,
      yTop: topY,
      w: cw,
      d: cd,
      yaw,
      archetype,
      seed: idx * 257 + num * 43,
      matFor,
      neonMat,
      addBelts: false,
      addVerticalNeon: true,
    });

    // Mega-Billboard mounted on lower/mid shaft facing avenue (closest side to origin)
    if (signMods.length) {
      const sMod = signMods[idx % signMods.length];
      const faceToCenterX = -cx, faceToCenterZ = -cz;
      const localDir = new THREE.Vector3(faceToCenterX, 0, faceToCenterZ).applyQuaternion(qYaw.clone().invert());
      const useX = Math.abs(localDir.x) > Math.abs(localDir.z);
      const signScale = THREE.MathUtils.clamp(Math.min(w, d) * 0.14, 2.2, 4.4);
      const signY = podiumTop + shaftH * 0.45;
      if (useX) {
        const sx = localDir.x >= 0 ? 1 : -1;
        const rotY = sx > 0 ? Math.PI : 0;
        collector.pushModule(sMod, composeWorld(sx * (w * 0.5 + 0.35), signY, 0, rotY, 1, signScale, signScale), { skipBox: true, skipCollide: true });
      } else {
        const sz = localDir.z >= 0 ? 1 : -1;
        const rotY = sz > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        collector.pushModule(sMod, composeWorld(0, signY, sz * (d * 0.5 + 0.35), rotY, 1, signScale, signScale), { skipBox: true, skipCollide: true });
      }
    }

    // Tier C: Equipped Skyscraper Rooftop (at topY)
    if (modPavilion) {
      collector.pushModule(modPavilion, composeWorld(-cw * 0.16, topY, -cd * 0.14, (idx % 4) * Math.PI * 0.5, 1.35, 1.3, 1.35), { skipBox: true, skipCollide: true });
    }
    if (modAntenna) {
      collector.pushModule(modAntenna, composeWorld(cw * 0.24, topY, cd * 0.22, idx * 0.9, 0.9, 0.9, 0.9), { skipBox: true, skipCollide: true });
    }
    if (modCond8) {
      collector.pushModule(modCond8, composeWorld(cw * 0.22, topY, -cd * 0.22, 0, 1.15, 1.15, 1.15), { skipBox: true, skipCollide: true });
    }
    if (modCond7) {
      collector.pushModule(modCond7, composeWorld(-cw * 0.24, topY, cd * 0.22, Math.PI * 0.5, 1.15, 1.15, 1.15), { skipBox: true, skipCollide: true });
    }
    // Comms spire + HDR neon beacon
    const spireH = 11 + (idx % 4) * 3.5;
    collector.push(spireGeo, metalBlackMat, composeWorld(0, topY, 0, 0, 1, spireH, 1), { skipBox: true, skipCollide: true });
    collector.push(beaconGeo, neonMat, composeWorld(0, topY + spireH, 0), { skipBox: true, skipCollide: true });
    if (archetype === 0 || archetype === 2) {
      collector.push(spireGeo, metalBlackMat, composeWorld(cw * 0.28, topY, -cd * 0.28, 0, 0.7, spireH * 0.65, 0.7), { skipBox: true, skipCollide: true });
      collector.push(beaconGeo, neonMat, composeWorld(cw * 0.28, topY + spireH * 0.65, -cd * 0.28, 0, 0.7, 0.7, 0.7), { skipBox: true, skipCollide: true });
    }
  });

  // --- 2. Distant Skyline Skyscrapers (>= 460m): grounded skirts + crown spires ---
  distSkyscrapers.forEach((sky, idx) => {
    const { bounds, yaw } = sky;
    const cx = bounds.center.x;
    const cz = bounds.center.z;
    const baseY = bounds.min.y;
    const topY = bounds.max.y;
    const neonMat = neonMats[idx % neonMats.length];

    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const localW = Math.max(16, Math.abs(Math.cos(yaw)) * bounds.size.x + Math.abs(Math.sin(yaw)) * bounds.size.z);
    const localD = Math.max(16, Math.abs(Math.sin(yaw)) * bounds.size.x + Math.abs(Math.cos(yaw)) * bounds.size.z);

    // Ground hovering bases down to y = -1.5m
    if (baseY > 0.3) {
      const skirtBottom = -1.5;
      const skirtH = baseY - skirtBottom + 1.2;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(cx, skirtBottom, cz),
        qYaw,
        new THREE.Vector3(localW * 0.90, skirtH, localD * 0.90)
      );
      collector.push(unitSkirtGeo, concDarkMat, m, { skipBox: true, skipCollide: true });
    }

    // Crown spire & beacon
    const spireH = 12 + (idx % 3) * 5;
    collector.push(
      spireGeo,
      metalBlackMat,
      new THREE.Matrix4().compose(new THREE.Vector3(cx, topY - 1.0, cz), qYaw, new THREE.Vector3(1.2, spireH, 1.2)),
      { skipBox: true, skipCollide: true }
    );
    collector.push(
      beaconGeo,
      neonMat,
      new THREE.Matrix4().compose(new THREE.Vector3(cx, topY + spireH - 1.0, cz), qYaw, new THREE.Vector3(1.3, 1.4, 1.3)),
      { skipBox: true, skipCollide: true }
    );
  });

  const stats = collector.flush('__skyscrapers_recomposed');
  console.log(`[MegapolisBuildings] Skyscrapers built: ${stats.meshes} InstancedMeshes, ${stats.instances} architectural parts`);
}

/**
 * Analyzes a baked CP_Combined_Building_* prefab geometry once to locate solid flat
 * roof zones and outward vertical wall faces so attachments never float or clip gaps.
 */
function analyzeBuildingSurface(THREE, baked) {
  const roofTris = [];
  const wallTris = [];
  const bb = new THREE.Box3();

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();

  for (const { geo } of baked.merged) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    bb.union(geo.boundingBox);
    const pos = geo.attributes.position;
    const idx = geo.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      e1.subVectors(b, a);
      e2.subVectors(c, a);
      n.crossVectors(e1, e2);
      const len = n.length();
      if (len < 1e-6) continue;
      n.divideScalar(len);

      const minX = Math.min(a.x, b.x, c.x), maxX = Math.max(a.x, b.x, c.x);
      const minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y);
      const minZ = Math.min(a.z, b.z, c.z), maxZ = Math.max(a.z, b.z, c.z);

      if (n.y > 0.88) {
        roofTris.push({
          ax: a.x, ay: a.y, az: a.z,
          bx: b.x, by: b.y, bz: b.z,
          cx: c.x, cy: c.y, cz: c.z,
          minX, maxX, minZ, maxZ,
        });
      } else if (Math.abs(n.y) < 0.22 && maxY >= 4.5) {
        wallTris.push({
          nx: n.x, nz: n.z,
          minX, maxX, minY, maxY, minZ, maxZ,
        });
      }
    }
  }

  // Sample flat roof grid at 1.4m spacing
  const step = 1.4;
  const cols = Math.max(1, Math.floor((bb.max.x - bb.min.x - 1.2) / step));
  const rows = Math.max(1, Math.floor((bb.max.z - bb.min.z - 1.2) / step));
  const roofGrid = [];
  const yFloorCut = bb.max.y * 0.55;

  const pointInTriXZ = (px, pz, tr) => {
    const d1 = (px - tr.bx) * (tr.az - tr.bz) - (tr.ax - tr.bx) * (pz - tr.bz);
    const d2 = (px - tr.cx) * (tr.bz - tr.cz) - (tr.bx - tr.cx) * (pz - tr.cz);
    const d3 = (px - tr.ax) * (tr.cz - tr.az) - (tr.cx - tr.ax) * (pz - tr.az);
    const hasNeg = (d1 < -1e-4) || (d2 < -1e-4) || (d3 < -1e-4);
    const hasPos = (d1 > 1e-4) || (d2 > 1e-4) || (d3 > 1e-4);
    return !(hasNeg && hasPos);
  };

  for (let r = 0; r <= rows; r++) {
    const gz = bb.min.z + 0.7 + r * step;
    for (let col = 0; col <= cols; col++) {
      const gx = bb.min.x + 0.7 + col * step;
      let bestY = -Infinity;
      for (const tr of roofTris) {
        if (gx < tr.minX - 0.05 || gx > tr.maxX + 0.05 || gz < tr.minZ - 0.05 || gz > tr.maxZ + 0.05) continue;
        if (!pointInTriXZ(gx, gz, tr)) continue;
        const yAvg = (tr.ay + tr.by + tr.cy) / 3;
        if (yAvg > yFloorCut && yAvg > bestY) bestY = yAvg;
      }
      roofGrid.push(bestY > -Infinity ? { x: gx, y: bestY, z: gz, r, c: col } : null);
    }
  }

  // Probe solid wall plane along a cardinal direction
  const findWallAt = (nx, nz, u, y) => {
    let bestCoord = nx !== 0 ? (nx > 0 ? -Infinity : Infinity) : (nz > 0 ? -Infinity : Infinity);
    let found = false;
    for (const wt of wallTris) {
      if (wt.nx * nx + wt.nz * nz < 0.78) continue;
      if (y < wt.minY + 0.15 || y > wt.maxY - 0.15) continue;
      if (nx !== 0) {
        if (u < wt.minZ + 0.25 || u > wt.maxZ - 0.25) continue;
        const xPlane = (wt.minX + wt.maxX) * 0.5;
        if (nx > 0 ? xPlane > bestCoord : xPlane < bestCoord) {
          bestCoord = xPlane;
          found = true;
        }
      } else {
        if (u < wt.minX + 0.25 || u > wt.maxX - 0.25) continue;
        const zPlane = (wt.minZ + wt.maxZ) * 0.5;
        if (nz > 0 ? zPlane > bestCoord : zPlane < bestCoord) {
          bestCoord = zPlane;
          found = true;
        }
      }
    }
    return found ? bestCoord : null;
  };

  return { bb, step, cols: cols + 1, rows: rows + 1, roofGrid, findWallAt };
}

/**
 * Enriches all 38 downtown CP_Combined_Building_* instances with:
 * - Rooftop parapets, mechanical penthouses, HVAC banks, satellite antennas, comms spires
 * - Upper-floor & side-facade balconies, louvered screens, cornices, canopies, and illuminated signs
 * while respecting protected interior zones and existing scene props.
 */
export function enrichCombinedBuildings({
  THREE,
  world,
  SCENE,
  bakePrefab,
  matFor,
  convPos,
  convQuat,
}) {
  const modLib = createModuleLibrary(THREE, bakePrefab);
  const collector = createInstanceCollector(THREE, world);

  const modPavilion = modLib.get('CP_Rooftop_Pavilion_01', 'bottom-center');
  const modAntenna = modLib.get('CP_Satellite_Antenna', 'bottom-center');
  const modParapetE = modLib.get('CP_Parapet_E_4m_01', 'wall-centerX');
  const modParapetB = modLib.get('CP_Parapet_B_4m', 'wall-centerX');
  const modCond7 = modLib.get('CP_Conditioner_07', 'bottom-center');
  const modCond8 = modLib.get('CP_Conditioner_08', 'bottom-center');
  const modCond2 = modLib.get('CP_Conditioner_02', 'wall-negX');
  const modVent1 = modLib.get('CP_Ventilation_01', 'bottom-center');
  const modVent3 = modLib.get('CP_Ventilation_03', 'bottom-center');

  const modBalcony3 = modLib.get('CP_Balcony_03', 'wall-negX');
  const modBalcony4 = modLib.get('CP_Balcony_04', 'wall-negX');
  const modScreen4 = modLib.get('CP_Louvered_Screen_04', 'wall-negX');
  const modCorniceA = modLib.get('CP_Cornice_A_4m', 'wall-negX');
  const modCorniceC = modLib.get('CP_Cornice_C_4m', 'wall-negX');
  const modCanopy4 = modLib.get('CP_Canopy_04', 'wall-negX');
  const modCanopyInd4 = modLib.get('CP_Canopy_Industrial_4m_02', 'wall-negX');

  const wallSigns = [
    'CP_Signboard_03',
    'CP_Signboard_05',
    'CP_Signboard_07',
    'CP_Signboard_Skyscraper_03',
    'CP_Signboard_Skyscraper_08',
    'CP_Signboard_Skyscraper_09',
  ].map(n => modLib.get(n, 'wall-negX')).filter(Boolean);

  const mastGeo = createWorldBoxGeo(THREE, 0.18, 4.8, 0.18, 1, { offsetY: 2.4 });
  const beaconGeo = createWorldBoxGeo(THREE, 0.28, 0.45, 0.28, 1, { offsetY: 0.225 });
  const mastMat = matFor('CP_Metal_Panel_Black');
  const beaconMats = [matFor('CP_Neon_Red'), matFor('CP_Neon_Blue'), matFor('CP_Neon_Yellow')];

  // Collect existing wall/roof prop positions to avoid overlaps
  const existingPropPts = [];
  for (const pl of SCENE.placements) {
    if (/Conditioner|Signboard|Canopy|Ventilation|Balcony|Parapet|Wires/i.test(pl.p)) {
      existingPropPts.push(convPos(pl.t));
    }
  }
  const nearExistingProp = (wp, radiusSq = 5.5) => {
    for (const ep of existingPropPts) {
      const dx = ep.x - wp.x, dy = ep.y - wp.y, dz = ep.z - wp.z;
      if (dx * dx + dy * dy + dz * dz < radiusSq) return true;
    }
    return false;
  };

  const surfaceCache = new Map();
  const getSurface = prefabName => {
    if (surfaceCache.has(prefabName)) return surfaceCache.get(prefabName);
    const baked = bakePrefab(prefabName);
    const res = baked ? analyzeBuildingSurface(THREE, baked) : null;
    surfaceCache.set(prefabName, res);
    return res;
  };

  const _bm = new THREE.Matrix4();
  const _s = new THREE.Vector3();
  const _wp = new THREE.Vector3();
  const _localP = new THREE.Vector3();
  const _localM = new THREE.Matrix4();
  const _localQ = new THREE.Quaternion();
  const _localS = new THREE.Vector3(1, 1, 1);
  const UP_AXIS = new THREE.Vector3(0, 1, 0);

  let bIdx = 0;
  for (const pl of SCENE.placements) {
    if (!pl.p.startsWith('CP_Combined_Building_')) continue;
    const surf = getSurface(pl.p);
    if (!surf) continue;

    _bm.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
    const variant = bIdx % 3;
    const { cols, rows, roofGrid, bb, findWallAt } = surf;
    const cellAt = (r, c) => (r >= 0 && r < rows && c >= 0 && c < cols) ? roofGrid[r * cols + c] : null;

    const toWorldMatrix = (lx, ly, lz, rotY = 0, sx = 1, sy = 1, sz = 1) => {
      _localQ.setFromAxisAngle(UP_AXIS, rotY);
      _localM.compose(_localP.set(lx, ly, lz), _localQ, _localS.set(sx, sy, sz));
      return new THREE.Matrix4().multiplyMatrices(_bm, _localM);
    };

    // --- 1. Rooftop Equipment & Parapets ---
    // Find best spacious flat plateau center for Pavilion / HVAC
    let bestCenter = null;
    let bestScore = -1;
    const plateauCells = [];

    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const cur = cellAt(r, c);
        if (!cur) continue;
        let flatNbrs = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nb = cellAt(r + dr, c + dc);
            if (nb && Math.abs(nb.y - cur.y) < 0.22) flatNbrs++;
          }
        }
        if (flatNbrs === 9) {
          plateauCells.push(cur);
          const score = cur.y * 2 + flatNbrs;
          if (score > bestScore) {
            bestScore = score;
            bestCenter = cur;
          }
        }
      }
    }

    if (bestCenter) {
      _wp.set(bestCenter.x, bestCenter.y, bestCenter.z).applyMatrix4(_bm);
      if (!inProtectedZone(_wp.x, _wp.y, _wp.z) && !nearExistingProp(_wp, 4.0)) {
        if (modPavilion && plateauCells.length >= 6) {
          collector.pushModule(
            modPavilion,
            toWorldMatrix(bestCenter.x, bestCenter.y - 0.04, bestCenter.z, (bIdx % 4) * Math.PI * 0.5, 0.78, 0.78, 0.78),
            { skipBox: false, skipCollide: false }
          );
        } else if (modCond8) {
          collector.pushModule(
            modCond8,
            toWorldMatrix(bestCenter.x, bestCenter.y - 0.02, bestCenter.z, (bIdx % 2) * Math.PI * 0.5, 0.85, 0.85, 0.85),
            { skipBox: true, skipCollide: true }
          );
        }
      }

      // Secondary rooftop HVAC / Antenna / Comms mast spaced away from pavilion
      let placedExtras = 0;
      for (let i = 0; i < plateauCells.length && placedExtras < 4; i++) {
        const cand = plateauCells[(i * 7 + bIdx * 3) % plateauCells.length];
        if (Math.hypot(cand.x - bestCenter.x, cand.z - bestCenter.z) < 3.4) continue;
        _wp.set(cand.x, cand.y, cand.z).applyMatrix4(_bm);
        if (inProtectedZone(_wp.x, _wp.y, _wp.z) || nearExistingProp(_wp, 3.0)) continue;

        if (placedExtras === 0 && modCond7) {
          collector.pushModule(modCond7, toWorldMatrix(cand.x, cand.y - 0.02, cand.z, (bIdx % 4) * Math.PI * 0.5, 0.85, 0.85, 0.85), { skipBox: true, skipCollide: true });
        } else if (placedExtras === 1 && modAntenna && variant !== 2) {
          collector.pushModule(modAntenna, toWorldMatrix(cand.x, cand.y - 0.02, cand.z, bIdx * 1.1, 0.55, 0.55, 0.55), { skipBox: true, skipCollide: true });
        } else if (placedExtras === 2 && (modVent1 || modVent3)) {
          collector.pushModule(bIdx % 2 === 0 ? modVent1 : modVent3, toWorldMatrix(cand.x, cand.y - 0.01, cand.z, bIdx * 0.8, 1.3, 1.3, 1.3), { skipBox: true, skipCollide: true });
        } else if (placedExtras === 3) {
          collector.push(mastGeo, mastMat, toWorldMatrix(cand.x, cand.y - 0.05, cand.z), { skipBox: true, skipCollide: true });
          collector.push(beaconGeo, beaconMats[bIdx % beaconMats.length], toWorldMatrix(cand.x, cand.y + 4.7, cand.z), { skipBox: true, skipCollide: true });
        }
        placedExtras++;
      }
    }

    // Perimeter Roof Parapets along outer solid roof edges
    const parapetMod = (bIdx % 2 === 0 ? modParapetE : modParapetB) || modParapetE;
    if (parapetMod) {
      for (let r = 0; r < rows; r += 2) {
        for (let c = 0; c < cols; c += 2) {
          const cur = cellAt(r, c);
          if (!cur || cur.y < bb.max.y * 0.68) continue;
          const up = cellAt(r - 1, c);
          const dn = cellAt(r + 1, c);
          const lf = cellAt(r, c - 1);
          const rt = cellAt(r, c + 1);
          const isEdgeZ = (!up || Math.abs(up.y - cur.y) > 0.5) || (!dn || Math.abs(dn.y - cur.y) > 0.5);
          const isEdgeX = (!lf || Math.abs(lf.y - cur.y) > 0.5) || (!rt || Math.abs(rt.y - cur.y) > 0.5);
          if (!isEdgeZ && !isEdgeX) continue;
          _wp.set(cur.x, cur.y, cur.z).applyMatrix4(_bm);
          if (inProtectedZone(_wp.x, _wp.y, _wp.z)) continue;
          const rotY = isEdgeZ ? Math.PI * 0.5 : 0;
          collector.pushModule(parapetMod, toWorldMatrix(cur.x, cur.y - 0.03, cur.z, rotY, 0.72, 0.72, 0.72), { skipBox: true, skipCollide: true });
        }
      }
    }

    // --- 2. Upper & Side Facade Articulation (y >= 5.8 m) ---
    const floorBands = [6.2, 10.4, 14.6].filter(fy => fy < bb.max.y - 2.2);
    const faceConfigs = [
      { nx: 1, nz: 0, uMin: bb.min.z + 2.5, uMax: bb.max.z - 2.5 },
      { nx: -1, nz: 0, uMin: bb.min.z + 2.5, uMax: bb.max.z - 2.5 },
      { nx: 0, nz: 1, uMin: bb.min.x + 2.5, uMax: bb.max.x - 2.5 },
      { nx: 0, nz: -1, uMin: bb.min.x + 2.5, uMax: bb.max.x - 2.5 },
    ];

    faceConfigs.forEach((fc, fIdx) => {
      const yawOut = Math.atan2(fc.nz, -fc.nx);
      const uLen = fc.uMax - fc.uMin;
      if (uLen < 2.0) return;
      const uMid = (fc.uMin + fc.uMax) * 0.5;

      floorBands.forEach((fy, bandIdx) => {
        const stepU = uLen > 9 ? 4.4 : 4.0;
        const nSlots = Math.max(1, Math.floor(uLen / stepU));
        for (let si = 0; si < nSlots; si++) {
          const u = fc.uMin + (uLen * (si + 0.5)) / nSlots;
          const wallCoord = findWallAt(fc.nx, fc.nz, u, fy);
          if (wallCoord === null) continue;

          // Verify wall stability across +/- 1.1m so nothing hangs off a corner
          const wLeft = findWallAt(fc.nx, fc.nz, u - 1.1, fy);
          const wRight = findWallAt(fc.nx, fc.nz, u + 1.1, fy);
          if (wLeft === null || wRight === null || Math.abs(wLeft - wallCoord) > 0.35 || Math.abs(wRight - wallCoord) > 0.35) {
            continue;
          }

          const lx = fc.nx !== 0 ? wallCoord + fc.nx * 0.03 : u;
          const lz = fc.nz !== 0 ? wallCoord + fc.nz * 0.03 : u;
          _wp.set(lx, fy, lz).applyMatrix4(_bm);
          if (inProtectedZone(_wp.x, _wp.y, _wp.z) || nearExistingProp(_wp, 4.8)) continue;

          // Belt cornice at lowest upper band
          if (bandIdx === 0 && (modCorniceA || modCorniceC)) {
            const cMod = variant === 0 ? modCorniceA : modCorniceC;
            if (cMod) {
              collector.pushModule(cMod, toWorldMatrix(lx, fy - 0.35, lz, yawOut), { skipBox: true, skipCollide: true });
            }
          }

          // Upper architectural detail per variant (Balcony / Louvered Screen / Canopy / Sign)
          const pick = hashInt(bIdx * 53 + fIdx * 19 + bandIdx * 7 + si) % 5;
          if (variant === 0 && pick < 2 && (modBalcony3 || modBalcony4)) {
            const bMod = pick === 0 ? modBalcony3 : modBalcony4;
            collector.pushModule(bMod, toWorldMatrix(lx, fy, lz, yawOut, 0.85, 0.85, 0.85), { skipBox: true, skipCollide: true });
          } else if (variant === 1 && pick < 2 && modScreen4) {
            collector.pushModule(modScreen4, toWorldMatrix(lx, fy, lz, yawOut, 0.9, 0.9, 0.9), { skipBox: true, skipCollide: true });
          } else if (variant === 2 && pick === 0 && (modCanopyInd4 || modCanopy4)) {
            const canMod = modCanopyInd4 || modCanopy4;
            collector.pushModule(canMod, toWorldMatrix(lx, fy + 0.6, lz, yawOut, 0.85, 0.85, modCanopyInd4 ? 1.0 : 0.52), { skipBox: true, skipCollide: true });
          } else if (pick === 3 && modCond2) {
            collector.pushModule(modCond2, toWorldMatrix(lx, fy + 0.3, lz, yawOut), { skipBox: true, skipCollide: true });
          } else if (pick === 4 && wallSigns.length && bandIdx >= 1 && Math.abs(u - uMid) < 3.5) {
            const sg = wallSigns[(bIdx + fIdx + bandIdx) % wallSigns.length];
            collector.pushModule(sg, toWorldMatrix(lx + fc.nx * 0.08, fy + 1.0, lz + fc.nz * 0.08, yawOut, 1, 1.1, 1.1), { skipBox: true, skipCollide: true });
          }
        }
      });
    });

    bIdx++;
  }

  const stats = collector.flush('__combined_building_enrichment');
  console.log(`[MegapolisBuildings] Combined_Building enrichment: ${stats.meshes} InstancedMeshes, ${stats.instances} roof/facade additions across ${bIdx} buildings`);
}

/**
 * Replaces the raw stretched BoxGeometry(1,1,1) foundation podiums with
 * world-UV-scaled concrete plinths + corner pilasters & top cornice trim
 * on building-sized foundations (preserving all Level 7 & Neon Market cutouts).
 */
export function buildEnhancedPodiums({
  THREE,
  world,
  openPods,
  texture,
  tiledClone,
  bakePrefab,
}) {
  if (!openPods.length) return;
  const pt = texture('CP_Concrete_03_A.tga');
  const pn = texture('CP_Concrete_03_N.tga', false);
  const podMat = new THREE.MeshStandardMaterial({
    map: pt,
    normalMap: pn,
    color: 0x8f959c,
    roughness: 0.90,
    metalness: 0.04,
  });

  const modLib = createModuleLibrary(THREE, bakePrefab);
  const modColB = modLib.get('CP_Column_Concrete_B_01', 'bottom-center');
  const modCornice = modLib.get('CP_Cornice_A_4m', 'wall-negX');
  const collector = createInstanceCollector(THREE, world);

  const qId = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();

  // Group podiums by rounded size bucket so UVs stay crisp (~4 m per repeat)
  // while keeping InstancedMesh count tiny.
  const geoByBucket = new Map();
  const itemsByBucket = new Map();

  for (const p of openPods) {
    const bw = Math.max(0.5, Math.round(p.sx));
    const bh = Math.max(0.5, Math.round(p.depth));
    const bd = Math.max(0.5, Math.round(p.sz));
    const key = `${bw}x${bh}x${bd}`;
    if (!geoByBucket.has(key)) {
      // Normalized 1x1x1 geometry carrying world-meter UVs for this dimension bucket
      const g = createWorldBoxGeo(THREE, 1, 1, 1, [4 / bw, 4 / bh, 4 / bd], { offsetY: 0 });
      geoByBucket.set(key, g);
      itemsByBucket.set(key, []);
    }
    itemsByBucket.get(key).push(p);

    // Architectural trim for large building podiums (outside Level 7 / Neon Market voids)
    if (p.sx >= 6 && p.sz >= 6 && p.depth >= 2.4 &&
        !inProtectedZone(p.cx, p.top - p.depth * 0.5, p.cz)) {
      const yBase = p.top - p.depth;
      const colScaleY = p.depth / 4.0;
      if (modColB) {
        const hx = p.sx * 0.5 - 0.15, hz = p.sz * 0.5 - 0.15;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            collector.pushModule(
              modColB,
              new THREE.Matrix4().compose(_p.set(p.cx + sx * hx, yBase, p.cz + sz * hz), qId, _s.set(1.1, colScaleY, 1.1)),
              { skipBox: true, skipCollide: true }
            );
          }
        }
      }
      if (modCornice) {
        for (const [ox, oz, rotY, len] of [
          [0, p.sz * 0.5, Math.PI * 0.5, p.sx],
          [0, -p.sz * 0.5, -Math.PI * 0.5, p.sx],
          [p.sx * 0.5, 0, Math.PI, p.sz],
          [-p.sx * 0.5, 0, 0, p.sz],
        ]) {
          const reps = Math.max(1, Math.round(len / 4.0));
          for (let i = 0; i < reps; i++) {
            const off = -len * 0.5 + (len * (i + 0.5)) / reps;
            const px = ox === 0 ? p.cx + off : p.cx + ox;
            const pz = oz === 0 ? p.cz + off : p.cz + oz;
            const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
            collector.pushModule(
              modCornice,
              new THREE.Matrix4().compose(_p.set(px, p.top - 0.05, pz), q, _s.set(1.2, 1.2, (len / reps) / 4.0)),
              { skipBox: true, skipCollide: true }
            );
          }
        }
      }
    }
  }

  for (const [key, list] of itemsByBucket) {
    const im = new THREE.InstancedMesh(geoByBucket.get(key), podMat, list.length);
    im.userData.prefab = '__podium';
    list.forEach((p, i) => {
      im.setMatrixAt(i, new THREE.Matrix4().compose(
        _p.set(p.cx, p.top - p.depth / 2, p.cz),
        qId,
        _s.set(p.sx, p.depth, p.sz)
      ));
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    world.add(im);
  }

  collector.flush('__podium_trim');
}

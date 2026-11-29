// laGeometryHelpers.js — Shared procedural Three.js r173 BufferGeometry generators
// for the LA Villa Architectural-Digest furniture remodel.
//
// Every geometry returned by createLAFurnitureGeometries(THREE, withUV2) is:
//   1. Built once and frozen so `${geo.uuid}|${mat.uuid}` batches into a single
//      THREE.InstancedMesh across the entire villa.
//   2. Equipped with continuous [0, 1] `uv`, `uv2` (for PBR aoMap), and smooth
//      position-welded vertex normals (eliminating BoxGeometry seam facets).
//   3. Strictly normalized to its documented coordinate & pivot contract so
//      `cityBoxes.js` AABB collisions and `shape()` dimensions stay millimeter-exact.

function ensureUV2(THREE, withUV2, geo) {
  if (typeof withUV2 === 'function') return withUV2(geo);
  if (!geo.getAttribute('uv2') && geo.getAttribute('uv')) {
    const uv = geo.getAttribute('uv');
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
  }
  return geo;
}

// Averages vertex normals across UV-split seam vertices that share the same 3D
// position (within 1e-4) while keeping distinct UVs intact.
function computeSmoothWeldedNormals(THREE, geo, minCos = 0.05) {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const count = pos.count;
  const buckets = new Map();

  for (let i = 0; i < count; i++) {
    const kx = Math.round(pos.getX(i) * 10000);
    const ky = Math.round(pos.getY(i) * 10000);
    const kz = Math.round(pos.getZ(i) * 10000);
    const key = `${kx},${ky},${kz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }

  const orig = new Float32Array(norm.array);
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    for (let a = 0; a < list.length; a++) {
      const ia = list[a] * 3;
      const nax = orig[ia], nay = orig[ia + 1], naz = orig[ia + 2];
      let sx = nax, sy = nay, sz = naz;
      for (let b = 0; b < list.length; b++) {
        if (a === b) continue;
        const ib = list[b] * 3;
        const nbx = orig[ib], nby = orig[ib + 1], nbz = orig[ib + 2];
        if (nax * nbx + nay * nby + naz * nbz >= minCos) {
          sx += nbx;
          sy += nby;
          sz += nbz;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      const idx = list[a];
      norm.setXYZ(idx, sx / len, sy / len, sz / len);
    }
  }
  norm.needsUpdate = true;
  return geo;
}

function normalizeToBounds(THREE, withUV2, geo, x0, x1, y0, y1, z0, z1, minCos = 0.05) {
  const pos = geo.getAttribute('position');
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = (maxX - minX) || 1;
  const spanY = (maxY - minY) || 1;
  const spanZ = (maxZ - minZ) || 1;
  const tx = x1 - x0, ty = y1 - y0, tz = z1 - z0;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      x0 + ((pos.getX(i) - minX) / spanX) * tx,
      y0 + ((pos.getY(i) - minY) / spanY) * ty,
      z0 + ((pos.getZ(i) - minZ) / spanZ) * tz,
    );
  }
  pos.needsUpdate = true;
  computeSmoothWeldedNormals(THREE, geo, minCos);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return ensureUV2(THREE, withUV2, geo);
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Edge-clustered coordinate warp in [-0.5, 0.5] so bevel fillets get dense
// tessellation without wasting triangles in flat interior regions.
function edgeCluster(u, power = 1.65) {
  const s = u < 0 ? -1 : 1;
  const a = Math.min(1, Math.abs(u) * 2);
  return 0.5 * s * (1 - Math.pow(1 - a, power));
}

// 1. Aspect-weighted 3-axis filleted box (wood/stone slabs, rails, carcasses)
function buildBevelBox(THREE, withUV2, {
  aspect = [1, 1, 1],
  radius = 0.075,
  segs = 8,
} = {}) {
  const geo = new THREE.BoxGeometry(1, 1, 1, segs, segs, segs);
  const pos = geo.getAttribute('position');
  const [ax, ay, az] = aspect;
  const hx = ax * 0.5, hy = ay * 0.5, hz = az * 0.5;
  const r = Math.min(hx, hy, hz) * Math.min(0.95, radius * 2);
  const ix = Math.max(1e-4, hx - r);
  const iy = Math.max(1e-4, hy - r);
  const iz = Math.max(1e-4, hz - r);

  for (let i = 0; i < pos.count; i++) {
    const ux = edgeCluster(pos.getX(i), 1.85) * ax;
    const uy = edgeCluster(pos.getY(i), 1.85) * ay;
    const uz = edgeCluster(pos.getZ(i), 1.85) * az;
    const cx = Math.max(-ix, Math.min(ix, ux));
    const cy = Math.max(-iy, Math.min(iy, uy));
    const cz = Math.max(-iz, Math.min(iz, uz));
    let dx = ux - cx, dy = uy - cy, dz = uz - cz;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) {
      const k = r / len;
      dx *= k; dy *= k; dz *= k;
    }
    pos.setXYZ(i, (cx + dx) / ax, (cy + dy) / ay, (cz + dz) / az);
  }
  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.1);
}

// 2. Tailored upholstered cushion / mattress / arm (aspect-filleted + crowned + equator pinch)
function buildSoftCushion(THREE, withUV2, {
  aspect = [0.8, 0.16, 0.8],
  radius = 0.34,
  crownTop = 0.16,
  crownBot = 0.05,
  seamPinch = 0.04,
  creaseAmp = 0.005,
  tufts = 0,
  segX = 14,
  segY = 6,
  segZ = 14,
} = {}) {
  const geo = new THREE.BoxGeometry(1, 1, 1, segX, segY, segZ);
  const pos = geo.getAttribute('position');
  const [ax, ay, az] = aspect;
  const hx = ax * 0.5, hy = ay * 0.5, hz = az * 0.5;
  const rPlan = Math.min(hx, hz) * Math.min(0.85, radius);
  const rVert = hy * Math.min(0.88, radius * 1.45);
  const ix = Math.max(1e-4, hx - rPlan);
  const iy = Math.max(1e-4, hy - rVert);
  const iz = Math.max(1e-4, hz - rPlan);

  for (let i = 0; i < pos.count; i++) {
    const rawX = edgeCluster(pos.getX(i), 1.4);
    const rawY = edgeCluster(pos.getY(i), 1.35);
    const rawZ = edgeCluster(pos.getZ(i), 1.4);
    const ux = rawX * ax, uy = rawY * ay, uz = rawZ * az;

    const cx = Math.max(-ix, Math.min(ix, ux));
    const cy = Math.max(-iy, Math.min(iy, uy));
    const cz = Math.max(-iz, Math.min(iz, uz));
    let dx = (ux - cx) / (rPlan || 1);
    let dy = (uy - cy) / (rVert || 1);
    let dz = (uz - cz) / (rPlan || 1);
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) {
      dx /= len; dy /= len; dz /= len;
    }

    let x = (cx + dx * rPlan) / ax;
    let y = (cy + dy * rVert) / ay;
    let z = (cz + dz * rPlan) / az;

    // Biquadratic crown dome: plump on top, flatter on bottom so cushions sit flush
    const dome = Math.max(0, 1 - 4 * x * x) * Math.max(0, 1 - 4 * z * z);
    if (y >= 0) {
      y += crownTop * dome * (0.35 + 0.65 * (y * 2));
    } else {
      y -= crownBot * dome * (0.35 + 0.65 * (-y * 2));
    }

    // Subtle equator welt-seam tuck around the middle perimeter
    const midBand = Math.exp(-Math.pow(y * 5.2, 2));
    const edgeProx = smoothstep(0.32, 0.5, Math.max(Math.abs(x), Math.abs(z)));
    const tuck = 1 - seamPinch * midBand * edgeProx;
    x *= tuck;
    z *= tuck;

    // Optional button-tuft dimples along X (for tailored bedroom/foyer benches)
    if (tufts > 0 && y > 0) {
      for (let t = 0; t < tufts; t++) {
        const tx = -0.28 + (0.56 * t) / Math.max(1, tufts - 1);
        const d2 = Math.pow((x - tx) * 4.6, 2) + Math.pow(z * 3.8, 2);
        y -= 0.042 * Math.exp(-d2) * smoothstep(0.05, 0.45, y);
      }
    }

    // Micro linen/bouclé surface undulation
    if (creaseAmp > 0) {
      y += creaseAmp * Math.sin(x * 13.0 + z * 5.0) * Math.cos(z * 11.0 - x * 4.0) * dome;
    }

    pos.setXYZ(i, x, y, z);
  }

  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.05);
}

// 3. Tailored 4-cornered luxury knife-edge hotel & throw pillow.
//    `plane` selects the broad face ('xz' for beds/loungers, 'xy' for upright
//    sofa/armchair throw cushions, 'yz' for hanging/side cushions) so every
//    orientation gets crisp rectangular/square corners, subtle corner ears,
//    a pinched knife-edge perimeter welt, plump down-fill crown, and top chop.
function buildPillow(THREE, withUV2, plane = 'xz') {
  const segX = plane === 'yz' ? 8 : 18;
  const segY = plane === 'xz' ? 8 : 18;
  const segZ = plane === 'xy' ? 8 : 18;
  const geo = new THREE.BoxGeometry(1, 1, 1, segX, segY, segZ);
  const pos = geo.getAttribute('position');

  const core = 0.80;
  const rad = 1 - core; // 0.20 tailored corner radius

  for (let i = 0; i < pos.count; i++) {
    const bx = pos.getX(i);
    const by = pos.getY(i);
    const bz = pos.getZ(i);

    // Map box coords to canonical (rawU = width, rawV = height w/ +top, rawT = thickness)
    // while keeping positive right-handed Jacobian determinant on all 3 planes.
    let rawU, rawV, rawT;
    if (plane === 'xy') {
      rawU = bx;
      rawV = by;
      rawT = bz;
    } else if (plane === 'yz') {
      rawU = bz;
      rawV = by;
      rawT = bx;
    } else {
      rawU = bx;
      rawV = -bz; // -Z points up when bed/lounger pillows tilt forward (+rx)
      rawT = by;
    }

    const u0 = edgeCluster(rawU, 1.55) * 2; // [-1, 1]
    const v0 = edgeCluster(rawV, 1.55) * 2; // [-1, 1]
    const t0 = edgeCluster(rawT, 1.30) * 2; // [-1, 1]

    // 1. Bijective elliptical-grid rounded rectangle core [-0.80, +0.80] (zero degenerate tris)
    const cu = Math.max(-core, Math.min(core, u0));
    const cv = Math.max(-core, Math.min(core, v0));
    const a = (u0 - cu) / rad; // [-1, 1]
    const b = (v0 - cv) / rad; // [-1, 1]
    const su = a * Math.sqrt(Math.max(0, 1 - 0.5 * b * b));
    const sv = b * Math.sqrt(Math.max(0, 1 - 0.5 * a * a));
    let U = cu + su * rad;
    let V = cv + sv * rad;

    // 2. Gentle stuffed-fabric side waist + subtle 4-corner textile "ear" flare
    const au0 = Math.abs(u0);
    const av0 = Math.abs(v0);
    const ear = smoothstep(0.42, 1.0, au0) * smoothstep(0.42, 1.0, av0);
    U *= (1 - 0.036 * (1 - v0 * v0)) + 0.068 * ear;
    V *= (1 - 0.036 * (1 - u0 * u0)) + 0.068 * ear;

    // 3. Subtle designer karate-chop indent along the top crest (v0 -> +1)
    const chop = 0.052 * Math.exp(-u0 * u0 * 10.5) * smoothstep(0.32, 1.0, v0);
    V -= chop;

    // 4. Plump biconvex down-fill crown + pinched knife-edge perimeter seam
    const loftU = Math.max(0, 1 - Math.pow(au0, 2.3));
    const loftV = Math.max(0, 1 - Math.pow(av0, 2.3));
    const loft = Math.pow(loftU * loftV, 0.56);
    const seamHalf = 0.13;
    let T = t0 * (seamHalf + (1 - seamHalf) * loft);

    // Subtle organic down-fill softness + slight top-chop dimple in loft
    T *= 1 - 0.06 * Math.exp(-u0 * u0 * 11.0) * smoothstep(0.45, 1.0, v0);
    T += 0.010 * Math.sin(u0 * 4.4 + v0 * 2.8) * loft;

    // Softly rolled knife-edge welt along perimeter seam (t0 ~ 0)
    const rimMask = smoothstep(0.68, 1.0, Math.max(au0, av0));
    const weltOut = 0.020 * (1 - t0 * t0) * rimMask;
    const rPlan = Math.hypot(U, V);
    if (rPlan > 1e-5) {
      U += (U / rPlan) * weltOut;
      V += (V / rPlan) * weltOut;
    }

    if (plane === 'xy') {
      pos.setXYZ(i, U * 0.5, V * 0.5, T * 0.5);
    } else if (plane === 'yz') {
      pos.setXYZ(i, T * 0.5, V * 0.5, U * 0.5);
    } else {
      pos.setXYZ(i, U * 0.5, T * 0.5, -V * 0.5);
    }
  }

  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.05);
}

// 4. Cylindrical bolster pillow / rolled spa towel along X axis in [-0.5, 0.5]^3
function buildBolster(THREE, withUV2) {
  const geo = new THREE.CapsuleGeometry(0.5, 3.2, 8, 20);
  geo.rotateZ(-Math.PI / 2); // align capsule axis along X
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Subtle middle plumpness + slight button-gathered taper near end seams
    const nx = x / 2.1; // approx [-1, 1]
    const swell = 1 + 0.05 * (1 - nx * nx);
    pos.setXYZ(i, x, y * swell, z * swell);
  }
  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.05);
}

// 5. Vertical 8-channel fluted upholstered headboard (channels on +Z face)
function buildChannelHeadboard(THREE, withUV2, channels = 8) {
  const geo = new THREE.BoxGeometry(1, 1, 1, channels * 8, 12, 4);
  const pos = geo.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = edgeCluster(pos.getY(i), 1.45);
    let z = pos.getZ(i);

    // Round outer X/Y silhouette slightly
    const cornerTrim = 1 - 0.025 * smoothstep(0.42, 0.5, Math.abs(x)) * smoothstep(0.42, 0.5, Math.abs(y));
    x *= cornerTrim;

    if (z > -0.15) {
      // Map front (+Z) vertices into 8 plump vertical upholstered bolsters
      const u = (x + 0.5) * channels;
      const frac = Math.max(0, Math.min(1, u - Math.floor(u)));
      // Smooth bolster arch with crisp tucked valley seams
      const flute = Math.pow(Math.sin(Math.PI * frac), 0.58);
      const vRoll = 1 - 0.28 * Math.pow(Math.max(0, (Math.abs(y) - 0.34) / 0.16), 1.7);
      const tFront = (z + 0.15) / 0.65; // [0..1]
      const targetZ = -0.06 + (0.18 + 0.38 * flute * vRoll);
      z = -0.15 + tFront * (targetZ + 0.15);
    } else {
      // Softly beveled flat rear backing
      z = -0.5 + (z + 0.5) * 0.85;
    }

    pos.setXYZ(i, x, y, z);
  }

  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, -0.2);
}

// 6. Ergonomic steam-bent / barrel backrest (concave toward +Z sitter)
function buildCurvedBackrest(THREE, withUV2) {
  const geo = new THREE.BoxGeometry(1, 1, 1, 20, 8, 5);
  const pos = geo.getAttribute('position');

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = edgeCluster(pos.getY(i), 1.5);
    const uz = edgeCluster(pos.getZ(i), 1.5);

    // Round slab cross-section before bending
    const cx = Math.max(-0.44, Math.min(0.44, ux));
    const cy = Math.max(-0.40, Math.min(0.40, uy));
    const cz = Math.max(-0.26, Math.min(0.26, uz));
    let dx = (ux - cx) / 0.06;
    let dy = (uy - cy) / 0.10;
    let dz = (uz - cz) / 0.24;
    const len = Math.hypot(dx, dy, dz) || 1;
    const rx = cx + (dx / len) * 0.06;
    const ry = cy + (dy / len) * 0.10 - 0.03 * (1 - 4 * ux * ux) * smoothstep(0.3, 0.5, -uy);
    // Taper thickness gently toward outer wings & top rim
    const taper = 1 - 0.18 * (4 * rx * rx) - 0.10 * smoothstep(0.15, 0.5, ry);
    const localThick = (cz + (dz / len) * 0.24) * 0.36 * taper;

    // Parabolic wrap forward (+Z) at x = ±0.5, recessed (-Z) at x = 0
    const arcZ = 0.32 * (8 * rx * rx - 1);
    pos.setXYZ(i, rx, ry, arcZ + localThick);
  }

  return normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.05);
}

// 7. Stadium / oblong bullnose tabletop slab in [-0.5, 0.5]^3
function buildPillSlab(THREE, withUV2) {
  const w = 1.6, d = 1.0, r = 0.46;
  const shape = new THREE.Shape();
  const hw = w / 2, hd = d / 2;
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.055,
    bevelSegments: 5,
    curveSegments: 16,
  });
  geo.rotateX(-Math.PI / 2);
  normalizeToBounds(THREE, withUV2, geo, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.1);

  // Clean planar+rim [0, 1] UVs so wood/stone textures never streak on bullnose edges
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    uv.setXY(i, x + 0.5 + y * 0.04, z + 0.5 + y * 0.04);
  }
  uv.needsUpdate = true;
  geo.deleteAttribute('uv2');
  return ensureUV2(THREE, withUV2, geo);
}

// 8. Closed rounded-rectangle perimeter welt / piping cord in XZ (x,z ∈ [-0.49, 0.49], r=0.008 at y=0)
function buildPipingLoop(THREE, withUV2) {
  const half = 0.482;
  const r = 0.115;
  const c = half - r;
  const pts = [];
  const corners = [
    [c, c, 0],
    [-c, c, Math.PI * 0.5],
    [-c, -c, Math.PI],
    [c, -c, Math.PI * 1.5],
  ];
  const arcSegs = 8;
  for (let k = 0; k < 4; k++) {
    const [cx, cz, start] = corners[k];
    for (let i = 0; i <= arcSegs; i++) {
      const a = start + (i / arcSegs) * (Math.PI * 0.5);
      pts.push(new THREE.Vector3(cx + r * Math.cos(a), 0, cz + r * Math.sin(a)));
    }
    // Add straight-edge midpoint to prevent CatmullRom bowing along straight runs
    const next = corners[(k + 1) % 4];
    const endA = start + Math.PI * 0.5;
    const xA = cx + r * Math.cos(endA), zA = cz + r * Math.sin(endA);
    const xB = next[0] + r * Math.cos(next[2]), zB = next[1] + r * Math.sin(next[2]);
    pts.push(new THREE.Vector3((xA + xB) * 0.5, 0, (zA + zB) * 0.5));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.15);
  const geo = new THREE.TubeGeometry(curve, 72, 0.008, 6, true);
  computeSmoothWeldedNormals(THREE, geo, 0.1);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return ensureUV2(THREE, withUV2, geo);
}

// 9. Horizontal torus ring in XZ (x,z ∈ [-0.5, 0.5], tube thickness 0.08 at sy=1)
function buildRing(THREE, withUV2) {
  const geo = new THREE.TorusGeometry(0.46, 0.04, 12, 36);
  geo.rotateX(Math.PI / 2);
  computeSmoothWeldedNormals(THREE, geo, 0.1);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return ensureUV2(THREE, withUV2, geo);
}

// 10. Tapered cabinetmaker leg: floor pivot y ∈ [0, 1], bottom diam 0.56, top diam 1.0
function buildTaperedLeg(THREE, withUV2) {
  const geo = new THREE.CylinderGeometry(0.50, 0.28, 1.0, 16, 3, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Delicate mid-shaft entasis (1.5%) so the taper reads warm and organic
    const entasis = 1 + 0.015 * Math.sin(Math.PI * Math.max(0, Math.min(1, y)));
    pos.setXYZ(i, x * entasis, y, z * entasis);
  }
  pos.needsUpdate = true;
  computeSmoothWeldedNormals(THREE, geo, 0.25);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return ensureUV2(THREE, withUV2, geo);
}

// Helper: builds a closed, solid shelled cloth mesh from a parametric top surface
// T(u, v) -> [x, y, z] where u, v ∈ [0, 1], offset inward by local loft thickness.
function buildShelledCloth(THREE, withUV2, nu, nv, evalPoint) {
  const cols = nu + 1;
  const rows = nv + 1;
  const topCount = cols * rows;
  const totalVerts = topCount * 2;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  const topPts = new Array(topCount);
  const lofts = new Float32Array(topCount);

  for (let j = 0; j < rows; j++) {
    const v = j / nv;
    for (let i = 0; i < cols; i++) {
      const u = i / nu;
      const idx = j * cols + i;
      const res = evalPoint(u, v);
      topPts[idx] = res;
      lofts[idx] = res.loft;
      positions[idx * 3] = res.x;
      positions[idx * 3 + 1] = res.y;
      positions[idx * 3 + 2] = res.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  // Estimate outward surface normal on top grid via central differences to offset inner shell cleanly
  for (let j = 0; j < rows; j++) {
    const jm = Math.max(0, j - 1), jp = Math.min(nv, j + 1);
    for (let i = 0; i < cols; i++) {
      const im = Math.max(0, i - 1), ip = Math.min(nu, i + 1);
      const pL = topPts[j * cols + im], pR = topPts[j * cols + ip];
      const pU = topPts[jm * cols + i], pD = topPts[jp * cols + i];
      // du along +X, dv along +Z; outward normal = dv x du -> +Y on flat XZ
      const ux = pR.x - pL.x, uy = pR.y - pL.y, uz = pR.z - pL.z;
      const vx = pD.x - pU.x, vy = pD.y - pU.y, vz = pD.z - pU.z;
      let nx = vy * uz - vz * uy;
      let ny = vz * ux - vx * uz;
      let nz = vx * uy - vy * ux;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;

      const idx = j * cols + i;
      const bIdx = topCount + idx;
      // Taper shell thickness slightly right at outer border for a soft rolled hem
      const border = Math.min(i / 2, (nu - i) / 2, j / 2, (nv - j) / 2, 1);
      const thick = lofts[idx] * (0.42 + 0.58 * border);
      const p = topPts[idx];
      positions[bIdx * 3] = p.x - nx * thick;
      positions[bIdx * 3 + 1] = p.y - ny * thick;
      positions[bIdx * 3 + 2] = p.z - nz * thick;
      uvs[bIdx * 2] = i / nu;
      uvs[bIdx * 2 + 1] = j / nv;
    }
  }

  const indices = [];
  // Top surface (CCW outward +Y)
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = (j + 1) * cols + i;
      const c = (j + 1) * cols + (i + 1);
      const d = j * cols + (i + 1);
      indices.push(a, b, c, a, c, d);
    }
  }
  // Bottom/inner surface (reversed CCW outward)
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = topCount + j * cols + i;
      const b = topCount + (j + 1) * cols + i;
      const c = topCount + (j + 1) * cols + (i + 1);
      const d = topCount + j * cols + (i + 1);
      indices.push(a, c, b, a, d, c);
    }
  }
  // Stitch all 4 boundary hems into a watertight closed manifold
  const stitchEdge = (t0, t1) => {
    const b0 = topCount + t0, b1 = topCount + t1;
    indices.push(t0, t1, b1, t0, b1, b0);
  };
  for (let i = 0; i < nu; i++) stitchEdge(i, i + 1); // j = 0 (-Z)
  for (let j = 0; j < nv; j++) stitchEdge(j * cols + nu, (j + 1) * cols + nu); // i = nu (+X)
  for (let i = nu; i > 0; i--) stitchEdge(nv * cols + i, nv * cols + (i - 1)); // j = nv (+Z)
  for (let j = nv; j > 0; j--) stitchEdge(j * cols, (j - 1) * cols); // i = 0 (-X)

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  computeSmoothWeldedNormals(THREE, geo, 0.0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return ensureUV2(THREE, withUV2, geo);
}

// Parametric 1D waterfall curve: flat plateau on [0, shoulderStart], quarter-round
// shoulder over mattress edge on [shoulderStart, hangStart], vertical hang to y=-1.
function evalWaterfallAxis(sAbs, shoulderStart, hangStart, plateauHalf, outerHalf, shoulderDrop) {
  if (sAbs <= shoulderStart) {
    return {
      pos: (sAbs / shoulderStart) * plateauHalf,
      drop: 0,
    };
  }
  if (sAbs <= hangStart) {
    const t = (sAbs - shoulderStart) / (hangStart - shoulderStart);
    const theta = t * (Math.PI * 0.5);
    return {
      pos: plateauHalf + (outerHalf - plateauHalf) * Math.sin(theta),
      drop: shoulderDrop * (1 - Math.cos(theta)),
    };
  }
  const t = (sAbs - hangStart) / (1 - hangStart);
  return {
    pos: outerHalf + 0.008 * Math.sin(t * Math.PI * 0.7),
    drop: shoulderDrop + (1 - shoulderDrop) * Math.pow(t, 0.96),
  };
}

// 11. Shelled lofted duvet: plateau top at y = 0, turned-back top-sheet collar at -Z,
// 3-sided waterfall drape (-X, +X, +Z) down to y = -1.0 (sy = dropHeight ~0.22m),
// with symmetric X,Z ∈ [-0.500, +0.500] so concentric bed layers never intersect.
function buildDrapedDuvet(THREE, withUV2) {
  const geo = buildShelledCloth(THREE, withUV2, 34, 28, (u, v) => {
    const su = u * 2 - 1; // [-1, 1] across X
    const signX = su < 0 ? -1 : 1;
    const ax = Math.abs(su);

    // Side waterfall (-X, +X): sweeps out to ±0.496 with symmetric cosine wave
    const sideW = evalWaterfallAxis(ax, 0.72, 0.85, 0.450, 0.496, 0.20);
    let x = signX * sideW.pos;

    // Lengthwise Z: v=0 is head (-Z collar), v=1 is foot (+Z waterfall)
    let z, footDrop = 0;
    if (v <= 0.78) {
      z = -0.496 + (v / 0.78) * (0.448 + 0.496);
    } else {
      const fv = (v - 0.78) / 0.22;
      const footW = evalWaterfallAxis(0.72 + fv * 0.28, 0.72, 0.85, 0.448, 0.496, 0.20);
      z = footW.pos;
      footDrop = footW.drop;
    }

    // Smooth corner drop without folding back X or Z (preserves monotonic outward normals)
    const combinedDrop = 1 - (1 - sideW.drop) * (1 - footDrop);
    const cornerMask = 1 - 0.55 * smoothstep(0.15, 0.85, sideW.drop) * smoothstep(0.15, 0.85, footDrop);

    // Turned-back hotel top-sheet fold along -Z (v ∈ [0.0, 0.16]) on the flat plateau
    const plateauMask = 1 - smoothstep(0.02, 0.25, sideW.drop);
    const collarBand = Math.sin(Math.PI * Math.max(0, Math.min(1, (0.16 - v) / 0.16)));
    const collarLift = 0.088 * Math.pow(collarBand, 0.75) * plateauMask;

    // Gentle down-quilt baffle puff + symmetric hem drape ripples
    const quiltPuff = 0.018 * Math.abs(Math.sin(u * Math.PI * 4)) * Math.abs(Math.sin(v * Math.PI * 3))
      * plateauMask * smoothstep(0.16, 0.24, v);
    const skirtRipple = 0.004 * Math.cos(v * 18.0) * smoothstep(0.25, 0.95, sideW.drop) * cornerMask;
    x += signX * skirtRipple;
    z += 0.004 * Math.cos(su * Math.PI * 3.0) * smoothstep(0.25, 0.95, footDrop) * cornerMask;

    const y = -combinedDrop + collarLift + quiltPuff;
    // Loft ~0.20 on plateau (~4.4 cm), slimming to ~0.035 along vertical skirt so inner face stays outside mattress
    const loft = 0.20 * (1 - 0.82 * smoothstep(0.04, 0.45, combinedDrop));
    return { x, y, z, loft };
  });

  // Normalize X and Z strictly to [-0.5, 0.5] while preserving y = 0 plateau height!
  const pos = geo.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = (maxX - minX) || 1, spanZ = (maxZ - minZ) || 1;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      -0.5 + ((pos.getX(i) - minX) / spanX),
      pos.getY(i),
      -0.5 + ((pos.getZ(i) - minZ) / spanZ),
    );
  }
  pos.needsUpdate = true;
  computeSmoothWeldedNormals(THREE, geo, 0.0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// 12. Shelled woven throw blanket: plateau top at y = 0, symmetric waterfall drape
// down -X and +X to y = -1.0, X,Z ∈ [-0.500, +0.500] (layers cleanly outside duvet skirt).
function buildDrapedThrow(THREE, withUV2) {
  const geo = buildShelledCloth(THREE, withUV2, 32, 16, (u, v) => {
    const su = u * 2 - 1;
    const sv = v * 2 - 1;
    const signX = su < 0 ? -1 : 1;
    const ax = Math.abs(su);

    const sideW = evalWaterfallAxis(ax, 0.70, 0.84, 0.456, 0.496, 0.19);
    let x = signX * sideW.pos;
    const z = sv * 0.495;

    // Gentle lip softening along +Z / -Z edges + symmetric woven rib folds
    const edgeLip = 0.038 * smoothstep(0.82, 1.0, Math.abs(sv)) * (1 - smoothstep(0.1, 0.4, sideW.drop));
    const folds = 0.012 * Math.cos(sv * 8.0) * (1 - smoothstep(0.0, 0.15, Math.abs(ax - 0.72)))
      * (1 - smoothstep(0.15, 0.5, sideW.drop));
    const hemWave = 0.004 * Math.cos(sv * 12.0) * smoothstep(0.3, 1.0, sideW.drop);
    x += signX * hemWave;

    const y = -sideW.drop - edgeLip + folds;
    const loft = 0.14 * (1 - 0.78 * smoothstep(0.04, 0.45, sideW.drop));
    return { x, y, z, loft };
  });

  const pos = geo.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = (maxX - minX) || 1, spanZ = (maxZ - minZ) || 1;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      -0.5 + ((pos.getX(i) - minX) / spanX),
      pos.getY(i),
      -0.5 + ((pos.getZ(i) - minZ) / spanZ),
    );
  }
  pos.needsUpdate = true;
  computeSmoothWeldedNormals(THREE, geo, 0.0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function createLAFurnitureGeometries(THREE, withUV2) {
  return Object.freeze({
    mattress: buildSoftCushion(THREE, withUV2, {
      aspect: [1.9, 0.30, 2.0],
      radius: 0.22,
      crownTop: 0.055,
      crownBot: 0.02,
      seamPinch: 0.025,
      creaseAmp: 0.003,
      segX: 16,
      segY: 6,
      segZ: 16,
    }),
    seatPad: buildSoftCushion(THREE, withUV2, {
      aspect: [0.82, 0.16, 0.82],
      radius: 0.34,
      crownTop: 0.17,
      crownBot: 0.05,
      seamPinch: 0.045,
      creaseAmp: 0.006,
      segX: 14,
      segY: 6,
      segZ: 14,
    }),
    backPad: buildSoftCushion(THREE, withUV2, {
      aspect: [0.82, 0.42, 0.22],
      radius: 0.38,
      crownTop: 0.20,
      crownBot: 0.18,
      seamPinch: 0.05,
      creaseAmp: 0.007,
      segX: 14,
      segY: 8,
      segZ: 10,
    }),
    benchPad: buildSoftCushion(THREE, withUV2, {
      aspect: [1.50, 0.11, 0.44],
      radius: 0.30,
      crownTop: 0.15,
      crownBot: 0.035,
      seamPinch: 0.035,
      creaseAmp: 0.004,
      tufts: 3,
      segX: 18,
      segY: 6,
      segZ: 12,
    }),
    loungerPad: buildSoftCushion(THREE, withUV2, {
      aspect: [0.70, 0.12, 1.10],
      radius: 0.24,
      crownTop: 0.10,
      crownBot: 0.02,
      seamPinch: 0.03,
      creaseAmp: 0.003,
      segX: 14,
      segY: 5,
      segZ: 16,
    }),
    softArm: buildSoftCushion(THREE, withUV2, {
      aspect: [0.26, 0.42, 0.88],
      radius: 0.44,
      crownTop: 0.14,
      crownBot: 0.02,
      seamPinch: 0.025,
      creaseAmp: 0.004,
      segX: 12,
      segY: 10,
      segZ: 14,
    }),
    pillow: buildPillow(THREE, withUV2, 'xz'),
    pillowXY: buildPillow(THREE, withUV2, 'xy'),
    pillowYZ: buildPillow(THREE, withUV2, 'yz'),
    bolster: buildBolster(THREE, withUV2),
    channelHeadboard: buildChannelHeadboard(THREE, withUV2, 8),
    bevelBox: buildBevelBox(THREE, withUV2, { aspect: [1, 1, 1], radius: 0.07, segs: 8 }),
    curvedBackrest: buildCurvedBackrest(THREE, withUV2),
    pillSlab: buildPillSlab(THREE, withUV2),
    pipingLoop: buildPipingLoop(THREE, withUV2),
    ring: buildRing(THREE, withUV2),
    taperedLeg: buildTaperedLeg(THREE, withUV2),
    drapedDuvet: buildDrapedDuvet(THREE, withUV2),
    drapedThrow: buildDrapedThrow(THREE, withUV2),
  });
}

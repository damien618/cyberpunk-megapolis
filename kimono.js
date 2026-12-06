// kimono.js — shrine-visit wardrobe: a furisode-cut kimono lofted onto the
// Survivors girl rig. The pack has no robe mesh, so every piece is a skinned
// shell swept the same way as the lofted sleeves and legs, bound to whichever
// of the pack's per-mesh skeletons actually knows about those joints.
//
// The robe supplies the torso, sleeves and lower drape. Tabi and zōri
// follow the same foot bones as the avatar’s walking animations.
import * as THREE from 'three';

const RADIAL = 24;
const SLEEVE_RADIAL = 24;
const skirtDrapes = new WeakMap();
// Deep lacquer red. Any lighter and the slice of it visible inside the
// neckline stops reading as lining and turns into a pink bib.
const LINING = [0.34, 0.055, 0.085];
// One texture repeat in metres. The silk photograph holds roughly three
// peonies across, so 0.42 m puts a bloom at about 14 cm — the scale a
// furisode is actually printed at.
const TILE = 0.42;

// ---------------------------------------------------------------------------
// Shared loft helpers (same contract as limbs.js — kept here so the kimono
// can carry UVs and per-vertex weights without opening that file up).
// ---------------------------------------------------------------------------

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (3 * p1 - 3 * p2 + p3 - p0) * t3);
}

function sampleProfile(table, u, out) {
  let k = 0;
  while (k < table.length - 2 && u > table[k + 1][0]) k++;
  const r1 = table[k], r2 = table[k + 1];
  const r0 = table[Math.max(k - 1, 0)], r3 = table[Math.min(k + 2, table.length - 1)];
  const t = THREE.MathUtils.clamp((u - r1[0]) / (r2[0] - r1[0] || 1), 0, 1);
  for (let c = 1; c < 5; c++) out[c - 1] = catmull(r0[c], r1[c], r2[c], r3[c], t);
  return out;
}

function ringParams(from, to, stepAt) {
  const us = [];
  for (let u = from; u < to; ) {
    us.push(u);
    u = Math.min(u + stepAt(u), to);
  }
  us.push(to);
  return us;
}

function mixBones(pairs) {
  const top = pairs.filter(p => p[1] > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((s, p) => s + p[1], 0) || 1;
  const idx = [0, 0, 0, 0], wgt = [0, 0, 0, 0];
  top.forEach((p, i) => { idx[i] = p[0]; wgt[i] = p[1] / sum; });
  return { idx, wgt };
}

function findRig(root, bones) {
  let found = null;
  root.traverse(o => {
    if (found || !o.isSkinnedMesh) return;
    const names = new Set(o.skeleton.bones.map(b => b.name));
    if (bones.every(b => names.has(b))) found = o;
  });
  return found;
}

function restReader(rig) {
  const toLocal = new THREE.Matrix4().copy(rig.bindMatrix).invert();
  const indexOf = name => rig.skeleton.bones.findIndex(b => b.name === name);
  return {
    indexOf,
    pos: name => new THREE.Vector3().setFromMatrixPosition(
      new THREE.Matrix4().copy(rig.skeleton.boneInverses[indexOf(name)])
        .invert().premultiply(toLocal)),
  };
}

function finish(out, rig, material, name) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.idx, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.wgt, 4));
  if (out.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  if (out.cut) g.setAttribute('kimonoCut', new THREE.Float32BufferAttribute(out.cut, 2));
  g.setIndex(out.tri);
  smoothClothNormals(g, out.seams);
  g.computeBoundingSphere();

  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.name = name;
  mesh.position.copy(rig.position);
  mesh.quaternion.copy(rig.quaternion);
  mesh.scale.copy(rig.scale);
  mesh.bindMode = rig.bindMode;
  mesh.bind(rig.skeleton, rig.bindMatrix);
  mesh.bindMatrixInverse.copy(rig.bindMatrixInverse);
  mesh.castShadow = true;
  mesh.receiveShadow = rig.receiveShadow;
  mesh.frustumCulled = false;
  mesh.visible = false;
  rig.parent.add(mesh);
  return mesh;
}

function smoothClothNormals(geometry, seams) {
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const normal = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (const [a, b] of seams ?? []) {
    normal.fromBufferAttribute(normals, a).add(other.fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);
    normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  normals.needsUpdate = true;
}

function push(out, p, w, u, v) {
  out.pos.push(p.x, p.y, p.z);
  out.idx.push(w.idx[0], w.idx[1], w.idx[2], w.idx[3]);
  out.wgt.push(w.wgt[0], w.wgt[1], w.wgt[2], w.wgt[3]);
  out.uv.push(u, v);
}

/**
 * Closed tube with UVs and per-vertex weights. Seam sits on the back so the
 * floral wrap meets where the camera (third-person, behind) almost never looks.
 * `weights(u, cs, sn)` is sampled at every vertex — the skirt needs left/right
 * thigh splits that a ring-constant function cannot give.
 */
function loftShell({
  points, pathU, profile, rings, weights, radial = RADIAL,
  anterior0 = null, lateral = 1, warp = null,
  uvUScale = 1, uvVScale = 2.2, tile = null, capStart = false, capEnd = false,
}, out) {
  const path = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const segs = pathU.length - 1;
  const curveT = u => {
    let i = 0;
    while (i < segs - 1 && u > pathU[i + 1]) i++;
    const f = (u - pathU[i]) / (pathU[i + 1] - pathU[i] || 1);
    return (i + THREE.MathUtils.clamp(f, 0, 1)) / segs;
  };

  const base = out.pos.length / 3;
  const prof = new Array(4);
  const anterior = anterior0 ? anterior0.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const tangent = new THREE.Vector3(), side3 = new THREE.Vector3(), p = new THREE.Vector3();
  const u0 = rings[0], u1 = rings[rings.length - 1];

  // radial + 1 so the last column duplicates the first at u = 1 and the
  // floral does not stretch across a 1/radial gap at the seam.
  const cols = radial + 1;

  // Ring centres up front: V wants the arc length walked so far, and cutting
  // the cloth to metres wants the mean radius before the first vertex lands.
  const centres = rings.map(u => path.getPoint(curveT(u)));
  const arc = [0];
  for (let i = 1; i < centres.length; i++) {
    arc.push(arc[i - 1] + centres[i].distanceTo(centres[i - 1]));
  }
  // `tile` is the width of one texture repeat in metres. Sizing U and V off
  // it independently keeps a peony round; the old fixed repeats stretched one
  // tile over a whole panel's girth and smeared the floral into streaks.
  if (tile) {
    const r = profile.reduce(
      (s, row) => s + (row[1] + row[2] + row[3] + row[4]) / 4, 0) / profile.length;
    uvUScale = Math.max(1, Math.round((2 * Math.PI * r) / tile));
  }
  const firstCentre = centres[0], lastCentre = centres[centres.length - 1];

  out.seams ??= [];
  rings.forEach((u, ri) => {
    out.seams.push([base + ri * cols, base + ri * cols + radial]);
    const t = curveT(u);
    const c = centres[ri];
    path.getTangent(t, tangent).normalize();
    anterior.addScaledVector(tangent, -anterior.dot(tangent)).normalize();
    side3.crossVectors(anterior, tangent).normalize().multiplyScalar(lateral);

    const [lat, med, ant, post] = sampleProfile(profile, u, prof);
    const vUv = tile ? arc[ri] / tile : ((u - u0) / (u1 - u0 || 1)) * uvVScale;
    for (let j = 0; j < cols; j++) {
      // Start at the back (−Z) so the UV seam hides behind the body.
      const th = (j / radial) * Math.PI * 2 + Math.PI * 1.5;
      const cs = Math.cos(th), sn = Math.sin(th);
      const rl = cs >= 0 ? lat : med;
      const rv = sn >= 0 ? ant : post;
      p.copy(c)
        .addScaledVector(side3, rl * Math.sign(cs || 1) * Math.abs(cs))
        .addScaledVector(anterior, rv * Math.sign(sn || 1) * Math.abs(sn));
      if (warp) warp(u, cs, sn, p, side3, anterior, c);
      push(out, p, weights(u, cs, sn), (j / radial) * uvUScale, vUv);
      if (out.cut) out.cut.push(j / radial, u);
    }
  });

  const tri = lateral > 0
    ? (a, b, c) => out.tri.push(a, b, c)
    : (a, b, c) => out.tri.push(a, c, b);
  for (let r = 0; r < rings.length - 1; r++) {
    const a = base + r * cols, b = a + cols;
    for (let j = 0; j < radial; j++) {
      tri(a + j, a + j + 1, b + j);
      tri(a + j + 1, b + j + 1, b + j);
    }
  }

  if (capStart) {
    const cap = out.pos.length / 3;
    push(out, firstCentre, weights(u0, 0, 0), 0.5, 0);
    for (let j = 0; j < radial; j++) tri(cap, base + j + 1, base + j);
  }
  if (capEnd) {
    const cap = out.pos.length / 3;
    const last = base + (rings.length - 1) * cols;
    push(out, lastCentre, weights(u1, 0, 0), 0.5, 1);
    for (let j = 0; j < radial; j++) tri(cap, last + j, last + j + 1);
  }
}

// ---------------------------------------------------------------------------
// Textures. A canvas swatch is up immediately; the photographed silk / brocade
// replace it the moment they decode, so a missing file still dresses her.
// ---------------------------------------------------------------------------

function canvasTex(size, paint) {
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  paint(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function paintSilkFallback(ctx, n) {
  ctx.fillStyle = '#efe6d4';
  ctx.fillRect(0, 0, n, n);
  for (let i = 0; i < 18; i++) {
    const x = ((i * 137.5) % n), y = ((i * 97.3) % n);
    const r = 28 + (i % 5) * 8;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      ctx.fillStyle = i % 3 === 0 ? '#d4788a' : '#c45a6a';
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a9a6a';
      ctx.beginPath();
      ctx.ellipse(x + dx + r * 0.8, y + dy, r * 0.45, r * 0.22, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function paintBrocadeFallback(ctx, n) {
  ctx.fillStyle = '#c9b06a';
  ctx.fillRect(0, 0, n, n);
  ctx.strokeStyle = '#8b1e2d';
  ctx.lineWidth = 10;
  const step = n / 6;
  for (let i = -6; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + n, n);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * step, n);
    ctx.lineTo(i * step + n, 0);
    ctx.stroke();
  }
}

function loadTex(url, fallback) {
  const tex = fallback;
  new THREE.TextureLoader().load(url, loaded => {
    // The fallback may already be on the GPU at its own size; a new image of
    // another size must reallocate, or the upload overflows the old storage.
    tex.dispose();
    tex.image = loaded.image;
    tex.needsUpdate = true;
  });
  return tex;
}

function makeWeaveNormal() {
  const map = canvasTex(128, (ctx, size) => {
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const warp = Math.sin(x * Math.PI / 2);
        const weft = Math.cos(y * Math.PI / 2);
        image.data.set([128 + 17 * warp, 128 + 16 * weft, 252, 255], i);
      }
    }
    ctx.putImageData(image, 0, 0);
  });
  map.colorSpace = THREE.NoColorSpace;
  map.repeat.set(4, 4);
  return map;
}

function silkMaterial(map, weave, collar = false) {
  const material = new THREE.MeshStandardMaterial({
    map, color: 0xfff3e7, normalMap: weave, normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.61, side: THREE.DoubleSide,
  });
  // The lapels follow the robe's own triangles and weights, including at the
  // nape. No independently skinned decal or strip can peel away from the seam.
  material.onBeforeCompile = shader => {
    if (collar) {
      shader.vertexShader = 'attribute vec2 kimonoCut; varying vec2 vKimonoCut;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvKimonoCut = kimonoCut;');
      shader.fragmentShader = 'varying vec2 vKimonoCut;\n' + shader.fragmentShader;
    }
    const panels = collar ? `
      float height = vKimonoCut.y;
      float left = mix(0.294, 0.62, smoothstep(-0.02, 0.46, height));
      float a = abs(vKimonoCut.x - left);
      float b = abs(vKimonoCut.x - (1.0 - left));
      float leading = 1.0 - smoothstep(0.46, 0.51, height);
      float trailing = 1.0 - smoothstep(0.24, 0.28, height);
      float lapelWidth = mix(0.028, 0.006, smoothstep(0.24, 0.31, height));
      float nape = 1.0 - smoothstep(0.19, 0.30, min(vKimonoCut.x, 1.0 - vKimonoCut.x));
      float rim = nape * (1.0 - smoothstep(0.014, 0.025, height));
      float bound = max(rim, max((1.0 - smoothstep(lapelWidth + 0.004, lapelWidth + 0.009, a)) * leading,
                                 (1.0 - smoothstep(0.032, 0.037, b)) * trailing));
      float facing = max(nape * (1.0 - smoothstep(0.010, 0.016, height)),
                         max((1.0 - smoothstep(lapelWidth - 0.003, lapelWidth + 0.002, a)) * trailing,
                             (1.0 - smoothstep(0.025, 0.030, b)) * trailing));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.38, 0.108, 0.13), bound * 0.74);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.72, 0.60), facing * 0.82);
    ` : '';
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
      `#include <color_fragment>
      ${panels}
      if (!gl_FrontFacing) diffuseColor.rgb = vec3(${LINING.join(', ')});`);
  };
  material.customProgramCacheKey = () => collar ? 'kimono-crossed-collar' : 'kimono-lined-silk';
  return material;
}

function brocadeMaterial(weave) {
  return new THREE.MeshStandardMaterial({
    map: loadTex('./textures/kimono/brocade.jpg', canvasTex(512, paintBrocadeFallback)),
    normalMap: weave, normalScale: new THREE.Vector2(0.22, 0.22),
    color: 0xe9cf9f, roughness: 0.57, metalness: 0.10, side: THREE.DoubleSide,
  });
}

function solidMaterial(color, roughness) {
  return new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide });
}

// ---------------------------------------------------------------------------
// Garment pieces
// ---------------------------------------------------------------------------

// A kimono binds the chest flat, so the front runs almost straight from the
// collarbone to the obi. It also has to clear the bust outright: cut closer,
// the body pushed through the shell and the nagajuban showed as a white patch
// in the middle of the floral.
const ROBE_PROFILE = [
  // u,    lat,    med,    ant,    post
  // Spread from the neck to meet the sleeve caps over the shoulders.
  [0.00, 0.109, 0.109, 0.083, 0.091],
  [0.04, 0.151, 0.151, 0.103, 0.110],
  [0.10, 0.197, 0.197, 0.145, 0.124],
  [0.20, 0.211, 0.211, 0.170, 0.134],
  [0.38, 0.178, 0.178, 0.170, 0.130],
  [0.55, 0.168, 0.168, 0.160, 0.128],
  // Below the obi the robe is swallowed by the skirt, so it has to stay
  // inside it — the old flare pushed the floral out through the skirt wall.
  [0.74, 0.168, 0.168, 0.132, 0.134],
  [1.00, 0.158, 0.158, 0.126, 0.128],
];

// The standing wrap falls in a nearly straight column below the obi.
const SKIRT_PROFILE = [
  [0.00, 0.192, 0.192, 0.194, 0.188],
  [0.18, 0.252, 0.252, 0.256, 0.256],
  [0.42, 0.258, 0.258, 0.260, 0.260],
  [0.68, 0.274, 0.274, 0.274, 0.298],
  [1.00, 0.304, 0.304, 0.304, 0.355],
];

// The whole sleeve, and the only piece on the arm. A furisode's hanging panel
// was once its own loft ridden on the spine, but the spine does not swing and
// the arm does: the moment she ran, the two came apart and she had a sleeve on
// each arm and a second pair hanging off her ribs. One tube bound to the arm
// can never do that.
//
// It reads as furisode by widening all the way down instead of hanging: with
// the arm at her side, a cone opening toward the wrist puts the bell of cloth
// exactly where the drape of a furisode falls.
const SLEEVE_PROFILE = [
  // Runs inboard of the shoulder joint to cap it. The robe leaves the neck as
  // a narrow ring, so nothing else covers the top of the deltoid, and cut at
  // the joint this let the nagajuban surface as a white epaulette.
  [-0.28, 0.053, 0.053, 0.057, 0.060],
  [-0.13, 0.077, 0.065, 0.074, 0.080],
  [0.00, 0.093, 0.079, 0.087, 0.098],
  [0.50, 0.128, 0.110, 0.118, 0.132],
  [1.00, 0.152, 0.130, 0.140, 0.158],
  [1.55, 0.178, 0.150, 0.162, 0.186],
  [1.92, 0.186, 0.156, 0.170, 0.194],
  // Drawn in at the wrist. Left open at full sleeve width, the cuff was a hoop
  // we looked straight down, and its red lining read as a plate on her hip.
  [2.00, 0.129, 0.112, 0.116, 0.141],
  [2.08, 0.088, 0.074, 0.078, 0.090],
];

// Drop the fabric at the front of the neck and blend into the upper chest.
// The collar edging follows this contour instead of forming a flat oval.
function necklineWarp(u, cs, sn, p) {
  const front = Math.max(0, sn);
  const notch = Math.max(0, 1 - Math.abs(cs) * 1.7);
  const blend = 1 - THREE.MathUtils.smoothstep(u, 0, 0.24);
  p.y -= blend * front * (0.008 + 0.033 * notch);
  p.z -= blend * front * 0.012;
}

function buildRobe(root, material) {
  const bones = ['neck_01', 'spine_03', 'spine_02', 'spine_01', 'pelvis', 'thigh_l', 'thigh_r'];
  const rig = findRig(root, bones);
  if (!rig) return null;
  const { indexOf, pos } = restReader(rig);
  const neck = pos('neck_01'), s3 = pos('spine_03'), s2 = pos('spine_02');
  const s1 = pos('spine_01'), pelvis = pos('pelvis');
  const hem = pelvis.clone();
  hem.y -= 0.30;
  const b = {
    neck: indexOf('neck_01'), s3: indexOf('spine_03'), s2: indexOf('spine_02'),
    s1: indexOf('spine_01'), pelvis: indexOf('pelvis'),
    tl: indexOf('thigh_l'), tr: indexOf('thigh_r'),
  };
  const ss = THREE.MathUtils.smoothstep;
  const weights = (u, cs) => {
    const left = ss(cs, -0.35, 0.35);
    return mixBones([
      [b.neck, 1 - ss(u, 0.00, 0.16)],
      [b.s3, ss(u, 0.00, 0.12) * (1 - ss(u, 0.18, 0.36))],
      [b.s2, ss(u, 0.18, 0.34) * (1 - ss(u, 0.40, 0.56))],
      [b.s1, ss(u, 0.40, 0.54) * (1 - ss(u, 0.58, 0.74))],
      [b.pelvis, ss(u, 0.56, 0.72) * (1 - ss(u, 0.82, 1.00) * 0.45)],
      [b.tl, ss(u, 0.78, 0.96) * left],
      [b.tr, ss(u, 0.78, 0.96) * (1 - left)],
    ]);
  };
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [], cut: [] };
  loftShell({
    points: [neck.clone().setY(neck.y - 0.03), s3, s2, s1, pelvis, hem],
    pathU: [0, 0.16, 0.34, 0.54, 0.72, 1],
    profile: ROBE_PROFILE,
    rings: ringParams(0, 1, u => u < 0.24 ? 0.019 : 0.05), radial: 48,
    weights, warp: necklineWarp, tile: TILE,
  }, out);
  return finish(out, rig, material, 'Wardrobe_KimonoRobe');
}

function skirtFolds(u, cs, sn, point) {
  const angle = Math.atan2(sn, cs);
  const amplitude = THREE.MathUtils.smoothstep(u, 0.13, 0.60);
  const fold = (Math.cos(5 * angle + 0.5) * 0.008 + Math.cos(9 * angle - u) * 0.004) * amplitude;
  point.x += cs * fold;
  point.z += sn * fold;
}

function turnHem(point, centerX, centerZ) {
  point.x = THREE.MathUtils.lerp(point.x, centerX, 0.045);
  point.z = THREE.MathUtils.lerp(point.z, centerZ, 0.045);
  point.y += 0.024;
  return point;
}

function buildSkirt(root, material) {
  const rig = findRig(root, ['pelvis', 'spine_01', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r']);
  if (!rig) return null;
  const { indexOf, pos } = restReader(rig);
  const pelvis = pos('pelvis');
  const waist = pelvis.clone().add(new THREE.Vector3(0, 0.11, 0));
  const hip = pelvis.clone().add(new THREE.Vector3(0, -0.12, 0));
  const knee = new THREE.Vector3(pelvis.x, 0.50, pelvis.z);
  const shin = new THREE.Vector3(pelvis.x, 0.27, pelvis.z);
  const hem = new THREE.Vector3(pelvis.x, 0.123, pelvis.z);
  const pelvisIndex = indexOf('pelvis');
  const spine = indexOf('spine_01');
  const weights = u => mixBones([
    [spine, (1 - THREE.MathUtils.smoothstep(u, 0, 0.19)) * 0.28],
    [pelvisIndex, 1],
  ]);
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [] };
  const rings = ringParams(0, 1, () => 0.035);
  loftShell({
    points: [waist, hip, knee, shin, hem],
    pathU: [0, 0.22, 0.52, 0.76, 1],
    profile: SKIRT_PROFILE, rings,
    weights, tile: TILE, warp: skirtFolds,
  }, out);
  // Turn the fabric inward at the hem, leaving the center open for the shoes.
  const outer = (rings.length - 1) * (RADIAL + 1);
  const inner = outer + RADIAL + 1;
  const point = new THREE.Vector3();
  const hemWeight = weights(1);
  for (let col = 0; col <= RADIAL; col++) {
    const vertex = outer + col;
    point.fromArray(out.pos, vertex * 3);
    push(out, turnHem(point, hem.x, hem.z), hemWeight, out.uv[vertex * 2], out.uv[vertex * 2 + 1]);
    if (col > 0) out.tri.push(vertex - 1, vertex, inner + col - 1, vertex, inner + col, inner + col - 1);
  }
  out.seams.push([inner, inner + RADIAL]);
  const skirt = finish(out, rig, material, 'Wardrobe_KimonoSkirt');
  skirtDrapes.set(skirt, {
    pelvis, pelvisIndex, waist, rings, outer, inner, seams: out.seams,
    base: skirt.geometry.attributes.position.array.slice(),
    pelvisRestToMesh: skirt.bindMatrix.clone().invert().multiply(skirt.skeleton.boneInverses[pelvisIndex].clone().invert()),
    posedToRest: new THREE.Matrix4(), scratch: new THREE.Vector3(), landmarks: new Float32Array(7),
    last: new Float32Array(7).fill(Infinity), posture: null,
  });
  return skirt;
}

export function updateKimonoDrape(skirt, posture, floorY, bones) {
  const drape = skirtDrapes.get(skirt);
  if (!drape) return;
  const fold = (posture === 'sit' || posture === 'kneel') && Number.isFinite(floorY);
  if (!fold && drape.posture === null) return;
  const positions = skirt.geometry.attributes.position;

  if (!fold) {
    positions.array.set(drape.base);
    drape.posture = null;
  } else {
    const { pelvisIndex, posedToRest, scratch, landmarks, last } = drape;
    const pelvisBone = skirt.skeleton.bones[pelvisIndex];
    pelvisBone.updateWorldMatrix(true, false);
    // Convert posed world landmarks into the coordinate space in which the
    // lower cloth is bound to the pelvis.
    posedToRest.copy(pelvisBone.matrixWorld).invert().premultiply(drape.pelvisRestToMesh);
    const locate = bone => bone.getWorldPosition(scratch).applyMatrix4(posedToRest);
    const kneeL = locate(bones.calf_l);
    landmarks[0] = kneeL.y;
    landmarks[1] = kneeL.z;
    landmarks[2] = Math.abs(kneeL.x - drape.pelvis.x);
    const kneeR = locate(bones.calf_r);
    landmarks[0] = (landmarks[0] + kneeR.y) / 2;
    landmarks[1] = Math.max(landmarks[1], kneeR.z);
    landmarks[2] = Math.max(landmarks[2], Math.abs(kneeR.x - drape.pelvis.x));
    const footL = locate(bones.foot_l);
    landmarks[3] = footL.z;
    landmarks[6] = Math.abs(footL.x - drape.pelvis.x);
    const footR = locate(bones.foot_r);
    landmarks[4] = footR.z;
    landmarks[6] = Math.max(landmarks[6], Math.abs(footR.x - drape.pelvis.x));
    landmarks[5] = scratch.setFromMatrixPosition(pelvisBone.matrixWorld).setY(floorY).applyMatrix4(posedToRest).y;
    if (drape.posture === posture && landmarks.every((value, i) => Math.abs(value - last[i]) < 0.001)) return;
    last.set(landmarks);
    drape.posture = posture;

    const [kneeY, kneeZ, kneeWidth, leftFootZ, rightFootZ, floor, footWidth] = landmarks;
    const sitting = posture === 'sit';
    const waist = drape.waist.y;
    const hem = Math.min(waist - 0.22, floor + (sitting ? 0.083 : 0.028));
    const atKnee = THREE.MathUtils.clamp((waist - kneeY) / (waist - hem), 0.26, 0.70);
    const smooth = THREE.MathUtils.smoothstep;
    const mix = THREE.MathUtils.lerp;
    const frontKnee = kneeZ + 0.16;
    const rearHip = drape.pelvis.z - 0.235;
    const frontHem = sitting ? Math.max(leftFootZ, rightFootZ) + 0.17 : frontKnee - 0.025;
    const rearHem = Math.min(leftFootZ, rightFootZ) - (sitting ? 0.17 : 0.25);
    for (const [row, u] of drape.rings.entries()) {
      const kneeEase = smooth(u, 0.015, atKnee);
      const hemEase = smooth(u, atKnee, 1);
      const rear = mix(mix(drape.pelvis.z - 0.19, rearHip, kneeEase), rearHem, hemEase);
      const front = mix(mix(drape.pelvis.z + 0.195, frontKnee, kneeEase), frontHem, hemEase);
      const halfWidth = mix(mix(0.192, kneeWidth + 0.115, kneeEase),
        Math.max(0.22, footWidth + 0.095), hemEase);
      const centerZ = (front + rear) / 2;
      for (let col = 0; col <= RADIAL; col++) {
        const theta = col / RADIAL * 2 * Math.PI + 1.5 * Math.PI;
        const cs = Math.cos(theta), sn = Math.sin(theta);
        const i = row * (RADIAL + 1) + col;
        scratch.set(
          drape.pelvis.x + halfWidth * Math.sign(cs) * Math.abs(cs) ** 0.83,
          mix(waist, hem, u),
          centerZ + (front - rear) * 0.5 * Math.sign(sn) * Math.abs(sn) ** 0.83);
        skirtFolds(u, cs, sn, scratch);
        const blend = smooth(u, 0.015, 0.16);
        positions.setXYZ(i,
          mix(drape.base[i * 3], scratch.x, blend),
          mix(drape.base[i * 3 + 1], scratch.y, blend),
          mix(drape.base[i * 3 + 2], scratch.z, blend));
      }
    }
    const centerZ = (frontHem + rearHem) / 2;
    for (let col = 0; col <= RADIAL; col++) {
      scratch.fromBufferAttribute(positions, drape.outer + col);
      turnHem(scratch, drape.pelvis.x, centerZ);
      positions.setXYZ(drape.inner + col, scratch.x, scratch.y, scratch.z);
    }
  }

  positions.needsUpdate = true;
  smoothClothNormals(skirt.geometry, drape.seams);
}

function buildSleeves(root, material) {
  const names = [];
  for (const s of ['l', 'r']) {
    names.push(`clavicle_${s}`, `upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`);
  }
  const rig = findRig(root, names);
  if (!rig) return null;
  const { indexOf, pos } = restReader(rig);
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [] };
  const ss = THREE.MathUtils.smoothstep;

  for (const side of ['l', 'r']) {
    const shoulder = pos(`upperarm_${side}`);
    const elbow = pos(`lowerarm_${side}`);
    const wrist = pos(`hand_${side}`);
    const upper = shoulder.distanceTo(elbow);
    const outward = wrist.clone().sub(elbow).normalize();
    const inward = shoulder.clone().sub(elbow).normalize();
    const bone = {
      clav: indexOf(`clavicle_${side}`),
      up: indexOf(`upperarm_${side}`),
      low: indexOf(`lowerarm_${side}`),
      hand: indexOf(`hand_${side}`),
    };
    const weights = u => mixBones([
      [bone.clav, 0.40 * (1 - ss(u, -0.08, 0.12))],
      [bone.up, ss(u, -0.08, 0.10) * (1 - ss(u, 0.80, 1.18))],
      [bone.low, ss(u, 0.80, 1.18) * (1 - ss(u, 1.82, 2.04))],
      [bone.hand, ss(u, 1.82, 2.04)],
    ]);
    loftShell({
      points: [
        shoulder.clone().addScaledVector(inward, 0.28 * upper),
        shoulder,
        elbow,
        wrist,
        wrist.clone().addScaledVector(outward, 0.05),
      ],
      pathU: [-0.28, 0, 1, 2, 2.08],
      profile: SLEEVE_PROFILE,
      rings: ringParams(-0.28, 2.08, u => u < 0.2 ? 0.035 : 0.08),
      weights, radial: SLEEVE_RADIAL, tile: TILE, capStart: true,
      lateral: Math.sign(shoulder.x) || 1,
    }, out);
  }
  return finish(out, rig, material, 'Wardrobe_KimonoSleeves');
}

function obiWeights(indexOf) {
  const pelvis = indexOf('pelvis'), spine = indexOf('spine_01');
  return y => {
    const higher = THREE.MathUtils.smoothstep(y, 1.01, 1.20);
    return mixBones([[pelvis, 1 - higher], [spine, higher]]);
  };
}

function buildBand(root, material, { y0, y1, radius, name, uvU = 2.4, uvV = 0.45, tile = null }) {
  const bones = ['pelvis', 'spine_01'];
  const rig = findRig(root, bones);
  if (!rig) return null;
  const { indexOf, pos } = restReader(rig);
  const pelvis = pos('pelvis');
  const mid = (y0 + y1) * 0.5;
  const top = new THREE.Vector3(pelvis.x, y1, pelvis.z);
  const cen = new THREE.Vector3(pelvis.x, mid, pelvis.z);
  const bot = new THREE.Vector3(pelvis.x, y0, pelvis.z);
  const profile = [
    [0, radius * 0.98, radius * 0.98, radius * 0.92, radius * 0.94],
    [0.5, radius, radius, radius * 0.94, radius * 0.96],
    [1, radius * 0.98, radius * 0.98, radius * 0.92, radius * 0.94],
  ];
  const bandWeights = obiWeights(indexOf);
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [] };
  loftShell({
    points: [top, cen, bot],
    pathU: [0, 0.5, 1],
    profile,
    rings: ringParams(0, 1, () => 0.12),
    weights: u => bandWeights(THREE.MathUtils.lerp(y1, y0, u)), uvUScale: uvU, uvVScale: uvV, tile,
  }, out);
  return finish(out, rig, material, name);
}

function buildBow(root, material) {
  const rig = findRig(root, ['pelvis', 'spine_01']);
  if (!rig) return null;
  const { indexOf, pos } = restReader(rig);
  const origin = pos('pelvis');
  const weight = obiWeights(indexOf)(origin.y + 0.11);
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [] };
  const point = (x, y, z) => origin.clone().add(new THREE.Vector3(x, y, z));
  const fold = (points, width, depth) => loftShell({
    points, pathU: [0, 0.45, 1],
    profile: [
      [0, width * 0.32, width * 0.32, depth * 0.45, depth * 0.45],
      [0.38, width, width, depth, depth],
      [0.63, width * 0.91, width * 0.91, depth, depth],
      [1, width * 0.48, width * 0.48, depth * 0.60, depth * 0.60],
    ],
    rings: ringParams(0, 1, () => 0.075), radial: 18, weights: () => weight, tile: 0.30,
    capStart: true, capEnd: true,
  }, out);
  for (const side of [-1, 1]) {
    fold([
      point(0.157 * side, 0.115, -0.23),
      point(0.105 * side, 0.125, -0.253),
      point(0.008 * side, 0.086, -0.218),
    ], 0.071, 0.048);
  }
  fold([point(0, 0.191, -0.252), point(0, 0.106, -0.279), point(0, 0.027, -0.251)], 0.041, 0.041);
  return finish(out, rig, material, 'Wardrobe_KimonoBow');
}

function buildZori(root, weave) {
  const feet = ['l', 'r'];
  const rig = findRig(root, feet.flatMap(side => [`foot_${side}`, `ball_${side}`]));
  if (!rig) return null;
  const { pos, indexOf } = restReader(rig);
  const out = { pos: [], tri: [], idx: [], wgt: [], uv: [] };
  const groups = [];
  const up = new THREE.Vector3(0, 1, 0);
  const lasts = feet.map(side => {
    const ankle = pos(`foot_${side}`), ball = pos(`ball_${side}`);
    const forward = ball.clone().sub(ankle).setY(0);
    const length = forward.length() / 0.47;
    forward.normalize();
    const across = new THREE.Vector3().crossVectors(up, forward).normalize()
      .multiplyScalar(Math.sign(ankle.x));
    const at = (u, w, y) => ankle.clone().addScaledVector(forward, (u - 0.25) * length)
      .addScaledVector(across, w * length).setY(y);
    const footBone = indexOf(`foot_${side}`), ballBone = indexOf(`ball_${side}`);
    const weights = u => {
      const bend = THREE.MathUtils.smoothstep(u, 0.54, 0.83);
      return { idx: [footBone, ballBone, 0, 0], wgt: [1 - bend, bend, 0, 0] };
    };
    return { at, ankle, forward, weights, length };
  });

  // One skinned pair with three fabrics. The sole, socks and straps all
  // follow the same ankle-to-ball bend, so they stay together on push-off.
  const part = (material, build) => {
    const start = out.tri.length;
    for (const last of lasts) {
      const { at, weights, length } = last;
      const shell = (points, profile, fraction, reference = up) => {
        loftShell({
          points, pathU: points.length === 2 ? [0, 1] : [0, 0.5, 1],
          profile: profile.map(([u, w, h]) => [u, w * length, w * length, h * length, h * length]),
          weights: u => weights(fraction(u)), radial: 18, tile: 0.13,
          rings: ringParams(0, 1, () => 0.083), anterior0: reference,
          capStart: true, capEnd: true,
        }, out);
      };
      build(last, shell);
    }
    groups.push([start, out.tri.length - start, material]);
  };

  part(0, ({ at }, shell) => {
    const y = 0.018;
    shell([at(0, 0, y + 0.005), at(0.52, 0, y), at(1.05, 0, y + 0.005)],
      [[0, 0.12, 0.045], [0.17, 0.16, 0.058], [0.5, 0.175, 0.052],
        [0.75, 0.214, 0.048], [0.91, 0.198, 0.043], [1, 0.106, 0.038]],
      u => u * 1.05);
  });
  part(1, ({ at, ankle, forward }, shell) => {
    shell([at(0.10, 0, .048), at(0.47, 0, .054), at(0.86, 0, .042)],
      [[0, .086, .070], [.28, .131, .106], [.58, .160, .093], [1, .147, .054]],
      u => .10 + .76 * u);
    // The inward toe has its own cloth lobe, with a notch at the tip for the thong.
    for (const [offset, width, end] of [[-.105, .062, 1.00], [.065, .093, .964]]) {
      shell([at(.74, offset * .66, .044), at(.86, offset, .043), at(end, offset, .039)],
        [[0, width * .7, .049], [.61, width, .054], [1, width * .51, .033]],
        u => .74 + (end - .74) * u);
    }
    shell([at(.28, 0, .046), at(.25, 0, ankle.y), at(.25, 0, ankle.y + .048)],
      [[0, .108, .092], [.43, .143, .133], [1, .128, .123]], () => .25, forward);
  });
  part(2, ({ at, forward }, shell) => {
    const toe = at(.872, -.048, .058);
    for (const side of [-1, 1]) {
      shell([at(.47, side * .164, .030), at(.66, side * .093, .082), toe],
        [[0, .025, .019], [.6, .039, .026], [1, .024, .018]],
        u => .47 + .402 * u, forward);
    }
    shell([at(.872, -.048, .024), toe],
      [[0, .020, .018], [1, .021, .019]], () => .872, forward);
  });
  const mats = [
    new THREE.MeshStandardMaterial({ color: 0xa97747, roughness: .82, normalMap: weave }),
    new THREE.MeshStandardMaterial({ color: 0xede2cb, roughness: .89, normalMap: weave }),
    new THREE.MeshStandardMaterial({ color: 0x81394b, roughness: .67, normalMap: weave }),
  ];
  for (const mat of mats) mat.normalScale.set(.27, .27);
  const pair = finish(out, rig, mats, 'Wardrobe_KimonoZori');
  for (const group of groups) pair.geometry.addGroup(...group);
  return pair;
}

export function buildKimono(root) {
  const weave = makeWeaveNormal();
  const print = loadTex('./textures/kimono/silk.jpg', canvasTex(512, paintSilkFallback));
  const silk = silkMaterial(print, weave);
  const brocade = brocadeMaterial(weave);
  const pink = solidMaterial(0xc6918e, 0.62);
  const cord = solidMaterial(0x812d41, 0.65);

  const parts = [];
  const robe = buildRobe(root, silkMaterial(print, weave, true));
  const skirt = buildSkirt(root, silk);
  const zori = buildZori(root, weave);
  const sleeves = buildSleeves(root, silk);
  // A formal obi is a hand's span of brocade carried high, from the waist to
  // just under the bust — the narrow belt it used to be read as a bathrobe tie.
  const obi = buildBand(root, brocade, {
    y0: 0.985, y1: 1.212, radius: 0.222, name: 'Wardrobe_KimonoObi', tile: 0.30,
  });
  const obiage = buildBand(root, pink, {
    y0: 1.201, y1: 1.234, radius: 0.217, name: 'Wardrobe_KimonoObiage',
    uvU: 1, uvV: 0.2,
  });
  // Obijime: the cord tied across the obi that holds the whole knot shut.
  const obijime = buildBand(root, cord, {
    y0: 1.088, y1: 1.117, radius: 0.228, name: 'Wardrobe_KimonoObijime',
    uvU: 1, uvV: 0.2,
  });
  const bow = buildBow(root, brocade);
  for (const m of [robe, skirt, sleeves, obi, obiage, obijime, bow, zori]) {
    if (m) parts.push(m);
  }
  return parts;
}

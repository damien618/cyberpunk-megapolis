import { interiorView, room as viewRoom } from './src/rendering/InteriorView.js';
import { createWorldView, initWorldQuality } from './src/rendering/WorldView.js';
import * as THREE from 'three';
import { AssetManager } from './src/loaders/AssetManager.js';
import {
  acquireWorldRenderer,
  registerWorldLifecycle,
  navigateToWorld,
  copyCompressedTextureProps,
} from './src/scene/WorldLifecycleAdapter.js';
import { mergeStaticAssembly } from './src/batching/StaticAssemblyMerger.js';
import { CSMLightingManager } from './src/rendering/CSMLightingManager.js';
import { PostProcessingPipeline } from './src/rendering/PostProcessingPipeline.js';
import { upgradeToPhysicalGlass, calibrateHDRNeon } from './src/rendering/PBRMaterialCalibrator.js';
import { buildMonetGallery } from './cruiseMonetGallery.js?v=20261004-shared-floor';
import { buildCruiseOpera } from './cruiseOpera.js?v=20260918-opera-stage-stairs';
import { createKabukiShow, CUES as KABUKI_CUES } from './cruiseKabuki.js?v=20260917-kabuki';
import { grandStairLayout, treadHalf, buildGrandStair } from './cruiseGrandStair.js?v=20261004-aft-grand-stair';
import { buildVerneMuseum } from './cruiseMuseum.js?v=20260908-signs7';
import { Player } from './player.js?v=20260919-priority-animations';
import { harmoniseHair } from './hair.js?v=11';
import { Input } from './input.js';
import { Controller } from './controller.js?v=10';
import { CameraRig } from './cameraRig.js?v=7';
import { buildCityBoxes, segmentAABB } from './cityBoxes.js?v=7';
import { loadGuestRig, makeVisitor, rootBoneOf, customRig, armReach } from './crowd.js?v=68';
import { buildDesertedIsland, createMarineFauna, updateMarineLife } from './marineLife.js?v=4-cetacean-heading';
import { createBandInstruments, PIANO_HANDS, DRUM_HITS } from './cruiseBand.js?v=6';

// Per-visit state must be collectible when the world is released.
export async function createWorld() {
console.log('[cruise] starting module evaluation');

// ---------------------------------------------------------------------------
// Croisière de luxe — the ship you board from the ticket office at the end of
// Ocean Front Walk (see the CRUISE_* block in main-BEACH.js).
//
// The beach is BANDS and the villa is a PLAN; a ship is a STACK, and the whole
// map is read by going UP:
//
//   hull / waterline  →  promenade deck (open, wraps the house)
//                     →  lower accommodation deck, stairs from the atrium
//                     →  the house: casino · atrium · gallery · ballroom
//                     →  pool deck (open, on the roof of the house)
//
// Three things are load-bearing:
//
// 1. THE SHIP DOES NOT MOVE. Everything the player stands on is a static
//    InstancedMesh under `world`, because that is what cityBoxes.js turns into
//    the collision world and what groundFn rays. A ship that pitched and rolled
//    would have to move its own floor every frame, and the controller — shared
//    with five other maps — has no contract for a moving floor. The sense of
//    being underway comes from the SEA instead: normals scrolling astern, a
//    bow wave, and a wake fanning out behind. Nothing the player touches moves.
//
// 2. THERE IS NO TERRAIN. groundFn on every other map falls back to an analytic
//    height when no geometry is hit; here a miss means you are over open water,
//    so it returns null and you fall. The railings are real colliding boxes and
//    are what actually keep you aboard; the fall is the backstop, and the
//    animate loop rescues anyone who finds a way past them.
//
// 3. THE WAY OUT IS THE BED. There is no travel car and no gangway you can walk
//    down — the ship is at sea. Cabin 214's bed carries a three-answer prompt,
//    and one of those answers is the only line in this file that leaves the map.
// ---------------------------------------------------------------------------

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const hudMode = document.getElementById('mode');
const hudSpeed = document.getElementById('speed');
const hudHeight = document.getElementById('height');
const furniturePrompt = document.getElementById('furniturePrompt');
const cabinPromptGroup = document.getElementById('cabinPromptGroup');
const cabinBeachPrompt = document.getElementById('cabinBeachPrompt');
const cabinDayPrompt = document.getElementById('cabinDayPrompt');
const cabinNightPrompt = document.getElementById('cabinNightPrompt');
const operaPromptGroup = document.getElementById('operaPromptGroup');
const operaYesPrompt = document.getElementById('operaYesPrompt');
const operaNoPrompt = document.getElementById('operaNoPrompt');
const slotPromptGroup = document.getElementById('slotPromptGroup');
const slotYesPrompt = document.getElementById('slotYesPrompt');
const slotNoPrompt = document.getElementById('slotNoPrompt');
const islandPromptGroup = document.getElementById('islandPromptGroup');
const islandYesPrompt = document.getElementById('islandYesPrompt');
const islandNoPrompt = document.getElementById('islandNoPrompt');
const slotGameOverlay = document.getElementById('slotGameOverlay');
const slotCabinet = document.getElementById('slotCabinet');
const slotStatus = document.getElementById('slotStatus');
const slotReplayGroup = document.getElementById('slotReplayGroup');
const slotReplayYes = document.getElementById('slotReplayYes');
const slotReplayNo = document.getElementById('slotReplayNo');
const slotReels = [0, 1, 2].map(i => document.getElementById(`slotReel${i}`));

// Log depth writes gl_FragDepth in every shader, which turns early-Z off: every
// hidden fragment behind the house walls got the full 17-light physical shade.
// Measured on an M3, 1280×800: 6–7 fps with it, 25–29 without. (three r169's
// reverseDepthBuffer would keep more far precision, but its shadow pass
// breaks: the sun stops casting.) ?logdepth brings the old buffer back if
// distant flicker ever shows.
const cruiseExtraDisposables = [];
const cruiseMixers = [];
const loadedCruiseTemplates = [];
let worldDisposed = false;

const PERF = new URLSearchParams(location.search);
const renderer = acquireWorldRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: PERF.has('logdepth'),
});
const quality = initWorldQuality(renderer);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
AssetManager.initAssetLoaders(renderer);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbcd6e6);
scene.fog = new THREE.Fog(0xbcd6e6, 260, 1700);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.25, 6000);
camera.position.set(0, 14, 40);

const world = new THREE.Group();
scene.add(world);

// ---------------------------------------------------------------------------
// Sun. Driven across 4 cascades by CSMLightingManager, synced with cruiseTime.
// ---------------------------------------------------------------------------
const SUN_DIST = 220;
const SHADOW_HALF = 54;
const sun = new THREE.DirectionalLight(0xfff4e2, 0);
sun.castShadow = false;
sun.visible = false;
scene.add(sun);
sun.target.position.set(0, 0, 0);
scene.add(sun.target);

const sunDir = new THREE.Vector3(-70, 140, 60).normalize();
const _csmLightDir = sunDir.clone().negate();
const csm = new CSMLightingManager(scene, camera, {
  cascades: 4,
  maxFar: 320,
  shadowMapSize: 1024,
  shadowBias: -0.00025,
  normalBias: 0.055,
  lightDirection: _csmLightDir,
  lightIntensity: 2.5,
  lightColor: 0xfff4e2,
  lightMargin: 150,
});
function updateSunShadow(_focus) {
  // Handled per-frame by csm.update() across 4 cascades.
}

const moon = new THREE.DirectionalLight(0x9fc4f2, 0);
moon.position.set(80, 150, -100);
moon.target.position.set(0, 0, 0);
moon.visible = false;
scene.add(moon);
scene.add(moon.target);

const hemi = new THREE.HemisphereLight(0xdcecff, 0x25506e, 0.9);
scene.add(hemi);

// ---------------------------------------------------------------------------
// Sky dome. Same shader as the beach: a gradient with one glow lobe pointed at
// whichever luminary is up. At sea it does more work than anywhere else — half
// of every shot is sky, and the other half is sky reflected.
// ---------------------------------------------------------------------------
const skyUniforms = {
  uHorizon: { value: new THREE.Color(0xdfeaf2) },
  uZenith: { value: new THREE.Color(0x4a83cc) },
  uGlow: { value: new THREE.Color(0xffeccc) },
  uGlowDir: { value: sunDir.clone() },
  uGlowStrength: { value: 0.5 },
  uGlowTightness: { value: 10.0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(3000, 32, 18),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize( position );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: `
      uniform vec3 uHorizon, uZenith, uGlow, uGlowDir;
      uniform float uGlowStrength, uGlowTightness;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize( vDir );
        float h = clamp( d.y * 0.5 + 0.5, 0.0, 1.0 );
        vec3 col = mix( uHorizon, uZenith, pow( smoothstep( 0.5, 1.0, h ), 0.8 ) );
        float g = pow( max( dot( d, normalize( uGlowDir ) ), 0.0 ), uGlowTightness );
        col += uGlow * g * uGlowStrength;
        gl_FragColor = vec4( col, 1.0 );
      }`,
  })
);
skyDome.frustumCulled = false;
skyDome.renderOrder = -1;
scene.add(skyDome);

// Stars, for the night state. One Points cloud on the dome, hidden by day.
const stars = (() => {
  const N = 900;
  const pos = new Float32Array(N * 3);
  let s = 7654321 >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < N; i++) {
    // Upper hemisphere only — stars under the horizon are stars in the sea.
    const u = r() * 2 - 1, th = r() * Math.PI * 2;
    const y = Math.abs(u) * 0.92 + 0.06;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    pos.set([Math.cos(th) * rad * 2600, y * 2600, Math.sin(th) * rad * 2600], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({
    color: 0xf2f6ff, size: 7, sizeAttenuation: true, fog: false,
    transparent: true, opacity: 0.9, depthWrite: false,
  }));
  p.frustumCulled = false;
  p.renderOrder = -1;
  p.visible = false;
  scene.add(p);
  return p;
})();

const maxAniso = renderer.capabilities.getMaxAnisotropy();
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
cruiseExtraDisposables.push(pmrem);

AssetManager.loadCompressedTexture(renderer, './data/env_equirect.png', {
  colorSpace: THREE.SRGBColorSpace,
}).then(t => {
  if (worldDisposed) return;
  t.mapping = THREE.EquirectangularReflectionMapping;
  const envRT = pmrem.fromEquirectangular(t);
  cruiseExtraDisposables.push(envRT);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;
  if (!t.userData?.persistent) t.dispose();
}).catch(err => {
  console.warn('[cruise] env_equirect load error:', err);
});

// One download, one decode and one GPU upload per file: a second request for
// the same URL (the promenade teak and the atrium parquet are the same wood)
// gets a clone sharing the image Source, with its own repeat.
const sharedLoads = new Map();
function applyLoadedToTarget(target, loaded) {
  const desiredCS = target.colorSpace;
  copyCompressedTextureProps(target, loaded);
  if (!loaded.isCompressedTexture && loaded.source) target.source = loaded.source;
  if (desiredCS) target.colorSpace = desiredCS;
  target.needsUpdate = true;
}
function loadShared(url) {
  let entry = sharedLoads.get(url);
  if (!entry) {
    const t = new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    cruiseExtraDisposables.push(t);
    entry = { base: t, clones: [], loaded: null };
    sharedLoads.set(url, entry);

    AssetManager.loadCompressedTexture(renderer, url, {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    }).then(loaded => {
      if (!loaded || worldDisposed) return;
      entry.loaded = loaded;
      applyLoadedToTarget(t, loaded);
      for (const c of entry.clones) applyLoadedToTarget(c, loaded);
    }).catch(err => {
      console.warn(`[cruise] loadCompressedTexture failed for ${url}:`, err);
    });
    return entry.base;
  }
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  cruiseExtraDisposables.push(t);
  entry.clones.push(t);
  if (entry.loaded) applyLoadedToTarget(t, entry.loaded);
  return t;
}
function tex(url, rx = 1, ry = 1) {
  const t = loadShared(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}
function ntex(url, rx = 1, ry = 1) {
  const t = loadShared(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = maxAniso;
  return t;
}
function withUV2(geometry) {
  if (!geometry.getAttribute('uv2') && geometry.getAttribute('uv')) {
    const uv = geometry.getAttribute('uv');
    geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
  }
  return geometry;
}

// ---------------------------------------------------------------------------
// Character materials. Same treatment the beach gives them, minus the beach:
// aboard ship she is dressed, so the clothing keeps its maps and only the
// packed metallic/smoothness is thrown away (it calls bare skin a metal, and
// under a low sun over water that renders the avatar as a black mirror).
// ---------------------------------------------------------------------------
const CHAR_MATS = await fetch('./chars/data/materials.json').then(r => r.json()).catch(() => ({}));
const charTexCache = {};
const charTexFile = file => file.replace(/\.(tga|psd|tif|png)$/i, '.webp');
function charTexture(file, srgb = true) {
  const key = charTexFile(file) + (srgb ? '' : '#lin');
  if (!charTexCache[key]) {
    const relPath = './chars/textures/' + encodeURIComponent(charTexFile(file));
    const t = new THREE.Texture();
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    cruiseExtraDisposables.push(t);
    AssetManager.loadCompressedTexture(renderer, relPath, {
      colorSpace: t.colorSpace,
    }).then(loaded => {
      if (!loaded || worldDisposed) return;
      const desiredCS = t.colorSpace;
      copyCompressedTextureProps(t, loaded);
      if (!loaded.isCompressedTexture && loaded.source) t.source = loaded.source;
      t.colorSpace = desiredCS;
      t.flipY = false;
      t.needsUpdate = true;
    }).catch(err => {
      console.warn(`[cruise] charTexture load failed for ${relPath}:`, err);
    });
    charTexCache[key] = t;
  }
  return charTexCache[key];
}
const charImgCache = {};
function charImage(file) {
  const key = charTexFile(file);
  if (!charImgCache[key]) {
    charImgCache[key] = new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = './chars/textures/' + encodeURIComponent(key);
    });
  }
  return charImgCache[key];
}
// Evening wear. A cruise passenger in a camouflage survival vest is the one
// thing that would give the whole map away, so the packed outfit's maps are
// dropped on the clothing and the colours driven directly.
function tintCruiseStyle(mat, name) {
  const n = name.toLowerCase();
  if (n.includes('tshirt')) {
    mat.map = null;
    mat.color.set('#f7f2e8');          // silk blouse
    mat.roughness = 0.62;
    mat.metalness = 0.02;
  } else if (n.includes('pants')) {
    mat.map = null;
    mat.color.set('#1b2740');          // navy evening trousers
    mat.roughness = 0.86;
    mat.metalness = 0;
  } else if (n.includes('shoes')) {
    mat.map = null;
    mat.color.set('#2a2119');
    mat.roughness = 0.44;
  }
  mat.needsUpdate = true;
}
function girlMatFor(name) {
  const rec = CHAR_MATS[name];
  if (!rec) return new THREE.MeshStandardMaterial({ color: 0xff00ff });
  const m = new THREE.MeshStandardMaterial();
  m.color.setRGB(rec.color[0], rec.color[1], rec.color[2]);
  if (rec.tex) m.map = charTexture(rec.tex, true);
  if (rec.normalTex) {
    m.normalMap = charTexture(rec.normalTex, false);
    m.normalScale.setScalar(rec.bumpScale ?? 1);
  }
  if (rec.aoTex) m.aoMap = charTexture(rec.aoTex, false);
  if (rec.metalTex) {
    m.metalness = Math.min(rec.metallic ?? 0, 0.05);
    m.roughness = THREE.MathUtils.clamp(1 - (rec.smoothness ?? 0.25), 0.6, 1);
  } else {
    m.metalness = Math.min(rec.metallic ?? 0, 0.35);
    m.roughness = THREE.MathUtils.clamp(1 - (rec.smoothness ?? 0.25), 0.28, 1);
  }
  if (rec.mode === 1) {
    m.alphaTest = rec.cutoff ?? 0.5;
    m.alphaToCoverage = true;
  } else if (rec.mode >= 2) {
    m.transparent = true;
    m.opacity = Math.max(rec.color[3] ?? 1, rec.mode >= 3 ? 0.04 : 0.32);
    m.depthWrite = rec.mode < 3;
  }
  if (name.toLowerCase().includes('tshirt')) m.side = THREE.DoubleSide;
  tintCruiseStyle(m, name);
  return m;
}

// ---------------------------------------------------------------------------
// Canvas textures. Almost every surface aboard is a PATTERN — carpet, parquet,
// baize, the funnel's band — and a pattern drawn into a canvas costs one
// texture and no file, which is why the interiors are built this way rather
// than out of the city pack's concrete.
// ---------------------------------------------------------------------------
function canvasTex(W, H, draw, rx = 1, ry = 1) {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  draw(c.getContext('2d'), W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = maxAniso;
  return t;
}
function canvasMat(W, H, draw, opts = {}) {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  draw(c.getContext('2d'), W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return new THREE.MeshStandardMaterial({
    map: t, roughness: opts.roughness ?? 0.82, metalness: opts.metalness ?? 0,
    side: opts.side ?? THREE.DoubleSide,
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveMap: opts.emissive !== undefined ? t : null,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: !!opts.transparent, alphaTest: opts.alphaTest ?? 0,
  });
}
function paintText(g, text, x, y, px, fill, stroke) {
  const maxWidth = x * 2 - px * 0.6;
  g.font = `bold ${px}px "Arial Black", Impact, sans-serif`;
  const w = g.measureText(text).width;
  if (w > maxWidth) { px *= maxWidth / w; g.font = `bold ${px}px "Arial Black", Impact, sans-serif`; }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (stroke) { g.lineWidth = Math.max(2, px * 0.08); g.strokeStyle = stroke; g.strokeText(text, x, y); }
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

// Deterministic scatter, for the same reason the beach has one: two loads of
// this map have to be the same map or two screenshots are not comparable.
let seed = 20260831 >>> 0;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = arr => arr[Math.floor(rnd() * arr.length) % arr.length];

const woodA = tex('./textures/nature/wood_diff.jpg', 3, 1);
const woodN = ntex('./textures/nature/wood_n.jpg', 3, 1);
const palmBarkA = tex('./textures/nature/bark_diff.jpg', 2, 4);
const palmBarkN = ntex('./textures/nature/bark_n.jpg', 2, 4);
const waterN = ntex('./textures/la/water_normal.jpg', 60, 60);
const concreteN = ntex('./textures/CP_Concrete_01_N.webp', 8, 2);

// Teak: the deck of every liner ever built. Planks with darker caulking lines,
// because a flat brown slab 190 m long reads as cardboard from the first step.
//
// The planks are drawn as VERTICAL bands. On a box's top face U maps to world
// X and V to world Z, so vertical bands lay the planks fore-and-aft — which is
// the way a deck is actually laid, and the way that makes the ship look long.
// Drawn as horizontal bands they ran athwartships and the promenade read as a
// boardwalk.
const teakTex = canvasTex(1024, 1024, (g, W, H) => {
  let state = 731;
  const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
  const colors = ['#ae895e', '#b7966c', '#c0a079', '#b18e65', '#bda078', '#ac8a62', '#c3a580', '#b99a70'];
  for (let i = 0; i < 8; i++) {
    const x = i * 128;
    g.fillStyle = colors[i]; g.fillRect(x, 0, 128, H);
    for (let k = 0; k < 200; k++) {
      const gx = x + 4 + random() * 120;
      g.strokeStyle = k % 3 ? `rgba(72,44,23,${0.03 + random() * 0.10})` : 'rgba(255,238,202,0.16)';
      g.lineWidth = 0.5 + random();
      g.beginPath(); g.moveTo(gx, 0);
      for (let y = 0; y <= H; y += 32)
        g.lineTo(gx + Math.sin(y * 0.009 + k) * 1.8, y);
      g.stroke();
    }
    // Narrow caulking and staggered end joints; the tile covers 1.44 × 4 m.
    g.fillStyle = '#554b3b'; g.fillRect(x, 0, 2.5, H);
    g.fillStyle = 'rgba(244,223,185,0.4)'; g.fillRect(x + 3, 0, 1, H);
    const joint = ((i * 3) % 8) * 128;
    g.fillStyle = '#665543'; g.fillRect(x, joint, 128, 2);
  }
});
const teakRelief = teakTex.clone();
teakRelief.colorSpace = THREE.NoColorSpace;
teakRelief.needsUpdate = true;

// Photographic timber with matching relief and varnish response. One repeat
// covers 3.2 metres: the individual boards are approximately 20 cm wide.
const parquetTex = tex('./textures/nature/wood_diff.jpg');
const parquetNormal = ntex('./textures/nature/wood_n.jpg');
const parquetRoughness = ntex('./textures/nature/wood_r.jpg');

// Ocean liner steel hull plating: horizontal strakes following sheer, staggered vertical
// butt joints, raised weld beads, rivets, plate deflection ("oil-canning"), and satin marine paint.
const hullPlateTex = tex('./textures/cruise/hull_plate_diffuse.webp');
const hullPlateNormal = ntex('./textures/cruise/hull_plate_normal.webp');
const hullPlateRoughness = tex('./textures/cruise/hull_plate_roughness.webp');

// Luxury Mediterranean lido swimming pool mosaic tiles, caustics, and water ripples:
const poolTileTex = tex('./textures/cruise/pool_tile_diffuse.webp');
const poolTileNormal = ntex('./textures/cruise/pool_tile_normal.webp');
const poolTileRoughness = tex('./textures/cruise/pool_tile_roughness.webp');
const poolCausticTex = tex('./textures/cruise/pool_water_caustics.webp');
const poolWaterNormalTex = ntex('./textures/cruise/pool_water_normal.webp');

// Fine woven relief shared by carpets and upholstery, independent of motifs.
const weaveTex = canvasTex(256, 256, (g, W, H) => {
  const pixels = g.createImageData(W, H);
  let state = 9721;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const v = 128 + ((state >>> 24) - 128) * 0.18
      + Math.sin(x * Math.PI / 2) * 18 + Math.sin(y * Math.PI / 2) * 12;
    const i = (y * W + x) * 4;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
    pixels.data[i + 3] = 255;
  }
  g.putImageData(pixels, 0, 0);
});
weaveTex.colorSpace = THREE.NoColorSpace;

// Pool-deck upholstery. The old loungers were flat teal/white blocks; this
// close woven canvas keeps its colour in the sun while still showing threads
// and slight salt-faded variation at walking distance.
const poolCanvasTex = canvasTex(512, 512, (g, W, H) => {
  g.fillStyle = '#176776';
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 4) {
    g.fillStyle = y % 8 ? 'rgba(191,232,231,0.075)' : 'rgba(4,49,61,0.11)';
    g.fillRect(0, y, W, 1);
  }
  for (let x = 0; x < W; x += 4) {
    g.fillStyle = x % 8 ? 'rgba(210,241,237,0.045)' : 'rgba(2,40,50,0.08)';
    g.fillRect(x, 0, 1, H);
  }
  // Broad, barely visible bands stop a large cushion reading as a flat fill.
  for (let x = 0; x < W; x += 128) {
    const band = g.createLinearGradient(x, 0, x + 128, 0);
    band.addColorStop(0, 'rgba(255,255,255,0.00)');
    band.addColorStop(0.5, 'rgba(214,239,232,0.055)');
    band.addColorStop(1, 'rgba(0,30,42,0.035)');
    g.fillStyle = band;
    g.fillRect(x, 0, 128, H);
  }
}, 2, 5);

const poolTowelTex = canvasTex(512, 512, (g, W, H) => {
  g.fillStyle = '#eee9dc';
  g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 3) {
    g.fillStyle = y % 6 ? 'rgba(255,255,255,0.20)' : 'rgba(130,118,96,0.10)';
    g.fillRect(0, y, W, 1);
  }
  for (let x = 1; x < W; x += 6) {
    g.fillStyle = 'rgba(255,255,255,0.13)';
    g.fillRect(x, 0, 2, H);
  }
}, 3, 3);

// Pool parasol canvas. The matching canopy geometry unwraps its circumference
// across U and runs from the crown at V=0 to the valance at V=1, so eight
// painted panels line up with its eight physical facets. The soft shading,
// stitched ribs and bound lower edge remain visible from across the pool while
// the separate high-frequency bump map supplies the close-up woven grain.
function parasolCanvasTex(base, light, dark, seam) {
  return canvasTex(1024, 512, (g, W, H) => {
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    const panelW = W / 8;
    for (let panel = 0; panel < 8; panel++) {
      const x = panel * panelW;
      const shade = g.createLinearGradient(x, 0, x + panelW, 0);
      shade.addColorStop(0, dark);
      shade.addColorStop(0.18, 'rgba(0,0,0,0)');
      shade.addColorStop(0.52, panel % 2 ? light : 'rgba(255,255,255,0.025)');
      shade.addColorStop(0.84, 'rgba(0,0,0,0)');
      shade.addColorStop(1, dark);
      g.fillStyle = shade;
      g.fillRect(x, 0, panelW, H);

      // Warp and weft are intentionally subtle: enough to break the smooth
      // plastic highlight without turning the canopy into a striped graphic.
      for (let xx = x + 3; xx < x + panelW; xx += 5) {
        g.fillStyle = 'rgba(255,255,255,0.035)';
        g.fillRect(xx, 0, 1, H);
      }
    }
    for (let y = 2; y < H; y += 4) {
      g.fillStyle = y % 8 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.028)';
      g.fillRect(0, y, W, 1);
    }

    // Piped seams sit on each geometric rib. A dark stitch channel next to a
    // hairline highlight gives them depth under both the day and night rigs.
    for (let panel = 0; panel <= 8; panel++) {
      const x = panel * panelW;
      g.fillStyle = 'rgba(0,0,0,0.30)';
      g.fillRect(x - 3, 0, 6, H);
      g.fillStyle = seam;
      g.fillRect(x - 1, 0, 2, H);
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x + 1, 0, 1, H);
    }

    // Reinforced crown patch and the heavier binding around the exposed rim.
    const crown = g.createLinearGradient(0, 0, 0, 34);
    crown.addColorStop(0, 'rgba(0,0,0,0.34)');
    crown.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = crown;
    g.fillRect(0, 0, W, 34);
    g.fillStyle = 'rgba(0,0,0,0.38)';
    g.fillRect(0, H - 18, W, 18);
    g.fillStyle = seam;
    g.fillRect(0, H - 18, W, 4);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(0, H - 14, W, 2);
  });
}
const parasolNavyTex = parasolCanvasTex(
  '#24577e', 'rgba(132,175,207,0.16)', 'rgba(4,24,43,0.16)', '#6f96b2');
const parasolRedTex = parasolCanvasTex(
  '#a93b34', 'rgba(244,151,137,0.14)', 'rgba(60,7,5,0.15)', '#d68678');
const parasolWeaveTex = weaveTex.clone();
parasolWeaveTex.repeat.set(28, 12);
parasolWeaveTex.needsUpdate = true;

// Atrium centrepiece. This is a single, non-repeating composition rather than
// a floor pattern: the Circle/Cylinder cap UVs map the full compass rose once.
// Clamp the edge so the dark navy binding remains clean at grazing angles.
const atriumRugTex = tex('./textures/cruise/atrium-compass-rug.webp');
atriumRugTex.wrapS = atriumRugTex.wrapT = THREE.ClampToEdgeWrapping;

// Ballroom Axminster. The Edwardian saloon carpet the tables stand on: a deep
// crimson ground, a gold medallion in every repeat, and a strapwork of gold
// scroll between them. Repeated 7×13 over a 26 × 44 m room, which puts a
// medallion about every 1.8 m: at 5×9 they were 2.5 m across and the floor
// read as a row of dinner plates rather than as a woven carpet.
const ballCarpetTex = canvasTex(1024, 1024, g => {
  const W = 512, H = 512;
  g.scale(2, 2);
  g.fillStyle = '#4a0d18';
  g.fillRect(0, 0, W, H);
  // A woven tooth over the whole ground, so the crimson is a pile and not paint.
  let state = 20477;
  const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 5200; i++) {
    const x = random() * W, y = random() * H;
    g.fillStyle = random() < 0.5 ? 'rgba(28,4,10,0.30)' : 'rgba(122,32,48,0.26)';
    g.fillRect(x, y, 2.4, 2.4);
  }
  const S = W / 2;
  const petal = (cx, cy, r, n, phase, fill) => {
    g.fillStyle = fill;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + phase;
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.52, r * 0.28, a, 0, Math.PI * 2);
      g.fill();
    }
  };
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const cx = (i + 0.5) * S, cy = (j + 0.5) * S;
      // The medallion: a navy cartouche under a gold rosette.
      const rg = g.createRadialGradient(cx, cy, 6, cx, cy, S * 0.42);
      rg.addColorStop(0, '#6d1526');
      rg.addColorStop(0.62, '#3d0b16');
      rg.addColorStop(1, '#4a0d18');
      g.fillStyle = rg;
      g.beginPath(); g.arc(cx, cy, S * 0.42, 0, Math.PI * 2); g.fill();
      petal(cx, cy, S * 0.27, 8, 0, 'rgba(178,136,52,0.34)');
      petal(cx, cy, S * 0.16, 6, 0.5, 'rgba(208,168,84,0.5)');
      g.fillStyle = 'rgba(228,192,110,0.75)';
      g.beginPath(); g.arc(cx, cy, S * 0.055, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(206,164,72,0.5)';
      g.lineWidth = 2.4;
      g.beginPath(); g.arc(cx, cy, S * 0.38, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = 'rgba(206,164,72,0.28)';
      g.lineWidth = 1.4;
      g.beginPath(); g.arc(cx, cy, S * 0.44, 0, Math.PI * 2); g.stroke();
      // Corner scroll, filling the space between four medallions.
      g.strokeStyle = 'rgba(178,140,60,0.26)';
      g.lineWidth = 2;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.beginPath();
        g.arc(cx + sx * S * 0.5, cy + sy * S * 0.5, S * 0.17, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }
}, 7, 13);

// Leaded amber glass for the dome and the alcove lights: a lattice of came
// over warm cathedral glass. Drawn once and used emissive, so the dome reads
// as lit from above at every hour instead of as a painted ceiling.
const leadedGlassTex = canvasTex(256, 256, (g, W, H) => {
  g.fillStyle = '#f0cd88';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 240; i++) {
    const x = (i * 37) % W, y = (i * 91) % H;
    g.fillStyle = i % 3 ? 'rgba(255,242,206,0.30)' : 'rgba(214,158,74,0.26)';
    g.fillRect(x, y, 22, 22);
  }
  g.strokeStyle = 'rgba(96,72,34,0.72)';
  g.lineWidth = 3;
  for (let k = 0; k <= 8; k++) {
    g.beginPath(); g.moveTo(k * W / 8, 0); g.lineTo(k * W / 8, H); g.stroke();
    g.beginPath(); g.moveTo(0, k * H / 8); g.lineTo(W, k * H / 8); g.stroke();
  }
  g.strokeStyle = 'rgba(96,72,34,0.45)';
  g.lineWidth = 2;
  for (let k = -8; k <= 8; k++) {
    g.beginPath(); g.moveTo(k * W / 8, 0); g.lineTo(k * W / 8 + W, H); g.stroke();
    g.beginPath(); g.moveTo(k * W / 8, H); g.lineTo(k * W / 8 + W, 0); g.stroke();
  }
}, 3, 3);

// Casino carpet: opulent rich burgundy damask with art-deco gold flourishes (Casino Royale style)
const casinoCarpetTex = canvasTex(1024, 1024, g => {
  const W = 512, H = 512;
  g.scale(2, 2);
  g.fillStyle = '#320612';
  g.fillRect(0, 0, W, H);
  const S = W / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const cx = (i + 0.5) * S, cy = (j + 0.5) * S;
      const rg = g.createRadialGradient(cx, cy, 4, cx, cy, S * 0.48);
      rg.addColorStop(0, '#560e22');
      rg.addColorStop(0.7, '#3e0818');
      rg.addColorStop(1, '#28040f');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(cx, cy, S * 0.46, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = 'rgba(218, 165, 32, 0.45)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(cx, cy, S * 0.38, 0, Math.PI * 2);
      g.stroke();

      g.strokeStyle = 'rgba(218, 165, 32, 0.28)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(cx, cy, S * 0.26, 0, Math.PI * 2);
      g.stroke();

      g.fillStyle = 'rgba(230, 185, 75, 0.6)';
      g.beginPath();
      g.moveTo(cx, cy - 14);
      g.lineTo(cx + 4, cy - 4);
      g.lineTo(cx + 14, cy);
      g.lineTo(cx + 4, cy + 4);
      g.lineTo(cx, cy + 14);
      g.lineTo(cx - 4, cy + 4);
      g.lineTo(cx - 14, cy);
      g.lineTo(cx - 4, cy - 4);
      g.closePath();
      g.fill();

      g.strokeStyle = 'rgba(218, 165, 32, 0.18)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(i * S, j * S);
      g.lineTo((i + 1) * S, (j + 1) * S);
      g.moveTo((i + 1) * S, j * S);
      g.lineTo(i * S, (j + 1) * S);
      g.stroke();
    }
  }
}, 8, 14);

// European roulette layout felt texture
const rouletteFeltTex = canvasTex(512, 256, (g, W, H) => {
  g.fillStyle = '#0f4827';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#e5c158';
  g.lineWidth = 3;
  g.strokeRect(8, 8, W - 16, H - 16);
  g.lineWidth = 1.5;
  g.strokeRect(12, 12, W - 24, H - 24);

  const gx0 = 70, gy0 = 20, gw = 420, gh = 150;
  const colW = gw / 12, rowH = gh / 3;

  g.fillStyle = '#166e37';
  g.fillRect(18, gy0, gx0 - 22, gh);
  g.strokeStyle = '#e5c158';
  g.lineWidth = 2;
  g.strokeRect(18, gy0, gx0 - 22, gh);
  g.fillStyle = '#ffffff';
  g.font = 'bold 28px "Georgia", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('0', (18 + gx0 - 4) / 2, gy0 + gh / 2);

  const redNums = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
  for (let c = 0; c < 12; c++) {
    for (let r = 0; r < 3; r++) {
      const num = c * 3 + (3 - r);
      const isRed = redNums.has(num);
      const bx = gx0 + c * colW, by = gy0 + r * rowH;
      g.fillStyle = isRed ? '#9e1818' : '#141416';
      g.fillRect(bx + 1, by + 1, colW - 2, rowH - 2);
      g.strokeStyle = '#e5c158';
      g.lineWidth = 1.5;
      g.strokeRect(bx, by, colW, rowH);
      g.fillStyle = '#ffffff';
      g.font = 'bold 15px "Georgia", serif';
      g.fillText(num.toString(), bx + colW / 2, by + rowH / 2);
    }
  }

  const by0 = gy0 + gh + 6;
  const dozW = gw / 3;
  const dozens = ['1st 12', '2nd 12', '3rd 12'];
  for (let i = 0; i < 3; i++) {
    const dx = gx0 + i * dozW;
    g.fillStyle = '#0a3a1f';
    g.fillRect(dx + 1, by0, dozW - 2, 28);
    g.strokeStyle = '#e5c158';
    g.strokeRect(dx, by0, dozW, 28);
    g.fillStyle = '#e5c158';
    g.font = 'bold 13px "Georgia", serif';
    g.fillText(dozens[i], dx + dozW / 2, by0 + 14);
  }

  const oy0 = by0 + 32;
  const outW = gw / 6;
  const outs = ['1-18', 'EVEN', '♦ RED', '♣ BLK', 'ODD', '19-36'];
  for (let i = 0; i < 6; i++) {
    const ox = gx0 + i * outW;
    g.fillStyle = i === 2 ? '#8a1616' : i === 3 ? '#161618' : '#0a3a1f';
    g.fillRect(ox + 1, oy0, outW - 2, 24);
    g.strokeStyle = '#e5c158';
    g.strokeRect(ox, oy0, outW, 24);
    g.fillStyle = i === 2 ? '#ffc2c2' : '#e5c158';
    g.font = 'bold 11px "Georgia", serif';
    g.fillText(outs[i], ox + outW / 2, oy0 + 12);
  }
});

// Authentic high-stakes Blackjack & Baccarat layout felt texture
const blackjackFeltTex = canvasTex(1024, 512, (g, W, H) => {
  const bg = g.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H / 2, W * 0.55);
  bg.addColorStop(0, '#0f582c');
  bg.addColorStop(0.65, '#0b4522');
  bg.addColorStop(1, '#073017');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Outer gold filigree pinstripe
  g.strokeStyle = '#d4af37';
  g.lineWidth = 3.5;
  g.strokeRect(16, 16, W - 32, H - 32);
  g.strokeStyle = '#f5e6a8';
  g.lineWidth = 1.2;
  g.strokeRect(22, 22, W - 44, H - 44);

  // Corner decorative flourishes
  for (const [cx, cy] of [[32, 32], [W - 32, 32], [32, H - 32], [W - 32, H - 32]]) {
    g.strokeStyle = '#d4af37';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, 14, 0, Math.PI * 2);
    g.stroke();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // "BLACKJACK PAYS 3 TO 2"
  g.font = 'bold 36px "Cinzel", "Georgia", "Times New Roman", serif';
  g.fillStyle = '#f5e6a8';
  g.shadowColor = 'rgba(0, 0, 0, 0.6)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  g.fillText('BLACKJACK PAYS 3 TO 2', W / 2, 72);
  g.shadowBlur = 0;

  // "Dealer must draw to 16 and stand on all 17s"
  g.font = 'italic 600 18px "Georgia", serif';
  g.fillStyle = '#e8cb75';
  g.fillText('Dealer must draw to 16 and stand on all 17s', W / 2, 114);

  // Curved Insurance Ribbon Arc
  const arcCX = W / 2, arcCY = 340, arcR = 195;
  g.beginPath();
  g.arc(arcCX, arcCY, arcR, -Math.PI * 0.82, -Math.PI * 0.18);
  g.strokeStyle = '#d4af37';
  g.lineWidth = 30;
  g.stroke();

  g.beginPath();
  g.arc(arcCX, arcCY, arcR - 15, -Math.PI * 0.82, -Math.PI * 0.18);
  g.arc(arcCX, arcCY, arcR + 15, -Math.PI * 0.18, -Math.PI * 0.82, true);
  g.strokeStyle = '#f5e6a8';
  g.lineWidth = 1.5;
  g.stroke();

  // Insurance text along ribbon
  g.font = 'bold 15px "Georgia", serif';
  const insText = '★  INSURANCE PAYS 2 TO 1  ★';
  const startAngle = -Math.PI * 0.68;
  const endAngle = -Math.PI * 0.32;
  for (let i = 0; i < insText.length; i++) {
    const a = startAngle + (i / (insText.length - 1)) * (endAngle - startAngle);
    const tx = arcCX + Math.cos(a) * arcR;
    const ty = arcCY + Math.sin(a) * arcR;
    g.save();
    g.translate(tx, ty);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = '#0a2412';
    g.fillText(insText[i], 0, 0);
    g.restore();
  }

  // 5 Player Betting Circles positioned along the player side
  const numSpots = 5;
  for (let i = 0; i < numSpots; i++) {
    const spotAngle = -Math.PI * 0.78 + (i / (numSpots - 1)) * (Math.PI * 0.56);
    const sx = arcCX + Math.cos(spotAngle) * (arcR + 90);
    const sy = arcCY + Math.sin(spotAngle) * (arcR + 85);

    // Main betting circle
    g.strokeStyle = '#d4af37';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(sx, sy, 36, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = '#f5e6a8';
    g.lineWidth = 1.2;
    g.beginPath();
    g.arc(sx, sy, 31, 0, Math.PI * 2);
    g.stroke();

    g.font = 'bold 14px "Georgia", serif';
    g.fillStyle = '#f5e6a8';
    g.fillText('BET', sx, sy);

    // Mini "PAIRS" side bet spot above
    const px = sx + Math.cos(spotAngle) * -48;
    const py = sy + Math.sin(spotAngle) * -48;
    g.strokeStyle = '#d4af37';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(px, py, 14, 0, Math.PI * 2);
    g.stroke();
    g.font = '9px "Georgia", serif';
    g.fillStyle = '#e8cb75';
    g.fillText('PAIRS', px, py);
  }

  // Dealer Card Placement Boxes in center
  for (let b = 0; b < 2; b++) {
    const bx = W / 2 - 46 + b * 92;
    const by = 145;
    g.strokeStyle = '#d4af37';
    g.lineWidth = 2;
    g.strokeRect(bx - 36, by - 26, 72, 52);
    g.strokeStyle = '#f5e6a8';
    g.lineWidth = 1;
    g.strokeRect(bx - 33, by - 23, 66, 46);
  }

  // Casino Royale Crest / Emblem
  g.font = '13px "Georgia", serif';
  g.fillStyle = 'rgba(245, 230, 168, 0.75)';
  g.fillText('♠  CASINO ROYALE  ♦', W / 2, 195);
});

// High Stakes Salon Privé Texas Hold'em felt texture
const pokerFeltTex = canvasTex(1024, 512, (g, W, H) => {
  const bg = g.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.52);
  bg.addColorStop(0, '#0c4d29');
  bg.addColorStop(0.7, '#07381c');
  bg.addColorStop(1, '#042210');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Outer gold racetrack oval border
  g.strokeStyle = '#d4af37';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(W / 2, H / 2, W * 0.46, H * 0.44, 0, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = '#f5e6a8';
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(W / 2, H / 2, W * 0.448, H * 0.428, 0, 0, Math.PI * 2);
  g.stroke();

  // Inner player betting line oval
  g.strokeStyle = '#d4af37';
  g.lineWidth = 2.5;
  g.beginPath();
  g.ellipse(W / 2, H / 2, W * 0.32, H * 0.28, 0, 0, Math.PI * 2);
  g.stroke();

  // Center Emblem: CASINO ROYALE SALON PRIVÉ
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  g.font = 'bold 28px "Cinzel", "Georgia", "Times New Roman", serif';
  g.fillStyle = '#f5e6a8';
  g.shadowColor = 'rgba(0, 0, 0, 0.7)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 2;
  g.fillText('CASINO ROYALE', W / 2, H / 2 - 42);
  g.shadowBlur = 0;

  g.font = '600 14px "Georgia", serif';
  g.fillStyle = '#e8cb75';
  g.fillText('· SALON PRIVÉ · HIGH STAKES ·', W / 2, H / 2 - 16);

  g.font = '20px serif';
  g.fillStyle = '#f5e6a8';
  g.fillText('♠   ♥   ♦   ♣', W / 2, H / 2 + 14);

  // 5 Community Card placement boxes in center (Flop 1, 2, 3, Turn, River)
  for (let i = 0; i < 5; i++) {
    const cx = W / 2 - 160 + i * 80;
    const cy = H / 2 + 58;
    g.strokeStyle = 'rgba(212, 175, 55, 0.85)';
    g.lineWidth = 1.8;
    g.strokeRect(cx - 30, cy - 22, 60, 44);
    g.strokeStyle = 'rgba(245, 230, 168, 0.5)';
    g.lineWidth = 1;
    g.strokeRect(cx - 27, cy - 19, 54, 38);
  }
});


// Dynamic canvas for animated slot machine reels & flashing lights
const slotReelCanvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
const slotReelCtx = slotReelCanvas.getContext('2d');
const slotReelTex = new THREE.CanvasTexture(slotReelCanvas);
slotReelTex.colorSpace = THREE.SRGBColorSpace;
// This small animated display is uploaded repeatedly; do not rebuild mipmaps.
slotReelTex.generateMipmaps = false;
slotReelTex.minFilter = THREE.LinearFilter;
const slotScreenMat = new THREE.MeshStandardMaterial({
  map: slotReelTex,
  emissive: 0xffffff,
  emissiveMap: slotReelTex,
  emissiveIntensity: 0.95,
  roughness: 0.25,
});

const slotIcons = ['🍒', '7️⃣', '💎', '👑', '🔔', '💰', '⭐', '🍇'];
let lastSlotUpdate = 0;
function updateSlotScreens(t) {
  if (t - lastSlotUpdate < 0.055) return;
  if (typeof ctrl !== 'undefined' && ctrl?.pos && (ctrl.pos.z < CASINO_Z[0] - 10 || ctrl.pos.z > CASINO_Z[1] + 10)) return;
  lastSlotUpdate = t;
  const g = slotReelCtx;
  const W = 512, H = 256;
  g.fillStyle = '#06070a';
  g.fillRect(0, 0, W, H);

  // Flashing rainbow/gold border chase LEDs
  const ledCount = 28;
  for (let i = 0; i < ledCount; i++) {
    const hue = ((i / ledCount) + t * 0.9) % 1;
    g.fillStyle = `hsl(${Math.floor(hue * 360)}, 100%, 65%)`;
    const bx = (i / ledCount) * (W - 16) + 8;
    g.beginPath();
    g.arc(bx, 8, 4, 0, Math.PI * 2);
    g.arc(bx, H - 8, 4, 0, Math.PI * 2);
    g.fill();
  }

  // 3 Spinning Reels
  const rw = 120, rh = 176, ry = 28;
  for (let r = 0; r < 3; r++) {
    const rx = 40 + r * 150;
    g.fillStyle = '#101118';
    g.fillRect(rx, ry, rw, rh);
    g.strokeStyle = '#d4af37';
    g.lineWidth = 3;
    g.strokeRect(rx, ry, rw, rh);

    const speed = [2.2, 3.0, 3.8][r];
    const scroll = (t * speed) % slotIcons.length;
    const baseIdx = Math.floor(scroll);
    const frac = scroll - baseIdx;

    g.save();
    g.beginPath();
    g.rect(rx, ry, rw, rh);
    g.clip();

    for (let offset = -1; offset <= 2; offset++) {
      const iconIdx = (baseIdx + offset + slotIcons.length) % slotIcons.length;
      const sy = ry + rh / 2 + (offset - frac) * 58;
      g.font = '36px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(slotIcons[iconIdx], rx + rw / 2, sy);
    }
    g.restore();

    g.strokeStyle = 'rgba(255, 50, 50, 0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(rx, ry + rh / 2);
    g.lineTo(rx + rw, ry + rh / 2);
    g.stroke();
  }

  const pulse = Math.sin(t * 7) > 0;
  g.fillStyle = pulse ? '#ffd700' : '#ff3344';
  g.font = 'bold 16px "Impact", sans-serif';
  g.textAlign = 'center';
  g.fillText('★ 777 JACKPOT $1,000,000 ★', W / 2, 226);

  slotReelTex.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Cabin 214's patterns.
//
// This is the one room the player is INSIDE at arm's length, and the one room
// she is asked to stop walking and go to sleep in. Everything in it is a woven
// or a veneered PATTERN rather than a flat colour, because at two metres a
// flat colour is exactly what makes a room read as a budget hotel corridor —
// which is what the first cabin was: a blue speckle on the floor, cream on the
// walls and a sheet of ship's glass where a window should have been.
//
// The reference is the Queen Mary's first-class staterooms: figured burr
// veneers in mirror-matched panels with boxwood and gilt inlay banding, a
// stepped Deco Axminster, parchment silk above a dado rail, concealed cove
// lighting, and a brass porthole with its dogs and its deadlight.
// ---------------------------------------------------------------------------

// A tiny deterministic PRNG per texture, for the reason the ballroom carpet
// has one: two loads of this ship have to be the same ship.
function texRandom(s) {
  let state = s >>> 0;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Burr veneer, painted into whatever canvas the caller hands over. A burr is
// NOT straight grain: it is a cap of nested, wobbling rings round a cluster of
// dormant eyes, and drawn as stripes it comes out as pine decking.
function paintBurr(g, W, H, seedValue, base, dark, light) {
  const rand = texRandom(seedValue);
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  for (let n = 0; n < 16; n++) {
    const cx = rand() * W, cy = rand() * H, rr = 10 + rand() * 44;
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = k % 2 ? dark : light;
      g.lineWidth = 0.9 + rand() * 1.5;
      g.beginPath();
      for (let a = 0; a <= 28; a++) {
        const t = (a / 28) * Math.PI * 2;
        const w = rr * (0.24 + k * 0.13) * (1 + 0.24 * Math.sin(t * 3 + n));
        const x = cx + Math.cos(t) * w, y = cy + Math.sin(t) * w * 0.74;
        if (a) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.closePath();
      g.stroke();
    }
    g.fillStyle = dark;
    g.beginPath(); g.ellipse(cx, cy, 2.4, 1.7, 0, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 0.34;
  for (let i = 0; i < 620; i++) {
    const y = rand() * H;
    g.strokeStyle = rand() < 0.5 ? dark : light;
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(W * 0.33, y + (rand() - 0.5) * 12,
                    W * 0.66, y + (rand() - 0.5) * 12, W, y + (rand() - 0.5) * 7);
    g.stroke();
  }
  g.globalAlpha = 1;
}

// Loose burr, for carcase work: wardrobe sides, drawer fronts, the bedhead.
const burrWalnutTex = canvasTex(256, 256, (g, W, H) =>
  paintBurr(g, W, H, 3141, '#6b4526', 'rgba(46,26,12,0.55)', 'rgba(178,134,84,0.42)'), 2, 2);
// The same tree, bleached: Canadian maple, the Queen Mary's other veneer.
const mapleTex = canvasTex(256, 256, (g, W, H) =>
  paintBurr(g, W, H, 8677, '#b08d5c', 'rgba(88,58,28,0.42)', 'rgba(228,202,158,0.45)'), 2, 2);

// ONE wall panel, drawn whole — dark stile round the edge, a boxwood-and-gilt
// inlay line inside it, a mirror-matched burr field, and a painted bevel so
// the field stands proud without costing geometry. Hung one panel per wall
// SEGMENT rather than stretched along a whole bulkhead, so the panels come out
// the same width on the 9.8 m hull side and on the 11.6 m corridor side.
const cabinPanelTex = canvasTex(256, 512, (g, W, H) => {
  g.fillStyle = '#3f2714';
  g.fillRect(0, 0, W, H);
  paintBurr(g, W, H, 5533, '#4a2e17', 'rgba(28,15,6,0.5)', 'rgba(126,92,54,0.3)');
  const m = W * 0.13;
  g.save();
  g.beginPath(); g.rect(m, m, W - m * 2, H - m * 2); g.clip();
  paintBurr(g, W, H, 271828, '#7c5330', 'rgba(48,28,14,0.5)', 'rgba(198,154,100,0.44)');
  const gl = g.createLinearGradient(0, m, 0, H - m);
  gl.addColorStop(0, 'rgba(255,228,184,0.20)');
  gl.addColorStop(0.45, 'rgba(255,228,184,0)');
  gl.addColorStop(1, 'rgba(18,9,3,0.30)');
  g.fillStyle = gl;
  g.fillRect(m, m, W - m * 2, H - m * 2);
  g.restore();
  // The banding: a gilt line, a boxwood line, and a shadow inside them.
  g.strokeStyle = '#d9c290'; g.lineWidth = 3;
  g.strokeRect(m - 7, m - 7, W - m * 2 + 14, H - m * 2 + 14);
  g.strokeStyle = '#241407'; g.lineWidth = 2;
  g.strokeRect(m - 2, m - 2, W - m * 2 + 4, H - m * 2 + 4);
}, 1, 1);

// Edwardian / Titanic-style figured silk above the dado rail. A dusty mauve
// ground with cream-and-gold rosettes, Greek keys and fan motifs so the wall
// reads like a liner's first-class cabin rather than a plain painted band.
const cabinSilkTex = canvasTex(512, 256, (g, W, H) => {
  const rand = texRandom(1618);
  g.fillStyle = '#d8c0d7';
  g.fillRect(0, 0, W, H);
  // Fine paper-grain so it reads as woven silk and not as a flat wash.
  for (let i = 0; i < 6200; i++) {
    g.fillStyle = rand() < 0.55 ? 'rgba(124,92,120,0.12)' : 'rgba(255,247,228,0.18)';
    g.fillRect(rand() * W, rand() * H, 2.2, 2.2);
  }
  // Outer framing and rope-like border in warm ivory and tarnished gold.
  g.strokeStyle = 'rgba(118,92,101,0.72)';
  g.lineWidth = 12;
  g.strokeRect(18, 18, W - 36, H - 36);
  g.strokeStyle = 'rgba(242,219,160,0.65)';
  g.lineWidth = 4;
  g.strokeRect(32, 32, W - 64, H - 64);

  const motifW = W / 6;
  const motifH = H * 0.62;
  const cxBase = [0.85 * motifW, 2.95 * motifW, 5.05 * motifW];
  for (const cx of cxBase) {
    const cy = H / 2;
    const petals = 12;
    g.strokeStyle = 'rgba(110,78,66,0.7)';
    g.lineWidth = 2.4;
    g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      g.fillStyle = i % 2 ? 'rgba(245,231,193,0.72)' : 'rgba(196,153,108,0.58)';
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 11, 22, a, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(219,188,109,0.8)';
    g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(136,94,69,0.65)';
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, cy, 42, 0, Math.PI * 2); g.stroke();
  }

  // A repeated meander / Greek-key band to echo liner paneling.
  g.strokeStyle = 'rgba(247,236,210,0.58)';
  g.lineWidth = 3;
  for (let y = 12; y < H; y += 56) {
    for (let x = 0; x < W; x += 32) {
      g.beginPath();
      g.moveTo(x, y + 14);
      g.lineTo(x + 16, y + 14);
      g.lineTo(x + 16, y + 28);
      g.lineTo(x + 32, y + 28);
      g.lineTo(x + 32, y + 14);
      g.stroke();
    }
  }
  // A more architectural fan motif and vertical ribbing to keep the wall from
  // looking like a wallpaper repeat rather than a hand-painted panel.
  g.strokeStyle = 'rgba(119,83,102,0.38)';
  g.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const x = 30 + i * (W - 60) / 6;
    g.beginPath();
    g.moveTo(x, H * 0.18);
    g.bezierCurveTo(x + 4, H * 0.36, x + 8, H * 0.48, x, H * 0.82);
    g.stroke();
    g.beginPath();
    g.moveTo(x + 12, H * 0.18);
    g.bezierCurveTo(x + 8, H * 0.36, x + 4, H * 0.48, x + 12, H * 0.82);
    g.stroke();
  }
}, 4, 1.4);

// Casino wall frieze. The first casino hung a flat burgundy slab over the
// window band and it read as painted MDF. This is a Wiener Werkstätte mosaic
// panel — gold tesserae, Klimt's Tree of Life spirals, Kandinsky circles —
// the same language as the 1905–11 Stoclet dining-room frieze, which is the
// contemporary of a 1912 liner even if White Star itself stayed Jacobean.
function paintSecessionPanel(g, W, H, seedValue, kind) {
  const rand = texRandom(seedValue);
  const GOLD = ['#e8c547', '#d4af37', '#c49a3c', '#f0d78c', '#aa8418'];
  const CREAM = ['#f3e6c4', '#e8d5a3', '#f7f1e4', '#dcc48a'];
  const TEAL = ['#2d6b5a', '#1a4a40', '#3d7a62'];
  const WINE = ['#6b1c2a', '#8b2d3e', '#4a121c'];
  const BLUE = ['#1e3a5f', '#3d6ea5', '#163050'];
  const INK = '#1a1208';

  g.fillStyle = '#c9a24a';
  g.fillRect(0, 0, W, H);
  const tile = 8;
  for (let y = 0; y < H; y += tile) {
    for (let x = 0; x < W; x += tile) {
      const n = rand();
      g.fillStyle = n < 0.46 ? CREAM[n * 8 | 0]
        : n < 0.72 ? GOLD[(n * 20 | 0) % GOLD.length]
        : n < 0.84 ? TEAL[(n * 10 | 0) % TEAL.length]
        : n < 0.93 ? WINE[(n * 10 | 0) % WINE.length]
        : BLUE[(n * 10 | 0) % BLUE.length];
      g.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }

  const m = 22, bw = 14;
  g.fillStyle = INK;
  g.fillRect(m, m, W - 2 * m, bw);
  g.fillRect(m, H - m - bw, W - 2 * m, bw);
  g.fillRect(m, m, bw, H - 2 * m);
  g.fillRect(W - m - bw, m, bw, H - 2 * m);
  const chk = 10;
  g.fillStyle = '#e8c547';
  for (let i = 0; i < (W - 2 * m) / chk; i++) if (i % 2) {
    g.fillRect(m + i * chk, m, chk, bw);
    g.fillRect(m + i * chk, H - m - bw, chk, bw);
  }
  for (let i = 0; i < (H - 2 * m) / chk; i++) if (i % 2) {
    g.fillRect(m, m + i * chk, bw, chk);
    g.fillRect(W - m - bw, m + i * chk, bw, chk);
  }
  g.strokeStyle = '#f0d78c';
  g.lineWidth = 4;
  g.strokeRect(m + bw + 6, m + bw + 6, W - 2 * (m + bw + 6), H - 2 * (m + bw + 6));
  g.strokeStyle = INK;
  g.lineWidth = 1.6;
  g.strokeRect(m + bw + 12, m + bw + 12, W - 2 * (m + bw + 12), H - 2 * (m + bw + 12));

  const keyY = [m + bw + 18, H - m - bw - 30];
  g.strokeStyle = 'rgba(26,18,8,0.72)';
  g.lineWidth = 2.2;
  g.lineCap = 'square';
  for (const y of keyY) {
    for (let x = m + bw + 20; x < W - m - bw - 36; x += 28) {
      g.beginPath();
      g.moveTo(x, y + 12);
      g.lineTo(x, y);
      g.lineTo(x + 14, y);
      g.lineTo(x + 14, y + 8);
      g.lineTo(x + 28, y + 8);
      g.stroke();
    }
  }

  function spiral(cx, cy, r, turns, dir, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    const n = 72;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = dir * t * turns * Math.PI * 2 + dir * 0.4;
      const rr = r * (1 - t * 0.88);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr * 0.86;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  function vine(x0, y0, x1, y1, x2, y2, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(x1, y1, x2, y2);
    g.stroke();
  }
  function kCircle(cx, cy, r, rings) {
    for (let i = rings.length - 1; i >= 0; i--) {
      g.fillStyle = rings[i];
      g.beginPath();
      g.arc(cx, cy, r * (i + 1) / rings.length, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.4, r * 0.04);
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  function eye(cx, cy, s) {
    g.fillStyle = '#f7f1e4';
    g.beginPath();
    g.ellipse(cx, cy, s * 1.15, s * 0.78, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.stroke();
    g.fillStyle = '#1e3a5f';
    g.beginPath();
    g.arc(cx, cy, s * 0.42, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f0d78c';
    g.beginPath();
    g.arc(cx + s * 0.12, cy - s * 0.12, s * 0.12, 0, Math.PI * 2);
    g.fill();
  }
  function triangles(x, y, w, h) {
    const s = 13;
    for (let yy = y; yy < y + h; yy += s) {
      for (let xx = x; xx < x + w; xx += s) {
        g.fillStyle = rand() < 0.55 ? GOLD[rand() * GOLD.length | 0] : INK;
        g.beginPath();
        if (((xx + yy) / s | 0) % 2) {
          g.moveTo(xx, yy + s); g.lineTo(xx + s / 2, yy); g.lineTo(xx + s, yy + s);
        } else {
          g.moveTo(xx, yy); g.lineTo(xx + s, yy); g.lineTo(xx + s / 2, yy + s);
        }
        g.closePath();
        g.fill();
      }
    }
  }

  if (kind === 'klimt') {
    triangles(W * 0.10, H * 0.58, W * 0.16, H * 0.22);
    triangles(W * 0.74, H * 0.58, W * 0.16, H * 0.22);
    const tx = W * 0.5, ty = H * 0.82;
    vine(tx, H * 0.88, tx - 10, H * 0.54, tx + 8, H * 0.24, 18, '#2a1606');
    vine(tx, H * 0.88, tx - 10, H * 0.54, tx + 8, H * 0.24, 11, '#e8c547');
    vine(tx, H * 0.88, tx - 10, H * 0.54, tx + 8, H * 0.24, 4.5, '#f7e7a4');
    const arms = [
      [tx, H * 0.72, tx - 120, H * 0.50, tx - 210, H * 0.38, -1],
      [tx, H * 0.68, tx + 130, H * 0.48, tx + 220, H * 0.34, 1],
      [tx, H * 0.52, tx - 90, H * 0.30, tx - 170, H * 0.22, -1],
      [tx, H * 0.50, tx + 100, H * 0.28, tx + 190, H * 0.20, 1],
      [tx, H * 0.40, tx - 40, H * 0.18, tx - 80, H * 0.16, -1],
      [tx, H * 0.38, tx + 50, H * 0.16, tx + 110, H * 0.18, 1],
    ];
    for (const [x0, y0, x1, y1, x2, y2, dir] of arms) {
      vine(x0, y0, x1, y1, x2, y2, 12, '#2a1606');
      vine(x0, y0, x1, y1, x2, y2, 7, '#e8c547');
      spiral(x2, y2, 56 + rand() * 16, 1.45, dir, 9, '#2a1606');
      spiral(x2, y2, 52 + rand() * 14, 1.45, dir, 5.5, '#f0d78c');
    }
    kCircle(W * 0.28, H * 0.36, 42, ['#6b1c2a', '#e8c547', '#1a4a40', '#f3e6c4']);
    kCircle(W * 0.72, H * 0.32, 36, ['#1e3a5f', '#f0d78c', '#8b2d3e', '#f7f1e4']);
    kCircle(W * 0.50, H * 0.22, 28, ['#c49a3c', '#1a1208', '#e8c547']);
    kCircle(W * 0.18, H * 0.52, 22, ['#3d7a62', '#f0d78c', '#4a121c']);
    kCircle(W * 0.84, H * 0.50, 24, ['#3d6ea5', '#e8c547', '#1a1208']);
    eye(W * 0.42, H * 0.44, 11);
    eye(W * 0.58, H * 0.41, 10);
    eye(W * 0.33, H * 0.24, 8);
  } else {
    triangles(W * 0.12, H * 0.62, W * 0.20, H * 0.16);
    triangles(W * 0.68, H * 0.62, W * 0.20, H * 0.16);
    g.strokeStyle = INK;
    g.lineWidth = 3.2;
    g.beginPath();
    g.moveTo(W * 0.16, H * 0.78);
    g.lineTo(W * 0.42, H * 0.22);
    g.lineTo(W * 0.70, H * 0.70);
    g.stroke();
    g.beginPath();
    g.moveTo(W * 0.22, H * 0.30);
    g.lineTo(W * 0.86, H * 0.48);
    g.stroke();
    kCircle(W * 0.38, H * 0.46, 92, ['#1e3a5f', '#e8c547', '#6b1c2a', '#f3e6c4', '#1a4a40']);
    kCircle(W * 0.68, H * 0.38, 70, ['#8b2d3e', '#f0d78c', '#163050', '#e8d5a3']);
    kCircle(W * 0.58, H * 0.62, 48, ['#2d6b5a', '#1a1208', '#e8c547', '#f7f1e4']);
    kCircle(W * 0.22, H * 0.58, 34, ['#c49a3c', '#1e3a5f', '#f3e6c4']);
    kCircle(W * 0.82, H * 0.58, 30, ['#4a121c', '#f0d78c', '#3d7a62']);
    kCircle(W * 0.48, H * 0.24, 22, ['#1a1208', '#e8c547', '#f7f1e4']);
    spiral(W * 0.78, H * 0.28, 44, 1.2, 1, 3.4, '#5a3a10');
    spiral(W * 0.20, H * 0.32, 36, 1.15, -1, 3.2, '#c49a3c');
    g.fillStyle = INK;
    for (let i = 0; i < 7; i++) {
      const x = W * (0.18 + i * 0.10), y = H * 0.76;
      g.fillStyle = i % 2 ? '#e8c547' : INK;
      g.fillRect(x, y, 16, 16);
    }
  }
}

const casinoFriezeKlimtTex = canvasTex(1024, 512, (g, W, H) =>
  paintSecessionPanel(g, W, H, 1909, 'klimt'), 1, 1);
const casinoFriezeKandinskyTex = canvasTex(1024, 512, (g, W, H) =>
  paintSecessionPanel(g, W, H, 1913, 'kandinsky'), 1, 1);
const casinoFriezeBump = canvasTex(256, 256, (g, W, H) => {
  g.fillStyle = '#787878';
  g.fillRect(0, 0, W, H);
  const s = 8;
  for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
    const v = 96 + ((x * 13 + y * 7) % 90);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x + 1, y + 1, s - 2, s - 2);
  }
}, 14, 7);
casinoFriezeBump.colorSpace = THREE.NoColorSpace;

// Casino deckhead coffer. Olympic's smoking-room ceiling was moulded plaster
// with a carved oak architrave whose motif was "a central star surrounded by
// a larger circular star" — that, not a blank cream slab, is what a 1912
// feutré salon has between the beams. Drawn as one panel per coffer.
const casinoCofferTex = canvasTex(512, 512, (g, W, H) => {
  const rand = texRandom(1911);
  g.fillStyle = '#e8d7b4';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 4200; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(120,92,54,0.10)' : 'rgba(255,244,214,0.16)';
    g.fillRect(rand() * W, rand() * H, 2.4, 2.4);
  }
  const cx = W / 2, cy = H / 2;
  g.strokeStyle = 'rgba(168,122,42,0.22)';
  g.lineWidth = 1.4;
  for (let k = -8; k <= 8; k++) {
    g.beginPath(); g.moveTo(k * 40, 0); g.lineTo(k * 40 + W, H); g.stroke();
    g.beginPath(); g.moveTo(k * 40, H); g.lineTo(k * 40 + W, 0); g.stroke();
  }
  const m = 18;
  g.fillStyle = '#2a1606';
  g.fillRect(m, m, W - 2 * m, 16);
  g.fillRect(m, H - m - 16, W - 2 * m, 16);
  g.fillRect(m, m, 16, H - 2 * m);
  g.fillRect(W - m - 16, m, 16, H - 2 * m);
  const chk = 10;
  g.fillStyle = '#e8c547';
  for (let i = 0; i < (W - 2 * m) / chk; i++) if (i % 2) {
    g.fillRect(m + i * chk, m, chk, 16);
    g.fillRect(m + i * chk, H - m - 16, chk, 16);
  }
  for (let i = 0; i < (H - 2 * m) / chk; i++) if (i % 2) {
    g.fillRect(m, m + i * chk, 16, chk);
    g.fillRect(W - m - 16, m + i * chk, 16, chk);
  }
  g.strokeStyle = '#f0d78c';
  g.lineWidth = 5;
  g.strokeRect(m + 22, m + 22, W - 2 * (m + 22), H - 2 * (m + 22));
  g.strokeStyle = '#5a3a10';
  g.lineWidth = 1.6;
  g.strokeRect(m + 28, m + 28, W - 2 * (m + 28), H - 2 * (m + 28));

  g.strokeStyle = 'rgba(90,58,16,0.7)';
  g.lineWidth = 2.2;
  const key = 26, inner = m + 38;
  for (let x = inner; x < W - inner - key; x += key) {
    for (const y of [inner, H - inner - 14]) {
      g.beginPath();
      g.moveTo(x, y + 12); g.lineTo(x, y); g.lineTo(x + 12, y);
      g.lineTo(x + 12, y + 8); g.lineTo(x + key, y + 8);
      g.stroke();
    }
  }

  function star(r, fill, stroke, n = 8) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? r * 0.42 : r;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2.4; g.stroke(); }
  }
  g.strokeStyle = 'rgba(201,162,55,0.55)';
  g.lineWidth = 3;
  g.beginPath(); g.arc(cx, cy, 118, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(42,22,6,0.55)';
  g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, 108, 0, Math.PI * 2); g.stroke();
  star(96, 'rgba(232,197,71,0.55)', '#5a3a10', 16);
  star(58, '#e8c547', '#2a1606', 8);
  g.fillStyle = '#f7e7a4';
  g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2a1606';
  g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.stroke();

  g.strokeStyle = 'rgba(201,162,55,0.62)';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.4;
    const x0 = cx + Math.cos(a) * 128, y0 = cy + Math.sin(a) * 128;
    const x1 = cx + Math.cos(a + 0.55) * 168, y1 = cy + Math.sin(a + 0.55) * 168;
    const x2 = cx + Math.cos(a + 1.1) * 128, y2 = cy + Math.sin(a + 1.1) * 128;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(x1, y1, x2, y2);
    g.stroke();
  }
}, 1, 1);

// The stateroom Axminster. Stepped Deco lozenges in gold and dusty rose over a
// warm aubergine-taupe ground. Warm, deliberately: the cold blue speckle it
// replaces was the single biggest reason cabin 214 read as a waiting room.
const cabinCarpetTex = canvasTex(512, 512, (g, W, H) => {
  const rand = texRandom(90210);
  g.fillStyle = '#4a3937';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(28,18,20,0.32)' : 'rgba(126,98,86,0.20)';
    g.fillRect(rand() * W, rand() * H, 2.6, 2.6);
  }
  const S = W / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const cx = (i + 0.5) * S, cy = (j + 0.5) * S;
    const diamond = (r, fill, stroke, lw) => {
      g.beginPath();
      g.moveTo(cx, cy - r); g.lineTo(cx + r, cy);
      g.lineTo(cx, cy + r); g.lineTo(cx - r, cy);
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 3; g.stroke(); }
    };
    diamond(S * 0.45, 'rgba(96,68,60,0.55)', null);
    diamond(S * 0.41, null, 'rgba(190,152,90,0.55)');
    diamond(S * 0.30, 'rgba(56,40,42,0.5)', 'rgba(208,174,106,0.42)', 2);
    diamond(S * 0.17, 'rgba(150,84,76,0.55)', null);
    diamond(S * 0.075, 'rgba(216,184,118,0.72)', null);
    // Chevrons filling the field between four lozenges — the Deco tell.
    g.strokeStyle = 'rgba(180,144,82,0.24)';
    g.lineWidth = 2.4;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      for (let k = 0; k < 3; k++) {
        const r = S * (0.09 + k * 0.055);
        g.beginPath();
        g.moveTo(cx + sx * (S * 0.5 - r), cy + sy * S * 0.5);
        g.lineTo(cx + sx * S * 0.5, cy + sy * (S * 0.5 - r));
        g.stroke();
      }
    }
  }
}, 5, 6);

// The bedside rug: a Deco sunburst medallion, cream and gold on deep teal,
// with a stepped border. It is the one strong pattern in the room and it sits
// where the player always stands — beside the bed.
const cabinRugTex = canvasTex(256, 256, (g, W, H) => {
  const rand = texRandom(4242);
  g.fillStyle = '#1f4a4e';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(10,28,30,0.34)' : 'rgba(90,140,140,0.18)';
    g.fillRect(rand() * W, rand() * H, 2.2, 2.2);
  }
  g.strokeStyle = 'rgba(206,174,108,0.75)';
  for (const [inset, lw] of [[10, 3], [18, 1.4], [26, 2]]) {
    g.lineWidth = lw;
    g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }
  const cx = W / 2, cy = H / 2;
  // The sunburst: alternating gold and ivory rays out of an amber eye.
  for (let k = 0; k < 32; k++) {
    const a0 = (k / 32) * Math.PI * 2, a1 = ((k + 1) / 32) * Math.PI * 2;
    g.fillStyle = k % 2 ? 'rgba(214,182,114,0.42)' : 'rgba(238,228,204,0.26)';
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, W * 0.30, a0, a1);
    g.closePath();
    g.fill();
  }
  for (const [r, col] of [[W * 0.30, 'rgba(226,196,128,0.8)'], [W * 0.19, 'rgba(226,196,128,0.55)'],
                          [W * 0.10, 'rgba(150,84,76,0.8)']]) {
    g.strokeStyle = col; g.lineWidth = 2.4;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  }
  g.fillStyle = 'rgba(226,196,128,0.85)';
  g.beginPath(); g.arc(cx, cy, W * 0.055, 0, Math.PI * 2); g.fill();
}, 1, 1);

// The counterpane: ivory silk, diamond-quilted, with a Greek-key border. It is
// the largest single surface in the room after the carpet and it was a plain
// off-white box, which is why the bed read as a mattress on a plinth.
const counterpaneTex = canvasTex(256, 256, (g, W, H) => {
  const rand = texRandom(7777);
  g.fillStyle = '#efe6d2';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(206,194,170,0.26)' : 'rgba(255,252,244,0.30)';
    g.fillRect(rand() * W, rand() * H, 1.8, 1.8);
  }
  // Quilting: a diamond lattice of stitched shadow with a highlight beside it,
  // so each lozenge reads as padded rather than as drawn on.
  const step = W / 8;
  for (const [off, col, lw] of [[0, 'rgba(176,160,130,0.5)', 1.6],
                                [-1.6, 'rgba(255,253,246,0.7)', 1.2]]) {
    g.strokeStyle = col; g.lineWidth = lw;
    for (let k = -8; k <= 16; k++) {
      g.beginPath(); g.moveTo(k * step + off, off); g.lineTo(k * step + H + off, H + off); g.stroke();
      g.beginPath(); g.moveTo(k * step + off, H + off); g.lineTo(k * step + H + off, off); g.stroke();
    }
  }
  // Greek key along the two long edges — the turn-down of the counterpane.
  g.strokeStyle = 'rgba(168,132,70,0.62)';
  g.lineWidth = 3;
  for (const base of [16, H - 16]) {
    const d = base < H / 2 ? 1 : -1;
    for (let x = 6; x < W - 10; x += 26) {
      g.beginPath();
      g.moveTo(x, base);
      g.lineTo(x, base + 11 * d); g.lineTo(x + 16, base + 11 * d);
      g.lineTo(x + 16, base + 4 * d); g.lineTo(x + 7, base + 4 * d);
      g.stroke();
    }
  }
}, 1, 1);

// What is actually out there. The suite is on the lower deck with a solid hull
// block outboard of it, so the porthole cannot be a hole cut through to the
// sea: it is a PAINTED view, and it gets away with it because a real porthole
// gives you a 45 cm disc of horizon and nothing else. Two of them, swapped by
// the day/night switch.
function paintPortholeView(g, W, H, night) {
  const rand = texRandom(night ? 24601 : 13579);
  const HOR = H * 0.44;
  const sky = g.createLinearGradient(0, 0, 0, HOR);
  if (night) {
    sky.addColorStop(0, '#050a18'); sky.addColorStop(0.7, '#0d1a30'); sky.addColorStop(1, '#22354e');
  } else {
    sky.addColorStop(0, '#5f95cf'); sky.addColorStop(0.62, '#a8c8e2'); sky.addColorStop(1, '#e6eef2');
  }
  g.fillStyle = sky; g.fillRect(0, 0, W, HOR);
  if (night) {
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(255,255,240,' + (0.25 + rand() * 0.6).toFixed(3) + ')';
      g.fillRect(rand() * W, rand() * HOR * 0.9, 1.4, 1.4);
    }
    const moon = g.createRadialGradient(W * 0.68, HOR * 0.34, 2, W * 0.68, HOR * 0.34, 30);
    moon.addColorStop(0, 'rgba(255,250,224,0.95)');
    moon.addColorStop(0.25, 'rgba(255,246,206,0.5)');
    moon.addColorStop(1, 'rgba(255,246,206,0)');
    g.fillStyle = moon; g.fillRect(0, 0, W, HOR);
  } else {
    // A bank of low cloud on the horizon, which is what makes it read as sea
    // air rather than as a blue card.
    for (let i = 0; i < 26; i++) {
      const x = rand() * W, y = HOR * (0.35 + rand() * 0.55), r = 8 + rand() * 22;
      g.fillStyle = 'rgba(255,255,255,' + (0.16 + rand() * 0.22).toFixed(3) + ')';
      g.beginPath(); g.ellipse(x, y, r, r * 0.34, 0, 0, Math.PI * 2); g.fill();
    }
  }
  const sea = g.createLinearGradient(0, HOR, 0, H);
  if (night) {
    sea.addColorStop(0, '#12283c'); sea.addColorStop(1, '#04101c');
  } else {
    sea.addColorStop(0, '#3f83a8'); sea.addColorStop(1, '#0f4f74');
  }
  g.fillStyle = sea; g.fillRect(0, HOR, W, H - HOR);
  // Swell. The crests get longer and further apart toward the bottom of the
  // disc, which is the whole reason a painted sea reads as distance.
  for (let i = 0; i < 260; i++) {
    const t = rand();
    const y = HOR + Math.pow(t, 1.7) * (H - HOR);
    const len = 3 + t * 26;
    g.strokeStyle = night
      ? 'rgba(150,180,214,' + (0.05 + t * 0.16).toFixed(3) + ')'
      : 'rgba(236,248,255,' + (0.10 + t * 0.34).toFixed(3) + ')';
    g.lineWidth = 0.8 + t * 1.6;
    const x = rand() * W;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
  }
  // The moon path by night, the sun's glare by day — straight down the swell.
  const path = g.createLinearGradient(W * 0.5, HOR, W * 0.5, H);
  path.addColorStop(0, night ? 'rgba(255,246,206,0.30)' : 'rgba(255,248,214,0.26)');
  path.addColorStop(1, 'rgba(255,246,206,0)');
  g.fillStyle = path;
  g.beginPath();
  g.moveTo(W * 0.60, HOR); g.lineTo(W * 0.76, HOR);
  g.lineTo(W * 0.96, H); g.lineTo(W * 0.40, H);
  g.closePath(); g.fill();
  // Glass: a rim shadow, and a diagonal reflection across the pane.
  const vig = g.createRadialGradient(W / 2, H / 2, W * 0.26, W / 2, H / 2, W * 0.52);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(12,16,22,0.62)');
  g.fillStyle = vig; g.fillRect(0, 0, W, H);
  g.save();
  g.beginPath(); g.arc(W / 2, H / 2, W * 0.5, 0, Math.PI * 2); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.13)';
  g.beginPath();
  g.moveTo(0, H * 0.66); g.lineTo(W * 0.52, 0); g.lineTo(W * 0.76, 0); g.lineTo(0, H * 0.94);
  g.closePath(); g.fill();
  g.restore();
}
// Looking glass. Three.js gives a MeshStandardMaterial nothing to reflect in
// an interior, so a mirror painted as one flat grey is a sheet of card. What
// sells it is the CONTENT of a reflection at a glance: a bright band where the
// deckhead is, a dark one where the carpet is, and a sheen across the pane.
const mirrorTex = canvasTex(128, 256, (g, W, H) => {
  const gl = g.createLinearGradient(0, 0, 0, H);
  gl.addColorStop(0.00, '#cfd8d8');
  gl.addColorStop(0.16, '#e6e4d6');   // the lit deckhead
  gl.addColorStop(0.34, '#b9c2c2');
  gl.addColorStop(0.62, '#8a8478');   // the panelled dado opposite
  gl.addColorStop(0.78, '#6a5a4c');
  gl.addColorStop(1.00, '#4a3c36');   // carpet
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.beginPath();
  g.moveTo(0, H * 0.78); g.lineTo(W * 0.72, 0); g.lineTo(W, 0); g.lineTo(0, H);
  g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,246,220,0.20)';
  g.fillRect(0, H * 0.13, W, H * 0.05);
}, 1, 1);

const portholeDayTex = canvasTex(256, 256, (g, W, H) => paintPortholeView(g, W, H, false));
const portholeNightTex = canvasTex(256, 256, (g, W, H) => paintPortholeView(g, W, H, true));

// The corridor runner. Its two gold stripes are drawn at fixed U, so on the
// corridor's floor slab they run fore-and-aft down the middle of the ship —
// which is what a runner does. Repeat is 1 across (one runner, not six) and 6
// along, so the medallions march away from you down the coursive.
const corridorCarpetTex = canvasTex(128, 256, (g, W, H) => {
  g.fillStyle = '#2f4257';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#8d6f3a';
  g.fillRect(W * 0.14, 0, W * 0.07, H);
  g.fillRect(W * 0.79, 0, W * 0.07, H);
  for (let j = 0; j < 8; j++) {
    g.fillStyle = 'rgba(200,168,96,0.22)';
    g.beginPath();
    g.arc(W / 2, (j + 0.5) * H / 8, 16, 0, Math.PI * 2);
    g.fill();
  }
}, 1, 6);
console.log('[cruise] textures initialized');

// A wrapped paper label. The design is drawn twice across the canvas so that
// however the bottle happens to be turned on the shelf, a whole label — not a
// seam — faces the room.
function bottleLabel(top, name, sub, paper, ink, accent) {
  return canvasMat(512, 256, (g, W, H) => {
    for (let p = 0; p < 2; p++) {
      const x = p * W / 2 + W / 4, w = W / 2;
      g.fillStyle = paper;
      g.fillRect(p * W / 2, 0, w, H);
      g.strokeStyle = accent;
      g.lineWidth = 7;
      g.strokeRect(p * W / 2 + 16, 14, w - 32, H - 28);
      g.lineWidth = 2;
      g.strokeRect(p * W / 2 + 27, 25, w - 54, H - 50);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = accent;
      g.font = 'bold 21px Georgia, "Times New Roman", serif';
      g.fillText(top, x, 54);
      g.fillStyle = ink;
      g.font = 'bold 46px Georgia, "Times New Roman", serif';
      g.fillText(name, x, 116);
      g.fillStyle = accent;
      g.fillRect(x - 62, 146, 124, 3);
      g.fillStyle = ink;
      g.font = 'italic 21px Georgia, "Times New Roman", serif';
      g.fillText(sub, x, 180);
      g.font = '15px Georgia, "Times New Roman", serif';
      g.fillText('70 CL · 40% VOL', x, 214);
    }
  }, { roughness: 0.76, side: THREE.FrontSide });
}

// Brushed marine stainless steel for ship railings and deck fittings.
// Instead of a flat plain grey color, authentic nautical steel shows subtle
// longitudinal brush lines along the tube, anisotropic specular sheen,
// and smooth cylindrical light reflection catching the sun and sky.
const steelTex = canvasTex(512, 512, (g, W, H) => {
  g.fillStyle = '#b6bec6';
  g.fillRect(0, 0, W, H);

  let s = 51092;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  // Soft satin gradient bands across circumference
  for (let x = 0; x < W; x += 32) {
    const band = g.createLinearGradient(x, 0, x + 32, 0);
    const delta = (rand() - 0.5) * 0.07;
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, delta > 0 ? `rgba(255,255,255,${delta})` : `rgba(0,0,0,${-delta})`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band;
    g.fillRect(x, 0, 32, H);
  }

  // Hairline longitudinal brushed streaks along V (axis of the tube)
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rand() * W);
    const bright = rand() > 0.45;
    const alpha = 0.02 + rand() * 0.05;
    g.fillStyle = bright ? `rgba(255,255,255,${alpha})` : `rgba(32,40,50,${alpha * 0.75})`;
    g.fillRect(x, 0, 1 + (rand() > 0.82 ? 1 : 0), H);
  }
}, 1, 4);

const steelNormalTex = (() => {
  const W = 512, H = 512;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  const imgData = g.createImageData(W, H);
  const data = imgData.data;

  // Longitudinal brushed grain along V: micro-grooves across circumference U
  let s = 92831;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const nxTable = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const chatter = (rand() - 0.5) * 0.22;
    const wave = Math.sin(x * 0.08) * 0.05;
    nxTable[x] = chatter + wave;
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const nx = nxTable[x];
      const ny = Math.sin(y * 0.05 + x * 0.02) * 0.03;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));

      data[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  g.putImageData(imgData, 0, 0);

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 4);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
})();

const steelRoughnessTex = canvasTex(512, 512, (g, W, H) => {
  // Base roughness ~ 0.22 (56 in 0-255) for lustrous satin specular sheen
  g.fillStyle = '#383838';
  g.fillRect(0, 0, W, H);

  let s = 77134;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  // Subtle anisotropic streaks varying between high polish and satin
  for (let i = 0; i < 550; i++) {
    const x = Math.floor(rand() * W);
    const bright = rand() > 0.5;
    const alpha = 0.03 + rand() * 0.07;
    g.fillStyle = bright ? `rgba(80,80,80,${alpha})` : `rgba(15,15,15,${alpha})`;
    g.fillRect(x, 0, 1 + (rand() > 0.85 ? 1 : 0), H);
  }
}, 1, 4);

const M = {
  // --- Hull and structure --------------------------------------------------
  // Topsides. Authentic ocean liner steel hull with plate strakes, weld relief,
  // rivets, pillowing ("oil-canning"), and satin marine paint response.
  hullNavy: new THREE.MeshStandardMaterial({
    map: hullPlateTex,
    normalMap: hullPlateNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: hullPlateRoughness,
    roughness: 0.85,
    metalness: 0.10,
    envMapIntensity: 1.25,
  }),
  funnelNavy: new THREE.MeshStandardMaterial({ color: 0x24557f, roughness: 0.5, metalness: 0.06 }),
  hullBoot: new THREE.MeshStandardMaterial({
    color: 0xa8362f,
    normalMap: hullPlateNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.65,
    metalness: 0.06,
  }),
  hullBelow: new THREE.MeshStandardMaterial({
    color: 0x8a2b2b,
    normalMap: hullPlateNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.72,
    metalness: 0.04,
  }),
  white: new THREE.MeshStandardMaterial({
    normalMap: concreteN, normalScale: new THREE.Vector2(0.25, 0.25),
    color: 0xf2ece0, roughness: 0.72, metalness: 0.04,
  }),
  cream: new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.8 }),
  teak: new THREE.MeshStandardMaterial({ map: teakTex, bumpMap: teakRelief, bumpScale: 0.008, roughness: 0.82, metalness: 0 }),
  // The stair needs face-aware UVs: using the deck's horizontal projection on
  // its risers collapses Y and stretches one scanline over the whole face.
  stairTeak: new THREE.MeshStandardMaterial({
    map: teakTex, bumpMap: teakRelief, bumpScale: 0.006,
    color: 0xf4eadc, roughness: 0.86, metalness: 0,
  }),
  benchWood: new THREE.MeshStandardMaterial({ map: woodA, normalMap: woodN,
    normalScale: new THREE.Vector2(0.18, 0.18), color: 0xcba77a, roughness: 0.54 }),
  benchMetal: new THREE.MeshStandardMaterial({ color: 0x465760, roughness: 0.42, metalness: 0.55 }),
  steel: new THREE.MeshStandardMaterial({
    map: steelTex,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: steelRoughnessTex,
    color: 0xc4cbd2,
    roughness: 0.22,
    metalness: 0.94,
    envMapIntensity: 1.4,
  }),
  brass: new THREE.MeshPhysicalMaterial({ clearcoat: .4, clearcoatRoughness: .22, color: 0xd8ae5c, roughness: 0.32, metalness: 0.62 }),
  artDecoEbony: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, color: 0x17100e, roughness: 0.30, metalness: 0.08,
  }),
  black: new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5 }),
  darkWood: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, color: 0x6a4526, roughness: 0.72,
  }),
  midWood: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, color: 0xb08453, roughness: 0.76,
  }),
  mahoganyGloss: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, color: 0x3d1b0d, roughness: 0.38, metalness: 0.05,
  }),
  // Ship's glass. Not a mirror: at high metalness under this map's environment
  // every window went black and the superstructure read as a burnt-out hulk.
  // Ship's glass. Not a mirror, and after dark not a hole either: the emissive
  // is what makes the house read as LIT FROM INSIDE when you are out on the
  // promenade at night, which is the whole silhouette of a liner at sea.
  glass: new THREE.MeshStandardMaterial({
    color: 0x9fc4d8, roughness: 0.08, metalness: 0.1,
    emissive: 0xffd98a, emissiveIntensity: 0,
    transparent: true, opacity: 0.30, depthWrite: false,
  }),

  // --- Soft furnishing -----------------------------------------------------
  parquet: new THREE.MeshPhysicalMaterial({ map: parquetTex, normalMap: parquetNormal, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: parquetRoughness, roughness: 0.72, clearcoat: 0.28, clearcoatRoughness: 0.38 }),
  casinoCarpet: new THREE.MeshStandardMaterial({ map: casinoCarpetTex, roughness: 0.95 }),
  atriumRug: new THREE.MeshStandardMaterial({
    map: atriumRugTex, bumpMap: weaveTex, bumpScale: 0.006,
    roughness: 0.96, metalness: 0,
  }),
  cabinCarpet: new THREE.MeshStandardMaterial({ map: cabinCarpetTex, roughness: 0.96 }),
  corridorCarpet: new THREE.MeshStandardMaterial({ map: corridorCarpetTex, roughness: 0.95 }),
  baize: new THREE.MeshStandardMaterial({ color: 0x14603c, roughness: 0.93 }),
  palmLeaf: new THREE.MeshStandardMaterial({
    color: 0x245d32, roughness: 0.88, side: THREE.DoubleSide,
  }),
  palmLeafLight: new THREE.MeshStandardMaterial({
    color: 0x3f7d43, roughness: 0.9, side: THREE.DoubleSide,
  }),
  palmTrunk: new THREE.MeshStandardMaterial({
    map: palmBarkA, normalMap: palmBarkN, color: 0x8b6844, roughness: 0.96,
  }),
  potCeramic: new THREE.MeshStandardMaterial({
    color: 0xb8aaa0, roughness: 0.32, metalness: 0.03,
  }),
  potRim: new THREE.MeshStandardMaterial({
    color: 0xd1c6bc, roughness: 0.25, metalness: 0.04,
  }),
  potSoil: new THREE.MeshStandardMaterial({ color: 0x24170f, roughness: 1 }),
  rouletteFelt: new THREE.MeshStandardMaterial({ map: rouletteFeltTex, roughness: 0.92 }),
  blackjackFelt: new THREE.MeshStandardMaterial({ map: blackjackFeltTex, roughness: 0.92 }),
  pokerFelt: new THREE.MeshStandardMaterial({ map: pokerFeltTex, roughness: 0.92 }),
  velvetRed: new THREE.MeshStandardMaterial({ color: 0x7a1f2c, roughness: 0.9 }),
  // Backing behind the mosaic panels: a dark wine so the window glass never
  // reads through a bay, and a gap at a pilaster looks like lining, not sea.
  casinoFriezeBack: new THREE.MeshStandardMaterial({ color: 0x4a121c, roughness: 0.9 }),
  casinoFriezeKlimt: new THREE.MeshStandardMaterial({
    map: casinoFriezeKlimtTex, bumpMap: casinoFriezeBump, bumpScale: 0.016,
    roughness: 0.48, metalness: 0.22,
    emissive: 0x3a2710, emissiveMap: casinoFriezeKlimtTex, emissiveIntensity: 0.42,
  }),
  casinoFriezeKandinsky: new THREE.MeshStandardMaterial({
    map: casinoFriezeKandinskyTex, bumpMap: casinoFriezeBump, bumpScale: 0.016,
    roughness: 0.48, metalness: 0.22,
    emissive: 0x3a2710, emissiveMap: casinoFriezeKandinskyTex, emissiveIntensity: 0.42,
  }),
  casinoCoffer: new THREE.MeshStandardMaterial({
    map: casinoCofferTex, roughness: 0.78, metalness: 0.06,
    emissive: 0x2a1c08, emissiveMap: casinoCofferTex, emissiveIntensity: 0.55,
  }),
  velvetGold: new THREE.MeshStandardMaterial({ color: 0xb8913f, roughness: 0.72, metalness: 0.2 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.92 }),
  duvet: new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.94 }),
  pillow: new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.95 }),
  bedRunner: new THREE.MeshStandardMaterial({ color: 0x1d3d5c, roughness: 0.82 }),
  towel: new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.95 }),
  cushionTeal: new THREE.MeshStandardMaterial({ color: 0x2c6b78, roughness: 0.88 }),
  poolCushion: new THREE.MeshPhysicalMaterial({
    map: poolCanvasTex, bumpMap: weaveTex, bumpScale: 0.009,
    color: 0xffffff, roughness: 0.86, metalness: 0,
    sheen: 0.34, sheenColor: new THREE.Color(0x85c4c5), sheenRoughness: 0.82,
  }),
  poolTowel: new THREE.MeshPhysicalMaterial({
    map: poolTowelTex, bumpMap: weaveTex, bumpScale: 0.014,
    color: 0xffffff, roughness: 0.97, metalness: 0,
    sheen: 0.18, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.95,
  }),
  poolFrame: new THREE.MeshStandardMaterial({
    color: 0xe2e8e9, roughness: 0.28, metalness: 0.68,
  }),
  parasolNavy: new THREE.MeshPhysicalMaterial({
    map: parasolNavyTex, bumpMap: parasolWeaveTex, bumpScale: 0.010,
    color: 0xffffff, roughness: 0.88, metalness: 0,
    sheen: 0.38, sheenColor: new THREE.Color(0x8fb6d0), sheenRoughness: 0.82,
    side: THREE.DoubleSide,
  }),
  parasolRed: new THREE.MeshPhysicalMaterial({
    map: parasolRedTex, bumpMap: parasolWeaveTex, bumpScale: 0.010,
    color: 0xffffff, roughness: 0.89, metalness: 0,
    sheen: 0.34, sheenColor: new THREE.Color(0xe6a095), sheenRoughness: 0.84,
    side: THREE.DoubleSide,
  }),
  // The lido bar is a small night-time landmark rather than a pale beach
  // umbrella. A dark enamelled roof holds its silhouette against the sky;
  // the ivory soffit and brass edge stay readable from beneath it.
  lidoRoof: new THREE.MeshPhysicalMaterial({
    color: 0x24495c, roughness: 0.42, metalness: 0.26,
    clearcoat: 0.34, clearcoatRoughness: 0.38,
  }),
  lidoSoffit: new THREE.MeshStandardMaterial({
    color: 0xd8c9ad, roughness: 0.82, metalness: 0.02,
  }),
  lidoFascia: new THREE.MeshStandardMaterial({
    color: 0x102d3e, roughness: 0.48, metalness: 0.20,
  }),
  lidoShade: new THREE.MeshStandardMaterial({
    color: 0x19394a, roughness: 0.34, metalness: 0.38,
  }),
  lidoBulb: new THREE.MeshStandardMaterial({
    color: 0xfff4dc, emissive: 0xffb45b, emissiveIntensity: 0.18,
    roughness: 0.18,
  }),
  garlandWire: new THREE.MeshStandardMaterial({
    color: 0x17191c, roughness: 0.82, metalness: 0.08,
  }),
  garlandRed: new THREE.MeshStandardMaterial({
    color: 0xff4b45, emissive: 0xff261c, emissiveIntensity: 0.22, roughness: 0.22,
  }),
  garlandGold: new THREE.MeshStandardMaterial({
    color: 0xffc857, emissive: 0xff8a22, emissiveIntensity: 0.22, roughness: 0.22,
  }),
  garlandGreen: new THREE.MeshStandardMaterial({
    color: 0x65e08a, emissive: 0x24b657, emissiveIntensity: 0.22, roughness: 0.22,
  }),
  garlandBlue: new THREE.MeshStandardMaterial({
    color: 0x55cfff, emissive: 0x1f86ff, emissiveIntensity: 0.22, roughness: 0.22,
  }),
  garlandPink: new THREE.MeshStandardMaterial({
    color: 0xff77cf, emissive: 0xff38a8, emissiveIntensity: 0.22, roughness: 0.22,
  }),
  // A deliberately narrow additive streak. At bottle scale the environment
  // reflection alone disappears; this catches the pendant line as a crisp
  // curved glint without making the whole bottle self-luminous.
  bottleGlint: new THREE.MeshBasicMaterial({
    color: 0xeaf8ff, transparent: true, opacity: 0.50,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }),
  leatherBurgundy: new THREE.MeshStandardMaterial({ color: 0x4a121c, roughness: 0.48, metalness: 0.06 }),
  leatherBlack: new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.45, metalness: 0.05 }),

  // --- Casino Royale gaming tokens, plaques & bar glassware ----------------
  goldPlaque: new THREE.MeshStandardMaterial({ color: 0xe5c158, roughness: 0.22, metalness: 0.82 }),
  rubyPlaque: new THREE.MeshStandardMaterial({ color: 0xd91438, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }),
  emeraldPlaque: new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }),
  blackChip: new THREE.MeshStandardMaterial({ color: 0x18181c, roughness: 0.58 }),
  blueChip: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.58 }),
  greenChip: new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.58 }),
  redChip: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.58 }),
  feltGreen: new THREE.MeshStandardMaterial({ color: 0x0f7a43, roughness: 0.4, metalness: 0.08, emissive: 0x064e3b, emissiveIntensity: 0.3 }),
  amberBottle: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x78350f, emissiveIntensity: 0.4 }),
  emeraldBottle: new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x064e3b, emissiveIntensity: 0.4 }),
  rubyBottle: new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x881337, emissiveIntensity: 0.4 }),
  sapphireBottle: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x1e3a8a, emissiveIntensity: 0.4 }),
  crystalGlass: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.55 }),
  champagneGold: new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25, metalness: 0.75 }),
  goldTrim: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.26, metalness: 0.78 }),

  // --- Back-bar bottles ----------------------------------------------------
  // Bottle glass is one lathed wall drawn DoubleSide with depth writing off:
  // the far wall shows through the near one, so the tint doubles up around
  // the silhouette the way real glass does, and the instances of a shelf full
  // of bottles never punch holes in each other. The liquid inside is a
  // separate opaque mesh, which three always draws before the transparent
  // pass — that ordering is what lets you see spirit through glass.
  glassFlint: new THREE.MeshPhysicalMaterial({ color: 0xe6f0ee, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.04, ior: 1.5, envMapIntensity: 1.7 }),
  // Stemware: a single lathed wall, so it needs both faces and must not
  // write depth over the drink standing inside it.
  crystalCut: new THREE.MeshPhysicalMaterial({ color: 0xf2f8ff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.52, envMapIntensity: 1.9 }),
  glassAmberDark: new THREE.MeshPhysicalMaterial({ color: 0x5a3212, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5, envMapIntensity: 1.5 }),
  glassBottleGreen: new THREE.MeshPhysicalMaterial({ color: 0x15442a, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5, envMapIntensity: 1.5 }),
  glassDeadLeaf: new THREE.MeshPhysicalMaterial({ color: 0x2b2a12, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.5, envMapIntensity: 1.4 }),
  glassCobalt: new THREE.MeshPhysicalMaterial({ color: 0x123a72, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5, envMapIntensity: 1.6 }),
  glassSmoke: new THREE.MeshPhysicalMaterial({ color: 0x14171b, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.5, envMapIntensity: 1.4 }),

  // The spirit itself: opaque, glossy, faintly lit so the shelf strips behind
  // the bottles read as light coming through the liquid.
  liqWhisky: new THREE.MeshStandardMaterial({ color: 0x9a5511, roughness: 0.08, metalness: 0.05, emissive: 0x5a2c05, emissiveIntensity: 0.35 }),
  liqCognac: new THREE.MeshStandardMaterial({ color: 0x7e3608, roughness: 0.08, metalness: 0.05, emissive: 0x4a1d04, emissiveIntensity: 0.35 }),
  liqRum: new THREE.MeshStandardMaterial({ color: 0x53240d, roughness: 0.1, metalness: 0.05, emissive: 0x2e1206, emissiveIntensity: 0.3 }),
  liqRedWine: new THREE.MeshStandardMaterial({ color: 0x460a18, roughness: 0.12, metalness: 0.05, emissive: 0x2a0510, emissiveIntensity: 0.25 }),
  liqClear: new THREE.MeshStandardMaterial({ color: 0xdfeaf0, roughness: 0.04, metalness: 0.08, emissive: 0x6f8894, emissiveIntensity: 0.28 }),
  liqGin: new THREE.MeshStandardMaterial({ color: 0xd7e8d2, roughness: 0.05, metalness: 0.08, emissive: 0x63805e, emissiveIntensity: 0.28 }),
  liqCuracao: new THREE.MeshStandardMaterial({ color: 0x0f6fc4, roughness: 0.06, metalness: 0.06, emissive: 0x073a68, emissiveIntensity: 0.4 }),
  liqCampari: new THREE.MeshStandardMaterial({ color: 0xa8102c, roughness: 0.07, metalness: 0.06, emissive: 0x5e0817, emissiveIntensity: 0.42 }),
  liqAbsinthe: new THREE.MeshStandardMaterial({ color: 0x3f8f2c, roughness: 0.07, metalness: 0.06, emissive: 0x1f4a14, emissiveIntensity: 0.4 }),
  liqChampagne: new THREE.MeshStandardMaterial({ color: 0xd9bd6a, roughness: 0.06, metalness: 0.06, emissive: 0x7a5c1a, emissiveIntensity: 0.4 }),

  // Capsules, foils and corks over the neck.
  foilBlack: new THREE.MeshStandardMaterial({ color: 0x0e0e12, roughness: 0.4, metalness: 0.25 }),
  foilBurgundy: new THREE.MeshStandardMaterial({ color: 0x6b0f1e, roughness: 0.38, metalness: 0.3 }),
  foilGold: new THREE.MeshStandardMaterial({ color: 0xe0bd63, roughness: 0.24, metalness: 0.85 }),
  foilSilver: new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.22, metalness: 0.85 }),
  cork: new THREE.MeshStandardMaterial({ color: 0xb8894f, roughness: 0.88 }),
  pourSpout: new THREE.MeshStandardMaterial({ color: 0xd7dde2, roughness: 0.3, metalness: 0.7 }),

  // Printed labels.
  labelScotch: bottleLabel('SINGLE MALT', 'ROYALE', 'Aged 18 Years', '#f2e4c4', '#2b1a08', '#8d6a22'),
  labelBourbon: bottleLabel('KENTUCKY', 'ABYSS', 'Straight Bourbon', '#1b1208', '#f0d9a4', '#c79a3c'),
  labelCognac: bottleLabel('FINE CHAMPAGNE', 'MARÉE', 'X.O. Cognac', '#12100c', '#e9cf95', '#b08b34'),
  labelVodka: bottleLabel('DISTILLED', 'NEVA', 'Triple Filtered', '#eef5fb', '#12283d', '#2f6ea8'),
  labelGin: bottleLabel('LONDON DRY', 'ATOLL', 'Botanical Gin', '#e7f1e4', '#12331d', '#2f7a45'),
  labelWine: bottleLabel('GRAND CRU', 'CLARET', 'Mise en Bouteille', '#f4ecd8', '#3a0d16', '#8a1c2c'),
  labelChampagne: bottleLabel('BRUT', 'CUVÉE', 'Millésime 2019', '#12100a', '#f2dda0', '#c9a24a'),
  labelLiqueur: bottleLabel('APERITIVO', 'ROSSO', 'Bitter Liqueur', '#f6efe2', '#8a0c1e', '#c2352c'),

  // --- Lit things ----------------------------------------------------------
  lamp: new THREE.MeshStandardMaterial({
    color: 0xfff0cc, emissive: 0xffdf9e, emissiveIntensity: 0.9, roughness: 0.4,
  }),
  warmLamp: new THREE.MeshStandardMaterial({
    color: 0xffedd5, emissive: 0xffaa44, emissiveIntensity: 1.5, roughness: 0.3,
  }),
  warmLampBright: new THREE.MeshStandardMaterial({
    color: 0xfffaf0, emissive: 0xffc870, emissiveIntensity: 2.2, roughness: 0.2,
  }),
  neonPink: new THREE.MeshStandardMaterial({
    color: 0xff5fbf, emissive: 0xff4fb0, emissiveIntensity: 1.6, roughness: 0.4,
  }),
  neonCyan: new THREE.MeshStandardMaterial({
    color: 0x5fe8ff, emissive: 0x4fd8ff, emissiveIntensity: 1.6, roughness: 0.4,
  }),

  // --- Pool ----------------------------------------------------------------
  poolTile: new THREE.MeshStandardMaterial({
    map: poolTileTex,
    normalMap: poolTileNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: poolTileRoughness,
    roughness: 0.18,
    metalness: 0.03,
  }),
  poolCoping: new THREE.MeshStandardMaterial({ color: 0xeae2d2, roughness: 0.7 }),
  poolLight: new THREE.MeshStandardMaterial({
    color: 0xaef2fc,
    emissive: 0x18d2ee,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.10,
  }),

  // --- Safety equipment ----------------------------------------------------
  // The orange is deliberately warm and slightly desaturated: it stays
  // legible in daylight without becoming a pair of flat neon blobs.
  boatOrange: new THREE.MeshStandardMaterial({ color: 0xe76528, roughness: 0.56, metalness: 0.02 }),
  boatOrangeLight: new THREE.MeshStandardMaterial({ color: 0xffa45a, roughness: 0.48, metalness: 0.01 }),
  boatWindow: new THREE.MeshStandardMaterial({
    color: 0x173b55, roughness: 0.16, metalness: 0.18,
    emissive: 0x061522, emissiveIntensity: 0.22,
  }),
  boatRubber: new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.78 }),
  boatRope: new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.94 }),

  // --- The ballroom, Edwardian ---------------------------------------------
  // Carved oak, cream plaster and water-gilt bronze: the three materials the
  // whole room is made of, and the reason it reads as 1912 rather than as the
  // casino with the lights turned up. The oaks are the shared wood maps under
  // three different stains, so the panelling, the chairs and the stage all
  // came out of the same tree.
  oakDark: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, normalScale: new THREE.Vector2(0.4, 0.4),
    color: 0x53341c, roughness: 0.52, metalness: 0.03,
  }),
  oakMid: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0x7d5228, roughness: 0.5, metalness: 0.03,
  }),
  oakPale: new THREE.MeshStandardMaterial({
    map: woodA, normalMap: woodN, normalScale: new THREE.Vector2(0.3, 0.3),
    color: 0xa9793f, roughness: 0.48, metalness: 0.03,
  }),
  // Plaster, not the hull's white: warmer, flatter, and with none of the
  // concrete normal map — under a chandelier that map read as stucco render.
  plasterCream: new THREE.MeshStandardMaterial({
    color: 0xe8dabb, roughness: 0.88, emissive: 0x30230f, emissiveIntensity: 1,
  }),
  plasterShade: new THREE.MeshStandardMaterial({
    color: 0xd2bf9b, roughness: 0.9, emissive: 0x2a1d0c, emissiveIntensity: 1,
  }),
  // Gilding. Two of them, because real gilt bronze has a burnished face and a
  // shadowed one, and a single flat gold turns every moulding into a stripe.
  // Gilding. Metalness is deliberately LOW for gold: this map's environment
  // intensity is 0.55 by day and 0.14 at night, and a metal with nothing to
  // reflect renders as dark grey — at 0.85 every gilt bead, capital and rib in
  // the ballroom came out the colour of lead. Half-metal plus a warm emissive
  // is what actually reads as water gilding under candlelight.
  gilt: new THREE.MeshPhysicalMaterial({
    clearcoat: .3, clearcoatRoughness: .19,
    color: 0xcaa338, roughness: 0.34, metalness: 0.45,
    emissive: 0x2b1e06, emissiveIntensity: 1,
  }),
  giltPale: new THREE.MeshStandardMaterial({
    color: 0xedd89e, roughness: 0.3, metalness: 0.38,
    emissive: 0x33280c, emissiveIntensity: 1,
  }),
  ballCarpet: new THREE.MeshStandardMaterial({ map: ballCarpetTex, roughness: 0.96 }),
  velvetCrimson: new THREE.MeshStandardMaterial({ color: 0x5d1421, roughness: 0.94 }),
  velvetCrimsonDeep: new THREE.MeshStandardMaterial({ color: 0x3a0b13, roughness: 0.95 }),
  leatherGreen: new THREE.MeshStandardMaterial({ color: 0x1d4433, roughness: 0.46, metalness: 0.05 }),
  silverPlate: new THREE.MeshStandardMaterial({ color: 0xdde2e8, roughness: 0.2, metalness: 0.82 }),
  // Candle light. Held at a fixed intensity rather than joining M.lamp on the
  // day/night dimmer: the point of this room is that the candles are lit at
  // noon, with the drapes half drawn over the sea.
  candleWax: new THREE.MeshStandardMaterial({ color: 0xf5ead2, roughness: 0.72 }),
  // A silk sconce shade with a candle inside it. Given the plaster's colour it
  // read as a paper cup: a shade is lit from WITHIN, so it carries its own
  // warm emissive or it is just a cone.
  silkShade: new THREE.MeshStandardMaterial({
    color: 0xf4dcae, roughness: 0.62, emissive: 0xb06a18, emissiveIntensity: 0.75,
    side: THREE.DoubleSide,
  }),
  // Table linen under candlelight, not laundry: M.linen at 0xf6f1e4 made every
  // cloth in the room a white drum.
  clothIvory: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.93 }),
  candleFlame: new THREE.MeshStandardMaterial({
    color: 0xfff3d0, emissive: 0xffb545, emissiveIntensity: 2.6, roughness: 0.3,
  }),
  // The dome and the alcove lights. DoubleSide because you stand UNDER the
  // dome and look up at its inner face; front faces only and the ceiling
  // simply had a hole in it.
  // The same glass hung across the window band, where it has the sea behind it
  // rather than a ceiling: transparent enough to keep the horizon, warm enough
  // that what arrives is candle-coloured. depthWrite off for the reason
  // M.glass has it off — a transparent panel that writes depth punches a hole
  // in the sea behind it.
  leadedWindow: new THREE.MeshStandardMaterial({
    map: leadedGlassTex, emissiveMap: leadedGlassTex,
    emissive: 0xffffff, emissiveIntensity: 0.22,
    roughness: 0.3, metalness: 0.04, side: THREE.DoubleSide,
    transparent: true, opacity: 0.88, depthWrite: false,
  }),
  leadedGlass: new THREE.MeshStandardMaterial({
    map: leadedGlassTex, emissiveMap: leadedGlassTex,
    emissive: 0xffffff, emissiveIntensity: 0.85,
    roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide,
  }),

  // --- Cabin 214 -----------------------------------------------------------
  // The suite's own kit. Kept separate from the ballroom's oaks: this is a
  // 1930s stateroom, not a 1912 saloon, and the difference is entirely in the
  // veneers — burr walnut and bleached maple with gilt banding, not stained
  // oak and gesso.
  walnutBurr: new THREE.MeshStandardMaterial({
    map: burrWalnutTex, normalMap: woodN, normalScale: new THREE.Vector2(0.22, 0.22),
    color: 0xd8c0a4, roughness: 0.36, metalness: 0.04,
  }),
  maple: new THREE.MeshStandardMaterial({
    map: mapleTex, normalMap: woodN, normalScale: new THREE.Vector2(0.18, 0.18),
    color: 0xe8dcc6, roughness: 0.40, metalness: 0.03,
  }),
  // The panelled dado. One panel per texture repeat, so the material carries
  // the whole joint — stile, banding, field and bevel — and the wall costs one
  // thin box per panel instead of five.
  cabinPanel: new THREE.MeshStandardMaterial({
    map: cabinPanelTex, roughness: 0.34, metalness: 0.04,
  }),
  // Parchment silk above the rail. It carries a faint warm emissive of its own
  // so the upper wall never goes to a flat grey when the cove lights are the
  // only thing burning.
  cabinSilk: new THREE.MeshStandardMaterial({
    map: cabinSilkTex, roughness: 0.88,
    emissive: 0x281c0c, emissiveIntensity: 1,
  }),
  cabinRug: new THREE.MeshStandardMaterial({ map: cabinRugTex, roughness: 0.95 }),
  counterpane: new THREE.MeshStandardMaterial({ map: counterpaneTex, roughness: 0.9 }),
  // The deckhead. Warmer and flatter than the hull's white — a stateroom
  // ceiling is painted plaster under concealed light, not enamelled steel.
  cabinDeckhead: new THREE.MeshStandardMaterial({
    color: 0xd6c5a2, roughness: 0.94, emissive: 0x181005, emissiveIntensity: 1,
  }),
  // Polished brass, brighter than M.brass: the porthole ring, the dogs and the
  // lamp stems are the only things in the room anyone looks at up close.
  brassPolished: new THREE.MeshStandardMaterial({
    color: 0xe6c274, roughness: 0.22, metalness: 0.72,
    emissive: 0x2a1d06, emissiveIntensity: 1,
  }),
  brassDark: new THREE.MeshStandardMaterial({
    color: 0x8a6a30, roughness: 0.42, metalness: 0.6,
  }),
  // The view through the glass. The map is swapped between the day and the
  // night plate by setCruiseTime; the emissive is the same map, so the disc
  // carries its own light and stays a WINDOW rather than a dark coin when the
  // cabin's own lamps are the only source.
  portholeView: new THREE.MeshStandardMaterial({
    map: portholeDayTex, emissiveMap: portholeDayTex,
    emissive: 0xffffff, emissiveIntensity: 0.55,
    roughness: 0.14, metalness: 0.05, side: THREE.DoubleSide,
  }),
  // A real looking glass, not the ship's window glass: the old cabin used
  // M.glass for its mirror, which is why the wall over the desk was a sheet of
  // pale blue.
  // A looking glass. Metalness stays LOW for the reason M.gilt's does: this
  // map runs environmentIntensity at 0.55 by day and 0.14 at night, and a
  // mirror with nothing to reflect renders BLACK — at 0.9 the dressing table's
  // triple glass was three navy holes cut in the forward bulkhead.
  mirrorGlass: new THREE.MeshStandardMaterial({
    map: mirrorTex, color: 0xd6e2e2, roughness: 0.10, metalness: 0.28,
    emissive: 0x2a3236, emissiveIntensity: 1, side: THREE.DoubleSide,
  }),
  // Upholstery. Rose-taupe velvet against the carpet's aubergine, and a
  // bottle-green leather for the writing chair.
  velvetRose: new THREE.MeshStandardMaterial({ color: 0x7c4148, roughness: 0.93 }),
  velvetRoseDeep: new THREE.MeshStandardMaterial({ color: 0x4e262c, roughness: 0.94 }),
  // Steamer-trunk leather and its canvas, for the luggage at the foot.
  trunkLeather: new THREE.MeshStandardMaterial({ color: 0x5c3a22, roughness: 0.58 }),
  trunkCanvas: new THREE.MeshStandardMaterial({ color: 0xc4ad82, roughness: 0.94 }),
};

// PBR calibration for ship/atrium architectural glass & HDR neon accents
// (preserving custom water, wood, carpet & hull shaders untouched).
M.glass = upgradeToPhysicalGlass(M.glass, {
  transmission: 0,
  transparent: true,
  opacity: 0.30,
  depthWrite: false,
  roughness: 0.08,
  ior: 1.52,
  envMapIntensity: 1.35,
});
M.glass.emissive.setHex(0xffd98a);
M.glass.emissiveIntensity = 0;

M.crystalGlass = upgradeToPhysicalGlass(M.crystalGlass, {
  transmission: 0,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  roughness: 0.05,
  ior: 1.52,
  envMapIntensity: 1.5,
});

calibrateHDRNeon(M.neonPink, 1.6);
calibrateHDRNeon(M.neonCyan, 1.6);
calibrateHDRNeon(M.poolLight, 0.35);

for (const mat of Object.values(M)) {
  if (mat) cruiseExtraDisposables.push(mat);
}

// ---------------------------------------------------------------------------
// Instancing kit — the villa's vocabulary, unchanged across all six maps.
// Anything the player must collide with goes through emit()/flushKits(), which
// is what puts it under `world` where cityBoxes.js can find it.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// BACK-BAR BOTTLES
//
// A cylinder on a shelf reads as a cardboard tube. What makes a bottle a
// bottle is its profile: the straight body, the shoulder that turns in, the
// long neck, the lip. LatheGeometry spins one array of points into exactly
// that, so a whole family of bottles costs a single geometry and still
// instances like every other prop on this ship — no downloaded GLB, no
// licence to carry, nothing to load before the casino can open.
//
// Points run bottom to top, normalised to unit height and a 0.5 max radius,
// so shape() scales a family to any bottle size. The wall is a single surface
// drawn DoubleSide rather than a shell with thickness: cheaper, and the far
// wall showing through the near one is what darkens the silhouette the way
// real glass does.
// ---------------------------------------------------------------------------
function latheGeo(points, segments = 20) {
  return withUV2(new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)), segments));
}

// A parasol is not a shallow pyramid. Each of its eight cloth panels follows
// a curved rib: fairly taut near the crown, then dropping more decisively into
// the outer binding. Panel vertices are deliberately duplicated at the seams,
// keeping the ribs readable while the twelve radial rings make the underside
// visibly bowed instead of one flat triangular board.
function parasolCanopyGeometry(radialSteps = 12) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const panels = 8;
  for (let panel = 0; panel < panels; panel++) {
    const first = positions.length / 3;
    for (let ring = 0; ring <= radialSteps; ring++) {
      const t = ring / radialSteps;
      const radius = 0.5 * t;
      const y = Math.pow(1 - t, 0.68);
      for (let side = 0; side < 2; side++) {
        const u = (panel + side) / panels;
        const a = u * Math.PI * 2;
        positions.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
        uvs.push(u, t);
      }
    }
    for (let ring = 0; ring < radialSteps; ring++) {
      const a = first + ring * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (ring === 0) indices.push(a, c, d);
      else indices.push(a, c, d, a, d, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return withUV2(geometry);
}
const BOTTLE_PROFILES = {
  // Bourbon and scotch: broad body, a shoulder that turns in fast, short neck.
  whisky: [[0, 0], [0.44, 0], [0.5, 0.04], [0.5, 0.47], [0.49, 0.55], [0.40, 0.63],
    [0.26, 0.70], [0.175, 0.75], [0.16, 0.90], [0.175, 0.94], [0.20, 0.97],
    [0.195, 1.0], [0.15, 0.99]],
  // Bordeaux: punted base, high square shoulder, long neck.
  wine: [[0, 0.035], [0.30, 0.012], [0.46, 0], [0.5, 0.03], [0.5, 0.50], [0.49, 0.55],
    [0.41, 0.61], [0.27, 0.67], [0.185, 0.71], [0.17, 0.90], [0.18, 0.945],
    [0.205, 0.975], [0.20, 1.0], [0.16, 0.99]],
  // Champagne: heavier glass, a shoulder that slopes all the way, fat neck.
  champagne: [[0, 0.05], [0.30, 0.015], [0.47, 0], [0.5, 0.04], [0.5, 0.43], [0.49, 0.50],
    [0.44, 0.58], [0.34, 0.66], [0.25, 0.73], [0.215, 0.80], [0.21, 0.92],
    [0.235, 0.96], [0.23, 1.0], [0.19, 0.99]],
  // Cognac decanter: belly low down, everything above it tapering to the neck.
  decanter: [[0, 0], [0.32, 0], [0.42, 0.05], [0.5, 0.19], [0.5, 0.33], [0.45, 0.46],
    [0.32, 0.57], [0.21, 0.65], [0.175, 0.71], [0.17, 0.87], [0.20, 0.93],
    [0.195, 1.0], [0.155, 0.99]],
  // Vodka and gin: tall, slim, shoulders carried high, stubby neck.
  vodka: [[0, 0], [0.42, 0], [0.47, 0.03], [0.47, 0.62], [0.46, 0.68], [0.39, 0.76],
    [0.26, 0.83], [0.20, 0.87], [0.195, 0.955], [0.22, 0.985], [0.215, 1.0],
    [0.175, 0.99]],
  // Vermouth and liqueurs: squat body, generous shoulder, long thin neck.
  liqueur: [[0, 0], [0.45, 0], [0.5, 0.04], [0.5, 0.38], [0.47, 0.48], [0.35, 0.59],
    [0.23, 0.67], [0.175, 0.73], [0.165, 0.91], [0.19, 0.95], [0.185, 1.0],
    [0.15, 0.99]],
};
// Counter glassware. Single-wall profiles again — a stem this thin never needs
// two surfaces, and the bowl reads from the rim curve alone.
const GLASS_PROFILES = {
  coupe: [[0, 0], [0.30, 0], [0.28, 0.03], [0.07, 0.07], [0.06, 0.42], [0.13, 0.50],
    [0.28, 0.60], [0.41, 0.74], [0.48, 0.90], [0.5, 1.0]],
  martini: [[0, 0], [0.30, 0], [0.28, 0.03], [0.06, 0.07], [0.055, 0.46], [0.10, 0.52],
    [0.5, 1.0]],
  flute: [[0, 0], [0.26, 0], [0.24, 0.03], [0.05, 0.07], [0.05, 0.34], [0.13, 0.44],
    [0.22, 0.58], [0.26, 0.74], [0.27, 1.0]],
  tumbler: [[0, 0], [0.44, 0], [0.46, 0.05], [0.45, 0.14], [0.42, 0.55], [0.44, 0.90],
    [0.45, 1.0]],
};

const G = {
  box: withUV2(new THREE.BoxGeometry(1, 1, 1)),
  cyl: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 16)),
  cylBase: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0)),
  cyl32: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 32)),
  cyl64: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 64)),
  pipeZ: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 16).rotateX(Math.PI / 2)),
  sphere: withUV2(new THREE.SphereGeometry(0.5, 16, 12)),
  card: withUV2(new THREE.PlaneGeometry(1, 1)),
  cone: withUV2(new THREE.ConeGeometry(0.5, 1, 16).translate(0, 0.5, 0)),
  canopy: withUV2(new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0)),
  parasolCanopy: parasolCanopyGeometry(),
  torus: withUV2(new THREE.TorusGeometry(0.5, 0.08, 8, 24).rotateX(Math.PI / 2)),
  // Half a capsule on its side: the lifeboats, and the model in the office.
  hull: withUV2(new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    .rotateX(Math.PI)),
  // A whole capsule on its side: the enclosed lifeboats. Rounded at both
  // ends, so bow-on down the promenade it still reads as a boat instead of
  // the flat-cut plank a stacked hull-plus-lid shows from that angle.
  lifeboat: withUV2(new THREE.CapsuleGeometry(0.5, 1, 4, 12).rotateX(Math.PI / 2)),
  // Low rounded cabin laid over the hull. Keeping it as a second primitive
  // gives the boat a readable shoulder and leaves room for the side windows,
  // rather than turning the whole rescue craft into one orange blob.
  lifeboatCabin: withUV2(new THREE.CapsuleGeometry(0.5, 1.1, 4, 12).rotateX(Math.PI / 2)),
  // A funnel is not a cylinder — it rakes aft and is oval in plan.
  funnel: withUV2(new THREE.CylinderGeometry(0.42, 0.5, 1, 20)),

  // Back-bar glassware, lathed from the profiles above.
  bottleWhisky: latheGeo(BOTTLE_PROFILES.whisky),
  bottleWine: latheGeo(BOTTLE_PROFILES.wine),
  bottleChampagne: latheGeo(BOTTLE_PROFILES.champagne),
  bottleDecanter: latheGeo(BOTTLE_PROFILES.decanter),
  bottleVodka: latheGeo(BOTTLE_PROFILES.vodka),
  bottleLiqueur: latheGeo(BOTTLE_PROFILES.liqueur),
  coupeGlass: latheGeo(GLASS_PROFILES.coupe, 18),
  martiniGlass: latheGeo(GLASS_PROFILES.martini, 18),
  fluteGlass: latheGeo(GLASS_PROFILES.flute, 18),
  tumblerGlass: latheGeo(GLASS_PROFILES.tumbler, 18),
  // Open-ended band: the wrapped paper label, sitting a hair off the body.
  labelBand: withUV2(new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true)
    .translate(0, 0.5, 0)),
  // Neck capsule / foil, and the pour spouts on the working bottles.
  capBand: withUV2(new THREE.CylinderGeometry(0.5, 0.52, 1, 16).translate(0, 0.5, 0)),
};

// A tapered, gently arched palm frond. The segmented silhouette catches light
// like a real leaf and avoids the intersecting rectangular cards used before.
function palmFrondGeometry() {
  const segments = 10;
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const width = 0.02 + 0.16 * Math.pow(Math.sin(Math.PI * t), 0.7);
    const y = 0.15 * Math.sin(Math.PI * t) - 0.34 * t * t;
    for (const side of [-1, 1]) {
      positions.push(side * width, y, t);
      uvs.push(side < 0 ? 0 : 1, t);
    }
    if (i < segments) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return withUV2(geo);
}
G.palmFrond = palmFrondGeometry();
G.palmTrunk = withUV2(new THREE.CylinderGeometry(0.36, 0.5, 1, 14).translate(0, 0.5, 0));
G.plantPot = withUV2(new THREE.CylinderGeometry(0.43, 0.34, 1, 32));

// --- The ballroom's own primitives -------------------------------------------
// An upper hemisphere, used for the saloon dome. Hung under the deckhead and
// seen from below — which is why the material it takes is DoubleSide.
G.domeUp = withUV2(new THREE.SphereGeometry(0.5, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2));
// A thin gilt ring: chandelier tiers, dome ribs, jardinière bands.
G.ring = withUV2(new THREE.TorusGeometry(0.5, 0.035, 6, 32).rotateX(Math.PI / 2));
// A cut-crystal drop. An octahedron catches a chandelier's light in facets the
// way a sphere never does, and costs eight triangles to do it.
G.crystalDrop = withUV2(new THREE.OctahedronGeometry(0.5));
// A turned baluster, lathed from a profile rather than stacked out of boxes:
// the entrance balustrade has 40 of them and stacked they were 200 instances.
G.baluster = withUV2(new THREE.LatheGeometry([
  [0.20, 0.00], [0.20, 0.05], [0.13, 0.09], [0.13, 0.14], [0.17, 0.20],
  [0.10, 0.30], [0.075, 0.44], [0.115, 0.56], [0.15, 0.68], [0.13, 0.80],
  [0.085, 0.86], [0.085, 0.92], [0.16, 0.96], [0.16, 1.00], [0.0, 1.00],
].map(([r, y]) => new THREE.Vector2(r, y)), 14));
// A shallow flute-and-fillet column shaft. Twenty sides reads as fluting from
// three metres away, which is as close as anyone gets to these.
G.columnShaft = withUV2(new THREE.CylinderGeometry(0.5, 0.53, 1, 20).translate(0, 0.5, 0));

// --- Cabin 214's own primitives ----------------------------------------------
// A flat disc, front face only. The porthole glass and its brass deadlight: a
// cylinder CAP's UVs run round the axis, so a sea-and-sky view mapped onto one
// arrives on its side and spinning — a circle's run straight across it.
G.disc = withUV2(new THREE.CircleGeometry(0.5, 32));
// A tapered Deco leg: fat at the top, narrow at the foot, hung from its top
// face so a leg is placed by the thing it holds up rather than by the floor.
G.taperLeg = withUV2(new THREE.CylinderGeometry(0.5, 0.28, 1, 10).translate(0, -0.5, 0));

// --- Realistic Casino Royale furniture primitives -------------------------
// Classical turned gaming table pedestal column
G.pedestalCol = latheGeo([
  [0.34, 0.00], [0.34, 0.05], [0.28, 0.09], [0.22, 0.14],
  [0.18, 0.35], [0.17, 0.55], [0.21, 0.75], [0.26, 0.85],
  [0.32, 0.92], [0.32, 1.00], [0.00, 1.00]
], 24);

// Turned bun foot for luxury Chesterfield sofas and club armchairs
G.bunFoot = latheGeo([
  [0.05, 0.00], [0.12, 0.02], [0.16, 0.06], [0.17, 0.12],
  [0.14, 0.18], [0.09, 0.22], [0.11, 0.25], [0.00, 0.25]
], 16);

// Flared weighted bell base and pedestal for casino bar and slot stools
G.stoolPedestal = latheGeo([
  [0.26, 0.00], [0.26, 0.04], [0.18, 0.08], [0.07, 0.12],
  [0.05, 0.38], [0.07, 0.40], [0.05, 0.42], [0.05, 0.72],
  [0.08, 0.76], [0.16, 0.78], [0.00, 0.78]
], 20);

// Contoured domed plush velvet seat cushion with waterfall edge. Profile runs
// bottom to top like the other lathes: listed top-down, the faces wound
// inward and the dome culled away, leaving a red rim round the brass pedestal
// cap that the seated guests appeared to perch on.
G.domedCushion = latheGeo([
  [0.00, 0.00], [0.22, 0.00], [0.24, 0.02], [0.25, 0.06],
  [0.24, 0.12], [0.20, 0.16], [0.12, 0.175], [0.00, 0.18]
], 24);

// Sculpted trestle foot with rounded capsule ends
G.trestleFoot = (() => {
  const shape = new THREE.Shape();
  const halfW = 0.20, halfL = 0.55, r = 0.20;
  shape.moveTo(-halfW, halfL - r);
  shape.absarc(0, halfL - r, r, Math.PI, 0, true);
  shape.lineTo(halfW, -halfL + r);
  shape.absarc(0, -halfL + r, r, 0, Math.PI, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.10, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.025, bevelThickness: 0.025
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return withUV2(geo);
})();

// Blackjack & Baccarat table geometries (curved player bow, rounded corners, soft bolster)
const _bjGeos = (() => {
  const w = 3.8, halfW = w / 2;
  const dealerZ = 0.82, playerZ = -1.05, cornerR = 0.35;

  const outerShape = new THREE.Shape();
  outerShape.moveTo(-halfW + cornerR, dealerZ);
  outerShape.lineTo(halfW - cornerR, dealerZ);
  outerShape.quadraticCurveTo(halfW, dealerZ, halfW, dealerZ - cornerR);
  outerShape.bezierCurveTo(halfW, 0.1, halfW * 0.72, playerZ, 0, playerZ);
  outerShape.bezierCurveTo(-halfW * 0.72, playerZ, -halfW, 0.1, -halfW, dealerZ - cornerR);
  outerShape.quadraticCurveTo(-halfW, dealerZ, -halfW + cornerR, dealerZ);

  const bolster = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.08, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.05, bevelThickness: 0.05
  });
  bolster.rotateX(-Math.PI / 2);
  bolster.center();

  const inW = halfW - 0.18, inDZ = dealerZ - 0.14, inPZ = playerZ + 0.18, inCornerR = 0.22;
  const innerShape = new THREE.Shape();
  innerShape.moveTo(-inW + inCornerR, inDZ);
  innerShape.lineTo(inW - inCornerR, inDZ);
  innerShape.quadraticCurveTo(inW, inDZ, inW, inDZ - inCornerR);
  innerShape.bezierCurveTo(inW, 0.1, inW * 0.72, inPZ, 0, inPZ);
  innerShape.bezierCurveTo(-inW * 0.72, inPZ, -inW, 0.1, -inW, inDZ - inCornerR);
  innerShape.quadraticCurveTo(-inW, inDZ, -inW + inCornerR, inDZ);

  const felt = new THREE.ShapeGeometry(innerShape, 24);
  felt.rotateX(-Math.PI / 2);
  felt.center();
  const pos = felt.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    uvs[i * 2] = (px / inW) * 0.5 + 0.5;
    uvs[i * 2 + 1] = (pz / (inDZ - inPZ)) + 0.5;
  }
  felt.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  felt.computeVertexNormals();

  const apron = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.10, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.02, bevelThickness: 0.02
  });
  apron.rotateX(-Math.PI / 2);
  apron.center();

  return { bolster: withUV2(bolster), felt: withUV2(felt), apron: withUV2(apron) };
})();
G.bjBolster = _bjGeos.bolster;
G.bjFelt = _bjGeos.felt;
G.bjApron = _bjGeos.apron;

// VIP Texas Hold'em Poker table geometries (continuous stadium racetrack oval, plush bolster)
const _pokerGeos = (() => {
  const halfW = 2.2, halfD = 1.3, endR = halfD, straightW = halfW - endR;

  const outerShape = new THREE.Shape();
  outerShape.moveTo(-straightW, halfD);
  outerShape.lineTo(straightW, halfD);
  outerShape.absarc(straightW, 0, endR, Math.PI / 2, -Math.PI / 2, true);
  outerShape.lineTo(-straightW, -halfD);
  outerShape.absarc(-straightW, 0, endR, -Math.PI / 2, Math.PI / 2, true);

  const bolster = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.09, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.06, bevelThickness: 0.06
  });
  bolster.rotateX(-Math.PI / 2);
  bolster.center();

  const inD = halfD - 0.20, inEndR = inD, inStraightW = halfW - 0.20 - inEndR;
  const innerShape = new THREE.Shape();
  innerShape.moveTo(-inStraightW, inD);
  innerShape.lineTo(inStraightW, inD);
  innerShape.absarc(inStraightW, 0, inEndR, Math.PI / 2, -Math.PI / 2, true);
  innerShape.lineTo(-inStraightW, -inD);
  innerShape.absarc(-inStraightW, 0, inEndR, -Math.PI / 2, Math.PI / 2, true);

  const felt = new THREE.ShapeGeometry(innerShape, 32);
  felt.rotateX(-Math.PI / 2);
  felt.center();
  const pos = felt.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  const totalW = (inStraightW + inEndR) * 2;
  const totalD = inD * 2;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    uvs[i * 2] = (px + totalW / 2) / totalW;
    uvs[i * 2 + 1] = (pz + totalD / 2) / totalD;
  }
  felt.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  felt.computeVertexNormals();

  const apron = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.12, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.02, bevelThickness: 0.02
  });
  apron.rotateX(-Math.PI / 2);
  apron.center();

  return { bolster: withUV2(bolster), felt: withUV2(felt), apron: withUV2(apron) };
})();
G.pokerBolster = _pokerGeos.bolster;
G.pokerFelt = _pokerGeos.felt;
G.pokerApron = _pokerGeos.apron;

// European Roulette table geometries (rounded wheel bow end, long betting table body)
const _rouletteGeos = (() => {
  const halfW = 1.7, backZ = -2.6, frontZ = 0.9, wheelR = halfW, cornerR = 0.35;

  const shape = new THREE.Shape();
  shape.moveTo(-halfW + cornerR, backZ);
  shape.lineTo(halfW - cornerR, backZ);
  shape.quadraticCurveTo(halfW, backZ, halfW, backZ + cornerR);
  shape.lineTo(halfW, frontZ);
  shape.absarc(0, frontZ, wheelR, 0, Math.PI, false);
  shape.lineTo(-halfW, backZ + cornerR);
  shape.quadraticCurveTo(-halfW, backZ, -halfW + cornerR, backZ);

  const bolster = new THREE.ExtrudeGeometry(shape, {
    depth: 0.09, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.05, bevelThickness: 0.05
  });
  bolster.rotateX(-Math.PI / 2);
  bolster.center();

  const apron = new THREE.ExtrudeGeometry(shape, {
    depth: 0.10, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.02, bevelThickness: 0.02
  });
  apron.rotateX(-Math.PI / 2);
  apron.center();

  return { bolster: withUV2(bolster), apron: withUV2(apron) };
})();
G.rouletteBolster = _rouletteGeos.bolster;
G.rouletteApron = _rouletteGeos.apron;

// Luxury VIP club armchair primitives
G.chairCushion = (() => {
  const shape = new THREE.Shape();
  const w = 0.62, d = 0.58, r = 0.15;
  shape.moveTo(-w / 2 + r, -d / 2);
  shape.lineTo(w / 2 - r, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  shape.lineTo(w / 2, d / 2 - r);
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  shape.lineTo(-w / 2 + r, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  shape.lineTo(-w / 2, -d / 2 + r);
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12, bevelEnabled: true, bevelSegments: 4, bevelSize: 0.035, bevelThickness: 0.035
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return withUV2(geo);
})();

G.chairBack = (() => {
  // Curved barrel tub backrest
  const shape = new THREE.Shape();
  const outerR = 0.38, innerR = 0.28;
  shape.absarc(0, 0, outerR, 0, Math.PI, false);
  shape.lineTo(-innerR, 0);
  shape.absarc(0, 0, innerR, Math.PI, 0, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.54, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.03, bevelThickness: 0.03
  });
  geo.center();
  return withUV2(geo);
})();

// Chesterfield luxury sofa rounded cushion
G.sofaCushion = (() => {
  const shape = new THREE.Shape();
  const w = 1.30, d = 0.88, r = 0.16;
  shape.moveTo(-w / 2 + r, -d / 2);
  shape.lineTo(w / 2 - r, -d / 2);
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  shape.lineTo(w / 2, d / 2 - r);
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  shape.lineTo(-w / 2 + r, d / 2);
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  shape.lineTo(-w / 2, -d / 2 + r);
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16, bevelEnabled: true, bevelSegments: 4, bevelSize: 0.04, bevelThickness: 0.04
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return withUV2(geo);
})();

// Curved crown marquee topper for slot machines
G.slotTopper = (() => {
  const geo = new THREE.CylinderGeometry(0.38, 0.38, 0.74, 18, 1, false, 0, Math.PI);
  geo.rotateZ(Math.PI / 2);
  return withUV2(geo);
})();
for (const geo of Object.values(G)) {
  if (geo) cruiseExtraDisposables.push(geo);
}


// Project deck UVs in metres, so seams align across differently sized slabs.
M.teak.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    vec4 deckPosition = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      deckPosition = instanceMatrix * deckPosition;
    #endif
    deckPosition = modelMatrix * deckPosition;
    vMapUv = deckPosition.xz / vec2(1.44, 4.0);
    vBumpMapUv = vMapUv;
  `);
};
M.teak.customProgramCacheKey = () => 'teak-world-metres-v1';

// Project hull UVs in world metres so steel plate courses, sheer curve,
// weld seams and rivets align seamlessly across all stations, flare, and bulwark panels.
function setupHullShader(material, cacheKey) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec4 hullPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        hullPosition = instanceMatrix * hullPosition;
      #endif
      hullPosition = modelMatrix * hullPosition;

      vec3 hullFace = abs(normal);
      float sheer = max(0.0, hullPosition.z / 95.0);
      sheer = sheer * sheer * 1.6;
      float effY = hullPosition.y - sheer;

      vec2 projUv;
      if (hullFace.y > hullFace.x && hullFace.y > hullFace.z) {
        // Horizontal capping / deck edge:
        projUv = vec2(hullPosition.z / 4.8, hullPosition.x / 5.4);
      } else if (hullFace.z >= hullFace.x) {
        // Stem and transom (fore & aft vertical faces):
        projUv = vec2(hullPosition.x / 4.8, effY / 5.4);
      } else {
        // Hull sides & bulwark (port & starboard vertical faces):
        projUv = vec2(hullPosition.z / 4.8, effY / 5.4);
      }

      #ifdef USE_MAP
        vMapUv = projUv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = projUv;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = projUv;
      #endif
    `);
  };
  material.customProgramCacheKey = () => cacheKey;
}
setupHullShader(M.hullNavy, 'cruise-hull-navy-realistic-v1');
setupHullShader(M.hullBoot, 'cruise-hull-boot-realistic-v1');
setupHullShader(M.hullBelow, 'cruise-hull-below-realistic-v1');

// Exterior stair joinery uses the same teak as the deck, but laid as it would
// be by a shipwright. Treads remain fore-and-aft; the riser boards run across
// the full stair width, while the closed stringer faces follow the flight.
// BoxGeometry duplicates vertices at every edge, so selecting the projection
// from the local face normal stays crisp and does not blend UVs round corners.
M.stairTeak.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
    #include <uv_vertex>
    vec4 stairPosition = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      stairPosition = instanceMatrix * stairPosition;
    #endif
    stairPosition = modelMatrix * stairPosition;

    vec3 stairFace = abs(normal);
    if (stairFace.y > stairFace.x && stairFace.y > stairFace.z) {
      // Tread: narrow boards across X, their grain running along Z.
      vMapUv = stairPosition.xz / vec2(1.44, 4.0);
    } else if (stairFace.z >= stairFace.x) {
      // Riser: turn the boards 90 degrees so their grain runs across X.
      vMapUv = stairPosition.yx / vec2(1.44, 4.0);
    } else {
      // Stringer/side: boards follow the direction of the flight.
      vMapUv = stairPosition.yz / vec2(1.44, 4.0);
    }
    vBumpMapUv = vMapUv;
  `);
};
M.stairTeak.customProgramCacheKey = () => 'teak-stair-face-projection-v1';

// World-space floor sampling keeps boards and carpet patterns continuous at
// thresholds, stairwell cuts and slab boundaries. Runner borders retain local U.
for (const [name, width, length] of [
  ['parquet', 3.2, 3.2], ['casinoCarpet', 3.0, 3.0],
  ['ballCarpet', 3.6, 3.6], ['cabinCarpet', 2.4, 2.4],
  ['corridorCarpet', 1.0, 3.2],
]) {
  const material = M[name];
  if (name !== 'parquet') {
    material.bumpMap = weaveTex;
    material.bumpScale = 0.003;
  }
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec4 floorPosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        floorPosition = instanceMatrix * floorPosition;
      #endif
      floorPosition = modelMatrix * floorPosition;
      vMapUv = floorPosition.xz / vec2(${width.toFixed(2)}, ${length.toFixed(2)});
      ${name === 'corridorCarpet' ? 'vMapUv.x = uv.x;' : ''}
      ${name === 'parquet' ? 'vNormalMapUv = vMapUv; vRoughnessMapUv = vMapUv;' : 'vBumpMapUv = floorPosition.xz / 0.32;'}
    `);
  };
  material.customProgramCacheKey = () => `cruise-floor-${name}-v1`;
}

// World-space mosaic tile mapping and underwater dancing caustics on pool basin
const poolTileUniforms = {
  uTime: { value: 0 },
  uCausticMap: { value: poolCausticTex },
  uCausticStrength: { value: 1.2 },
  uPoolWaterY: { value: 0 },
  uNightGlow: { value: 0.0 },
};

M.poolTile.onBeforeCompile = shader => {
  shader.uniforms.uTime = poolTileUniforms.uTime;
  shader.uniforms.uCausticMap = poolTileUniforms.uCausticMap;
  shader.uniforms.uCausticStrength = poolTileUniforms.uCausticStrength;
  shader.uniforms.uPoolWaterY = poolTileUniforms.uPoolWaterY;
  shader.uniforms.uNightGlow = poolTileUniforms.uNightGlow;

  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `
      #include <common>
      varying vec3 vTileWorldPos;
      varying vec3 vTileWorldNormal;
    `)
    .replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec4 tilePosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        tilePosition = instanceMatrix * tilePosition;
      #endif
      tilePosition = modelMatrix * tilePosition;

      vec3 tileFace = abs(normal);
      if (tileFace.y > tileFace.x && tileFace.y > tileFace.z) {
        vMapUv = tilePosition.xz / 1.0;
      } else if (tileFace.z >= tileFace.x) {
        vMapUv = tilePosition.xy / 1.0;
      } else {
        vMapUv = tilePosition.zy / 1.0;
      }
      vNormalMapUv = vMapUv;
      vRoughnessMapUv = vMapUv;
    `)
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec4 wp = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
      #endif
      vTileWorldPos = (modelMatrix * wp).xyz;
      vec3 wn = normal;
      #ifdef USE_INSTANCING
        wn = mat3(instanceMatrix) * wn;
      #endif
      vTileWorldNormal = normalize(mat3(modelMatrix) * wn);
    `);

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `
      #include <common>
      uniform float uTime;
      uniform sampler2D uCausticMap;
      uniform float uCausticStrength;
      uniform float uPoolWaterY;
      uniform float uNightGlow;
      varying vec3 vTileWorldPos;
      varying vec3 vTileWorldNormal;
    `)
    .replace('#include <opaque_fragment>', `
      #include <opaque_fragment>
      // Caustics are projected along each face's own plane. Projecting the
      // walls with world XZ like the floor made the pattern constant down
      // the wall: animated vertical streaks along the whole basin.
      float submerged = smoothstep(0.0, 0.12, uPoolWaterY - vTileWorldPos.y);
      if (submerged > 0.0) {
        vec3 an = abs(normalize(vTileWorldNormal));
        bool isFloor = an.y > 0.6;
        vec2 cBase = isFloor ? vTileWorldPos.xz
          : (an.x > an.z ? vTileWorldPos.zy : vTileWorldPos.xy) * vec2(1.0, 1.6);
        vec2 cUv1 = cBase * 0.45 + vec2(uTime * 0.040, uTime * 0.026);
        vec2 cUv2 = cBase * 0.70 + vec2(-uTime * 0.034, uTime * 0.048);
        float c1 = texture2D(uCausticMap, cUv1).r;
        float c2 = texture2D(uCausticMap, cUv2).g;
        float causticVal = pow(min(c1, c2) * 2.2, 1.4);
        // Light refracted from the surface reaches the floor focused; on a
        // wall it grazes, so it is fainter and fades out under the waterline.
        float faceGain = isFloor ? 1.0 : 0.35 * smoothstep(0.05, 0.45, uPoolWaterY - vTileWorldPos.y);
        float depthFactor = clamp((uPoolWaterY - vTileWorldPos.y) / 0.85, 0.2, 1.0);
        outgoingLight += vec3(0.32, 0.88, 0.98) * causticVal * depthFactor * faceGain * submerged * uCausticStrength;
        // Underwater absorption: the deeper the tile, the more it turns teal.
        float absorb = clamp((uPoolWaterY - vTileWorldPos.y) / 1.1, 0.0, 1.0) * submerged;
        outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.55, 0.88, 0.96), absorb * 0.6);
        if (uNightGlow > 0.01) {
          outgoingLight += vec3(0.04, 0.48, 0.65) * uNightGlow * submerged * (0.5 + 0.5 * causticVal);
        }
      }
      gl_FragColor = vec4(outgoingLight, diffuseColor.a);
    `);
};
M.poolTile.customProgramCacheKey = () => 'cruise-pool-tile-mosaic-v2';

for (const name of ['velvetRed', 'cushionTeal', 'leatherBurgundy']) {
  M[name].bumpMap = weaveTex;
  M[name].bumpScale = 0.002;
}

// Rounded timber with bevels measured in metres, shared by all bench instances.
function benchTimber(width, height, length, r = 0.012) {
  const outline = new THREE.Shape();
  outline.moveTo(-width / 2 + r, -height / 2 + r);
  outline.lineTo(width / 2 - r, -height / 2 + r);
  outline.lineTo(width / 2 - r, height / 2 - r);
  outline.lineTo(-width / 2 + r, height / 2 - r);
  outline.closePath();
  const geo = new THREE.ExtrudeGeometry(outline, { depth: length - 2 * r,
    bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, steps: 1 });
  geo.translate(0, 0, -length / 2 + r);
  return withUV2(geo);
}
const benchSeatSlat = benchTimber(0.095, 0.055, 2.2);
const benchBackSlat = benchTimber(0.055, 0.10, 2.2);
const benchArm = benchTimber(0.57, 0.055, 0.075);

// Shared rounded cushions and joinery keep furnishing geometry instanced.
const loungeSeat = benchTimber(0.86, 0.20, 0.82, 0.065);
const loungeBack = benchTimber(0.86, 0.62, 0.24, 0.075);
const loungeArm = benchTimber(0.23, 0.43, 1.02, 0.085);
const loungePillow = benchTimber(0.40, 0.39, 0.16, 0.06);
const poolLoungerMattress = benchTimber(0.68, 0.075, 1.18, 0.03);
const poolLoungerBackPad = benchTimber(0.68, 0.075, 0.66, 0.03);
const poolLoungerPillow = benchTimber(0.46, 0.08, 0.26, 0.035);
const poolLoungerTowel = benchTimber(0.56, 0.03, 0.34, 0.012);
const receptionTop = benchTimber(5.6, 0.10, 1.12, 0.035);
const atriumTableTop = benchTimber(1.65, 0.12, 0.88, 0.055);
const atriumTableUnderTop = benchTimber(1.38, 0.07, 0.68, 0.04);
const atriumTableInset = benchTimber(1.24, 0.012, 0.52, 0.025);
function loungeChair(x, z, rotation = 0, seats = 1) {
  atY(0, x, z, rotation, () => {
    const width = seats * 0.9;
    box(M.mahoganyGloss, 0, DECK_Y + 0.23, 0, width + 0.20, 0.16, 0.95);
    for (const dx of [-width / 2, width / 2]) for (const dz of [-0.34, 0.34]) {
      shape(G.taperLeg, M.mahoganyGloss, dx, DECK_Y + 0.24, dz, 0.10, 0.23, 0.10);
      shape(G.cyl, M.brass, dx, DECK_Y + 0.055, dz, 0.085, 0.075, 0.085);
    }
    for (let i = 0; i < seats; i++) {
      const cx = (i - (seats - 1) / 2) * 0.9;
      shape(loungeSeat, M.velvetRed, cx, DECK_Y + 0.40, -0.05, 1, 1, 1);
      shape(loungeBack, M.velvetRed, cx, DECK_Y + 0.73, 0.36, 1, 1, 1, { rx: -0.10 });
      for (const dx of [-0.23, 0.23])
        shape(G.sphere, M.leatherBurgundy, cx + dx, DECK_Y + 0.78, 0.225, 0.032, 0.032, 0.018);
      if (i % 2 === 0)
        shape(loungePillow, M.cushionTeal, cx + 0.17, DECK_Y + 0.63, 0.08, 1, 1, 1, { rx: -0.20, rz: 0.12 });
    }
    for (const dx of [-1, 1])
      shape(loungeArm, M.velvetRed, dx * (width / 2 + 0.09), DECK_Y + 0.57, 0, 1, 1, 1);
  });
}

const kits = new Map();
function emit(geo, mat, item) {
  const key = `${geo.uuid}|${mat.uuid}`;
  let k = kits.get(key);
  if (!k) kits.set(key, (k = { geo, mat, items: [], propFlags: [], groundOnlyFlags: [] }));
  k.items.push(item);
  k.propFlags.push(PROP);
  k.groundOnlyFlags.push(GROUND_ONLY);
}
function addInstancedPrimitive(geometry, material, items, propFlags, groundOnlyFlags) {
  if (!items.length) return null;
  const im = new THREE.InstancedMesh(geometry, material, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const gx = Math.max(1e-6, bb.max.x - bb.min.x);
  const gy = Math.max(1e-6, bb.max.y - bb.min.y);
  const gz = Math.max(1e-6, bb.max.z - bb.min.z);
  let maxExtent = 0;
  const skipCollide = new Array(items.length);
  let anySkip = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    p.set(it.x, it.y, it.z);
    e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
    q.setFromEuler(e);
    s.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    const ax = gx * Math.abs(s.x), ay = gy * Math.abs(s.y), az = gz * Math.abs(s.z);
    maxExtent = Math.max(maxExtent, ax, ay, az);
    const vol = ax * ay * az;
    const minXZ = Math.min(ax, az);
    const maxDim = Math.max(ax, ay, az);
    // Bottles / crystals / chips, rail posts / chair legs, and bench slats
    // stay drawn but leave the capsule world. Handrails (ay ≈ 12 cm, minXZ
    // ≈ 14 cm) must NOT match — they are what stops you at the deck edge
    // where a station is too short for the slat rule.
    skipCollide[i] = !!(propFlags?.[i] && (
      (maxDim < 0.55 && vol < 0.08) ||
      (ay >= 0.25 && ay <= 1.35 && minXZ < 0.16 && vol < 0.05) ||
      (ay < 0.09 && minXZ < 0.12 && vol < 0.04)
    ));
    if (skipCollide[i]) anySkip = true;
    m.compose(p, q, s);
    im.setMatrixAt(i, m);
  }
  // Tiny joinery does not cast a useful shadow and filling the map with it
  // made the sun's 2048 cascade hitch every frame. Walls, decks, hull,
  // furniture still cast. Same idea for receiving: a bead does not need a
  // shadow map sample.
  im.castShadow = !material.transparent && maxExtent >= 0.55;
  im.receiveShadow = maxExtent >= 0.22;
  im.matrixAutoUpdate = false;
  im.frustumCulled = true;
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  if (propFlags?.some(Boolean)) im.userData.prop = propFlags;
  if (groundOnlyFlags?.some(Boolean)) im.userData.groundOnly = groundOnlyFlags;
  if (anySkip) im.userData.skipCollide = skipCollide;
  world.add(im);
  return im;
}
function flushKits() {
  // Custom world-UV / local-normal shader materials stay instanced and bucketed
  // by vertical deck tier (hold / main / upper) so casino occlusion culls them cleanly.
  // Standard materials emit one InstancedMesh per (geo, mat) for buildCityBoxes(),
  // then consolidate into spatial static assemblies right after AABB extraction.
  for (const k of kits.values()) {
    if (!k.mat.onBeforeCompile || k.items.length < 8) {
      addInstancedPrimitive(k.geo, k.mat, k.items, k.propFlags, k.groundOnlyFlags);
      continue;
    }
    const buckets = new Map();
    for (let i = 0; i < k.items.length; i++) {
      const it = k.items[i];
      const yTier = it.y > CEIL_Y + 0.5 ? 2 : (it.y < DECK_Y - 0.5 ? 0 : 1);
      let b = buckets.get(yTier);
      if (!b) buckets.set(yTier, (b = { items: [], propFlags: [], groundOnlyFlags: [] }));
      b.items.push(it);
      b.propFlags.push(k.propFlags[i]);
      b.groundOnlyFlags.push(k.groundOnlyFlags[i]);
    }
    for (const b of buckets.values())
      addInstancedPrimitive(k.geo, k.mat, b.items, b.propFlags, b.groundOnlyFlags);
  }
  kits.clear();
}

let FX = 0, FZ = 0, FR = 0, LIFT = 0;
function frame(x, z, ry, fn) {
  const px = FX, pz = FZ, pr = FR;
  const c = Math.cos(pr), s = Math.sin(pr);
  FX = px + x * c + z * s;
  FZ = pz - x * s + z * c;
  FR = pr + ry;
  fn();
  FX = px; FZ = pz; FR = pr;
}
// Scenery you walk AROUND rather than ON. Every table, chair, slot machine and
// lounger is a prop: without the flag the ground probe stands the player on the
// roulette table the moment she brushes past it.
let PROP = false, GROUND_ONLY = false;
function prop(fn) {
  const outer = PROP;
  PROP = true;
  fn();
  PROP = outer;
}
// Walkable geometry that supplies a floor but must not push the player's
// horizontal capsule. Used by stairs: their stacked boxes otherwise overlap
// the capsule from behind and shove it over several treads during descent.
function groundOnly(fn) {
  const outer = GROUND_ONLY;
  GROUND_ONLY = true;
  fn();
  GROUND_ONLY = outer;
}
function box(mat, x, y, z, sx, sy, sz, ry = 0) {
  const c = Math.cos(FR), s = Math.sin(FR);
  emit(G.box, mat, {
    x: FX + x * c + z * s, y: y + LIFT, z: FZ - x * s + z * c,
    sx, sy, sz, ry: FR + ry,
  });
}
function shape(geo, mat, x, y, z, sx, sy, sz, rot = {}) {
  const c = Math.cos(FR), s = Math.sin(FR);
  emit(geo, mat, {
    x: FX + x * c + z * s, y: y + LIFT, z: FZ - x * s + z * c,
    sx, sy, sz, ry: FR + (rot.ry || 0), rx: rot.rx || 0, rz: rot.rz || 0,
  });
}
function slab(mat, x0, x1, z0, z1, y0, y1) {
  box(mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2,
    Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
}
// cityBoxes marks any AABB whose footprint exceeds 80 m as NON-COLLIDING —
// a rule written for the city's merged districts that applies silently to
// anything long. This ship is 190 m of long runs, so every wall, rail and
// bulwark that has to stop the player is chopped into lengths it will honour.
function longSlab(mat, x0, x1, z0, z1, y0, y1, maxSpan = 40) {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const span = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const n = Math.max(1, Math.ceil(span / maxSpan));
  if (n === 1) return slab(mat, x0, x1, z0, z1, y0, y1);
  const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1);
  const step = span / n;
  for (let i = 0; i < n; i++) {
    const p = a0 + i * step, q = a0 + (i + 1) * step;
    if (alongX) slab(mat, p, q, z0, z1, y0, y1);
    else slab(mat, x0, x1, p, q, y0, y1);
  }
}
function atY(y, x, z, ry, fn) {
  const prev = LIFT;
  LIFT = y;
  frame(x, z, ry, fn);
  LIFT = prev;
}

// ---------------------------------------------------------------------------
// Plan constants (metres). The ship runs along Z: bow at +Z, stern at -Z, and
// she is making way toward +Z, which is why the wake streams astern and the
// sea's normals scroll the other way.
// ---------------------------------------------------------------------------
const SEA_Y = 0;
const HULL_BOTTOM = -7.6;
const DECK_Y = 8.0;             // promenade deck — the deck you arrive on
const SUP_H = 5.6;              // clear height inside the house
const CEIL_Y = DECK_Y + SUP_H;  // the rooms' ceiling
// The pool deck does NOT sit straight on the ceiling. It stands 1.9 m above it,
// and that void is where the swimming pool actually lives: cut into the deck,
// its basin hangs down into the space between the two. Laid on the ceiling
// slab instead (the first version, at CEIL_Y + 0.6) there was nowhere for the
// basin to go, so the pool was a puddle painted on a solid deck and the tiled
// floor was buried inside the deckhead.
const POOL_Y = CEIL_Y + 1.9;    // pool deck walking surface

const SHIP_L2 = 95;             // half length
const BEAM2 = 17;               // half beam amidships
const SUP_X2 = 13;              // the house, half width
const SUP_Z0 = -60, SUP_Z1 = 62;
const POOL_X2 = 15;             // pool deck overhangs the house by 2 m a side
const POOL_Z0 = -66, POOL_Z1 = 62;

const WALL_T = 0.34;            // bulkhead thickness
const DOOR_W = 2.4;
const DOOR_H = 2.5;

// Rooms, fore to aft. Every one of them is a Z band across the full width of
// the house, which is how these ships are actually laid out and what keeps the
// interior legible: you always know which way the bow is.
const CASINO_Z = [SUP_Z0, -12];
const ATRIUM_Z = [-12, 2];
const CABIN_Z = [2, 18];
const BALL_Z = [18, SUP_Z1];
// Dedicated accommodation deck, inspired by Cunard's separated cabin decks.
// https://www.cunard.com/content/dam/cunard/inventory-assets/ships/QM/9/deck-plans-qm2-feb24.pdf
const CABIN_Y = 3.8;
// Forward end of the lower-deck coursive. Long enough that 216 and 218 sit
// PAST cabin 214's bulkhead (z = 16), not on the suite's own corridor wall.
const CABIN_EXTENSION_Z = 30;
const CABIN_CEIL_Y = DECK_Y - 0.22;
// 4 m stair, starboard face on the 214–218 port wall so the 219–223 alley
// can be the same 6 m wide as that coursive (hull at x = -13 to x = -7).
const CABIN_STAIR = { x0: -7, x1: -3, z0: -4, z1: 6.5, steps: 24 };
// The opening stops at the atrium wall. The lower treads continue beneath
// the restored gallery floor, with clearance under its underside.
const CABIN_OPENING = { ...CABIN_STAIR, z1: ATRIUM_Z[1] - WALL_T / 2 };

// The ARTS STAIR, the atrium's second flight, is the cabin stair turned
// through half a turn: starboard instead of port, and descending FORWARD
// instead of aft. That second mirror is the one that matters. AFT of the
// atrium the lower deck is cabin 214 and its coursive, and a well sunk that
// way drops into somebody's suite. FORWARD there is nothing but hull, under
// the casino, which is where this one goes.
//
// It is a working stair, not a grand one: 20 cm on 36 cm, 29°, one straight
// flight of twelve. The whole drop is taken inside the well, so no tread ever
// passes under the casino floor — that was the trap on this side. The deck is
// only 2.4 m thick here, and a shallow cabin-stair pitch carried on under the
// slab would have left 1.2 m of headroom over the bottom treads.
// The arts are no longer a second copy of the map: they are ROOMS, cut out of
// the solid hull aft of the atrium and under the casino, where the ship is a
// block 34 m across and 6.7 m deep from the tank top to the promenade deck.
// Everything below follows from that one measurement — see cruiseOpera.js for
// what a 20 m Garnier had to give up to become a 5.5 m ship's theatre.
const ARTS_Y = 1.9;                                    // the arts deck's floor
const ARTS_C = 7.45;                                   // and its deckhead
// One flight, 31 risers of 197 on 300, straight from the atrium down into the
// Monet hall. It passes through the deck in its first three treads and then
// simply hangs in the room: by the third step the gallery is in front of you.
const ARTS_STAIR = { x0: 3, x1: 7, zTop: -7.5, zBot: -16.8, steps: 31 };
// The well cut in the atrium's parquet. It is a proper well, not a hatch: you
// can stand at the rail on the promenade deck and look down on the Nymphéas.
const ARTS_OPENING = { x0: ARTS_STAIR.x0, x1: ARTS_STAIR.x1,
  z0: ATRIUM_Z[0] + WALL_T / 2, z1: ARTS_STAIR.zTop };
const ARTS_WALL_X0 = ARTS_STAIR.x0 - WALL_T / 2;
const ARTS_WALL_X1 = ARTS_STAIR.x1 + WALL_T / 2;
// The hold itself. Sixty-five metres of hull, hollowed from the tank top to
// the underside of the teak: gallery, foyer and auditorium all stand in it.
const ARTS_WELL = { x0: -16, x1: 16, z0: -72, z1: -7.0, y: ARTS_Y - 0.3 };
// Is a point down in that hollow? Used for the sea, which has no business
// being drawn while anyone is inside it.
const inArtsHold = (x, y, z) => y < DECK_Y - 0.4
  && x > ARTS_WELL.x0 - 1 && x < ARTS_WELL.x1 + 1
  && z > ARTS_WELL.z0 - 1 && z < ARTS_WELL.z1 + 1;

// Cut the same stairwell out of the structural deck and its floor finishes.
function stairwellSlab(mat, x0, x1, z0, z1, y0, y1) {
  let tiles = [[x0,x1,z0,z1]];
  for (const s of [CABIN_OPENING, ARTS_OPENING]) {
    tiles = tiles.flatMap(([l,r,a,b]) => {
      const L=Math.max(l,s.x0),R=Math.min(r,s.x1),A=Math.max(a,s.z0),B=Math.min(b,s.z1);
      if(L>=R||A>=B)return [[l,r,a,b]];
      return [[l,r,a,A],[l,r,B,b],[l,L,A,B],[R,r,A,B]].filter(([x0,x1,z0,z1])=>x1>x0&&z1>z0);
    });
  }
  for(const [l,r,a,b] of tiles)longSlab(mat,l,r,a,b,y0,y1);
}

// Cabin 214 — the starboard suite, and the way off this ship.
const CAB_X0 = 3.0, CAB_X1 = SUP_X2 - WALL_T;
const CAB_Z0 = 4.0, CAB_Z1 = 16.0;
const BED_X = 8.4, BED_Z = 11.6;         // centre of the mattress
const BED_W = 2.0, BED_L = 2.2;          // across the ship, along the ship
// The surface you lie ON, which is the top of the BEDDING and not the top of
// the mattress. The suite's bed is dressed — a quilted counterpane at +0.7225,
// a turned-down sheet over it at +0.7275, a velvet runner across the foot at
// +0.7525 — and resting the sleeper on the bare linen at +0.66 buried her a
// good 9 cm: the counterpane cut across her hips and the runner swallowed her
// calves. She rests on the turn-down, the topmost layer that runs the whole
// length of her; the velvet runner is a throw and reads as compressing under
// her legs, which is what a throw does.
const BED_TOP = CABIN_Y + 0.7275;

// The hull's half beam at a given station. A liner is parallel-sided over most
// of her length and only fines off at the ends: taper the whole hull and she
// reads as a canoe, which is what the first pass looked like from the pool deck.
function halfBeam(z) {
  const t = z / SHIP_L2;
  if (t > 0.52) {                      // bow — long, fine entry
    const u = (t - 0.52) / 0.48;
    return BEAM2 * Math.max(0.06, 1 - u * u * 0.96);
  }
  if (t < -0.74) {                     // stern — blunt, a transom not a point
    const u = (-t - 0.74) / 0.26;
    return BEAM2 * Math.max(0.44, 1 - u * u * 0.58);
  }
  return BEAM2;
}

// ---------------------------------------------------------------------------
// Hull and the promenade deck.
//
// Built as transverse STATIONS — one box per station gap, each as wide as
// halfBeam says — rather than as one tapered mesh. That is not a shortcut: the
// collision world is a set of AABBs, so a smooth tapered hull would collide as
// its own bounding box and the player would walk on thin air out past the bow.
// Stations give the deck edge a real staircase of boxes that follows the sheer.
// ---------------------------------------------------------------------------
const STATION = 2.5;

// The stations are NOT evenly spaced. Amidships the beam is constant and a
// 2.5 m box is invisible, but over the last 20 m of the bow halfBeam loses
// 1.7 m per station — and at that rate the deck edge, built as Z-aligned
// boxes, read from the foredeck as a flight of white steps with a cross-wall
// closing each one. So the edge line is sampled where it actually bends:
// quarter stations where it turns fastest, half stations through the
// shoulders, full stations along the parallel middle body.
const EDGE = [];
{
  let z = -SHIP_L2;
  while (z < SHIP_L2 - 1e-6) {
    EDGE.push({ z, hb: halfBeam(z) });
    const slope = Math.abs(halfBeam(z + 0.4) - halfBeam(z - 0.4)) / 0.8;
    const step = slope > 0.35 ? STATION / 4 : slope > 0.10 ? STATION / 2 : STATION;
    z = Math.min(z + step, SHIP_L2);
  }
  EDGE.push({ z: SHIP_L2, hb: halfBeam(SHIP_L2) });
}

// Sheer: the deck EDGE lifts toward the bow, the way a real hull does. It is
// the difference between a ship and a barge — but it is carried by the hull
// side, the bulwark and the rail only, NOT by the deck you walk on.
//
// The walking surface stays dead flat at DECK_Y across the whole ship. Given
// the sheer, it did not: by z = 35 the teak stood 22 cm proud of the flat
// floor finishes laid inside the house, and by the ballroom's forward end it
// stood 64 cm proud — so the parquet, the casino carpet and cabin 214's
// carpet were all buried and the forward half of the interior was bare deck
// planking. Sheer is read off the RAIL LINE in profile anyway, which is
// exactly what this still gives.
const sheerAt = (z) => Math.max(0, z / SHIP_L2) ** 2 * 1.6;

// Bulwark: the solid coaming round the deck edge. One ANGLED panel per station
// gap, yawed to that gap's heading and laid nose to tail along the edge line,
// so the joint between two panels IS the line and needs no riser to plug it.
// Panels squared off to Z instead left an open notch at every joint wherever
// the beam changed — sea and sky showing through the ship's own side, and a
// gap a person could walk out through — which the old cross-walls closed at
// the price of the stepped look.
//
// A panel is thickened inboard by the beam its own length loses, so its inner
// face still reaches the teak of the narrower end: the deck and hull below are
// Z-aligned boxes as wide as that narrower end, and without the extra
// thickness a slot of daylight opened between deck and bulwark at the bow.
// It starts at the DECK, not at the sheered edge, for the same reason. This is
// the thing that actually keeps the player aboard, so it is emitted, not a prop.
// Sink the arts stair's pocket into a station of otherwise solid hull. The
// hull is a filled block below the promenade deck — the accommodation deck is
// the one place it is hollow, and that hollow is all aft of the atrium.
function artsWellSlab(mat, x0, x1, z0, z1, y0, y1) {
  const w = ARTS_WELL;
  const a = Math.max(z0, w.z0), b = Math.min(z1, w.z1);
  if (a >= b) return slab(mat, x0, x1, z0, z1, y0, y1);
  if (z0 < a) slab(mat, x0, x1, z0, a, y0, y1);
  if (b < z1) slab(mat, x0, x1, b, z1, y0, y1);
  slab(mat, x0, w.x0, a, b, y0, y1);
  slab(mat, w.x1, x1, a, b, y0, y1);
  slab(mat, w.x0, w.x1, a, b, y0, w.y);    // the pocket stands on this
}

function bulwarkPanel(a, b) {
  const dx = b.hb - a.hb, dz = b.z - a.z;
  const L = Math.hypot(dx, dz);
  const ry = Math.atan2(dx, dz);
  const T = 0.55 + Math.abs(dx);
  const cx = (a.hb + b.hb) / 2 - (dz / L) * (T / 2);   // inboard normal: (-dz, dx) / L
  const cz = (a.z + b.z) / 2 + (dx / L) * (T / 2);
  const y0 = DECK_Y - 0.22, y1 = DECK_Y + sheerAt((a.z + b.z) / 2) + 1.15;
  box(M.hullNavy, cx, (y0 + y1) / 2, cz, T, y1 - y0, L + 0.08, ry);
  box(M.hullNavy, -cx, (y0 + y1) / 2, cz, T, y1 - y0, L + 0.08, -ry);
}

for (let i = 0; i < EDGE.length - 1; i++) {
  const a = EDGE[i], b = EDGE[i + 1];
  const z = a.z, z1 = b.z;
  // The solid part of a station is only as wide as its NARROWER end, so hull
  // and teak both stay inboard of the angled bulwark that caps them. Taking
  // the mid-station beam instead left the deck poking out past the bulwark
  // over open water at the forward end of every station up the bow.
  const hb = Math.min(a.hb, b.hb);
  if (hb < 0.4) continue;

  // Topsides, waterline to the UNDERSIDE of the teak. This is a full-width
  // block — the hull is solid, not a shell — so if its top shares DECK_Y with
  // the teak, the two coplanar faces z-fight and the promenade flickers navy
  // through the planks. Stop the hull at the teak's bottom; the sheer is
  // carried by the bulwark above instead, which is where the eye reads it.
  // Hollow the accommodation volume; retain the hull sides and lower floor.
  const ca = Math.max(z, -5), cb = Math.min(z1, CABIN_EXTENSION_Z);
  if (ca < cb) {
    if (z < ca) artsWellSlab(M.hullNavy, -hb, hb, z, ca, 1.1, DECK_Y - 0.22);
    if (cb < z1) slab(M.hullNavy, -hb, hb, cb, z1, 1.1, DECK_Y - 0.22);
    slab(M.hullNavy, -hb, hb, ca, cb, 1.1, CABIN_Y - 0.22);
    slab(M.hullNavy, -hb, -SUP_X2, ca, cb, CABIN_Y - 0.22, DECK_Y - 0.22);
    slab(M.hullNavy, SUP_X2, hb, ca, cb, CABIN_Y - 0.22, DECK_Y - 0.22);
  } else artsWellSlab(M.hullNavy, -hb, hb, z, z1, 1.1, DECK_Y - 0.22);
  // Boot-topping, the band at the waterline.
  slab(M.hullBoot, -hb - 0.02, hb + 0.02, z, z1, 0.2, 1.1);
  // Below the water: never seen from the deck, but seen from the pool deck
  // looking down through the swell, and its absence read as a floating box.
  slab(M.hullBelow, -hb * 0.94, hb * 0.94, z, z1, HULL_BOTTOM, 0.2);

  // The deck you walk on. Teak, laid flat over the whole plan; the house is
  // built on top of it, so this runs right through under the rooms and their
  // own floor finishes sit 2 cm proud of it.
  stairwellSlab(M.teak, -hb + 0.55, hb - 0.55, z, z1, DECK_Y - 0.22, DECK_Y);

  bulwarkPanel(a, b);
}

// Stem. The forwardmost station still ends in a flat face a couple of metres
// wide, and the two side bulwarks stop short of each other across it — an
// opening at the very bow you could walk straight out of.
{
  const hb = halfBeam(SHIP_L2);
  slab(M.hullNavy, -hb, hb, SHIP_L2 - 0.55, SHIP_L2,
    DECK_Y - 0.22, DECK_Y + sheerAt(SHIP_L2) + 1.15);
  slab(M.hullNavy, -hb, hb, SHIP_L2, SHIP_L2 + 0.8, 1.1, DECK_Y - 0.22);
}

// Transom: cap the stern so the stations do not read as a stack of slices
// when you walk to the rail and look over.
slab(M.hullNavy, -halfBeam(-SHIP_L2), halfBeam(-SHIP_L2), -SHIP_L2 - 1.2, -SHIP_L2,
  0.2, DECK_Y);
slab(M.hullNavy, -halfBeam(-SHIP_L2), halfBeam(-SHIP_L2), -SHIP_L2 - 1.2, -SHIP_L2,
  DECK_Y, DECK_Y + 1.15);

// Bow flare — the topsides swelling outboard as they rise, which is what makes
// a bow read as a bow rather than as a wedge. Emitted as two SIDE bands, not as
// one full-width slab: full width it roofed the whole foredeck a metre above
// the deck, and walking forward meant climbing an invisible step onto it.
// The bands ride the same edge line as the bulwark above them. Laid Z-aligned
// they stood a metre proud of it at the forward end of every station, and the
// bow carried a row of navy shelves you could see from the rail.
const FLARE_Z0 = SHIP_L2 - 22;
for (let i = 0; i < EDGE.length - 1; i++) {
  const a = EDGE[i], b = EDGE[i + 1];
  if (a.z < FLARE_Z0) continue;
  const dx = b.hb - a.hb, dz = b.z - a.z;
  const L = Math.hypot(dx, dz);
  const ry = Math.atan2(dx, dz);
  const zc = (a.z + b.z) / 2;
  const bot = DECK_Y - 2.6 + Math.min(1, (zc - FLARE_Z0) / 22) * 1.6;
  const top = DECK_Y + (zc / SHIP_L2) ** 2 * 1.6;
  // 0.5 m band, hung outboard of the line: outboard normal is (dz, -dx) / L.
  const cx = (a.hb + b.hb) / 2 + (dz / L) * 0.25;
  const cz = zc - (dx / L) * 0.25;
  for (const sx of [-1, 1])
    box(M.hullNavy, sx * cx, (bot + top) / 2, cz, 0.5, top - bot, L + 0.08, sx * ry);
}
prop(() => {
  // Anchors, in their hawse pipes.
  for (const sx of [-1, 1]) {
    shape(G.cyl, M.black, sx * (halfBeam(78) - 0.3), DECK_Y - 3.2, 78,
      1.5, 0.35, 1.5, { rx: Math.PI / 2 });
    box(M.steel, sx * (halfBeam(78) - 0.55), DECK_Y - 3.2, 78, 0.35, 1.5, 1.1);
  }
});

// The ship's name, on both bows and across the transom.
function shipName(x, y, z, w, h, ry, label) {
  const W = 1024, H = 128;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  let px = 108;
  do {
    g.font = `bold ${px}px "Times New Roman", Georgia, serif`;
    if (g.measureText(label).width <= W - 40) break;
    px -= 3;
  } while (px > 20);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e8c063';
  g.fillText(label, W / 2, H / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  const mat = new THREE.MeshStandardMaterial({
    map: t, transparent: true, alphaTest: 0.12, roughness: 0.42, metalness: 0.4,
    side: THREE.DoubleSide,
  });
  prop(() => shape(G.card, mat, x, y, z, w, h, 1, { ry }));
}
shipName(-halfBeam(72) - 0.1, DECK_Y - 2.2, 72, 11, 1.25, -Math.PI / 2, 'PACIFIC EMPRESS');
shipName(halfBeam(72) + 0.1, DECK_Y - 2.2, 72, 11, 1.25, Math.PI / 2, 'PACIFIC EMPRESS');
shipName(0, DECK_Y - 2.4, -SHIP_L2 - 1.3, 13, 1.4, Math.PI, 'PACIFIC EMPRESS');

// ---------------------------------------------------------------------------
// Railings. The bulwark stops you; the rail on top of it is what makes the
// deck read as a deck. Emitted (not props) so the two together are a wall the
// controller genuinely cannot be pushed through at speed.
// ---------------------------------------------------------------------------
// Every part of a rail is a PROP. `prop` in cityBoxes does not mean "does not
// collide" — it means "solid at any height, and never a floor", which is
// exactly a handrail. Emitted plain, the 12 cm top rail became a walkable
// surface 1.05 m above the deck, and the ground probe stood the player on the
// rail of the pool deck instead of letting her reach the top of the stair.
function railRun(x0, x1, z0, z1, y, h = 1.05) {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const t = 0.07;
  const ry = alongX ? Math.PI / 2 : 0;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const span = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const len = span + 2 * t;
  prop(() => {
    shape(G.pipeZ, M.steel, cx, y + h - 0.06, cz, 0.11, 0.11, len, { ry });
    shape(G.pipeZ, M.steel, cx, y + h * 0.55, cz, 0.07, 0.07, len, { ry });
    const n = Math.max(2, Math.round(span / 2.1));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      shape(G.cylBase, M.steel, x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u,
        0.09, h, 0.09);
    }
  });
}

// One length of rail between two points on the deck-edge line: top rail, mid
// rail and stanchions, all yawed to the segment's own heading. `acc` is the
// distance already walked along the line, so the stanchions keep a constant
// 2.1 m pitch across segments of any length instead of one post per station —
// at quarter stations that would have been a picket fence round the bow.
const RAIL_POST = 2.1;
function railSpan(ax, az, bx, bz, y, h, acc) {
  const dx = bx - ax, dz = bz - az;
  const L = Math.hypot(dx, dz);
  if (L < 1e-4) return;
  const ry = Math.atan2(dx, dz);
  const t = 0.07;
  prop(() => {
    shape(G.pipeZ, M.steel, (ax + bx) / 2, y + h - 0.06, (az + bz) / 2, 0.11, 0.11, L + 2 * t, { ry });
    shape(G.pipeZ, M.steel, (ax + bx) / 2, y + h * 0.55, (az + bz) / 2, 0.07, 0.07, L + 2 * t, { ry });
    for (let d = Math.ceil(acc / RAIL_POST - 1e-6) * RAIL_POST; d <= acc + L + 1e-6; d += RAIL_POST) {
      const u = (d - acc) / L;
      shape(G.cylBase, M.steel, ax + dx * u, y, az + dz * u, 0.09, h, 0.09);
    }
  });
}

// Rail along both sides of the promenade deck, laid on the SAME edge line as
// the bulwark under it: one span per station gap, yawed to that gap's heading,
// each span sharing its endpoints with its neighbours so the rail reads as one
// continuous line from stern to stem. Built from Z-aligned runs per station it
// did not: toward the bow, where the line turns and the sheer climbs fastest,
// the rail sat flat while the bulwark beneath it stepped inboard every 2.5 m,
// so the runs stood apart as separate fence panels with the corners of the
// bulwark showing between them.
const RAIL_INSET = 0.28;
let railAcc = 0;
for (let i = 0; i < EDGE.length - 1; i++) {
  const a = EDGE[i], b = EDGE[i + 1];
  if (Math.min(a.hb, b.hb) < 1.0) continue;
  const y = DECK_Y + sheerAt((a.z + b.z) / 2) + 1.15;
  railSpan(a.hb - RAIL_INSET, a.z, b.hb - RAIL_INSET, b.z, y, 0.62, railAcc);
  railSpan(-(a.hb - RAIL_INSET), a.z, -(b.hb - RAIL_INSET), b.z, y, 0.62, railAcc);
  railAcc += Math.hypot(b.hb - a.hb, b.z - a.z);
}
// Across the stem, closing the two side rails into each other.
{
  const hb = halfBeam(SHIP_L2) - RAIL_INSET;
  railSpan(-hb, SHIP_L2 - 0.28, hb, SHIP_L2 - 0.28,
    DECK_Y + sheerAt(SHIP_L2) + 1.15, 0.62, 0);
}
railRun(-halfBeam(-SHIP_L2) + 0.3, halfBeam(-SHIP_L2) - 0.3, -SHIP_L2 - 0.6, -SHIP_L2 - 0.6,
  DECK_Y + 1.15, 0.62);

// Pipe along a slope in YZ. Stair handrails used to be axis-aligned boxes
// stepped down the flight — a broken fence, not a rail you can hold. A
// liner stair is a continuous tube: 2 ft 9 in above the nosing, returned
// onto newels at both ends (Practical Staircase Joinery, ship stairs).
function rakedPipe(mat, x, y0, z0, y1, z1, d) {
  const dz = z1 - z0, dy = y1 - y0;
  const L = Math.hypot(dz, dy);
  if (L < 0.02) return;
  shape(G.cyl, mat, x, (y0 + y1) / 2, (z0 + z1) / 2, d, L, d, { rx: Math.atan2(dz, dy) });
}
function levelPipeZ(mat, x, y, z0, z1, d) {
  const L = Math.abs(z1 - z0);
  if (L < 0.02) return;
  shape(G.cyl, mat, x, y, (z0 + z1) / 2, d, L, d, { rx: Math.PI / 2 });
}
function levelPipeX(mat, x0, x1, y, z, d) {
  const L = Math.abs(x1 - x0);
  if (L < 0.02) return;
  shape(G.cyl, mat, (x0 + x1) / 2, y, z, d, L, d, { rz: Math.PI / 2 });
}
function newelPost(mat, x, yFloor, z, h) {
  shape(G.cylBase, mat, x, yFloor, z, 0.11, h, 0.11);
  shape(G.sphere, mat, x, yFloor + h, z, 0.10, 0.10, 0.10);
}

// ---------------------------------------------------------------------------
// Wall builder. Every interior wall on this ship has holes in it, and a wall
// with a hole is the one thing the box kit cannot express directly — so it is
// expressed here once: solid runs between the openings, plus a lintel over
// each. The alternative (a sealed wall with a door painted on it) is what the
// ticket booth on the beach started as, and it read as a shuttered kiosk.
//
// `holes` are [a0, a1] pairs along the wall's own run, with an optional third
// entry for the head height (default DOOR_H).
// ---------------------------------------------------------------------------
function wallWithHoles(mat, along, fixed, t, a0, a1, y0, y1, holes = []) {
  const put = (p, q, yA, yB) => {
    if (q - p < 0.01 || yB - yA < 0.01) return;
    if (along === 'x') longSlab(mat, p, q, fixed - t / 2, fixed + t / 2, yA, yB);
    else longSlab(mat, fixed - t / 2, fixed + t / 2, p, q, yA, yB);
  };
  const sorted = holes
    .map(h => [Math.max(a0, h[0]), Math.min(a1, h[1]), h[2] ?? DOOR_H])
    .filter(h => h[1] > h[0])
    .sort((p, q) => p[0] - q[0]);
  let cur = a0;
  for (const [h0, h1, top] of sorted) {
    put(cur, h0, y0, y1);
    put(h0, h1, y0 + top, y1);        // lintel over the opening
    cur = Math.max(cur, h1);
  }
  put(cur, a1, y0, y1);
}

// A window band: glass in the hole, with mullions. Called after the wall has
// been built with the band left open.
function windowBand(along, fixed, a0, a1, yA, yB, step = 3.2) {
  const put = (p, q, mat, t) => {
    if (along === 'x') longSlab(mat, p, q, fixed - t / 2, fixed + t / 2, yA, yB);
    else longSlab(mat, fixed - t / 2, fixed + t / 2, p, q, yA, yB);
  };
  put(a0, a1, M.glass, 0.10);
  prop(() => {
    for (let p = a0; p <= a1 + 0.01; p += step) {
      const q = Math.min(p, a1);
      if (along === 'x') box(M.white, q, (yA + yB) / 2, fixed, 0.14, yB - yA, 0.22);
      else box(M.white, fixed, (yA + yB) / 2, q, 0.22, yB - yA, 0.14);
    }
    // Sill and head. Thin bands at the two edges — running a solid the full
    // height of the opening, which is what this was, simply boarded the
    // window up again in white.
    for (const y of [yA, yB]) {
      if (along === 'x') longSlab(M.white, a0, a1, fixed - 0.13, fixed + 0.13, y - 0.07, y + 0.07);
      else longSlab(M.white, fixed - 0.13, fixed + 0.13, a0, a1, y - 0.07, y + 0.07);
    }
  });
}

// ---------------------------------------------------------------------------
// The house — the superstructure that carries the four rooms.
// ---------------------------------------------------------------------------
{
  const y0 = DECK_Y;
  // The shell runs to the POOL DECK, not to the ceiling: above the rooms there
  // is a 1.9 m void carrying the pool, and a shell that stopped at CEIL_Y left
  // that void open to the weather all the way round the ship.
  //
  // It stops just UNDER the pool deck's walking surface, not level with it.
  // Taken all the way to POOL_Y the shell's top face was exactly coplanar with
  // the teak, and since the shell is 34 cm thick and 120 m long that put a
  // 34 cm z-fighting band down BOTH sides of the pool deck and across both
  // ends — the white stripes that flickered as you walked the sun deck. The
  // deck slab is 0.3 m thick (POOL_Y - 0.3 → POOL_Y), so ending 12 cm down
  // still buries the shell 18 cm into it: the void stays sealed, and no face
  // of the shell reaches the surface you walk on.
  const y1 = POOL_Y - 0.12;
  const sillA = y0 + 1.15, sillB = y0 + 3.7;      // the window band, both sides

  // Side walls, with the window band left open and the two atrium doors cut in.
  for (const sx of [-1, 1]) {
    const x = sx * SUP_X2;
    // Below the windows — solid, except at the atrium doors.
    wallWithHoles(M.white, 'z', x, WALL_T, SUP_Z0, SUP_Z1, y0, sillA,
      [[-8, -8 + DOOR_W, DOOR_H]]);
    // Above the windows.
    wallWithHoles(M.white, 'z', x, WALL_T, SUP_Z0, SUP_Z1, sillB, y1, []);
    // The window band itself, broken at the bulkheads and at the door. The
    // gaps have to meet the door's JAMBS exactly: left slack either side, the
    // band stopped short and opened a 40 cm slot of nothing from the sill up
    // to the head, on both sides of every doorway.
    for (const [a, b] of [[SUP_Z0 + 0.4, -12.4], [-11.6, -8.0], [-5.6, 1.6],
                          [2.4, 17.6], [18.4, SUP_Z1 - 0.4]])
      windowBand('z', x, a, b, sillA, sillB);
    // Over the atrium opening — and ONLY over it. The band's sill sits at 9.15
    // and the door head at 10.5, so the wall between those two heights is the
    // top half of the DOORWAY, not something to fill in: boarding it made the
    // opening 1.15 m tall and the player walked into it and stopped.
    longSlab(M.white, x - WALL_T / 2, x + WALL_T / 2, -8, -8 + DOOR_W, y0 + DOOR_H, sillB);
  }

  // Fore and aft end walls of the house, with the window band cut open.
  for (const z of [SUP_Z0, SUP_Z1]) {
    wallWithHoles(M.white, 'x', z, WALL_T, -SUP_X2, SUP_X2, y0, sillA, []);
    wallWithHoles(M.white, 'x', z, WALL_T, -SUP_X2, SUP_X2, sillB, y1, []);
    windowBand('x', z, -SUP_X2 + 0.5, SUP_X2 - 0.5, sillA, sillB);
  }

  // Transverse bulkheads between the rooms, each with a doorway on the
  // centreline. Wide ones: these are the public routes fore and aft, and a
  // 90 cm door in the middle of a 26 m room reads as a fire escape.
  for (const z of [CASINO_Z[1], ATRIUM_Z[1], CABIN_Z[1]]) {
    wallWithHoles(M.cream, 'x', z, WALL_T, -SUP_X2, SUP_X2, y0, CEIL_Y,
      [[-2.6, 2.6, 3.0]]);
  }

  // The deckhead: the ceiling of every room. A thin slab, NOT a solid fill up
  // to the pool deck — the void above it is where the pool's basin hangs.
  longSlab(M.cream, -SUP_X2, SUP_X2, SUP_Z0, SUP_Z1, CEIL_Y, CEIL_Y + 0.35);
}

// ---------------------------------------------------------------------------
// Room 1 — the CASINO, aft. Luxurious, subdued "ambiance feutrée" (Casino Royale).
// Rich velvet draperies, coffered mahogany ceiling, opulent chandeliers,
// animated spinning roulette wheels, dynamic slot machines, high stakes VIP poker,
// and grand mahogany & brass bar lounge.
// ---------------------------------------------------------------------------
const casinoNeon = [];
const rouletteRotors = [];
const casinoLights = [];
console.log('[cruise] casino room start');
{
  const [z0, z1] = CASINO_Z;
  const F = DECK_Y + 0.02;
  longSlab(M.casinoCarpet, -SUP_X2 + WALL_T, SUP_X2 - WALL_T, z0 + WALL_T, z1 - WALL_T,
    DECK_Y, F);

  // Mosaic frieze over the window band. One framed panel per bay, Klimt and
  // Kandinsky alternating, so the long wall reads as a 1910 Wiener Werkstätte
  // dining room rather than as a single slab of burgundy paint.
  prop(() => {
    for (const sx of [-1, 1]) {
      const len = Math.abs(z1 - z0) - 1.0;
      const xBack = sx * (SUP_X2 - 0.22);
      const xFrieze = sx * (SUP_X2 - 0.30);
      box(M.casinoFriezeBack, xBack, DECK_Y + 2.45, (z0 + z1) / 2, 0.10, 2.72, len);
      box(M.goldTrim, sx * (SUP_X2 - 0.38), DECK_Y + 3.75, (z0 + z1) / 2, 0.32, 0.14, len + 0.2);
      box(M.goldTrim, sx * (SUP_X2 - 0.38), DECK_Y + 1.14, (z0 + z1) / 2, 0.32, 0.10, len + 0.2);

      const posts = [];
      for (let z = z0 + 4; z < z1 - 2; z += 5.5) posts.push(z);
      const splits = [z0 + 0.55, ...posts, z1 - 0.55];
      for (let i = 0; i < splits.length - 1; i++) {
        const za = splits[i] + (i === 0 ? 0 : 0.34);
        const zb = splits[i + 1] - (i === splits.length - 2 ? 0 : 0.34);
        const zw = zb - za;
        if (zw < 0.6) continue;
        const mat = i % 2 ? M.casinoFriezeKandinsky : M.casinoFriezeKlimt;
        box(mat, xFrieze, DECK_Y + 2.45, (za + zb) / 2, 0.05, 2.50, zw);
      }

      for (const z of posts) {
        box(M.darkWood, sx * (SUP_X2 - 0.45), DECK_Y + 2.0, z, 0.42, 4.0, 0.6);
        box(M.goldTrim, sx * (SUP_X2 - 0.5), DECK_Y + 0.8, z, 0.46, 0.08, 0.64);
        box(M.goldTrim, sx * (SUP_X2 - 0.5), DECK_Y + 3.4, z, 0.46, 0.08, 0.64);
        shape(G.cylBase, M.brass, sx * (SUP_X2 - 0.7), DECK_Y + 2.2, z, 0.08, 0.25, 0.08);
        shape(G.cyl, M.warmLamp, sx * (SUP_X2 - 0.72), DECK_Y + 2.38, z - 0.14, 0.14, 0.24, 0.14);
        shape(G.cyl, M.warmLamp, sx * (SUP_X2 - 0.72), DECK_Y + 2.38, z + 0.14, 0.14, 0.24, 0.14);
      }
    }
    // Aft wall (z0): solid wainscoting across width behind the bar
    box(M.darkWood, 0, DECK_Y + 0.55, z0 + WALL_T + 0.1, SUP_X2 * 2 - 1.5, 1.1, 0.15);
    box(M.goldTrim, 0, DECK_Y + 1.12, z0 + WALL_T + 0.1, SUP_X2 * 2 - 1.4, 0.06, 0.18);

    // Forward wall (z1): wainscoting on flanks only, leaving the central doorway [-2.6, 2.6] wide open
    const doorHalfW = 2.6;
    const flankW = (SUP_X2 - 0.75) - doorHalfW;
    const flankX = (doorHalfW + (SUP_X2 - 0.75)) / 2;
    for (const sx of [-1, 1]) {
      box(M.darkWood, sx * flankX, DECK_Y + 0.55, z1 - WALL_T - 0.1, flankW, 1.1, 0.15);
      box(M.goldTrim, sx * flankX, DECK_Y + 1.12, z1 - WALL_T - 0.1, flankW, 0.06, 0.18);

      // Grand Casino Royale doorway architrave flanking the opening
      box(M.darkWood, sx * (doorHalfW + 0.12), DECK_Y + 1.5, z1 - WALL_T - 0.08, 0.24, 3.0, 0.20);
      box(M.goldTrim, sx * (doorHalfW + 0.12), DECK_Y + 1.5, z1 - WALL_T - 0.06, 0.06, 3.0, 0.24);
    }
    box(M.darkWood, 0, DECK_Y + 3.08, z1 - WALL_T - 0.08, doorHalfW * 2 + 0.48, 0.16, 0.20);
    box(M.goldTrim, 0, DECK_Y + 3.0, z1 - WALL_T - 0.06, doorHalfW * 2 + 0.48, 0.04, 0.24);
  });

  // Doorway threshold between Atrium and Casino (not a prop: walkable floor)
  longSlab(M.casinoCarpet, -2.6, 2.6, z1 - WALL_T, z1, DECK_Y, F);
  longSlab(M.parquet, -2.6, 2.6, z1, z1 + WALL_T, DECK_Y, F);
  box(M.brass, 0, F + 0.005, z1, 5.2, 0.01, 0.14);

  function addCasinoLight(x, y, z, color = 0xffcc77, intensity = 22, dist = 18) {
    const pl = new THREE.PointLight(color, intensity, dist, 1.0);
    pl.position.set(x, y, z);
    scene.add(pl);
    casinoLights.push(pl);
  }

  function chandelier(cx, cz, cy = CEIL_Y - 0.08) {
    prop(() => {
      const s = 0.78;
      const top = cy;
      shape(G.cyl32, M.plasterShade, cx, top + 0.02, cz, 1.28 * s, 0.07, 1.28 * s);
      shape(G.ring, M.gilt, cx, top - 0.02, cz, 1.10 * s, 2.4 * s, 1.10 * s);
      shape(G.ring, M.giltPale, cx, top - 0.06, cz, 0.78 * s, 1.8 * s, 0.78 * s);
      shape(G.cyl, M.gilt, cx, top - 0.22 * s, cz, 0.11 * s, 0.38 * s, 0.11 * s);
      shape(G.cone, M.gilt, cx, top - 0.48 * s, cz, 0.78 * s, 0.22 * s, 0.78 * s,
        { rx: Math.PI });
      const tiers = [[1.28, 0.74, 10], [0.74, 1.16, 7]];
      for (const [rad, drop, n] of tiers) {
        const r = rad * s, y = top - drop * s;
        shape(G.ring, M.gilt, cx, y, cz, r * 2, 2.4 * s, r * 2);
        shape(G.ring, M.giltPale, cx, y - 0.08 * s, cz, r * 1.86, 1.7 * s, r * 1.86);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.12;
          const px = cx + Math.sin(a) * r, pz = cz + Math.cos(a) * r;
          shape(G.cyl, M.gilt, (cx + px) / 2, y + 0.12 * s, (cz + pz) / 2,
            0.045 * s, r, 0.045 * s, { ry: a, rx: Math.PI / 2 });
          shape(G.cyl, M.gilt, px, y + 0.12 * s, pz, 0.12 * s, 0.12 * s, 0.12 * s);
          shape(G.cyl, M.candleWax, px, y + 0.32 * s, pz, 0.065 * s, 0.28 * s, 0.065 * s);
          shape(G.cone, M.candleFlame, px, y + 0.50 * s, pz, 0.07 * s, 0.16 * s, 0.07 * s);
          shape(G.crystalDrop, M.crystalGlass, px, y - 0.16 * s, pz,
            0.08 * s, 0.18 * s, 0.08 * s);
        }
        for (let i = 0; i < n * 4; i++) {
          const a = (i / (n * 4)) * Math.PI * 2;
          const k = (i % 4) - 1.5;
          shape(G.crystalDrop, M.crystalGlass,
            cx + Math.sin(a) * r * 1.04, y - (0.12 + Math.abs(k) * 0.07) * s,
            cz + Math.cos(a) * r * 1.04, 0.055 * s, 0.13 * s, 0.055 * s, { ry: a });
        }
      }
      shape(G.cyl, M.gilt, cx, top - 1.12 * s, cz, 0.08 * s, 1.10 * s, 0.08 * s);
      shape(G.sphere, M.crystalGlass, cx, top - 1.58 * s, cz, 0.24 * s, 0.24 * s, 0.24 * s);
      shape(G.crystalDrop, M.crystalGlass, cx, top - 1.78 * s, cz,
        0.15 * s, 0.32 * s, 0.15 * s);
      shape(G.sphere, M.candleFlame, cx, top - 1.56 * s, cz, 0.18 * s, 0.18 * s, 0.18 * s);
    });
  }

  // 4 Master Casino PointLights for smooth performance and optimal ambiance
  addCasinoLight(0, DECK_Y + 3.4, z0 + 14.5, 0xffd98a, 24, 20); // Roulette gaming tables
  addCasinoLight(0, DECK_Y + 3.4, z0 + 25.0, 0xffd98a, 24, 18); // Salon Privé VIP Poker
  addCasinoLight(0, DECK_Y + 3.4, z0 + 35.0, 0xffd98a, 24, 20); // Blackjack & Baccarat tables

  // -------------------------------------------------------------------------
  // 1. Live 3D European Roulette Tables with spinning rotors & orbiting balls
  // -------------------------------------------------------------------------
  for (const sx of [-1, 1]) {
    const cx = sx * 6.4, cz = z0 + 14.5;
    prop(() => {
      // Classical turned double-pedestal base with fluted columns & trestle feet
      for (const ox of [-0.95, 0.95]) {
        for (const oz of [-1.2, 1.2]) {
          shape(G.trestleFoot, M.darkWood, cx + ox, DECK_Y + 0.05, cz + oz, 0.40, 0.10, 0.95);
          shape(G.cylBase, M.brass, cx + ox, DECK_Y, cz + oz - 0.40, 0.09, 0.11, 0.09);
          shape(G.cylBase, M.brass, cx + ox, DECK_Y, cz + oz + 0.40, 0.09, 0.11, 0.09);
          shape(G.pedestalCol, M.mahoganyGloss, cx + ox, DECK_Y + 0.08, cz + oz, 0.68, 0.76, 0.68);
          shape(G.ring, M.brass, cx + ox, DECK_Y + 0.14, cz + oz, 0.50, 1.2, 0.50);
          shape(G.ring, M.brass, cx + ox, DECK_Y + 0.78, cz + oz, 0.48, 1.2, 0.48);
        }
      }
      // Modesty stretcher beams between pedestals
      box(M.darkWood, cx, DECK_Y + 0.48, cz - 1.2, 1.4, 0.36, 0.08);
      box(M.goldTrim, cx, DECK_Y + 0.48, cz - 1.16, 1.44, 0.40, 0.02);
      box(M.darkWood, cx, DECK_Y + 0.48, cz + 1.2, 1.4, 0.36, 0.08);
      box(M.goldTrim, cx, DECK_Y + 0.48, cz + 1.24, 1.44, 0.40, 0.02);
      // Polished brass footrail along player side
      const footX = cx + (sx > 0 ? -1.25 : 1.25);
      shape(G.cyl, M.brass, footX, DECK_Y + 0.18, cz, 0.05, 4.4, 0.05);

      // Sculpted mahogany table apron with rounded wheel bow
      shape(G.rouletteApron, M.darkWood, cx, DECK_Y + 0.86, cz, 1, 1, 1);
      // Continuous rounded padded leather bolster rail
      shape(G.rouletteBolster, M.leatherBurgundy, cx, DECK_Y + 0.94, cz, 1, 1, 1);

      // Roulette felt layout surface
      shape(G.card, M.rouletteFelt, cx, DECK_Y + 0.952, cz - 0.50, 2.9, 3.7, 1, { rx: -Math.PI / 2 });

      // Recessed Roulette Wheel bowl with polished mahogany surround & brass rings
      shape(G.cyl, M.mahoganyGloss, cx, DECK_Y + 0.95, cz + 1.6, 1.34, 0.10, 1.34);
      shape(G.ring, M.brass, cx, DECK_Y + 0.97, cz + 1.6, 1.32, 0.8, 1.32);
      shape(G.ring, M.brass, cx, DECK_Y + 0.985, cz + 1.6, 1.20, 0.5, 1.20);
    });

    // 3D Spinning Roulette Rotor Assembly
    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(cx, DECK_Y + 1.02, cz + 1.6);
    const coneGeo = new THREE.ConeGeometry(0.56, 0.08, 37);
    coneGeo.rotateX(Math.PI);
    const rotorMesh = new THREE.Mesh(coneGeo, M.brass);
    rotorGroup.add(rotorMesh);

    // Three draws per wheel instead of 37, with the same pocket geometry.
    const pocketGeo = new THREE.BoxGeometry(0.045, 0.02, 0.09);
    const pocketPose = new THREE.Object3D();
    for (const [material, first, count] of [[M.feltGreen, 0, 1], [M.rubyBottle, 2, 18], [M.black, 1, 18]]) {
      const pockets = new THREE.InstancedMesh(pocketGeo, material, count);
      for (let i = 0; i < count; i++) {
        const pa = ((first + i * 2) / 37) * Math.PI * 2;
        pocketPose.position.set(Math.cos(pa) * 0.50, 0.02, Math.sin(pa) * 0.50);
        pocketPose.rotation.y = -pa;
        pocketPose.updateMatrix();
        pockets.setMatrixAt(i, pocketPose.matrix);
      }
      pockets.instanceMatrix.needsUpdate = true;
      pockets.computeBoundingSphere();
      rotorGroup.add(pockets);
    }
    // Center brass turret
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.10, 0.14, 16), M.brass);
    turret.position.y = 0.07;
    rotorGroup.add(turret);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.03), M.goldTrim);
    cross1.position.y = 0.14;
    rotorGroup.add(cross1);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.24), M.goldTrim);
    cross2.position.y = 0.14;
    rotorGroup.add(cross2);

    scene.add(rotorGroup);

    // Orbiting ivory ball
    const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), M.linen);
    ballMesh.position.set(0.48, 0.08, 0);
    rotorGroup.add(ballMesh);

    rouletteRotors.push({
      rotor: rotorGroup,
      ball: ballMesh,
      speed: 0.75 + sx * 0.2,
      ballSpeed: 2.8 + sx * 0.4,
      ballRadius: 0.48,
      ballAngle: Math.random() * Math.PI * 2,
    });

    // Casino chips stacks, croupier rake, champagne flutes
    prop(() => {
      const chipColors = [M.rubyPlaque, M.emeraldPlaque, M.goldPlaque, M.blueChip, M.redChip];
      for (let s = 0; s < 6; s++) {
        const mat = chipColors[s % chipColors.length];
        shape(G.cyl, mat, cx - 0.8 + (s % 3) * 0.35, DECK_Y + 0.99, cz + 0.3 + Math.floor(s / 3) * 0.3,
          0.16, 0.08 + (s % 4) * 0.04, 0.16);
      }
      // Croupier rake
      box(M.darkWood, cx + 0.7, DECK_Y + 0.98, cz + 0.8, 0.04, 0.03, 1.4);
      box(M.brass, cx + 0.7, DECK_Y + 0.98, cz + 0.1, 0.28, 0.04, 0.06);
      // Crystal flutes
      shape(G.cyl, M.crystalGlass, cx + 1.2, DECK_Y + 1.05, cz - 1.2, 0.08, 0.18, 0.08);
      shape(G.cyl, M.crystalGlass, cx + 1.2, DECK_Y + 1.05, cz - 0.9, 0.08, 0.18, 0.08);
    });

    chandelier(cx, cz);
  }

  // -------------------------------------------------------------------------
  // 2. High Stakes VIP James Bond Texas Hold'em Poker Table (Salon Privé)
  // -------------------------------------------------------------------------
  {
    const px = 0, pz = z0 + 25.0;
    prop(() => {
      // Twin classical fluted pedestal columns & trestle feet
      for (const ox of [-1.15, 1.15]) {
        shape(G.trestleFoot, M.darkWood, px + ox, DECK_Y + 0.05, pz, 0.42, 0.10, 1.15);
        shape(G.cylBase, M.brass, px + ox, DECK_Y, pz - 0.48, 0.10, 0.11, 0.10);
        shape(G.cylBase, M.brass, px + ox, DECK_Y, pz + 0.48, 0.10, 0.11, 0.10);
        shape(G.pedestalCol, M.mahoganyGloss, px + ox, DECK_Y + 0.08, pz, 0.76, 0.76, 0.76);
        shape(G.ring, M.brass, px + ox, DECK_Y + 0.14, pz, 0.56, 1.2, 0.56);
        shape(G.ring, M.brass, px + ox, DECK_Y + 0.78, pz, 0.54, 1.2, 0.54);
      }
      // Modesty panel & horizontal brass footrail
      box(M.darkWood, px, DECK_Y + 0.48, pz, 1.7, 0.40, 0.08);
      box(M.goldTrim, px, DECK_Y + 0.48, pz + 0.045, 1.74, 0.44, 0.02);
      shape(G.cyl, M.brass, px, DECK_Y + 0.18, pz - 0.35, 0.05, 2.6, 0.05, { rz: Math.PI / 2 });

      // Sculpted mahogany table apron
      shape(G.pokerApron, M.darkWood, px, DECK_Y + 0.86, pz, 1, 1, 1);
      // Continuous racetrack oval padded leather bolster rail
      shape(G.pokerBolster, M.leatherBurgundy, px, DECK_Y + 0.94, pz, 1, 1, 1);
      // Inset custom VIP felt with gold filigree & crest
      shape(G.pokerFelt, M.pokerFelt, px, DECK_Y + 0.952, pz, 1, 1, 1);

      // 10 Inset Brass Cup Holders around racetrack
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const hx = px + Math.cos(a) * 1.85;
        const hz = pz + Math.sin(a) * 1.05;
        shape(G.cylBase, M.brass, hx, DECK_Y + 0.935, hz, 0.10, 0.035, 0.10);
        shape(G.ring, M.brass, hx, DECK_Y + 0.955, hz, 0.11, 0.4, 0.11);
      }

      // Dealt cards in the center (Royal Flush in Spades)
      for (let i = 0; i < 5; i++) {
        box(M.goldTrim, px - 0.6 + i * 0.30, DECK_Y + 0.975, pz, 0.18, 0.005, 0.25);
      }

      // Rectangular Montenegro high-value plaques ($100k Ruby, $500k Emerald, $1M Gold)
      box(M.rubyPlaque, px - 1.1, DECK_Y + 0.985, pz + 0.45, 0.32, 0.03, 0.20);
      box(M.rubyPlaque, px - 1.1, DECK_Y + 1.015, pz + 0.45, 0.32, 0.03, 0.20);
      box(M.emeraldPlaque, px - 0.6, DECK_Y + 0.985, pz + 0.50, 0.32, 0.03, 0.20);
      box(M.emeraldPlaque, px - 0.6, DECK_Y + 1.015, pz + 0.50, 0.32, 0.03, 0.20);
      box(M.goldPlaque, px + 0.7, DECK_Y + 0.985, pz + 0.45, 0.34, 0.04, 0.22);
      box(M.goldPlaque, px + 0.7, DECK_Y + 1.025, pz + 0.45, 0.34, 0.04, 0.22);

      // Chips stacks and Vesper Martini glasses on brass coasters
      for (let s = 0; s < 4; s++) {
        shape(G.cyl, M.goldPlaque, px + 1.1 + (s % 2) * 0.25, DECK_Y + 1.02, pz - 0.4 + Math.floor(s / 2) * 0.25,
          0.16, 0.12, 0.16);
      }
      shape(G.cylBase, M.brass, px - 1.4, DECK_Y + 0.965, pz - 0.6, 0.18, 0.015, 0.18);
      shape(G.cyl, M.crystalGlass, px - 1.4, DECK_Y + 1.06, pz - 0.6, 0.14, 0.20, 0.14);
      shape(G.cylBase, M.brass, px + 1.4, DECK_Y + 0.965, pz + 0.6, 0.18, 0.015, 0.18);
      shape(G.cyl, M.crystalGlass, px + 1.4, DECK_Y + 1.06, pz + 0.6, 0.14, 0.20, 0.14);

      // VIP Luxury Club Armchairs — north row with turned legs & curved button-tufted leather
      for (const ox of [-1.8, -0.9, 0.9, 1.8]) {
        const chairX = px + ox, chairZ = pz + 1.85;
        // 4 Tapered legs with brass ferrules
        for (const [lx, lz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) {
          shape(G.cylBase, M.brass, chairX + lx, DECK_Y, chairZ + lz, 0.04, 0.06, 0.04);
          shape(G.taperLeg, M.darkWood, chairX + lx, DECK_Y + 0.36, chairZ + lz, 0.065, 0.36, 0.065);
        }
        // Mahogany underframe with gold bead trim
        box(M.darkWood, chairX, DECK_Y + 0.37, chairZ, 0.64, 0.06, 0.60);
        box(M.goldTrim, chairX, DECK_Y + 0.39, chairZ, 0.66, 0.02, 0.62);
        // Plush rounded leather seat cushion
        shape(G.chairCushion, M.leatherBurgundy, chairX, DECK_Y + 0.46, chairZ, 1, 1, 1);
        // Curved tub backrest wrapping sides
        shape(G.chairBack, M.leatherBurgundy, chairX, DECK_Y + 0.72, chairZ + 0.22, 1, 1, 1, { rx: Math.PI / 2 });
        // Polished dark mahogany outer back shell
        shape(G.chairBack, M.darkWood, chairX, DECK_Y + 0.72, chairZ + 0.24, 1.03, 0.98, 1.03, { rx: Math.PI / 2 });
        // Rolled scroll armrests
        shape(G.cyl, M.leatherBurgundy, chairX - 0.31, DECK_Y + 0.58, chairZ - 0.02, 0.09, 0.44, 0.09, { rx: Math.PI / 2 });
        shape(G.cyl, M.leatherBurgundy, chairX + 0.31, DECK_Y + 0.58, chairZ - 0.02, 0.09, 0.44, 0.09, { rx: Math.PI / 2 });
      }

      // VIP Brass Stanchions and Crimson Velvet Ropes delimiting Salon Privé
      for (const sx of [-3.2, 3.2]) {
        for (const sz of [-2.4, 2.4]) {
          shape(G.cylBase, M.brass, px + sx, DECK_Y, pz + sz, 0.28, 0.95, 0.28);
          shape(G.sphere, M.brass, px + sx, DECK_Y + 0.98, pz + sz, 0.16, 0.16, 0.16);
        }
        box(M.velvetRed, px + sx, DECK_Y + 0.72, pz, 0.08, 0.08, 4.6);
      }
    });

    chandelier(px, pz);
  }

  // -------------------------------------------------------------------------
  // 3. Blackjack & Baccarat Gaming Tables
  // -------------------------------------------------------------------------
  for (const sx of [-1, 1]) {
    const cx = sx * 6.8, cz = z0 + 35.0;
    prop(() => {
      // Twin classical turned pedestal columns & trestle feet
      for (const ox of [-0.95, 0.95]) {
        shape(G.trestleFoot, M.darkWood, cx + ox, DECK_Y + 0.05, cz + 0.05, 0.42, 0.10, 1.15);
        shape(G.cylBase, M.brass, cx + ox, DECK_Y, cz + 0.05 - 0.48, 0.10, 0.11, 0.10);
        shape(G.cylBase, M.brass, cx + ox, DECK_Y, cz + 0.05 + 0.48, 0.10, 0.11, 0.10);
        shape(G.pedestalCol, M.mahoganyGloss, cx + ox, DECK_Y + 0.08, cz + 0.05, 0.76, 0.76, 0.76);
        shape(G.ring, M.brass, cx + ox, DECK_Y + 0.14, cz + 0.05, 0.56, 1.2, 0.56);
        shape(G.ring, M.brass, cx + ox, DECK_Y + 0.78, cz + 0.05, 0.54, 1.2, 0.54);
      }
      // Modesty panel & horizontal brass footrail
      box(M.darkWood, cx, DECK_Y + 0.48, cz + 0.10, 1.5, 0.40, 0.08);
      box(M.goldTrim, cx, DECK_Y + 0.48, cz + 0.145, 1.54, 0.44, 0.02);
      shape(G.cyl, M.brass, cx, DECK_Y + 0.18, cz - 0.35, 0.05, 2.4, 0.05, { rz: Math.PI / 2 });

      // Sculpted mahogany table apron with curved bow
      shape(G.bjApron, M.darkWood, cx, DECK_Y + 0.86, cz, 1, 1, 1);
      // Continuous rounded padded burgundy leather bolster armrest
      shape(G.bjBolster, M.leatherBurgundy, cx, DECK_Y + 0.94, cz, 1, 1, 1);
      // Authentic printed Blackjack felt with gold betting circles & insurance arc
      shape(G.bjFelt, M.blackjackFelt, cx, DECK_Y + 0.952, cz, 1, 1, 1);

      // Inset brass cup holders along player arc with crystal drinkware
      const cupAngles = [-0.65, -0.32, 0, 0.32, 0.65];
      for (let i = 0; i < cupAngles.length; i++) {
        const a = cupAngles[i];
        const hx = cx + Math.sin(a) * 1.55;
        const hz = cz - Math.cos(a) * 0.85;
        shape(G.cylBase, M.brass, hx, DECK_Y + 0.935, hz, 0.10, 0.035, 0.10);
        shape(G.ring, M.brass, hx, DECK_Y + 0.955, hz, 0.11, 0.4, 0.11);
        if (i % 2 === 0) {
          shape(G.tumblerGlass, M.crystalCut, hx, DECK_Y + 0.965, hz, 0.075, 0.095, 0.075);
          shape(G.cylBase, M.liqWhisky, hx, DECK_Y + 0.975, hz, 0.062, 0.035, 0.062);
        }
      }

      // Dealer Chip Tray (Rack de Jetons) in front of dealer
      box(M.black, cx, DECK_Y + 0.965, cz + 0.55, 0.88, 0.03, 0.28);
      box(M.brass, cx, DECK_Y + 0.965, cz + 0.55, 0.90, 0.035, 0.03);
      // Divided rows of multi-colored casino chips in dealer tray
      const chipMats = [M.redChip, M.blueChip, M.greenChip, M.blackChip, M.rubyPlaque, M.goldPlaque];
      for (let c = 0; c < 6; c++) {
        const rx = cx - 0.35 + c * 0.14;
        shape(G.cyl, chipMats[c], rx, DECK_Y + 0.985, cz + 0.55, 0.11, 0.05, 0.24, { rx: 0.3 });
      }

      // Realistic Dealing Shoe (Sabot de Cartes) angled at 30 degrees
      box(M.black, cx + 1.15, DECK_Y + 0.99, cz + 0.35, 0.22, 0.12, 0.40, 0.35);
      shape(G.cyl, M.brass, cx + 1.15, DECK_Y + 1.05, cz + 0.38, 0.06, 0.18, 0.06, { rz: Math.PI / 2 + 0.35 });
      box(M.linen, cx + 1.15, DECK_Y + 1.01, cz + 0.24, 0.16, 0.05, 0.12, 0.35);

      // Discard Rack with stacked cards visible inside
      box(M.glass, cx + 1.15, DECK_Y + 1.02, cz - 0.25, 0.22, 0.14, 0.30);
      box(M.linen, cx + 1.15, DECK_Y + 1.00, cz - 0.25, 0.18, 0.08, 0.24);

      // Multi-colored chips bet stacks on felt in front of each guest
      for (let b = 0; b < 5; b++) {
        const bx = cx - 1.2 + b * 0.60;
        shape(G.cyl, M.rubyPlaque, bx, DECK_Y + 0.965, cz - 0.28, 0.12, 0.025, 0.12);
        shape(G.cyl, M.blackChip, bx, DECK_Y + 0.985, cz - 0.28, 0.11, 0.025, 0.11);
        shape(G.cyl, M.goldPlaque, bx, DECK_Y + 1.005, cz - 0.28, 0.10, 0.02, 0.10);
      }
    });

    chandelier(cx, cz);
  }

  // -------------------------------------------------------------------------
  // 4. Dynamic Animated Slot Machine Banks
  // -------------------------------------------------------------------------
  function slotBank(bx, bz, ry, count = 6) {
    prop(() => {
      // `box` takes its yaw as a bare number. Passing `{ ry }` made the yaw
      // NaN, so every cabinet, plinth and console vanished and the banks were
      // just their screens and buttons, paper thin. Everything below is placed
      // in the bank's own frame: `off` along the row, `f` out toward the room.
      const at = (off, f) => [
        bx + Math.cos(ry) * off + Math.sin(ry) * f,
        bz - Math.sin(ry) * off + Math.cos(ry) * f,
      ];
      // Sculpted wooden base plinth with brass molding
      box(M.darkWood, bx, DECK_Y + 0.18, bz, count * 0.84 + 0.2, 0.36, 1.1, ry);
      box(M.goldTrim, bx, DECK_Y + 0.34, bz, count * 0.84 + 0.24, 0.04, 1.14, ry);

      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * 0.84;
        const [x, z] = at(off, 0);

        // Gloss black cabinet, 72 cm deep, framed in gold
        box(M.black, x, DECK_Y + 1.05, z, 0.76, 1.38, 0.72, ry);
        box(M.goldTrim, x, DECK_Y + 1.05, z, 0.78, 1.40, 0.04, ry);
        box(M.goldTrim, x, DECK_Y + 1.74, z, 0.74, 0.06, 0.68, ry);

        // Curved Marquee Crown Topper on top of cabinet
        shape(G.slotTopper, M.goldTrim, x, DECK_Y + 1.80, z, 1, 0.20, 1, { ry });
        const [lx, lz] = at(off, 0.18);
        shape(G.cyl, M.warmLampBright, lx, DECK_Y + 1.80, lz, 0.68, 0.14, 0.08, { ry });

        // Screen on the front face, the button deck jutting out below it
        const [fx, fz] = at(off, 0.365);
        shape(G.card, slotScreenMat, fx, DECK_Y + 1.16, fz, 0.72, 0.52, 1, { ry });
        const [cx2, cz2] = at(off, 0.46);
        box(M.black, cx2, DECK_Y + 0.84, cz2, 0.72, 0.08, 0.28, ry);
        box(M.goldTrim, cx2, DECK_Y + 0.88, cz2, 0.74, 0.02, 0.30, ry);
        // Tactile illuminated push buttons on console deck
        const buttonColors = [M.rubyPlaque, M.emeraldPlaque, M.goldPlaque, M.blueChip, M.redChip];
        for (let b = 0; b < 5; b++) {
          const [btnX, btnZ] = at(off + (b - 2) * 0.12, 0.48);
          shape(G.cyl, buttonColors[b], btnX, DECK_Y + 0.89, btnZ, 0.06, 0.02, 0.06, { ry });
        }

        // Lower payout coin hopper tray
        const [hx, hz] = at(off, 0.40);
        box(M.steel, hx, DECK_Y + 0.44, hz, 0.46, 0.12, 0.16, ry);

        // Pull lever with red ball knob on the right flank
        const [vx, vz] = at(off + 0.41, 0.10);
        shape(G.cyl, M.brass, vx, DECK_Y + 1.15, vz, 0.03, 0.42, 0.03);
        shape(G.sphere, M.rubyBottle, vx, DECK_Y + 1.38, vz, 0.08, 0.08, 0.08);

        // Ergonomic Casino Slot Stool with flared bell base & footrest ring
        const sx = x + Math.sin(ry) * 1.05;
        const sz = z + Math.cos(ry) * 1.05;
        shape(G.stoolPedestal, M.brass, sx, DECK_Y, sz, 1, 1, 1);
        shape(G.ring, M.brass, sx, DECK_Y + 0.28, sz, 0.42, 0.8, 0.42);
        shape(G.domedCushion, M.velvetRed, sx, DECK_Y + 0.68, sz, 0.95, 0.95, 0.95);
        shape(G.ring, M.brass, sx, DECK_Y + 0.67, sz, 0.48, 0.5, 0.48);
        // Low upright backrest on a brass post at the rim, away from the
        // machine. It was a flat velvet puck turned across the bank, which
        // read as a second cushion hovering beside the first.
        const backX = sx + Math.sin(ry) * 0.23;
        const backZ = sz + Math.cos(ry) * 0.23;
        shape(G.cyl, M.brass, backX, DECK_Y + 0.93, backZ, 0.03, 0.18, 0.03);
        shape(G.box, M.velvetRed, backX, DECK_Y + 1.07, backZ, 0.38, 0.18, 0.06, { ry });
        shape(G.box, M.brass, backX, DECK_Y + 1.165, backZ, 0.40, 0.015, 0.07, { ry });
      }
    });
  }
  for (let i = 0; i < 3; i++) {
    slotBank(-10.6, z0 + 8 + i * 11, Math.PI / 2, 6);
    slotBank(10.6, z0 + 8 + i * 11, -Math.PI / 2, 6);
  }

  // -------------------------------------------------------------------------
  // 5. THE GRAND CASINO ROYALE BAR & LUXURY LOUNGE
  // -------------------------------------------------------------------------
  {
    const backZ = z0 + 1.2;  // -58.8 against aft wall
    const barZ = z0 + 3.6;   // -56.4 counter position
    const stoolZ = z0 + 4.58; // -55.42 stools in front

    const BAR_BOTTLES = [
      { geo: G.bottleWhisky, glass: M.glassAmberDark, liq: M.liqWhisky, label: M.labelScotch, foil: M.foilBlack,
        d: 0.088, h: 0.300, liqD: 0.90, fill: 0.62, labY: 0.13, labH: 0.30, neckD: 0.37, foilY: 0.80, foilH: 0.21 },
      { geo: G.bottleWhisky, glass: M.glassFlint, liq: M.liqRum, label: M.labelBourbon, foil: M.foilGold,
        d: 0.090, h: 0.290, liqD: 0.90, fill: 0.58, labY: 0.13, labH: 0.30, neckD: 0.37, foilY: 0.80, foilH: 0.21 },
      { geo: G.bottleDecanter, glass: M.glassFlint, liq: M.liqCognac, label: M.labelCognac, foil: M.cork,
        d: 0.104, h: 0.265, liqD: 0.80, fill: 0.52, labY: 0.15, labH: 0.26, neckD: 0.40, foilY: 0.90, foilH: 0.14 },
      { geo: G.bottleVodka, glass: M.glassFlint, liq: M.liqClear, label: M.labelVodka, foil: M.foilSilver,
        d: 0.084, h: 0.318, liqD: 0.88, fill: 0.66, labY: 0.16, labH: 0.32, neckD: 0.44, foilY: 0.88, foilH: 0.16 },
      { geo: G.bottleVodka, glass: M.glassBottleGreen, liq: M.liqGin, label: M.labelGin, foil: M.foilGold,
        d: 0.086, h: 0.310, liqD: 0.88, fill: 0.64, labY: 0.16, labH: 0.32, neckD: 0.44, foilY: 0.88, foilH: 0.16 },
      { geo: G.bottleWine, glass: M.glassBottleGreen, liq: M.liqRedWine, label: M.labelWine, foil: M.foilBurgundy,
        d: 0.078, h: 0.328, liqD: 0.86, fill: 0.60, labY: 0.17, labH: 0.30, neckD: 0.39, foilY: 0.86, foilH: 0.17 },
      { geo: G.bottleChampagne, glass: M.glassDeadLeaf, liq: M.liqChampagne, label: M.labelChampagne, foil: M.foilGold,
        d: 0.094, h: 0.332, liqD: 0.86, fill: 0.56, labY: 0.14, labH: 0.26, neckD: 0.48, foilY: 0.84, foilH: 0.19 },
      { geo: G.bottleLiqueur, glass: M.glassSmoke, liq: M.liqCampari, label: M.labelLiqueur, foil: M.foilBurgundy,
        d: 0.090, h: 0.262, liqD: 0.90, fill: 0.66, labY: 0.15, labH: 0.28, neckD: 0.38, foilY: 0.86, foilH: 0.17 },
      { geo: G.bottleLiqueur, glass: M.glassCobalt, liq: M.liqCuracao, label: M.labelLiqueur, foil: M.foilSilver,
        d: 0.088, h: 0.268, liqD: 0.90, fill: 0.62, labY: 0.15, labH: 0.28, neckD: 0.38, foilY: 0.86, foilH: 0.17 },
      { geo: G.bottleLiqueur, glass: M.glassFlint, liq: M.liqAbsinthe, label: M.labelGin, foil: M.foilGold,
        d: 0.086, h: 0.272, liqD: 0.90, fill: 0.60, labY: 0.15, labH: 0.28, neckD: 0.38, foilY: 0.86, foilH: 0.17 },
    ];
    function bottle(b, x, y, z, ry = 0) {
      const d = b.d, h = b.h;
      shape(G.cylBase, b.liq, x, y + h * 0.02, z, d * b.liqD, h * b.fill, d * b.liqD);
      shape(b.geo, b.glass, x, y, z, d, h, d, { ry });
      shape(G.labelBand, b.label, x, y + h * b.labY, z, d * 1.03, h * b.labH, d * 1.03, { ry });
      shape(G.capBand, b.foil, x, y + h * b.foilY, z, d * b.neckD, h * b.foilH, d * b.neckD, { ry });
    }

    prop(() => {
      // Back-bar dark mahogany backboard with gold trim
      box(M.darkWood, 0, DECK_Y + 1.8, backZ, 14.0, 3.6, 0.35);
      box(M.goldTrim, 0, DECK_Y + 3.6, backZ + 0.18, 14.2, 0.08, 0.08);
      box(M.goldTrim, 0, DECK_Y + 0.04, backZ + 0.18, 14.2, 0.08, 0.08);

      // 3 illuminated glass shelves
      for (let s = 0; s < 3; s++) {
        const sy = DECK_Y + 1.1 + s * 0.62;
        box(M.crystalGlass, 0, sy, backZ + 0.28, 13.4, 0.03, 0.30);
        box(M.warmLampBright, 0, sy - 0.02, backZ + 0.28, 13.2, 0.02, 0.24);
        box(M.brass, 0, sy + 0.035, backZ + 0.42, 13.4, 0.025, 0.025);

        for (let i = 0; i < 62; i++) {
          const bx = -6.1 + i * 0.198;
          const j = Math.sin((i + 1) * 12.9898 + s * 78.233) * 0.5;
          const run = Math.floor(i / 3) + s * 4;
          bottle(BAR_BOTTLES[run % BAR_BOTTLES.length],
            bx, sy + 0.016, backZ + 0.29 + j * 0.055, j * Math.PI * 2);
        }
      }

      // Bar counter (mahogany base + black marble top + brass moldings)
      box(M.darkWood, 0, DECK_Y + 0.56, barZ, 14.0, 1.12, 1.0);
      box(M.black, 0, DECK_Y + 1.15, barZ + 0.05, 14.2, 0.08, 1.2);
      box(M.brass, 0, DECK_Y + 1.18, barZ + 0.62, 14.3, 0.06, 0.14);
      box(M.brass, 0, DECK_Y + 0.18, barZ + 0.66, 14.2, 0.06, 0.06);

      // On-counter: silver shakers, and champagne standing in its ice bucket.
      shape(G.cyl, M.steel, -2.5, DECK_Y + 1.32, barZ, 0.13, 0.32, 0.13);
      shape(G.cyl, M.steel, 2.5, DECK_Y + 1.32, barZ, 0.13, 0.32, 0.13);
      shape(G.cyl, M.steel, 0, DECK_Y + 1.32, barZ, 0.28, 0.26, 0.28);
      bottle(BAR_BOTTLES[6], 0, DECK_Y + 1.36, barZ, 0.6);

      // The bartender's working line
      box(M.brass, -1.0, DECK_Y + 1.20, barZ - 0.34, 2.6, 0.02, 0.22);
      for (let i = 0; i < 5; i++) {
        const wx = -2.1 + i * 0.55;
        const b = BAR_BOTTLES[[0, 3, 4, 7, 1][i]];
        bottle(b, wx, DECK_Y + 1.21, barZ - 0.34, 0.4 + i);
        shape(G.cyl, M.pourSpout, wx + 0.012, DECK_Y + 1.21 + b.h * 1.035, barZ - 0.34,
          0.019, 0.055, 0.019, { rz: 0.30 });
      }

      // Crystal stemware
      for (let i = 0; i < 11; i++) {
        const gx = -5.4 + i * 1.08;
        const t = i % 3;
        if (t === 0) {
          shape(G.coupeGlass, M.crystalCut, gx, DECK_Y + 1.19, barZ + 0.24, 0.104, 0.135, 0.104);
        } else if (t === 1) {
          shape(G.martiniGlass, M.crystalCut, gx, DECK_Y + 1.19, barZ + 0.24, 0.112, 0.165, 0.112);
          shape(G.cylBase, M.liqCampari, gx, DECK_Y + 1.27, barZ + 0.24, 0.05, 0.018, 0.05);
        } else {
          shape(G.tumblerGlass, M.crystalCut, gx, DECK_Y + 1.19, barZ + 0.24, 0.078, 0.100, 0.078);
          shape(G.cylBase, M.liqWhisky, gx, DECK_Y + 1.20, barZ + 0.24, 0.064, 0.038, 0.064);
        }
      }

      // 9 Luxury contoured red velvet & brass bar stools with footrest ring
      for (let i = 0; i < 9; i++) {
        const stX = -6.0 + i * 1.5;
        shape(G.stoolPedestal, M.brass, stX, DECK_Y, stoolZ, 1, 1, 1);
        shape(G.ring, M.brass, stX, DECK_Y + 0.28, stoolZ, 0.44, 0.8, 0.44);
        // Crown at +0.92, 6 cm over BAR_STOOL_TOP: the guests' thighs sink
        // into the dome rather than resting on its rim.
        shape(G.domedCushion, M.velvetRed, stX, DECK_Y + 0.74, stoolZ, 1.0, 1.0, 1.0);
        shape(G.ring, M.brass, stX, DECK_Y + 0.73, stoolZ, 0.50, 0.6, 0.50);
      }

      // Side Lounge corners (Chesterfield tufted red velvet sofas with bun feet & cocktail tables)
      for (const lx of [-9.5, 9.5]) {
        // 4 Turned bun feet with brass collars
        for (const [fx, fz] of [[-1.2, -0.4], [1.2, -0.4], [-1.2, 0.4], [1.2, 0.4]]) {
          shape(G.bunFoot, M.mahoganyGloss, lx + fx, DECK_Y, barZ + 0.6 + fz, 1, 1, 1);
          shape(G.ring, M.brass, lx + fx, DECK_Y + 0.02, barZ + 0.6 + fz, 0.22, 0.5, 0.22);
        }
        // Mahogany sofa plinth frame
        box(M.darkWood, lx, DECK_Y + 0.12, barZ + 0.6, 2.76, 0.10, 1.16);
        box(M.goldTrim, lx, DECK_Y + 0.17, barZ + 0.6, 2.80, 0.02, 1.20);

        // Deep plush double seat cushions with rounded bevels
        shape(G.sofaCushion, M.velvetRed, lx - 0.64, DECK_Y + 0.30, barZ + 0.62, 1, 1, 1);
        shape(G.sofaCushion, M.velvetRed, lx + 0.64, DECK_Y + 0.30, barZ + 0.62, 1, 1, 1);

        // Rolled scroll armrests on left and right
        shape(G.cyl, M.velvetRed, lx - 1.36, DECK_Y + 0.54, barZ + 0.62, 0.24, 1.10, 0.24, { rx: Math.PI / 2 });
        shape(G.sphere, M.velvetRed, lx - 1.36, DECK_Y + 0.54, barZ + 1.17, 0.24, 0.24, 0.24);
        shape(G.cyl, M.velvetRed, lx + 1.36, DECK_Y + 0.54, barZ + 0.62, 0.24, 1.10, 0.24, { rx: Math.PI / 2 });
        shape(G.sphere, M.velvetRed, lx + 1.36, DECK_Y + 0.54, barZ + 1.17, 0.24, 0.24, 0.24);

        // Deep tufted backrest with rolled top scroll crest
        box(M.velvetRed, lx, DECK_Y + 0.60, barZ + 0.08, 2.50, 0.54, 0.26);
        shape(G.cyl, M.velvetRed, lx, DECK_Y + 0.86, barZ + 0.04, 0.22, 2.56, 0.22, { rz: Math.PI / 2 });

        // Cocktail Table with beveled top and curved pedestal feet
        box(M.mahoganyGloss, lx, DECK_Y + 0.38, barZ + 2.0, 1.55, 0.06, 0.95);
        shape(G.ring, M.goldTrim, lx, DECK_Y + 0.38, barZ + 2.0, 1.58, 0.4, 0.98);
        shape(G.cylBase, M.brass, lx - 0.55, DECK_Y, barZ + 2.0, 0.10, 0.35, 0.10);
        shape(G.cylBase, M.brass, lx + 0.55, DECK_Y, barZ + 2.0, 0.10, 0.35, 0.10);

        // Claret open on the cocktail table, two flutes beside it.
        bottle(BAR_BOTTLES[5], lx, DECK_Y + 0.42, barZ + 2.0, 0.9);
        shape(G.fluteGlass, M.crystalCut, lx - 0.34, DECK_Y + 0.42, barZ + 2.05, 0.085, 0.22, 0.085);
        shape(G.fluteGlass, M.crystalCut, lx + 0.34, DECK_Y + 0.42, barZ + 1.95, 0.085, 0.22, 0.085);
      }
    });

    // Master High-Resolution CASINO ROYALE Sign (Mounted high on back-bar facing +Z into room)
    const sign = canvasMat(1024, 256, (g, W, H) => {
      const bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#060305');
      bg.addColorStop(0.5, '#160812');
      bg.addColorStop(1, '#060305');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      g.strokeStyle = '#d4af37';
      g.lineWidth = 5;
      g.strokeRect(12, 12, W - 24, H - 24);
      g.strokeStyle = '#fff0b5';
      g.lineWidth = 1.5;
      g.strokeRect(18, 18, W - 36, H - 36);

      g.font = '22px "Georgia", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f3dd9e';
      g.fillText('♠   ♥   ♦   ♣', W / 2, 48);

      const goldGrad = g.createLinearGradient(0, 75, 0, 150);
      goldGrad.addColorStop(0, '#ffffff');
      goldGrad.addColorStop(0.3, '#fff4cc');
      goldGrad.addColorStop(0.6, '#e8c063');
      goldGrad.addColorStop(1, '#9e7208');

      g.shadowColor = 'rgba(232, 192, 99, 0.95)';
      g.shadowBlur = 20;
      g.font = 'bold 54px "Cinzel", "Times New Roman", "Playfair Display", serif';
      g.fillStyle = goldGrad;
      g.fillText('CASINO ROYALE', W / 2, 116);
      g.shadowBlur = 0;

      g.font = '600 20px "Geist Mono", "Century Gothic", sans-serif';
      g.fillStyle = '#fdf4d7';
      g.fillText('· SALON PRIVÉ & GRAND LUXE ·', W / 2, 180);

      g.strokeStyle = '#e8c063';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(W / 2 - 220, 210);
      g.lineTo(W / 2 + 220, 210);
      g.stroke();
    }, { emissive: 0xffffff, emissiveIntensity: 1.5, roughness: 0.25 });
    casinoNeon.push(sign);
    prop(() => shape(G.card, sign, 0, DECK_Y + 3.25, backZ + 0.20, 7.6, 1.9, 1));

    chandelier(-3.5, barZ);
    chandelier(3.5, barZ);
    addCasinoLight(0, DECK_Y + 2.8, barZ, 0xffd280, 24, 18);
  }

  // Coffered mahogany deckhead. The first version was three fat beams and a
  // blank cream slab — a warehouse, not a 1912 smoking room. Each bay now
  // carries a plaster coffer with the Olympic star medallion, the beams are
  // stepped and gilt-beaded, and a cornice runs the room.
  prop(() => {
    const xBeams = [-9.6, -4.8, 0, 4.8, 9.6];
    const zBeams = [];
    for (let z = z0 + 3.6; z < z1 - 1.4; z += 4.8) zBeams.push(z);
    const xEdge = [-(SUP_X2 - 0.52), ...xBeams, SUP_X2 - 0.52];
    const zEdge = [z0 + 0.52, ...zBeams, z1 - 0.52];

    for (let i = 0; i < xEdge.length - 1; i++) {
      for (let j = 0; j < zEdge.length - 1; j++) {
        const xa = xEdge[i] + 0.18, xb = xEdge[i + 1] - 0.18;
        const za = zEdge[j] + 0.18, zb = zEdge[j + 1] - 0.18;
        const w = xb - xa, d = zb - za;
        if (w < 0.7 || d < 0.7) continue;
        box(M.casinoCoffer, (xa + xb) / 2, CEIL_Y - 0.04, (za + zb) / 2, w, 0.035, d);
        const mx = (xa + xb) / 2, mz = (za + zb) / 2;
        shape(G.cyl32, M.plasterShade, mx, CEIL_Y - 0.08, mz, 0.95, 0.04, 0.95);
        shape(G.ring, M.gilt, mx, CEIL_Y - 0.11, mz, 0.82, 1.7, 0.82);
        shape(G.sphere, M.giltPale, mx, CEIL_Y - 0.14, mz, 0.16, 0.12, 0.16);
      }
    }

    const spanX = SUP_X2 * 2 - 1.05;
    const spanZ = Math.abs(z1 - z0) - 1.05;
    for (const z of zBeams) {
      box(M.mahoganyGloss, 0, CEIL_Y - 0.09, z, spanX, 0.08, 0.40);
      box(M.darkWood, 0, CEIL_Y - 0.18, z, spanX, 0.12, 0.24);
      box(M.gilt, 0, CEIL_Y - 0.26, z, spanX, 0.03, 0.11);
    }
    for (const x of xBeams) {
      box(M.mahoganyGloss, x, CEIL_Y - 0.09, (z0 + z1) / 2, 0.40, 0.08, spanZ);
      box(M.darkWood, x, CEIL_Y - 0.18, (z0 + z1) / 2, 0.24, 0.12, spanZ);
      box(M.gilt, x, CEIL_Y - 0.26, (z0 + z1) / 2, 0.11, 0.03, spanZ);
    }
    for (const x of xBeams) for (const z of zBeams) {
      shape(G.cyl32, M.mahoganyGloss, x, CEIL_Y - 0.20, z, 0.52, 0.10, 0.52);
      shape(G.ring, M.gilt, x, CEIL_Y - 0.26, z, 0.40, 1.8, 0.40);
      shape(G.sphere, M.giltPale, x, CEIL_Y - 0.30, z, 0.13, 0.11, 0.13);
    }

    const corniceX = SUP_X2 - 0.40;
    for (const sx of [-1, 1]) {
      box(M.mahoganyGloss, sx * corniceX, CEIL_Y - 0.16, (z0 + z1) / 2, 0.36, 0.22, spanZ + 0.3);
      box(M.gilt, sx * (corniceX - 0.08), CEIL_Y - 0.28, (z0 + z1) / 2, 0.10, 0.04, spanZ + 0.2);
      for (let z = z0 + 3; z < z1 - 2; z += 8) {
        box(M.warmLampBright, sx * 11.85, CEIL_Y - 0.36, z, 0.08, 0.05, 6.2);
      }
    }
    for (const z of [z0 + 0.48, z1 - 0.48]) {
      box(M.mahoganyGloss, 0, CEIL_Y - 0.16, z, spanX + 0.2, 0.22, 0.36);
      box(M.gilt, 0, CEIL_Y - 0.28, z, spanX + 0.1, 0.04, 0.10);
    }
  });
}
console.log('[cruise] casino room done');

// ---------------------------------------------------------------------------
// Room 2 — the ATRIUM, amidships. The room you arrive in: doors port and
// starboard onto the promenade deck, reception, and the way fore and aft.
// ---------------------------------------------------------------------------
{
  const [z0, z1] = ATRIUM_Z;
  const F = DECK_Y + 0.02;
  stairwellSlab(M.parquet, -SUP_X2 + WALL_T, SUP_X2 - WALL_T, z0 + WALL_T, z1 - WALL_T,
    DECK_Y, F);
  // A woven compass-rose rug — the one thing that tells you where amidships is
  // once you are inside and have lost the horizon. Its detailed 16-point rose,
  // rope border and Greek-key band live in one high-resolution texture so the
  // design remains coherent instead of breaking into overlapping box edges.
  //
  // NOT a prop, and this is the trap the whole map fell into once: `prop` in
  // cityBoxes means "solid at ANY height", because the step-up shortcut must
  // not lift the player onto the furniture. Applied to a 2 cm floor inlay that
  // makes it a full-height wall — this rose was a 5 m bollard across the
  // atrium, and you could not walk forward out of the lobby. Anything laid
  // FLAT ON a floor is part of that floor and is emitted plain.
  shape(G.cyl64, M.atriumRug, 0, F + 0.008, -5, 5.4, 0.016, 5.4);

  prop(() => {
    // Reception desk, against the after bulkhead. It keeps its corner: the
    // arts well is cut in the FORWARD starboard quadrant, 8 m ahead of it.
    box(M.darkWood, 6.5, DECK_Y + 0.55, 0.6, 5.4, 1.1, 0.9);
    shape(receptionTop, M.mahoganyGloss, 6.5, DECK_Y + 1.13, 0.6, 1, 1, 1);
    box(M.brass, 6.5, DECK_Y + 1.075, 0.07, 5.42, 0.024, 0.025);
    box(M.brass, 6.5, DECK_Y + 0.13, 0.13, 5.25, 0.045, 0.035);
    for (let i = 0; i < 5; i++) {
      const x = 4.42 + i * 1.04;
      box(M.midWood, x, DECK_Y + 0.60, 0.135, 0.94, 0.72, 0.065);
      box(M.mahoganyGloss, x, DECK_Y + 0.60, 0.095, 0.79, 0.57, 0.035);
      for (const dx of [-0.43, 0.43])
        box(M.brass, x + dx, DECK_Y + 0.60, 0.085, 0.013, 0.64, 0.012);
    }
    // Brochure display: timber stand, brass dividers and cream paper inserts.
    box(M.midWood, 8.1, DECK_Y + 1.31, 0.60, 0.85, 0.24, 0.32);
    for (let i = 0; i < 3; i++) {
      box(M.linen, 7.83 + i * 0.27, DECK_Y + 1.43, 0.55, 0.21, 0.26, 0.035);
      box(M.funnelNavy, 7.83 + i * 0.27, DECK_Y + 1.45, 0.527, 0.16, 0.075, 0.008);
      box(M.brass, 7.72 + i * 0.27, DECK_Y + 1.32, 0.42, 0.014, 0.23, 0.025);
    }
    box(M.lamp, 6.5, DECK_Y + 1.2, 0.55, 0.24, 0.1, 0.24);
    // Key rack on the bulkhead wall behind the desk.
    box(M.midWood, 6.5, DECK_Y + 2.2, 1.79, 5.0, 1.8, 0.08);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 12; col++) {
      const x = 4.4 + col * 0.38, y = DECK_Y + 2.78 - row * 0.53;
      box(M.mahoganyGloss, x, y, 1.70, 0.33, 0.44, 0.09);
      box(M.brass, x, y - 0.12, 1.644, 0.15, 0.065, 0.018);
      shape(G.sphere, M.brass, x, y + 0.02, 1.635, 0.035, 0.035, 0.025);
    }
    for (const y of [1.32, 3.1])
      box(M.mahoganyGloss, 6.5, DECK_Y + y, 1.68, 5.15, 0.10, 0.18);
    for (const x of [3.95, 9.05])
      box(M.mahoganyGloss, x, DECK_Y + 2.2, 1.68, 0.10, 1.85, 0.18);

    // The lobby's four quadrants, once the second stair is cut: cabin flight
    // aft to port, reception aft to starboard, arts flight forward to
    // starboard — and this seating group, mirrored across to port so it is not
    // standing in the new well. The compass rose keeps the middle.
    frame(-9, -3.2, 0, () => {
    // Keep the cabin stair landing clear: both sofas now sit side by side
    // against the casino bulkhead instead of facing each other across the
    // route to the cabins.
    for (const [sx, sz, ry] of [[1.3, -7.6, Math.PI], [4.5, -7.6, Math.PI]])
      loungeChair(sx, sz, ry, 3);
    // Compact 1930s ocean-liner coffee table: an almost-black ebony top on a
    // broad stepped pedestal. The old four thin brass legs vanished into the
    // parquet; this dark central silhouette stays legible without crowding the
    // narrow passage between the two sofas.
    // Centre the coffee table on the new two-sofa seating group.
    const tableX = 2.9, tableZ = -5;
    shape(G.cylBase, M.artDecoEbony, tableX, DECK_Y + 0.015, tableZ,
      0.70, 0.075, 0.50);
    shape(G.cylBase, M.mahoganyGloss, tableX, DECK_Y + 0.09, tableZ,
      0.54, 0.09, 0.38);
    shape(G.cylBase, M.artDecoEbony, tableX, DECK_Y + 0.18, tableZ,
      0.29, 0.22, 0.22);
    // Four gilt flutes catch the light on every side of the pedestal.
    box(M.brass, tableX, DECK_Y + 0.29, tableZ - 0.114, 0.035, 0.19, 0.018);
    box(M.brass, tableX, DECK_Y + 0.29, tableZ + 0.114, 0.035, 0.19, 0.018);
    box(M.brass, tableX - 0.154, DECK_Y + 0.29, tableZ, 0.018, 0.19, 0.035);
    box(M.brass, tableX + 0.154, DECK_Y + 0.29, tableZ, 0.018, 0.19, 0.035);
    shape(G.cylBase, M.brass, tableX, DECK_Y + 0.40, tableZ,
      0.43, 0.025, 0.31);
    shape(atriumTableUnderTop, M.mahoganyGloss,
      tableX, DECK_Y + 0.415, tableZ, 1, 1, 1);
    shape(atriumTableTop, M.artDecoEbony,
      tableX, DECK_Y + 0.475, tableZ, 1, 1, 1);
    // A restrained mahogany inset and perimeter stringing keep the top cosy
    // rather than reading as a flat black slab.
    shape(atriumTableInset, M.mahoganyGloss,
      tableX, DECK_Y + 0.541, tableZ, 1, 1, 1);
    box(M.brass, tableX, DECK_Y + 0.527, tableZ - 0.414, 1.46, 0.018, 0.018);
    box(M.brass, tableX, DECK_Y + 0.527, tableZ + 0.414, 1.46, 0.018, 0.018);
    box(M.brass, tableX - 0.799, DECK_Y + 0.527, tableZ, 0.018, 0.018, 0.70);
    box(M.brass, tableX + 0.799, DECK_Y + 0.527, tableZ, 0.018, 0.018, 0.70);
    box(M.linen, tableX + 0.25, DECK_Y + 0.556, tableZ,
      0.35, 0.025, 0.26, 0.15);

    });
    // Potted palms, because every liner lobby has them.
    for (const [px, pz] of [[-11, -3], [-11, -9.5], [11, -3], [11, -9.5]]) {
      // Tapered ceramic planter, raised rim and visible soil.
      shape(G.plantPot, M.potCeramic, px, DECK_Y + 0.36, pz, 1.05, 0.72, 1.05);
      shape(G.torus, M.potRim, px, DECK_Y + 0.72, pz, 1.0, 0.18, 1.0);
      shape(G.cyl, M.potSoil, px, DECK_Y + 0.705, pz, 0.82, 0.035, 0.82);

      // The trunk is built in tapered sections. Small offsets and collar rings
      // give it an organic lean and the scars left by old fronds.
      const trunkBase = DECK_Y + 0.72;
      const trunkSegments = 5;
      for (let i = 0; i < trunkSegments; i++) {
        const t = i / trunkSegments;
        const x = px + Math.sin(i * 0.8) * 0.025;
        const z = pz + Math.cos(i * 0.7) * 0.018;
        const radius = 0.24 - t * 0.07;
        shape(G.palmTrunk, M.palmTrunk, x, trunkBase + i * 0.25, z,
          radius, 0.27, radius);
        if (i > 0)
          shape(G.torus, M.palmTrunk, x, trunkBase + i * 0.25, z,
            radius * 1.05, 0.55, radius * 1.05);
      }

      const crownY = trunkBase + trunkSegments * 0.25;
      shape(G.sphere, M.palmTrunk, px, crownY - 0.03, pz, 0.30, 0.22, 0.30);

      // Two irregular crowns: broad mature leaves outside, younger upright
      // leaves within. Every frond curves and droops along its own length.
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.11;
        const length = 1.25 + (i % 4) * 0.11;
        shape(G.palmFrond, i % 3 ? M.palmLeaf : M.palmLeafLight,
          px, crownY + (i % 2) * 0.055, pz,
          1.0, 1.0, length, { ry: a, rz: (i % 3 - 1) * 0.06 });
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.25;
        shape(G.palmFrond, M.palmLeafLight, px, crownY + 0.04, pz,
          0.72, 1.35, 0.82, { ry: a, rx: -0.38 });
      }
    }
  });

  // A chandelier over the rose, and downlights round the edge.
  prop(() => {
    shape(G.cyl, M.brass, 0, CEIL_Y - 0.18, -5, 0.1, 0.36, 0.1);
    shape(G.cyl32, M.brass, 0, CEIL_Y - 0.5, -5, 2.6, 0.1, 2.6);
    shape(G.cyl32, M.brass, 0, CEIL_Y - 0.95, -5, 1.7, 0.08, 1.7);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      shape(G.sphere, M.lamp, Math.sin(a) * 1.3, CEIL_Y - 0.55, -5 + Math.cos(a) * 1.3,
        0.2, 0.28, 0.2);
      shape(G.sphere, M.lamp, Math.sin(a) * 0.85, CEIL_Y - 1.0, -5 + Math.cos(a) * 0.85,
        0.16, 0.22, 0.16);
    }
    for (let z = z0 + 3; z < z1 - 1; z += 4)
      for (const x of [-9.5, 9.5]) box(M.lamp, x, CEIL_Y - 0.1, z, 0.9, 0.08, 0.9);
  });

  // Signs over the two inner doorways, so the player knows which way is which
  // before walking the length of the ship to find out.
  const wayfind = (label, z, ry) => {
    const m = canvasMat(512, 96, (g, W, H) => {
      g.fillStyle = '#12314f';
      g.fillRect(0, 0, W, H);
      paintText(g, label, W / 2, H / 2, 38, '#e8c063');
    }, { emissive: 0xffffff, emissiveIntensity: 0.35 });
    prop(() => shape(G.card, m, 0, DECK_Y + 3.35, z, 3.8, 0.68, 1, { ry }));
  };
  wayfind('◄ CASINO ROYALE', z0 + 0.4, 0);
  wayfind('MUSÉE JULES VERNE ►', z1 - 0.4, Math.PI);
}

// ---------------------------------------------------------------------------
// Cabin 214's own point lights. Trimmed between day and night rather than
// switched, for the same reason the ballroom's are: the suite is on the lower
// deck with no daylight in it at any hour, so its scheme is concealed cove
// wash plus lamps around the clock.
const cabinLights = [];

// Room 3 — the CABIN DECK. A T-landing at the foot of the stair: one arm is
// the centreline coursive (214–218, even starboard, odd port, increasing
// toward the bow), the other is a port alley (219–223) outboard of the
// stair. Both coursives are the same 6 m wide: the starboard run is x = ±3,
// the port run is hull to x = -7. 219–223 open off the hull side of that
// alley so they do not sit on the back of 215/217. Cabin 214, to starboard,
// is the only door that opens: it is the way home, and a corridor of doors
// that all open is a corridor of empty boxes. The 214–218 coursive runs
// past 214's own bulkhead so 216/218 are not painted on the suite.
// ---------------------------------------------------------------------------
{
  const DECK_Y = CABIN_Y;
  const CEIL_Y = CABIN_CEIL_Y;
  const [z0] = CABIN_Z;
  const F = DECK_Y + 0.02;
  const COR = 3.0;                    // corridor half width (214–218 = 6 m)
  const hallZ0 = z0 + WALL_T;
  const hallZ1 = CABIN_EXTENSION_Z - WALL_T / 2;
  // T-landing: the stair is 4 m (x = -7 to -3), its starboard face ON the
  // 214–218 port wall so you walk off the last tread into that coursive.
  // The 219–223 alley is the same 6 m as 214–218: hull (x = -13) to
  // x = -7. 215/217 occupy the 4 m strip between that wall and the main
  // corridor; 219–223 sit on the HULL side of the alley so the two sets
  // of doors do not share a wall.
  const PORT_WALL = -7;               // 6 m inboard of the hull, matches 214–218
  // Carry the public runner all the way to 215's aft bulkhead at z = 9.4.
  // Stopping it at 8.7 left a shallow recess of the underlying mauve cabin
  // carpet exposed directly in front of that white wall.
  const LANDING = [6.4, 9.4];

  longSlab(M.corridorCarpet, -COR, COR, hallZ0, hallZ1, DECK_Y, F);

  // Corridor walls. Starboard carries one opening — 214 — and it is a real
  // hole; the others are leaves in a frame. Port is broken at the stair
  // landing. Both runs go PAST 214's forward bulkhead so 216/218 have wall
  // of their own, instead of being painted on the suite.
  wallWithHoles(M.cream, 'z', COR, WALL_T, hallZ0, hallZ1, DECK_Y, CEIL_Y,
    [[5.0, 6.2, DOOR_H]]);
  // Port wall of 214–218: open along the whole stair + landing. A hole only
  // at the landing left the flight's starboard rail buried in 34 cm of cream.
  wallWithHoles(M.cream, 'z', -COR, WALL_T, hallZ0, hallZ1, DECK_Y, CEIL_Y,
    [[hallZ0, LANDING[1], CEIL_Y - DECK_Y]]);

  // Flat in front of the stair, connecting the two 6 m coursives.
  longSlab(M.corridorCarpet, CABIN_STAIR.x0, CABIN_STAIR.x1, LANDING[0], LANDING[1], DECK_Y, F);

  // The port suites and the rest of starboard: sealed, with doors painted in
  // as joinery. Frame, leaf, handle, number plate.
  function cabinDoor(x, z, ry, number) {
    atY(0, x, z, ry, () => prop(() => {
      box(M.midWood, 0, DECK_Y + DOOR_H / 2, 0, 1.26, DOOR_H + 0.12, 0.09);
      box(M.darkWood, 0, DECK_Y + DOOR_H / 2, -0.05, 1.1, DOOR_H - 0.06, 0.06);
      for (const y of [0.62, 1.65]) {
        box(M.brass, 0, DECK_Y + y, -0.087, 0.88, 0.74, 0.012);
        box(M.midWood, 0, DECK_Y + y, -0.097, 0.82, 0.68, 0.018);
      }
      shape(G.cyl, M.brass, 0.42, DECK_Y + 1.02, -0.11, 0.06, 0.16, 0.06,
        { rz: Math.PI / 2 });
      const plate = canvasMat(128, 64, (g, W, H) => {
        g.fillStyle = '#c9a24a';
        g.fillRect(0, 0, W, H);
        paintText(g, number, W / 2, H / 2, 40, '#2a1c08');
      }, { roughness: 0.35, metalness: 0.5 });
      shape(G.card, plate, 0, DECK_Y + 2.22, -0.11, 0.44, 0.22, 1, { ry: Math.PI });
    }));
  }
  // Even numbers starboard, odd port, increasing toward the bow. 214 is the
  // open suite (z = 4–16) and is not in this list; 216 and 218 sit forward
  // of that bulkhead. 215 is after the landing, never over the stairwell.
  const doorX = (side) => side > 0 ? COR - WALL_T / 2 - 0.06 : -COR + WALL_T / 2 + 0.06;
  const doorRy = (side) => side > 0 ? Math.PI / 2 : -Math.PI / 2;
  cabinDoor(doorX(-1), 12.6, doorRy(-1), '215');
  cabinDoor(doorX(+1), 19.5, doorRy(+1), '216');
  cabinDoor(doorX(-1), 19.5, doorRy(-1), '217');
  cabinDoor(doorX(+1), 26.5, doorRy(+1), '218');

  // Port alley — the same 6 m as 214–218, hull to x = -7. The inboard wall
  // is the back of 215/217 and starts AFTER the landing (a wall against
  // the stair buries the handrail). 219–223 are on the HULL, facing the
  // alley: putting them on PORT_WALL stacked them on top of 215/217.
  longSlab(M.corridorCarpet, -SUP_X2 + WALL_T / 2, PORT_WALL, hallZ0, hallZ1, DECK_Y, F);
  wallWithHoles(M.cream, 'z', PORT_WALL, WALL_T, LANDING[1], hallZ1, DECK_Y, CEIL_Y, []);
  wallWithHoles(M.cream, 'x', 2.2, WALL_T, -SUP_X2, PORT_WALL, DECK_Y, CEIL_Y, []);
  const hullDoorX = -SUP_X2 + WALL_T / 2 + 0.06;
  for (const [z, n] of [[11.0, '219'], [15.0, '220'], [19.0, '221'], [23.0, '222'], [27.0, '223']])
    cabinDoor(hullDoorX, z, -Math.PI / 2, n);
  prop(() => {
    for (let z = hallZ0 + 1.6; z < hallZ1 - 0.8; z += 3.2)
      box(M.lamp, (-SUP_X2 + PORT_WALL) / 2, CEIL_Y - 0.09, z, 1.4, 0.07, 0.5);
  });

  // Cross-bulkheads for 215/217 (the 4 m strip between the two coursives)
  // and a full station at z = 23 with both coursives cut through. 214
  // already owns starboard at z = 4 and z = 16.
  wallWithHoles(M.cream, 'x', 9.4, WALL_T, PORT_WALL, -COR, DECK_Y, CEIL_Y, []);
  wallWithHoles(M.cream, 'x', 16.0, WALL_T, PORT_WALL, -COR, DECK_Y, CEIL_Y, []);
  wallWithHoles(M.cream, 'x', 23.0, WALL_T, -SUP_X2, SUP_X2, DECK_Y, CEIL_Y,
    [[-COR, COR, 3.0], [-SUP_X2, PORT_WALL, 3.0]]);

  // 214's own doorway: architrave and an open leaf swung back into the suite,
  // so the opening reads as a door standing open, not as a missing wall.
  prop(() => {
    box(M.midWood, COR, DECK_Y + DOOR_H + 0.06, 5.6, 0.36, 0.12, 1.35);
    for (const dz of [5.0, 6.2])
      box(M.midWood, COR, DECK_Y + DOOR_H / 2, dz, 0.36, DOOR_H, 0.09);
    box(M.darkWood, COR + 0.55, DECK_Y + DOOR_H / 2, 6.72, 0.06, DOOR_H - 0.06, 1.1);
    const plate = canvasMat(128, 64, (g, W, H) => {
      g.fillStyle = '#c9a24a';
      g.fillRect(0, 0, W, H);
      paintText(g, '214', W / 2, H / 2, 40, '#2a1c08');
    }, { roughness: 0.35, metalness: 0.5 });
    shape(G.card, plate, COR - 0.19, DECK_Y + 1.95, 4.7, 0.44, 0.22, 1, { ry: -Math.PI / 2 });
  });

  // Ceiling lights; keep the door leaves and the stair landing unobstructed.
  prop(() => {
    for (let z = hallZ0 + 1.6; z < hallZ1 - 0.8; z += 3.2) {
      box(M.lamp, 0, CEIL_Y - 0.09, z, 1.4, 0.07, 0.5);
    }
  });

  // ---- Cabin 214 — the first-class stateroom ------------------------------
  //
  // Rebuilt to the Queen Mary's standard rather than to a motel's: figured
  // burr-walnut panelling under a parchment-silk upper wall, a dropped
  // deckhead with concealed cove lighting, a stepped Deco Axminster, and a
  // real brass porthole where there used to be a rectangle of the ship's own
  // window glass hung on the wall like a television.
  //
  // A 3.40 m deckhead leaves comfortable clearance above the character and
  // the suspended lamps. The entrance screen and textured finishes retain
  // the suite's intimate proportions.
  //
  // Every dimension the rest of the file depends on is UNCHANGED: BED_X,
  // BED_Z, BED_W and BED_L still describe the bed BED_SPOT parks the player on,
  // so the lie-down and its three-answer prompt are untouched. BED_TOP is the
  // one that moved with the dressing, because the sleeper rests on the bedding
  // laid out below and not on the bare mattress.
  // The inside FACES of the four bulkheads. RX1 is 12.83 and not the hull's
  // 13.0: the lower deck carries its own cream bulkhead just inboard of the
  // hull block, so anything hung on x = 13 — the ship's-side panelling, the
  // porthole's glass — is buried inside 17 cm of wall and never seen.
  const RX0 = 3.17, RX1 = SUP_X2 - WALL_T / 2;
  const RZ0 = 4.17, RZ1 = 15.83;       // inside faces: aft and forward bulkheads
  const CAB_HEIGHT = 3.40;             // clearance for the player and pendant lamps
  const CAB_SOFFIT = DECK_Y + CAB_HEIGHT;    // the deckhead you actually see
  const CAB_CEIL = CAB_SOFFIT + 0.12;      // the top of its slab
  const LOBBY_Z = 8.2, LOBBY_X = 6.3;  // the screen that makes an entrance hall

  longSlab(M.cabinCarpet, RX0, RX1, RZ0, RZ1, DECK_Y, F);
  // Fore and aft walls of the suite (the corridor wall is already up, and the
  // ship's side is the hull block's own inner face).
  wallWithHoles(M.cream, 'x', CAB_Z0, WALL_T, CAB_X0, CAB_X1, DECK_Y, CEIL_Y, []);
  wallWithHoles(M.cream, 'x', CAB_Z1, WALL_T, CAB_X0, CAB_X1, DECK_Y, CEIL_Y, []);
  // The lobby screen. Not decoration: you come in off a corridor of closed
  // doors, and without it the door opens straight onto twelve metres of empty
  // carpet with a bed at the far end of it. It is a real wall — the player
  // walks round its open end at x = LOBBY_X — so it is emitted outside prop().
  wallWithHoles(M.cream, 'x', LOBBY_Z, 0.20, RX0, LOBBY_X, DECK_Y, CAB_CEIL, []);

  // -------------------------------------------------------------------------
  // The joinery. One run of this puts up a whole wall: skirting with its brass
  // bead, a panelled burr dado, the maple rail, parchment silk above it, and
  // the cornice with the concealed cove behind it.
  //
  // The panels are drawn ONE PER BOX, each box carrying a single repeat of
  // cabinPanelTex, rather than one map stretched down a bulkhead. That is what
  // makes a panel the same 1.15 m wide on the 9.8 m ship's side as on the
  // 11.7 m corridor side — stretched, the two walls met at a corner with a
  // half-metre panel butting a two-metre one.
  // -------------------------------------------------------------------------
  function lining(along, face, dir, a0, a1) {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    const n = Math.max(1, Math.round((hi - lo) / 1.15));
    const step = (hi - lo) / n;
    // A band of wall: `near`/`far` are depths measured off the structural face
    // into the room, `p`/`q` the ends of the run, `yA`/`yB` heights off the
    // carpet.
    const band = (mat, near, far, yA, yB, p, q) => {
      const f0 = face + dir * near, f1 = face + dir * far;
      const c0 = Math.min(f0, f1), c1 = Math.max(f0, f1);
      if (along === 'x') slab(mat, p, q, c0, c1, DECK_Y + yA, DECK_Y + yB);
      else slab(mat, c0, c1, p, q, DECK_Y + yA, DECK_Y + yB);
    };
    prop(() => {
      band(M.walnutBurr, 0, 0.055, 0.00, 0.145, lo, hi);        // skirting
      band(M.brassDark, 0.050, 0.062, 0.145, 0.170, lo, hi);    // its brass bead
      band(M.cabinSilk, 0, 0.020, 1.46, CAB_HEIGHT, lo, hi);          // parchment silk
      band(M.giltPale, 0.068, 0.082, 1.295, 1.345, lo, hi);     // gilt under the rail
      band(M.maple, 0, 0.075, 1.345, 1.46, lo, hi);             // the dado rail
      // The cornice stops 8 cm SHORT of the deckhead. The trough that leaves is
      // where the cove strip lives, and from anywhere on the floor you are
      // looking up at the cornice's underside, so the trough is never in shot.
      band(M.walnutBurr, 0, 0.12, CAB_HEIGHT - 0.20, CAB_HEIGHT - 0.08, lo, hi);
      band(M.giltPale, 0.113, 0.128, CAB_HEIGHT - 0.205, CAB_HEIGHT - 0.165, lo, hi);
      if (along === 'x')
        longSlab(M.warmLamp, lo + 0.12, hi - 0.12,
          face + dir * 0.02, face + dir * 0.09, CAB_SOFFIT - 0.07, CAB_SOFFIT - 0.035);
      else
        longSlab(M.warmLamp, face + dir * 0.02, face + dir * 0.09,
          lo + 0.12, hi - 0.12, CAB_SOFFIT - 0.07, CAB_SOFFIT - 0.035);
      // Panels and the stiles between them.
      for (let i = 0; i < n; i++) {
        const q0 = lo + i * step;
        band(M.cabinPanel, 0, 0.035, 0.145, 1.345, q0 + 0.05, q0 + step - 0.05);
        band(M.walnutBurr, 0, 0.05, 0.145, 1.345, q0 - 0.05, q0 + 0.05);
      }
      band(M.walnutBurr, 0, 0.05, 0.145, 1.345, hi - 0.05, hi + 0.05);
    });
  }

  // The corridor side, broken either side of 214's own doorway.
  lining('z', RX0, 1, RZ0, 4.94);
  lining('z', RX0, 1, 6.26, RZ1);
  lining('z', RX1, -1, RZ0, RZ1);          // the ship's side, with the portholes
  lining('x', RZ0, 1, RX0, RX1);           // aft bulkhead
  lining('x', RZ1, -1, RX0, RX1);          // forward bulkhead
  lining('x', LOBBY_Z - 0.10, -1, RX0, LOBBY_X);   // the screen, lobby face
  lining('x', LOBBY_Z + 0.10, 1, RX0, LOBBY_X);    // the screen, room face
  // The screen's free end, capped as a pilaster so it does not read as a wall
  // sliced through with a knife.
  prop(() => {
    box(M.walnutBurr, LOBBY_X + 0.09, DECK_Y + (CAB_HEIGHT + 0.12) / 2, LOBBY_Z, 0.18, CAB_HEIGHT + 0.12, 0.46);
    box(M.giltPale, LOBBY_X + 0.09, DECK_Y + 1.36, LOBBY_Z, 0.20, 0.03, 0.48);
    shape(G.cyl, M.brassPolished, LOBBY_X + 0.09, CAB_CEIL + 0.04, LOBBY_Z, 0.22, 0.08, 0.5);
  });

  // -------------------------------------------------------------------------
  // The deckhead, raised to 3.40 m over the whole suite.
  // -------------------------------------------------------------------------
  prop(() => {
    longSlab(M.cabinDeckhead, RX0 - 0.05, RX1 + 0.05, RZ0 - 0.05, RZ1 + 0.05,
      CAB_SOFFIT, CAB_CEIL);
  });

  // A stepped Deco pendant: three frosted tiers on brass rods off a walnut
  // rose. Hung rather than recessed, because a flush panel in a ceiling is a
  // lit rectangle and this room has had enough of those.
  function pendant(px, pz, scale) {
    prop(() => {
      shape(G.cyl32, M.walnutBurr, px, CAB_SOFFIT - 0.04, pz, 0.42 * scale, 0.07, 0.42 * scale);
      shape(G.ring, M.giltPale, px, CAB_SOFFIT - 0.08, pz, 0.44 * scale, 2.4, 0.44 * scale);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        shape(G.cyl, M.brassPolished, px + Math.cos(a) * 0.24 * scale, CAB_SOFFIT - 0.26,
          pz + Math.sin(a) * 0.24 * scale, 0.022, 0.44, 0.022);
      }
      const tiers = [[0.94, 0.50], [0.72, 0.58], [0.50, 0.65]];
      for (const [d, y] of tiers) {
        shape(G.cyl32, M.silkShade, px, CAB_SOFFIT - y, pz, d * scale, 0.085, d * scale);
        shape(G.ring, M.brassPolished, px, CAB_SOFFIT - y - 0.05, pz,
          d * scale, 1.6, d * scale);
      }
      shape(G.sphere, M.brassPolished, px, CAB_SOFFIT - 0.73, pz,
        0.10, 0.13, 0.10);
    });
  }
  pendant(8.6, 9.6, 1.0);
  pendant(9.4, 14.5, 0.82);
  pendant(4.7, 6.3, 0.72);

  // -------------------------------------------------------------------------
  // The porthole. Built the way a real one is: a brass spigot let into the
  // ship's side, glass at the back of it, eight dogs round the rim and a
  // deadlight hinged back against the lining, with a walnut reveal and a pair
  // of drapes on a brass rod.
  //
  // The view is PAINTED. This suite is on the lower deck with a solid hull
  // block outboard of it, so a hole cut through would look into the inside of
  // an AABB — and it does not matter, because a real porthole gives you a
  // 45 cm disc of horizon and nothing else. The plate is swapped between day
  // and night by setCruiseTime.
  // -------------------------------------------------------------------------
  function porthole(cz) {
    const cy = DECK_Y + 1.86;
    prop(() => {
      // The reveal, and the rivets that hold it to the ship's side.
      shape(G.torus, M.walnutBurr, RX1 - 0.04, cy, cz, 1.00, 1.5, 1.00, { rz: Math.PI / 2 });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        shape(G.sphere, M.brassDark, RX1 - 0.055, cy + Math.sin(a) * 0.58,
          cz + Math.cos(a) * 0.58, 0.042, 0.042, 0.026);
      }
      // The spigot's throat, then the glass in FRONT of it. G.cyl is capped, so
      // laid over the glass it is a solid brass coin with the sea sealed up
      // behind it — which is exactly what the first pass rendered: a gold disc
      // in a walnut frame, and no horizon anywhere in the room.
      shape(G.cyl, M.brassDark, RX1 - 0.01, cy, cz, 0.70, 0.14, 0.70, { rz: Math.PI / 2 });
      shape(G.disc, M.portholeView, RX1 - 0.085, cy, cz, 0.60, 0.60, 1, { ry: -Math.PI / 2 });
      // The rim the glass is bedded into, and the dogs that clamp it down.
      shape(G.torus, M.brassPolished, RX1 - 0.105, cy, cz, 0.66, 1.3, 0.66, { rz: Math.PI / 2 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const dy = cy + Math.sin(a) * 0.36, dz = cz + Math.cos(a) * 0.36;
        shape(G.cyl, M.brassPolished, RX1 - 0.15, dy, dz, 0.05, 0.16, 0.05, { rz: Math.PI / 2 });
        shape(G.sphere, M.brassPolished, RX1 - 0.23, dy, dz, 0.075, 0.075, 0.05);
      }
      // The deadlight, swung back on its hinge and clipped against the lining.
      shape(G.cyl, M.brassPolished, RX1 - 0.14, cy, cz - 0.62, 0.60, 0.045, 0.60,
        { rz: Math.PI / 2, ry: 0.62 });
      for (const dy of [-0.11, 0.11])
        shape(G.cyl, M.brassDark, RX1 - 0.10, cy + dy, cz - 0.33, 0.07, 0.09, 0.07,
          { rx: Math.PI / 2 });
      // The sill shelf under it, with its brass gallery.
      box(M.maple, RX1 - 0.15, cy - 0.52, cz, 0.26, 0.045, 1.12);
      box(M.walnutBurr, RX1 - 0.27, cy - 0.52, cz, 0.03, 0.05, 1.12);
      for (const dz of [-0.54, 0.54])
        shape(G.cyl, M.brassPolished, RX1 - 0.21, cy - 0.44, cz + dz, 0.02, 0.14, 0.02);
      shape(G.cyl, M.brassPolished, RX1 - 0.21, cy - 0.38, cz, 0.02, 1.08, 0.02,
        { rx: Math.PI / 2 });
      // Pelmet, rod and a pair of drapes drawn back off the glass.
      box(M.walnutBurr, RX1 - 0.08, cy + 0.74, cz, 0.15, 0.11, 1.62);
      box(M.giltPale, RX1 - 0.10, cy + 0.695, cz, 0.14, 0.02, 1.60);
      shape(G.cyl, M.brassPolished, RX1 - 0.13, cy + 0.64, cz, 0.030, 1.56, 0.030,
        { rx: Math.PI / 2 });
      for (const sz of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          shape(G.cyl, k % 2 ? M.velvetRose : M.velvetRoseDeep, RX1 - 0.10 - (k % 2) * 0.022,
            cy + 0.06, cz + sz * (0.58 + k * 0.058), 0.075, 1.14, 0.075);
        }
      }
    });
  }
  porthole(6.6);
  porthole(14.5);

  // -------------------------------------------------------------------------
  // Joinery helpers. Everything in the room is drawer-fronted casework in the
  // same two veneers, so it is worth having them.
  // -------------------------------------------------------------------------
  // A brass drawer pull: a bar on two posts. `ax` is the axis the drawer front
  // faces along — 'x' for casework standing against a fore-and-aft wall.
  function pull(x, y, z, w, ax, sgn) {
    if (ax === 'x') {
      shape(G.cyl, M.brassPolished, x, y, z, 0.028, w, 0.028, { rx: Math.PI / 2 });
      for (const dz of [-w / 2 + 0.03, w / 2 - 0.03])
        shape(G.cyl, M.brassPolished, x - sgn * 0.025, y, z + dz, 0.03, 0.06, 0.03,
          { rz: Math.PI / 2 });
    } else {
      shape(G.cyl, M.brassPolished, x, y, z, 0.028, w, 0.028, { rz: Math.PI / 2 });
      for (const dx of [-w / 2 + 0.03, w / 2 - 0.03])
        shape(G.cyl, M.brassPolished, x + dx, y, z - sgn * 0.025, 0.03, 0.06, 0.03,
          { rx: Math.PI / 2 });
    }
  }
  // A table lamp: turned brass column, silk shade, and a warm core so the
  // shade is lit from inside rather than painted pale.
  function tableLamp(x, y, z, scale) {
    shape(G.cyl32, M.brassDark, x, y + 0.015 * scale, z, 0.20 * scale, 0.03 * scale, 0.20 * scale);
    shape(G.cylBase, M.brassPolished, x, y + 0.02 * scale, z, 0.055 * scale, 0.30 * scale, 0.055 * scale);
    shape(G.sphere, M.brassPolished, x, y + 0.20 * scale, z, 0.11 * scale, 0.13 * scale, 0.11 * scale);
    shape(G.cyl32, M.silkShade, x, y + 0.42 * scale, z, 0.34 * scale, 0.26 * scale, 0.34 * scale);
    shape(G.cyl32, M.warmLampBright, x, y + 0.40 * scale, z, 0.16 * scale, 0.18 * scale, 0.16 * scale);
    shape(G.ring, M.brassPolished, x, y + 0.55 * scale, z, 0.30 * scale, 1.4, 0.30 * scale);
  }
  // A framed picture. Drawn into its own canvas, because a print is a PATTERN
  // and the alternative is a brown rectangle nailed to the wall. `ax`/`sgn`
  // give the wall's outward normal: a frame is thin along THAT, and passing a
  // yaw to box() instead swings the thin axis flat into the bulkhead.
  function framed(x, y, z, w, hgt, ax, sgn, draw) {
    const art = canvasMat(192, 144, draw, { roughness: 0.6 });
    // The print stands PROUD of the gilt liner. Set flush with it the liner
    // won by a millimetre and both pictures in the suite hung as blank cream
    // rectangles in a walnut surround.
    if (ax === 'x') {
      box(M.walnutBurr, x, y, z, 0.05, hgt + 0.13, w + 0.13);
      box(M.giltPale, x, y, z, 0.054, hgt + 0.05, w + 0.05);
      shape(G.card, art, x + sgn * 0.05, y, z, w, hgt, 1, { ry: sgn * Math.PI / 2 });
    } else {
      box(M.walnutBurr, x, y, z, w + 0.13, hgt + 0.13, 0.05);
      box(M.giltPale, x, y, z, w + 0.05, hgt + 0.05, 0.054);
      shape(G.card, art, x, y, z + sgn * 0.05, w, hgt, 1, { ry: sgn > 0 ? 0 : Math.PI });
    }
  }

  prop(() => {
    // ---- The bed ---------------------------------------------------------
    // A divan on a recessed plinth so it floats a little, a quilted
    // counterpane, a turned-down sheet and four pillows against a bedhead that
    // spans the nightstands. The old bed was a plinth, a slab and a gold box.
    box(M.brassDark, BED_X, DECK_Y + 0.075, BED_Z, BED_W - 0.24, 0.15, BED_L - 0.24);
    box(M.walnutBurr, BED_X, DECK_Y + 0.30, BED_Z, BED_W + 0.14, 0.30, BED_L + 0.14);
    box(M.giltPale, BED_X, DECK_Y + 0.435, BED_Z, BED_W + 0.17, 0.025, BED_L + 0.17);
    box(M.linen, BED_X, DECK_Y + 0.54, BED_Z, BED_W, 0.24, BED_L);
    // The counterpane, over everything but the turn-down at the head.
    box(M.counterpane, BED_X, DECK_Y + 0.685, BED_Z - 0.26, BED_W + 0.09, 0.075, BED_L - 0.52);
    box(M.counterpane, BED_X, DECK_Y + 0.52, BED_Z - BED_L / 2 + 0.06, BED_W + 0.09, 0.30, 0.10);
    // The turn-down: a band of white sheet folded back over the counterpane.
    box(M.linen, BED_X, DECK_Y + 0.70, BED_Z + 0.30, BED_W + 0.06, 0.055, 0.44);
    // A velvet runner across the foot, which is what a ship's bed always has.
    box(M.velvetRoseDeep, BED_X, DECK_Y + 0.725, BED_Z - BED_L / 2 + 0.42, BED_W + 0.12, 0.055, 0.66);
    box(M.giltPale, BED_X, DECK_Y + 0.754, BED_Z - BED_L / 2 + 0.42, BED_W + 0.13, 0.006, 0.60);
    // Pillows: two square ones standing against the bedhead, two soft ones in
    // front, and a bolster across.
    for (const dx of [-0.48, 0.48]) {
      box(M.pillow, BED_X + dx, DECK_Y + 0.90, BED_Z + BED_L / 2 - 0.14, 0.86, 0.42, 0.16);
      box(M.pillow, BED_X + dx, DECK_Y + 0.755, BED_Z + BED_L / 2 - 0.40, 0.84, 0.16, 0.44);
    }
    shape(G.cyl, M.velvetRose, BED_X, DECK_Y + 0.79, BED_Z + BED_L / 2 - 0.66,
      0.20, 1.72, 0.20, { rz: Math.PI / 2 });

    // ---- The bedhead -----------------------------------------------------
    // Free-standing, spanning both nightstands: a veneered carcase with a
    // channel-tufted velvet centre and the reading lamps growing out of it.
    const HZ = BED_Z + BED_L / 2 + 0.19;      // 12.89
    box(M.walnutBurr, BED_X, DECK_Y + 0.78, HZ, 3.74, 1.56, 0.20);
    box(M.maple, BED_X, DECK_Y + 1.585, HZ, 3.86, 0.09, 0.28);
    box(M.giltPale, BED_X, DECK_Y + 1.535, HZ, 3.80, 0.025, 0.30);
    // The tufted centre, built as flutes: nine flattened cylinders, which is
    // what channel tufting actually is and what a flat velvet box never is.
    for (let i = 0; i < 9; i++) {
      const fx = BED_X - 0.96 + i * 0.24;
      shape(G.cyl, M.velvetRose, fx, DECK_Y + 0.92, HZ - 0.13, 0.225, 1.02, 0.16);
    }
    box(M.giltPale, BED_X, DECK_Y + 0.92, HZ - 0.115, 2.30, 1.10, 0.012);
    box(M.walnutBurr, BED_X, DECK_Y + 0.92, HZ - 0.10, 2.24, 1.04, 0.012);
    // The maple side panels, with their inlay banding.
    for (const sx of [-1, 1]) {
      box(M.maple, BED_X + sx * 1.53, DECK_Y + 0.92, HZ - 0.115, 0.60, 1.16, 0.03);
      box(M.giltPale, BED_X + sx * 1.53, DECK_Y + 0.92, HZ - 0.13, 0.50, 1.02, 0.008);
    }

    // ---- Nightstands and their lamps -------------------------------------
    for (const dx of [-1.35, 1.35]) {
      const nx = BED_X + dx, nz = BED_Z + BED_L / 2 - 0.36;
      box(M.brassDark, nx, DECK_Y + 0.06, nz, 0.50, 0.12, 0.48);
      box(M.walnutBurr, nx, DECK_Y + 0.36, nz, 0.62, 0.48, 0.58);
      box(M.maple, nx, DECK_Y + 0.615, nz, 0.68, 0.04, 0.64);
      box(M.giltPale, nx, DECK_Y + 0.592, nz, 0.66, 0.008, 0.62);
      for (const dy of [0.22, 0.47]) {
        box(M.cabinPanel, nx, DECK_Y + dy, nz - 0.295, 0.50, 0.19, 0.02);
        pull(nx, DECK_Y + dy, nz - 0.315, 0.22, 'z', -1);
      }
      tableLamp(nx, DECK_Y + 0.635, nz, 0.92);
      // A book on one, a glass of water on the other.
      if (dx < 0) {
        box(M.velvetCrimson, nx + 0.16, DECK_Y + 0.665, nz - 0.16, 0.16, 0.04, 0.22, 0.4);
        box(M.linen, nx + 0.16, DECK_Y + 0.687, nz - 0.16, 0.14, 0.006, 0.20, 0.4);
      } else {
        shape(G.cyl, M.crystalGlass, nx - 0.17, DECK_Y + 0.695, nz - 0.16, 0.09, 0.14, 0.09);
      }
      // The reading lamp, on a swan neck out of the bedhead.
      shape(G.cyl, M.brassPolished, nx, DECK_Y + 1.30, HZ - 0.10, 0.03, 0.22, 0.03,
        { rx: Math.PI / 2 });
      shape(G.cone, M.silkShade, nx, DECK_Y + 1.36, HZ - 0.28, 0.24, 0.20, 0.24,
        { rx: Math.PI });
      shape(G.sphere, M.warmLampBright, nx, DECK_Y + 1.30, HZ - 0.30, 0.11, 0.11, 0.11);
    }

    // ---- The steamer trunk at the foot ------------------------------------
    // Canvas over a leather-bound frame with brass corners: it is a liner, and
    // the old luggage bench was a plank on a box.
    {
      const tz = 9.78, TY = DECK_Y + 0.28;
      // Canvas body, leather-bound at every edge, with wooden battens: a
      // steamer trunk is a BOX MADE OF BANDS, and without them it is a slab.
      box(M.trunkCanvas, BED_X, TY, tz, 1.26, 0.40, 0.54);
      box(M.trunkLeather, BED_X, TY, tz, 1.20, 0.42, 0.56);
      box(M.trunkLeather, BED_X, TY, tz, 1.28, 0.36, 0.50);
      for (const dx of [-0.63, 0.63])            // the ends
        box(M.trunkLeather, BED_X + dx, TY, tz, 0.06, 0.44, 0.58);
      for (const dx of [-0.30, 0.30])            // the battens
        box(M.midWood, BED_X + dx, TY, tz, 0.09, 0.44, 0.58);
      // The lid, a shade proud of the body all round.
      box(M.trunkLeather, BED_X, DECK_Y + 0.535, tz, 1.32, 0.11, 0.60);
      box(M.trunkCanvas, BED_X, DECK_Y + 0.545, tz, 1.16, 0.08, 0.46);
      box(M.brassDark, BED_X, DECK_Y + 0.475, tz, 1.34, 0.03, 0.62);
      // Brass corner caps, the lock plate and its two catches.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        shape(G.sphere, M.brassDark, BED_X + sx * 0.64, DECK_Y + 0.575, tz + sz * 0.29,
          0.08, 0.07, 0.08);
        shape(G.sphere, M.brassDark, BED_X + sx * 0.64, DECK_Y + 0.075, tz + sz * 0.29,
          0.08, 0.07, 0.08);
      }
      box(M.brassPolished, BED_X, DECK_Y + 0.45, tz - 0.285, 0.20, 0.16, 0.03);
      for (const dx of [-0.42, 0.42])
        box(M.brassPolished, BED_X + dx, DECK_Y + 0.47, tz - 0.285, 0.10, 0.13, 0.03);
      // Two straps over the lid, and the handle on the near end.
      for (const dx of [-0.42, 0.42])
        box(M.trunkLeather, BED_X + dx, DECK_Y + 0.545, tz, 0.09, 0.10, 0.62);
      shape(G.cyl, M.trunkLeather, BED_X + 0.78, DECK_Y + 0.30, tz, 0.05, 0.26, 0.05,
        { rz: Math.PI / 2 });
      // A folded travelling rug thrown over one end of the lid.
      box(M.velvetRoseDeep, BED_X - 0.34, DECK_Y + 0.615, tz, 0.50, 0.09, 0.46, 0.1);
      box(M.velvetRose, BED_X - 0.34, DECK_Y + 0.66, tz, 0.46, 0.04, 0.42, 0.1);
    }

    // ---- The writing desk under the aft porthole --------------------------
    {
      const dz = 6.6, dx = RX1 - 0.43;
      box(M.maple, dx, DECK_Y + 0.735, dz, 0.70, 0.05, 1.62);
      box(M.walnutBurr, dx, DECK_Y + 0.70, dz, 0.72, 0.03, 1.64);
      // Gilt rim, leather blotter and letter used to share a top at +0.765, so
      // the desk flickered cream-through-burgundy from any glancing angle —
      // the same coplanar-face trap as the promenade teak. Each layer's top
      // sits a few millimetres above the one below; bottoms bury into the
      // layer under them so no two faces occupy the same plane.
      box(M.giltPale, dx + 0.02, DECK_Y + 0.762, dz, 0.50, 0.008, 1.16);
      box(M.leatherBurgundy, dx + 0.02, DECK_Y + 0.771, dz, 0.46, 0.012, 1.10);
      // A three-drawer pedestal one side, tapered legs the other.
      box(M.walnutBurr, dx + 0.06, DECK_Y + 0.355, dz - 0.56, 0.58, 0.71, 0.46);
      for (let k = 0; k < 3; k++) {
        box(M.cabinPanel, dx - 0.235, DECK_Y + 0.16 + k * 0.21, dz - 0.56, 0.02, 0.17, 0.40);
        pull(dx - 0.255, DECK_Y + 0.16 + k * 0.21, dz - 0.56, 0.20, 'x', -1);
      }
      for (const lx of [dx - 0.28, dx + 0.28])
        shape(G.taperLeg, M.walnutBurr, lx, DECK_Y + 0.71, dz + 0.72, 0.075, 0.71, 0.075);
      // A brass lamp, a blotter and an open letter.
      tableLamp(dx + 0.16, DECK_Y + 0.777, dz + 0.52, 0.86);
      box(M.linen, dx - 0.02, DECK_Y + 0.781, dz - 0.10, 0.26, 0.006, 0.20, -0.25);
      shape(G.cyl, M.brassDark, dx + 0.20, DECK_Y + 0.807, dz - 0.34, 0.07, 0.06, 0.07);

      // The writing chair, on four real legs. The old one was a velvet pad
      // hanging 44 cm off the carpet with a plank behind it.
      const cx = 11.72;
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        shape(G.taperLeg, M.walnutBurr, cx + sx * 0.20, DECK_Y + 0.44, dz + sz * 0.20,
          0.062, 0.44, 0.062);
      box(M.walnutBurr, cx, DECK_Y + 0.455, dz, 0.50, 0.05, 0.50);
      box(M.velvetRose, cx, DECK_Y + 0.515, dz, 0.46, 0.09, 0.46);
      box(M.giltPale, cx, DECK_Y + 0.478, dz, 0.51, 0.008, 0.51);
      for (const sz of [-1, 1])
        box(M.walnutBurr, cx - 0.21, DECK_Y + 0.72, dz + sz * 0.21, 0.05, 0.58, 0.05);
      box(M.walnutBurr, cx - 0.21, DECK_Y + 0.99, dz, 0.06, 0.11, 0.48);
      box(M.velvetRose, cx - 0.195, DECK_Y + 0.80, dz, 0.04, 0.24, 0.40);
      for (const sz of [-0.12, 0, 0.12])
        box(M.walnutBurr, cx - 0.21, DECK_Y + 0.66, dz + sz, 0.04, 0.24, 0.05);
    }

    // ---- The lounge end, under the forward porthole -----------------------
    {
      // A club armchair: plinth, sprung seat, scrolled arms, buttoned back.
      const ax = 11.55, az = 14.5;
      box(M.walnutBurr, ax, DECK_Y + 0.09, az, 0.92, 0.18, 0.94);
      box(M.velvetRose, ax, DECK_Y + 0.31, az, 0.96, 0.30, 0.98);
      box(M.velvetRoseDeep, ax, DECK_Y + 0.48, az, 0.78, 0.14, 0.82);
      box(M.velvetRose, ax + 0.36, DECK_Y + 0.72, az, 0.26, 0.62, 0.98);
      for (let k = 0; k < 3; k++)
        shape(G.sphere, M.velvetRoseDeep, ax + 0.235, DECK_Y + 0.62 + k * 0.16, az,
          0.05, 0.05, 0.05);
      for (const sz of [-1, 1]) {
        box(M.velvetRose, ax - 0.06, DECK_Y + 0.50, az + sz * 0.42, 0.78, 0.36, 0.16);
        shape(G.cyl, M.velvetRose, ax - 0.42, DECK_Y + 0.60, az + sz * 0.42,
          0.18, 0.16, 0.18, { rx: Math.PI / 2 });
      }
      box(M.giltPale, ax, DECK_Y + 0.185, az, 0.94, 0.02, 0.96);

      // A round occasional table with a brass gallery, and a decanter on it.
      const tx = 10.9, tz2 = 13.3;
      shape(G.cyl32, M.walnutBurr, tx, DECK_Y + 0.545, tz2, 0.62, 0.05, 0.62);
      shape(G.ring, M.brassPolished, tx, DECK_Y + 0.575, tz2, 0.64, 1.6, 0.64);
      shape(G.cylBase, M.walnutBurr, tx, DECK_Y + 0.03, tz2, 0.10, 0.50, 0.10);
      shape(G.cyl32, M.brassDark, tx, DECK_Y + 0.03, tz2, 0.36, 0.05, 0.36);
      shape(G.cyl, M.crystalGlass, tx - 0.10, DECK_Y + 0.66, tz2, 0.16, 0.18, 0.16);
      shape(G.sphere, M.brassPolished, tx - 0.10, DECK_Y + 0.77, tz2, 0.07, 0.07, 0.07);
      for (const d of [[0.14, 0.10], [0.18, -0.10]])
        shape(G.cyl, M.crystalGlass, tx + d[0], DECK_Y + 0.615, tz2 + d[1], 0.08, 0.10, 0.08);

      // A standard lamp in the corner, which is where the room's warmth
      // actually comes from after dark.
      shape(G.cyl32, M.brassDark, 12.30, DECK_Y + 0.03, 15.30, 0.34, 0.06, 0.34);
      shape(G.cylBase, M.brassPolished, 12.30, DECK_Y + 0.05, 15.30, 0.055, 1.28, 0.055);
      shape(G.cyl32, M.silkShade, 12.30, DECK_Y + 1.48, 15.30, 0.56, 0.36, 0.56);
      shape(G.cyl32, M.warmLampBright, 12.30, DECK_Y + 1.46, 15.30, 0.30, 0.26, 0.30);
      shape(G.ring, M.brassPolished, 12.30, DECK_Y + 1.66, 15.30, 0.50, 1.6, 0.50);
    }

    // ---- The dressing table on the forward bulkhead -----------------------
    {
      const dx = 5.6, dz = RZ1 - 0.34;
      box(M.walnutBurr, dx, DECK_Y + 0.71, dz, 1.50, 0.06, 0.52);
      box(M.maple, dx, DECK_Y + 0.742, dz, 1.44, 0.02, 0.46);
      for (const sx of [-1, 1]) {
        box(M.walnutBurr, dx + sx * 0.58, DECK_Y + 0.34, dz, 0.34, 0.68, 0.48);
        for (let k = 0; k < 2; k++) {
          box(M.cabinPanel, dx + sx * 0.58, DECK_Y + 0.22 + k * 0.26, dz - 0.245, 0.28, 0.22, 0.02);
          pull(dx + sx * 0.58, DECK_Y + 0.22 + k * 0.26, dz - 0.265, 0.18, 'z', -1);
        }
      }
      // The triple looking glass: a tall centre with two canted wings.
      box(M.walnutBurr, dx, DECK_Y + 1.30, dz + 0.14, 0.86, 1.06, 0.05);
      shape(G.card, M.mirrorGlass, dx, DECK_Y + 1.30, dz + 0.11, 0.74, 0.94, 1, { ry: Math.PI });
      for (const sx of [-1, 1]) {
        box(M.walnutBurr, dx + sx * 0.66, DECK_Y + 1.20, dz + 0.02, 0.46, 0.82, 0.05, sx * 0.42);
        shape(G.card, M.mirrorGlass, dx + sx * 0.655, DECK_Y + 1.20, dz - 0.01,
          0.38, 0.72, 1, { ry: Math.PI + sx * 0.42 });
      }
      box(M.giltPale, dx, DECK_Y + 1.855, dz + 0.14, 0.92, 0.03, 0.07);
      tableLamp(dx + 0.56, DECK_Y + 0.752, dz - 0.06, 0.7);
      // A brush, a scent bottle and a folded silk scarf.
      box(M.walnutBurr, dx - 0.34, DECK_Y + 0.772, dz - 0.06, 0.20, 0.04, 0.09, 0.3);
      shape(G.cyl, M.crystalGlass, dx - 0.06, DECK_Y + 0.80, dz - 0.02, 0.09, 0.11, 0.09);
      shape(G.sphere, M.giltPale, dx - 0.06, DECK_Y + 0.87, dz - 0.02, 0.05, 0.05, 0.05);
      box(M.velvetRose, dx + 0.22, DECK_Y + 0.775, dz + 0.06, 0.26, 0.05, 0.18, -0.2);

      // The stool, on four tapered legs with a buttoned top.
      const sz2 = dz - 0.86;
      for (const sx of [-1, 1]) for (const sd of [-1, 1])
        shape(G.taperLeg, M.walnutBurr, dx + sx * 0.22, DECK_Y + 0.42, sz2 + sd * 0.16,
          0.058, 0.42, 0.058);
      box(M.walnutBurr, dx, DECK_Y + 0.435, sz2, 0.58, 0.05, 0.40);
      box(M.velvetRose, dx, DECK_Y + 0.50, sz2, 0.56, 0.10, 0.38);
      for (const sx of [-0.16, 0.16])
        shape(G.sphere, M.velvetRoseDeep, dx + sx, DECK_Y + 0.545, sz2, 0.05, 0.03, 0.05);
    }

    // ---- The chest of drawers on the corridor side ------------------------
    {
      const cx = RX0 + 0.58, cz = 13.1;
      box(M.brassDark, cx, DECK_Y + 0.06, cz, 0.90, 0.12, 1.30);
      box(M.walnutBurr, cx, DECK_Y + 0.55, cz, 0.96, 0.86, 1.36);
      box(M.maple, cx, DECK_Y + 1.00, cz, 1.02, 0.05, 1.42);
      box(M.giltPale, cx, DECK_Y + 0.972, cz, 1.00, 0.008, 1.40);
      for (let k = 0; k < 3; k++) {
        box(M.cabinPanel, cx + 0.49, DECK_Y + 0.28 + k * 0.26, cz, 0.02, 0.22, 1.20);
        pull(cx + 0.51, DECK_Y + 0.28 + k * 0.26, cz, 0.34, 'x', 1);
      }
      // A ship's clock and an aneroid barometer over it — the pair a liner
      // always carries, and the reason this wall is not just a chest.
      for (const [dz2, isClock] of [[-0.34, true], [0.34, false]]) {
        const face = canvasMat(160, 160, (g, W, H) => {
          g.fillStyle = '#f2e8d2';
          g.beginPath(); g.arc(W / 2, H / 2, W * 0.48, 0, Math.PI * 2); g.fill();
          g.strokeStyle = '#2a1c08';
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            g.lineWidth = i % 3 ? 2 : 4;
            g.beginPath();
            g.moveTo(W / 2 + Math.cos(a) * W * 0.40, H / 2 + Math.sin(a) * W * 0.40);
            g.lineTo(W / 2 + Math.cos(a) * W * 0.45, H / 2 + Math.sin(a) * W * 0.45);
            g.stroke();
          }
          g.lineWidth = 5; g.lineCap = 'round';
          if (isClock) {
            g.beginPath(); g.moveTo(W / 2, H / 2); g.lineTo(W / 2 + 34, H / 2 - 20); g.stroke();
            g.lineWidth = 3.5;
            g.beginPath(); g.moveTo(W / 2, H / 2); g.lineTo(W / 2 - 12, H / 2 - 52); g.stroke();
          } else {
            g.beginPath(); g.moveTo(W / 2, H / 2); g.lineTo(W / 2 + 44, H / 2 - 30); g.stroke();
          }
          paintText(g, isClock ? 'PACIFIC EMPRESS' : 'BEAU FIXE', W / 2, H * 0.70, 13, '#6a4a1a');
          g.fillStyle = '#2a1c08';
          g.beginPath(); g.arc(W / 2, H / 2, 6, 0, Math.PI * 2); g.fill();
        }, { roughness: 0.4 });
        const wx = RX0 + 0.08;          // the WALL, not the front of the chest
        shape(G.cyl, M.brassPolished, wx, DECK_Y + 1.66, cz + dz2, 0.30, 0.09, 0.30,
          { rz: Math.PI / 2 });
        shape(G.disc, face, wx + 0.047, DECK_Y + 1.66, cz + dz2, 0.25, 0.25, 1,
          { ry: Math.PI / 2 });
        shape(G.torus, M.brassPolished, wx + 0.042, DECK_Y + 1.66, cz + dz2, 0.30, 1.4, 0.30,
          { rz: Math.PI / 2 });
      }
    }

    // ---- The entrance lobby ----------------------------------------------
    {
      // The wardrobe, standing off the aft bulkhead where you drop your coat.
      const wx = 4.82, wz = RZ0 + 0.44;
      box(M.brassDark, wx, DECK_Y + 0.07, wz, 2.56, 0.14, 0.58);
      box(M.walnutBurr, wx, DECK_Y + 1.16, wz, 2.70, 2.04, 0.64);
      box(M.maple, wx, DECK_Y + 2.235, wz, 2.84, 0.11, 0.72);
      box(M.giltPale, wx, DECK_Y + 2.165, wz, 2.78, 0.025, 0.70);
      for (const dx of [-0.88, 0.88]) {
        box(M.cabinPanel, wx + dx, DECK_Y + 1.16, wz + 0.335, 0.80, 1.86, 0.025);
        shape(G.cyl, M.brassPolished, wx + dx + (dx > 0 ? -0.34 : 0.34), DECK_Y + 1.10,
          wz + 0.355, 0.035, 0.24, 0.035);
      }
      // The centre door is a looking glass — which is the one thing every
      // cabin has and this one did not.
      box(M.walnutBurr, wx, DECK_Y + 1.16, wz + 0.335, 0.82, 1.90, 0.03);
      shape(G.card, M.mirrorGlass, wx, DECK_Y + 1.16, wz + 0.354, 0.68, 1.74, 1);
      box(M.giltPale, wx, DECK_Y + 1.16, wz + 0.349, 0.76, 1.82, 0.006);

      // A console against the screen, with the muster notice framed over it.
      const kx = 4.6, kz = LOBBY_Z - 0.34;
      box(M.walnutBurr, kx, DECK_Y + 0.73, kz, 1.10, 0.05, 0.38);
      box(M.maple, kx, DECK_Y + 0.758, kz, 1.04, 0.02, 0.32);
      for (const sx of [-1, 1])
        shape(G.taperLeg, M.walnutBurr, kx + sx * 0.46, DECK_Y + 0.71, kz - 0.10,
          0.07, 0.71, 0.07);
      box(M.walnutBurr, kx, DECK_Y + 0.40, kz + 0.13, 1.02, 0.10, 0.10);
      // A bowl for the keys, and a vase of stems.
      shape(G.cyl32, M.silverPlate, kx - 0.28, DECK_Y + 0.79, kz, 0.22, 0.06, 0.22);
      shape(G.cyl32, M.crystalGlass, kx + 0.30, DECK_Y + 0.86, kz, 0.14, 0.22, 0.14);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        shape(G.cyl, M.palmLeafLight, kx + 0.30 + Math.cos(a) * 0.05, DECK_Y + 1.06,
          kz + Math.sin(a) * 0.05, 0.012, 0.34, 0.012, { rz: Math.cos(a) * 0.2 });
        shape(G.sphere, M.velvetRose, kx + 0.30 + Math.cos(a) * 0.10, DECK_Y + 1.22,
          kz + Math.sin(a) * 0.10, 0.07, 0.08, 0.07);
      }
      // Coat hooks on the screen, beside the console.
      for (const dx of [-0.62, -0.30, 0.30, 0.62]) {
        shape(G.cyl, M.brassPolished, kx + dx, DECK_Y + 1.68, kz + 0.16, 0.03, 0.14, 0.03,
          { rx: Math.PI / 2 });
        shape(G.sphere, M.brassPolished, kx + dx, DECK_Y + 1.66, kz + 0.08, 0.055, 0.055, 0.055);
      }
      box(M.walnutBurr, kx, DECK_Y + 1.78, kz + 0.20, 1.70, 0.09, 0.06);
    }

    // ---- Pictures --------------------------------------------------------
    // A Deco sailing card for the ship, on the lobby screen; a profile of the
    // Empress herself on the corridor side of the room.
    framed(RX0 + 0.05, DECK_Y + 1.88, 10.6, 0.82, 1.10, 'x', 1, (g, W, H) => {
      const sky = g.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#1d3b63'); sky.addColorStop(0.55, '#c8763c'); sky.addColorStop(1, '#f0c07a');
      g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(255,228,168,0.55)';
      g.lineWidth = 3;
      for (let i = 0; i < 18; i++) {
        const a = -Math.PI / 2 + (i - 8.5) * 0.14;
        g.beginPath();
        g.moveTo(W / 2, H * 0.52);
        g.lineTo(W / 2 + Math.cos(a) * W, H * 0.52 + Math.sin(a) * W);
        g.stroke();
      }
      g.fillStyle = '#10233c';
      g.fillRect(0, H * 0.70, W, H * 0.30);
      g.fillStyle = '#f2ece0';
      g.beginPath();
      g.moveTo(W * 0.14, H * 0.70); g.lineTo(W * 0.86, H * 0.70);
      g.lineTo(W * 0.78, H * 0.60); g.lineTo(W * 0.22, H * 0.60);
      g.closePath(); g.fill();
      for (const [fx, fh] of [[0.36, 0.20], [0.50, 0.22], [0.64, 0.20]]) {
        g.fillStyle = '#a8362f';
        g.fillRect(W * fx - 9, H * (0.60 - fh), 18, H * fh);
        g.fillStyle = '#1b1e24';
        g.fillRect(W * fx - 9, H * (0.60 - fh), 18, H * 0.04);
      }
      paintText(g, 'PACIFIC EMPRESS', W / 2, H * 0.86, 20, '#f0c07a');
      paintText(g, 'PREMIÈRE CLASSE', W / 2, H * 0.94, 12, '#d8b98a');
    });

  });

  // The muster card by the door, on the room face of the lobby screen.
  prop(() => {
    framed(LOBBY_X - 0.42, DECK_Y + 1.74, LOBBY_Z + 0.13, 0.70, 0.52, 'z', 1, (g, W, H) => {
      g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#7a1f2c'; g.lineWidth = 4; g.strokeRect(7, 7, W - 14, H - 14);
      paintText(g, 'CABINE 214', W / 2, H * 0.32, 22, '#2a1c08');
      paintText(g, 'CANOT No 7 · PONT SUPÉRIEUR', W / 2, H * 0.58, 12, '#5a4020');
      paintText(g, 'RASSEMBLEMENT AU SIGNAL', W / 2, H * 0.78, 11, '#7a1f2c');
    });
  });

  // Five point lights, and they are TRIMMED between day and night rather than
  // switched: this suite is on the lower deck with no daylight in it at any
  // hour, so its scheme is cove wash plus lamps around the clock, exactly like
  // the ballroom's candles.
  function addCabinLight(x, y, z, color, intensity, dist) {
    const pl = new THREE.PointLight(color, intensity, dist, 1.0);
    pl.position.set(x, y, z);
    pl.userData.base = intensity;
    scene.add(pl);
    cabinLights.push(pl);
  }
  addCabinLight(8.6, CAB_SOFFIT - 0.40, 9.6, 0xffcf94, 11, 10);      // the pendant
  addCabinLight(9.4, CAB_SOFFIT - 0.55, 14.5, 0xffc888, 8, 8);       // the lounge end
  addCabinLight(BED_X, DECK_Y + 1.25, 12.4, 0xffbd78, 7, 6);     // the bedside pair
  addCabinLight(12.3, DECK_Y + 1.05, 6.9, 0xffc888, 6, 5.5);     // the desk lamp
  addCabinLight(4.7, CAB_SOFFIT - 0.55, 6.3, 0xffcf94, 6, 6);        // the lobby

  // The rugs go down OUTSIDE prop(): they are 1 cm of floor, and as props they
  // would be walls between the door and the bed.
  box(M.cabinRug, BED_X, F + 0.004, 8.9, 3.10, 0.012, 2.10);
  box(M.cabinRug, 9.2, F + 0.004, 14.4, 3.40, 0.012, 2.40);

  // This lower-deck suite is enclosed by its own outer bulkhead.
}

// Public Jules Verne museum above the accommodation deck.
const museumExhibits = buildVerneMuseum({ THREE, G, M, box, shape, prop, atY, scene, floor: DECK_Y + 0.02 });
{
  stairwellSlab(M.parquet, -SUP_X2 + WALL_T, SUP_X2 - WALL_T,
    CABIN_Z[0], CABIN_Z[1], DECK_Y, DECK_Y + 0.02);
  for (const x of [-10.5, 10.5]) for (const z of [10, 15]) {
    prop(() => {
      loungeChair(x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2);
    });
  }
  for (const z of [5, 11, 16])
    prop(() => box(M.lamp, 0, CEIL_Y - 0.1, z, 1.8, 0.08, 0.7));

  // Enclosed lower deck, including a side landing off the cabin corridor.
  longSlab(M.cabinCarpet, -SUP_X2, SUP_X2, -5, CABIN_EXTENSION_Z, CABIN_Y - 0.22, CABIN_Y);
  for (const x of [-SUP_X2, SUP_X2])
    wallWithHoles(M.cream, 'z', x, WALL_T, -5, CABIN_EXTENSION_Z, CABIN_Y, CABIN_CEIL_Y, []);
  for (const z of [-5, CABIN_EXTENSION_Z])
    wallWithHoles(M.cream, 'x', z, WALL_T, -SUP_X2, SUP_X2, CABIN_Y, CABIN_CEIL_Y, []);
  // Close the corridor's aft end: access is through the stair landing at z=8.
  wallWithHoles(M.cream, 'x', 2.2, WALL_T, -3, 3, CABIN_Y, CABIN_CEIL_Y, []);
  prop(() => {
    box(M.lamp, -5, CABIN_CEIL_Y - 0.1, 8, 1.2, 0.07, 0.6);
  });

  const s = CABIN_STAIR;
  const rise = (DECK_Y - CABIN_Y) / s.steps;
  const tread = (s.z1 - s.z0) / s.steps;
  groundOnly(() => {
    for (let i = 0; i < s.steps; i++) {
      const z = s.z0 + i * tread;
      const top = DECK_Y - i * rise;
      slab(M.parquet, s.x0, s.x1, z, z + tread + 0.015, CABIN_Y - 0.1, top);
      slab(M.brass, s.x0, s.x1, z + tread - 0.035, z + tread, top, top + 0.012);
    }
  });
  // Balustrade: a continuous brass pipe raked with the flight, newels at
  // both landings, stanchions on the treads, and a level well-guard around
  // the atrium opening. The previous build was axis-aligned boxes stepped
  // down the pitch — a broken fence, which is what a stair rail is not.
  prop(() => {
    const H = 0.92, Hmid = 0.50, RH = 0.07, RM = 0.05;
    const xL = s.x0 + 0.12;
    // Starboard face is the 214–218 port wall: sit the rail on the STAIR
    // side of that bulkhead, not inside its thickness.
    const xR = s.x1 - WALL_T / 2 - 0.14;
    const wellZ1 = CABIN_OPENING.z1;
    for (const x of [xL, xR]) {
      rakedPipe(M.brassPolished, x, DECK_Y + H, s.z0, CABIN_Y + H, s.z1, RH);
      rakedPipe(M.brass, x, DECK_Y + Hmid, s.z0, CABIN_Y + Hmid, s.z1, RM);
      newelPost(M.brass, x, DECK_Y, s.z0, H);
      newelPost(M.brass, x, CABIN_Y, s.z1, H);
      for (let i = 2; i < s.steps; i += 2) {
        const z = s.z0 + i * tread;
        const y = DECK_Y - i * rise;
        shape(G.cylBase, M.brass, x, y, z, 0.07, H, 0.07);
      }
      // Well guard on the atrium floor, along each side of the opening.
      // The flight rail is already below; this one stops a fall FROM the
      // parquet. No rail across z = s.z0 — that is the walk-on.
      if (wellZ1 > s.z0 + 0.3) {
        levelPipeZ(M.brassPolished, x, DECK_Y + H, s.z0, wellZ1, RH);
        levelPipeZ(M.brass, x, DECK_Y + Hmid, s.z0, wellZ1, RM);
        newelPost(M.brass, x, DECK_Y, wellZ1, H);
      }
    }
    if (wellZ1 > s.z0 + 0.3) {
      levelPipeX(M.brassPolished, xL, xR, DECK_Y + H, wellZ1, RH);
      levelPipeX(M.brass, xL, xR, DECK_Y + Hmid, wellZ1, RM);
    }
  });
  const sign = (label, x, y, z, ry = Math.PI) => {
    const mat = canvasMat(768, 128, (g, W, H) => {
      g.fillStyle = '#12314f'; g.fillRect(0, 0, W, H);
      paintText(g, label, W / 2, H / 2, 40, '#e8c063');
    }, { emissive: 0xffffff, emissiveIntensity: 0.35, side: THREE.FrontSide });
    prop(() => shape(G.card, mat, x, y, z, 3.8, 0.64, 1, { ry }));
  };
  sign('↓ CABINES · PONT INFÉRIEUR', -5, DECK_Y + 2.8, -3.9);
  // One sign per opening: cabins on the coursive doorway, atrium on the
  // stair flight. A second "CABINES" card in the landing sat 1.4 m from
  // the atrium card, so both hung in frame from the corridor.
  sign('↑ CABINES 214–218', -3.45, CABIN_Y + 3.35, 8, -Math.PI / 2);
  sign('↑ CABINES 219–223', -7.45, CABIN_Y + 3.35, 8, Math.PI / 2);
  sign('↑ ATRIUM · SALLE DE BAL', -5, CABIN_Y + 2.7, 6.8, 0);
}

// ---------------------------------------------------------------------------
// Room 4 — the BALLROOM, forward. The biggest volume aboard, and the only one
// built around a single view: you come through the door at the aft end and the
// whole room runs away from you to the band on the stage.
//
// It is an EDWARDIAN saloon, not a modern function room: carved oak below the
// chair rail, cream plaster above it, water-gilt bronze on every moulding, and
// a leaded dome over the dance floor. The reference is the Olympic-class first
// class dining saloon and the grand staircase that led down into it.
//
// Ambiance FEUTRÉE. That is a lighting decision before it is a decorating one,
// and it is made three times over:
//   · the crimson velvet portières are drawn across the outer third of every
//     window bay, so daylight arrives as slots between drapes rather than as a
//     wall of sea. The room is candlelit at noon, which is the whole point.
//   · nothing in here uses M.lamp, which the day/night dimmer takes down to
//     0.16 by day. The candles, the sconces and the dome burn at a fixed warm
//     intensity, and only the five PointLights are trimmed between day and
//     night — and only from 0.6 to 1.0, never off.
//   · every emissive is warm amber against crimson and gilt. There is no white
//     light anywhere in the room.
// ---------------------------------------------------------------------------
const ballLights = [];
{
  const [z0, z1] = BALL_Z;                  // 18 → 62
  const F = DECK_Y + 0.02;
  const IX = SUP_X2 - WALL_T / 2;           // 12.83 — inner face of the side wall
  const LX = IX - 0.13;                     // where the oak lining stands
  const FX = 7.8;                           // dance floor, half width
  const FZ0 = z0 + 10, FZ1 = z0 + 30;       // 28 → 48
  const DOME_Z = (FZ0 + FZ1) / 2;           // 38
  const DOME_R = 4.9;
  const SZ = z0 + 36;                       // 54 — stage centre
  const COL_X = 8.7;                        // the arcade, both sides
  const TBL_X = 10.9;                       // the ring of dining tables
  const SILL_A = DECK_Y + 1.15, SILL_B = DECK_Y + 3.7;   // the house's window band

  function addBallLight(x, y, z, color, intensity, dist) {
    const pl = new THREE.PointLight(color, intensity, dist, 1.0);
    pl.position.set(x, y, z);
    pl.userData.base = intensity;
    scene.add(pl);
    ballLights.push(pl);
  }

  // -------------------------------------------------------------------------
  // The floor. Axminster over the whole room, a parquet dance floor laid into
  // the middle of it, and a compass medallion inlaid at the centre of that.
  //
  // The carpet reaches the WALL FACE, not the old -SUP_X2 + WALL_T: stopped
  // 17 cm short it left a band of bare promenade teak showing round the whole
  // room, under the very skirting that was meant to sit on it.
  // -------------------------------------------------------------------------
  longSlab(M.ballCarpet, -IX, IX, z0 + WALL_T / 2, z1 - WALL_T / 2, DECK_Y, F);
  longSlab(M.parquet, -FX, FX, FZ0, FZ1, F, F + 0.02);

  // The medallion, laid as flat discs. Emitted PLAIN, never as a prop: the
  // atrium's compass rose learned this the hard way — a 1 cm inlay marked
  // `prop` is a full-height bollard standing in the middle of the dance floor.
  {
    const rings = [
      [5.9, M.gilt], [5.72, M.oakDark], [4.1, M.gilt], [3.94, M.oakPale],
      [1.7, M.gilt], [1.54, M.oakDark],
    ];
    rings.forEach(([r, m], i) => {
      shape(G.cyl32, m, 0, F + 0.022 + i * 0.0016, DOME_Z, r * 2, 0.006, r * 2);
    });
    // Sixteen inlaid rays between the two outer bands, and a gilt star at the
    // hub, so the medallion reads as marquetry and not as a target.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      shape(G.box, i % 2 ? M.oakPale : M.gilt,
        Math.sin(a) * 2.82, F + 0.032, DOME_Z + Math.cos(a) * 2.82,
        0.30, 0.006, 2.2, { ry: a });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      shape(G.box, M.gilt, Math.sin(a) * 0.72, F + 0.034, DOME_Z + Math.cos(a) * 0.72,
        0.16, 0.006, 1.4, { ry: a });
    }
  }

  // Gilt edging round the dance floor, so it reads as inlaid rather than laid
  // on. Plain, for the same reason as the medallion.
  for (const sx of [-FX - 0.09, FX + 0.09])
    box(M.gilt, sx, F + 0.03, (FZ0 + FZ1) / 2, 0.18, 0.026, FZ1 - FZ0 + 0.18);
  for (const sz of [FZ0 - 0.09, FZ1 + 0.09])
    box(M.gilt, 0, F + 0.03, sz, FX * 2 + 0.18, 0.026, 0.18);

  // The threshold under the aft door, carrying the carpet through the opening.
  longSlab(M.ballCarpet, -2.6, 2.6, z0 - WALL_T / 2, z0 + WALL_T / 2, DECK_Y, F);
  box(M.gilt, 0, F + 0.006, z0, 5.2, 0.012, 0.16);

  // -------------------------------------------------------------------------
  // The side walls, lined port and starboard. Built as discrete bays between
  // pilasters rather than as one long textured run: a 43 m box stretches any
  // map into stripes, and the casino's per-bay loop is the idiom that works.
  // -------------------------------------------------------------------------
  const PIER_Z = [];
  for (let z = z0 + 3.2; z < z1 - 2.4; z += 6.4) PIER_Z.push(z);

  prop(() => {
    for (const sx of [-1, 1]) {
      const x = sx * LX;

      // Skirting, dado field and chair rail — the oak wainscot, deck to sill.
      longSlab(M.oakDark, x - 0.13, x + 0.13, z0 + 0.2, z1 - 0.2, DECK_Y, DECK_Y + 0.22);
      longSlab(M.oakMid, x - 0.10, x + 0.10, z0 + 0.2, z1 - 0.2, DECK_Y + 0.22, SILL_A - 0.16);
      longSlab(M.oakDark, x - 0.15, x + 0.15, z0 + 0.2, z1 - 0.2, SILL_A - 0.16, SILL_A - 0.02);
      longSlab(M.gilt, x - 0.17, x + 0.17, z0 + 0.2, z1 - 0.2, SILL_A - 0.05, SILL_A - 0.015);

      // Raised panels in the dado, one every 1.6 m, with a gilt bead round
      // each. Two boxes and a frame is a fielded panel from across a room.
      for (let z = z0 + 1.4; z < z1 - 1.4; z += 1.6) {
        shape(G.box, M.oakPale, x - sx * 0.055, DECK_Y + 0.62, z, 0.06, 0.66, 1.16);
        shape(G.box, M.gilt, x - sx * 0.075, DECK_Y + 0.62, z, 0.02, 0.74, 1.26);
      }

      // Pilasters: carved oak below the sill, fluted plaster above it, with a
      // gilt capital under the entablature. They land on the mullions of the
      // house's own window band, so drape and glass share a rhythm.
      for (const z of PIER_Z) {
        shape(G.box, M.oakDark, x - sx * 0.06, DECK_Y + 0.58, z, 0.30, 1.16, 0.72);
        shape(G.columnShaft, M.plasterCream, x - sx * 0.10, SILL_A - 0.02, z,
          0.56, DECK_Y + 4.34 - SILL_A, 0.34);
        shape(G.ring, M.gilt, x - sx * 0.10, DECK_Y + 4.30, z, 0.62, 1.4, 0.40);
        shape(G.cone, M.gilt, x - sx * 0.10, DECK_Y + 4.66, z, 0.72, 0.30, 0.46,
          { rx: Math.PI });
        shape(G.box, M.gilt, x - sx * 0.10, DECK_Y + 4.73, z, 0.34, 0.12, 0.80);
      }

      // Entablature and frieze, above the window head. The frieze is plaster,
      // the two beads are gilt, and the cornice is the oak the room started in.
      longSlab(M.oakDark, x - 0.16, x + 0.16, z0 + 0.2, z1 - 0.2,
        DECK_Y + 4.36, DECK_Y + 4.80);
      longSlab(M.gilt, x - 0.19, x + 0.19, z0 + 0.2, z1 - 0.2,
        DECK_Y + 4.80, DECK_Y + 4.86);
      longSlab(M.plasterCream, x - 0.12, x + 0.12, z0 + 0.2, z1 - 0.2,
        DECK_Y + 4.86, CEIL_Y - 0.30);
      longSlab(M.gilt, x - 0.16, x + 0.16, z0 + 0.2, z1 - 0.2,
        CEIL_Y - 0.30, CEIL_Y - 0.24);
      longSlab(M.plasterShade, x - 0.22, x + 0.22, z0 + 0.2, z1 - 0.2,
        CEIL_Y - 0.24, CEIL_Y - 0.02);

      // Rosettes in the frieze, between the pilasters.
      for (const z of PIER_Z) {
        for (const dz of [-3.2, 3.2]) {
          if (z + dz < z0 + 1 || z + dz > z1 - 1) continue;
          shape(G.cyl, M.gilt, x - sx * 0.13, DECK_Y + 5.15, z + dz, 0.34, 0.06, 0.34,
            { rx: Math.PI / 2 });
          shape(G.sphere, M.giltPale, x - sx * 0.16, DECK_Y + 5.15, z + dz, 0.13, 0.13, 0.13);
        }
      }

      // -----------------------------------------------------------------
      // The portières. Crimson velvet hung at every pier and drawn across
      // the OUTER THIRD of each bay — which is what makes the room feutrée
      // rather than dark. Drawn right across, the sea disappears and the
      // ballroom becomes a windowless box; left open, the window band is a
      // 43 m light box and no candle in here reads at all.
      // -----------------------------------------------------------------
      const dropTop = SILL_B + 0.42, dropBot = DECK_Y + 0.25;
      const dropY = (dropTop + dropBot) / 2, dropH = dropTop - dropBot;
      for (const z of PIER_Z) {
        for (const dz of [-2.35, 2.35]) {
          // The last pier lands at 59.599… (float drift), and its forward fall
          // would poke 0.5 m through the forward bulkhead onto the promenade.
          if (z + dz + 0.7 > z1 - WALL_T / 2) continue;
          // The fall itself, plus a narrower dark fold behind its leading
          // edge: two boxes is the cheapest thing that reads as gathered
          // cloth instead of as a painted board.
          shape(G.box, M.velvetCrimson, x - sx * 0.20, dropY, z + dz, 0.26, dropH, 1.35);
          shape(G.box, M.velvetCrimsonDeep, x - sx * 0.30, dropY, z + dz + Math.sign(dz) * 0.52,
            0.20, dropH, 0.34);
          shape(G.box, M.velvetCrimsonDeep, x - sx * 0.30, dropY, z + dz - Math.sign(dz) * 0.55,
            0.18, dropH, 0.22);
          // Silk rope and tassel, gathering the fall at hip height.
          shape(G.ring, M.giltPale, x - sx * 0.22, DECK_Y + 1.5, z + dz, 0.44, 2.2, 0.44);
          shape(G.cone, M.giltPale, x - sx * 0.30, DECK_Y + 1.32, z + dz, 0.13, 0.24, 0.13);
        }
      }
      // A continuous swagged pelmet over the whole band, with a gilt cornice
      // and a bullion fringe under it.
      longSlab(M.velvetCrimsonDeep, x - 0.34, x + 0.34, z0 + 0.6, z1 - 0.6,
        SILL_B + 0.10, SILL_B + 0.62);
      longSlab(M.gilt, x - 0.38, x + 0.38, z0 + 0.6, z1 - 0.6,
        SILL_B + 0.62, SILL_B + 0.72);
      for (let z = z0 + 1.0; z < z1 - 1.0; z += 0.9) {
        shape(G.sphere, M.velvetCrimson, x - sx * 0.30, SILL_B + 0.10, z, 0.9, 0.44, 0.9);
        shape(G.cone, M.giltPale, x - sx * 0.30, SILL_B - 0.06, z, 0.09, 0.18, 0.09);
      }

      // A leaded amber screen hung inboard of the house's own window band —
      // the single biggest thing that makes this room feutrée. Left as clear
      // glass the band is a 43 m light box: at noon the sea washed the whole
      // saloon out to white and not one of the candles read. Behind coloured
      // came the horizon is still there, and it arrives the colour of the
      // candles instead of against them.
      longSlab(M.leadedWindow, x - sx * 0.08 - 0.03, x - sx * 0.08 + 0.03,
        z0 + 0.5, z1 - 0.5, SILL_A + 0.02, SILL_B - 0.02);
      // The came is carried onto the room side as gilt glazing bars, so the
      // screen reads as a window and not as a sheet of amber film.
      for (let z = z0 + 1.0; z < z1 - 0.9; z += 1.55)
        shape(G.box, M.gilt, x - sx * 0.13, (SILL_A + SILL_B) / 2, z,
          0.06, SILL_B - SILL_A, 0.07);
      for (const y of [SILL_A + 0.02, (SILL_A + SILL_B) / 2, SILL_B - 0.02])
        longSlab(M.gilt, x - sx * 0.13 - 0.03, x - sx * 0.13 + 0.03,
          z0 + 0.6, z1 - 0.6, y - 0.035, y + 0.035);

      // Sconces on the pilasters: a gilt bracket carrying two candles under a
      // pleated silk shade. These, not the chandeliers, are what light the
      // faces of the people standing at the tables.
      for (const z of PIER_Z) {
        shape(G.box, M.gilt, x - sx * 0.26, DECK_Y + 2.55, z, 0.16, 0.62, 0.14);
        shape(G.sphere, M.giltPale, x - sx * 0.26, DECK_Y + 2.88, z, 0.20, 0.20, 0.20);
        for (const dz of [-0.26, 0.26]) {
          shape(G.cyl, M.gilt, x - sx * 0.34, DECK_Y + 2.90, z + dz, 0.09, 0.30, 0.09);
          shape(G.cyl, M.candleWax, x - sx * 0.34, DECK_Y + 3.14, z + dz, 0.065, 0.22, 0.065);
          shape(G.cone, M.candleFlame, x - sx * 0.34, DECK_Y + 3.24, z + dz, 0.065, 0.14, 0.065);
          shape(G.canopy, M.silkShade, x - sx * 0.34, DECK_Y + 3.19, z + dz, 0.28, 0.24, 0.28);
        }
      }
    }

    // The FORWARD end wall carries the same band, and the stage is only 15 m
    // of a 26 m beam — so outboard of the proscenium the sea came through in
    // a bright slot on both quarters. Screen it with the same leaded glass.
    longSlab(M.leadedWindow, -SUP_X2 + 0.6, SUP_X2 - 0.6,
      z1 - WALL_T / 2 - 0.12, z1 - WALL_T / 2 - 0.06, SILL_A + 0.02, SILL_B - 0.02);
    for (let x = -SUP_X2 + 1.0; x < SUP_X2 - 0.9; x += 1.55)
      shape(G.box, M.gilt, x, (SILL_A + SILL_B) / 2, z1 - WALL_T / 2 - 0.17,
        0.07, SILL_B - SILL_A, 0.06);
  });

  // -------------------------------------------------------------------------
  // The aft wall — what you see when you turn round on the dance floor. Oak
  // panelling either side of the door, and over it the carved clock panel:
  // Honour and Glory Crowning Time, which is the one piece of joinery anybody
  // recognises from these ships.
  // -------------------------------------------------------------------------
  {
    const wz = z0 + WALL_T / 2 + 0.09;
    const clockPanel = canvasMat(768, 512, (g, W, H) => {
      // Oak ground with a vertical grain, so the carving sits IN something.
      g.fillStyle = '#4a2f18';
      g.fillRect(0, 0, W, H);
      let state = 9311;
      const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 500; i++) {
        const x = random() * W;
        g.strokeStyle = random() < 0.5 ? 'rgba(28,16,7,0.35)' : 'rgba(126,88,44,0.28)';
        g.lineWidth = 0.7 + random() * 1.8;
        g.beginPath(); g.moveTo(x, 0);
        for (let y = 0; y <= H; y += 40) g.lineTo(x + Math.sin(y * 0.01 + i) * 3, y);
        g.stroke();
      }
      // A carved arch round the whole panel.
      g.strokeStyle = '#c8a24a';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(26, H - 20); g.lineTo(26, 190);
      g.quadraticCurveTo(W / 2, -66, W - 26, 190);
      g.lineTo(W - 26, H - 20);
      g.stroke();
      g.strokeStyle = 'rgba(214,176,92,0.5)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(46, H - 20); g.lineTo(46, 200);
      g.quadraticCurveTo(W / 2, -32, W - 46, 200);
      g.lineTo(W - 46, H - 20);
      g.stroke();
      // The two allegorical figures, flanking. Drawn as draped silhouettes in
      // a paler oak — the carving is read by its OUTLINE at this distance, and
      // any attempt at a face at 768 px is a smudge.
      const figure = (cx, lean) => {
        g.save();
        g.translate(cx, 0);
        g.rotate(lean);
        g.fillStyle = '#a3743c';
        g.beginPath();
        g.moveTo(0, 128);
        g.bezierCurveTo(-34, 176, -46, 320, -34, H - 26);
        g.lineTo(36, H - 26);
        g.bezierCurveTo(46, 320, 34, 178, 0, 128);
        g.fill();
        g.fillStyle = '#bb8b4d';
        g.beginPath(); g.arc(1, 104, 21, 0, Math.PI * 2); g.fill();
        // An arm reaching in toward the dial.
        g.strokeStyle = '#a3743c';
        g.lineWidth = 14;
        g.lineCap = 'round';
        g.beginPath(); g.moveTo(4, 156); g.lineTo(56, 196); g.stroke();
        // Folds in the drapery.
        g.strokeStyle = 'rgba(58,34,14,0.45)';
        g.lineWidth = 3;
        for (let k = -2; k <= 2; k++) {
          g.beginPath();
          g.moveTo(k * 11, 200);
          g.quadraticCurveTo(k * 15, 330, k * 10, H - 30);
          g.stroke();
        }
        g.restore();
      };
      figure(126, 0.07);
      g.save(); g.translate(W, 0); g.scale(-1, 1); figure(126, 0.07); g.restore();
      // The dial.
      const cx = W / 2, cy = 250, r = 112;
      g.fillStyle = '#2b1a0c';
      g.beginPath(); g.arc(cx, cy, r + 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d8b45c';
      g.beginPath(); g.arc(cx, cy, r + 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f3e7cd';
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#5a4222';
      g.lineWidth = 4;
      g.beginPath(); g.arc(cx, cy, r - 10, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#3a2a14';
      g.font = 'bold 21px Georgia, "Times New Roman", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      numerals.forEach((n, i) => {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        g.fillText(n, cx + Math.cos(a) * (r - 24), cy + Math.sin(a) * (r - 24));
      });
      // Hands at ten past ten — the hour every clock face is drawn at.
      g.strokeStyle = '#241708';
      g.lineWidth = 9; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - 48, cy - 34); g.stroke();
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 62, cy - 44); g.stroke();
      g.fillStyle = '#241708';
      g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
      // The legend, cut into the rail below.
      g.fillStyle = '#d9b768';
      g.font = 'bold 34px Georgia, "Times New Roman", serif';
      g.fillText('HONOUR AND GLORY', cx, H - 78);
      g.font = 'bold 28px Georgia, "Times New Roman", serif';
      g.fillText('CROWNING TIME', cx, H - 40);
    }, { roughness: 0.5, emissive: 0x150c04, emissiveIntensity: 0.35 });

    prop(() => {
      // Panelling either side of the doorway, matched to the side walls.
      for (const sx of [-1, 1]) {
        const w = (IX - 0.4) - 2.9;
        const cx = sx * (2.9 + w / 2);
        box(M.oakDark, cx, DECK_Y + 0.11, wz, w, 0.22, 0.26);
        box(M.oakMid, cx, DECK_Y + 1.45, wz, w, 2.46, 0.20);
        box(M.oakDark, cx, DECK_Y + 2.76, wz, w, 0.18, 0.28);
        box(M.gilt, cx, DECK_Y + 2.86, wz, w, 0.05, 0.32);
        for (let i = 0; i < 3; i++) {
          const px = sx * (3.5 + i * (w - 1.4) / 2.6);
          box(M.oakPale, px, DECK_Y + 1.5, wz + 0.09, 1.1, 2.0, 0.05);
          box(M.gilt, px, DECK_Y + 1.5, wz + 0.11, 1.22, 2.12, 0.02);
        }
        // Sideboard: carved oak, marble top, silver service on it.
        const bz = z0 + 1.5;
        const bx = sx * 8.2;
        box(M.oakDark, bx, DECK_Y + 0.45, bz, 3.4, 0.9, 0.7);
        box(M.plasterShade, bx, DECK_Y + 0.93, bz, 3.6, 0.08, 0.82);
        for (const dx of [-1.1, 0, 1.1]) {
          shape(G.cyl, M.silverPlate, bx + dx, DECK_Y + 1.06, bz, 0.34, 0.18, 0.34);
          shape(G.cyl, M.silverPlate, bx + dx, DECK_Y + 1.18, bz, 0.13, 0.12, 0.13);
        }
        shape(G.cyl, M.silverPlate, bx - 1.5, DECK_Y + 1.14, bz, 0.20, 0.34, 0.20);
        shape(G.cyl, M.silverPlate, bx + 1.5, DECK_Y + 1.14, bz, 0.20, 0.34, 0.20);
      }
      // The clock panel over the door, in an oak surround.
      // The board is 3:2, because the CANVAS is 768 × 512 and a card stretches
      // its map to whatever shape you give it: hung on the 6.2 × 2.5 surround
      // this started as, the two carved figures came out 70 % too wide and the
      // clock face was an ellipse.
      box(M.oakDark, 0, DECK_Y + 4.15, wz + 0.02, 4.35, 2.95, 0.22);
      // Keep the gilt face clear of the oak face behind it. With a 6 cm-deep
      // box centred at +0.10, both front faces landed exactly at +0.13 and
      // z-fought whenever the camera moved. The thinner inset still overlaps
      // the oak structurally, but leaves distinct depth planes on both sides.
      box(M.gilt, 0, DECK_Y + 4.15, wz + 0.12, 4.10, 2.76, 0.04);
      shape(G.card, clockPanel, 0, DECK_Y + 4.15, wz + 0.16, 3.75, 2.5, 1);
      // Panelling either side of the board, carrying the oak across the wall.
      // It starts ABOVE the dado's top rail: run down to the same height as
      // the lower panelling it sits on, the two sheets are coplanar and the
      // whole aft wall z-fights and reads as one flat blaze of pale wood.
      for (const sx of [-1, 1]) {
        box(M.oakDark, sx * 4.95, DECK_Y + 4.25, wz + 0.05, 4.9, 2.36, 0.14);
        for (const dx of [-1.15, 1.15]) {
          box(M.oakMid, sx * 4.95 + dx, DECK_Y + 4.25, wz + 0.12, 1.9, 1.86, 0.04);
          box(M.gilt, sx * 4.95 + dx, DECK_Y + 4.25, wz + 0.14, 2.05, 2.0, 0.02);
        }
      }
      // A broken pediment over it, and two candles standing on the cornice.
      box(M.oakDark, 0, DECK_Y + 5.42, wz + 0.02, 20.0, 0.20, 0.34);
      box(M.gilt, 0, DECK_Y + 5.53, wz + 0.02, 20.2, 0.06, 0.40);
      for (const dx of [-2.85, 2.85]) {
        shape(G.cyl, M.gilt, dx, DECK_Y + 5.60, wz - 0.06, 0.24, 0.16, 0.24);
        shape(G.cyl, M.candleWax, dx, DECK_Y + 5.78, wz - 0.06, 0.09, 0.30, 0.09);
        shape(G.cone, M.candleFlame, dx, DECK_Y + 5.92, wz - 0.06, 0.08, 0.16, 0.08);
      }
    });
  }

  // -------------------------------------------------------------------------
  // The entrance wings — two curved balustrades flanking the door, standing
  // where the grand staircase would land. They are outboard of the 2.6 m
  // doorway on both sides, so the walk in from the cabins is never blocked.
  // -------------------------------------------------------------------------
  prop(() => {
    for (const sx of [-1, 1]) {
      const bz = z0 + 2.9;
      const a0 = 3.3, a1 = 6.9;
      // Handrail and base rail.
      box(M.oakDark, sx * (a0 + a1) / 2, DECK_Y + 0.98, bz, a1 - a0, 0.13, 0.28);
      box(M.gilt, sx * (a0 + a1) / 2, DECK_Y + 1.06, bz, a1 - a0 + 0.1, 0.04, 0.34);
      box(M.oakDark, sx * (a0 + a1) / 2, DECK_Y + 0.09, bz, a1 - a0, 0.18, 0.30);
      // Turned balusters between them.
      for (let t = a0 + 0.28; t < a1 - 0.1; t += 0.34)
        shape(G.baluster, M.oakPale, sx * t, DECK_Y + 0.18, bz, 0.62, 0.76, 0.62);
      // Newels, with the gilt cherub lamp on the inboard one — the single
      // most photographed object on these ships.
      for (const [t, cherub] of [[a0 - 0.14, true], [a1 + 0.14, false]]) {
        box(M.oakDark, sx * t, DECK_Y + 0.56, bz, 0.34, 1.12, 0.34);
        box(M.gilt, sx * t, DECK_Y + 1.14, bz, 0.40, 0.08, 0.40);
        if (!cherub) {
          shape(G.cone, M.oakDark, sx * t, DECK_Y + 1.18, bz, 0.30, 0.34, 0.30);
          continue;
        }
        // A small draped figure holding a torchère overhead.
        shape(G.cyl, M.gilt, sx * t, DECK_Y + 1.20, bz, 0.28, 0.12, 0.28);
        shape(G.cone, M.gilt, sx * t, DECK_Y + 1.26, bz, 0.30, 0.46, 0.30, { rx: Math.PI });
        shape(G.sphere, M.gilt, sx * t, DECK_Y + 1.52, bz, 0.26, 0.34, 0.22);
        shape(G.sphere, M.giltPale, sx * t, DECK_Y + 1.78, bz, 0.17, 0.19, 0.17);
        // Two wings, and the arm holding the light.
        for (const w of [-1, 1])
          shape(G.card, M.gilt, sx * t + w * 0.20, DECK_Y + 1.62, bz - 0.06, 0.34, 0.46, 1,
            { ry: w * 0.5 });
        shape(G.cyl, M.gilt, sx * t, DECK_Y + 2.00, bz, 0.07, 0.42, 0.07);
        shape(G.sphere, M.candleFlame, sx * t, DECK_Y + 2.28, bz, 0.24, 0.30, 0.24);
        addBallLight(sx * t, DECK_Y + 2.4, bz, 0xffb055, 6, 9);
      }
    }
  });

  // -------------------------------------------------------------------------
  // The arcade. Eight columns, four a side, standing just outboard of the
  // dance floor and carrying a plaster architrave up to the deckhead. They are
  // what gives a 43 m room a middle, and they frame the dome.
  // -------------------------------------------------------------------------
  const COL_Z = [z0 + 8, z0 + 15, z0 + 22, z0 + 29];
  prop(() => {
    for (const sx of [-1, 1]) {
      const x = sx * COL_X;
      for (const cz of COL_Z) {
        box(M.oakDark, x, DECK_Y + 0.11, cz, 0.98, 0.22, 0.98);
        box(M.gilt, x, DECK_Y + 0.24, cz, 0.88, 0.05, 0.88);
        shape(G.columnShaft, M.plasterCream, x, DECK_Y + 0.27, cz, 0.66, 4.05, 0.66);
        shape(G.ring, M.gilt, x, DECK_Y + 4.28, cz, 0.74, 1.6, 0.74);
        shape(G.cone, M.gilt, x, DECK_Y + 4.70, cz, 0.98, 0.40, 0.98, { rx: Math.PI });
        box(M.gilt, x, DECK_Y + 4.79, cz, 1.06, 0.14, 1.06);
        // Acanthus volutes at the four corners of the capital.
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
          shape(G.sphere, M.giltPale, x + dx * 0.40, DECK_Y + 4.62, cz + dz * 0.40,
            0.26, 0.22, 0.26);
        // The shaft carried on up to the deckhead behind the architrave.
        box(M.plasterCream, x, (DECK_Y + 4.86 + CEIL_Y) / 2, cz,
          0.56, CEIL_Y - DECK_Y - 4.86, 0.56);
      }
      // The architrave the columns carry, running the length of the arcade.
      const a0 = COL_Z[0] - 0.6, a1 = COL_Z[COL_Z.length - 1] + 0.6;
      longSlab(M.plasterCream, x - 0.30, x + 0.30, a0, a1, DECK_Y + 4.86, DECK_Y + 5.34);
      longSlab(M.gilt, x - 0.34, x + 0.34, a0, a1, DECK_Y + 5.34, DECK_Y + 5.42);
      longSlab(M.plasterShade, x - 0.22, x + 0.22, a0, a1, DECK_Y + 5.42, CEIL_Y - 0.02);
      // Gilt drops between the capitals, so the arcade reads as bays.
      for (let i = 0; i < COL_Z.length - 1; i++) {
        const mz = (COL_Z[i] + COL_Z[i + 1]) / 2;
        shape(G.cyl, M.gilt, x, DECK_Y + 5.02, mz, 0.46, 0.10, 0.46, { rx: Math.PI / 2 });
        shape(G.sphere, M.giltPale, x - sx * 0.16, DECK_Y + 5.02, mz, 0.20, 0.20, 0.20);
      }
    }
  });

  // -------------------------------------------------------------------------
  // The deckhead: a coffered plaster ceiling with gilt ribs, and the leaded
  // dome over the dance floor.
  //
  // The dome hangs BELOW the deckhead rather than sitting in a hole cut
  // through it. The house's ceiling slab is 35 cm of solid plaster with the
  // pool deck's void over it — opening a well through both would have put the
  // sun deck's teak in the ceiling of the ballroom. Hung, it reads exactly the
  // same from the only place anybody sees it: standing under it.
  // -------------------------------------------------------------------------
  prop(() => {
    longSlab(M.plasterCream, -IX, IX, z0 + 0.2, z1 - 0.2, CEIL_Y - 0.06, CEIL_Y);

    const inDome = z => Math.abs(z - DOME_Z) < DOME_R + 0.5;
    // Transverse ribs.
    for (let z = z0 + 3.6; z < z1 - 3; z += 4.6) {
      if (inDome(z)) continue;
      box(M.plasterShade, 0, CEIL_Y - 0.17, z, IX * 2 - 0.6, 0.22, 0.42);
      box(M.gilt, 0, CEIL_Y - 0.29, z, IX * 2 - 0.6, 0.05, 0.18);
    }
    // Longitudinal ribs. The inner pair break for the dome; the outer pair
    // clear it and run the length of the room.
    for (const x of [-9.0, 9.0]) {
      box(M.plasterShade, x, CEIL_Y - 0.17, (z0 + z1) / 2, 0.42, 0.22, z1 - z0 - 1.2);
      box(M.gilt, x, CEIL_Y - 0.29, (z0 + z1) / 2, 0.18, 0.05, z1 - z0 - 1.2);
    }
    for (const x of [-4.4, 4.4]) {
      for (const [a, b] of [[z0 + 0.6, DOME_Z - DOME_R - 0.5], [DOME_Z + DOME_R + 0.5, z1 - 0.6]]) {
        box(M.plasterShade, x, CEIL_Y - 0.17, (a + b) / 2, 0.42, 0.22, b - a);
        box(M.gilt, x, CEIL_Y - 0.29, (a + b) / 2, 0.18, 0.05, b - a);
      }
    }
    // Rosettes in the coffers.
    for (let z = z0 + 5.9; z < z1 - 3; z += 4.6) {
      if (inDome(z)) continue;
      for (const x of [-11, -6.7, 0, 6.7, 11]) {
        if (x === 0 && inDome(z)) continue;
        shape(G.cyl32, M.plasterShade, x, CEIL_Y - 0.13, z, 1.1, 0.09, 1.1);
        shape(G.ring, M.gilt, x, CEIL_Y - 0.19, z, 0.9, 1.8, 0.9);
        shape(G.sphere, M.candleFlame, x, CEIL_Y - 0.24, z, 0.24, 0.20, 0.24);
      }
    }

    // --- the dome ---------------------------------------------------------
    const base = CEIL_Y - 1.58, rise = 1.44;
    // The curb the dome springs from is an ANNULUS, built out of tori. Laid as
    // a G.cyl32 disc — which is what it was — it is a solid plaster lid 11.7 m
    // across hung under the dome, and the dome behind it is invisible: from
    // the dance floor the ceiling had a flat grey plate where the glass should
    // have been, and nothing about the material was wrong.
    shape(G.torus, M.plasterCream, 0, base - 0.11, DOME_Z, 11.7, 4.2, 11.7);
    shape(G.torus, M.plasterShade, 0, base - 0.24, DOME_Z, 12.9, 2.6, 12.9);
    shape(G.ring, M.gilt, 0, base - 0.26, DOME_Z, 11.1, 3.6, 11.1);
    shape(G.ring, M.gilt, 0, base + 0.02, DOME_Z, DOME_R * 2, 3.0, DOME_R * 2);
    // The glass itself. G.domeUp is HALF a unit sphere, so it stands 0.5 tall
    // in its own space: the scale that gives it a rise of `rise` is 2 × rise.
    shape(G.domeUp, M.leadedGlass, 0, base, DOME_Z, DOME_R * 2, rise * 2, DOME_R * 2);
    // Gilt ribs following the curve, and two hoops across them.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = 0.55, r1 = DOME_R - 0.12;
      const y0 = base + rise - 0.20, y1 = base + 0.10;
      const L = Math.hypot(r1 - r0, y0 - y1);
      shape(G.box, M.gilt,
        Math.sin(a) * (r0 + r1) / 2, (y0 + y1) / 2, DOME_Z + Math.cos(a) * (r0 + r1) / 2,
        0.075, 0.075, L, { ry: a, rx: Math.atan2(y0 - y1, r1 - r0) });
    }
    for (const [rr, yy] of [[DOME_R * 0.82, base + 0.52], [DOME_R * 0.5, base + 1.02]])
      shape(G.ring, M.gilt, 0, yy, DOME_Z, rr * 2, 2.2, rr * 2);
    // The oculus boss, and the cove of little lamps hidden behind the curb.
    shape(G.cyl32, M.gilt, 0, base + rise - 0.12, DOME_Z, 1.1, 0.14, 1.1);
    shape(G.sphere, M.candleFlame, 0, base + rise - 0.24, DOME_Z, 0.66, 0.44, 0.66);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      shape(G.sphere, M.candleFlame, Math.sin(a) * (DOME_R + 0.22), base + 0.06,
        DOME_Z + Math.cos(a) * (DOME_R + 0.22), 0.18, 0.14, 0.18);
    }
  });
  addBallLight(0, DECK_Y + 4.2, DOME_Z, 0xffc477, 26, 24);

  // -------------------------------------------------------------------------
  // Crystal chandeliers. Gilt bronze, three tiers of candles, and cut-glass
  // drops swagged between them — the fitting that makes the difference
  // between a saloon and a function room.
  // -------------------------------------------------------------------------
  function chandelier(cx, cz, s = 1) {
    prop(() => {
      const top = CEIL_Y - 0.06;
      shape(G.cyl, M.gilt, cx, top - 0.28 * s, cz, 0.14 * s, 0.56 * s, 0.14 * s);
      shape(G.cone, M.gilt, cx, top - 0.60 * s, cz, 1.05 * s, 0.34 * s, 1.05 * s,
        { rx: Math.PI });
      const tiers = [[1.85, 0.95, 12], [1.30, 1.42, 9], [0.76, 1.86, 6]];
      for (const [rad, drop, n] of tiers) {
        const r = rad * s, y = top - drop * s;
        shape(G.ring, M.gilt, cx, y, cz, r * 2, 2.6 * s, r * 2);
        shape(G.ring, M.giltPale, cx, y - 0.09 * s, cz, r * 1.86, 1.8 * s, r * 1.86);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + (n % 2) * 0.2;
          const px = cx + Math.sin(a) * r, pz = cz + Math.cos(a) * r;
          // Scrolled arm, socket, candle, flame.
          shape(G.cyl, M.gilt, (cx + px) / 2, y + 0.16 * s, (cz + pz) / 2,
            0.05 * s, r, 0.05 * s, { ry: a, rx: Math.PI / 2 });
          shape(G.cyl, M.gilt, px, y + 0.14 * s, pz, 0.14 * s, 0.14 * s, 0.14 * s);
          shape(G.cyl, M.candleWax, px, y + 0.36 * s, pz, 0.075 * s, 0.34 * s, 0.075 * s);
          shape(G.cone, M.candleFlame, px, y + 0.56 * s, pz, 0.08 * s, 0.18 * s, 0.08 * s);
          // A crystal drop hung under every candle.
          shape(G.crystalDrop, M.crystalGlass, px, y - 0.17 * s, pz,
            0.085 * s, 0.20 * s, 0.085 * s);
        }
        // The swag: drops falling in a curve between one arm and the next.
        for (let i = 0; i < n * 5; i++) {
          const a = (i / (n * 5)) * Math.PI * 2;
          const k = (i % 5) - 2;
          shape(G.crystalDrop, M.crystalGlass,
            cx + Math.sin(a) * r * 1.04, y - (0.13 + Math.abs(k) * 0.075) * s,
            cz + Math.cos(a) * r * 1.04, 0.062 * s, 0.15 * s, 0.062 * s, { ry: a });
        }
      }
      // The stem the tiers are threaded on, and the finial under them.
      shape(G.cyl, M.gilt, cx, top - 1.36 * s, cz, 0.10 * s, 1.56 * s, 0.10 * s);
      shape(G.sphere, M.crystalGlass, cx, top - 2.12 * s, cz, 0.34 * s, 0.34 * s, 0.34 * s);
      shape(G.crystalDrop, M.crystalGlass, cx, top - 2.40 * s, cz,
        0.20 * s, 0.40 * s, 0.20 * s);
      shape(G.sphere, M.candleFlame, cx, top - 2.10 * s, cz, 0.30 * s, 0.30 * s, 0.30 * s);
    });
  }
  // A PAIR at the aft end rather than one on the centreline: a single
  // chandelier there hangs exactly between the door and the clock panel, and
  // the one thing anybody walks in to look at was behind two tiers of candles.
  for (const sx of [-1, 1]) chandelier(sx * 4.6, z0 + 5.6, 0.88);
  chandelier(0, z0 + 33.0, 1.15);
  for (const sx of [-1, 1]) {
    chandelier(sx * TBL_X, z0 + 11.5, 0.52);
    chandelier(sx * TBL_X, z0 + 25.5, 0.52);
  }
  addBallLight(0, DECK_Y + 3.7, z0 + 7.4, 0xffb964, 17, 20);
  addBallLight(0, DECK_Y + 3.6, z0 + 33.0, 0xffb964, 20, 18);

  // -------------------------------------------------------------------------
  // The stage, forward, raised two steps under a carved proscenium.
  // -------------------------------------------------------------------------
  {
    box(M.oakDark, 0, DECK_Y + 0.3, SZ, 15.0, 0.6, 8.0);
    box(M.oakPale, 0, DECK_Y + 0.62, SZ, 14.6, 0.04, 7.6);
    for (let i = 0; i < 2; i++)
      box(M.oakDark, 0, DECK_Y + 0.1 + i * 0.2, SZ - 4.2 - (2 - i) * 0.4, 6.0, 0.2, 0.4);
    prop(() => {
      // The stage front, panelled and gilt-beaded like the dado.
      box(M.oakMid, 0, DECK_Y + 0.32, SZ - 4.02, 15.0, 0.5, 0.1);
      box(M.gilt, 0, DECK_Y + 0.58, SZ - 4.04, 15.0, 0.05, 0.16);
      for (let i = -6; i <= 6; i++)
        box(M.gilt, i * 1.1, DECK_Y + 0.32, SZ - 4.08, 0.05, 0.34, 0.06);
      // Footlights along the front edge, shielded by a gilt hood.
      for (let i = -6; i <= 6; i++)
        shape(G.sphere, M.candleFlame, i * 1.1, DECK_Y + 0.66, SZ - 3.9, 0.16, 0.14, 0.16);
      box(M.gilt, 0, DECK_Y + 0.78, SZ - 3.98, 14.4, 0.10, 0.22);

      // The backcloth and the swagged curtain: crimson velvet, gathered into
      // folds and tied back at both sides with a gold rope.
      box(M.velvetCrimsonDeep, 0, DECK_Y + 3.2, SZ + 3.7, 14.6, 5.2, 0.3);
      for (let i = 0; i < 20; i++)
        box(M.velvetCrimson, -6.9 + i * 0.73, DECK_Y + 3.2, SZ + 3.44,
          0.40, 5.2, 0.24);
      for (const sx of [-1, 1]) {
        box(M.velvetCrimson, sx * 5.4, DECK_Y + 3.0, SZ + 3.1, 2.3, 5.6, 0.5);
        box(M.velvetCrimsonDeep, sx * 6.4, DECK_Y + 3.0, SZ + 2.95, 0.7, 5.6, 0.4);
        shape(G.ring, M.giltPale, sx * 5.4, DECK_Y + 2.3, SZ + 2.9, 2.6, 3.0, 0.9);
        shape(G.cone, M.giltPale, sx * 4.4, DECK_Y + 2.05, SZ + 2.85, 0.2, 0.38, 0.2);
      }
      // The pelmet across the top, with a bullion fringe.
      box(M.velvetCrimsonDeep, 0, DECK_Y + 5.05, SZ + 3.0, 15.0, 0.9, 0.42);
      for (let i = 0; i < 22; i++)
        shape(G.cone, M.giltPale, -7.0 + i * 0.667, DECK_Y + 4.52, SZ + 2.86,
          0.13, 0.26, 0.13);

      // The proscenium: carved oak jambs with gilt capitals, and a cartouche
      // on the arch over the middle of the opening.
      for (const sx of [-1, 1]) {
        box(M.oakDark, sx * 7.35, DECK_Y + 2.7, SZ - 0.2, 0.62, 5.4, 0.62);
        box(M.gilt, sx * 7.35, DECK_Y + 0.16, SZ - 0.2, 0.76, 0.14, 0.76);
        box(M.gilt, sx * 7.35, DECK_Y + 5.42, SZ - 0.2, 0.80, 0.16, 0.80);
        shape(G.cone, M.gilt, sx * 7.35, DECK_Y + 5.40, SZ - 0.2, 0.72, 0.32, 0.72,
          { rx: Math.PI });
        for (let k = 0; k < 4; k++) {
          box(M.oakPale, sx * 7.35, DECK_Y + 1.2 + k * 1.05, SZ - 0.52, 0.44, 0.82, 0.05);
          box(M.gilt, sx * 7.35, DECK_Y + 1.2 + k * 1.05, SZ - 0.54, 0.52, 0.90, 0.02);
        }
      }
      box(M.oakDark, 0, DECK_Y + 5.6, SZ - 0.2, 15.6, 0.5, 0.62);
      box(M.gilt, 0, DECK_Y + 5.86, SZ - 0.2, 15.8, 0.08, 0.7);
      shape(G.cyl32, M.gilt, 0, DECK_Y + 5.6, SZ - 0.54, 1.5, 0.12, 1.5, { rx: Math.PI / 2 });
      shape(G.sphere, M.giltPale, 0, DECK_Y + 5.6, SZ - 0.60, 0.9, 0.9, 0.4);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        shape(G.cone, M.gilt, Math.cos(a) * 0.95, DECK_Y + 5.6 + Math.sin(a) * 0.95,
          SZ - 0.56, 0.2, 0.42, 0.2, { rz: -a + Math.PI / 2, rx: Math.PI / 2 });
      }

      // Music stands only here: the quartet's instruments are unique meshes
      // (see placeBallroomBand) so they can carry figured wood and sit in the
      // players' hands rather than as a few instanced boxes behind them.
      // One stand before the violin, one at the bassist's right hand.
      for (const [dx, dz] of [[0.62, -1.66], [-1.05, -0.32]]) {
        shape(G.cylBase, M.black, dx, DECK_Y + 0.64, SZ + dz, 0.04, 1.12, 0.04);
        shape(G.box, M.black, dx, DECK_Y + 1.82, SZ + dz, 0.48, 0.34, 0.03, { rx: -0.42 });
      }
    });
    addBallLight(0, DECK_Y + 3.4, SZ - 1.0, 0xffb055, 18, 16);
  }

  // -------------------------------------------------------------------------
  // The tables: cloth to the ground, a silver candelabra, roses, and carved
  // oak chairs with green leather seats.
  // -------------------------------------------------------------------------
  function ballTable(cx, cz, seats = 6) {
    prop(() => {
      shape(G.cyl, M.velvetCrimsonDeep, cx, DECK_Y + 0.13, cz, 1.56, 0.26, 1.56);
      shape(G.cyl, M.clothIvory, cx, DECK_Y + 0.50, cz, 1.5, 0.52, 1.5);
      shape(G.cyl, M.clothIvory, cx, DECK_Y + 0.77, cz, 1.62, 0.05, 1.62);
      shape(G.ring, M.gilt, cx, DECK_Y + 0.72, cz, 1.60, 2.6, 1.60);
      shape(G.cyl, M.velvetCrimson, cx, DECK_Y + 0.80, cz, 1.02, 0.02, 1.02);
      // A three-branch silver candelabra, and a low bowl of roses at its foot.
      shape(G.cyl, M.silverPlate, cx, DECK_Y + 0.84, cz, 0.30, 0.06, 0.30);
      shape(G.cyl, M.silverPlate, cx, DECK_Y + 1.02, cz, 0.06, 0.36, 0.06);
      shape(G.cyl, M.silverPlate, cx, DECK_Y + 1.20, cz, 0.62, 0.04, 0.62);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const px = cx + Math.sin(a) * 0.28, pz = cz + Math.cos(a) * 0.28;
        shape(G.cyl, M.silverPlate, px, DECK_Y + 1.24, pz, 0.13, 0.06, 0.13);
        shape(G.cyl, M.candleWax, px, DECK_Y + 1.42, pz, 0.055, 0.32, 0.055);
        shape(G.cone, M.candleFlame, px, DECK_Y + 1.60, pz, 0.06, 0.15, 0.06);
      }
      shape(G.cyl, M.candleWax, cx, DECK_Y + 1.42, cz, 0.055, 0.32, 0.055);
      shape(G.cone, M.candleFlame, cx, DECK_Y + 1.60, cz, 0.06, 0.15, 0.06);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        shape(G.sphere, M.velvetCrimson, cx + Math.sin(a) * 0.22, DECK_Y + 0.90,
          cz + Math.cos(a) * 0.22, 0.13, 0.13, 0.13);
      }

      for (let i = 0; i < seats; i++) {
        const a = (i / seats) * Math.PI * 2;
        const x = cx + Math.sin(a) * 1.36, z = cz + Math.cos(a) * 1.36;
        // Carved oak chair: seat, four turned legs, a shaped back with a
        // pierced splat, and a green leather squab.
        box(M.oakDark, x, DECK_Y + 0.44, z, 0.52, 0.07, 0.52, -a);
        box(M.leatherGreen, x, DECK_Y + 0.49, z, 0.46, 0.05, 0.46, -a);
        for (let k = 0; k < 4; k++) {
          const b = (k / 4) * Math.PI * 2 + 0.7 - a;
          shape(G.cylBase, M.oakDark, x + Math.sin(b) * 0.20, DECK_Y, z + Math.cos(b) * 0.20,
            0.05, 0.44, 0.05);
        }
        const bx = x - Math.sin(a) * 0.24, bz = z - Math.cos(a) * 0.24;
        for (const w of [-0.21, 0.21])
          box(M.oakDark, bx + Math.cos(a) * w, DECK_Y + 0.78, bz - Math.sin(a) * w,
            0.07, 0.66, 0.07, -a);
        box(M.oakMid, bx, DECK_Y + 0.82, bz, 0.24, 0.52, 0.05, -a);
        box(M.oakDark, bx, DECK_Y + 1.10, bz, 0.52, 0.10, 0.08, -a);
        box(M.gilt, bx, DECK_Y + 1.16, bz, 0.52, 0.03, 0.09, -a);
        // The cover laid at each place: plate, side plate, glass, silver.
        const rx = cx + Math.sin(a) * 0.86, rz = cz + Math.cos(a) * 0.86;
        shape(G.cyl, M.linen, rx, DECK_Y + 0.82, rz, 0.26, 0.02, 0.26);
        shape(G.cyl, M.gilt, rx, DECK_Y + 0.83, rz, 0.27, 0.008, 0.27);
        shape(G.cyl, M.crystalGlass, rx - Math.sin(a) * 0.02 + Math.cos(a) * 0.20,
          DECK_Y + 0.90, rz - Math.cos(a) * 0.02 - Math.sin(a) * 0.20, 0.09, 0.20, 0.09);
        for (const w of [-0.19, 0.19])
          box(M.silverPlate, rx + Math.cos(a) * w, DECK_Y + 0.815, rz - Math.sin(a) * w,
            0.03, 0.01, 0.20, -a);
        shape(G.cyl, M.linen, rx + Math.cos(a) * 0.30, DECK_Y + 0.82,
          rz - Math.sin(a) * 0.30, 0.15, 0.02, 0.15);
      }
    });
  }
  for (const sx of [-1, 1])
    for (const tz of [z0 + 4.5, z0 + 11.5, z0 + 18.5, z0 + 25.5])
      ballTable(sx * TBL_X, tz);

  // -------------------------------------------------------------------------
  // Palms in brass jardinières, in the corners and either side of the stage —
  // the Edwardian answer to an empty corner, and what breaks the hard line
  // where two panelled walls meet.
  // -------------------------------------------------------------------------
  prop(() => {
    for (const [px, pz] of [
      [-11.6, z0 + 8.4], [11.6, z0 + 8.4],
      [-11.6, z0 + 30.5], [11.6, z0 + 30.5],
      [-6.6, SZ - 4.6], [6.6, SZ - 4.6],
    ]) {
      // The jardinière: a gilt-banded brass pot on a turned oak stand.
      shape(G.cylBase, M.oakDark, px, DECK_Y, pz, 0.62, 0.34, 0.62);
      shape(G.plantPot, M.brass, px, DECK_Y + 0.72, pz, 1.15, 0.78, 1.15);
      shape(G.ring, M.gilt, px, DECK_Y + 1.02, pz, 1.06, 2.0, 1.06);
      shape(G.ring, M.gilt, px, DECK_Y + 0.44, pz, 0.84, 2.0, 0.84);
      shape(G.cyl, M.potSoil, px, DECK_Y + 1.08, pz, 0.98, 0.06, 0.98);

      const trunkBase = DECK_Y + 1.06;
      for (let i = 0; i < 5; i++) {
        const tx = px + Math.sin(i * 0.8) * 0.03, tz = pz + Math.cos(i * 0.7) * 0.02;
        const radius = 0.19 - i * 0.012;
        shape(G.palmTrunk, M.palmTrunk, tx, trunkBase + i * 0.22, tz, radius, 0.24, radius);
      }
      const crownY = trunkBase + 5 * 0.22;
      shape(G.sphere, M.palmTrunk, px, crownY - 0.03, pz, 0.24, 0.18, 0.24);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (i % 2) * 0.13;
        shape(G.palmFrond, i % 3 ? M.palmLeaf : M.palmLeafLight,
          px, crownY + (i % 2) * 0.05, pz, 0.95, 0.95, 1.15 + (i % 4) * 0.09,
          { ry: a, rz: (i % 3 - 1) * 0.07 });
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        shape(G.palmFrond, M.palmLeafLight, px, crownY + 0.05, pz,
          0.66, 1.25, 0.76, { ry: a, rx: -0.4 });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// The aft GRAND STAIR — the only way between the promenade deck and the pool
// deck. White marble, flared at the foot and drawn in as it climbs, two
// flights and a half landing, bronze candelabra on the curtail newels; the
// design notes (and what was left out as unrealistic outdoors) are in
// cruiseGrandStair.js. The pool deck is cantilevered aft over its head on
// four columns, so the upper flight lands straight on the deck edge.
//
// Here only the invisible collision is emitted, from the same layout: the
// curved marble has no honest AABB, so the walkable treads are axis-aligned
// groundOnly slabs and the strings are solid prop boxes.
// ---------------------------------------------------------------------------
const AFT_STAIR = grandStairLayout({ deckY: DECK_Y, topY: POOL_Y, zTop: POOL_Z0 });
const STAIR_W = 2 * AFT_STAIR.upperHalf;   // clear width where it meets the deck rail
{
  const L = AFT_STAIR;
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  groundOnly(() => {
    for (let k = 1; k < L.N; k++) {
      const hw = treadHalf(L, k), top = DECK_Y + k * L.rise;
      // Each tread reaches back under the next so the flight is solid to the
      // ground probe rather than floating slabs.
      slab(hidden, -hw, hw, L.nosingZ(k), L.nosingZ(k + 1) + 0.06, DECK_Y - 0.02, top);
      const R = L.curtail[k];
      // The curtail curls round the newels, as their inscribed rectangles.
      if (R) for (const sx of [-1, 1])
        slab(hidden, sx * hw, sx * (hw + 0.8 * R), L.newelZ - 0.6 * R, L.newelZ + 0.6 * R,
          DECK_Y - 0.02, top);
    }
  });
  prop(() => {
    // Strings: solid to 1.05 m above the nosings, in 30 cm lengths that
    // follow the flare and the pitch.
    for (let z = L.newelZ; z < L.zTop - 0.01; z += 0.3) {
      const zm = Math.min(z + 0.15, L.zTop - 0.15);
      const yTop = L.pitchY(Math.min(z + 0.3, L.zTop)) + 1.05;
      for (const sx of [-1, 1])
        box(hidden, sx * (L.halfWidth(zm) + L.STRING_T / 2), (DECK_Y + yTop) / 2, zm,
          L.STRING_T, yTop - DECK_Y, 0.3);
    }
    for (const sx of [-1, 1])
      shape(G.cylBase, hidden, sx * L.newelX, DECK_Y, L.newelZ, 0.6, 2.4, 0.6);
  });
  world.add(buildGrandStair(L, { bulb: M.lidoBulb }));
}
{
  // The four columns carrying the cantilever.
  prop(() => {
    for (const cx of [-11, 11]) for (const cz of [-62.5, -65.5])
      shape(G.cylBase, M.white, cx, DECK_Y, cz, 0.55, POOL_Y - DECK_Y, 0.55);
  });
}

// ---------------------------------------------------------------------------
// The POOL DECK — the roof of the house, and the only open deck with anything
// on it. Laid out fore to aft: observation deck, pool bar, the pool itself,
// the funnel, and a sun deck at the stern.
// ---------------------------------------------------------------------------
const POOL_X0 = -6, POOL_X1 = 6, POOL_Z_A = -8, POOL_Z_B = 10;
const POOL_FLOOR = POOL_Y - 1.25;      // ≈ 1 m of water — a lido pool, not a tank
const POOL_WATER = POOL_Y - 0.28;
poolTileUniforms.uPoolWaterY.value = POOL_WATER;
const poolBarLights = [];
let poolBarSignMaterial = null;
const poolBarGarlandMaterials = [
  M.garlandRed, M.garlandGold, M.garlandGreen, M.garlandBlue, M.garlandPink,
];
// Outdoor RPM materials are prepared for a sunny beach and carry considerably
// more environment response than the player. Keep a separate registry for the
// four pool-deck visitors so night can trim them without dimming the indoor
// casino, ballroom or theatre crowds.
const poolDeckVisitorGroups = [];
function applyPoolDeckVisitorLighting(group, night) {
  for (const material of group.userData.poolDeckMaterials ?? []) {
    const base = material.userData.poolDeckBase;
    if (!base) continue;
    if (typeof material.envMapIntensity === 'number')
      material.envMapIntensity = base.envMapIntensity * (night ? 0.22 : 1);
    if (material.emissive && base.emissive)
      material.emissive.copy(base.emissive).multiplyScalar(night ? 0.10 : 1);
    if (typeof material.emissiveIntensity === 'number')
      material.emissiveIntensity = base.emissiveIntensity * (night ? 0.18 : 1);
  }
}
function registerPoolDeckVisitor(group) {
  const materials = new Set();
  group.traverse(object => {
    if (!object.isMesh && !object.isSkinnedMesh) return;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      if (!material || materials.has(material)) continue;
      materials.add(material);
      material.userData.poolDeckBase = {
        color: material.color?.clone() ?? null,
        emissive: material.emissive?.clone() ?? null,
        envMapIntensity: material.envMapIntensity ?? 1,
        emissiveIntensity: material.emissiveIntensity ?? 1,
      };
    }
  });
  group.userData.poolDeckMaterials = [...materials];
  poolDeckVisitorGroups.push(group);
  applyPoolDeckVisitorLighting(group, cruiseTime === 'night');
}
function syncPoolDeckVisitorLighting(night) {
  for (const group of poolDeckVisitorGroups)
    applyPoolDeckVisitorLighting(group, night);
}
{
  // The deck itself, laid AROUND the pool basin: four slabs, because a slab
  // with a hole in it is four slabs, and a single slab under the basin would
  // be a floor at deck level across the top of the water.
  // The slabs stop at the OUTER face of the 0.3 m basin walls. Run up to the
  // pool's edge, their inner faces were coplanar with the tiled walls over
  // the top 30 cm, and that band above the waterline flickered teak / tile.
  const W = 0.3;
  longSlab(M.teak, -POOL_X2, POOL_X0 - W, POOL_Z0, POOL_Z1, POOL_Y - 0.3, POOL_Y);
  longSlab(M.teak, POOL_X1 + W, POOL_X2, POOL_Z0, POOL_Z1, POOL_Y - 0.3, POOL_Y);
  longSlab(M.teak, POOL_X0 - W, POOL_X1 + W, POOL_Z0, POOL_Z_A - W, POOL_Y - 0.3, POOL_Y);
  longSlab(M.teak, POOL_X0 - W, POOL_X1 + W, POOL_Z_B + W, POOL_Z1, POOL_Y - 0.3, POOL_Y);
  // The aft wall is open across the walk-in steps: fill that gap at deck level.
  slab(M.teak, -2.2, 2.2, POOL_Z_A - W, POOL_Z_A, POOL_Y - 0.3, POOL_Y);

  // The basin: tiled floor, tiled sides, and a coping round the rim.
  slab(M.poolTile, POOL_X0, POOL_X1, POOL_Z_A, POOL_Z_B, POOL_FLOOR - 0.25, POOL_FLOOR);
  // Basin walls: port and starboard (full length), forward (full width),
  // and aft broken around the wide walk-in stairs (-2.2 to 2.2)
  for (const sx of [[POOL_X0 - 0.3, POOL_X0], [POOL_X1, POOL_X1 + 0.3]])
    slab(M.poolTile, sx[0], sx[1], POOL_Z_A, POOL_Z_B, POOL_FLOOR, POOL_Y);
  slab(M.poolTile, POOL_X0 - 0.3, POOL_X1 + 0.3, POOL_Z_B, POOL_Z_B + 0.3, POOL_FLOOR, POOL_Y);
  slab(M.poolTile, POOL_X0 - 0.3, -2.2, POOL_Z_A - 0.3, POOL_Z_A, POOL_FLOOR, POOL_Y);
  slab(M.poolTile, 2.2, POOL_X1 + 0.3, POOL_Z_A - 0.3, POOL_Z_A, POOL_FLOOR, POOL_Y);

  // Coping around the rim — broken across the stairs so the entrance is clear
  prop(() => {
    for (const sx of [POOL_X0 - 0.15, POOL_X1 + 0.15])
      box(M.poolCoping, sx, POOL_Y + 0.04, (POOL_Z_A + POOL_Z_B) / 2,
        0.6, 0.08, POOL_Z_B - POOL_Z_A + 1.2);
    box(M.poolCoping, 0, POOL_Y + 0.04, POOL_Z_B + 0.15, POOL_X1 - POOL_X0 + 1.2, 0.08, 0.6);
    const aftLeftW = -2.2 - (POOL_X0 - 0.45);
    box(M.poolCoping, (POOL_X0 - 0.45 + -2.2) / 2, POOL_Y + 0.04, POOL_Z_A - 0.15, aftLeftW, 0.08, 0.6);
    const aftRightW = (POOL_X1 + 0.45) - 2.2;
    box(M.poolCoping, (2.2 + POOL_X1 + 0.45) / 2, POOL_Y + 0.04, POOL_Z_A - 0.15, aftRightW, 0.08, 0.6);

    // Underwater pool lighting fixtures on port and starboard basin walls
    for (const sx of [POOL_X0, POOL_X1]) {
      const signX = sx < 0 ? 1 : -1;
      for (const pz of [-2.5, 3.5]) {
        shape(G.cyl, M.steel, sx + signX * 0.015, POOL_WATER - 0.42, pz,
          0.30, 0.03, 0.30, { rz: Math.PI / 2 });
        shape(G.cyl, M.poolLight, sx + signX * 0.035, POOL_WATER - 0.42, pz,
          0.22, 0.025, 0.22, { rz: Math.PI / 2 });
      }
    }
  });

  // Steps down into the pool: 5 progressive 0.25 m steps (< 0.3 m ground-snap limit)
  // allowing the player to walk smoothly down into the water and right back up.
  const STEPS_COUNT = 5;
  const poolStepRise = (POOL_Y - POOL_FLOOR) / STEPS_COUNT;
  const poolStepRun = 0.45;
  for (let i = 0; i < STEPS_COUNT; i++) {
    const zEnd = POOL_Z_A + (STEPS_COUNT - i) * poolStepRun;
    const top = POOL_FLOOR + (i + 1) * poolStepRise;
    slab(M.poolTile, -2.2, 2.2, POOL_Z_A, zEnd, POOL_FLOOR, top);
  }

  // Stainless steel pool handrails flanking the stairs on both sides
  prop(() => {
    const postTopY = POOL_Y + 0.90;
    const postBotY = POOL_Y + 0.25;
    const zTop = POOL_Z_A - 0.15;
    const zBot = POOL_Z_A + 2.0;
    const dz = zBot - zTop;
    const dy = postBotY - postTopY;
    const railL = Math.hypot(dz, dy);
    const railRx = Math.atan2(-dz, -dy);
    const zMid = (zTop + zBot) / 2;
    const yMid = (postTopY + postBotY) / 2;

    for (const sx of [-2.35, 2.35]) {
      // Upper stanchion (on deck coping edge)
      shape(G.cyl, M.steel, sx, POOL_Y + 0.015, zTop, 0.15, 0.03, 0.15);
      shape(G.cylBase, M.steel, sx, POOL_Y, zTop, 0.07, 0.90, 0.07);
      shape(G.sphere, M.steel, sx, postTopY, zTop, 0.08, 0.08, 0.08);

      // Lower stanchion (anchored on step 4 in the pool)
      const stepY = POOL_FLOOR + poolStepRise;
      const lowerH = postBotY - stepY;
      shape(G.cyl, M.steel, sx, stepY + 0.015, zBot, 0.15, 0.03, 0.15);
      shape(G.cylBase, M.steel, sx, stepY, zBot, 0.07, lowerH, 0.07);
      shape(G.sphere, M.steel, sx, postBotY, zBot, 0.08, 0.08, 0.08);

      // Sloped handrail & mid-rail
      shape(G.cyl, M.steel, sx, yMid, zMid, 0.07, railL, 0.07, { rx: railRx });
      shape(G.cyl, M.steel, sx, yMid - 0.32, zMid, 0.05, railL, 0.05, { rx: railRx });
    }
  });

  // Loungers, in ranks down both sides of the pool. Every one is a prop: a
  // rank of them at deck level would carpet the pool deck in false floor.
  function lounger(cx, cz, ry, hasTowel) {
    atY(0, cx, cz, ry, () => prop(() => {
      // An anodised-aluminium perimeter frame with cross rails and four feet.
      // Using M.white here used to put the hull's concrete normal map on it.
      // Head end at -z.
      const RAIL = POOL_Y + 0.3975;              // top of the side rails
      for (const dx of [-0.32, 0.32]) {
        for (const z of [-0.70, 0.70]) {
          shape(G.cylBase, M.poolFrame, dx, POOL_Y, z, 0.045, 0.34, 0.045);
          shape(G.cyl, M.poolFrame, dx, POOL_Y + 0.025, z, 0.085, 0.035, 0.085);
        }
        box(M.poolFrame, dx, POOL_Y + 0.36, 0, 0.055, 0.075, 1.92);
      }
      for (const z of [-0.82, 0, 0.82])
        box(M.poolFrame, 0, POOL_Y + 0.36, z, 0.72, 0.06, 0.055);

      // One thin mattress for seat and legs, and a backrest raised 40° from
      // a hinge at z = -0.25. Three 22 cm blocks laid flat read as a sofa.
      shape(poolLoungerMattress, M.poolCushion, 0, RAIL + 0.0375, 0.34, 1, 1, 1);
      const TILT = 0.70, HINGE = -0.25;
      const up = Math.sin(TILT), back = Math.cos(TILT);
      // A point `along` the backrest from the hinge, `off` above its face.
      const onBack = (along, off) => [
        RAIL + along * up + off * back, HINGE - along * back + off * up];
      const [by, bz] = onBack(0.33, 0.0375);
      shape(poolLoungerBackPad, M.poolCushion, 0, by, bz, 1, 1, 1, { rx: TILT });
      // Two struts from the rails up to the underside of the backrest.
      const strutZ = -0.70;
      const strutTop = RAIL + (HINGE - strutZ) * Math.tan(TILT);
      for (const dx of [-0.26, 0.26])
        box(M.poolFrame, dx, (RAIL + strutTop) / 2, strutZ, 0.03, strutTop - RAIL, 0.03);

      // Ivory terry pillow at the top of the backrest.
      const [py, pz] = onBack(0.50, 0.075 + 0.04);
      shape(poolLoungerPillow, M.poolTowel, 0, py, pz, 1, 1, 1, { rx: TILT });

      // Some loungers are prepared with a folded towel at the foot. Twin teal
      // bands give it a ship-lido identity.
      if (hasTowel) {
        const top = RAIL + 0.075;
        shape(poolLoungerTowel, M.poolTowel, 0, top + 0.015, 0.62, 1, 1, 1);
        for (const z of [0.55, 0.59])
          box(M.poolCushion, 0, top + 0.031, z, 0.54, 0.004, 0.018);
      }
    }));
  }
  for (let i = 0; i < 7; i++) {
    lounger(-8.6, -7 + i * 2.6, Math.PI / 2, i % 3 === 0);
    lounger(8.6, -7 + i * 2.6, -Math.PI / 2, i % 3 === 1);
  }
  // Parasols between every second pair.
  prop(() => {
    for (const sx of [-11.4, 11.4]) for (let i = 0; i < 4; i++) {
      const z = -6 + i * 4.4;
      shape(G.cyl, M.steel, sx, POOL_Y + 0.06, z, 0.5, 0.12, 0.5);
      shape(G.cylBase, M.steel, sx, POOL_Y, z, 0.07, 2.5, 0.07);
      // The curved canopy grows up from its bound rim. Its radial rings bend
      // the underside continuously from the crown down to the outer edge.
      shape(G.parasolCanopy, i % 2 ? M.parasolRed : M.parasolNavy, sx, POOL_Y + 1.92, z,
        3.2, 0.66, 3.2);
    }
  });

  // Pool bar, forward of the pool, under a proper little lido pavilion. The
  // old single cream cone caught the night fill as one bright, featureless
  // halo. This roof has a shallow enamelled cap, a separate matte soffit,
  // visible beams and a dark fascia, so its construction still reads at night.
  {
    const bz = 20;
    // Proper glass bottles for the small lido back bar. They use the same
    // profiled geometry, liquid, printed labels and neck foils as the grand
    // casino bar, but are scaled up slightly so their details survive outdoors.
    const LIDO_BOTTLES = [
      { geo: G.bottleWhisky, glass: M.glassAmberDark, liq: M.liqWhisky,
        label: M.labelScotch, foil: M.foilBlack, d: 0.135, h: 0.40, fill: 0.62, neckD: 0.37 },
      { geo: G.bottleWhisky, glass: M.glassFlint, liq: M.liqRum,
        label: M.labelBourbon, foil: M.foilGold, d: 0.132, h: 0.39, fill: 0.58, neckD: 0.37 },
      { geo: G.bottleDecanter, glass: M.glassFlint, liq: M.liqCognac,
        label: M.labelCognac, foil: M.cork, d: 0.150, h: 0.36, fill: 0.52, neckD: 0.40 },
      { geo: G.bottleVodka, glass: M.glassFlint, liq: M.liqClear,
        label: M.labelVodka, foil: M.foilSilver, d: 0.120, h: 0.43, fill: 0.66, neckD: 0.44 },
      { geo: G.bottleVodka, glass: M.glassBottleGreen, liq: M.liqGin,
        label: M.labelGin, foil: M.foilGold, d: 0.125, h: 0.42, fill: 0.64, neckD: 0.44 },
      { geo: G.bottleWine, glass: M.glassBottleGreen, liq: M.liqRedWine,
        label: M.labelWine, foil: M.foilBurgundy, d: 0.118, h: 0.44, fill: 0.60, neckD: 0.39 },
      { geo: G.bottleChampagne, glass: M.glassDeadLeaf, liq: M.liqChampagne,
        label: M.labelChampagne, foil: M.foilGold, d: 0.138, h: 0.45, fill: 0.56, neckD: 0.48 },
      { geo: G.bottleLiqueur, glass: M.glassCobalt, liq: M.liqCuracao,
        label: M.labelLiqueur, foil: M.foilSilver, d: 0.130, h: 0.37, fill: 0.62, neckD: 0.38 },
    ];
    function lidoBottle(b, x, y, z, ry) {
      const { d, h } = b;
      shape(G.cylBase, b.liq, x, y + h * 0.02, z, d * 0.86, h * b.fill, d * 0.86);
      shape(b.geo, b.glass, x, y, z, d, h, d, { ry });
      shape(G.labelBand, b.label, x, y + h * 0.15, z,
        d * 1.035, h * 0.29, d * 1.035, { ry });
      shape(G.capBand, b.foil, x, y + h * 0.84, z,
        d * b.neckD, h * 0.18, d * b.neckD, { ry });

      // Two soft, offset highlights imitate the long reflection of the four
      // pendant lamps: a body streak plus a shorter shoulder catch.
      shape(G.sphere, M.bottleGlint, x - d * 0.22, y + h * 0.50, z - d * 0.48,
        d * 0.12, h * 0.50, d * 0.045);
      shape(G.sphere, M.bottleGlint, x - d * 0.15, y + h * 0.78, z - d * 0.42,
        d * 0.16, h * 0.16, d * 0.04);
    }

    // A quadratic cable gives the garland a real catenary-like sag. Its
    // midpoint falls over the bottle shelf while the ends climb to the frame.
    const garlandCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-2.28, 0, 0),
      new THREE.Vector3(0, -1.12, 0),
      new THREE.Vector3(2.28, 0, 0),
    );
    const garlandCable = withUV2(new THREE.TubeGeometry(garlandCurve, 40, 0.018, 6, false));

    prop(() => {
      // Open serving counter. The former full ellipse was a solid 8 x 5 m
      // table: its collision box filled the bartender's workspace and its ends
      // nearly touched the roof posts. Three shallow sections retain a gently
      // faceted bow while leaving both sides open for a real route behind it.
      const counterZ = bz - 2.20;
      box(M.midWood, 0, POOL_Y + 0.55, counterZ, 4.60, 1.10, 0.72);
      box(M.teak, 0, POOL_Y + 1.15, counterZ, 4.82, 0.10, 0.92);
      for (const side of [-1, 1]) {
        const wingX = side * 2.84;
        const wingZ = bz - 2.05;
        const wingRy = -side * 0.18;
        box(M.midWood, wingX, POOL_Y + 0.55, wingZ, 1.34, 1.10, 0.72, wingRy);
        box(M.teak, wingX, POOL_Y + 1.15, wingZ, 1.50, 0.10, 0.92, wingRy);
      }

      // A brass rail and dark inset make the new front read as one counter,
      // without adding another collision volume across either entrance.
      box(M.brass, 0, POOL_Y + 0.93, counterZ - 0.375, 4.35, 0.035, 0.035);
      box(M.lidoFascia, 0, POOL_Y + 0.50, counterZ - 0.37, 4.05, 0.50, 0.035);
      box(M.midWood, 0, POOL_Y + 1.2, bz + 2.0, 5.0, 2.4, 0.4);

      // Recessed bottle niche, glass shelf and brass nosing. The old bottles
      // floated as coloured cylinders against bare timber; this reads as a
      // built buffet even before its decorative lighting comes on.
      box(M.artDecoEbony, 0, POOL_Y + 1.72, bz + 1.785, 4.76, 0.96, 0.035);
      box(M.crystalGlass, 0, POOL_Y + 1.43, bz + 1.66, 4.72, 0.045, 0.42);
      box(M.brass, 0, POOL_Y + 1.455, bz + 1.45, 4.82, 0.045, 0.055);
      for (const x of [-2.39, 2.39])
        box(M.brass, x, POOL_Y + 1.72, bz + 1.755, 0.045, 1.00, 0.055);

      for (let i = 0; i < 18; i++) {
        const x = -2.18 + i * (4.36 / 17);
        const wobble = Math.sin((i + 1) * 17.43) * 0.16;
        lidoBottle(LIDO_BOTTLES[i % LIDO_BOTTLES.length], x,
          POOL_Y + 1.46, bz + 1.65 + Math.cos(i * 2.17) * 0.018, wobble);
      }

      // Multicolour bulbs follow the same descending arc as the black cable.
      // Keep the lowest bulbs just above the bottle tops so the garland stays
      // visible without obscuring or intercepting attempts to pick them up.
      const garlandY = POOL_Y + 2.82;
      const garlandZ = bz + 1.46;
      shape(garlandCable, M.garlandWire, 0, garlandY, garlandZ, 1, 1, 1);
      for (let i = 0; i < 15; i++) {
        const t = i / 14;
        const x = -2.28 + 4.56 * t;
        const y = garlandY - 2.24 * t * (1 - t);
        const bulbMat = poolBarGarlandMaterials[i % poolBarGarlandMaterials.length];
        shape(G.cyl, M.brass, x, y - 0.035, garlandZ - 0.008, 0.065, 0.075, 0.065);
        shape(G.sphere, bulbMat, x, y - 0.105, garlandZ - 0.015, 0.115, 0.145, 0.105);
      }

      // Five stools along the guest side. Keeping the end bays empty makes
      // the two ~1.5 m access passages immediately legible and comfortably
      // wider than the player's 84 cm capsule.
      for (const x of [-2.8, -1.4, 0, 1.4, 2.8]) {
        const z = bz - 2.98 + Math.abs(x) * 0.075;
        shape(G.cylBase, M.steel, x, POOL_Y, z, 0.10, 0.76, 0.10);
        shape(G.cyl, M.towel, x, POOL_Y + 0.8, z, 0.46, 0.14, 0.46);
      }

      // Four varnished posts with proper feet and brass capitals. Their dark
      // finish frames the bar instead of disappearing into the orange wash.
      for (const [px, pz] of [[-5.15, bz - 3.4], [5.15, bz - 3.4], [-5.15, bz + 2.6], [5.15, bz + 2.6]]) {
        shape(G.cyl, M.brass, px, POOL_Y + 0.035, pz, 0.34, 0.07, 0.34);
        shape(G.cylBase, M.artDecoEbony, px, POOL_Y + 0.05, pz, 0.18, 2.95, 0.18);
        shape(G.cyl, M.brass, px, POOL_Y + 2.94, pz, 0.28, 0.10, 0.28);
      }

      const roofZ = bz - 0.4;
      // A flat under-deck masks the closed base of the cone and gives the
      // pendant fittings a believable ceiling to hang from.
      box(M.lidoSoffit, 0, POOL_Y + 3.07, roofZ, 11.45, 0.16, 7.20);
      for (const x of [-4.3, -2.15, 0, 2.15, 4.3])
        box(M.midWood, x, POOL_Y + 2.965, roofZ, 0.085, 0.06, 6.88);

      // Low hipped roof, navy fascia and a narrow brass drip edge. Layering
      // these parts removes the paper-thin silhouette of the former canopy.
      shape(G.canopy, M.lidoRoof, 0, POOL_Y + 3.15, roofZ, 12.20, 0.92, 8.05);
      for (const z of [roofZ - 3.98, roofZ + 3.98]) {
        box(M.lidoFascia, 0, POOL_Y + 3.07, z, 12.28, 0.25, 0.18);
        box(M.brass, 0, POOL_Y + 2.93, z, 12.34, 0.035, 0.06);
      }
      for (const x of [-6.05, 6.05]) {
        box(M.lidoFascia, x, POOL_Y + 3.07, roofZ, 0.18, 0.25, 8.00);
        box(M.brass, x, POOL_Y + 2.93, roofZ, 0.06, 0.035, 8.04);
      }
      // A small finial gives the otherwise shallow roof a crisp centre point.
      shape(G.cylBase, M.brass, 0, POOL_Y + 4.04, roofZ, 0.09, 0.28, 0.09);
      shape(G.sphere, M.brass, 0, POOL_Y + 4.34, roofZ, 0.18, 0.18, 0.18);

      // Four real pendant fixtures across the serving face: ceiling rose,
      // brass stem, enamel shade, bright bulb and lower rim. The bulb is the
      // visible source, while a narrow spotlight below it paints separate
      // pools on the counter instead of relighting the entire roof.
      for (const x of [-3.3, -1.1, 1.1, 3.3]) {
        const lz = bz - 1.82;
        shape(G.cyl, M.brass, x, POOL_Y + 2.96, lz, 0.24, 0.08, 0.24);
        shape(G.cyl, M.brass, x, POOL_Y + 2.76, lz, 0.055, 0.36, 0.055);
        shape(G.canopy, M.lidoShade, x, POOL_Y + 2.46, lz, 0.76, 0.27, 0.76);
        shape(G.torus, M.brass, x, POOL_Y + 2.47, lz, 0.79, 0.79, 0.79);
        shape(G.sphere, M.lidoBulb, x, POOL_Y + 2.39, lz, 0.24, 0.28, 0.24);
      }
    });

    poolBarSignMaterial = canvasMat(512, 128, (g, W, H) => {
      g.fillStyle = '#0d3550';
      g.fillRect(0, 0, W, H);
      paintText(g, 'LIDO BAR', W / 2, H / 2, 64, '#ffd98a');
    }, { emissive: 0xffffff, emissiveIntensity: 0.18 });
    prop(() => {
      box(M.brass, 0, POOL_Y + 2.67, bz + 1.765, 5.02, 0.98, 0.09);
      box(M.lidoFascia, 0, POOL_Y + 2.67, bz + 1.82, 4.86, 0.82, 0.035);
      shape(G.card, poolBarSignMaterial, 0, POOL_Y + 2.67, bz + 1.845, 4.62, 0.64, 1);
    });

    for (const x of [-3.3, -1.1, 1.1, 3.3]) {
      const spot = new THREE.SpotLight(0xffbf72, 0, 6.2, 0.52, 0.72, 1.8);
      spot.position.set(x, POOL_Y + 2.38, bz - 1.82);
      spot.target.position.set(x, POOL_Y + 1.08, bz - 2.08);
      spot.userData.base = 20;
      spot.castShadow = false;
      scene.add(spot, spot.target);
      poolBarLights.push(spot);
    }
  }

  // The funnel, aft of the pool: navy with the line's gold band and a black
  // top. It rakes aft, which is most of what makes a funnel look fast.
  {
    const fz = -30;
    shape(G.funnel, M.funnelNavy, 0, POOL_Y + 5.5, fz, 11.0, 11.0, 7.0, { rx: -0.10 });
    shape(G.funnel, M.velvetGold, 0, POOL_Y + 9.6, fz + 0.45, 11.3, 1.7, 7.2, { rx: -0.10 });
    shape(G.funnel, M.black, 0, POOL_Y + 11.0, fz + 0.6, 11.0, 1.2, 7.0, { rx: -0.10 });
    shape(G.cyl, M.black, 0, POOL_Y + 11.5, fz + 0.65, 9.6, 0.3, 6.0, { rx: -0.10 });
    prop(() => {
      // Whistle, and a low steel casing coaming where the funnel meets the
      // deck. The coaming SITS on the deck and hugs the funnel's footprint
      // (the rake carries the base ≈0.55 m forward of fz): it was once a
      // slab floating 32 cm up, wider than the funnel, railed on two sides
      // only — a platform nobody could climb onto, guarded on half its edge.
      for (const dx of [-1.2, 1.2])
        shape(G.cyl, M.brass, dx, POOL_Y + 10.4, fz - 3.0, 0.5, 1.3, 0.5);
      box(M.steel, 0, POOL_Y + 0.12, fz + 0.55, 11.6, 0.24, 7.6);
    });
  }

  // Sun deck aft of the funnel, and the observation deck forward.
  for (let i = 0; i < 6; i++) {
    lounger(-9.5 + (i % 3) * 3.2, -46 - Math.floor(i / 3) * 2.8, 0, i % 2 === 0);
    lounger(4.5 + (i % 3) * 3.2, -46 - Math.floor(i / 3) * 2.8, 0, i % 2 === 1);
  }
  // A shuffleboard court painted on the sun deck. Paint, so it is emitted as
  // floor rather than as a prop — see the atrium's compass rose. Like that
  // rose it is sunk 5 mm INTO the deck rather than floated above it: paint
  // laid flat on a floor wants to overlap the floor, never to hover over it
  // with a hairline of air between.
  for (let i = 0; i < 6; i++)
    box(M.linen, 0, POOL_Y + 0.005, -54 + i * 1.6, 3.2, 0.02, 0.08);
  box(M.hullBoot, 0, POOL_Y + 0.005, -55.6, 3.2, 0.02, 0.1);
  prop(() => {
    // Benches and telescopes on the observation deck.
    for (const bx of [-9, 0, 9]) {
      box(M.teak, bx, POOL_Y + 0.44, 46, 2.4, 0.09, 0.55);
      for (const dx of [-1.0, 1.0]) box(M.steel, bx + dx, POOL_Y + 0.22, 46, 0.1, 0.44, 0.5);
      box(M.teak, bx, POOL_Y + 0.75, 46.3, 2.4, 0.55, 0.09);
    }
    for (const tx of [-6, 6]) {
      shape(G.cylBase, M.steel, tx, POOL_Y, 56, 0.12, 1.3, 0.12);
      shape(G.cyl, M.black, tx, POOL_Y + 1.45, 56, 0.22, 0.9, 0.22, { rx: 1.1 });
    }
  });

  // Railings all round the pool deck. The aft run is BROKEN over the head of
  // the stair: run through, it was a fence across the top step and the pool
  // deck could not be reached at all.
  railRun(-POOL_X2, POOL_X2, POOL_Z1, POOL_Z1, POOL_Y);
  railRun(-POOL_X2, -STAIR_W / 2 - 0.3, POOL_Z0, POOL_Z0, POOL_Y);
  railRun(STAIR_W / 2 + 0.3, POOL_X2, POOL_Z0, POOL_Z0, POOL_Y);
  railRun(-POOL_X2, -POOL_X2, POOL_Z0, POOL_Z1, POOL_Y);
  railRun(POOL_X2, POOL_X2, POOL_Z0, POOL_Z1, POOL_Y);

  prop(() => {
    for (const sx of [-1, 1])
      for (let i = 0; i < 26; i++) {
        const z = -10 + i * 1.4;
        shape(G.sphere, M.lamp, sx * (5.5 + Math.sin(i * 0.7) * 0.5),
          POOL_Y + 3.4 + Math.sin(i * 0.5) * 0.2, z, 0.13, 0.13, 0.13);
      }
    // The masts the lights are strung from.
    for (const [mx, mz] of [[-6, -11], [6, -11], [-6, 25], [6, 25]])
      shape(G.cylBase, M.steel, mx, POOL_Y, mz, 0.11, 3.6, 0.11);
  });
}

// Bridge, forward on the pool deck: the one part of the ship the player can
// see into but not enter, which is exactly its status in life.
{
  const bz = SUP_Z1 - 4;
  slab(M.white, -12, 12, bz - 4, bz + 4, POOL_Y, POOL_Y + 3.4);
  prop(() => {
    box(M.glass, 0, POOL_Y + 2.4, bz - 4.1, 22.4, 1.5, 0.2);
    for (const sx of [-1, 1]) box(M.glass, sx * 12.1, POOL_Y + 2.4, bz, 0.2, 1.5, 7.4);
    // Bridge wings, out over the ship's side.
    for (const sx of [-1, 1]) box(M.white, sx * 14, POOL_Y + 0.2, bz, 4.4, 0.4, 3.4);
  });
  for (const sx of [-1, 1]) railRun(sx * 12, sx * 16, bz - 1.7, bz - 1.7, POOL_Y + 0.4, 1.0);
  // The mast, over the bridge.
  prop(() => {
    shape(G.cylBase, M.white, 0, POOL_Y + 3.4, bz, 0.4, 9.0, 0.4);
    box(M.white, 0, POOL_Y + 8.6, bz, 5.4, 0.16, 0.16);
    shape(G.sphere, M.lamp, 0, POOL_Y + 12.6, bz, 0.3, 0.3, 0.3);
  });
}

// Lifeboats, in davits along both sides. They are the single most recognisable
// thing on a liner's profile, so each one gets enough construction detail to
// read as safety equipment rather than an orange hanging prop: a tapered
// capsule hull, a raised enclosed cabin, a dark window band, white markings,
// a life ring, a navigation lamp and a proper cradle suspended from angled
// davits. They sit outboard of the promenade rail and above head height, so
// they frame the walk instead of blocking it with a low orange ceiling.
prop(() => {
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -44 + i * 18;
      const x = sx * (SUP_X2 + 3.35);
      const y = DECK_Y + 4.72;

      // Hull and low rounded cabin. The cabin is offset upward so the lower
      // orange shoulder remains visible from the promenade and from the sea.
      shape(G.lifeboat, M.boatOrange, x, y, z, 1.82, 0.86, 2.48);
      shape(G.lifeboatCabin, M.boatOrangeLight, x, y + 0.34, z, 1.48, 0.36, 1.58);

      // Three side windows with narrow orange mullions between them. A small
      // forward pane makes the bow readable when looking down the deck.
      for (const wx of [-0.78, 0, 0.78]) {
        for (const side of [-1, 1])
          box(M.boatWindow, x + side * 0.79, y + 0.36, z + wx,
            0.045, 0.19, 0.48);
      }
      box(M.boatWindow, x, y + 0.38, z + 1.28, 0.82, 0.19, 0.05);

      // SOLAS-style banding and roof marker. The side bands are kept clear of
      // the rounded ends so the hull still tapers naturally at bow and stern.
      for (const side of [-1, 1])
        box(M.white, x + side * 0.86, y - 0.02, z, 0.055, 0.11, 2.05);
      box(M.white, x, y + 0.72, z, 0.20, 0.055, 2.55);
      box(M.boatRubber, x, y - 0.36, z - 1.18, 0.55, 0.15, 0.28);

      // A highly visible life ring and the small roof beacon give the craft
      // scale and make the safety function obvious from the player camera.
      for (const side of [-1, 1]) {
        shape(G.torus, M.white, x + side * 0.94, y + 0.03, z - 0.28,
          0.25, 0.25, 0.25, { rz: side * Math.PI / 2 });
        shape(G.cyl, M.boatOrange, x + side * 0.94, y + 0.03, z - 0.28,
          0.12, 0.07, 0.12, { rz: side * Math.PI / 2 });
      }
      shape(G.sphere, M.warmLampBright, x, y + 0.83, z + 0.15, 0.10, 0.10, 0.10);

      // Steel cradle under the hull, plus an L-shaped davit bracket from the
      // house side: a short post at the roofline, then a level arm out to
      // the boat. Square, not a diagonal boom, so it reads as a fitting
      // bolted to the ship rather than a stray pole. The rope hangs from
      // the outboard end and stays visually separate from the boat body.
      for (const dz of [-1.65, 1.65]) {
        box(M.steel, x, y - 0.47, z + dz, 1.35, 0.12, 0.12);
        box(M.steel, x, y - 0.26, z + dz, 0.12, 0.38, 0.12);
        const baseX = sx * (SUP_X2 + 0.35);
        const topX = x;
        const armY = y + 0.92;
        shape(G.cylBase, M.steel, baseX, CEIL_Y - 0.3, z + dz,
          0.10, armY - (CEIL_Y - 0.3), 0.10);
        box(M.steel, (baseX + topX) / 2, armY, z + dz, Math.abs(topX - baseX), 0.12, 0.12);
        shape(G.cyl, M.boatRope, topX, y + 0.31, z + dz,
          0.025, 1.18, 0.025);
      }
      // Small mounting shoes visually anchor the pod to the ship instead of
      // leaving it floating in front of the superstructure.
      for (const side of [-1, 1]) {
        box(M.steel, x + side * 0.66, y - 0.54, z - 1.15, 0.16, 0.14, 0.42);
        box(M.steel, x + side * 0.66, y - 0.54, z + 1.15, 0.16, 0.14, 0.42);
      }
    }
  }
});

// Deck furniture on the promenade: benches against the house, with the
// backrests inboard so passengers sit facing the hull and the sea.
prop(() => {
  for (const sx of [-1, 1])
    for (let z = -50; z < 55; z += 13) {
      if (Math.abs(z + 8) < 6) continue;               // keep the doorways clear
      const cx = sx * (SUP_X2 + 1.1);
      for (let i = 0; i < 5; i++)
        shape(benchSeatSlat, M.benchWood, cx + sx * (i - 2) * 0.108,
          DECK_Y + 0.46, z, 1, 1, 1);
      for (let i = 0; i < 4; i++)
        shape(benchBackSlat, M.benchWood, cx - sx * (0.27 + i * 0.022),
          DECK_Y + 0.59 + i * 0.115, z, 1, 1, 1, { rz: sx * 0.18 });
      for (const dz of [-0.87, 0.87]) {
        box(M.benchMetal, cx, DECK_Y + 0.40, z + dz, 0.53, 0.055, 0.065);
        for (const dx of [-0.21, 0.21]) {
          box(M.benchMetal, cx + sx * dx, DECK_Y + 0.20, z + dz, 0.055, 0.40, 0.065);
          box(M.benchMetal, cx + sx * dx, DECK_Y + 0.018, z + dz, 0.12, 0.035, 0.13);
        }
        shape(G.box, M.benchMetal, cx - sx * 0.32, DECK_Y + 0.70, z + dz,
          0.045, 0.58, 0.055, { rz: sx * 0.18 });
        box(M.benchMetal, cx + sx * 0.16, DECK_Y + 0.57, z + dz, 0.04, 0.24, 0.04);
        shape(benchArm, M.benchWood, cx - sx * 0.025, DECK_Y + 0.71, z + dz, 1, 1, 1);
      }
    }
});
{
  // Gangway signs at the starboard atrium door.
  //
  // A 4.2 m banner across the 2.4 m opening was cut by the lintel ("CO"/"UM").
  // Splitting the two words onto the side windows then reversed the phrase
  // from the lobby (turning 180° swaps left and right). Negative scale on a
  // FrontSide plane reversed the winding, so the face was culled and ATRIUM
  // vanished. Each plaque now carries the FULL phrase, positive scale, one
  // FrontSide card per face.
  const signY = DECK_Y + 3.1;
  const doorZ = -8 + DOOR_W / 2;
  const mk = (W, H, lines, px) => canvasMat(W, H, (g, w, h) => {
    g.fillStyle = '#12314f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8c063';
    g.lineWidth = Math.max(6, h * 0.04);
    g.strokeRect(10, 10, w - 20, h - 20);
    for (let i = 0; i < lines.length; i++)
      paintText(g, lines[i], w / 2, h * (i + 1) / (lines.length + 1), px, '#e8c063');
  }, { emissive: 0xffffff, emissiveIntensity: 0.3, side: THREE.FrontSide });
  const lineMat = mk(768, 128, ['COUPÉE · ATRIUM'], 48);
  const stackMat = mk(512, 256, ['COUPÉE', 'ATRIUM'], 64);
  const put = (mat, x, z, w, h, ry) =>
    shape(G.card, mat, x, signY, z, w, h, 1, { ry });
  prop(() => {
    // Lintel — stacked, so the order is the same from promenade and lobby.
    put(stackMat, SUP_X2 + 0.20, doorZ, DOOR_W - 0.25, 0.88, Math.PI / 2);
    put(stackMat, SUP_X2 - 0.20, doorZ, DOOR_W - 0.25, 0.88, -Math.PI / 2);
    // Each window pane beside the door: the whole phrase, not one word.
    for (const z of [-10.0, -4.0]) {
      put(lineMat, SUP_X2 + 0.20, z, 2.15, 0.72, Math.PI / 2);
      put(lineMat, SUP_X2 - 0.20, z, 2.15, 0.72, -Math.PI / 2);
    }
  });
}

// ---------------------------------------------------------------------------
// The flight down to the arts, and there is only one of it.
//
// It leaves the atrium's forward starboard quarter, passes through 55 cm of
// deck, and then descends in the open, inside the Monet hall, to the arts
// floor 6.1 m below. Nothing fades and nothing is teleported: the room is
// under your feet from the third tread. The treads are emitted groundOnly so
// they carry the player without shoving her capsule, exactly as the cabin
// flight's are, and the boom ignores them for the same reason.
// ---------------------------------------------------------------------------
const artsStairLights = [];
{
  const s = ARTS_STAIR;
  const rise = (DECK_Y - ARTS_Y) / s.steps;
  const tread = (s.zTop - s.zBot) / s.steps;        // measured AFT, so > 0
  groundOnly(() => {
    for (let i = 0; i < s.steps; i++) {
      const z = s.zTop - i * tread;                 // leading edge of tread i
      const top = DECK_Y - i * rise;
      slab(M.parquet, s.x0, s.x1, z - tread - 0.015, z, ARTS_Y - 0.1, top);
      slab(M.brass, s.x0, s.x1, z - tread, z - tread + 0.035, top, top + 0.012);
    }
  });
  // The well's cheeks, through the deck only: below the teak the flight is in
  // the gallery, and a shaft wall there would be a wall across the room.
  for (const x of [ARTS_WALL_X0, ARTS_WALL_X1])
    wallWithHoles(M.cream, 'z', x, WALL_T, ARTS_OPENING.z0, s.zTop + 0.5,
      ARTS_C, DECK_Y - 0.22, []);
  wallWithHoles(M.cream, 'x', ARTS_OPENING.z0, WALL_T, ARTS_WALL_X0, ARTS_WALL_X1,
    ARTS_C, DECK_Y - 0.22, []);
  const lit = (y, z, i, d) => {
    const l = new THREE.PointLight(0xffe7c2, i, d, 1.5);
    l.position.set((s.x0 + s.x1) / 2, y, z);
    scene.add(l); artsStairLights.push(l);
  };
  lit(DECK_Y - 0.9, s.zTop - 1.2, 1.1, 9);
  lit(ARTS_C - 0.6, s.zTop - 5.5, 1.6, 12);

  // Balustrade: a raked pipe at 92 cm with a mid-rail, newels at both ends,
  // stanchions every other tread, and a level guard round the well upstairs.
  prop(() => {
    const H = 0.92, Hmid = 0.50, RH = 0.07, RM = 0.05;
    for (const x of [s.x0 + 0.12, s.x1 - 0.12]) {
      rakedPipe(M.brassPolished, x, DECK_Y + H, s.zTop, ARTS_Y + H, s.zBot, RH);
      rakedPipe(M.brass, x, DECK_Y + Hmid, s.zTop, ARTS_Y + Hmid, s.zBot, RM);
      newelPost(M.brass, x, DECK_Y, s.zTop, H);
      newelPost(M.brass, x, ARTS_Y, s.zBot, H);
      for (let i = 2; i < s.steps; i += 2)
        shape(G.cylBase, M.brass, x, DECK_Y - i * rise, s.zTop - i * tread,
          0.07, H, 0.07);
      levelPipeZ(M.brassPolished, x, DECK_Y + H, s.zTop, ARTS_OPENING.z0, RH);
      levelPipeZ(M.brass, x, DECK_Y + Hmid, s.zTop, ARTS_OPENING.z0, RM);
      newelPost(M.brass, x, DECK_Y, ARTS_OPENING.z0, H);
    }
    // The well's aft edge, on the atrium floor, is a drop of six metres.
    levelPipeX(M.brassPolished, s.x0, s.x1, DECK_Y + H, ARTS_OPENING.z0, RH);
    levelPipeX(M.brass, s.x0, s.x1, DECK_Y + Hmid, ARTS_OPENING.z0, RM);
  });
  const plaque = (label, x, y, z, ry, w = 3.8) => {
    const mat = canvasMat(768, 128, (g, W, Hgt) => {
      g.fillStyle = '#12314f'; g.fillRect(0, 0, W, Hgt);
      paintText(g, label, W / 2, Hgt / 2, 40, '#e8c063');
    }, { emissive: 0xffffff, emissiveIntensity: 0.35, side: THREE.FrontSide });
    prop(() => shape(G.card, mat, x, y, z, w, w * 0.168, 1, { ry }));
  };
  plaque('↓ NYMPHÉAS · GRAND OPÉRA', (s.x0 + s.x1) / 2, DECK_Y + 2.8, s.zTop + 0.1, 0);
}

flushKits();
world.matrixAutoUpdate = false;
world.updateMatrixWorld(true);
// The opaque casino floor and ceiling occlude the other decks. Populated after
// buildCityBoxes(world, 10) + static assembly consolidation below.
const casinoOccludedMeshes = [];
let casinoInteriorView = false;
function updateCasinoOcclusion() {
  const p = camera.position;
  const inside = Math.abs(p.x) < SUP_X2 - 1
    && p.z > CASINO_Z[0] + 2 && p.z < CASINO_Z[1] - 5
    && p.y > DECK_Y + 0.1 && p.y < CEIL_Y - 0.1;
  if (inside === casinoInteriorView) return;
  casinoInteriorView = inside;
  for (const mesh of casinoOccludedMeshes) mesh.visible = !inside;
}
console.log('[cruise] flushKits completed');

// ---------------------------------------------------------------------------
// The sea. One big plane on `scene` (never `world`: the sea must not collide,
// and it must never become a floor). The ship is static, so ALL of the sense
// of making way lives here — the normals scroll astern, and the wake is drawn
// as foam quads that ride with the hull.
// ---------------------------------------------------------------------------
const seaMat = new THREE.MeshStandardMaterial({
  color: 0x1f6d96, roughness: 0.14, metalness: 0.28,
  normalMap: waterN, normalScale: new THREE.Vector2(0.55, 0.55),
  transparent: true, opacity: 0.94,
});
const seaUniforms = { uTime: { value: 0 } };
seaMat.onBeforeCompile = shader => {
  shader.uniforms.uTime = seaUniforms.uTime;
  shader.uniforms.uOceanSky = skyUniforms.uHorizon;
  shader.uniforms.uOceanSun = skyUniforms.uGlowDir;
  shader.uniforms.uOceanTint = skyUniforms.uGlow;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      uniform float uTime;
      varying vec2 vSeaWorldXZ;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      // A long swell crossed by a shorter one. Geometry, not a normal map:
      // from the pool deck the horizon has to actually undulate, and a flat
      // plane with a moving normal reads as wet lino from up there.
      float sw = sin( position.x * 0.014 + uTime * 0.55 ) * 1.5
               + sin( position.y * 0.021 - uTime * 0.78 ) * 0.9
               + sin( ( position.x + position.y ) * 0.037 + uTime * 1.1 ) * 0.35;
      transformed.z += sw;
      vSeaWorldXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <opaque_fragment>', `
      vec3 eyeDir = normalize(vViewPosition);
      vec3 reflected = reflect(-eyeDir, normal);
      float rim = pow(1. - clamp(dot(eyeDir, normal), 0., 1.), 4.);
      float spark = max(0., dot(reflected, mat3(viewMatrix) * normalize(uOceanSun)));
      outgoingLight = mix(outgoingLight, uOceanSky, .37 * rim);
      outgoingLight += uOceanTint * (.25 * pow(spark, 64.) + 1.35 * pow(spark, 400.));
      #include <opaque_fragment>`)
    .replace('#include <common>', `#include <common>
      uniform vec3 uOceanSky, uOceanSun, uOceanTint;
      varying vec2 vSeaWorldXZ;`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      // The arts hold is below mean sea level and its floor sits inside the
      // swell's vertical range. Cut water out of the hold in world space so a
      // crest cannot cross the Monet parquet while it is still visible from
      // the top of the stairs (before the camera/player visibility gate trips).
      if (vSeaWorldXZ.x > ${ARTS_WELL.x0.toFixed(1)}
          && vSeaWorldXZ.x < ${ARTS_WELL.x1.toFixed(1)}
          && vSeaWorldXZ.y > ${ARTS_WELL.z0.toFixed(1)}
          && vSeaWorldXZ.y < ${ARTS_WELL.z1.toFixed(1)}) discard;`);
};
seaMat.customProgramCacheKey = () => 'cruise-sea-arts-hold-clip-v1';
// The plane follows the camera, and day fog eats the horizon at 1.7 km, so
// 3.6 km covers the fade. Segment density matches the old 6000 / 240 = 25 m
// quads (the swell wavelengths are 170–450 m), at about a third of the vertices.
const sea = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600, 144, 144), seaMat);
sea.rotation.x = -Math.PI / 2;
sea.position.y = SEA_Y;
sea.receiveShadow = false;
scene.add(sea);

// Wake and bow wave. Additive foam cards that sit just over the water: the
// bow throws two diverging crests, the stern drags a widening band astern.
const foamTex = (() => {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.55, 'rgba(235,248,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 5, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const wakeMat = new THREE.MeshBasicMaterial({
  map: foamTex, transparent: true, opacity: 0.5, depthWrite: false,
  blending: THREE.AdditiveBlending, fog: true,
});
const wakeParts = [];
{
  // Two diverging bow crests.
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 120), wakeMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = sx * 0.16;
    m.position.set(sx * 26, SEA_Y + 0.25, 24);
    scene.add(m);
    wakeParts.push(m);
  }
  // Foam running down each side, at the waterline.
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 180), wakeMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(sx * (BEAM2 + 1.6), SEA_Y + 0.3, 0);
    scene.add(m);
    wakeParts.push(m);
  }
  // The wake astern, widening as it goes.
  const stern = new THREE.Mesh(new THREE.PlaneGeometry(46, 340), wakeMat);
  stern.rotation.x = -Math.PI / 2;
  stern.position.set(0, SEA_Y + 0.28, -270);
  scene.add(stern);
  wakeParts.push(stern);
}

// A pair of gulls following the ship, and a distant island off the beam —
// without something out there the sea reads as a shader, not a place.
//
// A gull is a body + a wing, not a lozenge with a stick through it: the old
// wing was a bare rectangle, which face-on to the camera reads as the thin
// grey bar it visibly was. The wing below is a swept, tapered shape (root
// wide, tip narrow and raked back) so it silhouettes as a wing from every
// angle the flap passes through, and its outer third is tinted toward
// charcoal — the dark primary-tip marking that is most of what makes a gull
// read as a gull rather than a paper airplane.
function buildGullWingGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.16);
  shape.quadraticCurveTo(0.7, 0.32, 1.35, 0.24);
  shape.quadraticCurveTo(2.0, 0.14, 2.4, -0.08);
  shape.lineTo(1.75, -0.2);
  shape.quadraticCurveTo(0.9, -0.16, 0.15, -0.08);
  shape.lineTo(0, 0.16);
  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.attributes.position;
  const white = new THREE.Color(0xf2f0e9);
  const tip = new THREE.Color(0x2c2c30);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.smoothstep(pos.getX(i), 1.25, 2.35);
    const c = white.clone().lerp(tip, t);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
const gullWingGeo = buildGullWingGeometry();
const gullWingMat = new THREE.MeshStandardMaterial({
  color: 0xffffff, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide,
});
const gullBodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.8 });
const gullBeakMat = new THREE.MeshStandardMaterial({ color: 0xe0a53c, roughness: 0.5 });
const gulls = [];
for (let i = 0; i < 5; i++) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), gullBodyMat);
  body.scale.set(0.62, 0.55, 1.55);
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), gullBodyMat);
  head.position.set(0, 0.08, 0.52);
  g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 6), gullBeakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.06, 0.74);
  g.add(beak);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 4), gullBodyMat);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(1, 0.28, 1);
  tail.position.z = -0.68;
  g.add(tail);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(gullWingGeo, gullWingMat);
    w.scale.x = sx;
    w.position.x = sx * 0.16;
    g.add(w);
    g.userData[sx > 0 ? 'wR' : 'wL'] = w;
  }
  g.position.set((rnd() - 0.5) * 70, 26 + rnd() * 16, -60 - rnd() * 60);
  g.rotation.y = (rnd() - 0.5) * 0.6;
  scene.add(g);
  gulls.push({ g, phase: rnd() * 6.28, speed: 0.6 + rnd() * 0.5 });
}
// ---------------------------------------------------------------------------
// Deserted mountainous island off the port beam, and lively oceanic fauna
// (jumping dolphins and breaching orcas with dynamic splashes & foam).
// ---------------------------------------------------------------------------
const _cruiseFlatBucketCache = new Map();
const _dynamicCruiseMats = new Set([
  M.lamp, M.neonPink, M.neonCyan, M.glass, M.crystalGlass,
  M.lidoBulb, M.poolLight, M.portholeView, M.leadedWindow,
  ...casinoNeon,
].filter(Boolean));
function bakeCruiseFlatColors(root, excludePredicate = null) {
  root.traverse(node => {
    if (!node.isMesh || node.isSkinnedMesh || node.isInstancedMesh || !node.geometry) return;
    if (Array.isArray(node.material)) return;
    if (excludePredicate && excludePredicate(node)) return;
    const m = node.material;
    if (!m || !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) return;
    if (_dynamicCruiseMats.has(m) || m.onBeforeCompile) return;
    if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.aoMap || m.alphaMap || m.emissiveMap) return;
    if (m.transparent || m.opacity < 1 || (m.alphaTest && m.alphaTest > 0)) return;
    if (m.emissive && (m.emissive.r !== 0 || m.emissive.g !== 0 || m.emissive.b !== 0)) return;

    const rStep = Math.round((m.roughness ?? 0.7) * 5) / 5;
    const mStep = Math.round((m.metalness ?? 0) * 4) / 4;
    const key = `${rStep}_${mStep}_${m.side}`;
    let shared = _cruiseFlatBucketCache.get(key);
    if (!shared) {
      shared = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: rStep,
        metalness: mStep,
        side: m.side,
        vertexColors: true,
      });
      _cruiseFlatBucketCache.set(key, shared);
      cruiseExtraDisposables.push(shared);
    }

    const geo = node.geometry.clone();
    const count = geo.getAttribute('position').count;
    const cr = m.color.r, cg = m.color.g, cb = m.color.b;
    const existing = m.vertexColors ? geo.getAttribute('color') : null;
    const colors = new Float32Array(count * 3);
    if (existing) {
      for (let i = 0; i < count; i++) {
        colors[i * 3] = existing.getX(i) * cr;
        colors[i * 3 + 1] = existing.getY(i) * cg;
        colors[i * 3 + 2] = existing.getZ(i) * cb;
      }
    } else {
      for (let i = 0; i < count; i++) {
        colors[i * 3] = cr;
        colors[i * 3 + 1] = cg;
        colors[i * 3 + 2] = cb;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    node.geometry = geo;
    node.material = shared;
  });
}

const islandData = buildDesertedIsland(scene);
if (islandData?.island) {
  bakeCruiseFlatColors(islandData.island, o => o.isLine);
  mergeStaticAssembly(islandData.island, {
    replaceInPlace: true,
    disposeOriginalGeometries: false,
    excludePredicate: o => o.isLine,
  });
  islandData.island.traverse(o => {
    if (o.isMesh) o.castShadow = false;
  });
}
const marineFauna = createMarineFauna(scene);


// ---------------------------------------------------------------------------
// Collision world, ground probe, controller.
//
// groundFn has NO analytic fallback — see the note at the top of the file. A
// miss means open water, and open water is not a floor.
// ---------------------------------------------------------------------------
// 10 m cells: the ship is a dense 190 × 34 m interior. 100 m buckets returned
// almost every AABB aboard; even 16 m still packed a furnished room into one
// cell. Same idea as the airport terminal, one step tighter.
const bw = buildCityBoxes(world, 10);

// Consolidate static non-shader InstancedMeshes under `world` AFTER collision
// AABB extraction, preserving custom world-UV / local-normal shader materials.
{
  const holdGroup = new THREE.Group();
  const mainAftGroup = new THREE.Group();
  const mainForeGroup = new THREE.Group();
  const upperGroup = new THREE.Group();
  holdGroup.name = 'cruise-world-hold';
  mainAftGroup.name = 'cruise-world-main-aft';
  mainForeGroup.name = 'cruise-world-main-fore';
  upperGroup.name = 'cruise-world-upper';

  const m4 = new THREE.Matrix4();
  const instancedToConsolidate = [];
  for (const child of world.children) {
    if (child.isInstancedMesh && child.visible && !child.material?.onBeforeCompile) {
      instancedToConsolidate.push(child);
    }
  }
  for (const im of instancedToConsolidate) {
    world.remove(im);
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4);
      const cy = m4.elements[13];
      const cz = m4.elements[14];
      const isHold = cy < DECK_Y - 0.5;
      const part = new THREE.Mesh(im.geometry, im.material);
      m4.decompose(part.position, part.quaternion, part.scale);
      part.castShadow = !isHold && im.castShadow;
      part.receiveShadow = im.receiveShadow;
      if (isHold) holdGroup.add(part);
      else if (cy > CEIL_Y + 0.5) upperGroup.add(part);
      else if (cz < 0) mainAftGroup.add(part);
      else mainForeGroup.add(part);
    }
    im.dispose();
  }
  for (const grp of [holdGroup, mainAftGroup, mainForeGroup, upperGroup]) {
    if (grp.children.length === 0) continue;
    world.add(grp);
    bakeCruiseFlatColors(grp);
    mergeStaticAssembly(grp, { replaceInPlace: true, disposeOriginalGeometries: false });
  }
  for (const mesh of world.children) {
    if (!mesh.visible) continue;
    if (mesh === holdGroup || mesh === upperGroup) {
      casinoOccludedMeshes.push(mesh);
      continue;
    }
    if (mesh.isInstancedMesh || mesh.isMesh) {
      mesh.computeBoundingBox();
      if (mesh.boundingBox.min.y > CEIL_Y + 0.5 || mesh.boundingBox.max.y < DECK_Y - 0.5) {
        casinoOccludedMeshes.push(mesh);
      }
    }
  }
  world.updateMatrixWorld(true);
}
// ---------------------------------------------------------------------------
// The galleries. There is nothing to say about reaching them any more: they
// are rooms in the ship. What used to live here — a second copy of the map at
// x = 1000, a black veil, a teleport, a cooldown, a hemisphere light switched
// on and off, and a render layer that hid the whole vessel — is gone, because
// rooms that fit inside the hull do not need any of it.
// ---------------------------------------------------------------------------
const monetWorks = await fetch('./textures/cruise-monet/works.json').then(r => {
  if (!r.ok) throw new Error('Catalogue Monet indisponible');
  return r.json();
});
const artsGallery = buildMonetGallery(THREE, monetWorks);
const artsOpera = buildCruiseOpera(THREE);
for (const m of artsOpera.houseGlow ?? []) _dynamicCruiseMats.add(m);
if (artsOpera.footlightMat) _dynamicCruiseMats.add(artsOpera.footlightMat);
const artsLightSources = [];
for (const room of [artsGallery, artsOpera]) {
  scene.add(room.group);
  for (const c of room.colliders) bw.add(c);
  // The light pool works in world space and never re-parents its sources.
  for (const l of room.lights) { l.removeFromParent(); artsLightSources.push(l); }
  // Expand static InstancedMeshes inside each hold room and merge shared-material
  // static architecture/seating/frames (unique-material Monet paintings remain intact).
  room.group.updateMatrixWorld(true);
  const instancedInRoom = [];
  room.group.traverse(o => {
    if (o.isInstancedMesh && o.visible && !o.material?.onBeforeCompile) {
      instancedInRoom.push(o);
    }
  });
  const roomInv = new THREE.Matrix4().copy(room.group.matrixWorld).invert();
  const instM = new THREE.Matrix4();
  const localM = new THREE.Matrix4();
  for (const im of instancedInRoom) {
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, instM);
      localM.multiplyMatrices(im.matrixWorld, instM).premultiply(roomInv);
      const part = new THREE.Mesh(im.geometry, im.material);
      localM.decompose(part.position, part.quaternion, part.scale);
      part.castShadow = false;
      part.receiveShadow = im.receiveShadow;
      room.group.add(part);
    }
    im.removeFromParent();
    im.dispose();
  }
  bakeCruiseFlatColors(room.group, o => Boolean(o.material?.onBeforeCompile));
  mergeStaticAssembly(room.group, {
    replaceInPlace: true,
    disposeOriginalGeometries: false,
    excludePredicate: o => Boolean(o.material?.onBeforeCompile),
  });
  room.group.traverse(o => {
    if (o.isMesh) o.castShadow = false;
  });
}

// ---------------------------------------------------------------------------
// The kabuki. Built with the room rather than on demand: the set is a few
// hundred triangles and a handful of canvases, and putting it together while
// the player is already sitting down would drop a frame on the one beat of
// the whole thing that has to land cleanly. It stays hidden until the house
// is dark. See cruiseKabuki.js.
// ---------------------------------------------------------------------------
const kabuki = createKabukiShow({ stage: artsOpera.stage, rnd });
scene.add(kabuki.group);
for (const l of kabuki.lights) artsLightSources.push(l);
// What the house looks like with the lamps on, so it can be put back.
const houseBase = artsOpera.houseLights.map(l => l.intensity);
const glowBase = artsOpera.houseGlow.map(m => m.emissiveIntensity);
const FOOTLIGHT_BASE = artsOpera.footlightMat.emissiveIntensity;
// 0 = the kabuki is on and the house is out; 1 = the lamps are up.
function setHouseLevel(u) {
  for (let i = 0; i < artsOpera.houseLights.length; i++)
    artsOpera.houseLights[i].intensity = houseBase[i] * u;
  // The ship's own daylight reaches down here too — sun, hemisphere and the
  // environment map all light the hold, and putting out the four lamps in
  // the ceiling left a fully lit auditorium with a dark lustre hanging in
  // it. There are no windows in the hold and the sea is not drawn while the
  // player is inside it, so trimming the global three costs nothing and is
  // the only way the room actually goes dark.
  const s = TIME_STATES[cruiseTime];
  const k = 0.1 + 0.9 * u;
  sun.intensity = 0;
  moon.intensity = 0;
  if (s.sun.visible) {
    csm.setLightColorAndIntensity(s.sun.color, s.sun.intensity * k);
  } else {
    csm.setLightColorAndIntensity(0x9fc4f2, s.moon * k);
  }
  hemi.intensity = s.hemi.intensity * k;
  scene.environmentIntensity = s.env * (0.16 + 0.84 * u);
  // A Garnier is lit by its gilt and its painted ceiling as much as by the
  // lustre: dimming the four lamps alone left the room glowing over a dark
  // house, which read as a bug rather than as a blackout.
  for (let i = 0; i < artsOpera.houseGlow.length; i++)
    artsOpera.houseGlow[i].emissiveIntensity = glowBase[i] * (0.12 + 0.88 * u);
  // The float goes the other way: out with the house up, up with it down.
  artsOpera.footlightMat.emissiveIntensity =
    FOOTLIGHT_BASE * (0.25 + 1.5 * (1 - u));
}
// Not called here: the room is built with its lamps on, and TIME_STATES —
// which this reads the day's own sun and hemisphere out of — is declared
// further down the file.


// One hull per promenade bench. The slats themselves are skipCollide so they
// cannot jitter the capsule; without a hull you would walk through them.
for (const sx of [-1, 1]) {
  for (let z = -50; z < 55; z += 13) {
    if (Math.abs(z + 8) < 6) continue;
    const cx = sx * (SUP_X2 + 1.1);
    bw.add({
      x0: cx - 0.32, x1: cx + 0.32,
      y0: DECK_Y, y1: DECK_Y + 0.82,
      z0: z - 1.08, z1: z + 1.08,
      collide: true, prop: true, groundOnly: false, tall: false,
    });
  }
}

const _castP1 = new THREE.Vector3();
const _castN = new THREE.Vector3();
const _castHits = Array.from({ length: 4 }, () => ({
  point: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  distance: 0,
}));
let _castHitI = 0;

function aabbFaceNormal(b, p) {
  const dx0 = Math.abs(p.x - b.x0), dx1 = Math.abs(p.x - b.x1);
  const dy0 = Math.abs(p.y - b.y0), dy1 = Math.abs(p.y - b.y1);
  const dz0 = Math.abs(p.z - b.z0), dz1 = Math.abs(p.z - b.z1);
  const m = Math.min(dx0, dx1, dy0, dy1, dz0, dz1);
  if (m === dx0) return _castN.set(-1, 0, 0);
  if (m === dx1) return _castN.set(1, 0, 0);
  if (m === dy0) return _castN.set(0, -1, 0);
  if (m === dy1) return _castN.set(0, 1, 0);
  if (m === dz0) return _castN.set(0, 0, -1);
  return _castN.set(0, 0, 1);
}

function castFn(origin, dir, far) {
  const reach = Math.min(Math.max(far, 0.2), 48);
  const ids = bw.queryNearby(origin.x + dir.x * reach * 0.5, origin.z + dir.z * reach * 0.5, reach + 3);
  _castP1.copy(origin).addScaledVector(dir, far);
  let bestT = 1, bestB = null;
  for (let n = 0; n < ids.length; n++) {
    const b = bw.aabbs[ids[n]];
    if (!b.collide) continue;
    const t = segmentAABB(origin, _castP1, b, 0);
    if (t < bestT) { bestT = t; bestB = b; }
  }
  if (!bestB) return null;
  const dist = bestT * far;
  const hit = _castHits[_castHitI++ & 3];
  hit.point.copy(origin).addScaledVector(dir, dist);
  hit.normal.copy(aabbFaceNormal(bestB, hit.point));
  hit.distance = dist;
  return hit;
}

// The boom's minimum length (1.7 m, cameraRig.js) overrules its own occlusion
// test, so a hard look up parks the eye a hand's breadth UNDER the floor it
// just clamped against. On deck that is harmless. Down in the hold the slab
// is the last thing between you and the sea, and a box seen from inside is
// back-facing, so the lower half of the frame fell through to open sky. She
// is standing ON the floor, so the floor is her feet: no probe, nothing to
// miss.
function clampHoldCamera() {
  const minY = ctrl.pos.y + 0.28;
  if (camera.position.y >= minY) return;
  camera.position.y = minY;
  camera.lookAt(rig.smoothLook);
}

function groundFn(x, z, yFrom, feetY, prevY = feetY) {
  const cap = Math.max(feetY + 0.75, prevY + 0.3);
  const ids = bw.queryNearby(x, z, 1.8);
  let best = null;
  for (let n = 0; n < ids.length; n++) {
    const b = bw.aabbs[ids[n]];
    if (b.prop) continue;
    if (!b.groundOnly && (b.y1 - b.y0) > 1.15) continue;
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    const top = b.y1;
    if (top > cap || top > yFrom + 0.02) continue;
    if (best === null || top > best) best = top;
  }
  return best === null ? null : best + 0.02;
}

let player = null;
const ctrl = new Controller(bw, groundFn, castFn, {
  onReset: () => ctrl.rescueTo(spawnPoint),
  onLand: impact => { if (player) player.onLand(impact); },
});
ctrl.speedMult = 1.25;

const travelParams = new URLSearchParams(location.search);
// You arrive at the starboard door, on the promenade deck, facing inboard —
// which is the shot the whole map is laid out around: the house on your left,
// the sea on your right, and the lifeboats overhead.
// Back from the island (main-JUNGLE.js) the tender brings you up the PORT
// side instead, the island's side, looking back at where you have been.
const arrivedFromIsland = travelParams.get('arrival') === 'jungle';
const spawnPoint = arrivedFromIsland
  ? new THREE.Vector3(-(SUP_X2 + 2.6), DECK_Y + 0.3, -6.6)
  : new THREE.Vector3(SUP_X2 + 2.6, DECK_Y + 0.3, -6.6);
ctrl.rescueTo(spawnPoint);

// Furniture and stair treads must not yank the boom in: that read as a
// stuttering walk even when the capsule itself was moving cleanly.
const camBw = {
  aabbs: bw.aabbs,
  queryNearby(x, z, r) {
    const ids = bw.queryNearby(x, z, r);
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      const b = bw.aabbs[ids[i]];
      // groundOnly keeps stair treads from yanking the boom in. A room's
      // whole floor is groundOnly too, and dropping that let the boom sink
      // straight through the opera's parterre the moment you looked up: black
      // screen, a sliver of ceiling at the top and open sky under it.
      if (b.collide && !b.prop && (!b.groundOnly || b.camBlock)) out.push(ids[i]);
    }
    return out;
  },
};
const rig = new CameraRig(camera, camBw);
interiorView(rig, quality, [
  viewRoom(0, (SUP_Z0 + SUP_Z1) / 2, 2 * SUP_X2, SUP_Z1 - SUP_Z0, DECK_Y, CEIL_Y),
  viewRoom(0, (CABIN_EXTENSION_Z - 5) / 2, 2 * SUP_X2, CABIN_EXTENSION_Z + 5, CABIN_Y, CABIN_CEIL_Y),
  viewRoom(0, (ARTS_WELL.z0 + ARTS_WELL.z1) / 2, ARTS_WELL.x1 - ARTS_WELL.x0,
    ARTS_WELL.z1 - ARTS_WELL.z0, ARTS_Y, DECK_Y),
]);
const input = new Input(renderer.domElement);
// Frame the length of the promenade without putting the lens outside the rail.
input.yaw = arrivedFromIsland ? Math.PI / 2 : Math.PI - .17;
input.pitch = -.19;
function requestGamePointerLock() {
  try {
    const pending = renderer.domElement.requestPointerLock?.();
    pending?.catch?.(() => {});
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Time of day. Two states — the beach has three because a west-facing beach is
// about its sunset; a ship at sea is about being lit from inside after dark.
// Night is where this map earns its keep: every window, chandelier, neon and
// string light comes on at once.
// ---------------------------------------------------------------------------
const TIME_STATES = {
  day: {
    sunDir: new THREE.Vector3(-70, 150, 40).normalize(),
    sun: { color: 0xfff4e2, intensity: 2.5, visible: true },
    moon: 0,
    // The "ground" here is the sea, so the bounce genuinely is blue — but at
    // full saturation every shadow on the ship turned navy and the shaded half
    // of the deck looked like open water.
    hemi: { sky: 0xdcecff, ground: 0x6f93aa, intensity: 0.95 },
    sky: { horizon: 0xdfeaf2, zenith: 0x4a83cc, glow: 0xffeccc, strength: 0.5, tightness: 10 },
    fog: { color: 0xbcd6e6, near: 260, far: 1700 },
    exposure: 1.0,
    env: 0.55,
    sea: { color: 0x1f6d96, roughness: 0.14, opacity: 0.94 },
    wake: 0.5,
    lamp: 0.16,       // the fittings are on, but daylight swamps them
    neon: 0.35,
    glow: 0,
    stars: false,
  },
  night: {
    sunDir: new THREE.Vector3(70, 130, -60).normalize(),
    sun: { color: 0x9fc4f2, intensity: 0, visible: false },
    moon: 0.85,
    // A shade more fill than the sky alone would give. The rooms have no real
    // lights in them — every fitting is emissive geometry, which lights itself
    // and nothing else — so at 0.26 the roulette tables and the ballroom
    // chairs were black cut-outs under a glowing chandelier.
    hemi: { sky: 0x2c4260, ground: 0x121c26, intensity: 0.44 },
    sky: { horizon: 0x101d31, zenith: 0x050a16, glow: 0x9fc4f2, strength: 0.34, tightness: 20 },
    fog: { color: 0x0c1622, near: 160, far: 1200 },
    exposure: 1.06,
    env: 0.14,
    sea: { color: 0x0a2135, roughness: 0.07, opacity: 0.95 },
    wake: 0.32,
    lamp: 1.5,
    neon: 2.1,
    glow: 1.25,
    stars: true,
  },
};

calibrateHDRNeon(casinoNeon, 1.8);

let cruiseTime = 'day';
function setCruiseTime(name) {
  const s = TIME_STATES[name] ?? TIME_STATES.day;
  cruiseTime = TIME_STATES[name] ? name : 'day';

  sunDir.copy(s.sunDir);
  sun.color.setHex(s.sun.color);
  sun.intensity = 0;
  sun.visible = false;
  moon.intensity = 0;
  moon.visible = false;
  csm.setLightDirection(_csmLightDir.copy(s.sunDir).negate());
  const houseScale = (typeof operaFade === 'number' && operaFade > 0)
    ? (0.1 + 0.9 * (1 - operaFade))
    : 1;
  if (s.sun.visible) {
    csm.setLightColorAndIntensity(s.sun.color, s.sun.intensity * houseScale);
  } else {
    csm.setLightColorAndIntensity(0x9fc4f2, s.moon * houseScale);
  }

  hemi.color.setHex(s.hemi.sky);
  hemi.groundColor.setHex(s.hemi.ground);
  hemi.intensity = s.hemi.intensity;

  skyUniforms.uHorizon.value.setHex(s.sky.horizon);
  skyUniforms.uZenith.value.setHex(s.sky.zenith);
  skyUniforms.uGlow.value.setHex(s.sky.glow);
  skyUniforms.uGlowDir.value.copy(s.sunDir);
  skyUniforms.uGlowStrength.value = s.sky.strength;
  skyUniforms.uGlowTightness.value = s.sky.tightness;
  stars.visible = s.stars;

  scene.fog.color.setHex(s.fog.color);
  scene.fog.near = s.fog.near;
  scene.fog.far = s.fog.far;
  scene.background.copy(scene.fog.color);
  renderer.toneMappingExposure = s.exposure;
  scene.environmentIntensity = s.env;

  seaMat.color.setHex(s.sea.color);
  seaMat.roughness = s.sea.roughness;
  seaMat.opacity = s.sea.opacity;
  wakeMat.opacity = s.wake;

  M.lamp.emissiveIntensity = s.lamp;
  M.neonPink.emissiveIntensity = s.neon;
  M.neonCyan.emissiveIntensity = s.neon;
  M.glass.emissiveIntensity = s.glow;
  M.glass.opacity = cruiseTime === 'night' ? 0.55 : 0.30;
  // The lido fixtures are deliberately localized spotlights. During the day
  // their bulbs remain just visible; at night the four pools of light reveal
  // the counter, stools and bottles without turning the soffit into a halo.
  const lidoNight = cruiseTime === 'night';
  M.lidoBulb.emissiveIntensity = lidoNight ? 3.2 : 0.18;
  for (const m of poolBarGarlandMaterials)
    m.emissiveIntensity = lidoNight ? 2.8 : 0.22;
  syncPoolDeckVisitorLighting(lidoNight);
  if (poolBarSignMaterial)
    poolBarSignMaterial.emissiveIntensity = lidoNight ? 0.82 : 0.18;
  for (const l of poolBarLights)
    l.intensity = l.userData.base * (lidoNight ? 1 : 0.055);
  if (M.poolLight) M.poolLight.emissiveIntensity = lidoNight ? 3.0 : 0.35;
  if (typeof poolWaterUniforms !== 'undefined') {
    poolWaterUniforms.uNightGlow.value = lidoNight ? 0.85 : 0.0;
    poolTileUniforms.uNightGlow.value = lidoNight ? 0.85 : 0.0;
    poolWaterUniforms.uSunColor.value.set(cruiseTime === 'sunset' ? 0xffc488 : 0xfff5e4);
    poolWaterUniforms.uCausticStrength.value = lidoNight ? 0.45 : (cruiseTime === 'sunset' ? 0.85 : 1.2);
  }
  for (const m of casinoNeon) m.emissiveIntensity = s.neon * 0.85;
  // The ballroom is feutrée at every hour, so its lamps are TRIMMED, never
  // switched: the candles and the dome are fixed emissives that ignore the
  // day/night dimmer entirely, and only these five point lights move — and
  // only from 0.6 to 1.0. Put on M.lamp with everything else, the whole room
  // went out at dawn and the dance floor was lit by the sea through a gap in
  // the drapes.
  M.gilt.emissiveIntensity = cruiseTime === 'night' ? 1.58 : .82;
  M.giltPale.emissiveIntensity = cruiseTime === 'night' ? 1.36 : .9;
  for (const l of ballLights) l.intensity = l.userData.base * (cruiseTime === 'night' ? 1 : 0.6);
  // Cabin 214, on the same principle and for the same reason.
  for (const l of cabinLights) l.intensity = l.userData.base * (cruiseTime === 'night' ? 1 : 0.62);
  // What is out of the porthole. The view is a painted plate rather than a
  // hole in the ship's side, so it has to be SWAPPED at dusk — left on the day
  // plate it was the one bright blue disc in a room lit by candle-coloured
  // lamps, and it read as a lightbox rather than as the sea.
  {
    const view = cruiseTime === 'night' ? portholeNightTex : portholeDayTex;
    M.portholeView.map = view;
    M.portholeView.emissiveMap = view;
    M.portholeView.emissiveIntensity = cruiseTime === 'night' ? 0.30 : 0.62;
    M.portholeView.needsUpdate = true;
  }
  // The leaded screens are a BACKLIT panel, not a window: after dark the sea
  // behind them is black and the glass has to carry its own light, and by day
  // it has to sit over M.glass, which the same dimmer drives to a bright warm
  // sheet for the benefit of anyone out on the promenade. At a flat 0.3 the
  // ship's own glass burned straight through the amber and the fore end of
  // the ballroom had two white slots in it at both hours.
  M.leadedWindow.emissiveIntensity = cruiseTime === 'night' ? 0.62 : 0.22;

  updateSunShadow(ctrl.pos);
  window.__nightMode = cruiseTime === 'night';
  window.__cruiseTime = cruiseTime;
  syncTimeButtons();
}

function syncTimeButtons() {
  document.querySelectorAll('.tt-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.time === cruiseTime));
}
document.querySelectorAll('.tt-btn').forEach(btn => {
  btn.addEventListener('click', () => setCruiseTime(btn.dataset.time));
});

const bandKit = createBandInstruments({
  woodMap: woodA, woodNormal: woodN, anisotropy: maxAniso,
});
// Both groups have their player's seat at the origin, facing +Z. The pianist
// sits starboard in profile with the audience on the right hand, so the lid
// opens towards the room; the drums sit back on the port side.
const band = (() => {
  const stageY = DECK_Y + 0.64;
  const SZ = BALL_Z[0] + 36;
  const piano = bandKit.piano();
  piano.position.set(5.55, stageY, SZ + 0.55);
  piano.rotation.y = -Math.PI / 2;
  const drums = bandKit.drums();
  drums.position.set(-3.75, stageY, SZ + 1.8);
  drums.rotation.y = Math.PI - 0.25;
  scene.add(piano, drums);
  piano.updateMatrixWorld(true);
  drums.updateMatrixWorld(true);
  mergeStaticAssembly(piano, { replaceInPlace: true, disposeOriginalGeometries: false });
  mergeStaticAssembly(drums, { replaceInPlace: true, disposeOriginalGeometries: false });
  return { stageY, SZ, piano, drums };
})();


// ---------------------------------------------------------------------------
// « S'asseoir et assister au spectacle kabuki »
//
// Walk up to any of the three hundred chairs in the theatre and it offers you
// the seat. Take it and the house goes out, the striped curtain is walked
// open, and the Renjishi is danced on the stage with a nagauta ensemble
// playing it — and the stalls around you fill up, because a performance to an
// empty house is not a performance.
//
// The contract is the zoo's bench, not the casino's slot machine: the prompt
// does NOT freeze the player. There is a chair every 66 cm in here and a
// prompt that stopped you dead until you answered it would make the aisles
// unwalkable. It drops pointer lock so the button can be clicked, and takes
// it back the moment you walk away.
// ---------------------------------------------------------------------------
const OPERA_AUDIO_URLS = [
  './audio/cruise-opera-kabuki.ogg?v=renjishi1',
  './audio/cruise-opera-kabuki.mp3?v=renjishi1',
];
const OPERA_AUDIO_VOLUME = 0.95;
const operaHouse = { audience: [] };
let operaMusic = null, operaAudioFailed = false;
let operaRunning = false, operaT = 0, operaFade = 0;
let operaSeatState = null, operaSeatCooldown = 0;
let operaAskOpen = false, promptedSeat = null, operaAskRequested = false;
let operaReleasedSeat = null;

// Is a point inside the auditorium? The show runs while the player is in the
// room, seated or not: standing up to watch from the back of the stalls is a
// thing people do, and it must not bring the house lights up on the dancers.
const inOperaHouse = (pos) => pos.y > ARTS_Y - 1 && pos.y < ARTS_C
  && Math.abs(pos.x) < 15.2 && pos.z < artsOpera.stage.houseZ0 + 0.4
  && pos.z > artsOpera.stage.back - 0.4;

// Where the recording is. The dance is cued to it, so this is the clock;
// without a recording it free-runs, and the piece still plays.
function operaShowClock(dt) {
  const a = operaMusic;
  if (a && a.isPlaying && a.buffer) {
    const pos = a._progress
      + Math.max(0, a.context.currentTime - a._startedAt) * a.playbackRate;
    return pos % a.buffer.duration;
  }
  return (operaT + dt) % KABUKI_CUES.end;
}

// Three rounds of applause: after each mie, and over the last of the coda.
// `delay` staggers each pair of hands so the house does not start as one.
const OPERA_CLAPS = [
  [KABUKI_CUES.mie1 + 0.35, 3.2],
  [KABUKI_CUES.mie2 + 0.45, 4.8],
  [KABUKI_CUES.end - 9.5, 8.2],
];
function operaApplause(delay) {
  const smooth = x => x * x * (3 - 2 * x);
  for (const [at, len] of OPERA_CLAPS) {
    const u = operaT - at - delay;
    if (u < 0 || u > len) continue;
    return Math.min(smooth(Math.min(1, u / 0.3)),
      smooth(Math.min(1, (len - u) / 0.7)));
  }
  return 0;
}

function initOperaAudio() {
  if (operaMusic || !ballroomListener) return;
  operaMusic = new THREE.PositionalAudio(ballroomListener);
  // On the stage, so it comes from where the ensemble is sitting.
  operaMusic.position.set(0, artsOpera.stage.y + 1.2,
    artsOpera.stage.back + 1.6);
  operaMusic.setLoop(true);
  operaMusic.setVolume(0);
  operaMusic.setRefDistance(14);
  operaMusic.setRolloffFactor(1.1);
  operaMusic.setDistanceModel('inverse');
  operaMusic.setMaxDistance(10000);
  operaMusic.panner.panningModel = 'equalpower';
  scene.add(operaMusic);
  const loader = new THREE.AudioLoader();
  const tryUrl = i => {
    if (i >= OPERA_AUDIO_URLS.length) {
      operaAudioFailed = true;
      console.warn('[cruise] kabuki audio failed to load');
      return;
    }
    loader.load(OPERA_AUDIO_URLS[i], buffer => {
      if (!operaMusic) return;
      operaMusic.setBuffer(buffer);
      console.log('[cruise] kabuki audio loaded', OPERA_AUDIO_URLS[i]);
      if (operaRunning) playOperaAudio();
    }, undefined, () => tryUrl(i + 1));
  };
  tryUrl(0);
}

function playOperaAudio() {
  if (operaAudioFailed || !operaMusic || !operaMusic.buffer) return;
  if (operaMusic.isPlaying) return;
  const start = () => {
    try { operaMusic.play(); } catch (e) {
      console.warn('[cruise] kabuki audio refused', e);
    }
  };
  ballroomListener?.context.resume().then(start).catch(start);
}

function startKabuki() {
  if (operaRunning) return;
  operaRunning = true;
  operaT = 0;
  kabuki.start();
  initOperaAudio();
  if (operaMusic && operaMusic.buffer) {
    operaMusic.stop();
    playOperaAudio();
  }
  for (const p of operaHouse.audience) {
    if (p === operaHouse.taken) continue;
    p.hidden = false;
  }
  console.log('[cruise] kabuki: curtain up');
}

function stopKabuki() {
  if (!operaRunning) return;
  operaRunning = false;
  kabuki.stop();
  if (operaMusic && operaMusic.isPlaying) operaMusic.stop();
  for (const p of operaHouse.audience) p.hidden = true;
  console.log('[cruise] kabuki: curtain down');
}

// The player's chair, and whoever was already in it.
function claimSeat(seat) {
  if (operaHouse.taken) {
    operaHouse.taken.hidden = !operaRunning;
    operaHouse.taken = null;
  }
  if (!seat) return;
  for (const p of operaHouse.audience) {
    if (Math.hypot(p.seat.x - seat.x, p.seat.z - seat.z) > 0.2) continue;
    if (Math.abs(p.seat.y - seat.y) > 0.5) continue;
    p.hidden = true;
    operaHouse.taken = p;
    break;
  }
}

function nearOperaSeat() {
  if (operaSeatState || operaSeatCooldown > 0 || ctrl.mode !== 'ground') return null;
  if (!inOperaHouse(ctrl.pos)) return null;
  let best = null, bestD = 0.62;
  for (const seat of artsOpera.seats) {
    if (seat === operaReleasedSeat) continue;
    if (Math.abs(ctrl.pos.y - seat.floorY) > 0.8) continue;
    // Distance to the cushion, not to its centre: a chair is 54 cm across
    // and the aisle is a metre from the nearest one.
    const dx = ctrl.pos.x - seat.x, dz = ctrl.pos.z - seat.z;
    const c = Math.cos(seat.yaw), sn = Math.sin(seat.yaw);
    const lx = Math.max(0, Math.abs(dx * c - dz * sn) - 0.30);
    const lz = Math.max(0, Math.abs(dx * sn + dz * c) - 0.26);
    const d = Math.hypot(lx, lz);
    if (d < bestD) { bestD = d; best = seat; }
  }
  return best;
}

function setOperaAsk(seat) {
  if (promptedSeat === seat) return;
  promptedSeat = seat;
  operaAskRequested = false;
  const show = Boolean(seat);
  operaAskOpen = show;
  operaPromptGroup?.classList.toggle('show', show);
  operaPromptGroup?.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show) {
    if (document.pointerLockElement === renderer.domElement)
      document.exitPointerLock?.();
  } else if (started && !paused && !slotGameOpen && !leavingShip) {
    requestGamePointerLock();
  }
}

function sitInOpera(seat) {
  setOperaAsk(null);
  operaSeatState = { seat, returnPos: ctrl.pos.clone(), readyToExit: false };
  claimSeat(seat);
  ctrl.pos.set(seat.x, seat.y, seat.z);
  ctrl.prevY = seat.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = 'sit';
  ctrl.webOn = false;
  startKabuki();
}

function leaveOperaSeat() {
  if (!operaSeatState) return;
  operaReleasedSeat = operaSeatState.seat;
  // Stand up in the aisle-side of the row, not inside the next chair.
  ctrl.pos.copy(operaSeatState.returnPos);
  ctrl.prevY = ctrl.pos.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = 'ground';
  operaSeatState = null;
  operaSeatCooldown = 0.5;
  claimSeat(null);
}

const OPERA_EXIT_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE'];
function updateOperaSeat(dt) {
  operaSeatCooldown = Math.max(0, operaSeatCooldown - dt);
  if (operaSeatState) {
    const held = OPERA_EXIT_KEYS.some(code => input.down(code));
    if (!held) operaSeatState.readyToExit = true;
    else if (operaSeatState.readyToExit) leaveOperaSeat();
    return operaSeatState !== null;
  }
  if (operaReleasedSeat
    && Math.hypot(ctrl.pos.x - operaReleasedSeat.x, ctrl.pos.z - operaReleasedSeat.z) > 1.1)
    operaReleasedSeat = null;
  const seat = nearOperaSeat();
  setOperaAsk(seat);
  if (seat && (operaAskRequested || input.pressed('LMB'))) {
    operaAskRequested = false;
    sitInOpera(seat);
    return true;
  }
  return false;
}

// The show itself, once a frame.
function updateOpera(dt, t) {
  if (!operaRunning) {
    if (operaFade > 0) {
      operaFade = Math.max(0, operaFade - dt / 1.6);
      setHouseLevel(1 - operaFade);
    }
    return;
  }
  // Walking out of the auditorium ends it — the ship's theatre does not
  // play to an empty room, and forty skinned rigs and a mane simulation
  // have no business running while the player is up on the pool deck.
  if (!inOperaHouse(ctrl.pos) && !operaSeatState) {
    stopKabuki();
    return;
  }
  operaT = operaShowClock(dt);
  operaFade = Math.min(1, operaFade + dt / 2.4);
  setHouseLevel(1 - operaFade);
  kabuki.update(dt, t, operaT);
  if (operaMusic) {
    operaMusic.setVolume(OPERA_AUDIO_VOLUME
      * (inOperaHouse(ctrl.pos) ? 1 : 0.25) * (paused ? 0 : 1));
  }
}

operaYesPrompt?.addEventListener('click', e => {
  e.stopPropagation();
  if (!promptedSeat) return;
  operaAskRequested = true;
  requestGamePointerLock();
});
operaNoPrompt?.addEventListener('click', e => {
  e.stopPropagation();
  operaReleasedSeat = promptedSeat;
  setOperaAsk(null);
  operaSeatCooldown = 0.6;
});

const people = [];
const hook = {
  THREE, scene, camera, renderer, world, ctrl, rig, input, spawnPoint, bw, csm,
  get postProcessing() { return typeof postProcessing !== 'undefined' ? postProcessing : null; },
  setCruiseTime, TIME_STATES, seaUniforms,
  DECK_Y, POOL_Y, CEIL_Y, SHIP_L2, BEAM2, SUP_X2, SUP_Z0, SUP_Z1,
  CASINO_Z, ATRIUM_Z, CABIN_Z, BALL_Z, CABIN_Y, CABIN_STAIR,
  artsGallery, artsOpera, groundFn, clampHoldCamera,
  kabuki, operaHouse,
  startKabuki: () => startKabuki(),
  stopKabuki: () => stopKabuki(),
  operaSeats: () => artsOpera.seats,
  // Jump the piece to a cue, for looking at a mie without waiting for one.
  // The recording is the clock, so it has to be stopped first: left playing
  // it put the dance straight back where it was on the next frame.
  operaSeek: (sec) => {
    if (!operaRunning) startKabuki();
    if (operaMusic && operaMusic.isPlaying) operaMusic.stop();
    operaT = sec;
    kabuki.update(1 / 60, performance.now() / 1000, sec);
  },
  get operaShowTime() { return operaT; },
  get operaRunning() { return operaRunning; },
  ARTS_STAIR, ARTS_Y, ARTS_C, ARTS_OPENING, ARTS_WELL,
  get BED_SPOT() { return typeof BED_SPOT !== 'undefined' ? BED_SPOT : null; },
  get BED_X() { return typeof BED_X !== 'undefined' ? BED_X : null; },
  get BED_Z() { return typeof BED_Z !== 'undefined' ? BED_Z : null; },
  get BED_TOP() { return typeof BED_TOP !== 'undefined' ? BED_TOP : null; },
  nearBed: (...a) => nearBed(...a),
  lieDown: (...a) => lieDown(...a),
  updateLie: (...a) => updateLie(...a),
  POOL_X0, POOL_X1, POOL_Z_A, POOL_Z_B, POOL_FLOOR,
  poolTileUniforms,
  get poolWater() { return typeof poolWater !== 'undefined' ? poolWater : null; },
  get poolWaterUniforms() { return typeof poolWaterUniforms !== 'undefined' ? poolWaterUniforms : null; },
  people,
  band,
  halfBeam,
  get player() { return player; },
  get cruiseTime() { return cruiseTime; },
  get lieState() { return typeof lieState !== 'undefined' ? lieState : null; },
  get cabinAskOpen() { return typeof cabinAskOpen !== 'undefined' ? cabinAskOpen : false; },
  islandData,
  islandOffAxis: () => islandOffAxis(),
  get islandAskOpen() { return islandAskOpen; },
  marineFauna,
  gulls,
};
window.__cruise = hook;
window.__villa = hook;
console.log('[cruise] hook set on window early');

// ---------------------------------------------------------------------------
console.log('[cruise] loading player...');
const loadingPlayer = new Player(scene);
hook.playerReady = loadingPlayer.load('girl', girlMatFor, undefined, { deferAnimations: true })
  .then(() => {
    if (worldDisposed) return null;
    // The ship is already playable. Attach the avatar as soon as its base model
    // is ready; hair textures and traversal clips can finish independently.
    player = loadingPlayer;
    if (player.mixer) cruiseMixers.push(player.mixer);
    console.log('[cruise] player loaded successfully');
    Promise.all([
      charImage(CHAR_MATS?.MAT_SurvGirl_Head?.tex || 'survgirl_head_diff.webp'),
      charImage(CHAR_MATS?.MAT_SurvGirl_Hair?.tex || 'survgirl_hair_diff.webp'),
      charImage(CHAR_MATS?.MAT_SurvGirl_Hair?.aoTex || 'survgirl_hair_ao.webp'),
    ]).then(([scalp, strands, strandsAO]) => {
      if (worldDisposed || !player) return;
      player.addWardrobePart('hairCrown', harmoniseHair(player, { scalp, strands, strandsAO }));
      csm.setupSceneMaterials(scene);
    }).catch(err => console.warn('[cruise] player hair load error:', err));
    return player;
  })
  .catch(err => {
    console.error('[cruise] player load error:', err);
    return null;
  });
// Only the base avatar is on the critical path. It decodes much faster before
// the render loop begins; all of its clips are already deferred by Player.
await hook.playerReady;

// ---------------------------------------------------------------------------
// Passengers. Ready Player Me guests, never the pack rig — a crowd built from
// the player's own base is a crowd wearing the player's face.
// ---------------------------------------------------------------------------
async function loadCruisePeople() {
if (worldDisposed) return;
try {
  const guests = [];
  for (const [model, walk, idle, h, rc] of [
    ['woman.glb', 'walk.glb', 'idle.glb', 1.68, 'atlas'],
    ['man.glb', 'walk_m.glb', 'idle_m.glb', 1.80, 'atlas-dark'],
  ]) {
    if (worldDisposed) return;
    try {
      console.log('[cruise] loading guest rig:', model);
      const rig = await loadGuestRig({
        model: `./glb/visitors/${model}?v=1`,
        walk: `./glb/visitors/${walk}?v=1`,
        idle: `./glb/visitors/${idle}?v=1`,
        height: h, recolor: rc, lit: true,
      });
      if (rig?.scene) loadedCruiseTemplates.push(rig.scene);
      guests.push(rig);
      console.log('[cruise] loaded guest rig:', model);
    } catch (e) { console.warn('[cruise] guest rig', model, e); }
  }
  if (worldDisposed) return;
  console.log('[cruise] all guests loaded, count:', guests.length);
  // Ballroom crowd: Mixamo characters with authored clothes and faces, not
  // the two RPM rigs (those clones all wore the same white tee) and not the
  // Unreal pack (that is the player's own face). The quartet stays on the
  // RPM man via stand(1) below.
  const BALLROOM_CAST = [
    ['Joe.glb', 1.78],
    ['Louise.glb', 1.68],
    ['Leonard.glb', 1.76],
    ['Elizabeth.glb', 1.70],
    ['Lewis.glb', 1.78],
    ['Martha.glb', 1.68],
    ['Brian.glb', 1.80],
    ['Sophie.glb', 1.66],
  ];
  const ballroomLoaded = new Array(BALLROOM_CAST.length);
  await Promise.all(BALLROOM_CAST.map(async ([model, h], i) => {
    try {
      const rig = await loadGuestRig({
        model: `./glb/visitors/ballroom/${model}`,
        walk: './glb/visitors/ballroom/mixamo-clips.glb',
        idle: './glb/visitors/ballroom/mixamo-clips.glb',
        walkClipName: 'walk',
        idleClipName: 'idle',
        height: h,
        recolor: 'keep',
        // Xbot's clips on a skeleton with other bone frames: retarget, or
        // the idle twists and crushes every limb.
        retarget: true,
      });
      if (rig?.scene) loadedCruiseTemplates.push(rig.scene);
      ballroomLoaded[i] = rig;
      console.log('[cruise] loaded ballroom guest:', model);
    } catch (e) { console.warn('[cruise] ballroom guest', model, e); }
  }));
  if (worldDisposed) return;
  const ballCast = ballroomLoaded.filter(Boolean);
  console.log('[cruise] ballroom guests loaded, count:', ballCast.length);

  // Eight more faces, for the theatre. The ballroom seats twenty people and
  // eight models carry that; a full house is forty-odd, and at eight models
  // the stalls read as one man cloned down the row. Same mirror, same clips,
  // same 1024-texture treatment — see glb/visitors/opera/CREDITS.md.
  // Photoscanned people, the same family the ballroom's eight came from.
  // The first pass took the SMALL files off the mirror instead, and small
  // means stylised: the stalls filled up with pink wigs and heads twice the
  // size of a head, sitting next to a Mixamo businessman.
  const OPERA_CAST = [
    ['Megan.glb', 1.69], ['Kate.glb', 1.67], ['Jody.glb', 1.66],
    ['James.glb', 1.80], ['Shannon.glb', 1.70], ['Josh.glb', 1.79],
    ['Olivia.glb', 1.68], ['Jones.glb', 1.82],
  ];
  const operaLoaded = new Array(OPERA_CAST.length);
  await Promise.all(OPERA_CAST.map(async ([model, h], i) => {
    try {
      const rig = await loadGuestRig({
        model: `./glb/visitors/opera/${model}`,
        walk: './glb/visitors/ballroom/mixamo-clips.glb',
        idle: './glb/visitors/ballroom/mixamo-clips.glb',
        walkClipName: 'walk', idleClipName: 'idle',
        height: h, recolor: 'keep', retarget: true,
      });
      if (rig?.scene) loadedCruiseTemplates.push(rig.scene);
      operaLoaded[i] = rig;
    } catch (e) { console.warn('[cruise] opera guest', model, e); }
  }));
  if (worldDisposed) return;
  const operaCast = [...operaLoaded.filter(Boolean), ...ballCast];
  console.log('[cruise] opera guests loaded, distinct models:', operaCast.length);
  const Gg = i => guests[i % guests.length];
  const visitor = (i, opts = {}) => makeVisitor(Gg(i).scene, Gg(i).walkClip, rnd, {
    guest: Gg(i), idleClip: Gg(i).idleClip, look: 'beach', ...opts,
  });

  if (guests.length) {
    // Someone standing still, wherever you put them.
    const stand = (i, x, y, z, yaw, opts = {}) => {
      const v = visitor(i, { playIdle: true, ...opts });
      v.group.position.set(x, y, z);
      v.group.rotation.y = yaw;
      if (y >= POOL_Y - 0.25) registerPoolDeckVisitor(v.group);
      scene.add(v.group);
      people.push({ ...v, kind: 'idle', baseYaw: yaw, phase: rnd() * 6.28 });
      return v;
    };
    // Sit on a stool or sofa: idle plus the seated leg pose, then drop the
    // hips onto the cushion. Standing at the same xz put the guests through
    // the furniture — there is a sit pose now, so use it.
    const _sitHip = new THREE.Vector3();
    const _glassUp = new THREE.Vector3(0, 1, 0);
    const _glassInv = new THREE.Matrix4();
    const _glassLocal = new THREE.Vector3();
    function boneOn(root, ...names) {
      for (const n of names) {
        const hit = root.getObjectByName(n);
        if (hit) return hit;
      }
      const want = new Set(names.map(n => n.toLowerCase()));
      let found = null;
      root.traverse(o => {
        if (found || !o.isBone) return;
        const n = o.name.toLowerCase().replace(/^mixamorig:?/, '');
        if (want.has(n)) found = o;
      });
      return found;
    }
    // A coupe in the palm, stood up in world space so it does not tip with
    // the Mixamo wrist's local axes.
    function putGlassInHand(group, side, drink = M.liqCampari) {
      const hand = boneOn(group,
        side === 'l' ? 'LeftHand' : 'RightHand',
        side === 'l' ? 'hand_l' : 'hand_r');
      if (!hand) return;
      group.updateMatrixWorld(true);
      const hold = new THREE.Group();
      const glass = new THREE.Mesh(G.coupeGlass, M.crystalCut);
      glass.scale.set(0.078, 0.12, 0.078);
      const liq = new THREE.Mesh(G.cylBase, drink);
      liq.scale.set(0.046, 0.028, 0.046);
      liq.position.y = 0.055;
      hold.add(liq, glass);
      hand.add(hold);
      hold.position.set(side === 'l' ? 0.028 : -0.028, 0.09, 0.035);
      _glassInv.copy(hand.matrixWorld).invert();
      _glassUp.set(0, 1, 0);
      _glassLocal.copy(_glassUp).transformDirection(_glassInv).normalize();
      hold.quaternion.setFromUnitVectors(_glassUp, _glassLocal);
    }
    // A point in the sitter's body frame — `side` +1 is their left — from
    // the hips. They face +Z at yaw 0, so their left is +X.
    const bodyPt = (o, yaw, side, lat, up, fwd) => new THREE.Vector3(
      o.x + Math.cos(yaw) * lat * side + Math.sin(yaw) * fwd,
      o.y + up,
      o.z - Math.sin(yaw) * lat * side + Math.cos(yaw) * fwd);
    const ZERO = new THREE.Vector3();
    const sit = (i, x, seatTop, z, yaw, opts = {}) => {
      const { reach, lean, glass: glassHand, hipY = 0.13, drink, ...rest } = opts;
      const v = visitor(i, { playIdle: true, seated: true, ...rest });
      v.group.position.set(x, DECK_Y, z);
      v.group.rotation.y = yaw;
      scene.add(v.group);
      if (v.pose?.state && lean) v.pose.state.lean = lean;
      v.mixer.update(0);
      v.pose?.();
      v.group.updateMatrixWorld(true);
      const hips = rootBoneOf(v.group);
      if (hips) {
        hips.getWorldPosition(_sitHip);
        v.group.position.y += (seatTop + hipY) - _sitHip.y;
        _sitHip.y = seatTop + hipY;
      }
      // Arms last: each hand target is `[lat, up, fwd]` from where the hips
      // landed, its elbow pole a direction in the same frame.
      if (v.pose?.state && reach) {
        v.pose.state.reach = reach.map((r, k) => r && {
          hand: bodyPt(_sitHip, yaw, k ? -1 : 1, ...r.hand),
          pole: bodyPt(ZERO, yaw, k ? -1 : 1, ...r.pole),
        });
        v.pose();
        v.group.updateMatrixWorld(true);
      }
      if (glassHand) putGlassInHand(v.group, glassHand, drink);
      people.push({ ...v, kind: 'sit', baseYaw: yaw, phase: rnd() * 6.28 });
      return v;
    };
    // Someone walking a beat, back and forth along Z.
    const patrol = (i, x, y, z0, z1, yaw, opts = {}) => {
      const v = visitor(i, opts);
      v.group.position.set(x, y, z0);
      v.group.rotation.y = yaw;
      if (y >= POOL_Y - 0.25) registerPoolDeckVisitor(v.group);
      scene.add(v.group);
      people.push({
        ...v, kind: 'patrol', x, z0, z1, dir: 1,
        speed: v.speed * (0.7 + rnd() * 0.3),
      });
    };

    // Museum guests observe the models; walkers use unobstructed side aisles.
    for (let i = 0; i < 4; i++) {
      const [x, z] = museumExhibits[i];
      stand(80 + i, x + .55, DECK_Y + .02, z - 1.8, 0, { look: null });
    }
    patrol(84, -3.4, DECK_Y + .02, 4, 15.5, 0, { look: null });
    patrol(85, 3.4, DECK_Y + .02, 4, 15.5, 0, { look: null });

    // Promenade deck, both sides.
    patrol(0, SUP_X2 + 2.2, DECK_Y, -40, 40, 0);
    patrol(1, SUP_X2 + 2.6, DECK_Y, 30, -30, Math.PI);
    patrol(2, -(SUP_X2 + 2.2), DECK_Y, -34, 36, 0);
    patrol(3, -(SUP_X2 + 2.6), DECK_Y, 42, -20, Math.PI);
    stand(4, SUP_X2 + 3.0, DECK_Y, 52, Math.PI / 2);      // at the rail, forward
    stand(5, -(SUP_X2 + 3.0), DECK_Y, -52, -Math.PI / 2);

    // =========================================================================
    // Casino Royale: Staff (croupiers, dealers, barmen) & Players / Guests
    // =========================================================================
    const casinoStaff = { look: null, uniform: { shirt: 0x16161c, pants: 0x121216, shoes: 0x08080a, hat: false } };
    const casinoGuest = { look: 'modern' };
    let npcIdx = 6;

    // 1. Port Roulette Table (cx = -6.4, cz = z0 + 14.5)
    // Croupier standing cleanly behind the wheel at z0 + 17.8 (outside table geometry)
    stand(npcIdx++, -6.4, DECK_Y, CASINO_Z[0] + 17.8, Math.PI, casinoStaff);
    stand(npcIdx++, -5.2, DECK_Y, CASINO_Z[0] + 11.2, 0, casinoGuest);
    stand(npcIdx++, -7.6, DECK_Y, CASINO_Z[0] + 11.2, 0, casinoGuest);
    stand(npcIdx++, -8.8, DECK_Y, CASINO_Z[0] + 14.5, Math.PI / 2, casinoGuest);
    stand(npcIdx++, -4.0, DECK_Y, CASINO_Z[0] + 15.0, -Math.PI / 2, casinoGuest);

    // 2. Starboard Roulette Table (cx = 6.4, cz = z0 + 14.5)
    // Croupier standing cleanly behind the wheel at z0 + 17.8
    stand(npcIdx++, 6.4, DECK_Y, CASINO_Z[0] + 17.8, Math.PI, casinoStaff);
    stand(npcIdx++, 5.2, DECK_Y, CASINO_Z[0] + 11.2, 0, casinoGuest);
    stand(npcIdx++, 7.6, DECK_Y, CASINO_Z[0] + 11.2, 0, casinoGuest);
    stand(npcIdx++, 4.0, DECK_Y, CASINO_Z[0] + 14.5, Math.PI / 2, casinoGuest);
    stand(npcIdx++, 8.8, DECK_Y, CASINO_Z[0] + 15.0, -Math.PI / 2, casinoGuest);

    // 3. Salon Privé VIP High Stakes Poker Table (px = 0, pz = z0 + 25.0)
    stand(npcIdx++, 0, DECK_Y, CASINO_Z[0] + 26.8, Math.PI, casinoStaff); // VIP Dealer
    stand(npcIdx++, -1.4, DECK_Y, CASINO_Z[0] + 23.2, 0.2, casinoGuest);
    stand(npcIdx++, 0, DECK_Y, CASINO_Z[0] + 23.0, 0, casinoGuest);
    stand(npcIdx++, 1.4, DECK_Y, CASINO_Z[0] + 23.2, -0.2, casinoGuest);
    stand(npcIdx++, -3.5, DECK_Y, CASINO_Z[0] + 25.0, Math.PI / 2, casinoGuest);
    stand(npcIdx++, 3.5, DECK_Y, CASINO_Z[0] + 25.0, -Math.PI / 2, casinoGuest);

    // 4. Blackjack & Baccarat Tables (cz = z0 + 35.0)
    // Port Blackjack: Dealer & Players
    stand(npcIdx++, -6.8, DECK_Y, CASINO_Z[0] + 36.8, Math.PI, casinoStaff);
    stand(npcIdx++, -7.8, DECK_Y, CASINO_Z[0] + 33.2, 0, casinoGuest);
    stand(npcIdx++, -6.8, DECK_Y, CASINO_Z[0] + 33.0, 0, casinoGuest);
    stand(npcIdx++, -5.8, DECK_Y, CASINO_Z[0] + 33.2, 0, casinoGuest);

    // Starboard Blackjack: Dealer & Players
    stand(npcIdx++, 6.8, DECK_Y, CASINO_Z[0] + 36.8, Math.PI, casinoStaff);
    stand(npcIdx++, 5.8, DECK_Y, CASINO_Z[0] + 33.2, 0, casinoGuest);
    stand(npcIdx++, 6.8, DECK_Y, CASINO_Z[0] + 33.0, 0, casinoGuest);
    stand(npcIdx++, 7.8, DECK_Y, CASINO_Z[0] + 33.2, 0, casinoGuest);

    // 5. Slot Machine Banks
    stand(npcIdx++, -9.6, DECK_Y, CASINO_Z[0] + 8.0, -Math.PI / 2, casinoGuest);
    stand(npcIdx++, -9.6, DECK_Y, CASINO_Z[0] + 19.0, -Math.PI / 2, casinoGuest);
    stand(npcIdx++, -9.6, DECK_Y, CASINO_Z[0] + 30.0, -Math.PI / 2, casinoGuest);
    stand(npcIdx++, 9.6, DECK_Y, CASINO_Z[0] + 8.0, Math.PI / 2, casinoGuest);
    stand(npcIdx++, 9.6, DECK_Y, CASINO_Z[0] + 19.0, Math.PI / 2, casinoGuest);
    stand(npcIdx++, 9.6, DECK_Y, CASINO_Z[0] + 30.0, Math.PI / 2, casinoGuest);

    // 6. Grand Casino Royale Bar & Lounge
    stand(npcIdx++, -1.6, DECK_Y, CASINO_Z[0] + 2.3, 0, casinoStaff); // Barman 1
    stand(npcIdx++, 1.6, DECK_Y, CASINO_Z[0] + 2.3, 0, casinoStaff);  // Barman 2
    // Stool X matches `-6 + i*1.5` in the bar prop (i = 2, 4, 6). The domed
    // cushion's crown is at +0.92; seating on it exactly left the guests
    // floating a few cm clear, so they sit 6 cm lower, into the velvet.
    const BAR_STOOL_TOP = DECK_Y + 0.86;
    const BAR_STOOL_Z = CASINO_Z[0] + 4.60;
    // Arms are reached, not bent: `hand` is [out, up, forward] from the
    // hips, `pole` the way the elbow points. The counter top is 20 cm above
    // the hips and its brass edge 35 cm ahead, so a forearm laid on it has
    // its hand ~45 cm out and 23 cm up (the wrist bone sits mid-thickness);
    // the elbow flares out rather than down, or the forearm cuts the rail.
    // What people at a bar actually do: forearms on the counter, elbows out,
    // a glass between the hands — or one elbow on it and a hand on the thigh.
    const ON_BAR = (out, fwd) => ({ hand: [out, 0.23, fwd], pole: [1, -0.25, 0] });
    const ON_THIGH = { hand: [0.14, 0.07, 0.24], pole: [0.5, -0.4, -1] };
    const barGlass = (x, fwd, drink) => {
      // Stood on the counter just inside the hand, where the palm closes on it.
      const gz = BAR_STOOL_Z - fwd;
      const glass = new THREE.Mesh(G.tumblerGlass, M.crystalCut);
      glass.scale.set(0.078, 0.100, 0.078);
      glass.position.set(x, DECK_Y + 1.19, gz);
      const liq = new THREE.Mesh(G.cylBase, drink);
      liq.scale.set(0.064, 0.038, 0.064);
      liq.position.set(x, DECK_Y + 1.20, gz);
      scene.add(glass, liq);
    };
    const BAR_LEAN = 0.46;
    // Both forearms down, the drink between the hands (their right is -X
    // in the world here: they face the bar, down -Z).
    sit(npcIdx++, -3.0, BAR_STOOL_TOP, BAR_STOOL_Z, Math.PI,
      { ...casinoGuest, lean: BAR_LEAN, reach: [ON_BAR(0.07, 0.45), ON_BAR(0.10, 0.46)] });
    barGlass(-3.0 + 0.02, 0.53, M.liqWhisky);
    // One elbow on the bar round a glass, the other hand on the thigh.
    sit(npcIdx++, 0.0, BAR_STOOL_TOP, BAR_STOOL_Z, Math.PI,
      { ...casinoGuest, lean: BAR_LEAN * 0.8, reach: [ON_BAR(0.06, 0.45), ON_THIGH] });
    barGlass(0.0 + 0.03, 0.52, M.liqCampari);
    sit(npcIdx++, 3.0, BAR_STOOL_TOP, BAR_STOOL_Z, Math.PI,
      { ...casinoGuest, lean: BAR_LEAN, reach: [ON_BAR(0.12, 0.44), ON_BAR(0.05, 0.46)] });
    barGlass(3.0 - 0.02, 0.52, M.liqChampagne);
    // Chesterfields: seat box 1.2 m deep centred at z0+4.2 (front at +4.8),
    // 48 cm thick. Sit on the front half, hips well above the cushion, or
    // the torso reads as standing through the backrest. Inboard of centre
    // so they are on the open end, not buried in the corner.
    const LOUNGE_SEAT_TOP = DECK_Y + 0.56;
    const LOUNGE_Z = CASINO_Z[0] + 4.42;
    // A coupe held at the chest, elbow tucked against the ribs; the free
    // hand rests on the thigh.
    const HOLD_GLASS = { hand: [0.10, 0.31, 0.25], pole: [0.4, -1, -0.6] };
    sit(npcIdx++, -8.55, LOUNGE_SEAT_TOP, LOUNGE_Z, 0.12, { ...casinoGuest, lean: 0.05,
      reach: [ON_THIGH, HOLD_GLASS], glass: 'r', drink: M.liqChampagne, hipY: 0.24 });
    sit(npcIdx++, 8.55, LOUNGE_SEAT_TOP, LOUNGE_Z, -0.12, { ...casinoGuest, lean: 0.05,
      reach: [HOLD_GLASS, ON_THIGH], glass: 'l', drink: M.liqCampari, hipY: 0.24 });

    // 7. Casino Floor Patrolling server & walker
    patrol(npcIdx++, -2.2, DECK_Y, CASINO_Z[0] + 10, CASINO_Z[0] + 38, 0, casinoStaff);
    patrol(npcIdx++, 2.2, DECK_Y, CASINO_Z[0] + 38, CASINO_Z[0] + 12, Math.PI, casinoGuest);

    // =========================================================================
    // The ballroom. Guests are eight Mixamo characters with their own faces
    // and clothes — Joe in a suit, Louise and Martha in tailoring, and so on.
    // Recolouring the two RPM rigs as "white tie" left a clone army in white
    // t-shirts. The quartet is still `stand(1)` on the RPM man, untouched.
    // Stewards stay on that black uniform so they read with the band.
    // =========================================================================
    const steward = { look: null, uniform: { shirt: 0x16161c, pants: 0x121216, shoes: 0x08080a, hat: false } };
    const Bg = i => (ballCast.length ? ballCast : guests)[i % (ballCast.length || guests.length)];

    // -------------------------------------------------------------------------
    // Spectators. Xbot's idle is little more than breathing, so on its own the
    // room stood like a waxworks while the quartet played. Layered on top of
    // it, every frame: the body turned to the stage, a sway on the band's
    // clock (112 bpm), a head that follows the players and now and then looks
    // at a neighbour, a nod on the beat for some, and what the hands are
    // doing — clasped, behind the back, round a coupe, or left to the idle.
    // When the recording loops the piece has "ended", and the room applauds.
    // -------------------------------------------------------------------------
    const SPEC_BEAT = 60 / 112;                  // the band's clock, see below
    const STAGE_LOOK = [-3.75, -1.4, 1.6, 5.55].map(x =>
      new THREE.Vector3(x, band.stageY + 1.15, band.SZ + 1.0));
    const STAGE_MID = new THREE.Vector3(0.9, band.stageY + 1.15, band.SZ + 1.0);
    const UP = new THREE.Vector3(0, 1, 0);
    const _sq = new THREE.Quaternion(), _sw = new THREE.Quaternion();
    const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3();
    const _sh = new THREE.Vector3(), _sp = new THREE.Vector3(), _st = new THREE.Vector3();
    // Rotate a bone about a WORLD axis, on top of whatever the clip left:
    // local' = parent⁻¹ · R · parent · local.
    function turnBone(bone, axis, angle) {
      if (!bone || !angle) return;
      bone.parent.getWorldQuaternion(_sq);
      _sw.setFromAxisAngle(axis, angle);
      bone.quaternion.premultiply(_sq).premultiply(_sw).premultiply(_sq.invert());
    }
    const wrapPI = a => Math.atan2(Math.sin(a), Math.cos(a));
    // Where the recording is, so applause lands on its loop point. Falls back
    // to a 90 s cycle while the music is not playing (not loaded, or muted).
    function musicClock(t) {
      const m = ballroomMusic;
      const D = m?.buffer?.duration;
      if (m?.isPlaying && D) {
        const pos = m._progress + Math.max(0, m.context.currentTime - m._startedAt) * m.playbackRate;
        return { pos: pos % D, D };
      }
      return { pos: t % 90, D: 90 };
    }
    // 0 → 1 → 0 over the applause, seconds relative to the loop point.
    // `window.__cruiseClap()` starts one now, for checking it without
    // waiting out a 3'46" recording.
    let clapAt = -1e9, specT = 0;
    window.__cruiseClap = () => { clapAt = specT; };
    function applause(t, delay, len) {
      specT = t;
      const { pos, D } = musicClock(t);
      let u = (pos > D - 1 ? pos - D : pos) - delay;
      if (u < 0 || u > len) u = t - clapAt - delay;
      if (u < 0 || u > len) return 0;
      const s = x => x * x * (3 - 2 * x);
      return Math.min(s(Math.min(1, u / 0.35)), s(Math.min(1, (len - u) / 0.6)));
    }
    const coupeFor = () => {
      const hold = new THREE.Group();
      const glass = new THREE.Mesh(G.coupeGlass, M.crystalCut);
      glass.scale.set(0.078, 0.12, 0.078);
      const liq = new THREE.Mesh(G.cylBase, M.liqChampagne);
      liq.scale.set(0.046, 0.028, 0.046);
      liq.position.y = 0.055;
      hold.add(liq, glass);
      scene.add(hold);
      return hold;
    };
    const spectators = [];
    function spectate(p, style) {
      const g = p.group;
      const arms = armReach(g);
      const hips = boneOn(g, 'Hips'), chest = boneOn(g, 'Spine2');
      const bones = {
        spine: boneOn(g, 'Spine'), spine1: boneOn(g, 'Spine1'), chest,
        neck: boneOn(g, 'Neck'), head: boneOn(g, 'Head'),
        palm: [boneOn(g, 'LeftHandMiddle1'), boneOn(g, 'RightHandMiddle1')],
      };
      if (!arms || !hips || !chest) return;
      const glassSide = rnd() < 0.5 ? 0 : 1;
      const S = {
        style, yaw: g.rotation.y,
        sway: 0.012 + rnd() * 0.035, swayPh: rnd() * 6.28,
        nod: rnd() < 0.4 ? 0.03 + rnd() * 0.035 : 0,
        shift: 5 + rnd() * 5, shiftPh: rnd() * 6.28,
        look: STAGE_LOOK[Math.floor(rnd() * STAGE_LOOK.length)].clone(),
        nextGlance: rnd() * 6, headYaw: 0, headPitch: 0,
        claps: style !== 'glass' && rnd() < 0.88,
        clapDelay: rnd() * 0.9, clapLen: 3.6 + rnd() * 1.6,
        clapHz: 2.6 + rnd() * 1.1, clapPh: rnd() * 6.28,
        glass: style === 'glass' ? coupeFor() : null, glassSide,
        last: null,
      };
      const restQ = [0, 1].map(() => [new THREE.Quaternion(), new THREE.Quaternion()]);
      spectators.push({ p, S });
      p.kind = 'play';
      p.play = t => {
        const dt = S.last == null ? 0.016 : Math.min(0.25, Math.max(0, t - S.last));
        S.last = t;
        const b = t / SPEC_BEAT;
        const yaw = S.yaw;
        const fwd = _sa.set(Math.sin(yaw), 0, Math.cos(yaw));
        const left = _sb.set(Math.cos(yaw), 0, -Math.sin(yaw));
        const w = S.claps ? applause(t, S.clapDelay, S.clapLen) : 0;

        // Upper body: a sway every two beats, and a slow weight shift.
        turnBone(bones.spine1, fwd, S.sway * Math.sin(Math.PI * b + S.swayPh) * (1 - 0.6 * w));
        turnBone(bones.spine, fwd, 0.022 * Math.sin(t * 6.28 / S.shift + S.shiftPh));
        turnBone(bones.spine, UP, 0.03 * Math.sin(t * 6.28 / (S.shift * 1.7) + S.swayPh));

        // Gaze: mostly the players, sometimes a neighbour or the room.
        if (t > S.nextGlance) {
          const r = rnd();
          if (r < 0.72 || w > 0) S.look.copy(STAGE_LOOK[Math.floor(rnd() * STAGE_LOOK.length)]);
          else if (r < 0.9 && S.partner) S.partner.group.getWorldPosition(S.look).setY(g.position.y + 1.55);
          else S.look.set(g.position.x + (rnd() - 0.5) * 16, g.position.y + 1.3 + rnd() * 1.5, g.position.z + (rnd() - 0.3) * 10);
          S.nextGlance = t + 2.2 + rnd() * 4.5;
        }
        if (w > 0.2) S.look.lerp(STAGE_MID, 0.1);
        const dx = S.look.x - g.position.x, dz = S.look.z - g.position.z;
        const wantYaw = THREE.MathUtils.clamp(wrapPI(Math.atan2(dx, dz) - yaw), -1.1, 1.1);
        const wantPitch = -Math.atan2(S.look.y - (g.position.y + 1.55), Math.hypot(dx, dz)) * 0.7;
        const k = 1 - Math.exp(-dt * 3.2);
        S.headYaw += (wantYaw - S.headYaw) * k;
        S.headPitch += (wantPitch - S.headPitch) * k;
        turnBone(bones.chest, UP, S.headYaw * 0.2);
        turnBone(bones.neck, UP, S.headYaw * 0.35);
        turnBone(bones.head, UP, S.headYaw * 0.45);
        const gaze = yaw + S.headYaw;
        _sc.set(Math.cos(gaze), 0, -Math.sin(gaze));  // the head's own left
        const beatNod = S.nod * Math.pow(Math.max(0, Math.cos(Math.PI * 2 * b)), 3) * (1 - w);
        turnBone(bones.head, _sc, S.headPitch + beatNod);

        // Hands. Rest pose first (IK, or the idle's for 'loose'), then the
        // clap pose, then blend the two per bone so nothing pops.
        g.updateMatrixWorld(true);
        const hipsP = hips.getWorldPosition(_sh);
        for (let i = 0; i < 2; i++) {
          const side = i === 0 ? 1 : -1;
          const up = arms.upper[i], lo = arms.lower[i];
          if (!up || !lo) continue;
          let posed = true;
          if (style === 'clasp') {
            _st.copy(hipsP).addScaledVector(fwd, 0.21).addScaledVector(left, side * 0.05).y -= 0.03;
            _sp.copy(left).multiplyScalar(side * 0.7).addScaledVector(fwd, -0.4).y -= 0.3;
          } else if (style === 'behind') {
            _st.copy(hipsP).addScaledVector(fwd, -0.15).addScaledVector(left, side * 0.05).y += 0.02;
            _sp.copy(left).multiplyScalar(side).addScaledVector(fwd, -0.7);
          } else if (style === 'glass' && i === S.glassSide) {
            up.getWorldPosition(_st).addScaledVector(fwd, 0.3).addScaledVector(left, -side * 0.03).y -= 0.2;
            _sp.copy(left).multiplyScalar(side * 0.35).addScaledVector(fwd, -0.3).y -= 1;
          } else posed = false;
          if (posed) arms.reach(i, _st, _sp);
          restQ[i][0].copy(up.quaternion);
          restQ[i][1].copy(lo.quaternion);
          if (w > 0) {
            const gap = 0.012 + 0.085 * Math.max(0, Math.sin(t * 6.28 * S.clapHz + S.clapPh));
            chest.getWorldPosition(_st).addScaledVector(fwd, 0.29).addScaledVector(left, side * gap).y -= 0.03;
            _sp.copy(left).multiplyScalar(side).y -= 0.9;
            arms.reach(i, _st, _sp);
            _sq.copy(up.quaternion);
            up.quaternion.slerpQuaternions(restQ[i][0], _sq, w);
            _sq.copy(lo.quaternion);
            lo.quaternion.slerpQuaternions(restQ[i][1], _sq, w);
          }
        }
        // The coupe stays upright in the palm, whatever the wrist is doing.
        if (S.glass) {
          g.updateMatrixWorld(true);
          const palm = bones.palm[S.glassSide] ?? arms.hand[S.glassSide];
          if (palm) {
            palm.getWorldPosition(S.glass.position);
            S.glass.position.addScaledVector(fwd, 0.015).y -= 0.05;
          }
        }
      };
    }

    const ballStand = (i, x, y, z, yaw, style) => {
      const g = Bg(i);
      const v = makeVisitor(g.scene, g.walkClip, rnd, {
        guest: g, idleClip: g.idleClip, look: null, playIdle: true,
      });
      // Everyone faces the stage; couples keep a quarter turn toward each
      // other (the sign of their authored yaw says which way that is).
      const stageYaw = Math.atan2(STAGE_MID.x - x, STAGE_MID.z - z);
      const face = stageYaw + Math.sign(wrapPI(yaw - stageYaw)) * 0.32;
      v.group.position.set(x, y, z);
      v.group.rotation.y = face;
      v.mixer.update(0);
      v.group.updateMatrixWorld(true);
      const floor = new THREE.Box3().setFromObject(v.group);
      v.group.position.y += y - floor.min.y;
      scene.add(v.group);
      const p = { ...v, kind: 'idle', baseYaw: face, phase: rnd() * 6.28 };
      people.push(p);
      spectate(p, style ?? ['clasp', 'behind', 'glass', 'loose'][Math.floor(rnd() * 4)]);
      return p;
    };
    // Couples: each one looks at the other when not watching the band.
    const couple = (a, b) => {
      const sa = spectators.find(s => s.p === a)?.S, sb = spectators.find(s => s.p === b)?.S;
      if (sa) sa.partner = b;
      if (sb) sb.partner = a;
    };

    const B0 = BALL_Z[0];
    let ballI = 0;
    // Two couples out on the parquet, under the dome.
    couple(ballStand(ballI++, -1.6, DECK_Y + 0.02, B0 + 18.4, 0.5, 'clasp'),
      ballStand(ballI++, -0.5, DECK_Y + 0.02, B0 + 19.1, Math.PI + 0.5, 'glass'));
    couple(ballStand(ballI++, 2.6, DECK_Y + 0.02, B0 + 21.4, -0.9, 'behind'),
      ballStand(ballI++, 3.5, DECK_Y + 0.02, B0 + 22.3, Math.PI - 0.9, 'loose'));
    // A third couple further aft, and someone watching from the floor edge.
    couple(ballStand(ballI++, -3.4, DECK_Y + 0.02, B0 + 13.6, 2.4, 'glass'),
      ballStand(ballI++, -4.2, DECK_Y + 0.02, B0 + 14.4, 2.4 + Math.PI, 'clasp'));
    ballStand(ballI++, 6.9, DECK_Y, B0 + 16.0, -Math.PI / 2, 'behind');

    // At the tables, port and starboard — glass in hand, more often than not.
    couple(ballStand(ballI++, -9.6, DECK_Y, B0 + 4.5, Math.PI / 2, 'glass'),
      ballStand(ballI++, -10.9, DECK_Y, B0 + 3.2, 0, 'loose'));
    ballStand(ballI++, -9.6, DECK_Y, B0 + 11.5, Math.PI / 2, 'glass');
    ballStand(ballI++, -12.1, DECK_Y, B0 + 18.5, -Math.PI / 2, 'clasp');
    couple(ballStand(ballI++, 9.6, DECK_Y, B0 + 11.5, -Math.PI / 2, 'loose'),
      ballStand(ballI++, 10.9, DECK_Y, B0 + 10.2, Math.PI, 'glass'));
    ballStand(ballI++, 9.6, DECK_Y, B0 + 25.5, -Math.PI / 2, 'behind');
    ballStand(ballI++, 12.1, DECK_Y, B0 + 4.5, Math.PI / 2, 'glass');

    // Two people at the balustrade by the door, looking down the room.
    ballStand(ballI++, -5.1, DECK_Y, B0 + 2.1, 0, 'behind');
    ballStand(ballI++, 5.1, DECK_Y, B0 + 2.1, 0.3, 'clasp');

    // The band, on the stage. Hands are reached to points ON the instrument
    // every frame (customRig's `reach`): joint angles on the Mixamo shoulder
    // threw the arms out into the air, and nothing held the hands on the keys,
    // the neck or the bow. All four play off one clock, 112 to the minute.
    const BEAT = 60 / 112;
    const { stageY, SZ, piano, drums } = band;
    const _loc = new THREE.Vector3();
    const smooth = u => u * u * (3 - 2 * u);
    // Lift of a stick or a hand between the hits of a four-beat pattern:
    // zero on each hit, highest half-way to the next.
    function strokeLift(b, pattern, max) {
      const bar = ((b % 4) + 4) % 4;
      let prev = pattern[pattern.length - 1] - 4, next = pattern[0] + 4;
      for (const h of pattern) if (h <= bar) prev = h;
      for (let i = pattern.length - 1; i >= 0; i--) if (pattern[i] > bar) next = pattern[i];
      const span = next - prev;
      return max * Math.min(1, span) * Math.pow(Math.sin(Math.PI * (bar - prev) / span), 0.8);
    }
    const frameAt = (x, z, yaw) => {
      const f = new THREE.Group();
      f.position.set(x, stageY, z);
      f.rotation.y = yaw;
      scene.add(f);
      f.updateMatrixWorld(true);
      return f;
    };
    // `frame` is the object whose axes the poles are written in.
    const setReach = (r, obj, x, y, z, frame, px, py, pz) => {
      r.hand.copy(obj.localToWorld(_loc.set(x, y, z)));
      r.pole.set(px, py, pz).transformDirection(frame.matrixWorld);
    };
    function musician(x, z, yaw, state) {
      stand(1, x, stageY, z, yaw, steward);
      const p = people[people.length - 1];
      const pose = p?.group ? customRig(p.group) : null;
      if (!pose) return null;
      Object.assign(pose.state, state);
      p.mixer.update(0);
      pose();
      p.group.updateMatrixWorld(true);
      p.pose = pose;
      p.kind = 'play';
      return p;
    }
    // Onto a seat: drop the hips onto the cushion, then fit the knee so the
    // soles reach the floor — knee-to-sole on these rigs is no chair's height.
    function seatOn(p, seatTop) {
      const hips = rootBoneOf(p.group);
      if (!hips) return;
      hips.getWorldPosition(_loc);
      p.group.position.y += seatTop + 0.1 - _loc.y;
      const s = p.pose.state;
      const feet = [boneOn(p.group, 'LeftFoot'), boneOn(p.group, 'RightFoot')].filter(Boolean);
      let best = s.knee.slice(), err = Infinity;
      for (let k = -0.5; k >= -1.9; k -= 0.05) {
        s.knee = [k, k];
        p.pose();
        p.group.updateMatrixWorld(true);
        let e = 0;
        for (const f of feet) e += Math.abs(f.getWorldPosition(_loc).y - (stageY + 0.09));
        if (e < err) { err = e; best = [k, k]; }
      }
      s.knee = best;
      p.pose();
    }
    const twoArms = () => [
      { hand: new THREE.Vector3(), pole: new THREE.Vector3() },
      { hand: new THREE.Vector3(), pole: new THREE.Vector3() },
    ];

    // Piano: seated on the bench, comping on 2 and 4 with the left hand,
    // a swung line in the right.
    {
      piano.getWorldPosition(_loc);
      const p = musician(_loc.x, _loc.z, piano.rotation.y, {
        hip: [1.32, 1.32], knee: [-1.2, -1.2], spread: 0.12, ankle: 0.1, lean: 0.14,
      });
      if (p) {
        seatOn(p, piano.position.y + piano.userData.seatTop);
        const s = p.pose.state;
        s.reach = twoArms();
        const H = PIANO_HANDS;
        const COMP = [1, 3], LINE = [0, 0.67, 1, 1.67, 2, 2.67, 3, 3.67];
        p.play = t => {
          const b = t / BEAT;
          const xl = (H.bass[0] + H.bass[1]) / 2 + 0.08 * Math.sin(Math.PI * b / 8);
          const xr = (H.treble[0] + H.treble[1]) / 2 + 0.12 * Math.sin(Math.PI * b / 8 + 1.1)
            + 0.04 * Math.sin(Math.PI * b / 1.35);
          setReach(s.reach[0], piano, xl, H.wristY + strokeLift(b, COMP, 0.05), H.wristZ, piano, 1, -0.7, -0.5);
          setReach(s.reach[1], piano, xr, H.wristY + strokeLift(b, LINE, 0.025), H.wristZ + 0.02, piano, -1, -0.7, -0.5);
          s.lean = 0.14 + 0.03 * Math.sin(Math.PI * b / 4);
          s.head = [0.32 + 0.04 * Math.sin(Math.PI * b), 0.05 * Math.sin(Math.PI * b / 8)];
        };
      }
    }

    // Drums: seated on the throne; swing on the ride, the backbeat on the
    // snare, kick on 1 and 3, the hi-hat foot on 2 and 4.
    {
      drums.getWorldPosition(_loc);
      const p = musician(_loc.x, _loc.z, drums.rotation.y, {
        hip: [1.28, 1.28], knee: [-1.2, -1.2], spread: 0.3, ankle: 0.1, lean: 0.16,
      });
      if (p) {
        seatOn(p, drums.position.y + drums.userData.seatTop);
        const s = p.pose.state;
        const hip0 = s.hip.slice();
        s.reach = twoArms();
        const sticks = [bandKit.stick(), bandKit.stick()];
        scene.add(...sticks);
        const RIDE = [0, 1, 1.67, 2, 3, 3.67], SNARE = [1, 3, 3.67];
        const hands = [
          { hit: DRUM_HITS.snare, wrist: new THREE.Vector3(0.20, 0.83, 0.08), pat: SNARE, lift: 0.16, pole: [1, -0.8, -0.3] },
          { hit: DRUM_HITS.ride, wrist: new THREE.Vector3(-0.28, 0.98, 0.20), pat: RIDE, lift: 0.10, pole: [-1, -0.8, -0.3] },
        ];
        const T = new THREE.Vector3(), W = new THREE.Vector3(), dir = new THREE.Vector3();
        const X = new THREE.Vector3(1, 0, 0);
        p.play = t => {
          const b = t / BEAT;
          hands.forEach((h, i) => {
            const lift = strokeLift(b, h.pat, h.lift);
            T.set(h.hit.x, h.hit.y + lift, h.hit.z - lift * 0.3);
            W.set(h.wrist.x, h.wrist.y + lift * 0.35, h.wrist.z);
            setReach(s.reach[i], drums, W.x, W.y, W.z, drums, ...h.pole);
            drums.localToWorld(T);
            dir.subVectors(T, s.reach[i].hand).normalize();
            sticks[i].position.copy(T).addScaledVector(dir, -0.21);
            sticks[i].quaternion.setFromUnitVectors(X, dir);
          });
          const kick = Math.pow(Math.max(0, Math.cos(Math.PI * b)), 6);
          const hat = Math.pow(Math.max(0, -Math.cos(Math.PI * b)), 6);
          s.hip = [hip0[0] + 0.07 * (1 - hat), hip0[1] + 0.07 * (1 - kick)];
          s.lean = 0.16 + 0.02 * Math.cos(2 * Math.PI * b);
          s.head = [0.18 + 0.06 * Math.pow(Math.max(0, Math.cos(2 * Math.PI * b)), 2), 0];
        };
      }
    }

    // Double bass: standing behind the instrument, a walking line, one
    // pizzicato per beat.
    {
      const x = -1.7, z = SZ + 0.45, yaw = Math.PI - 0.2;
      const p = musician(x, z, yaw, {
        hip: [0.06, 0.10], knee: [-0.10, -0.14], spread: 0.10, ankle: 0.03, lean: 0.12,
      });
      if (p) {
        const frame = frameAt(x, z, yaw);
        const bass = bandKit.bass();
        bass.scale.setScalar(0.9);
        bass.position.set(0.22, 0.30, 0.14);
        bass.rotation.set(-0.12, -0.3, -0.04);
        frame.add(bass);
        bass.updateMatrixWorld(true);
        const s = p.pose.state;
        const knee0 = s.knee.slice();
        s.reach = twoArms();
        const WALK = [0, 1, 2, 1, 3, 2, 1, -1];
        p.play = t => {
          const b = t / BEAT;
          const u = ((b % 1) + 1) % 1;
          const sweep = u < 0.18 ? Math.sin(u / 0.18 * Math.PI / 2) : 0.5 * (1 + Math.cos(Math.PI * (u - 0.18) / 0.82));
          const n = Math.floor(b);
          const from = WALK[((n - 1) % 8 + 8) % 8], to = WALK[n % 8];
          const note = from + (to - from) * smooth(Math.min(1, u / 0.15));
          setReach(s.reach[0], bass, 0.075, 1.40 - note * 0.035, 0.19, frame, 1, -0.4, -0.5);
          setReach(s.reach[1], bass, -0.10 - 0.07 * sweep, 0.80 + 0.02 * sweep, 0.36 + 0.02 * sweep, frame, -1, -0.5, -0.7);
          s.lean = 0.12 + 0.02 * Math.sin(2 * Math.PI * b);
          s.knee = [knee0[0], knee0[1] - 0.05 * (1 + Math.cos(2 * Math.PI * b)) / 2];
          s.head = [0.14 + 0.05 * Math.pow(Math.max(0, Math.cos(2 * Math.PI * b)), 2), -0.12];
        };
      }
    }

    // Violin: under the chin on the left collarbone, scroll forward-left, top
    // tipped to the bow side. One bow stroke every two beats.
    {
      const x = 0.45, z = SZ - 0.9, yaw = Math.PI + 0.12;
      const p = musician(x, z, yaw, {
        hip: [0.03, 0.05], knee: [-0.05, -0.08], spread: 0.08, ankle: 0.02, lean: 0.05,
      });
      const neckBone = p && boneOn(p.group, 'Neck');
      if (p && neckBone) {
        const frame = frameAt(x, z, yaw);
        const neck = frame.worldToLocal(neckBone.getWorldPosition(new THREE.Vector3()));
        const yAx = new THREE.Vector3(0.6, -0.04, 0.8).normalize();
        const zAx = new THREE.Vector3(-0.4, 0.92, 0).projectOnPlane(yAx).normalize();
        const xAx = new THREE.Vector3().crossVectors(yAx, zAx);
        const violin = bandKit.violin();
        violin.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
        violin.position.copy(neck).add(new THREE.Vector3(0.04, -0.01, 0.07));
        frame.add(violin);
        frame.updateMatrixWorld(true);
        (boneOn(p.group, 'Spine2') || p.group).attach(violin);
        const bow = bandKit.bow(false);
        violin.add(bow);
        // Stick along -X of the violin (frog on the player's right), hair
        // down towards the strings.
        bow.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
          new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));
        const s = p.pose.state;
        s.reach = twoArms();
        const SHIFT = [0, 0.025, 0, 0.045];
        // The bow crosses the strings between the bridge and the fingerboard.
        const { bridgeTop, nut } = violin.userData;
        const CY = 0.19, CZ = bridgeTop.z + (nut.z - bridgeTop.z) * (CY - bridgeTop.y) / (nut.y - bridgeTop.y);
        p.play = t => {
          const b = t / BEAT;
          const along = 0.32 - 0.18 * Math.cos(Math.PI * b / 2);
          bow.position.set(along - 0.34, CY, CZ + 0.0115);
          const bar = Math.floor(b / 4);
          const u = (b / 4) - bar;
          const from = SHIFT[((bar - 1) % 4 + 4) % 4], to = SHIFT[bar % 4];
          const pos = from + (to - from) * smooth(Math.min(1, u / 0.1)) + 0.003 * Math.sin(t * 34);
          setReach(s.reach[0], violin, -0.03, 0.455 - pos, 0.04, frame, -0.3, -1, 0);
          setReach(s.reach[1], violin, along + 0.07, CY, CZ + 0.04, frame, -1, -0.25, -0.1);
          s.lean = 0.05 + 0.03 * Math.sin(Math.PI * b / 4);
          s.head = [0.22, -0.3];
        };
      }
    }

    // Stewards working the room, fore and aft down the port and starboard
    // aisles — the aisles are clear of the arcade at |x| = 12.
    patrol(npcIdx++, -12.0, DECK_Y, B0 + 4, B0 + 30, 0, steward);
    patrol(npcIdx++, 12.0, DECK_Y, B0 + 30, B0 + 4, Math.PI, steward);

    // Atrium: the purser behind the desk, and someone waiting.
    stand(npcIdx++, 6.5, DECK_Y, 1.38, Math.PI);
    stand(npcIdx++, 4.5, DECK_Y, -4.0, Math.PI / 2);

    // Pool deck.
    stand(npcIdx++, 0, POOL_Y, 16.6, 0);                          // barman at the Lido
    stand(npcIdx++, -3.0, POOL_Y, 16.0, Math.PI);
    stand(npcIdx++, 7.2, POOL_Y, -1.0, -Math.PI / 2);
    patrol(npcIdx++, 11.5, POOL_Y, -20, 30, 0);

    // =========================================================================
    // The theatre's house. Built now, with everybody else, and kept hidden
    // until the kabuki starts — forty rigs is three seconds of cloning and
    // skinning, and doing it at the moment the player sits down would spend
    // that on the one beat of the evening that has to be clean.
    //
    // Seats come from cruiseOpera.js. Nothing here knows where a chair is:
    // the room files its own seating plan, so a chair cannot be moved without
    // whoever is sitting on it moving too.
    // =========================================================================
    const operaAudience = [];
    if (operaCast.length) {
      const _hip = new THREE.Vector3();
      const FOCUS = kabuki.focus;
      // Who sits where. A theatre fills from the middle of the stalls: the
      // front rows and the centre before the corners, and the balcony's front
      // row before anything behind it. Taken as "every seat within so many
      // metres" the room filled as a solid block and looked like a diagram.
      const chosen = [];
      const stalls = artsOpera.seats.filter(s => s.tier === 'parterre');
      const balcony = artsOpera.seats.filter(s => s.tier === 'balcony');
      // Rows come out of the builder in order, so bucket on z.
      const rowsOf = list => {
        const rows = new Map();
        for (const seat of list) {
          const key = seat.z.toFixed(1);
          if (!rows.has(key)) rows.set(key, []);
          rows.get(key).push(seat);
        }
        return [...rows.values()].map(r => r.sort((a, b) => a.x - b.x));
      };
      rowsOf(stalls).forEach((row, r) => {
        // Nearer the stage is fuller, and each row is offset against the one
        // in front so nobody sits directly behind anybody.
        const take = r < 3 ? 2 : r < 6 ? 3 : 4;
        row.forEach((seat, i) => {
          if (Math.abs(seat.x) > 6.4) return;
          if ((i + r) % take) return;
          chosen.push(seat);
        });
      });
      rowsOf(balcony).forEach((row, r) => row.forEach((seat, i) => {
        if (r > 0 || Math.abs(seat.x) > 4.6 || (i + r) % 3) return;
        chosen.push(seat);
      }));

      // Head, hands and the gaze, per spectator.
      const _fwd = new THREE.Vector3(), _left = new THREE.Vector3();
      const _look = new THREE.Vector3(), _hand = new THREE.Vector3();
      const _pole = new THREE.Vector3(), _chest = new THREE.Vector3();
      const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
      let ci = 0;
      for (const seat of chosen) {
        const rig = operaCast[ci % operaCast.length];
        ci++;
        const v = makeVisitor(rig.scene, rig.walkClip, rnd, {
          guest: rig, idleClip: rig.idleClip, look: null,
          playIdle: true, seated: true,
        });
        // The chair is turned toward downstage centre, so its sitter is too.
        const yaw = Math.PI + seat.yaw;
        v.group.position.set(seat.x, seat.floorY, seat.z);
        v.group.rotation.y = yaw;
        v.mixer.update(0);
        v.pose?.();
        v.group.updateMatrixWorld(true);
        const hips = rootBoneOf(v.group);
        if (hips) {
          hips.getWorldPosition(_hip);
          v.group.position.y += (seat.y + 0.11) - _hip.y;
        }
        v.group.visible = false;
        scene.add(v.group);
        const arms = armReach(v.group);
        const bones = {
          chest: boneOn(v.group, 'Spine2'), spine: boneOn(v.group, 'Spine1'),
          neck: boneOn(v.group, 'Neck'), head: boneOn(v.group, 'Head'),
        };
        const S = {
          yaw, headYaw: 0, headPitch: 0,
          sway: 0.010 + rnd() * 0.022, swayPh: rnd() * 6.28,
          shift: 6 + rnd() * 6,
          claps: rnd() < 0.93, clapDelay: rnd() * 0.7,
          clapHz: 2.7 + rnd() * 1.2, clapPh: rnd() * 6.28,
          glance: rnd() * 5, target: FOCUS.clone(), last: null,
        };
        const rest = [[new THREE.Quaternion(), new THREE.Quaternion()],
          [new THREE.Quaternion(), new THREE.Quaternion()]];
        const seatedPose = v.pose;
        const p = {
          ...v, kind: 'play', baseYaw: yaw, seat, hidden: true,
          // The seated pose is applied INSIDE play(), not left on `pose` for
          // tickPeople to run afterwards: it runs after play() there, and it
          // put the legs, the spine and both arms back where it found them —
          // which wiped out every head turn and every clap in the house.
          pose: null,
          // A seated audience does not need sixty poses a second: the whole
          // room is inside the player's twenty-four metres and would
          // otherwise run at frame rate, forty skeletons at once.
          minInterval: 1 / 24,
        };
        p.play = t => {
          seatedPose?.();
          const dt = S.last == null ? 0.04 : Math.min(0.25, Math.max(0, t - S.last));
          S.last = t;
          const g = p.group;
          const w = S.claps ? operaApplause(S.clapDelay) : 0;
          _fwd.set(Math.sin(S.yaw), 0, Math.cos(S.yaw));
          _left.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
          // The body: a breath and a slow shift of weight in the seat.
          turnBone(bones.spine, _fwd, S.sway * Math.sin(t * 0.9 + S.swayPh) * (1 - 0.7 * w));
          turnBone(bones.spine, UP, 0.02 * Math.sin(t / S.shift * 6.28 + S.swayPh));
          // The gaze. Mostly the stage; now and then a neighbour or the box.
          if (t > S.glance) {
            S.target.copy(FOCUS);
            if (w < 0.1 && rnd() < 0.3)
              S.target.set(g.position.x + (rnd() - 0.5) * 7,
                g.position.y + 0.9 + rnd() * 1.2, g.position.z - 2 - rnd() * 5);
            S.glance = t + 2.5 + rnd() * 5;
          }
          if (w > 0.2) S.target.copy(FOCUS);
          _look.copy(S.target);
          const dx = _look.x - g.position.x, dz = _look.z - g.position.z;
          const want = THREE.MathUtils.clamp(
            wrapPI(Math.atan2(dx, dz) - S.yaw), -1.0, 1.0);
          const pitch = -Math.atan2(_look.y - (g.position.y + 1.15),
            Math.hypot(dx, dz)) * 0.75;
          const k = 1 - Math.exp(-dt * 3);
          S.headYaw += (want - S.headYaw) * k;
          S.headPitch += (pitch - S.headPitch) * k;
          turnBone(bones.chest, UP, S.headYaw * 0.2);
          turnBone(bones.neck, UP, S.headYaw * 0.35);
          turnBone(bones.head, UP, S.headYaw * 0.45);
          const gaze = S.yaw + S.headYaw;
          _chest.set(Math.cos(gaze), 0, -Math.sin(gaze));
          turnBone(bones.head, _chest, S.headPitch);
          if (!arms || w <= 0) return;
          // Applause. Both hands to the middle of the chest, a gap that
          // opens and shuts, blended in over the idle so nothing pops.
          g.updateMatrixWorld(true);
          bones.chest?.getWorldPosition(_chest);
          const gap = 0.012 + 0.08 * Math.max(0, Math.sin(t * 6.28 * S.clapHz + S.clapPh));
          for (let i = 0; i < 2; i++) {
            const up = arms.upper[i], lo = arms.lower[i];
            if (!up || !lo) continue;
            rest[i][0].copy(up.quaternion);
            rest[i][1].copy(lo.quaternion);
            const side = i === 0 ? 1 : -1;
            _hand.copy(_chest).addScaledVector(_fwd, 0.27)
              .addScaledVector(_left, side * gap);
            _hand.y -= 0.02;
            _pole.copy(_left).multiplyScalar(side);
            _pole.y -= 0.9;
            arms.reach(i, _hand, _pole);
            _qa.copy(up.quaternion);
            up.quaternion.slerpQuaternions(rest[i][0], _qa, w);
            _qb.copy(lo.quaternion);
            lo.quaternion.slerpQuaternions(rest[i][1], _qb, w);
          }
        };
        people.push(p);
        operaAudience.push(p);
      }
      console.log('[cruise] opera audience seated:', operaAudience.length);
    }
    operaHouse.audience = operaAudience;
  }
  for (const p of people) {
    if (p.mixer) cruiseMixers.push(p.mixer);
    if (!p.group) continue;
    const sk = [];
    const bonesToMerge = [];
    p.group.traverse(o => {
      if (o.isSkinnedMesh) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        o.computeBoundingSphere?.();
        if (o.boundingSphere) {
          o.boundingSphere.radius = Math.max(o.boundingSphere.radius || 0, 2.2);
        }
        o.frustumCulled = true;
        sk.push(o);
      } else if (o.isBone && o.children.length > 0) {
        let meshKids = 0;
        o.traverse(c => { if (c.isMesh && !c.isSkinnedMesh) meshKids++; });
        if (meshKids > 1) bonesToMerge.push(o);
      }
    });
    for (const b of bonesToMerge) {
      mergeStaticAssembly(b, { replaceInPlace: true, disposeOriginalGeometries: false });
    }
    p._skinned = sk;
  }
  csm.setupSceneMaterials(scene);
} catch (e) {
  console.warn('[cruise] people', e);
}
console.log('[cruise] people placed, total:', people.length);
}
// The crowd is decorative and expensive to decode. Do not hold the whole
// module (and therefore the Embark button) until every passenger is ready.
// It also starts only after the player's base model: two large GLBs decoding
// together made the important avatar lose the CPU to a decorative guest.
hook.peopleReady = hook.playerReady
  .then(() => loadingPlayer.animationsReady)
  .then(() => loadCruisePeople());

const peopleFrustum = new THREE.Frustum();
const peopleViewProjection = new THREE.Matrix4();
const peopleBounds = new THREE.Sphere(new THREE.Vector3(), 1.5);
function tickPeople(dt, t = 0) {
  camera.updateMatrixWorld();
  peopleViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  peopleFrustum.setFromProjectionMatrix(peopleViewProjection);
  const pPos = ctrl?.pos;
  for (const p of people) {
    // The theatre's audience only exists while the kabuki is on.
    if (p.hidden) {
      if (p.group.visible) p.group.visible = false;
      continue;
    }
    let distanceSq = 0;
    if (pPos) {
      const dx = p.group.position.x - pPos.x;
      const dy = p.group.position.y - pPos.y;
      const dz = p.group.position.z - pPos.z;
      distanceSq = dx * dx + dy * dy + dz * dz;
      const far = distanceSq > 52 * 52
        || (casinoInteriorView && (p.group.position.y < DECK_Y - 2.5 || p.group.position.y > CEIL_Y));
      if (p.group.visible === far) p.group.visible = !far;
      if (far) continue;
    }
    switch (p.kind) {
      case 'patrol': {
        const g = p.group;
        p.rest = Math.max(0, (p.rest || 0) - dt);
        p.pace = THREE.MathUtils.damp(p.pace ?? 1, p.rest > 0 ? 0 : 1, 6, dt);
        if (!p.rest) g.position.z += p.speed * p.dir * dt * p.pace;
        const lo = Math.min(p.z0, p.z1), hi = Math.max(p.z0, p.z1);
        if (g.position.z > hi || g.position.z < lo) {
          p.dir = g.position.z > hi ? -1 : 1;
          g.position.z = THREE.MathUtils.clamp(g.position.z, lo, hi);
          p.rest = 1.25 + .65 * Math.sin(t + p.x);
        }
        const target = p.dir < 0 ? Math.PI : 0;
        g.rotation.y = THREE.MathUtils.damp(g.rotation.y, target, 4, dt);
        break;
      }
    }
    // Patrol translation remains continuous. Only skeletal poses are sampled
    // less often at a distance or outside the view (including their shadows).
    peopleBounds.center.copy(p.group.position);
    peopleBounds.center.y += 0.9;
    const inView = peopleFrustum.intersectsSphere(peopleBounds);
    if (p._skinned?.length) {
      const nearShadow = inView && distanceSq < 30 * 30;
      if (p._lastShadow !== nearShadow) {
        p._lastShadow = nearShadow;
        for (const sm of p._skinned) sm.castShadow = nearShadow;
      }
    }
    let interval = !inView ? 1 / 10 : distanceSq > 24 * 24 ? 1 / 20 : 0;
    // A full house sits inside twenty-four metres of the player and would
    // otherwise all run at frame rate: forty skeletons, every one of them
    // doing nothing but breathing. `minInterval` is their own floor.
    if (p.minInterval) interval = Math.max(interval, p.minInterval);
    p.animationElapsed = (p.animationElapsed || 0) + dt;
    if (p.animationElapsed >= interval) {
      p.mixer.update(p.animationElapsed * (p.pace ?? 1));
      if (p.kind === 'play') p.play?.(t);
      p.pose?.();
      p.animationElapsed = 0;
    }
  }
}

// Keep the shader light count constant while crossing room boundaries.
// Source lights retain their day/night settings; eight reusable render lights
// cover the nearest room without compiling new programs during a walk.
const localLightSources = [...casinoLights, ...cabinLights, ...ballLights,
  ...artsStairLights, ...artsLightSources];
for (const light of localLightSources) scene.remove(light);
const localLightPool = Array.from({ length: 8 }, () => {
  const light = new THREE.PointLight(0xffffff, 0);
  scene.add(light);
  return light;
});
function updateLocalLights(px, py, pz) {
  for (const light of localLightSources) {
    const dx = light.position.x - px, dy = light.position.y - py, dz = light.position.z - pz;
    // A source that is switched off must not hold a slot. The theatre is the
    // case that made this matter: with the house down and the stage up there
    // are nine sources in one room and only eight slots, and sorting on
    // distance alone spent four of them on dead lamps hanging over a dark
    // auditorium while the stage went unlit.
    light.userData.viewDistanceSq = light.intensity > 0.01
      ? dx * dx + dy * dy + dz * dz : Infinity;
  }
  localLightSources.sort((a, b) => a.userData.viewDistanceSq - b.userData.viewDistanceSq);
  // Every source is an indoor lamp, and none of them casts shadows — so from
  // the pool deck the nearest eight were the casino's and the ballroom's,
  // 18 m reach, shining up through the house roof onto the passengers' legs
  // and faces while the teak they stood on (facing away) stayed moonlit.
  // Above the rooms' ceiling there is no room to light: fade them out over
  // the last metre of the aft stair.
  const indoor = THREE.MathUtils.clamp(CEIL_Y + 0.5 - py, 0, 1);
  for (let i = 0; i < localLightPool.length; i++) {
    const target = localLightPool[i], source = localLightSources[i];
    if (!source || indoor === 0) { target.intensity = 0; continue; }
    target.position.copy(source.position);
    target.color.copy(source.color);
    target.distance = source.distance;
    target.decay = source.decay;
    target.intensity = source.intensity * indoor;
  }
}

// ---------------------------------------------------------------------------
// Cabin 214's bed — the way off this ship, and the only prompt in the map.
//
// Three answers, and they are three different KINDS of thing: one leaves for
// another world, two set the clock and stay. They share one lie-down because
// the lie-down is the answer to all three — you get into the bed either way,
// and what changes is what is there when you get out.
// ---------------------------------------------------------------------------
const BED_SPOT = {
  // Where the controller is parked while lying. Shifted toward the FOOT of the
  // bed for the same reason the beach's towel is: the pack rig's origin is the
  // standing feet, so tipping it onto its back puts the pelvis behind the
  // origin and floats the body off the duvet.
  x: BED_X,
  y: BED_TOP,
  z: BED_Z - 0.55,
  centerX: BED_X,
  centerZ: BED_Z,
  approachY: CABIN_Y,
  yaw: Math.PI,                    // head at +Z, against the headboard
  halfWidth: BED_W / 2,
  halfDepth: BED_L / 2,
  // Generous, because the bed is the only way off the ship and the approach is
  // pinched: the luggage bench closes the foot and the nightstands close the
  // head, so at 1.15 the prompt only armed from the port side and a player who
  // walked up to the end of the bed was told nothing at all.
  triggerDistance: 1.5,
};

let started = false, usedLock = false, paused = false;
// Ballroom quartet — one listener on the camera, one PositionalAudio on the
// stage. Isolated from the band meshes and their animation.
const BALLROOM_AUDIO_URLS = [
  './audio/cruise-ballroom-quartet.ogg?v=haydn-lark-drums4',
  './audio/cruise-ballroom-quartet.mp3?v=haydn-lark-drums4',
];
const BALLROOM_AUDIO_VOLUME = 0.7;
let ballroomListener = null;
let ballroomMusic = null;
let ballroomAudioFailed = false;
let ballroomAudioWanted = false;
let ballroomAudioEverStarted = false;
let cabinAskOpen = false;
// The island off the port beam. Look at it from the open deck for a moment
// and the ship offers the tender ashore (main-JUNGLE.js). `islandDeclined`
// is set by "non" — and on arrival from the island, which lands you facing
// it — and cleared once you look away, so the question never nags.
let islandAskOpen = false;
let islandDeclined = arrivedFromIsland;
let islandGaze = 0;
let slotAskOpen = false;
let slotGameOpen = false;
let slotSpinning = false;
let slotCooldown = 0;
let slotSpinTimer = null;
let lieState = null;               // { choice, phase, t, returnPos }
let bedCooldown = 0;
let leavingShip = false;
const _stillVel = new THREE.Vector3();
const forward = new THREE.Vector3();
const clock = new THREE.Clock();

// A fade plate, built here rather than in index.html: the shared #fade is
// gated off for every world engine, and this is the only world that needs one.
const fade = document.createElement('div');
Object.assign(fade.style, {
  position: 'fixed', inset: '0', background: '#05070c', zIndex: '20',
  opacity: '0', pointerEvents: 'none', transition: 'opacity .55s ease',
});
document.body.appendChild(fade);

function distanceToSpot(spot, position) {
  const dx = position.x - spot.centerX;
  const dz = position.z - spot.centerZ;
  const c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  const ox = Math.max(0, Math.abs(localX) - spot.halfWidth);
  const oz = Math.max(0, Math.abs(localZ) - spot.halfDepth);
  return Math.hypot(ox, oz);
}

function nearBed() {
  if (lieState || bedCooldown > 0 || ctrl.mode !== 'ground') return false;
  if (Math.abs(ctrl.pos.y - CABIN_Y) > 1.1) return false;
  return distanceToSpot(BED_SPOT, ctrl.pos) <= BED_SPOT.triggerDistance;
}

// The stools are one metre in front of each bank. Proximity to any of their
// eighteen positions makes the corresponding machine playable.
function nearSlotMachine() {
  if (slotCooldown > 0 || lieState || ctrl.mode !== 'ground') return false;
  if (Math.abs(ctrl.pos.y - DECK_Y) > 1.1) return false;
  for (const side of [-1, 1]) {
    const stoolX = side * 9.6;
    for (let bank = 0; bank < 3; bank++) {
      const centerZ = CASINO_Z[0] + 8 + bank * 11;
      for (let i = 0; i < 6; i++) {
        const off = (i - 2.5) * 0.84;
        const machineZ = centerZ - (side < 0 ? off : -off);
        if (Math.hypot(ctrl.pos.x - stoolX, ctrl.pos.z - machineZ) <= 1.05) return true;
      }
    }
  }
  return false;
}

function setSlotAsk(show) {
  if (show === slotAskOpen) return;
  slotAskOpen = show;
  slotPromptGroup?.classList.toggle('show', show);
  slotPromptGroup?.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show) {
    setCabinAsk(false);
    ctrl.vel.set(0, 0, 0);
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
  } else if (started && !paused && !slotGameOpen && !leavingShip) {
    requestGamePointerLock();
  }
}

function randomSlotIcon() {
  return slotIcons[Math.floor(Math.random() * slotIcons.length)];
}

function resetSlotGame() {
  slotSpinning = false;
  slotReels.forEach((reel, i) => {
    reel.textContent = slotIcons[i];
    reel.classList.remove('spinning');
  });
  slotCabinet?.classList.remove('pulling');
  slotStatus.className = '';
  slotStatus.textContent = 'Appuyez sur Entrée pour actionner la manette';
  slotReplayGroup?.classList.remove('show');
}

function openSlotGame() {
  slotGameOpen = true;
  setSlotAsk(false);
  paused = false;
  ctrl.vel.set(0, 0, 0);
  resetSlotGame();
  slotGameOverlay?.classList.add('show');
  slotGameOverlay?.setAttribute('aria-hidden', 'false');
}

function closeSlotGame() {
  clearInterval(slotSpinTimer);
  slotSpinTimer = null;
  slotGameOpen = false;
  slotSpinning = false;
  slotCooldown = 1.25;
  slotGameOverlay?.classList.remove('show');
  slotGameOverlay?.setAttribute('aria-hidden', 'true');
  if (started && !paused && !leavingShip) requestGamePointerLock();
}

function spinSlots() {
  if (!slotGameOpen || slotSpinning || slotReplayGroup?.classList.contains('show')) return;
  slotSpinning = true;
  slotStatus.className = '';
  slotStatus.textContent = 'Les rouleaux tournent…';
  slotCabinet?.classList.add('pulling');
  slotReels.forEach(reel => reel.classList.add('spinning'));
  setTimeout(() => slotCabinet?.classList.remove('pulling'), 360);

  const result = [randomSlotIcon(), randomSlotIcon(), randomSlotIcon()];
  slotSpinTimer = setInterval(() => {
    slotReels.forEach(reel => {
      if (reel.classList.contains('spinning')) reel.textContent = randomSlotIcon();
    });
  }, 70);

  [900, 1350, 1800].forEach((delay, i) => setTimeout(() => {
    if (!slotGameOpen) return;
    slotReels[i].textContent = result[i];
    slotReels[i].classList.remove('spinning');
    if (i !== 2) return;
    clearInterval(slotSpinTimer);
    slotSpinTimer = null;
    slotSpinning = false;
    const won = result[0] === result[1] && result[1] === result[2];
    slotStatus.className = won ? 'win' : 'lose';
    slotStatus.textContent = won ? 'JACKPOT ! Vous avez gagné !' : 'Perdu… Retentez votre chance !';
    slotReplayGroup?.classList.add('show');
  }, delay));
}

slotYesPrompt?.addEventListener('click', e => { e.stopPropagation(); openSlotGame(); });
slotNoPrompt?.addEventListener('click', e => { e.stopPropagation(); setSlotAsk(false); slotCooldown = 1.25; });
slotReplayYes?.addEventListener('click', e => { e.stopPropagation(); resetSlotGame(); });
slotReplayNo?.addEventListener('click', e => { e.stopPropagation(); closeSlotGame(); });
window.addEventListener('keydown', e => {
  if (slotGameOpen && e.code === 'Enter') {
    e.preventDefault();
    e.stopImmediatePropagation();
    spinSlots();
  }
}, true);

function setCabinAsk(show) {
  if (show === cabinAskOpen) return;
  cabinAskOpen = show;
  cabinPromptGroup?.classList.toggle('show', show);
  cabinPromptGroup?.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show) {
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
  } else if (started && !paused && !leavingShip) {
    requestGamePointerLock();
  }
}

function lieDown(choice) {
  if (lieState || leavingShip) return;
  setCabinAsk(false);
  lieState = {
    choice,
    phase: 'settling',
    t: 0,
    returnPos: ctrl.pos.clone(),
  };
  ctrl.pos.set(BED_SPOT.x, BED_SPOT.y, BED_SPOT.z);
  ctrl.prevY = BED_SPOT.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.webOn = false;
  ctrl.mode = 'lie';
  input.yaw = BED_SPOT.yaw + Math.PI;
  if (player) player.yaw = BED_SPOT.yaw;
}

cabinBeachPrompt?.addEventListener('click', e => { e.stopPropagation(); lieDown('beach'); });
cabinDayPrompt?.addEventListener('click', e => { e.stopPropagation(); lieDown('day'); });
cabinNightPrompt?.addEventListener('click', e => { e.stopPropagation(); lieDown('night'); });

// The lie-down runs as a little state machine rather than a chain of timeouts,
// so that pausing the game pauses it too and nothing fires into a dead scene.
function updateLie(dt) {
  if (!lieState) return false;
  lieState.t += dt;
  if (lieState.phase === 'settling') {
    // A beat lying there before anything happens — cutting to black the
    // instant the button is clicked reads as a page load, not as sleeping.
    if (lieState.t > 1.1) {
      lieState.phase = 'fading';
      lieState.t = 0;
      fade.style.opacity = '1';
    }
    return true;
  }
  if (lieState.phase === 'fading') {
    if (lieState.t > 0.75) {
      if (lieState.choice === 'beach') {
        leavingShip = true;
        // Back to the beach, at the car park, with the clock we went to bed on.
        navigateToWorld(`index.html?map=beach&arrival=cruise&time=${cruiseTime}`);
        return true;
      }
      setCruiseTime(lieState.choice);
      lieState.phase = 'waking';
      lieState.t = 0;
      fade.style.opacity = '0';
    }
    return true;
  }
  // waking: stand up beside the bed, on the side the door is on.
  if (lieState.t > 0.8) {
    ctrl.pos.set(BED_X - BED_W / 2 - 0.75, CABIN_Y + 0.2, BED_Z - 0.4);
    ctrl.prevY = ctrl.pos.y;
    ctrl.vel.set(0, 0, 0);
    ctrl.mode = 'ground';
    lieState = null;
    bedCooldown = 1.2;
    return false;
  }
  return true;
}

function updatePrompts(dt) {
  bedCooldown = Math.max(0, bedCooldown - dt);
  slotCooldown = Math.max(0, slotCooldown - dt);
  if (lieState || leavingShip || slotGameOpen) return;
  const atSlot = nearSlotMachine();
  setSlotAsk(atSlot);
  setCabinAsk(!atSlot && nearBed());
  updateIslandAsk(dt, atSlot || cabinAskOpen);
}

// --- The island -----------------------------------------------------------
// Aim for the massif rather than the group's origin, which is at sea level.
const ISLAND_AIM = new THREE.Vector3(0, 70, 0);
// The island spans about ±22° seen from the rail, so "looking at it" means
// anywhere on its silhouette, not at its centre: ask inside 28°, withdraw
// past 38°. At 16° a player looking straight out to port (24° off the
// centre, well inside the island) was never asked.
const ISLAND_ENTER = THREE.MathUtils.degToRad(28);
const ISLAND_LEAVE = THREE.MathUtils.degToRad(38);
const ISLAND_DWELL = 0.8;                            // seconds of looking
const _toIsland = new THREE.Vector3();
// Back from the island, face it: forward is (-sin yaw, -cos yaw).
if (arrivedFromIsland) {
  const p = islandData.island.position;
  input.yaw = Math.atan2(-(p.x - spawnPoint.x), -(p.z - spawnPoint.z));
}

// How far (radians) the view is from the island, or Infinity when the ship
// itself is in the way: the deck has to be open between you and it.
function islandOffAxis() {
  _toIsland.copy(islandData.island.position).add(ISLAND_AIM).sub(camera.position);
  const bearing = Math.atan2(_toIsland.x, _toIsland.z);
  const look = Math.atan2(forward.x, forward.z);
  const off = Math.abs(Math.atan2(Math.sin(bearing - look), Math.cos(bearing - look)));
  if (forward.y < -0.4 || forward.y > 0.55) return Infinity;
  _toIsland.y = 0;
  _toIsland.normalize();
  if (castFn(camera.position, _toIsland, 45)) return Infinity;
  return off;
}

function setIslandAsk(show) {
  if (show === islandAskOpen) return;
  islandAskOpen = show;
  islandPromptGroup?.classList.toggle('show', show);
  islandPromptGroup?.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show) {
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
  } else if (started && !paused && !leavingShip) {
    requestGamePointerLock();
  }
}

function updateIslandAsk(dt, busy) {
  if (busy || ctrl.mode !== 'ground') { islandGaze = 0; setIslandAsk(false); return; }
  const off = islandOffAxis();
  if (off > ISLAND_LEAVE) { islandDeclined = false; islandGaze = 0; setIslandAsk(false); return; }
  if (islandDeclined || islandAskOpen) return;
  islandGaze = off < ISLAND_ENTER ? islandGaze + dt : 0;
  if (islandGaze >= ISLAND_DWELL) setIslandAsk(true);
}

islandYesPrompt?.addEventListener('click', e => {
  e.stopPropagation();
  setIslandAsk(false);
  leavingShip = true;
  fade.style.opacity = '1';
  setTimeout(() => {
    if (worldDisposed) return;
    navigateToWorld(`index.html?map=jungle&arrival=cruise&time=${cruiseTime}`);
  }, 650);
});
islandNoPrompt?.addEventListener('click', e => {
  e.stopPropagation();
  islandDeclined = true;
  setIslandAsk(false);
});

renderer.domElement.addEventListener('click', () => {
  if (started && !paused && !cabinAskOpen && !operaAskOpen && !islandAskOpen && !input.locked)
    requestGamePointerLock();
  if (started && !paused) { resumeBallroomAudio(); if (operaRunning) playOperaAudio(); }
});

// ---------------------------------------------------------------------------
function updateAvatar(dt) {
  if (!player) return;
  const lying = ctrl.mode === 'lie';
  const sitting = ctrl.mode === 'sit' && operaSeatState;
  // Black one-piece swimsuit on the upper deck (pool deck & pool), chic dress in casino, cruise attire elsewhere.
  const onUpperDeck = ctrl.pos.y >= POOL_Y - 1.5;
  const inCasino = !onUpperDeck && ctrl.pos.z >= CASINO_Z[0] - 0.5 && ctrl.pos.z <= CASINO_Z[1] + 0.5
    && Math.abs(ctrl.pos.x) <= SUP_X2 && ctrl.pos.y >= DECK_Y - 0.5 && ctrl.pos.y <= DECK_Y + SUP_H;

  player.setOutfit(onUpperDeck
    ? { hat: false, backpack: false, pants: false, shoes: false, longSleeves: false, swimsuit: true }
    : inCasino
    ? { hat: false, backpack: false, casino: true }
    : { hat: false, backpack: false, longSleeves: cruiseTime === 'night' });
  player.update({
    dt,
    mode: ctrl.mode,
    pos: ctrl.pos,
    vel: lying ? _stillVel : ctrl.vel,
    webOn: false,
    webHand: ctrl.webHand,
    anchor: ctrl.anchor,
    ropeSlack: 0,
    posture: lying ? 'lie' : sitting ? 'sit' : undefined,
    // The chair is turned toward downstage centre, so she is too; `floorY`
    // is the parquet in front of the seat, which is what the seated pose
    // solves the legs against.
    facingYaw: lying ? BED_SPOT.yaw
      : sitting ? Math.PI + operaSeatState.seat.yaw : undefined,
    floorY: sitting ? operaSeatState.seat.floorY : undefined,
  });
}

function updateHud() {
  hudMode.textContent = ctrl.mode;
  hudSpeed.textContent = Math.round(ctrl.vel.length() * 3.6).toString();
  hudHeight.textContent = ctrl.pos.y.toFixed(1);
  document.documentElement.classList.toggle('is-seated',
    ctrl.mode === 'sit' || ctrl.mode === 'lie');
}

// The pool's water. On `scene`, like the sea, so it is never a floor — you
// wade in it, and the basin's tiled bottom is what you actually stand on.
const poolWaterUniforms = {
  uTime: { value: 0 },
  uCausticMap: { value: poolCausticTex },
  uNormalMap: { value: poolWaterNormalTex },
  uSunDir: { value: sunDir },
  uSunColor: { value: new THREE.Color(0xfff5e4) },
  uCausticStrength: { value: 1.2 },
  uNightGlow: { value: 0.0 },
};

const poolWaterGeo = withUV2(new THREE.PlaneGeometry(
  POOL_X1 - POOL_X0 - 0.05,
  POOL_Z_B - POOL_Z_A - 0.05,
  64, 96
));

const poolWaterMat = new THREE.MeshPhysicalMaterial({
  color: 0x1db0cf,
  roughness: 0.02,
  metalness: 0.05,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  transparent: true,
  opacity: 0.65,
  depthWrite: false,
  side: THREE.DoubleSide,
});

poolWaterMat.onBeforeCompile = shader => {
  shader.uniforms.uTime = poolWaterUniforms.uTime;
  shader.uniforms.uCausticMap = poolWaterUniforms.uCausticMap;
  shader.uniforms.uNormalMap = poolWaterUniforms.uNormalMap;
  shader.uniforms.uSunDir = poolWaterUniforms.uSunDir;
  shader.uniforms.uSunColor = poolWaterUniforms.uSunColor;
  shader.uniforms.uCausticStrength = poolWaterUniforms.uCausticStrength;
  shader.uniforms.uNightGlow = poolWaterUniforms.uNightGlow;

  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `
      #include <common>
      uniform float uTime;
      varying vec3 vWaterWorldPos;
      varying vec3 vWaterWorldNormal;
      varying vec2 vWaterUv;
    `)
    .replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vWaterUv = uv;
      float w1 = sin(position.x * 2.2 + uTime * 2.5) * cos(position.y * 2.4 + uTime * 1.8);
      float w2 = sin((position.x * 1.7 - position.y * 2.0) + uTime * 2.7) * 0.55;
      float w3 = cos(position.x * 3.6 + position.y * 3.1 - uTime * 3.1) * 0.25;
      transformed.z += (w1 + w2 + w3) * 0.009;
      vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vWaterWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
    `);

  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `
      #include <common>
      uniform float uTime;
      uniform sampler2D uCausticMap;
      uniform sampler2D uNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uCausticStrength;
      uniform float uNightGlow;
      varying vec3 vWaterWorldPos;
      varying vec3 vWaterWorldNormal;
      varying vec2 vWaterUv;
    `)
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      // Ripples built in WORLD space from three scrolling scales (one slow
      // swell, two crossing chops), then handed to three.js in view space.
      // The old code bent the view-space normal with world axes, so the
      // fresnel and the glints swung around whenever the camera turned.
      vec2 wp = vWaterWorldPos.xz;
      vec3 rn1 = texture2D(uNormalMap, wp * 0.16 + vec2(uTime * 0.018, uTime * 0.011)).xyz * 2.0 - 1.0;
      vec3 rn2 = texture2D(uNormalMap, wp * 0.43 + vec2(-uTime * 0.031, uTime * 0.024)).xyz * 2.0 - 1.0;
      vec3 rn3 = texture2D(uNormalMap, wp.yx * 0.97 + vec2(uTime * 0.047, -uTime * 0.039)).xyz * 2.0 - 1.0;
      vec2 slope = rn1.xy * 0.30 + rn2.xy * 0.26 + rn3.xy * 0.14;
      // Fade the chop with distance so it does not alias into sparkle noise.
      float rDist = length(cameraPosition - vWaterWorldPos);
      slope *= mix(1.0, 0.35, smoothstep(8.0, 30.0, rDist));
      vec3 wN = normalize(vec3(slope.x, 1.0, slope.y));
      if (!gl_FrontFacing) wN = -wN;
      normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);
    `)
    .replace('#include <opaque_fragment>', `
      #include <opaque_fragment>
      // Caustics belong on the basin (see poolTile); on the surface only a
      // faint shimmer of the same pattern survives, riding the ripples.
      vec2 cUv1 = vWaterWorldPos.xz * 0.60 + wN.xz * 0.15 + vec2(uTime * 0.040, uTime * 0.028);
      vec2 cUv2 = vWaterWorldPos.xz * 0.95 + wN.xz * 0.15 + vec2(-uTime * 0.034, uTime * 0.046);
      float caustic = pow(min(texture2D(uCausticMap, cUv1).r, texture2D(uCausticMap, cUv2).g) * 2.0, 1.4);

      vec3 V = normalize(cameraPosition - vWaterWorldPos);
      float NdotV = clamp(dot(wN, V), 0.0, 1.0);
      float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);

      // Body colour: clear aqua looking down, deeper teal at a glance.
      vec3 shallowCol = vec3(0.16, 0.74, 0.86);
      vec3 deepCol = vec3(0.03, 0.36, 0.52);
      vec3 waterBase = mix(shallowCol, deepCol, smoothstep(0.15, 0.95, 1.0 - NdotV));
      // Sky reflection: zenith blue up high, pale haze at the horizon.
      vec3 R = reflect(-V, wN);
      vec3 skyCol = mix(vec3(0.78, 0.88, 0.94), vec3(0.42, 0.64, 0.86), clamp(R.y, 0.0, 1.0));
      skyCol *= (1.0 - uNightGlow * 0.85);
      vec3 surf = mix(waterBase, skyCol, fresnel);

      vec3 H = normalize(normalize(uSunDir) + V);
      float NdotH = max(dot(wN, H), 0.0);
      float sparkle = (pow(NdotH, 220.0) * 1.6 + pow(NdotH, 900.0) * 5.0) * (1.0 - uNightGlow * 0.85);

      outgoingLight = mix(surf, outgoingLight, 0.2);
      outgoingLight += uSunColor * sparkle;
      outgoingLight += vec3(0.40, 0.92, 1.0) * caustic * 0.10 * uCausticStrength;

      if (uNightGlow > 0.01) {
        outgoingLight += vec3(0.04, 0.68, 0.88) * uNightGlow * (0.65 + 0.35 * caustic);
      }

      // Clear when looking down into it, mirror-like at a grazing angle.
      diffuseColor.a = clamp(mix(0.42, 0.95, fresnel) + sparkle * 0.5, 0.0, 1.0);

      float edgeX = min(vWaterUv.x, 1.0 - vWaterUv.x);
      float edgeY = min(vWaterUv.y, 1.0 - vWaterUv.y);
      float rimDist = min(edgeX, edgeY);
      if (rimDist < 0.015) {
        diffuseColor.a = mix(0.20, diffuseColor.a, rimDist / 0.015);
      }

      gl_FragColor = vec4(outgoingLight, diffuseColor.a);
    `);
};
poolWaterMat.customProgramCacheKey = () => 'cruise-pool-water-physical-v3';

const poolWater = new THREE.Mesh(poolWaterGeo, poolWaterMat);
poolWater.rotation.x = -Math.PI / 2;
poolWater.position.set((POOL_X0 + POOL_X1) / 2, POOL_WATER, (POOL_Z_A + POOL_Z_B) / 2);
scene.add(poolWater);

// ---------------------------------------------------------------------------
// Texture memory. Once a texture is on the GPU, the decoded copy the page
// keeps of it — an <img>, a glTF ImageBitmap, a painted canvas — only serves
// a re-upload that never comes. Measured 2026-10-04: ~860 MB of the renderer
// process's 1.3 GB, two thirds of it the passengers' dyed atlases and the
// gallery's paintings. Every 15 s, sources that are uploaded and did not
// change since the previous sweep are let go. The stand-in reports
// complete:false, which three answers by keeping the image already on the
// GPU. A canvas that its owner still holds and paints again (the slot reels
// once you are back in the casino) is restored from the weak reference on
// its next needsUpdate; nobody can repaint one that has been collected.
// ---------------------------------------------------------------------------
const sourceSweepVersion = new WeakMap();
function isReleasableImage(img) {
  return img instanceof HTMLImageElement || img instanceof HTMLCanvasElement
    || (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap);
}
function releaseSource(source) {
  const img = source.data;
  const ref = img instanceof ImageBitmap ? null : new WeakRef(img);
  source.data = { width: img.width, height: img.height, complete: false };
  Object.defineProperty(source, 'needsUpdate', {
    configurable: true,
    set(value) {
      if (value !== true) return;
      const back = ref?.deref();
      if (back) { delete this.needsUpdate; this.data = back; }
      this.version++;
    },
  });
  if (img instanceof ImageBitmap) img.close();
}
function releaseUploadedImages() {
  const bySource = new Map();
  scene.traverse(o => {
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) for (const key in m) {
      const t = m[key];
      if (!t?.isTexture || t.isRenderTargetTexture || t.isVideoTexture) continue;
      if (t.userData?.persistent || t.isCompressedTexture) continue;
      if (!isReleasableImage(t.source.data)) continue;
      let users = bySource.get(t.source);
      if (!users) bySource.set(t.source, (users = new Set()));
      users.add(t);
    }
  });
  for (const [source, users] of bySource) {
    const stable = sourceSweepVersion.get(source) === source.version;
    sourceSweepVersion.set(source, source.version);
    if (!stable) continue;
    if (source.data instanceof HTMLImageElement && !source.data.complete) continue;
    let uploaded = true;
    for (const t of users) {
      if (renderer.properties.get(t).__version !== t.version) { uploaded = false; break; }
    }
    if (uploaded) releaseSource(source);
  }
}
const sourceSweepTimer = setInterval(() => {
  if (!worldDisposed) releaseUploadedImages();
}, 15000);

const postProcessing = new PostProcessingPipeline(renderer, scene, camera, { quality,
  preset: 'coastal',
  enableGTAO: false,
  bloomStrength: 0.3,
  bloomThreshold: 1.0,
  bloomRadius: 0.35,
});
csm.setupSceneMaterials(scene);

let moveDt = 1 / 60;
const worldView = createWorldView({
  camera, input, postProcessing, csm, clock, lock: requestGamePointerLock,
  onPhotoMove: pos => { skyDome.position.copy(pos); updateLocalLights(pos.x, pos.y, pos.z); },
  ready: () => started && !paused && !leavingShip && !slotGameOpen && !operaRunning,
  lighting: { get: () => cruiseTime, set: setCruiseTime },
});

function animate() {
  if (worldDisposed) return;
  requestAnimationFrame(animate);
  const elapsedFrame = worldView.frame(paused);
  if (elapsedFrame === null) return;
  const rawDt = Math.min(0.05, elapsedFrame);
  // Absorb one-frame hitches so the capsule does not lurch, without letting
  // a stall freeze the walk (the 50 ms cap is ~20 fps).
  moveDt += (rawDt - moveDt) * 0.4;
  const dt = moveDt;
  const t = clock.elapsedTime;

  if (started && !paused && !slotGameOpen && !slotAskOpen) {
    input.updateLook(dt);
    const cp = Math.cos(input.pitch);
    forward.set(-Math.sin(input.yaw) * cp, Math.sin(input.pitch), -Math.cos(input.yaw) * cp)
      .normalize();
    const lying = updateLie(dt);
    // The chair takes the controller over the same way the bed does, but it
    // also answers the prompt, so it runs whether or not anyone is sitting.
    const seated = !lying && updateOperaSeat(dt);
    if (!lying && !seated) {
      ctrl.update(dt, input, input.yaw, forward);
      // Over the side. The rails are what keep you aboard; this is the
      // backstop for anyone who gets past them.
      if (ctrl.pos.y < SEA_Y + 1.5) ctrl.rescueTo(spawnPoint);
      updatePrompts(dt);
    }
  }
  updateOpera(dt, t);

  // Open air: side promenades, pool roof, and the bow/stern outside the house.
  // The old |x| / pool-height test missed the teak at the foot of the aft
  // stair (x ≈ 0, y = DECK_Y), so the gulls froze in the sky until you climbed.
  const onDeck = Math.abs(ctrl.pos.x) > SUP_X2 - 0.5
    || ctrl.pos.y >= POOL_Y - 1.2
    || ctrl.pos.z < SUP_Z0
    || ctrl.pos.z > SUP_Z1;
  const inCasino = ctrl.pos.z >= CASINO_Z[0] - 4 && ctrl.pos.z <= CASINO_Z[1] + 4
    && Math.abs(ctrl.pos.x) <= SUP_X2 && ctrl.pos.y < POOL_Y - 1.5;

  // Live casino animations: spinning roulette wheels and scrolling slot reels
  if (inCasino) {
    for (let i = 0; i < rouletteRotors.length; i++) {
      const r = rouletteRotors[i];
      r.rotor.rotation.y += dt * r.speed;
      r.ballAngle -= dt * r.ballSpeed;
      r.ball.position.x = Math.cos(r.ballAngle) * r.ballRadius;
      r.ball.position.z = Math.sin(r.ballAngle) * r.ballRadius;
      r.ball.position.y = 0.08 + Math.sin(t * 12 + i) * 0.003;
    }
    updateSlotScreens(t);
  }

  // Making way. The sea scrolls astern under a ship that never moves.
  seaUniforms.uTime.value = t;
  waterN.offset.y = -t * 0.045;
  waterN.offset.x = Math.sin(t * 0.07) * 0.01;
  poolWaterUniforms.uTime.value = t;
  poolTileUniforms.uTime.value = t;
  poolWater.position.y = POOL_WATER + Math.sin(t * 1.3) * 0.008;

  for (let i = 0; i < wakeParts.length; i++) {
    const m = wakeParts[i];
    m.material.opacity = TIME_STATES[cruiseTime].wake
      * (0.82 + 0.18 * Math.sin(t * 1.7 + i));
  }
  // Five gulls in the open sky — visible from the promenade, the pool, and
  // through house windows. Gating the flap on onDeck froze them wherever
  // the player could see the sky without standing on a side walkway.
  for (const gu of gulls) {
    const g = gu.g;
    g.position.z += gu.speed * 6 * dt;
    if (g.position.z > 120) g.position.z = -160;
    g.position.y += Math.sin(t * 0.6 + gu.phase) * 0.03;
    const flap = Math.sin(t * 5.5 + gu.phase) * 0.5;
    if (g.userData.wL) g.userData.wL.rotation.z = -flap;
    if (g.userData.wR) g.userData.wR.rotation.z = flap;
  }
  if (onDeck) {
    updateMarineLife(dt, t, marineFauna, islandData);
  }

  tickPeople(dt, t);
  updateLocalLights(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z);
  updateAvatar(dt);
  rig.update(dt, input, ctrl);
  // Below the teak, aft of the atrium, the hold is the only thing there is.
  if (ctrl.pos.y < DECK_Y - 0.5 && ctrl.pos.z < -5) clampHoldCamera();
  updateCasinoOcclusion();
  updateBallroomAudio();
  // Keep the sea and the sky centred on the camera: both are finite, and the
  // player can walk 190 m along the ship. After the rig so the dome sits on
  // this frame's camera, not last frame's — a 3000 m sphere one tick behind
  // the third-person camera was clipping a black wedge out of the sky.
  sea.position.x = camera.position.x;
  sea.position.z = camera.position.z;
  // ...and hide it outright once we are in the hold. The swell is real
  // geometry — three sines, ±2.75 m about SEA_Y — while the arts deck is floored
  // at 1.9, so a crest passes straight THROUGH the gallery and the stalls. Because
  // the plane is re-centred on the camera every frame it does it as you walk: the
  // room goes under a blue sheet for a few paces and comes back. Nothing down
  // there has a window, so the sea has no business being drawn at all.
  //
  // The test has to include the PLAYER, not just the camera. Only a 'floor'
  // collider stops the boom, and the gallery's deckhead is an ordinary solid,
  // so pitching down in the Monet hall swings the camera up through the
  // ceiling and past DECK_Y: the camera left the hold while she was still
  // standing in the middle of it, and the swell came back over the floor.
  const inHoldNow = inArtsHold(camera.position.x, camera.position.y, camera.position.z)
    || inArtsHold(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z);
  sea.visible = !inHoldNow;
  const canSeeHold = inHoldNow
    || operaRunning
    || (camera.position.y < DECK_Y + 3.2 && Math.abs(camera.position.x) < SUP_X2 - 0.3
        && camera.position.z < 10 && camera.position.z > -32);
  if (artsGallery.group.visible !== canSeeHold) artsGallery.group.visible = canSeeHold;
  if (artsOpera.group.visible !== canSeeHold) artsOpera.group.visible = canSeeHold;
  skyDome.position.copy(camera.position);
  stars.position.copy(camera.position);
  worldView.shadows.update();
  updateHud();
  postProcessing.render(dt);
  input.endFrame();
}
// Publishing the start handler must not wait for shader compilation in the
// first render. On a cold/software WebGL context that synchronous frame can
// take seconds; schedule it after the module has finished evaluating instead.
requestAnimationFrame(animate);

function initBallroomAudio() {
  if (ballroomListener) return;
  ballroomListener = new THREE.AudioListener();
  camera.add(ballroomListener);

  ballroomMusic = new THREE.PositionalAudio(ballroomListener);
  ballroomMusic.position.set(0, DECK_Y + 1.3, BALL_Z[0] + 36);
  ballroomMusic.setLoop(true);
  ballroomMusic.setVolume(0);
  ballroomMusic.setRefDistance(12);
  ballroomMusic.setRolloffFactor(1.6);
  ballroomMusic.setDistanceModel('inverse');
  ballroomMusic.setMaxDistance(10000);
  ballroomMusic.panner.panningModel = 'equalpower';
  scene.add(ballroomMusic);

  const loader = new THREE.AudioLoader();
  const tryUrl = i => {
    if (i >= BALLROOM_AUDIO_URLS.length) {
      ballroomAudioFailed = true;
      console.warn('[cruise] ballroom audio failed to load');
      return;
    }
    loader.load(
      BALLROOM_AUDIO_URLS[i],
      buffer => {
        if (!ballroomMusic) return;
        ballroomMusic.setBuffer(buffer);
        console.log('[cruise] ballroom audio loaded', BALLROOM_AUDIO_URLS[i]);
        if (ballroomAudioWanted) resumeBallroomAudio();
      },
      undefined,
      () => tryUrl(i + 1),
    );
  };
  tryUrl(0);
  window.__cruiseBallroomAudio = () => ({
    failed: ballroomAudioFailed,
    wanted: ballroomAudioWanted,
    loaded: !!(ballroomMusic && ballroomMusic.buffer),
    playing: !!(ballroomMusic && ballroomMusic.isPlaying),
    ctx: ballroomListener && ballroomListener.context.state,
    duration: ballroomMusic && ballroomMusic.buffer && ballroomMusic.buffer.duration,
    roomGain: ballroomAudioRoomGain(ctrl.pos),
  });
}

function resumeBallroomAudio() {
  ballroomAudioWanted = true;
  if (ballroomAudioFailed || !ballroomListener || !ballroomMusic) return;
  if (!ballroomMusic.buffer) return;
  if (ballroomMusic.isPlaying) return;

  const start = () => {
    if (!ballroomMusic || ballroomMusic.isPlaying || !ballroomMusic.buffer) return;
    try {
      ballroomMusic.play();
      updateBallroomAudio();
      if (ballroomAudioEverStarted) console.log('[cruise] ballroom audio resumed');
      else {
        ballroomAudioEverStarted = true;
        console.log('[cruise] ballroom audio started');
      }
    } catch (e) {
      console.warn('[cruise] ballroom audio start refused', e);
    }
  };

  ballroomListener.context.resume().then(start).catch(e => {
    console.warn('[cruise] ballroom AudioContext resume refused', e);
    start();
  });
}

function pauseBallroomAudio() {
  ballroomAudioWanted = false;
  if (!ballroomMusic || !ballroomMusic.isPlaying) return;
  ballroomMusic.pause();
  console.log('[cruise] ballroom audio paused');
}

// Contain the quartet to the ballroom, with a fade across the Jules Verne
// museum so the atrium door is already silent. Euclidean rolloff alone still
// leaks onto the promenade and the pool roof, which sit a few metres away.
function ballroomAudioRoomGain(pos) {
  // Six metres of steel and a whole deck between the ballroom and the hold.
  if (pos.y < DECK_Y - 0.5 && pos.z < -5) return 0;
  const y0 = DECK_Y - 0.35, y1 = DECK_Y + SUP_H - 0.25;
  let yGain = 1;
  if (pos.y < y0) yGain = 1 - Math.min(1, (y0 - pos.y) / 0.9);
  else if (pos.y > y1) yGain = 1 - Math.min(1, (pos.y - y1) / 0.9);
  if (yGain <= 0) return 0;

  const xEdge = SUP_X2 - 0.15;
  const xGain = 1 - Math.min(1, Math.max(0, Math.abs(pos.x) - xEdge) / 1.4);
  if (xGain <= 0) return 0;

  // z: full in the ballroom, smoothstep across Jules Verne (CABIN_Z), mute
  // from the atrium threshold onward.
  let zGain = 0;
  if (pos.z >= BALL_Z[0]) zGain = 1;
  else if (pos.z > CABIN_Z[0]) {
    let t = (pos.z - CABIN_Z[0]) / (BALL_Z[0] - CABIN_Z[0]);
    t = Math.min(1, Math.max(0, t));
    zGain = t * t * (3 - 2 * t);
  }
  return yGain * xGain * zGain;
}

function updateBallroomAudio() {
  if (!ballroomMusic) return;
  const gain = ballroomAudioWanted ? ballroomAudioRoomGain(ctrl.pos) : 0;
  ballroomMusic.setVolume(BALLROOM_AUDIO_VOLUME * gain);
}

function resumePlay() {
  overlay.style.display = 'none';
  paused = false;
  resumeBallroomAudio();
  requestGamePointerLock();
}

function startCruise() {
  // A click made while this large module is still loading is queued by
  // index.html. Restore the normal button before hiding the briefing so it is
  // usable again if pointer lock is later released and the overlay returns.
  if (startBtn) {
    startBtn.disabled = false;
    const label = startBtn.querySelector('.brief-cruise');
    if (label) label.textContent = 'Embarquer';
  }
  if (started) {
    resumePlay();
    return;
  }
  try {
    // The ticket office hands the clock over on embarkation (`time=`); after
    // that the toggle in the briefing, and the bed, own it.
    setCruiseTime(travelParams.get('time')
      ?? window.__cruiseTime
      ?? (window.__nightMode === true ? 'night' : 'day'));
  } catch (e) {
    window.__cruiseTimeError = e.stack || e.message;
    console.error('[time mode]', e);
  }
  setCabinAsk(false);
  started = true;
  resumePlay();
}

window.__startCruise = startCruise;
startBtn?.addEventListener('click', startCruise);
initBallroomAudio();
if (travelParams.get('arrival') || window.__startRequested) startCruise();

document.addEventListener('pointerlockchange', () => {
  if (worldView.active) return;
  usedLock = usedLock || document.pointerLockElement !== null;
  // Dropping the lock so a prompt button can be clicked is intentional, and so
  // is dropping it while lying down: a failed lock must not freeze the player
  // in the bed with the overlay up and no way to answer.
  if ((cabinAskOpen || slotAskOpen || slotGameOpen || operaAskOpen || islandAskOpen
    || leavingShip || ctrl.mode === 'lie') && document.pointerLockElement === null) {
    paused = false;
    overlay.style.display = 'none';
    return;
  }
  if (!usedLock) return;
  paused = !input.locked;
  if (paused) {
    setCabinAsk(false);
    setSlotAsk(false);
    setIslandAsk(false);
    pauseBallroomAudio();
  } else if (started) {
    resumeBallroomAudio();
    if (operaRunning) playOperaAudio();
  }
  overlay.style.display = paused ? 'flex' : 'none';
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postProcessing.setSize(window.innerWidth, window.innerHeight);
  csm.updateFrustums();
});

cruiseExtraDisposables.push(foamTex, gullWingGeo, poolWaterGeo, poolWaterMat);

registerWorldLifecycle('cruise', {
  scene,
  camera,
  composer: postProcessing.composer,
  postProcessing,
  csm,
  input,
  mixers: cruiseMixers,
  extraDisposables: cruiseExtraDisposables,
  onDispose: () => {
    worldView.dispose();
    worldDisposed = true;
    clearInterval(sourceSweepTimer);
    clearInterval(slotSpinTimer);
    try {
      if (ballroomMusic?.isPlaying) ballroomMusic.stop();
      if (operaMusic?.isPlaying) operaMusic.stop();
      if (ballroomListener && ballroomListener.parent) {
        ballroomListener.parent.remove(ballroomListener);
      }
      ballroomListener?.context?.close?.().catch?.(() => {});
    } catch (_) {}
    fade?.remove?.();
    for (const tpl of loadedCruiseTemplates) {
      tpl.traverse(obj => {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach(m => m?.dispose?.());
        else obj.material?.dispose?.();
      });
    }
    loadedCruiseTemplates.length = 0;
  },
});
} // end createWorld

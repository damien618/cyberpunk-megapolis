import { boardMaterial } from './src/rendering/BoardMaterial.js';
import { interiorView, room as viewRoom } from './src/rendering/InteriorView.js';
import { lightVeils } from './src/rendering/AtmosphericLight.js';
import { ripples } from './src/rendering/ScenicMaterials.js';
import { createWorldView, initWorldQuality } from './src/rendering/WorldView.js';
import * as THREE from 'three';
import {
  acquireWorldRenderer,
  registerWorldLifecycle,
  navigateToWorld,
  copyCompressedTextureProps,
} from './src/scene/WorldLifecycleAdapter.js';
import { CSMLightingManager } from './src/rendering/CSMLightingManager.js';
import { PostProcessingPipeline } from './src/rendering/PostProcessingPipeline.js';
import { calibrateScenePBR } from './src/rendering/PBRMaterialCalibrator.js';
import { mergeStaticAssembly } from './src/batching/StaticAssemblyMerger.js';
import { AssetManager } from './src/loaders/AssetManager.js';
import { Player } from './player.js?v=20261206-kimono-neckline';
import { harmoniseHair } from './hair.js?v=8';
import { Input } from './input.js';
import { Controller } from './controller.js?v=7';
import { CameraRig } from './cameraRig.js?v=6';
import { buildCityBoxes } from './cityBoxes.js?v=5';
import { buildCar, carBounds } from './cars.js?v=8-optics';
import { makeVisitor, loadVisitorBase, loadGuestRig, STAFF_UNIFORM } from './crowd.js?v=22';
import { loadSpecies, placeAnimal, SPECIES } from './fauna.js?v=31';
import { initTurtleHermit, updateTurtleHermit, triggerHermitDialogue, isHermitDialogueOpen } from './turtle-hermit.js?v=15';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Per-visit state must be collectible when the world is released.
export async function createWorld() {
// ---------------------------------------------------------------------------
// Visit to a Shinto shrine (Japan) — an authentic Japanese sacred precinct
// and tranquil Zen garden:
//
//   parking lot → Grand Vermilion Torii Gate (大鳥居)
//   → Stone lantern-lined Sando approach (参道)
//   → Chōzuya purification pavilion (手水舎) & Sacred Koi Pond (神池)
//   → Arched red Taiko-bashi bridge (太鼓橋)
//   → Main Shrine Hall (Haiden / Honden 拝殿・本殿) with Shimenawa & Suzu bells
//   → Five-story Pagoda (五重塔) & Zen rock garden (枯山水)
//   → Bamboo grove (竹林), blooming Sakura (桜) with drifting petal particles,
//     and ancient sculpted pines (松).
// ---------------------------------------------------------------------------

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
const startBtn = document.getElementById('startBtn');
const hudMode = document.getElementById('mode');
const hudSpeed = document.getElementById('speed');
const hudHeight = document.getElementById('height');
const furniturePrompt = document.getElementById('furniturePrompt');
const kneelPromptGroup = document.getElementById('kneelPromptGroup');
const kneelDayPrompt = document.getElementById('kneelDayPrompt');
const kneelNightPrompt = document.getElementById('kneelNightPrompt');
const fadeEl = document.getElementById('fade');

// The sky palace sits at y=180 under the same near=0.25/far=2200 camera used
// at ground level; a linear depth buffer spends most of its precision near
// the camera, so coincident surfaces 200 units out flicker as you walk
// across them. main.js hit the same wall at city scale — same fix here.
const renderer = acquireWorldRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
const quality = initWorldQuality(renderer);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const SKY = 0xcfe0ea;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(0xd8e6ee, 120, 750);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.3, 1200);
camera.position.set(0, 8, -50);

const hemi = new THREE.HemisphereLight(0xe4f2ff, 0x7a8366, 0.85);
scene.add(hemi);

// The shadow frustum follows the player instead of covering the whole precinct:
// 2048² over a 110 m box is denser (≈19 texels/m) than 3072² over 220 m was
// (≈14), so the shadows are both sharper and cheaper to render.
const SUN_DIR = new THREE.Vector3(-80, 130, -70).normalize();
const SUN_DIST = 170;
const SHADOW_HALF = 55;
const sun = new THREE.DirectionalLight(0xfff5e6, 2.7);
sun.position.copy(SUN_DIR).multiplyScalar(SUN_DIST);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -SHADOW_HALF;
sun.shadow.camera.right = SHADOW_HALF;
sun.shadow.camera.top = SHADOW_HALF;
sun.shadow.camera.bottom = -SHADOW_HALF;
sun.shadow.camera.near = SUN_DIST - 90;
sun.shadow.camera.far = SUN_DIST + 130;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
sun.shadow.camera.updateProjectionMatrix();
sun.target.position.set(0, 0, 30);

const csm = new CSMLightingManager(scene, camera, {
  cascades: 4,
  maxFar: 600,
  splitMeters: [20, 75, 200],
  lightDirection: SUN_DIR.clone().negate().normalize(),
  lightIntensity: sun.intensity,
  lightColor: sun.color.getHex(),
});

// Re-centre the shadow box on the player, snapped to whole shadow texels so the
// shadow edges stop crawling as we walk.
const SHADOW_TEXEL = (SHADOW_HALF * 2) / sun.shadow.mapSize.x;
function updateSunShadow(focus) {
  if (!sun.visible) return;
  const fx = Math.round(focus.x / SHADOW_TEXEL) * SHADOW_TEXEL;
  const fz = Math.round(focus.z / SHADOW_TEXEL) * SHADOW_TEXEL;
  sun.target.position.set(fx, 0, fz);
  sun.position.set(fx, 0, fz).addScaledVector(SUN_DIR, SUN_DIST);
  sun.target.updateMatrixWorld();
  csm.setLightDirection(new THREE.Vector3().subVectors(sun.target.position, sun.position).normalize());
}

// Cool silver-blue Moonlight for authentic Japanese night ambiance
const moon = new THREE.DirectionalLight(0x9bc8f5, 0.85);
moon.position.set(70, 130, 90);
moon.target.position.set(0, 4, 35);
moon.visible = false;

// ---------------------------------------------------------------------------
// Post-processing: Stage A PostProcessingPipeline
// ---------------------------------------------------------------------------
const isSoftwareGL = (() => {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rend = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    return /swiftshader|llvmpipe|software/i.test(rend);
  } catch (_) {
    return false;
  }
})();
const postProcessing = new PostProcessingPipeline(renderer, scene, camera, { quality, preset: 'shinto', enableGTAO: !isSoftwareGL });
const composer = postProcessing.composer;
const bloom = postProcessing.bloomPass;

// ---------------------------------------------------------------------------
// Sky dome
//
// A flat background colour gives the precinct a dead white ceiling. This is a
// gradient from horizon to zenith with a glow around whichever luminary is up,
// so the sky reads as depth by day and as a moonlit dome at night. The horizon
// colour is kept in step with the fog so distant geometry dissolves into it.
// ---------------------------------------------------------------------------
const skyUniforms = {
  uHorizon: { value: new THREE.Color(0xd8e6ee) },
  uZenith: { value: new THREE.Color(0x6f9fd8) },
  uGlow: { value: new THREE.Color(0xfff0d0) },
  uGlowDir: { value: SUN_DIR.clone() },
  uGlowStrength: { value: 0.5 },
  uGlowTightness: { value: 12.0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(1700, 32, 18),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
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

const DAY_SKY = {
  horizon: 0xdfe9f0, zenith: 0x5b8fd0, glow: 0xffeccc,
  dir: SUN_DIR.clone(), strength: 0.55, tightness: 9.0,
};
const NIGHT_SKY = {
  horizon: 0x0b1526, zenith: 0x02040c, glow: 0x8fb4e8,
  dir: new THREE.Vector3(70, 130, 90).normalize(), strength: 0.22, tightness: 26.0,
};
function applySky(s) {
  skyUniforms.uHorizon.value.setHex(s.horizon);
  skyUniforms.uZenith.value.setHex(s.zenith);
  skyUniforms.uGlow.value.setHex(s.glow);
  skyUniforms.uGlowDir.value.copy(s.dir);
  skyUniforms.uGlowStrength.value = s.strength;
  skyUniforms.uGlowTightness.value = s.tightness;
}
applySky(DAY_SKY);

const loader = new THREE.TextureLoader();
AssetManager.initAssetLoaders(renderer);
const maxAniso = renderer.capabilities.getMaxAnisotropy();
let environmentClosed = false;

loader.load('./data/env_equirect.png', t => {
  if (environmentClosed) { t.dispose(); return; }
  const pmrem = new THREE.PMREMGenerator(renderer);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  scene.userData.environmentTarget = pmrem.fromEquirectangular(t);
  scene.environment = scene.userData.environmentTarget.texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.65;
  t.dispose();
});

function tex(url, rx = 1, ry = 1) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  AssetManager.loadCompressedTexture(renderer, url, {
    colorSpace: THREE.SRGBColorSpace,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeat: new THREE.Vector2(rx, ry),
  }).then(loaded => {
    copyCompressedTextureProps(t, loaded);
  }).catch(err => {
    console.warn(`[shinto tex] Failed to load ${url}:`, err);
    loader.load(url, fallbackTex => {
      t.image = fallbackTex.image;
      t.needsUpdate = true;
    });
  });
  return t;
}
function ntex(url, rx = 1, ry = 1) {
  const t = new THREE.Texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.anisotropy = maxAniso;
  AssetManager.loadCompressedTexture(renderer, url, {
    colorSpace: THREE.LinearSRGBColorSpace,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeat: new THREE.Vector2(rx, ry),
  }).then(loaded => {
    copyCompressedTextureProps(t, loaded);
  }).catch(err => {
    console.warn(`[shinto ntex] Failed to load ${url}:`, err);
    loader.load(url, fallbackTex => {
      t.image = fallbackTex.image;
      t.needsUpdate = true;
    });
  });
  return t;
}

// ---------------------------------------------------------------------------
// Textures & Material Library
// ---------------------------------------------------------------------------
// Repeats stay at 1×1 for everything that goes through worldUV() below: those
// materials get their tiling from the prop's real dimensions instead.
const woodDiff = tex('./textures/nature/wood_diff.jpg');
const woodN = ntex('./textures/nature/wood_n.jpg');
const woodR = tex('./textures/nature/wood_r.jpg');

const barkDiff = tex('./textures/nature/bark_diff.jpg');
const barkN = ntex('./textures/nature/bark_n.jpg');

const shingleDiff = tex('./textures/nature/shingle_diff.jpg');
const shingleN = ntex('./textures/nature/shingle_n.jpg');
const shingleRedDiff = tex('./textures/nature/shingle_red_diff.jpg');
const shingleRedN = ntex('./textures/nature/shingle_red_n.jpg');

const paverDiff = tex('./textures/nature/paver_diff.jpg');
const paverN = ntex('./textures/nature/paver_n.jpg');
const paverR = tex('./textures/nature/paver_r.jpg');

const dirtDiff = tex('./textures/nature/dirt_diff.jpg');
const dirtN = ntex('./textures/nature/dirt_n.jpg');

// The lawn and the car park are single fixed-size planes, so they carry their
// own explicit tiling rather than going through worldUV().
const grassDiff = tex('./textures/la/grass_diffuse.jpg', 4, 4);
const waterN = ntex('./textures/la/water_normal.jpg', 8, 8);

const asphaltA = tex('./textures/CP_Asphalt_A.webp', 40, 23);
const asphaltN = ntex('./textures/CP_Asphalt_N.webp', 40, 23);

// Real NASA-sourced satellite imagery (public domain) for the desk globe, so
// the continents read as Earth instead of a hand-painted approximation.
const earthColorT = tex('./textures/earth/earth_atmos_2048.jpg');
earthColorT.wrapT = THREE.ClampToEdgeWrapping;
const earthNormalT = ntex('./textures/earth/earth_normal_2048.jpg');
earthNormalT.wrapT = THREE.ClampToEdgeWrapping;

// ---------------------------------------------------------------------------
// Procedural textures
//
// foliage_diff.jpg depicts leaf litter, so the precinct paints foliage onto a
// canvas. The washi panels, rice-straw shimenawa and raked karesansui gravel
// also use procedural textures, which tile and can be tinted as needed.
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function canvasTexture(canvas, { srgb = true, rx = 1, ry = 1 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

// Sobel the luminance of a painted canvas into a tangent-space normal map, so
// each procedural surface gets relief that matches its own artwork instead of
// borrowing an unrelated one. Sampling wraps, so the result tiles like the
// source does.
function normalFromCanvas(src, strength = 2.0, { useAlpha = false } = {}) {
  const size = src.width;
  const px = src.getContext('2d').getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  if (useAlpha) {
    for (let i = 0; i < size * size; i++) {
      const a = px[i * 4 + 3] / 255;
      const lum = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
      h[i] = a * (0.35 + 0.65 * lum);
    }
  } else {
    for (let i = 0; i < size * size; i++) {
      h[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
    }
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const out = makeCanvas(size);
  const og = out.getContext('2d');
  const img = og.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * strength;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  og.putImageData(img, 0, 0);
  return out;
}

// Blend two hex colours. The shaded understorey tones are derived from the
// species palette this way rather than hand-listed a second time.
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = sh => Math.round((pa >> sh & 255) * (1 - t) + (pb >> sh & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

// ---------------------------------------------------------------------------
// Botanical Leaf & Blossom Art: Realistic Japanese Flora
// ---------------------------------------------------------------------------

// Japanese Maple (Momiji / Acer palmatum): 7 deeply cleft, sharply serrated lobes
// with primary radiating veins and delicate sub-veins.
function drawMapleLeaf(g, scale, fill, vein, accentFill) {
  g.save();
  const lobes = [
    { a: -1.45, len: 0.44, w: 0.13, teeth: 2 },
    { a: -0.96, len: 0.72, w: 0.16, teeth: 3 },
    { a: -0.45, len: 0.90, w: 0.18, teeth: 4 },
    { a:  0.00, len: 1.05, w: 0.19, teeth: 4 },
    { a:  0.45, len: 0.90, w: 0.18, teeth: 4 },
    { a:  0.96, len: 0.72, w: 0.16, teeth: 3 },
    { a:  1.45, len: 0.44, w: 0.13, teeth: 2 },
  ];

  // Slender crimson petiole (leaf stem)
  g.strokeStyle = '#72121e';
  g.lineWidth = Math.max(1.3, scale * 0.038);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(scale * 0.04, scale * 0.18, scale * 0.02, scale * 0.38);
  g.stroke();

  const pt = (a, r) => [Math.sin(a) * scale * r, -Math.cos(a) * scale * r];

  // Serrated leaf contour with fine sharp marginal teeth
  g.beginPath();
  const [bStartX, bStartY] = pt(-1.58, 0.12);
  g.moveTo(bStartX, bStartY);

  for (let i = 0; i < lobes.length; i++) {
    const L = lobes[i];
    const tipR = L.len;
    const [tx, ty] = pt(L.a, tipR);
    const sinusR = 0.24;

    // Up left side with serrations
    const numT = L.teeth;
    for (let t = 1; t <= numT; t++) {
      const frac = t / (numT + 1);
      const sideA = L.a - L.w * Math.sin(frac * Math.PI);
      const toothBaseR = sinusR + (tipR - sinusR) * (frac - 0.05);
      const toothTipR = sinusR + (tipR - sinusR) * frac + 0.035;
      const [tbx, tby] = pt(sideA, toothBaseR);
      const [ttx, tty] = pt(sideA - 0.04, toothTipR);
      g.lineTo(tbx, tby);
      g.lineTo(ttx, tty);
    }

    // Lobe tip
    g.lineTo(tx, ty);

    // Down right side with serrations
    for (let t = numT; t >= 1; t--) {
      const frac = t / (numT + 1);
      const sideA = L.a + L.w * Math.sin(frac * Math.PI);
      const toothTipR = sinusR + (tipR - sinusR) * frac + 0.035;
      const toothBaseR = sinusR + (tipR - sinusR) * (frac - 0.05);
      const [ttx, tty] = pt(sideA + 0.04, toothTipR);
      const [tbx, tby] = pt(sideA, toothBaseR);
      g.lineTo(ttx, tty);
      g.lineTo(tbx, tby);
    }

    // Sinus between lobes
    if (i < lobes.length - 1) {
      const midA = (lobes[i].a + lobes[i + 1].a) * 0.5;
      const [sx, sy] = pt(midA, sinusR);
      g.quadraticCurveTo(sx * 1.1, sy * 1.1, sx, sy);
    }
  }

  const [bEndX, bEndY] = pt(1.58, 0.12);
  g.lineTo(bEndX, bEndY);
  g.quadraticCurveTo(0, scale * 0.08, bStartX, bStartY);
  g.closePath();

  // Autumn flame gradient
  const grad = g.createRadialGradient(0, scale * 0.05, scale * 0.05, 0, 0, scale * 1.05);
  grad.addColorStop(0, '#6d0b16');
  grad.addColorStop(0.3, fill);
  grad.addColorStop(0.72, accentFill || mixHex(fill, '#ff8c2b', 0.55));
  grad.addColorStop(1, '#ffaf38');
  g.fillStyle = grad;
  g.fill();

  // Delicate translucent rim highlight
  g.strokeStyle = 'rgba(255, 185, 80, 0.35)';
  g.lineWidth = Math.max(0.8, scale * 0.018);
  g.stroke();

  // Primary radiating veins
  g.strokeStyle = vein || 'rgba(255, 215, 110, 0.65)';
  g.lineWidth = Math.max(1.1, scale * 0.026);
  g.lineCap = 'round';
  for (const L of lobes) {
    const [tx, ty] = pt(L.a, L.len * 0.92);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(tx, ty);
    g.stroke();

    // Lateral secondary veins
    g.save();
    g.lineWidth = Math.max(0.7, scale * 0.014);
    g.globalAlpha *= 0.5;
    for (let s = 1; s <= 3; s++) {
      const f = s * 0.24;
      const [vx, vy] = pt(L.a, L.len * f);
      const [vlx, vly] = pt(L.a - 0.22, L.len * (f + 0.12));
      const [vrx, vry] = pt(L.a + 0.22, L.len * (f + 0.12));
      g.beginPath(); g.moveTo(vx, vy); g.lineTo(vlx, vly); g.stroke();
      g.beginPath(); g.moveTo(vx, vy); g.lineTo(vrx, vry); g.stroke();
    }
    g.restore();
  }

  g.restore();
}

// Japanese Black Pine (Matsu / Pinus thunbergii): dense needle pairs radiating
// in a layered brush-like cushion with woody bud candles and silvery highlights.
function drawPineTuft(g, scale, fill, vein) {
  g.save();
  const n = 28;

  // Woody central candle bud
  const budGrad = g.createLinearGradient(0, scale * 0.12, 0, -scale * 0.14);
  budGrad.addColorStop(0, '#3a2211');
  budGrad.addColorStop(0.6, '#724823');
  budGrad.addColorStop(1, '#9e6a37');
  g.fillStyle = budGrad;
  g.beginPath();
  g.ellipse(0, 0, scale * 0.09, scale * 0.14, 0, 0, Math.PI * 2);
  g.fill();

  // 1. Deep shadow needles (background depth)
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = -1.35 + t * 2.7;
    const len = scale * (0.75 + ((i * 7) % 5) * 0.06);
    const curve = Math.sin(a) * scale * 0.22;
    g.strokeStyle = '#0d210f';
    g.lineWidth = Math.max(1.2, scale * 0.040);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, scale * 0.04);
    g.quadraticCurveTo(Math.sin(a) * len * 0.45 + curve, -Math.cos(a) * len * 0.45,
      Math.sin(a) * len, -Math.cos(a) * len);
    g.stroke();
  }

  // 2. Mid-layer needles (rich evergreen body)
  for (let i = 0; i < n - 4; i++) {
    const t = (i + 0.5) / (n - 4);
    const a = -1.22 + t * 2.44;
    const len = scale * (0.82 + ((i * 5) % 4) * 0.06);
    const curve = Math.sin(a) * scale * 0.18;
    g.strokeStyle = fill;
    g.lineWidth = Math.max(1.4, scale * 0.046);
    g.beginPath();
    g.moveTo(0, scale * 0.02);
    g.quadraticCurveTo(Math.sin(a) * len * 0.5 + curve, -Math.cos(a) * len * 0.5,
      Math.sin(a) * len, -Math.cos(a) * len);
    g.stroke();
  }

  // 3. Foreground sunlit needles with silvery stoma band
  for (let i = 0; i < n - 8; i += 2) {
    const t = i / (n - 9);
    const a = -1.1 + t * 2.2;
    const len = scale * (0.78 + ((i * 3) % 4) * 0.05);
    const curve = Math.sin(a) * scale * 0.15;
    g.strokeStyle = '#4e9241';
    g.lineWidth = Math.max(1.1, scale * 0.034);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(Math.sin(a) * len * 0.5 + curve, -Math.cos(a) * len * 0.5,
      Math.sin(a) * len, -Math.cos(a) * len);
    g.stroke();

    // Silvery needle sheen
    g.strokeStyle = 'rgba(225, 248, 220, 0.45)';
    g.lineWidth = Math.max(0.6, scale * 0.016);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(Math.sin(a) * len * 0.5 + curve, -Math.cos(a) * len * 0.5,
      Math.sin(a) * len * 0.88, -Math.cos(a) * len * 0.88);
    g.stroke();
  }

  // Fascicle sheath collar at needle base
  g.fillStyle = '#654e31';
  g.beginPath();
  g.ellipse(0, scale * 0.05, scale * 0.11, scale * 0.06, 0, 0, Math.PI * 2);
  g.fill();

  g.restore();
}

// Single Sakura Petal: heart-shaped, notched apex, delicate translucent gradient
// and fine radial vein creases.
function drawSakuraPetal(g, len, w, fillBase, fillEdge) {
  g.save();
  const grad = g.createLinearGradient(0, 0, 0, -len);
  grad.addColorStop(0, fillBase);
  grad.addColorStop(0.35, fillEdge);
  // Keep a blush in the sunlit half. Pure white across most of every petal
  // clipped all the flowers into one paper-looking patch under the strong sun.
  grad.addColorStop(0.82, mixHex(fillEdge, '#ffffff', 0.42));
  grad.addColorStop(1, mixHex(fillEdge, '#ffffff', 0.68));
  g.fillStyle = grad;

  // Notched obovate petal
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-w * 0.72, -len * 0.32, -w * 1.05, -len * 0.76, -w * 0.42, -len);
  g.quadraticCurveTo(-w * 0.15, -len * 0.86, 0, -len * 0.88);
  g.quadraticCurveTo(w * 0.15, -len * 0.86, w * 0.42, -len);
  g.bezierCurveTo(w * 1.05, -len * 0.76, w * 0.72, -len * 0.32, 0, 0);
  g.fill();

  // Translucent petal crease streaks
  g.strokeStyle = 'rgba(215, 65, 105, 0.22)';
  g.lineWidth = Math.max(0.6, len * 0.024);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(-w * 0.15, -len * 0.5, -w * 0.22, -len * 0.82);
  g.stroke();
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(w * 0.15, -len * 0.5, w * 0.22, -len * 0.82);
  g.stroke();

  g.restore();
}

// Fully open Cherry Blossom (Sakura): 5 overlapping notched petals, wine-red
// calyx cup, radiating stamen filaments with golden anthers, and central pistil.
function drawSakuraBlossom(g, scale, fillBase, fillEdge, centerColor = '#b31d45') {
  g.save();

  // Calyx sepals visible between petals
  g.fillStyle = '#661528';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + Math.PI / 5;
    const sx = Math.cos(a) * scale * 0.32;
    const sy = Math.sin(a) * scale * 0.32;
    g.beginPath();
    g.arc(sx, sy, scale * 0.06, 0, Math.PI * 2);
    g.fill();
  }

  // 5 overlapping petals
  const pLen = scale * 0.70;
  const pW = scale * 0.42;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2 + (i % 2 === 0 ? 0.02 : -0.02);
    g.save();
    g.rotate(a);
    drawSakuraPetal(g, pLen, pW, fillBase, fillEdge);
    g.restore();
  }

  // Deep wine-red central cup / nectary
  const gradCenter = g.createRadialGradient(0, 0, 0, 0, 0, scale * 0.30);
  gradCenter.addColorStop(0, centerColor);
  gradCenter.addColorStop(0.45, 'rgba(185, 30, 75, 0.85)');
  gradCenter.addColorStop(0.75, 'rgba(235, 75, 125, 0.4)');
  gradCenter.addColorStop(1, 'rgba(255, 190, 210, 0)');
  g.fillStyle = gradCenter;
  g.beginPath();
  g.arc(0, 0, scale * 0.30, 0, Math.PI * 2);
  g.fill();

  // Delicate stamen filaments & golden anthers
  const stamenCount = 18;
  g.lineWidth = Math.max(0.8, scale * 0.022);
  for (let s = 0; s < stamenCount; s++) {
    const sa = (s / stamenCount) * Math.PI * 2 + ((s * 3) % 7) * 0.06;
    const sl = scale * (0.16 + (s % 4) * 0.035);
    const sx = Math.cos(sa) * sl;
    const sy = Math.sin(sa) * sl;

    g.strokeStyle = s % 2 === 0 ? 'rgba(245, 185, 205, 0.9)' : 'rgba(220, 75, 115, 0.8)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(sx, sy);
    g.stroke();

    g.fillStyle = '#ffc820';
    g.beginPath();
    g.arc(sx, sy, Math.max(1.1, scale * 0.035), 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e59400';
    g.beginPath();
    g.arc(sx, sy, Math.max(0.6, scale * 0.018), 0, Math.PI * 2);
    g.fill();
  }

  // Emerald central pistil
  g.fillStyle = '#5c8a24';
  g.beginPath();
  g.arc(0, 0, Math.max(1.2, scale * 0.042), 0, Math.PI * 2);
  g.fill();

  g.restore();
}

// Side-profile Sakura Blossom: shows red pedicel, calyx cup, upward opening petals
function drawSakuraSideBlossom(g, scale, fillBase, fillEdge) {
  g.save();
  // Pedicel stem
  g.strokeStyle = '#7c2836';
  g.lineWidth = Math.max(1.2, scale * 0.038);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, scale * 0.45);
  g.quadraticCurveTo(scale * 0.06, scale * 0.22, 0, scale * 0.05);
  g.stroke();

  // Wine-red calyx cup
  g.fillStyle = '#6a1224';
  g.beginPath();
  g.moveTo(-scale * 0.16, scale * 0.08);
  g.lineTo(scale * 0.16, scale * 0.08);
  g.lineTo(scale * 0.10, -scale * 0.08);
  g.lineTo(-scale * 0.10, -scale * 0.08);
  g.closePath();
  g.fill();

  const grad = g.createLinearGradient(0, scale * 0.05, 0, -scale * 0.55);
  grad.addColorStop(0, fillBase);
  grad.addColorStop(0.45, fillEdge);
  grad.addColorStop(1, '#ffffff');
  g.fillStyle = grad;

  // Left petal
  g.beginPath();
  g.moveTo(-scale * 0.06, 0);
  g.bezierCurveTo(-scale * 0.38, -scale * 0.2, -scale * 0.42, -scale * 0.48, -scale * 0.15, -scale * 0.55);
  g.bezierCurveTo(-scale * 0.05, -scale * 0.45, -scale * 0.02, -scale * 0.2, 0, 0);
  g.fill();

  // Right petal
  g.beginPath();
  g.moveTo(scale * 0.06, 0);
  g.bezierCurveTo(scale * 0.38, -scale * 0.2, scale * 0.42, -scale * 0.48, scale * 0.15, -scale * 0.55);
  g.bezierCurveTo(scale * 0.05, -scale * 0.45, scale * 0.02, -scale * 0.2, 0, 0);
  g.fill();

  // Center petal
  g.beginPath();
  g.moveTo(-scale * 0.12, 0);
  g.bezierCurveTo(-scale * 0.18, -scale * 0.3, -scale * 0.12, -scale * 0.60, 0, -scale * 0.62);
  g.bezierCurveTo(scale * 0.12, -scale * 0.60, scale * 0.18, -scale * 0.3, scale * 0.12, 0);
  g.fill();

  // Stamens peeking out
  for (let s = -2; s <= 2; s++) {
    const sx = s * scale * 0.05;
    g.strokeStyle = 'rgba(240, 180, 200, 0.9)';
    g.lineWidth = Math.max(0.8, scale * 0.022);
    g.beginPath();
    g.moveTo(sx * 0.4, -scale * 0.2);
    g.lineTo(sx, -scale * 0.65);
    g.stroke();
    g.fillStyle = '#ffca28';
    g.beginPath();
    g.arc(sx, -scale * 0.65, Math.max(1, scale * 0.03), 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

// Sakura Bud on pedicel
function drawSakuraBud(g, scale, fillBase) {
  g.save();
  g.strokeStyle = '#7c2836';
  g.lineWidth = Math.max(1.1, scale * 0.036);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, scale * 0.35);
  g.quadraticCurveTo(scale * 0.05, scale * 0.15, 0, 0);
  g.stroke();

  g.fillStyle = '#5c1020';
  g.beginPath();
  g.arc(0, 0, scale * 0.12, 0, Math.PI * 2);
  g.fill();

  const bGrad = g.createRadialGradient(0, -scale * 0.12, 0, 0, -scale * 0.12, scale * 0.25);
  bGrad.addColorStop(0, '#ffffff');
  bGrad.addColorStop(0.4, fillBase);
  bGrad.addColorStop(1, '#9e1438');
  g.fillStyle = bGrad;
  g.beginPath();
  g.moveTo(-scale * 0.11, 0);
  g.quadraticCurveTo(-scale * 0.15, -scale * 0.18, 0, -scale * 0.28);
  g.quadraticCurveTo(scale * 0.15, -scale * 0.18, scale * 0.11, 0);
  g.closePath();
  g.fill();

  g.restore();
}

// Young bronze-copper leaflet emerging alongside sakura blossoms
function drawSakuraYoungLeaf(g, length, bronze) {
  g.save();
  const grad = g.createLinearGradient(-length * 0.25, 0, length * 0.25, 0);
  grad.addColorStop(0, bronze ? '#7a452a' : '#556e31');
  grad.addColorStop(0.52, bronze ? '#a97644' : '#87994e');
  grad.addColorStop(1, bronze ? '#8a5237' : '#667b38');
  g.fillStyle = grad;

  // Prunus leaves are ovate, with a pointed end and fine forward-facing teeth.
  const teeth = 11;
  g.beginPath();
  g.moveTo(0, 0);
  for (const side of [1, -1]) {
    for (let i = 1; i < teeth * 2; i++) {
      const t = (side > 0 ? i : teeth * 2 - i) / (teeth * 2);
      const width = Math.sin(Math.PI * Math.pow(t, 0.8)) * length * 0.235;
      const notch = i % 2 === 0;
      g.lineTo(side * width * (notch ? 0.90 : 1), -length * (t + (notch ? 0 : 0.012)));
    }
    g.lineTo(0, side > 0 ? -length : 0);
  }
  g.fill();

  g.strokeStyle = bronze ? '#be9561' : '#a9ad62';
  g.lineWidth = length * 0.022;
  g.beginPath();
  g.moveTo(0, length * 0.17);
  g.quadraticCurveTo(-length * 0.045, -length * 0.45, 0, -length * 0.93);
  for (let i = 1; i <= 5; i++) {
    const t = i * 0.13;
    const spread = Math.sin(Math.PI * t) * length * 0.17;
    g.moveTo(-length * 0.02, -t * length);
    g.quadraticCurveTo(-spread * 0.8, -(t + 0.055) * length, -spread, -(t + 0.14) * length);
    g.moveTo(-length * 0.02, -t * length);
    g.quadraticCurveTo(spread * 0.7, -(t + 0.055) * length, spread, -(t + 0.14) * length);
  }
  g.stroke();
  g.restore();
}

function makeSakuraSprig(seed, tones, center) {
  const size = 256;
  const canvas = makeCanvas(size);
  const g = canvas.getContext('2d');
  const rnd = mulberry32(seed);
  const bend = (rnd() - 0.5) * 50;
  const twigX = t => size / 2 + bend * t * t;
  const twigY = t => 240 - 204 * t;
  const pickTone = () => tones[Math.floor(rnd() * tones.length)];
  g.strokeStyle = '#795244';
  g.lineCap = 'round';
  g.lineWidth = 2.8;
  g.beginPath();
  g.moveTo(twigX(0), twigY(0));
  g.quadraticCurveTo(twigX(0), twigY(0.5), twigX(1), twigY(1));
  g.stroke();

  // Short pedicels and alternating leaves emerge from the same five nodes.
  for (let node = 0; node < 5; node++) {
    const t = 0.17 + node * 0.17;
    const x = twigX(t), y = twigY(t);
    const side = node % 2 === 0 ? 1 : -1;
    g.save();
    g.translate(x, y);
    g.rotate(side * (0.85 + rnd() * 0.55));
    drawSakuraYoungLeaf(g, 26 + rnd() * 26, rnd() < 0.42);
    g.restore();

    const count = 4 + Math.floor(rnd() * 2);
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.95 + i / (count - 1) * Math.PI * 0.86 + (rnd() - 0.5) * 0.36;
      const length = 20 + rnd() * 27;
      const tipX = x + Math.cos(angle) * length * side;
      const tipY = y + Math.sin(angle) * length;
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(tipX, y - 2, tipX, tipY);
      g.stroke();

      const scale = 12 + rnd() * 11;
      const tone = pickTone();
      const edge = pickTone();
      const pose = rnd();
      g.save();
      g.translate(tipX, tipY);
      g.rotate((rnd() - 0.5) * 1.9);
      if (pose < 0.14) drawSakuraBud(g, scale, tone);
      else if (pose < 0.45) drawSakuraSideBlossom(g, scale, tone, edge);
      else drawSakuraBlossom(g, scale, tone, edge, center);
      g.restore();
    }
  }

  return canvasTexture(canvas);
}

// Bamboo Blade: graceful arching lanceolate leaf with sunlit highlight and midrib
function drawBambooBlade(g, scale, fill, vein) {
  g.save();
  const grad = g.createLinearGradient(-scale * 0.2, 0, scale * 0.2, 0);
  grad.addColorStop(0, mixHex(fill, '#234412', 0.35));
  grad.addColorStop(0.4, fill);
  grad.addColorStop(0.7, mixHex(fill, '#a2d658', 0.4));
  grad.addColorStop(1, mixHex(fill, '#234412', 0.4));
  g.fillStyle = grad;

  g.beginPath();
  g.moveTo(0, -scale * 1.05);
  g.quadraticCurveTo(scale * 0.24, -scale * 0.32, 0, scale * 0.92);
  g.quadraticCurveTo(-scale * 0.24, -scale * 0.32, 0, -scale * 1.05);
  g.fill();

  g.fillStyle = 'rgba(255, 255, 255, 0.18)';
  g.beginPath();
  g.moveTo(0, -scale * 1.0);
  g.quadraticCurveTo(scale * 0.12, -scale * 0.32, 0, scale * 0.85);
  g.lineTo(0, -scale * 1.0);
  g.fill();

  g.strokeStyle = vein;
  g.lineWidth = Math.max(0.9, scale * 0.028);
  g.globalAlpha *= 0.65;
  g.beginPath();
  g.moveTo(0, -scale * 0.98);
  g.lineTo(0, scale * 0.92);
  g.stroke();
  g.globalAlpha /= 0.65;

  g.restore();
}

function drawLeafKind(g, kind, scale, fill, vein, fillEdge) {
  if (kind === 'pine') drawPineTuft(g, scale, fill, vein);
  else if (kind === 'bamboo') drawBambooBlade(g, scale, fill, vein);
  else drawMapleLeaf(g, scale, fill, vein, fillEdge);
}

// One card = a realistic botanical foliage clump. Branching woody twigs anchor
// the leaves/blossoms organically, multiple depth layers provide rich volume,
// and the perimeter is formed of intact, natural leaf tips and petals rather
// than arbitrary cutout masks.
function makeFoliageClump(kind, tones, vein, {
  size = 512, count = 38, seed = 7, scaleMin = 0.06, scaleMax = 0.13, spray = false,
} = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.clearRect(0, 0, size, size);
  const cx = size / 2, cy = spray ? size * 0.22 : size / 2;

  // 1. Organic branching woody twig structure
  const twigCount = spray ? 6 : 8;
  g.strokeStyle = '#3d2b1b';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let t = 0; t < twigCount; t++) {
    const baseAng = spray ? (t / twigCount - 0.5) * 1.4 + Math.PI / 2 : (t / twigCount) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    const twigLen = size * (spray ? (0.28 + rnd() * 0.15) : (0.22 + rnd() * 0.16));
    const tx = cx + Math.cos(baseAng) * twigLen;
    const ty = cy + Math.sin(baseAng) * twigLen;
    g.lineWidth = Math.max(1.4, size * 0.007);
    g.globalAlpha = 0.85;
    g.beginPath();
    g.moveTo(cx, cy);
    const midX = cx + Math.cos(baseAng + (rnd() - 0.5) * 0.3) * twigLen * 0.55;
    const midY = cy + Math.sin(baseAng + (rnd() - 0.5) * 0.3) * twigLen * 0.55;
    g.quadraticCurveTo(midX, midY, tx, ty);
    g.stroke();

    if (rnd() < 0.6) {
      const subAng = baseAng + (rnd() < 0.5 ? 0.5 : -0.5);
      const subLen = twigLen * (0.35 + rnd() * 0.3);
      g.lineWidth = Math.max(1.2, size * 0.0045);
      g.beginPath();
      g.moveTo(midX, midY);
      g.lineTo(midX + Math.cos(subAng) * subLen, midY + Math.sin(subAng) * subLen);
      g.stroke();
    }
  }
  g.globalAlpha = 1;

  // 2. Understorey deep core layer
  if (!spray) {
    const shade = kind === 'pine' ? '#081708' : '#3d0c06';
    // Real self-shadowing already darkens the core; baking in more on top
    // turned the crown into a dusty mauve.
    const backTones = tones.map(t => mixHex(t, shade, 0.4));
    const backCount = Math.round(count * 0.6);
    for (let i = 0; i < backCount; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.pow(rnd(), 0.6) * size * 0.22;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      const sc = size * (scaleMin + rnd() * (scaleMax - scaleMin)) * 1.35;
      const rot = rnd() * Math.PI * 2;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.globalAlpha = 0.92;
      drawLeafKind(g, kind, sc, backTones[(rnd() * backTones.length) | 0], vein, backTones[(rnd() * backTones.length) | 0]);
      g.restore();
    }
  }

  // 3. Mid layer: lush foliage body
  const midCount = count;
  for (let i = 0; i < midCount; i++) {
    const ang = spray ? (rnd() - 0.5) * 1.6 + Math.PI / 2 : rnd() * Math.PI * 2;
    const rad = Math.pow(rnd(), spray ? 0.45 : 0.55) * size * (spray ? 0.40 : 0.32);
    const x = cx + Math.cos(ang) * rad * (spray ? 0.6 : 1);
    const y = cy + Math.sin(ang) * rad;
    const sc = size * (scaleMin + rnd() * (scaleMax - scaleMin));
    const rot = spray ? ang + (rnd() - 0.5) * 0.4 : rnd() * Math.PI * 2;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = 0.95;

    drawLeafKind(g, kind, sc, tones[(rnd() * tones.length) | 0], vein, tones[(rnd() * tones.length) | 0]);
    g.restore();
  }

  // 4. Foreground / Outer Rim Layer: perfectly formed leaves, buds, and petals
  // that form the natural organic perimeter without harsh cutting
  const rimCount = Math.round(count * 0.42);
  for (let i = 0; i < rimCount; i++) {
    const ang = spray ? (rnd() - 0.5) * 1.7 + Math.PI / 2 : rnd() * Math.PI * 2;
    const rad = size * (0.28 + Math.pow(rnd(), 0.7) * 0.16);
    const x = cx + Math.cos(ang) * rad * (spray ? 0.65 : 1);
    const y = cy + Math.sin(ang) * rad;
    const sc = size * (scaleMin + rnd() * (scaleMax - scaleMin)) * 0.9;
    const rot = spray ? ang + (rnd() - 0.5) * 0.45 : rnd() * Math.PI * 2;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalAlpha = 1.0;

    drawLeafKind(g, kind, sc, tones[(rnd() * tones.length) | 0], vein, tones[(rnd() * tones.length) | 0]);
    g.restore();
  }

  return c;
}

// These cards are small and physically curved in 3D, so generating a 512px
// Sobel normal map for every variation adds a long main-thread stall for detail
// that is below a pixel at normal play distance. Keep normals opt-in for the
// rare close-up card; colour + alpha are enough for tree foliage.
function foliageSheets(n, kind, tones, vein, opts = {}) {
  return Array.from({ length: n }, (_, i) => {
    const c = makeFoliageClump(kind, tones, vein, { ...opts, seed: (opts.seed ?? 7) + i * 101 });
    const map = canvasTexture(c);
    const nC = opts.normalStrength
      ? normalFromCanvas(c, opts.normalStrength, { useAlpha: true })
      : null;
    const normalMap = nC ? canvasTexture(nC, { srgb: false }) : null;
    return { map, normalMap };
  });
}

function foliageMats(texes, { alphaTest = 0.22, roughness = 0.64, normalScale = 1.15, alphaToCoverage = true } = {}) {
  return texes.map(entry => {
    const map = entry.map || entry;
    const normalMap = entry.normalMap || null;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness, metalness: 0.02,
      map, alphaTest, alphaToCoverage,
      side: THREE.DoubleSide,
    });
    if (normalMap) {
      mat.normalMap = normalMap;
      mat.normalScale = new THREE.Vector2(normalScale, normalScale);
    }
    return mat;
  });
}

function sakuraMaterials(maps) {
  const materials = foliageMats(maps, { alphaTest: 0.39, roughness: 0.9, alphaToCoverage: false });
  for (const mat of materials) {
    // A little transmitted light keeps the flowers readable under the crown.
    mat.emissiveMap = mat.map;
    mat.emissive.setHex(0xffffff);
    mat.emissiveIntensity = 0.2;
  }
  return materials;
}

// Washi: long paper fibres caught in the pulp, plus a faint cloudiness.
function makeWashiCanvas({ size = 512, seed = 3 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#f7f3e8';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    g.globalAlpha = 0.03 + rnd() * 0.05;
    g.fillStyle = rnd() < 0.5 ? '#ffffff' : '#ded5c0';
    const r = 30 + rnd() * 90;
    g.beginPath();
    g.ellipse(rnd() * size, rnd() * size, r, r * (0.5 + rnd()), rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size, y = rnd() * size;
    const len = 12 + rnd() * 48;
    const rot = rnd() * Math.PI;
    g.globalAlpha = 0.10 + rnd() * 0.22;
    g.strokeStyle = rnd() < 0.6 ? '#cdc2a6' : '#ffffff';
    g.lineWidth = 0.6 + rnd() * 1.0;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.beginPath();
    g.moveTo(-len / 2, 0);
    g.lineTo(len / 2, 0);
    g.stroke();
    g.restore();
  }
  g.globalAlpha = 1;
  return c;
}

// Shimenawa: two rice-straw strands laid up into a left-hand twist.
function makeRopeCanvas({ size = 512, seed = 11 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#8f7a4e';
  g.fillRect(0, 0, size, size);
  const strands = 5;
  for (let s = 0; s < strands; s++) {
    for (let k = 0; k < 90; k++) {
      const t = k / 90;
      const y = t * size;
      const x = ((s / strands + t * 0.62) % 1) * size;
      g.globalAlpha = 0.5 + rnd() * 0.4;
      g.strokeStyle = ['#cbb681', '#b7a068', '#a68e58', '#dcc994'][(rnd() * 4) | 0];
      g.lineWidth = size / strands * (0.5 + rnd() * 0.35);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + size * 0.09, y + size / 90 + 2);
      g.stroke();
      g.beginPath();
      g.moveTo(x - size, y);
      g.lineTo(x - size + size * 0.09, y + size / 90 + 2);
      g.stroke();
    }
  }
  // Individual straws catching the light along the lay of the rope.
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * size, y = rnd() * size;
    g.globalAlpha = 0.10 + rnd() * 0.3;
    g.strokeStyle = rnd() < 0.5 ? '#e3d3a4' : '#7d683f';
    g.lineWidth = 0.7;
    g.save();
    g.translate(x, y);
    g.rotate(1.05);
    g.beginPath();
    g.moveTo(-14, 0);
    g.lineTo(14, 0);
    g.stroke();
    g.restore();
  }
  g.globalAlpha = 1;
  return c;
}

// Karesansui: raked furrows in fine white gravel.
function makeRakedGravelCanvas({ size = 512, seed = 19 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#dedbd2';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(120,116,104,0.30)';
    g.fillRect(rnd() * size, rnd() * size, 1.6, 1.6);
  }
  const furrows = 8;
  for (let f = 0; f < furrows; f++) {
    const y = (f + 0.5) * size / furrows;
    const grad = g.createLinearGradient(0, y - size / furrows / 2, 0, y + size / furrows / 2);
    grad.addColorStop(0, 'rgba(90,86,76,0.34)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.30)');
    grad.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(90,86,76,0.34)');
    g.fillStyle = grad;
    g.fillRect(0, y - size / furrows / 2, size, size / furrows);
  }
  return c;
}

// Bamboo culm: waxy vertical striation broken by a node ring per tile.
function makeBambooCanvas({ size = 512, seed = 23 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  const grad = g.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, '#4a6f2c');
  grad.addColorStop(0.35, '#86ab52');
  grad.addColorStop(0.6, '#9cbb63');
  grad.addColorStop(1, '#41631f');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 700; i++) {
    g.globalAlpha = 0.05 + rnd() * 0.14;
    g.strokeStyle = rnd() < 0.5 ? '#c6dc92' : '#3d5c1e';
    g.lineWidth = 0.8 + rnd() * 2.2;
    const x = rnd() * size;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, size);
    g.stroke();
  }
  g.globalAlpha = 1;
  // Node ring, with the pale collar the culm grows above each joint.
  g.fillStyle = '#6d8c38';
  g.fillRect(0, size - 16, size, 12);
  g.fillStyle = 'rgba(226,236,190,0.75)';
  g.fillRect(0, size - 22, size, 6);
  g.fillStyle = 'rgba(40,58,20,0.5)';
  g.fillRect(0, size - 4, size, 4);
  return c;
}

// Checkered Marble Plaza: alternating polished white marble and deep obsidian tiles
function makeCheckeredFloorCanvas({ size = 512, seed = 7, tiles = 8 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const tileSize = size / tiles;
  const rnd = mulberry32(seed);
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const isWhite = (x + y) % 2 === 0;
      g.fillStyle = isWhite ? '#fcfbf7' : '#1e2428';
      g.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
      
      // Marble veining
      g.save();
      g.beginPath();
      g.rect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
      g.clip();
      
      const veins = isWhite ? 6 : 4;
      for (let v = 0; v < veins; v++) {
        g.strokeStyle = isWhite ? 'rgba(180, 175, 165, 0.25)' : 'rgba(255, 255, 255, 0.12)';
        g.lineWidth = 0.8 + rnd() * 1.5;
        g.beginPath();
        let vx = x * tileSize + rnd() * tileSize;
        let vy = y * tileSize + rnd() * tileSize;
        g.moveTo(vx, vy);
        for (let s = 0; s < 4; s++) {
          vx += (rnd() - 0.5) * tileSize * 0.6;
          vy += (rnd() - 0.5) * tileSize * 0.6;
          g.lineTo(vx, vy);
        }
        g.stroke();
      }
      
      // Tile bevel / border
      g.strokeStyle = isWhite ? 'rgba(140, 135, 125, 0.45)' : 'rgba(0, 0, 0, 0.6)';
      g.lineWidth = 2;
      g.strokeRect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
      
      // Specular rim
      g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x * tileSize + 2, (y + 1) * tileSize - 2);
      g.lineTo(x * tileSize + 2, y * tileSize + 2);
      g.lineTo((x + 1) * tileSize - 2, y * tileSize + 2);
      g.stroke();
      
      g.restore();
    }
  }
  return c;
}

// Gilded floor marble: the throne dais and the reflection-pool coping are flat
// walkable discs several metres across, close enough to the camera that a bare
// metal MeshStandardMaterial colour reads as an untextured plastic disc. Same
// veined-tile construction as the checkerboard plaza, one warm gold tone.
function makeGoldMarbleCanvas({ size = 512, seed = 41, tiles = 4 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const tileSize = size / tiles;
  const rnd = mulberry32(seed);
  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      g.fillStyle = '#c89a3c';
      g.fillRect(x * tileSize, y * tileSize, tileSize, tileSize);
      g.save();
      g.beginPath();
      g.rect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
      g.clip();

      for (let v = 0; v < 5; v++) {
        g.strokeStyle = rnd() < 0.5 ? 'rgba(255, 235, 175, 0.4)' : 'rgba(110, 76, 16, 0.35)';
        g.lineWidth = 0.8 + rnd() * 1.6;
        g.beginPath();
        let vx = x * tileSize + rnd() * tileSize;
        let vy = y * tileSize + rnd() * tileSize;
        g.moveTo(vx, vy);
        for (let s = 0; s < 4; s++) {
          vx += (rnd() - 0.5) * tileSize * 0.65;
          vy += (rnd() - 0.5) * tileSize * 0.65;
          g.lineTo(vx, vy);
        }
        g.stroke();
      }
      for (let f = 0; f < 34; f++) {
        g.fillStyle = `rgba(255, 245, 210, ${0.15 + rnd() * 0.25})`;
        g.fillRect(x * tileSize + rnd() * tileSize, y * tileSize + rnd() * tileSize,
          1 + rnd() * 1.5, 1 + rnd() * 1.5);
      }
      g.strokeStyle = 'rgba(80, 55, 10, 0.55)';
      g.lineWidth = 2;
      g.strokeRect(x * tileSize + 1, y * tileSize + 1, tileSize - 2, tileSize - 2);
      g.restore();
    }
  }
  return c;
}

// Polished white marble for the celestial meditation table. Carrara-style:
// warm cream ground, long grey-gold veins, no tile grid — the slab is one
// stone, not a floor of pavers.
function makeWhiteMarbleCanvas({ size = 512, seed = 73 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#f4efe6';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(232, 224, 210, ${0.15 + rnd() * 0.28})`;
    g.beginPath();
    g.ellipse(rnd() * size, rnd() * size, 18 + rnd() * 70, 8 + rnd() * 28, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let v = 0; v < 14; v++) {
    const gold = rnd() < 0.28;
    g.strokeStyle = gold
      ? `rgba(176, 152, 112, ${0.18 + rnd() * 0.22})`
      : `rgba(132, 128, 122, ${0.22 + rnd() * 0.32})`;
    g.lineWidth = 0.7 + rnd() * 2.4;
    g.beginPath();
    let vx = rnd() * size;
    let vy = rnd() * size;
    g.moveTo(vx, vy);
    const steps = 7 + (rnd() * 6) | 0;
    for (let s = 0; s < steps; s++) {
      vx += (rnd() - 0.42) * 70;
      vy += (rnd() - 0.5) * 58;
      g.lineTo(vx, vy);
    }
    g.stroke();
  }
  for (let v = 0; v < 9; v++) {
    g.strokeStyle = `rgba(198, 192, 182, ${0.18 + rnd() * 0.2})`;
    g.lineWidth = 0.4 + rnd() * 0.9;
    g.beginPath();
    let vx = rnd() * size, vy = rnd() * size;
    g.moveTo(vx, vy);
    for (let s = 0; s < 5; s++) {
      vx += (rnd() - 0.5) * 48;
      vy += (rnd() - 0.5) * 48;
      g.lineTo(vx, vy);
    }
    g.stroke();
  }
  return c;
}

// Dark wet granite for the plaza wall-fountain. Charcoal ground, pale flecks,
// moss stains pooling in the pits — the sheet in the reference is never one
// flat grey.
function makeFountainStoneCanvas({ size = 512, seed = 19 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#4a4e4b';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${55 + rnd() * 40},${58 + rnd() * 38},${52 + rnd() * 30},${0.18 + rnd() * 0.32})`;
    g.beginPath();
    g.ellipse(rnd() * size, rnd() * size, 12 + rnd() * 55, 8 + rnd() * 28, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 220; i++) {
    const x = rnd() * size, y = rnd() * size;
    g.fillStyle = `rgba(18, 22, 18, ${0.12 + rnd() * 0.28})`;
    g.beginPath();
    g.ellipse(x, y, 2 + rnd() * 7, 1 + rnd() * 4, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(210, 215, 205, ${0.04 + rnd() * 0.10})`;
    g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
  // Vertical wet streaks — water has been running here for a long time.
  for (let i = 0; i < 18; i++) {
    const x = rnd() * size;
    g.strokeStyle = `rgba(20, 28, 24, ${0.10 + rnd() * 0.18})`;
    g.lineWidth = 4 + rnd() * 10;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (rnd() - 0.5) * 18, size);
    g.stroke();
  }
  // Moss in the pits.
  for (let i = 0; i < 40; i++) {
    const x = rnd() * size, y = rnd() * size;
    const r = 6 + rnd() * 22;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(46, 78, 32, ${0.22 + rnd() * 0.35})`);
    grad.addColorStop(1, 'rgba(46, 78, 32, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

// Tileable Greek-key (meander) carved into the same granite. Dark grooves,
// raised pale band — the frame around the falling sheet in the reference.
function makeGreekKeyCanvas({ size = 256 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  g.fillStyle = '#3e4240';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#6e746e';
  const u = size / 8;
  g.fillRect(0, 0, size, u);
  g.fillRect(0, size - u, size, u);
  g.fillRect(0, 0, u, size);
  g.fillRect(size - u, 0, u, size);
  g.fillRect(u * 2, u * 2, u * 5, u);
  g.fillRect(u * 6, u * 2, u, u * 4);
  g.fillRect(u * 3, u * 5, u * 4, u);
  g.fillRect(u * 3, u * 3, u, u * 3);
  g.fillRect(u * 3, u * 3, u * 2, u);
  g.fillStyle = '#2a2d2a';
  g.fillRect(u * 3.35, u * 3.35, u * 1.3, u * 0.35);
  return c;
}

// Falling sheet: vertical white strands on a clear field, tileable in V so a
// UV scroll reads as water running down the niche.
function makeFallingWaterCanvas({ size = 512, seed = 11 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.clearRect(0, 0, size, size);
  for (let i = 0; i < 42; i++) {
    const x = rnd() * size;
    const w = 1.2 + rnd() * 5.5;
    const a = 0.18 + rnd() * 0.55;
    const grad = g.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, `rgba(255,255,255,0)`);
    grad.addColorStop(0.45, `rgba(230,245,250,${a})`);
    grad.addColorStop(1, `rgba(255,255,255,0)`);
    g.fillStyle = grad;
    g.fillRect(x, 0, w, size);
  }
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const h = 20 + rnd() * 80;
    g.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.35})`;
    g.fillRect(x, y, 1 + rnd() * 2.2, h);
  }
  return c;
}

// Splash foam where the sheet hits the grate.
function makeFountainFoamCanvas({ size = 256, seed = 23 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.clearRect(0, 0, size, size);
  const cx = size / 2, cy = size / 2;
  const rg = g.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
  rg.addColorStop(0, 'rgba(255,255,255,0.85)');
  rg.addColorStop(0.35, 'rgba(220,235,240,0.45)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * size * 0.42;
    g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    g.beginPath();
    g.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.45,
      3 + rnd() * 10, 1.5 + rnd() * 4, a, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

// Celestial carpets for the sky palace. Unlike every other surface here these
// are *not* run through worldUV: a rug is one composition, not a tiling, so it
// wants exactly one stamp. A cylinder cap's UVs are already a disc inscribed in
// 0..1 and a box's top face is already the full 0..1 square, so a round rug and
// a rectangular one can each take their whole design straight off the canvas.
function starSparkle(g, cx, cy, s, fill) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(0, -s);
  g.quadraticCurveTo(s * 0.15, -s * 0.15, s, 0);
  g.quadraticCurveTo(s * 0.15, s * 0.15, 0, s);
  g.quadraticCurveTo(-s * 0.15, s * 0.15, -s, 0);
  g.quadraticCurveTo(-s * 0.15, -s * 0.15, 0, -s);
  g.fill();
  g.restore();
}

// Scattered pinpricks plus a few bright sparkles, over whatever ground the
// caller has already laid down. Shared by both rug designs so the two read as
// pieces of one set.
function paintStarField(g, rnd, x0, y0, w, h, density, maxSparkle) {
  const n = Math.round(w * h * density);
  for (let i = 0; i < n; i++) {
    const sx = x0 + rnd() * w, sy = y0 + rnd() * h;
    g.fillStyle = `rgba(255, 246, 214, ${0.18 + rnd() * 0.55})`;
    g.beginPath();
    g.arc(sx, sy, 0.5 + rnd() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < maxSparkle; i++) {
    starSparkle(g, x0 + rnd() * w, y0 + rnd() * h, 3 + rnd() * 5,
      `rgba(255, 236, 176, ${0.55 + rnd() * 0.4})`);
  }
}

// Round medallion rug: a mandala of lotus petals, concentric gold bands and a
// constellation wheel on a midnight ground.
function makeCelestialRugCanvas({ size = 512, seed = 61 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  const R = size / 2;

  // Deepest at the rim so the gilt centre lifts off the ground.
  const ground = g.createRadialGradient(R, R, size * 0.03, R, R, R);
  ground.addColorStop(0.00, '#33468f');
  ground.addColorStop(0.42, '#1c2a64');
  ground.addColorStop(0.82, '#111a44');
  ground.addColorStop(1.00, '#080d26');
  g.fillStyle = ground;
  g.fillRect(0, 0, size, size);

  paintStarField(g, rnd, 0, 0, size, size, 0.0016, 26);

  const ring = (r, w, stroke) => {
    g.strokeStyle = stroke;
    g.lineWidth = w;
    g.beginPath();
    g.arc(R, R, r, 0, Math.PI * 2);
    g.stroke();
  };

  // Outer selvedge and the woven gold border band.
  g.fillStyle = '#0a1030';
  g.beginPath();
  g.arc(R, R, R * 0.995, 0, Math.PI * 2);
  g.arc(R, R, R * 0.90, 0, Math.PI * 2, true);
  g.fill();
  ring(R * 0.945, R * 0.052, 'rgba(206, 160, 60, 0.55)');
  ring(R * 0.90, 3, '#e8c463');
  ring(R * 0.985, 3, '#e8c463');

  // Seigaiha wave crests running the border.
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const bx = R + Math.cos(a) * R * 0.943;
    const by = R + Math.sin(a) * R * 0.943;
    g.save();
    g.translate(bx, by);
    g.rotate(a + Math.PI / 2);
    g.strokeStyle = 'rgba(255, 226, 150, 0.75)';
    g.lineWidth = 1.6;
    for (let k = 1; k <= 3; k++) {
      g.beginPath();
      g.arc(0, R * 0.022, k * R * 0.011, Math.PI, 0);
      g.stroke();
    }
    g.restore();
  }

  // Constellation wheel: 12 anchor stars joined into a closed circuit, with
  // spurs, so the field reads as a chart rather than as random speckle.
  const anchors = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.22;
    const r = R * (0.55 + rnd() * 0.28);
    anchors.push({ x: R + Math.cos(a) * r, y: R + Math.sin(a) * r });
  }
  g.strokeStyle = 'rgba(228, 198, 128, 0.42)';
  g.lineWidth = 1.4;
  g.beginPath();
  anchors.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.stroke();
  for (const p of anchors) {
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(R + (p.x - R) * 1.22, R + (p.y - R) * 1.22);
    g.stroke();
    starSparkle(g, p.x, p.y, 6.5, 'rgba(255, 242, 196, 0.95)');
  }

  // Lotus petal corona around the centre.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.save();
    g.translate(R, R);
    g.rotate(a);
    const petal = g.createLinearGradient(0, -R * 0.14, 0, -R * 0.46);
    petal.addColorStop(0, 'rgba(233, 196, 108, 0.92)');
    petal.addColorStop(1, 'rgba(150, 112, 46, 0.30)');
    g.fillStyle = petal;
    g.beginPath();
    g.moveTo(0, -R * 0.14);
    g.quadraticCurveTo(R * 0.10, -R * 0.30, 0, -R * 0.47);
    g.quadraticCurveTo(-R * 0.10, -R * 0.30, 0, -R * 0.14);
    g.fill();
    g.strokeStyle = 'rgba(255, 232, 168, 0.7)';
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  }

  ring(R * 0.50, 2.5, 'rgba(240, 206, 130, 0.85)');
  ring(R * 0.34, 2.0, 'rgba(240, 206, 130, 0.6)');

  // Central sun-disc with rays.
  const core = g.createRadialGradient(R, R, 2, R, R, R * 0.20);
  core.addColorStop(0, '#fff4cd');
  core.addColorStop(0.55, '#e6bd63');
  core.addColorStop(1, '#8a6321');
  g.fillStyle = core;
  g.beginPath();
  g.arc(R, R, R * 0.20, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255, 240, 190, 0.8)';
  g.lineWidth = 1.8;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    g.beginPath();
    g.moveTo(R + Math.cos(a) * R * 0.21, R + Math.sin(a) * R * 0.21);
    g.lineTo(R + Math.cos(a) * R * (i % 2 ? 0.26 : 0.31), R + Math.sin(a) * R * (i % 2 ? 0.26 : 0.31));
    g.stroke();
  }
  // Waxing crescent bitten out of the sun's face. Kept small and half-veiled:
  // a wide opaque bite reads from standing height as a hole in the rug.
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(38, 52, 108, 0.55)';
  g.beginPath();
  g.arc(R - R * 0.075, R, R * 0.115, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'source-over';

  return c;
}

// Urushi lacquer with maki-e gold, for the East Room table's top face: a deep
// brown-black ground, a nashiji dust of suspended gold flake, a seigaiha rim,
// a karakusa vine scroll, and a sakura spray around a chrysanthemum boss.
// G.disc inscribes its cap UVs in a circle in 0..1, so this medallion lands
// centred on a round slab with no UV work at the call site — the same property
// the round rugs are built on.
function makeMakieTableCanvas({ size = 512, seed = 137 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  const R = size / 2;

  // Urushi ground. Warmest just off-centre, where the cupola lanterns land,
  // and near-black at the rim so the gilt reads as inlay rather than paint.
  const ground = g.createRadialGradient(R * 0.86, R * 0.78, size * 0.02, R, R, R);
  ground.addColorStop(0.00, '#45291a');
  ground.addColorStop(0.42, '#28160c');
  ground.addColorStop(0.84, '#170c06');
  ground.addColorStop(1.00, '#0b0402');
  g.fillStyle = ground;
  g.fillRect(0, 0, size, size);

  // Nashiji — gold flake suspended in the lacquer. Flat facets, not dots: a
  // real flake catches the light on one edge and vanishes off it, and the
  // Sobel pass downstream turns each one into a glint of relief.
  for (let i = 0; i < 1100; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * R * 0.99;
    const s = 0.9 + rnd() * 2.4;
    g.save();
    g.translate(R + Math.cos(a) * rr, R + Math.sin(a) * rr);
    g.rotate(rnd() * Math.PI);
    g.fillStyle = `rgba(216, 170, 82, ${(0.08 + rnd() * 0.30).toFixed(3)})`;
    g.fillRect(-s / 2, -s * 0.32, s, s * 0.64);
    g.restore();
  }

  const ring = (r, w, stroke) => {
    g.strokeStyle = stroke;
    g.lineWidth = w;
    g.beginPath();
    g.arc(R, R, r, 0, Math.PI * 2);
    g.stroke();
  };

  // Rim: a darkened selvedge band between two gilt fillets.
  g.fillStyle = 'rgba(6, 3, 1, 0.5)';
  g.beginPath();
  g.arc(R, R, R * 0.995, 0, Math.PI * 2);
  g.arc(R, R, R * 0.865, 0, Math.PI * 2, true);
  g.fill();
  ring(R * 0.865, 2.6, 'rgba(226, 188, 108, 0.9)');
  ring(R * 0.982, 2.2, 'rgba(226, 188, 108, 0.75)');

  // Seigaiha (青海波): three nested crests per station, laid tangent to the
  // rim so the wave scale reads the same all the way round.
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    g.save();
    g.translate(R + Math.cos(a) * R * 0.928, R + Math.sin(a) * R * 0.928);
    g.rotate(a + Math.PI / 2);
    g.strokeStyle = 'rgba(240, 206, 132, 0.72)';
    g.lineWidth = 1.5;
    for (let k = 1; k <= 3; k++) {
      g.beginPath();
      g.arc(0, R * 0.026, k * R * 0.0125, Math.PI, 0);
      g.stroke();
    }
    g.restore();
  }

  // Karakusa (唐草): a scrolling vine on the open field between rim and
  // medallion. Each unit is one S-curve with a curled tendril off its back.
  ring(R * 0.665, 1.6, 'rgba(206, 168, 92, 0.5)');
  ring(R * 0.395, 1.6, 'rgba(206, 168, 92, 0.5)');
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    g.save();
    g.translate(R, R);
    g.rotate(a);
    g.strokeStyle = 'rgba(232, 196, 118, 0.62)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(R * 0.415, 0);
    g.bezierCurveTo(R * 0.47, -R * 0.075, R * 0.60, -R * 0.055, R * 0.645, 0);
    g.stroke();
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(R * 0.53, -R * 0.062);
    g.quadraticCurveTo(R * 0.565, -R * 0.135, R * 0.505, -R * 0.145);
    g.quadraticCurveTo(R * 0.462, -R * 0.148, R * 0.482, -R * 0.108);
    g.stroke();
    g.restore();
  }

  // Central medallion: a chrysanthemum (kiku) boss inside a gilt ring.
  const boss = g.createRadialGradient(R - R * 0.03, R - R * 0.04, 2, R, R, R * 0.30);
  boss.addColorStop(0.00, '#4a2c19');
  boss.addColorStop(0.70, '#2a170c');
  boss.addColorStop(1.00, '#1a0d06');
  g.fillStyle = boss;
  g.beginPath();
  g.arc(R, R, R * 0.30, 0, Math.PI * 2);
  g.fill();
  ring(R * 0.30, 2.6, 'rgba(238, 202, 126, 0.9)');
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.save();
    g.translate(R, R);
    g.rotate(a);
    const petal = g.createLinearGradient(0, -R * 0.055, 0, -R * 0.265);
    petal.addColorStop(0, 'rgba(246, 214, 142, 0.95)');
    petal.addColorStop(1, 'rgba(146, 106, 44, 0.35)');
    g.fillStyle = petal;
    g.beginPath();
    g.moveTo(0, -R * 0.055);
    g.quadraticCurveTo(R * 0.038, -R * 0.16, 0, -R * 0.265);
    g.quadraticCurveTo(-R * 0.038, -R * 0.16, 0, -R * 0.055);
    g.fill();
    g.restore();
  }
  const eye = g.createRadialGradient(R, R, 1, R, R, R * 0.062);
  eye.addColorStop(0, '#fff0c4');
  eye.addColorStop(0.6, '#e0b45e');
  eye.addColorStop(1, '#8a6321');
  g.fillStyle = eye;
  g.beginPath();
  g.arc(R, R, R * 0.062, 0, Math.PI * 2);
  g.fill();

  // Sakura spray drifting across the field, five gold blossoms on the ring
  // between the medallion and the vine scroll.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.55;
    const rr = R * (0.47 + rnd() * 0.13);
    g.save();
    g.translate(R + Math.cos(a) * rr, R + Math.sin(a) * rr);
    g.rotate(rnd() * Math.PI * 2);
    const bs = R * (0.052 + rnd() * 0.022);
    for (let p = 0; p < 5; p++) {
      g.save();
      g.rotate((p / 5) * Math.PI * 2);
      g.fillStyle = 'rgba(244, 210, 140, 0.88)';
      g.beginPath();
      g.moveTo(0, -bs * 0.22);
      g.quadraticCurveTo(bs * 0.52, -bs * 0.62, 0, -bs);
      g.quadraticCurveTo(-bs * 0.52, -bs * 0.62, 0, -bs * 0.22);
      g.fill();
      g.restore();
    }
    g.fillStyle = 'rgba(255, 238, 186, 0.95)';
    g.beginPath();
    g.arc(0, 0, bs * 0.17, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  return c;
}

// Rectangular rug: a key-fret border framing a constellation field. Runners are
// laid as a row of these squares, so the medallions repeat down their length
// the way a woven runner's do.
function makeCelestialPanelCanvas({ size = 512, seed = 83 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);

  const ground = g.createLinearGradient(0, 0, size, size);
  ground.addColorStop(0, '#1d2a63');
  ground.addColorStop(0.5, '#141d4c');
  ground.addColorStop(1, '#0d1436');
  g.fillStyle = ground;
  g.fillRect(0, 0, size, size);

  const b = size * 0.10;
  paintStarField(g, rnd, b, b, size - b * 2, size - b * 2, 0.0022, 14);

  // Border: a dark selvedge, a gold key-fret band, gold rules either side.
  g.fillStyle = '#0a1030';
  g.fillRect(0, 0, size, b);
  g.fillRect(0, size - b, size, b);
  g.fillRect(0, 0, b, size);
  g.fillRect(size - b, 0, b, size);

  g.strokeStyle = '#e8c463';
  g.lineWidth = 3;
  g.strokeRect(b * 0.28, b * 0.28, size - b * 0.56, size - b * 0.56);
  g.strokeRect(b, b, size - b * 2, size - b * 2);

  // Sayagata fret marching around the band, drawn once per edge and rotated.
  g.strokeStyle = 'rgba(255, 228, 154, 0.9)';
  g.lineWidth = 2.2;
  const fret = b * 0.44;
  for (let e = 0; e < 4; e++) {
    g.save();
    g.translate(size / 2, size / 2);
    g.rotate((e * Math.PI) / 2);
    g.translate(-size / 2, -size / 2);
    for (let px = b * 0.6; px < size - b * 0.6; px += fret * 1.6) {
      g.beginPath();
      g.moveTo(px, b * 0.64 - fret * 0.30);
      g.lineTo(px + fret * 0.62, b * 0.64 - fret * 0.30);
      g.lineTo(px + fret * 0.62, b * 0.64 + fret * 0.30);
      g.lineTo(px + fret * 1.24, b * 0.64 + fret * 0.30);
      g.stroke();
    }
    g.restore();
  }

  // Corner cloud (kumo) scrolls.
  for (let e = 0; e < 4; e++) {
    g.save();
    g.translate(size / 2, size / 2);
    g.rotate((e * Math.PI) / 2);
    g.translate(-size / 2, -size / 2);
    g.strokeStyle = 'rgba(226, 192, 122, 0.55)';
    g.lineWidth = 2.4;
    for (let k = 0; k < 3; k++) {
      const r = b * (0.7 + k * 0.42);
      g.beginPath();
      g.arc(b * 1.25, b * 1.25, r, Math.PI * 0.95, Math.PI * 1.85);
      g.stroke();
    }
    g.restore();
  }

  // Field: a constellation strung across the centre with a lozenge medallion.
  const m = size / 2, span = size * 0.30;
  g.save();
  g.translate(m, m);
  g.rotate(Math.PI / 4);
  g.strokeStyle = 'rgba(240, 206, 130, 0.85)';
  g.lineWidth = 2.6;
  g.strokeRect(-span * 0.62, -span * 0.62, span * 1.24, span * 1.24);
  g.strokeStyle = 'rgba(240, 206, 130, 0.45)';
  g.lineWidth = 1.6;
  g.strokeRect(-span * 0.78, -span * 0.78, span * 1.56, span * 1.56);
  g.restore();

  const chart = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.4;
    const r = span * (0.30 + rnd() * 0.52);
    chart.push({ x: m + Math.cos(a) * r, y: m + Math.sin(a) * r * 0.9 });
  }
  g.strokeStyle = 'rgba(232, 202, 134, 0.5)';
  g.lineWidth = 1.4;
  g.beginPath();
  chart.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
  for (const p of chart) starSparkle(g, p.x, p.y, 5.5, 'rgba(255, 242, 196, 0.95)');
  starSparkle(g, m, m, 13, 'rgba(255, 246, 210, 0.95)');

  return c;
}

// Seamless night vault for the inside of the domes. Tiles, unlike the two rugs:
// a sphere's UVs wrap, so this is a pattern rather than a composition.
function makeCelestialVaultCanvas({ size = 512, seed = 97 } = {}) {
  const c = makeCanvas(size);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);

  g.fillStyle = '#131c46';
  g.fillRect(0, 0, size, size);
  // Nebulous drift, kept off the seams so the tile stays continuous.
  for (let i = 0; i < 26; i++) {
    const nx = rnd() * size, ny = rnd() * size, nr = size * (0.06 + rnd() * 0.16);
    const neb = g.createRadialGradient(nx, ny, 0, nx, ny, nr);
    neb.addColorStop(0, `rgba(74, 96, 176, ${0.10 + rnd() * 0.12})`);
    neb.addColorStop(1, 'rgba(74, 96, 176, 0)');
    g.fillStyle = neb;
    g.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
  }

  paintStarField(g, rnd, 0, 0, size, size, 0.0034, 22);

  // Constellation strands. Wrapped with a modulo so a line leaving one edge
  // arrives back on the other, which is what keeps the seams invisible.
  g.strokeStyle = 'rgba(226, 198, 132, 0.34)';
  g.lineWidth = 1.3;
  for (let k = 0; k < 9; k++) {
    let px = rnd() * size, py = rnd() * size;
    for (let j = 0; j < 4; j++) {
      const qx = px + (rnd() - 0.5) * size * 0.3;
      const qy = py + (rnd() - 0.5) * size * 0.3;
      g.beginPath();
      g.moveTo(((px % size) + size) % size, ((py % size) + size) % size);
      g.lineTo(((qx % size) + size) % size, ((qy % size) + size) % size);
      g.stroke();
      starSparkle(g, ((qx % size) + size) % size, ((qy % size) + size) % size, 4.5,
        'rgba(255, 240, 190, 0.9)');
      px = qx; py = qy;
    }
  }
  return c;
}

const pineLeafTs = foliageSheets(2, 'pine',
  ['#1b3819', '#244820', '#2d5828', '#1a3318', '#3d6c34'], '#0f200e',
  { size: 256, count: 30, seed: 5, scaleMin: 0.085, scaleMax: 0.14 });
const sakuraSprigMaps = [13, 114, 215].map(seed =>
  makeSakuraSprig(seed, ['#de91a6', '#e7a5b7', '#f0b5c2', '#f5c5ce', '#f4d0d7'], '#b25569'));
const sakuraWhiteSprigMaps = [17, 118, 219].map(seed =>
  makeSakuraSprig(seed, ['#eedde0', '#f5e8e8', '#f7ebec', '#f6efeb', '#faefef'], '#c98192'));
const momijiLeafTs = foliageSheets(3, 'maple',
  ['#c92a2a', '#e03131', '#e8590c', '#f76707', '#a61e1e', '#d9480f'], '#491212',
  { size: 256, count: 34, seed: 29, scaleMin: 0.07, scaleMax: 0.12 });
const bambooLeafTs = foliageSheets(2, 'bamboo',
  ['#5f8f33', '#4d7a28', '#79a845', '#365c1e', '#6b9a3a', '#8ec449'], '#2a4416',
  { size: 256, count: 24, seed: 31, scaleMin: 0.09, scaleMax: 0.19, spray: true });
// Ivy on the plaza fountain wall: the same blade, packed as a clump rather than
// a spray, so the mass reads as climbing Hedera instead of a bamboo fan.
const ivyLeafTs = foliageSheets(2, 'bamboo',
  ['#2f6d28', '#3d8a32', '#1e4f1c', '#4a9a3a', '#6bb34a', '#245820'], '#1a3a14',
  { size: 256, count: 36, seed: 47, scaleMin: 0.07, scaleMax: 0.14, spray: false });

const washiC = makeWashiCanvas();
const washiT = canvasTexture(washiC);
const washiN = canvasTexture(normalFromCanvas(washiC, 1.1), { srgb: false });

const ropeC = makeRopeCanvas();
const ropeT = canvasTexture(ropeC, { rx: 1, ry: 8 });
const ropeN = canvasTexture(normalFromCanvas(ropeC, 3.2), { srgb: false, rx: 1, ry: 8 });

const gravelC = makeRakedGravelCanvas();
const gravelT = canvasTexture(gravelC);
const gravelN = canvasTexture(normalFromCanvas(gravelC, 2.2), { srgb: false });

const bambooSkinC = makeBambooCanvas();
const bambooSkinT = canvasTexture(bambooSkinC);
const bambooSkinN = canvasTexture(normalFromCanvas(bambooSkinC, 2.0), { srgb: false });

const checkerC = makeCheckeredFloorCanvas();
const checkerT = canvasTexture(checkerC);
const checkerN = canvasTexture(normalFromCanvas(checkerC, 2.0), { srgb: false });

const goldMarbleC = makeGoldMarbleCanvas();
const goldMarbleT = canvasTexture(goldMarbleC);
const goldMarbleN = canvasTexture(normalFromCanvas(goldMarbleC, 1.6), { srgb: false });

const whiteMarbleC = makeWhiteMarbleCanvas();
const whiteMarbleT = canvasTexture(whiteMarbleC);
const whiteMarbleN = canvasTexture(normalFromCanvas(whiteMarbleC, 1.8), { srgb: false });

const fountainStoneC = makeFountainStoneCanvas();
const fountainStoneT = canvasTexture(fountainStoneC);
const fountainStoneN = canvasTexture(normalFromCanvas(fountainStoneC, 1.7), { srgb: false });
const greekKeyC = makeGreekKeyCanvas();
const greekKeyT = canvasTexture(greekKeyC);
const greekKeyN = canvasTexture(normalFromCanvas(greekKeyC, 2.4), { srgb: false });
const fountainFallC = makeFallingWaterCanvas();
const fountainFallT = canvasTexture(fountainFallC, { rx: 1, ry: 2 });
const fountainFallT2 = canvasTexture(makeFallingWaterCanvas({ seed: 29 }), { rx: 1, ry: 2.4 });
const fountainFoamT = canvasTexture(makeFountainFoamCanvas());
fountainFoamT.wrapS = fountainFoamT.wrapT = THREE.ClampToEdgeWrapping;

const rugRoundC = makeCelestialRugCanvas();
const rugRoundT = canvasTexture(rugRoundC);
const rugRoundN = canvasTexture(normalFromCanvas(rugRoundC, 1.3), { srgb: false });

// Strong Sobel: on a slab you stand right over, the nashiji flake and the
// raised maki-e gold are the whole reason the top does not read as a decal.
const makieC = makeMakieTableCanvas();
const makieT = canvasTexture(makieC);
const makieN = canvasTexture(normalFromCanvas(makieC, 2.2), { srgb: false });

const rugPanelC = makeCelestialPanelCanvas();
const rugPanelT = canvasTexture(rugPanelC);
const rugPanelN = canvasTexture(normalFromCanvas(rugPanelC, 1.3), { srgb: false });

const vaultC = makeCelestialVaultCanvas();
const vaultT = canvasTexture(vaultC, { rx: 5, ry: 2 });
const vaultSmallT = canvasTexture(vaultC, { rx: 3, ry: 1 });

const M = {
  // Vermilion torii are lacquered, so the grain shows only as a faint relief
  // under a clear coat rather than as brown wood colour.
  // Vermilion torii are lacquered: the grain survives only as a faint relief
  // under the clear coat, so this takes the normal map but not the brown
  // diffuse that was dragging the red down into mud.
  toriiRed: new THREE.MeshPhysicalMaterial({
    color: 0xd93a29, roughness: 0.44, metalness: 0.0,
    clearcoat: 0.85, clearcoatRoughness: 0.18,
    normalMap: woodN, normalScale: new THREE.Vector2(0.3, 0.3),
  }),
  toriiBlack: new THREE.MeshStandardMaterial({
    color: 0x18191c, roughness: 0.45, metalness: 0.15,
  }),
  // Metalness stays at 0 on every dielectric here: a non-zero value on stone,
  // timber or tarmac only steals from the diffuse and leaves the surface
  // looking muddy.
  templeWood: new THREE.MeshStandardMaterial({
    color: 0x8a6242, roughness: 0.68, metalness: 0.0,
    map: woodDiff, normalMap: woodN, roughnessMap: woodR,
    normalScale: new THREE.Vector2(0.9, 0.9),
  }),
  templeWoodLight: new THREE.MeshStandardMaterial({
    color: 0xc09068, roughness: 0.58, metalness: 0.0,
    map: woodDiff, normalMap: woodN, roughnessMap: woodR,
    normalScale: new THREE.Vector2(0.9, 0.9),
  }),
  shingleDark: new THREE.MeshStandardMaterial({
    color: 0x4c565f, roughness: 0.78, metalness: 0.0,
    map: shingleDiff, normalMap: shingleN, normalScale: new THREE.Vector2(1.4, 1.4),
  }),
  shingleRed: new THREE.MeshStandardMaterial({
    color: 0xb03c2c, roughness: 0.7, metalness: 0.0,
    map: shingleRedDiff, normalMap: shingleRedN, normalScale: new THREE.Vector2(1.2, 1.2),
  }),
  stonePaver: new THREE.MeshStandardMaterial({
    color: 0xb2b7bb, roughness: 0.87, metalness: 0.0,
    map: paverDiff, normalMap: paverN, roughnessMap: paverR,
    normalScale: new THREE.Vector2(1.2, 1.2),
  }),
  stoneLantern: new THREE.MeshStandardMaterial({
    color: 0x9aa0a4, roughness: 0.9, metalness: 0.0,
    map: paverDiff, normalMap: paverN, normalScale: new THREE.Vector2(1.1, 1.1),
  }),
  zenGravel: new THREE.MeshStandardMaterial({
    color: 0xf0eee7, roughness: 0.96, metalness: 0.02,
    map: gravelT, normalMap: gravelN, normalScale: new THREE.Vector2(1.4, 1.4),
  }),
  mossGrass: new THREE.MeshStandardMaterial({
    color: 0x5d8047, roughness: 0.94, metalness: 0.0,
    map: grassDiff,
  }),
  water: new THREE.MeshPhysicalMaterial({
    color: 0x234a42, roughness: 0.08, metalness: 0.0,
    transparent: true, opacity: 0.88,
    normalMap: waterN, normalScale: new THREE.Vector2(0.4, 0.4),
  }),
  bridgeRed: new THREE.MeshPhysicalMaterial({
    color: 0xcf3324, roughness: 0.4, metalness: 0.0,
    clearcoat: 0.8, clearcoatRoughness: 0.2,
    normalMap: woodN, normalScale: new THREE.Vector2(0.35, 0.35),
  }),
  goldGiboshi: new THREE.MeshStandardMaterial({
    color: 0xe6b840, roughness: 0.22, metalness: 0.88,
  }),
  brassBell: new THREE.MeshStandardMaterial({
    color: 0xd4a034, roughness: 0.26, metalness: 0.82,
  }),
  shojiPaper: new THREE.MeshStandardMaterial({
    color: 0xf6f3ea, roughness: 0.92, metalness: 0.0,
    map: washiT, normalMap: washiN, normalScale: new THREE.Vector2(0.5, 0.5),
  }),
  shimenawa: new THREE.MeshStandardMaterial({
    color: 0xb59e6f, roughness: 0.95, metalness: 0.0,
    map: ropeT, normalMap: ropeN, normalScale: new THREE.Vector2(1.1, 1.1),
  }),
  shideWhite: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.85, metalness: 0.0,
    side: THREE.DoubleSide,
  }),
  lanternGlow: new THREE.MeshStandardMaterial({
    color: 0xfff3d0, emissive: 0xffaa44, emissiveIntensity: 2.4, roughness: 0.4,
  }),
  // The chandelier's own glass. lanternGlow is pitched for chōchin read from
  // across the precinct, and at its night value of 5.8 a hoop of them four
  // metres over your head sits so far above the bloom threshold that the whole
  // vault washes white. Same warmth, a third of the drive.
  chandelierGlow: new THREE.MeshStandardMaterial({
    color: 0xfff6df, emissive: 0xffb45c, emissiveIntensity: 0.9, roughness: 0.36,
  }),
  candleWax: new THREE.MeshStandardMaterial({
    color: 0xfaf6ea, roughness: 0.35, metalness: 0.05,
    emissive: 0x000000, emissiveIntensity: 0,
  }),
  candleFlame: new THREE.MeshBasicMaterial({
    color: 0xfffaaa,
  }),
  chochinPaper: new THREE.MeshStandardMaterial({
    color: 0xfff5e6, emissive: 0xff8822, emissiveIntensity: 2.8,
    roughness: 0.85, metalness: 0.0,
  }),
  chochinRed: new THREE.MeshStandardMaterial({
    color: 0xbb2015, emissive: 0x550a00, emissiveIntensity: 0.8,
    roughness: 0.6, metalness: 0.1,
  }),
  skyLanternPaper: new THREE.MeshStandardMaterial({
    color: 0xfffaea, emissive: 0xff8818, emissiveIntensity: 3.8,
    roughness: 0.75, metalness: 0.0, transparent: true, opacity: 0.94,
    side: THREE.DoubleSide,
  }),
  waterLanternWood: new THREE.MeshStandardMaterial({
    color: 0x4a2e1e, roughness: 0.8, metalness: 0.05,
  }),
  sakuraBlossom: sakuraMaterials(sakuraSprigMaps),
  sakuraBlossomWhite: sakuraMaterials(sakuraWhiteSprigMaps),
  pineFoliage: foliageMats(pineLeafTs, { alphaTest: 0.28, roughness: 0.88, normalScale: 0.8 }),
  momijiRed: foliageMats(momijiLeafTs, { alphaTest: 0.25, roughness: 0.82, normalScale: 0.78 }),
  bambooGreen: new THREE.MeshStandardMaterial({
    color: 0xdfe6cf, roughness: 0.42, metalness: 0.05,
    map: bambooSkinT, normalMap: bambooSkinN, normalScale: new THREE.Vector2(0.7, 0.7),
  }),
  bambooLeaf: foliageMats(bambooLeafTs, { alphaTest: 0.34, roughness: 0.82 }),
  ivyLeaf: foliageMats(ivyLeafTs, { alphaTest: 0.38, roughness: 0.82 }),
  fountainStone: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.78, metalness: 0.04,
    map: fountainStoneT, normalMap: fountainStoneN, normalScale: new THREE.Vector2(1.15, 1.15),
  }),
  fountainMeander: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.62, metalness: 0.05,
    map: greekKeyT, normalMap: greekKeyN, normalScale: new THREE.Vector2(1.6, 1.6),
  }),
  fountainIron: new THREE.MeshStandardMaterial({
    color: 0x2a2c2e, roughness: 0.55, metalness: 0.72,
  }),
  fountainWetStone: new THREE.MeshStandardMaterial({
    color: 0x3a3f3c, roughness: 0.28, metalness: 0.08,
    map: fountainStoneT, normalMap: fountainStoneN, normalScale: new THREE.Vector2(0.9, 0.9),
  }),
  treeTrunk: new THREE.MeshStandardMaterial({
    color: 0xd8c8b8, roughness: 0.82, metalness: 0.02,
    map: barkDiff, normalMap: barkN,
    normalScale: new THREE.Vector2(1.2, 1.2),
  }),
  asphalt: new THREE.MeshStandardMaterial({
    color: 0x646a72, roughness: 0.92, metalness: 0.0,
    map: asphaltA, normalMap: asphaltN,
  }),
  parkingLine: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.7, metalness: 0.05,
  }),
  pondBed: new THREE.MeshStandardMaterial({
    color: 0x4a4437, roughness: 0.96, metalness: 0.02,
    map: dirtDiff, normalMap: dirtN,
  }),
  checkerPlaza: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.22, metalness: 0.06,
    map: checkerT, normalMap: checkerN, normalScale: new THREE.Vector2(0.8, 0.8),
  }),
  palaceWhite: new THREE.MeshStandardMaterial({
    color: 0xfbf9f4, roughness: 0.38, metalness: 0.02,
  }),
  palaceGold: new THREE.MeshStandardMaterial({
    color: 0xf2c238, roughness: 0.22, metalness: 0.88,
  }),
  palaceGoldFloor: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.32, metalness: 0.5,
    map: goldMarbleT, normalMap: goldMarbleN, normalScale: new THREE.Vector2(0.6, 0.6),
  }),
  // Meditation table slab — polished Carrara, clearcoat so the veins catch
  // the lowered chandelier instead of reading as a painted box.
  palaceMarble: new THREE.MeshPhysicalMaterial({
    color: 0xf7f2ea, roughness: 0.16, metalness: 0.04,
    map: whiteMarbleT, normalMap: whiteMarbleN, normalScale: new THREE.Vector2(0.7, 0.7),
    clearcoat: 0.62, clearcoatRoughness: 0.14,
  }),
  incenseStick: new THREE.MeshStandardMaterial({
    color: 0x3d2a1c, roughness: 0.88, metalness: 0.0,
  }),
  incenseAsh: new THREE.MeshStandardMaterial({
    color: 0xc9c3b6, roughness: 0.96, metalness: 0.0,
  }),
  celadon: new THREE.MeshPhysicalMaterial({
    color: 0x8eae9c, roughness: 0.22, metalness: 0.06,
    clearcoat: 0.55, clearcoatRoughness: 0.2,
  }),
  lacquerVermilion: new THREE.MeshPhysicalMaterial({
    color: 0x6a1410, roughness: 0.28, metalness: 0.08,
    clearcoat: 0.78, clearcoatRoughness: 0.16,
  }),
  // Bonsai's unglazed clay pot, its glazed rim, soil and moss.
  bonsaiPot: new THREE.MeshStandardMaterial({
    color: 0x7a4a30, roughness: 0.62, metalness: 0.0,
  }),
  bonsaiPotGlaze: new THREE.MeshPhysicalMaterial({
    color: 0x5c3423, roughness: 0.3, metalness: 0.02,
    clearcoat: 0.6, clearcoatRoughness: 0.22,
  }),
  bonsaiSoil: new THREE.MeshStandardMaterial({
    color: 0x261c15, roughness: 0.95, metalness: 0.0,
  }),
  bonsaiMoss: new THREE.MeshStandardMaterial({
    color: 0x3f5c22, roughness: 0.95, metalness: 0.0,
  }),
  // East Room table top: urushi under maki-e gold. Metalness is lifted off
  // zero so the nashiji flake in the map actually glints, and the clearcoat is
  // near-full — cured lacquer is the glossiest surface in the palace.
  makieLacquer: new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.24, metalness: 0.18,
    map: makieT, normalMap: makieN, normalScale: new THREE.Vector2(0.55, 0.55),
    // Spread rather than sharpen the coat's highlight: at 0.06 the cupola
    // lanterns burn a white hole straight through the artwork.
    clearcoat: 0.85, clearcoatRoughness: 0.16,
  }),
  // The same lacquer with no artwork, for the edge, apron and legs — the map
  // is a single centred medallion and would smear if wrapped round a drum.
  tableLacquer: new THREE.MeshPhysicalMaterial({
    color: 0x1e110a, roughness: 0.24, metalness: 0.06,
    normalMap: woodN, normalScale: new THREE.Vector2(0.3, 0.3),
    clearcoat: 0.9, clearcoatRoughness: 0.1,
  }),
  // Palace door leaves: keyaki lacquered near-black-brown, so the gold studs
  // and the pull rings are what the eye lands on rather than the timber.
  palaceDoorWood: new THREE.MeshPhysicalMaterial({
    color: 0x54291a, roughness: 0.38, metalness: 0.0,
    clearcoat: 0.72, clearcoatRoughness: 0.24,
    map: woodDiff, normalMap: woodN, normalScale: new THREE.Vector2(0.8, 0.8),
  }),
  // Round-window glazing. Emissive rather than transmissive: a transmission
  // pass for eight portholes costs a whole extra render target, and what the
  // panes have to do is read as lit from the side you are not on.
  palaceGlass: new THREE.MeshStandardMaterial({
    color: 0xfff6e4, roughness: 0.16, metalness: 0.0,
    emissive: 0xffd08c, emissiveIntensity: 0.5,
    transparent: true, opacity: 0.52, side: THREE.DoubleSide,
  }),
  // Ceiling shells hung inside the domes. A hemisphere's normals face outward,
  // so from under one you were looking straight through it at the sky — these
  // are the same shell flipped, and they turn the vault into a night sky.
  palaceVault: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.88, metalness: 0.06,
    emissive: 0x1a2350, emissiveIntensity: 0.5,
    map: vaultT, side: THREE.BackSide,
  }),
  palaceVaultSmall: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.88, metalness: 0.06,
    emissive: 0x1a2350, emissiveIntensity: 0.5,
    map: vaultSmallT, side: THREE.BackSide,
  }),
  carpetRound: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.94, metalness: 0.02,
    map: rugRoundT, normalMap: rugRoundN, normalScale: new THREE.Vector2(0.45, 0.45),
  }),
  carpetPanel: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.94, metalness: 0.02,
    map: rugPanelT, normalMap: rugPanelN, normalScale: new THREE.Vector2(0.45, 0.45),
  }),
  towerIvory: new THREE.MeshStandardMaterial({
    color: 0xf6f0e6, roughness: 0.52, metalness: 0.04,
    map: woodDiff, normalMap: woodN, normalScale: new THREE.Vector2(0.6, 0.6),
  }),
  // Shaft rings only — palaceGold stays unlit so the hall trim doesn't wash
  // out when the tower is floodlit gold at night.
  towerGold: new THREE.MeshStandardMaterial({
    color: 0xf2c238, roughness: 0.22, metalness: 0.55,
    emissive: 0x000000, emissiveIntensity: 0,
  }),
  cloudFluff: new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.95, metalness: 0.0,
    transparent: true, opacity: 0.70, depthWrite: false,
    side: THREE.DoubleSide,
  }),
};

// ---------------------------------------------------------------------------
// World-scaled UVs
//
// Every prop in the precinct shares one unit cube (or unit cylinder) and is
// stretched to size by its instance matrix — so the 130 m sando slab and a 1 m
// lantern base were handed the same 0..1 UV span, and the stone texture smeared
// into metre-long "planks". Rebuild the UVs in the vertex shader from the
// instance's own dimensions, read straight off instanceMatrix so no extra
// attribute is needed, at a density given in texture tiles per metre.
//
// The unit cube's faces are axis-aligned, so choosing the projection plane from
// the vertex normal is exact rather than approximate, and it costs one texture
// sample — unlike triplanar blending, which would cost three.
// ---------------------------------------------------------------------------
function worldUV(mat, tilesPerMetre) {
  const d = tilesPerMetre.toFixed(4);
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vec3 wsz = vec3( 1.0 );
      #ifdef USE_INSTANCING
        wsz = vec3( length( instanceMatrix[ 0 ].xyz ),
                    length( instanceMatrix[ 1 ].xyz ),
                    length( instanceMatrix[ 2 ].xyz ) );
      #endif
      vec3 an = abs( normal );
      vec2 span = ( an.y > an.x && an.y > an.z ) ? wsz.xz
                : ( an.x > an.z ) ? wsz.zy
                : wsz.xy;
      // On a cylinder's flank u wraps the circumference, not the diameter.
      span.x *= mix( 1.0, 3.14159, step( 0.03, min( an.x, an.z ) ) );
      vec2 wUv = uv * span * ${d};
      #ifdef USE_MAP
        vMapUv = ( mapTransform * vec3( wUv, 1 ) ).xy;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = ( normalMapTransform * vec3( wUv, 1 ) ).xy;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = ( roughnessMapTransform * vec3( wUv, 1 ) ).xy;
      #endif
      #ifdef USE_METALNESSMAP
        vMetalnessMapUv = ( metalnessMapTransform * vec3( wUv, 1 ) ).xy;
      #endif
      #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = ( emissiveMapTransform * vec3( wUv, 1 ) ).xy;
      #endif`
    );
  };
  // The density is baked into the source, so variants must not share a program.
  mat.customProgramCacheKey = () => `worldUV${d}`;
  return mat;
}

// Densities read off the source images: cobbles ≈ 35 cm, wood planks ≈ 18 cm,
// shingle courses ≈ 12 cm, bark ≈ 1.5 m per tile.
worldUV(M.stonePaver, 0.29);
worldUV(M.stoneLantern, 0.55);
worldUV(M.templeWood, 0.42);
worldUV(M.templeWoodLight, 0.42);
worldUV(M.toriiRed, 0.34);
worldUV(M.bridgeRed, 0.4);
worldUV(M.shingleDark, 0.3);
worldUV(M.shingleRed, 0.3);
worldUV(M.zenGravel, 0.55);
worldUV(M.treeTrunk, 0.65);
worldUV(M.checkerPlaza, 0.125);
worldUV(M.palaceGoldFloor, 0.25);
worldUV(M.palaceMarble, 0.55);
worldUV(M.palaceDoorWood, 0.42);
worldUV(M.fountainStone, 0.42);
worldUV(M.fountainMeander, 4.2);
worldUV(M.fountainWetStone, 0.42);
// M.carpetRound / M.carpetPanel are deliberately left out: a rug is a single
// composition, and worldUV would tile it into wallpaper.
worldUV(M.towerIvory, 0.32);
// One node ring per tile, so the culms joint roughly every 40 cm.
worldUV(M.bambooGreen, 2.4);

// ---------------------------------------------------------------------------
// Groups & Instancing Kit
// ---------------------------------------------------------------------------
const world = new THREE.Group();
const scenery = new THREE.Group();
const fauna = new THREE.Group();
const crowd = new THREE.Group();
scene.add(world, scenery, fauna, crowd);

const furnitureInteractions = [];

const kits = new Map();
function emit(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, isProp = false) {
  let list = kits.get(mat);
  if (!list) kits.set(mat, list = new Map());
  let arr = list.get(geo);
  if (!arr) list.set(geo, arr = { items: [], props: [] });
  arr.items.push({ x, y, z, sx, sy, sz, rx, ry, rz });
  arr.props.push(isProp);
}

function flushKits() {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (const [mat, geos] of kits) {
    for (const [geo, data] of geos) {
      const timber = geo === G.box && (mat === M.templeWood || mat === M.templeWoodLight);
      const im = new THREE.InstancedMesh(geo, timber ? boardMaterial(mat) : mat, data.items.length);
      for (let i = 0; i < data.items.length; i++) {
        const it = data.items[i];
        p.set(it.x, it.y, it.z);
        if (it.qw !== undefined) q.set(it.qx, it.qy, it.qz, it.qw);
        else {
          e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ');
          q.setFromEuler(e);
        }
        s.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
        m.compose(p, q, s);
        im.setMatrixAt(i, m);
      }
      im.castShadow = true;
      im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      if (data.props.some(Boolean)) im.userData.prop = data.props;
      world.add(im);
    }
  }
}

// ---------------------------------------------------------------------------
// Shared Geometries
// ---------------------------------------------------------------------------
// A canopy built on a plain sphere reads as a balloon however well it is
// textured. Pushing the shell out along a handful of random lobes gives each
// crown a lopsided silhouette while keeping it a single cheap instance.
function makeCanopyGeometry(seed) {
  const geo = new THREE.SphereGeometry(0.5, 20, 14);
  const pos = geo.attributes.position;
  const rnd = mulberry32(seed);
  const lobes = [];
  for (let i = 0; i < 8; i++) {
    lobes.push({
      dir: new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize(),
      amp: 0.1 + rnd() * 0.2,
    });
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    let d = 0.9;
    for (const l of lobes) {
      const k = Math.max(0, n.dot(l.dir));
      d += l.amp * k * k;
    }
    v.multiplyScalar(d);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// A foliage card is only an impostor for a small leafy twig, not a whole crown.
// Give it a shallow irregular cup so highlights and silhouettes no longer expose
// a perfectly straight plane when the player walks around a tree. Nine thousand
// cards share this, so a 2x2 grid: the cup lives in the interpolated normals,
// and a 5x5 grid put 430k triangles into the foliage alone.
function makeFoliageCardGeometry() {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const edgeCurl = (x * x + y * y) * 0.105;
    const organicWarp = Math.sin((x + 0.31) * 5.2) * Math.cos((y - 0.17) * 4.4) * 0.018;
    pos.setZ(i, edgeCurl + organicWarp - 0.025);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
  cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  taperCyl: new THREE.CylinderGeometry(0.38, 0.5, 1, 24, 2),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
  smoothSphere: new THREE.SphereGeometry(0.5, 24, 18),
  cone: new THREE.ConeGeometry(0.5, 1, 16),
  dome: new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
  invDome: new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
  canopy: [makeCanopyGeometry(101), makeCanopyGeometry(202), makeCanopyGeometry(303)],
  card: makeFoliageCardGeometry(),
  // Axis is +Z, so a ring lies flat in the XY plane: yaw alone aims it at a wall.
  // A torus scales its tube along with its radius, so window frames and pull
  // rings take `ring` while the metre-scale chandelier hoops take `hoop` —
  // ring's 0.15 tube ratio would put a half-metre doughnut on a 3 m circle.
  ring: new THREE.TorusGeometry(0.5, 0.075, 8, 28),
  hoop: new THREE.TorusGeometry(0.5, 0.018, 7, 44),
  // The 16-sided G.cyl reads as a polygon once a disc is several metres across,
  // which a rug is. Cap UVs stay a disc inscribed in 0..1 at any segment count,
  // so the medallion still lands centred.
  disc: new THREE.CylinderGeometry(0.5, 0.5, 1, 48),
};

// A wall with a porthole cut clean through it. Boxes cannot do this — four
// boxes around a square gap leave the corners open behind a round frame — so
// the panel is an extruded shape carrying a circular hole, built once at each
// size the palace needs and then instanced like any other piece.
function piercedWall(w, h, holeR, holeY = 0, t = 0.4) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2);
  s.lineTo(w / 2, -h / 2);
  s.lineTo(w / 2, h / 2);
  s.lineTo(-w / 2, h / 2);
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, holeY, holeR, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 20 });
  // Extrusion runs 0..t along +Z; centre it so the panel straddles its own wall line.
  geo.translate(0, 0, -t / 2);
  return geo;
}
let canopyPick = 0;
const nextCanopy = () => G.canopy[canopyPick++ % G.canopy.length];

// Leaf cards live in `scenery`, not `world`, so they never become collision
// AABBs. Crossed planes break the cloth shading a closed canopy sphere has.
const foliageCards = [];
function puffFoliage(mats, cx, cy, cz, rx, ry, rz, {
  seed = 1, count = 9, flatten = 0, cardScale = 0.32, pair = false,
} = {}) {
  const rnd = mulberry32(seed >>> 0);
  // Each card draws its own sheet and its own mirroring, so two neighbours never
  // show the same stamp in the same orientation.
  const pickMat = () => Array.isArray(mats) ? mats[(rnd() * mats.length) | 0] : mats;
  for (let i = 0; i < count; i++) {
    let dx, dy, dz, len;
    do {
      dx = rnd() * 2 - 1;
      dy = rnd() * 2 - 1;
      dz = rnd() * 2 - 1;
      len = Math.hypot(dx, dy, dz);
    } while (len < 0.12 || len > 1);
    dx = (dx / len) * rx * (0.12 + rnd() * 0.78);
    dy = (dy / len) * ry * (0.12 + rnd() * 0.78) * (1 - flatten * 0.82);
    dz = (dz / len) * rz * (0.12 + rnd() * 0.78);
    // Broad orientation spread makes the little sprigs read from every angle;
    // the former crossed pair at each point was the visible origami "X".
    const yaw = Math.atan2(dx, dz) + (rnd() - 0.5) * 1.65;
    const pitch = flatten > 0.45
      ? -1.02 + (rnd() - 0.5) * 0.65
      : (rnd() - 0.5) * 1.25;
    const roll = (rnd() - 0.5) * 0.75;
    const cs = cardScale * (0.58 + rnd() * 0.68);
    const sx = Math.max(rx, rz) * cs;
    const sy = sx * (0.78 + rnd() * 0.34);
    const push = extraYaw => foliageCards.push({
      mat: pickMat(), x: cx + dx, y: cy + dy, z: cz + dz,
      sx: rnd() < 0.5 ? -sx : sx, sy, rx: pitch, ry: yaw + extraYaw, rz: roll,
    });
    push(0);
    if (pair) push(Math.PI / 2);
  }
}

function flushFoliageCards() {
  const byMat = new Map();
  for (const it of foliageCards) {
    (byMat.get(it.mat) ?? byMat.set(it.mat, []).get(it.mat)).push(it);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  const e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const meshes = [];
  for (const [mat, items] of byMat) {
    const im = new THREE.InstancedMesh(G.card, mat, items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      p.set(it.x, it.y, it.z);
      if (it.orientation) q.copy(it.orientation);
      else q.setFromEuler(e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'));
      s.set(it.sx, it.sy, 1);
      m.compose(p, q, s);
      im.setMatrixAt(i, m);
    }
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.instanceMatrix.needsUpdate = true;
    scenery.add(im);
    meshes.push(im);
  }

  // GTAO's normal pass replaces every material, losing the alpha cutout and
  // stamping the whole rectangle into the occlusion buffer. Its visibility
  // cache restores these meshes after the normal pass.
  const ao = postProcessing.gtaoPass;
  const overrideVisibility = ao.overrideVisibility.bind(ao);
  ao.overrideVisibility = () => {
    overrideVisibility();
    for (const mesh of meshes) mesh.visible = false;
  };
}

function seedAt(x, z, k = 0) {
  return (Math.abs(x * 173.1 + z * 97.7 + k * 31.3) * 1000 | 0) >>> 0;
}

function box(mat, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, prop = false) {
  emit(G.box, mat, x, y, z, sx, sy, sz, rx, ry, rz, prop);
}
function cylinder(mat, x, y, z, radius, height, ry = 0, rx = 0, rz = 0, prop = false) {
  emit(G.cyl, mat, x, y, z, radius * 2, height, radius * 2, rx, ry, rz, prop);
}

const _branchDir = new THREE.Vector3();
const _branchUp = new THREE.Vector3(0, 1, 0);
const _branchQuat = new THREE.Quaternion();

function branch(mat, x1, y1, z1, x2, y2, z2, r1, r2, isProp = true) {
  const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
  let len = Math.hypot(dx, dy, dz);
  if (len < 0.001) return;
  // A swapped axis (y used as z) turns a 1 m twig into a 50 m pole across
  // the precinct. Drop anything that long — real boughs stay under ~8 m.
  if (len > 8) return;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const mz = (z1 + z2) * 0.5;

  _branchDir.set(dx / len, dy / len, dz / len);
  _branchQuat.setFromUnitVectors(_branchUp, _branchDir);

  const d = r1 * 2;
  emit(G.taperCyl, mat, mx, my, mz, d, len, d, 0, 0, 0, isProp);
  const items = kits.get(mat).get(G.taperCyl).items;
  const last = items[items.length - 1];
  last.qx = _branchQuat.x;
  last.qy = _branchQuat.y;
  last.qz = _branchQuat.z;
  last.qw = _branchQuat.w;
}

function treeRootFlairs(mat, x, y, z, S, count = 5) {
  // Buried, flattened bark — a nebari that swells out of the lawn, not a
  // wooden disc or a star of dowels. Equators sit under the grass so no rim
  // reads as a lid, and surface roots are squashed knuckles, not cylinders.
  emit(G.smoothSphere, M.pondBed, x, y - 0.02 * S, z,
    1.18 * S, 0.10 * S, 1.18 * S, 0, 0, 0, true);
  emit(G.smoothSphere, M.mossGrass, x, y - 0.004 * S, z,
    0.82 * S, 0.05 * S, 0.82 * S, 0, 0, 0, true);

  emit(G.smoothSphere, mat, x, y - 0.02 * S, z,
    1.18 * S, 0.46 * S, 1.18 * S, 0, 0, 0, true);
  emit(G.smoothSphere, mat, x, y + 0.14 * S, z,
    0.94 * S, 0.44 * S, 0.94 * S, 0, 0, 0, true);

  const rnd = mulberry32(seedAt(x, z, 71));
  const knobs = Math.max(4, count);
  for (let i = 0; i < knobs; i++) {
    const a = (i / knobs) * Math.PI * 2 + (rnd() - 0.5) * 0.55;
    const dist = (0.36 + rnd() * 0.22) * S;
    emit(G.smoothSphere, mat,
      x + Math.cos(a) * dist, y + 0.028 * S, z + Math.sin(a) * dist,
      (0.36 + rnd() * 0.14) * S, (0.08 + rnd() * 0.03) * S, (0.16 + rnd() * 0.05) * S,
      (rnd() - 0.5) * 0.18, a, (rnd() - 0.5) * 0.12, true);
  }
}

// ---------------------------------------------------------------------------
// 1. Grand Torii Gate (大鳥居)
// ---------------------------------------------------------------------------
function makeToriiBeam(halfSpan, height, depth, rake, rise) {
  const shape = new THREE.Shape();
  const segments = 36;
  for (const edge of [-1, 1]) {
    for (let i = 0; i <= segments; i++) {
      const t = edge * (1 - 2 * i / segments);
      const x = t * (halfSpan + edge * rake / 2);
      const y = rise(x) + edge * height / 2;
      if (edge === -1 && i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const bevel = Math.min(0.042, height * 0.24);
  const beam = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  return beam.translate(0, 0, -depth / 2 + bevel);
}

function makeToriiPlaque() {
  const canvas = makeCanvas(256);
  canvas.height = 384;
  const g = canvas.getContext('2d');
  const lacquer = g.createLinearGradient(0, 0, 256, 384);
  lacquer.addColorStop(0, '#30231a');
  lacquer.addColorStop(1, '#161719');
  g.fillStyle = lacquer;
  g.fillRect(0, 0, 256, 384);
  for (const [inset, stroke, weight] of [[11, '#b88a43', 10], [29, '#785733', 2]]) {
    g.strokeStyle = stroke;
    g.lineWidth = weight;
    g.strokeRect(inset, inset, 256 - inset * 2, 384 - inset * 2);
  }
  g.font = 'bold 120px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#dbb66a';
  g.fillText('神', 128, 113);
  g.fillText('社', 128, 270);
  return new THREE.MeshStandardMaterial({ map: canvasTexture(canvas), roughness: 0.74 });
}

function buildTorii(x, y, z, scale = 1, yaw = 0) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const point = (u, v, d = 0) => [
    x + scale * (u * cos + d * sin), y + scale * v, z + scale * (d * cos - u * sin),
  ];
  const put = (geo, mat, u, v, d, width, height, depth, tilt = 0, prop = false) =>
    emit(geo, mat, ...point(u, v, d), width * scale, height * scale, depth * scale, 0, yaw, tilt, prop);

  const plinth = new THREE.LatheGeometry([
    [0, 0], [0.59, 0], [0.67, 0.07], [0.67, 0.31], [0.63, 0.42],
    [0.56, 0.54], [0.48, 0.61], [0, 0.61],
  ].map(([r, h]) => new THREE.Vector2(r, h)), 32);
  const postFoot = 3.24;
  const postHead = 2.79;
  const postBottom = 0.55;
  const postTop = 8.31;
  const postHeight = postTop - postBottom;
  const postInset = postFoot - postHead;
  const tieY = 6.29;

  for (const side of [-1, 1]) {
    const tilt = side * Math.atan2(postInset, postHeight);
    const postAt = v => side * (postFoot - postInset * (v - postBottom) / postHeight);
    put(plinth, M.stoneLantern, side * postFoot, 0, 0, 1, 1, 1, 0, true);
    put(G.cyl, M.toriiBlack, postAt(0.82), 0.82, 0, 1.01, 0.52, 1.01, tilt, true);
    for (const v of [0.64, 1.04]) {
      put(G.cyl, M.toriiBlack, postAt(v), v, 0, 1.045, 0.078, 1.045, tilt);
    }

    // Hashira lean inward and taper where they meet the upper lintels.
    const center = (postBottom + postTop) / 2;
    put(G.taperCyl, M.toriiRed, postAt(center), center, 0,
      0.94, Math.hypot(postHeight, postInset), 0.94, tilt, true);

    // Fitted wedges on either side of the through-tenon.
    for (const offset of [-0.39, 0.39]) {
      put(G.box, M.templeWoodLight, postAt(tieY) + offset, tieY + 0.24, 0,
        0.24, 0.12, 0.39, Math.sign(offset) * 0.11);
    }
  }

  const roofHalfSpan = 5.82;
  const rise = u => {
    const t = u / roofHalfSpan;
    return 0.57 * (0.25 * t ** 2 + 0.75 * t ** 4);
  };
  const beam = (mat, v, span, height, depth, rake, curve) => {
    put(makeToriiBeam(span, height, depth, rake, curve), mat, 0, v, 0, 1, 1, 1);
  };

  beam(M.toriiRed, tieY, 4.91, 0.40, 0.55, 0.08, () => 0); // Nuki
  beam(M.toriiRed, 8.24, 5.45, 0.47, 0.84, 0.26, rise); // Shimaki
  beam(M.toriiRed, 8.67, 5.70, 0.42, 1.04, 0.30, rise); // Kasagi
  const capY = 8.91;
  const capHeight = 0.16;
  beam(M.toriiBlack, capY, roofHalfSpan, capHeight, 1.15, 0.20, rise);

  // The plaque faces arrivals and departures. A red strut ties the two
  // beams together behind it, so it reads as part of the assembly.
  put(G.box, M.toriiRed, 0, 7.30, 0, 0.43, 1.72, 0.50);
  put(G.box, M.templeWoodLight, 0, 7.31, 0, 0.94, 1.35, 0.60);
  const plaque = makeToriiPlaque();
  const plaqueFace = new THREE.PlaneGeometry(1, 1);
  for (const side of [-1, 1]) {
    emit(plaqueFace, plaque, ...point(0, 7.31, side * 0.335), 0.87 * scale, 1.28 * scale, 1,
      0, yaw + (side < 0 ? Math.PI : 0));
  }

  const perchU = -2.45;
  return point(perchU, capY + capHeight / 2 + 0.038 + rise(perchU));
}

// ---------------------------------------------------------------------------
// 2. Stone Lantern (Kasuga Tōrō 石灯籠)
// ---------------------------------------------------------------------------
const stoneLanternSpots = [];
function buildStoneLantern(x, y, z, scale = 1, ry = 0) {
  const S = scale;
  stoneLanternSpots.push({ x, y, z, scale: S, ry });
  // Foundation sunk into the lawn. `y` is the grass plane; the old kiso sat
  // 15 cm above it, so from the sando the sao read as a hovering stone post.
  box(M.stoneLantern, x, y - 0.02 * S, z, 1.18 * S, 0.20 * S, 1.18 * S, ry, 0, 0, true);
  // Stepped stone base (Kiso)
  box(M.stoneLantern, x, y + 0.12 * S, z, 1.0 * S, 0.24 * S, 1.0 * S, ry, 0, 0, true);
  box(M.stoneLantern, x, y + 0.32 * S, z, 0.8 * S, 0.20 * S, 0.8 * S, ry, 0, 0, true);
  // Column shaft (Sao)
  cylinder(M.stoneLantern, x, y + 1.05 * S, z, 0.24 * S, 1.3 * S, ry, 0, 0, true);
  // Middle platform (Chūdai) — candle sits on this
  box(M.stoneLantern, x, y + 1.8 * S, z, 0.95 * S, 0.22 * S, 0.95 * S, ry, 0, 0, true);
  // Light chamber (Hibukuro): corner posts + lintel, four faces open so the candle shows
  const hw = 0.30 * S;
  for (const dx of [-hw, hw]) {
    for (const dz of [-hw, hw]) {
      box(M.stoneLantern, x + dx, y + 2.22 * S, z + dz, 0.13 * S, 0.65 * S, 0.13 * S, ry, 0, 0, true);
    }
  }
  box(M.stoneLantern, x, y + 2.51 * S, z, 0.74 * S, 0.08 * S, 0.74 * S, ry, 0, 0, true);
  // Roof cap (Kasa) with flared corners
  box(M.stoneLantern, x, y + 2.67 * S, z, 1.2 * S, 0.28 * S, 1.2 * S, ry, 0, 0, true);
  box(M.stoneLantern, x, y + 2.87 * S, z, 0.8 * S, 0.16 * S, 0.8 * S, ry, 0, 0, true);
  // Jewel finial (Hōju)
  cylinder(M.stoneLantern, x, y + 3.09 * S, z, 0.16 * S, 0.32 * S, ry, 0, 0, true);
}

// ---------------------------------------------------------------------------
// 3. Chōzuya Water Purification Pavilion (手水舎)
// ---------------------------------------------------------------------------
function buildChozuya(x, y, z) {
  // Stone paved floor (walkable — not a prop wall)
  box(M.stonePaver, x, y + 0.15, z, 6.0, 0.3, 5.0, 0, 0, 0, false);

  // 4 Timber pillars
  const px = 2.4, pz = 1.9, colH = 3.6;
  for (const dx of [-px, px]) {
    for (const dz of [-pz, pz]) {
      cylinder(M.stoneLantern, x + dx, y + 0.4, z + dz, 0.35, 0.5, 0, 0, 0, true);
      cylinder(M.templeWood, x + dx, y + 0.4 + colH / 2, z + dz, 0.22, colH, 0, 0, 0, true);
    }
  }

  // Crossbeams
  box(M.templeWood, x, y + 0.4 + colH - 0.2, z - pz, px * 2 + 0.8, 0.35, 0.35, 0, 0, 0, true);
  box(M.templeWood, x, y + 0.4 + colH - 0.2, z + pz, px * 2 + 0.8, 0.35, 0.35, 0, 0, 0, true);
  box(M.templeWood, x - px, y + 0.4 + colH - 0.2, z, 0.35, 0.35, pz * 2 + 0.8, 0, 0, 0, true);
  box(M.templeWood, x + px, y + 0.4 + colH - 0.2, z, 0.35, 0.35, pz * 2 + 0.8, 0, 0, 0, true);

  // Curved Gabled Roof
  const roofY = y + 0.4 + colH + 0.6;
  box(M.shingleDark, x, roofY, z, 6.8, 0.35, 5.8, 0, 0, 0, true);
  box(M.shingleDark, x, roofY + 0.5, z, 5.2, 0.4, 4.4, 0, 0, 0, true);
  box(M.templeWood, x, roofY + 0.9, z, 4.0, 0.3, 0.4, 0, 0, 0, true);

  // Carved natural stone basin (Tsukubai / Chōzubachi)
  box(M.stoneLantern, x, y + 0.7, z, 2.2, 0.8, 1.4, 0, 0, 0, true);
  // Clear water in basin
  box(M.water, x, y + 1.05, z, 1.8, 0.12, 1.05, 0, 0, 0, false);

  // Bamboo water spout & resting bamboo rack
  cylinder(M.bambooGreen, x - 1.2, y + 1.4, z, 0.06, 0.9, 0, 0, 0.3, true);
  box(M.bambooGreen, x, y + 1.15, z, 1.9, 0.04, 0.4, 0, 0, 0, true);
  // Bamboo ladles (Hishaku)
  for (let i = -0.5; i <= 0.5; i += 0.5) {
    cylinder(M.templeWoodLight, x + i, y + 1.2, z, 0.015, 0.6, 0, Math.PI / 2, 0, true);
    cylinder(M.templeWoodLight, x + i, y + 1.23, z - 0.28, 0.06, 0.08, 0, 0, 0, true);
  }
}

// ---------------------------------------------------------------------------
// Sacred axis layout (sando · pond · taiko-bashi)
// Shared by builders and groundFn so the walkable surface cannot drift.
// ---------------------------------------------------------------------------
const SANDO_X = 0;
const SANDO_W = 5.2;
const SANDO_Y = 0.12;
const SANDO_H = 0.22;
const SANDO_TOP = SANDO_Y + SANDO_H / 2;
const SANDO_AXIS_Z0 = -30;
const SANDO_AXIS_Z1 = 110;

// Zen garden — shared by the builder and groundFn so the raked bed stays
// walkable at the same height it is drawn.
const ZEN_X = 28;
const ZEN_Y = 0.15;
const ZEN_Z = 78;
const ZEN_W = 22;
const ZEN_D = 16;
const ZEN_SAND_H = 0.2;
const ZEN_SAND_Y = ZEN_Y + 0.1;
const ZEN_SAND_TOP = ZEN_SAND_Y + ZEN_SAND_H / 2;
const ZEN_SAND_HALF_W = (ZEN_W - 0.4) / 2;
const ZEN_SAND_HALF_D = (ZEN_D - 0.4) / 2;
const ZEN_DECK_Z = ZEN_Z + ZEN_D / 2 + 1.8;
const ZEN_DECK_TOP = ZEN_Y + 0.45 + 0.15;

const POND_Z = 32;
const POND_W = 36;
const POND_D = 26;
const POND_WATER_Y = 0.48;
const POND_Z0 = POND_Z - POND_D / 2;
const POND_Z1 = POND_Z + POND_D / 2;

const BRIDGE_X = 0;
const BRIDGE_Y = 0.45;
const BRIDGE_Z = 32;
const BRIDGE_SPAN = 16;
const BRIDGE_W = 3.8;
const BRIDGE_ARCH_H = 2.4;
const BRIDGE_DECK_THICKNESS = 0.18;
const BRIDGE_RAIL_WIDTH = 0.20;
const BRIDGE_RAIL_X = BRIDGE_W / 2 - 0.13;
const DECK_TOP = BRIDGE_Y + 0.09;

const LANDING_W = 5.6;
const LANDING_D = 2.7;
const STEP_D = 0.68;
const STEP0_TOP = SANDO_TOP + (DECK_TOP - SANDO_TOP) * 0.5;
const STEP1_TOP = DECK_TOP;

// South bank (parking side) then north bank (haiden), mirrored on POND_Z.
const SOUTH_STEP0_Z = 16.58;
const SOUTH_STEP1_Z = 17.26;
const SOUTH_LAND_Z = 18.85;
const SANDO_SOUTH_Z1 = SOUTH_STEP0_Z - STEP_D / 2;

const NORTH_LAND_Z = 45.15;
const NORTH_STEP1_Z = 46.74;
const NORTH_STEP0_Z = 47.42;
const SANDO_NORTH_Z0 = NORTH_STEP0_Z + STEP_D / 2;

// The continuous timber span meets the two stone piers at their exact edges.
const SOUTH_WOOD_Z0 = SOUTH_LAND_Z + LANDING_D / 2;
const NORTH_WOOD_Z1 = NORTH_LAND_Z - LANDING_D / 2;

function crossingTop(z) {
  // Flat tangent at both ends of the arch, including the timber approaches.
  const t = THREE.MathUtils.clamp((z - BRIDGE_Z) * 2 / BRIDGE_SPAN, -1, 1);
  return DECK_TOP + BRIDGE_ARCH_H * 0.5 * (1 + Math.cos(Math.PI * t));
}

// ---------------------------------------------------------------------------
// 4. Arched Red Wooden Bridge (Taiko-bashi 太鼓橋)
// ---------------------------------------------------------------------------
function buildStonePier(x, landZ, waterDir) {
  box(M.stoneLantern, x, 0.14, landZ, LANDING_W + 0.55, 0.62, LANDING_D + 0.28, 0, 0, 0, false);
  box(M.stonePaver, x, BRIDGE_Y, landZ, LANDING_W, 0.18, LANDING_D, 0, 0, 0, false);

  const cheekX = LANDING_W / 2 - 0.14;
  const cheekY = DECK_TOP + 0.26;
  box(M.stoneLantern, x - cheekX, cheekY, landZ, 0.28, 0.52, LANDING_D - 0.2, 0, 0, 0, true);
  box(M.stoneLantern, x + cheekX, cheekY, landZ, 0.28, 0.52, LANDING_D - 0.2, 0, 0, 0, true);

  // Short returns on the outer shoulders only — keep the sando width clear.
  const mouth = SANDO_W / 2 + 0.15;
  const capW = Math.max(0.2, cheekX - mouth);
  const capZ = landZ + waterDir * (LANDING_D / 2 - 0.12);
  const capY = DECK_TOP + 0.22;
  box(M.stoneLantern, x - (mouth + capW / 2), capY, capZ, capW, 0.44, 0.24, 0, 0, 0, true);
  box(M.stoneLantern, x + (mouth + capW / 2), capY, capZ, capW, 0.44, 0.24, 0, 0, 0, true);
  cylinder(M.goldGiboshi, x - cheekX, DECK_TOP + 0.58, capZ, 0.11, 0.18, 0, 0, 0, true);
  cylinder(M.goldGiboshi, x + cheekX, DECK_TOP + 0.58, capZ, 0.11, 0.18, 0, 0, 0, true);
}

function buildApproachSteps(x, step0Z, step1Z) {
  box(M.stonePaver, x, STEP0_TOP - 0.08, step0Z, SANDO_W, 0.16, STEP_D, 0, 0, 0, false);
  box(M.stonePaver, x, STEP1_TOP - 0.08, step1Z, SANDO_W + 0.14, 0.16, STEP_D, 0, 0, 0, false);
}

function makeBridgeDeck() {
  const count = 74;
  const length = (NORTH_WOOD_Z1 - SOUTH_WOOD_Z0) / count;
  const half = BRIDGE_W / 2;
  const positions = [], uvs = [], colors = [], indices = [];
  const random = mulberry32(3217);
  const corners = [
    [-half, 0], [half, 0], [half, -BRIDGE_DECK_THICKNESS], [-half, -BRIDGE_DECK_THICKNESS],
  ];
  const rows = [0, 0.035, 0.5, 0.965, 1];

  for (let plank = 0; plank < count; plank++) {
    const grainX = random(), grainZ = random();
    const tone = 0.72 + random() * 0.27;
    for (let face = 0; face < corners.length; face++) {
      const first = positions.length / 3;
      const a = corners[face], b = corners[(face + 1) % corners.length];
      for (let row = 0; row < rows.length; row++) {
        const t = rows[row];
        const z = SOUTH_WOOD_Z0 + (plank + t) * length;
        // A shallow closed joint lets the boards read without creating holes
        // or steps above the analytic walking surface.
        const groove = (row === 0 && plank > 0) || (row === rows.length - 1 && plank < count - 1);
        const y = crossingTop(z) - (groove ? 0.004 : 0);
        const shade = tone * (groove ? 0.76 : 1);
        for (const [px, py] of [a, b]) {
          positions.push(BRIDGE_X + px, y + py, z);
          uvs.push(grainX + (px + half + py) * 0.42, grainZ + t * length * 0.42);
          colors.push(shade, shade * 0.91, shade * 0.76);
        }
        if (row === 0) continue;
        const i = first + (row - 1) * 2;
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeBridgeBeam(z0, z1, width, height, offset, bevel) {
  const profile = new THREE.Shape();
  const segments = 64;
  for (const edge of [-1, 1]) {
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = edge < 0 ? THREE.MathUtils.lerp(z0, z1, t) : THREE.MathUtils.lerp(z1, z0, t);
      const y = crossingTop(z) + offset + edge * (height / 2 - bevel);
      if (edge < 0 && i === 0) profile.moveTo(z - BRIDGE_Z, y);
      else profile.lineTo(z - BRIDGE_Z, y);
    }
  }
  profile.closePath();
  const beam = new THREE.ExtrudeGeometry(profile, {
    depth: width - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  const uv = beam.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.42, uv.getY(i) * 0.42);
  beam.translate(0, 0, -width / 2 + bevel);
  return beam.rotateY(-Math.PI / 2);
}

function buildTaikoBashi() {
  const x = BRIDGE_X;
  const deckWood = new THREE.MeshStandardMaterial({
    name: 'Taiko-bashi · worn timber',
    map: woodDiff, normalMap: woodN, roughnessMap: woodR,
    roughness: 0.95, vertexColors: true,
  });
  const lacquer = M.bridgeRed.clone();
  lacquer.color.set(0xba4736);
  lacquer.roughness = 0.69;
  lacquer.roughnessMap = woodR;
  lacquer.clearcoat = 0.32;
  lacquer.clearcoatRoughness = 0.52;
  const structure = M.templeWoodLight.clone();
  structure.color.set(0x9e6750);

  const addTimber = (geometry, material, name, px = 0, pz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(px, 0, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    scenery.add(mesh);
  };

  addTimber(makeBridgeDeck(), deckWood, 'Taiko-bashi deck');
  const topRail = makeBridgeBeam(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, BRIDGE_RAIL_WIDTH, 0.15, 0.94, 0.038);
  const lowRail = makeBridgeBeam(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, 0.12, 0.10, 0.32, 0.022);
  const stringer = makeBridgeBeam(SOUTH_WOOD_Z0 - 0.15, NORTH_WOOD_Z1 + 0.15, 0.32, 0.54, -0.41, 0.032);
  const giboshi = new THREE.LatheGeometry([
    [0, 0], [0.105, 0], [0.105, 0.046], [0.073, 0.062], [0.11, 0.10],
    [0.096, 0.16], [0.043, 0.205], [0, 0.25],
  ].map(([radius, y]) => new THREE.Vector2(radius, y)), 20);

  const postGaps = 36;
  for (const side of [-1, 1]) {
    const railX = x + side * BRIDGE_RAIL_X;
    addTimber(topRail, lacquer, 'Taiko-bashi handrail', railX, BRIDGE_Z);
    addTimber(lowRail, lacquer, 'Taiko-bashi lower rail', railX, BRIDGE_Z);
    addTimber(stringer, structure, 'Taiko-bashi arch beam', x + side * 1.53, BRIDGE_Z);

    for (let i = 0; i <= postGaps; i++) {
      const z = THREE.MathUtils.lerp(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, i / postGaps);
      const y = crossingTop(z);
      const mainPost = i % 6 === 0;
      const width = mainPost ? 0.22 : 0.105;
      const height = mainPost ? 1.095 : 0.93;
      box(lacquer, railX, y + height / 2 - 0.025, z, width, height, width);
      if (mainPost) {
        box(M.templeWoodLight, railX, y + 0.05, z, 0.25, 0.15, 0.25);
        emit(giboshi, M.brassBell, railX, y + height - 0.025, z);
      }
    }
  }

  // Joist ends project slightly below the decking and tie both arches together.
  for (let i = 1; i < 20; i++) {
    const z = THREE.MathUtils.lerp(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, i / 20);
    const y = crossingTop(z) - BRIDGE_DECK_THICKNESS - 0.08;
    box(M.templeWood, x, y, z, BRIDGE_W + 0.09, 0.18, 0.22);
  }

  buildStonePier(x, SOUTH_LAND_Z, +1);
  buildStonePier(x, NORTH_LAND_Z, -1);
  buildApproachSteps(x, SOUTH_STEP0_Z, SOUTH_STEP1_Z);
  buildApproachSteps(x, NORTH_STEP0_Z, NORTH_STEP1_Z);
}

// ---------------------------------------------------------------------------
// 5. Main Shrine Hall (Haiden / Honden 拝殿・本殿)
// ---------------------------------------------------------------------------
function makeShrineTileMaterial() {
  const size = 256;
  const makeMap = () => {
    const canvas = makeCanvas(size);
    const context = canvas.getContext('2d');
    return { canvas, context, pixels: context.createImageData(size, size) };
  };
  const color = makeMap(), height = makeMap(), roughness = makeMap();
  const rnd = mulberry32(84629);
  const tileTones = Array.from({ length: 16 }, () => (rnd() - 0.5) * 25);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const col = x / 64, row = y / 64;
      const u = col % 1, v = row % 1;
      const tile = tileTones[Math.floor(row) * 4 + Math.floor(col)];
      const grain = (rnd() - 0.5) * 8;
      const patina = 5 * Math.sin(x / size * Math.PI * 4) * Math.cos(y / size * Math.PI * 6);
      const rib = Math.sin(Math.PI * u) ** 9;
      const overlap = Math.exp(-((v * 8) ** 2));
      const shade = 83 + tile + grain + patina + rib * 13 - overlap * 16;
      const depth = 102 + rib * 74 + overlap * 29 + grain * 0.4;
      const matte = 180 + tile * 1.4 + patina * 2 - rib * 18 + overlap * 18;
      const i = (y * size + x) * 4;
      color.pixels.data.set([shade * 0.96, shade * 1.04, shade * 1.11, 255], i);
      height.pixels.data.set([depth, depth, depth, 255], i);
      roughness.pixels.data.set([matte, matte, matte, 255], i);
    }
  }
  for (const map of [color, height, roughness]) map.context.putImageData(map.pixels, 0, 0);
  return new THREE.MeshStandardMaterial({
    name: 'Haiden · unglazed roof tile',
    map: canvasTexture(color.canvas),
    normalMap: canvasTexture(normalFromCanvas(height.canvas, 1.75), { srgb: false }),
    roughnessMap: canvasTexture(roughness.canvas, { srgb: false }),
    roughness: 1,
  });
}

function buildMainShrineRoof(x, eaveY, z, width, depth) {
  const eaveW = width / 2 + 2.4, eaveD = depth / 2 + 2.4;
  const shoulderW = width * 0.365, shoulderD = depth / 3;
  const shoulderH = 1.72, ridgeH = 3.63, thickness = 0.20;
  const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  const tileCounts = [64, 52, 64, 52];
  const positions = [], uvs = [], indices = [];
  const geometry = new THREE.BufferGeometry();

  const addSurface = (columns, rows, textureU, textureV, point, reverse = false, vOffset = 0) => {
    const start = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        positions.push(...point(u, t));
        uvs.push(u * textureU, vOffset + t * textureV);
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const a = start + row * (columns + 1) + col;
        const b = a + 1, c = a + columns + 1, d = c + 1;
        if (reverse) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  };

  const hipHeight = (edge, t) =>
    shoulderH * (0.13 * t + 0.87 * t ** 1.8) + 0.67 * Math.abs(edge) ** 6 * (1 - t) ** 2;
  const lower = (side, u, t, lift = 0) => {
    const [ax, az] = corners[side];
    const [bx, bz] = corners[(side + 1) % 4];
    const halfW = THREE.MathUtils.lerp(eaveW, shoulderW, t);
    const halfD = THREE.MathUtils.lerp(eaveD, shoulderD, t);
    return [
      THREE.MathUtils.lerp(ax, bx, u) * halfW,
      hipHeight(2 * u - 1, t) + lift,
      THREE.MathUtils.lerp(az, bz, u) * halfD,
    ];
  };

  const upper = (face, u, t, lift = 0) => [
    face * (2 * u - 1) * shoulderW,
    shoulderH + (ridgeH - shoulderH) * t * (0.77 + 0.23 * t) + 0.16 * Math.abs(2 * u - 1) ** 6 * t ** 2 + lift,
    face * shoulderD * (1 - t),
  ];
  // Small raised rolls give the eave a tiled silhouette. The material adds
  // the finer relief and course overlaps between the geometric rolls.
  const roll = (u, columns) => 0.045 * Math.sin(Math.PI * columns * u) ** 2;
  for (let side = 0; side < 4; side++) {
    const columns = tileCounts[side];
    addSurface(columns * 2, 12, columns / 4, 4,
      (u, t) => lower(side, u, t, roll(u, columns) * (1 - t)));
  }
  for (const face of [-1, 1]) {
    const columns = 40;
    addSurface(columns * 2, 10, columns / 4, 3,
      (u, t) => upper(face, u, t, roll(u, columns) * Math.sin(Math.PI * t)), false, 4);
  }
  geometry.addGroup(0, indices.length, 0);

  const timberStart = indices.length;
  for (let side = 0; side < 4; side++) {
    addSurface(32, 6, 8, 2, (u, t) => lower(side, u, t, -thickness), true);
    addSurface(tileCounts[side] * 2, 1, 8, 0.15,
      (u, t) => lower(side, u, 0, THREE.MathUtils.lerp(-thickness, roll(u, tileCounts[side]), t)));

    // Close the band above the posts against the soffit without covering
    // the colonnade below. The wall line can cross a hip near the corners.
    const [ax, az] = corners[side];
    const [bx, bz] = corners[(side + 1) % 4];
    const frieze = (u, v) => {
      const px = THREE.MathUtils.lerp(ax, bx, u) * width / 2;
      const pz = THREE.MathUtils.lerp(az, bz, u) * depth / 2;
      const tx = (eaveW - Math.abs(px)) / (eaveW - shoulderW);
      const tz = (eaveD - Math.abs(pz)) / (eaveD - shoulderD);
      const t = Math.min(tx, tz);
      const edge = tx < tz
        ? pz / THREE.MathUtils.lerp(eaveD, shoulderD, t)
        : px / THREE.MathUtils.lerp(eaveW, shoulderW, t);
      return [px, THREE.MathUtils.lerp(-0.15, hipHeight(edge, t) - thickness + 0.025, v), pz];
    };
    addSurface(24, 1, 8, 0.4, frieze);
    addSurface(24, 1, 8, 0.4, frieze, true);
  }
  for (const face of [-1, 1]) {
    addSurface(24, 6, 6, 2, (u, t) => upper(face, u, t, -thickness), true);
    for (const end of [-1, 1]) {
      // Close the vertical gables along the exact edge of each curved slope.
      addSurface(10, 1, 3, 1, (u, t) => {
        const [px, py, pz] = upper(face, end === face ? 1 : 0, u);
        return [px, THREE.MathUtils.lerp(shoulderH - thickness, py, t), pz];
      }, end !== face);
    }
  }

  geometry.addGroup(timberStart, indices.length - timberStart, 1);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const tiles = makeShrineTileMaterial();
  const timber = M.templeWoodLight.clone();
  timber.color.set(0xa27551);
  const roof = new THREE.Mesh(geometry, [tiles, timber]);
  roof.name = 'Haiden irimoya roof';
  roof.position.set(x, eaveY, z);
  roof.castShadow = roof.receiveShadow = true;
  scenery.add(roof);

  const ridgeMaterial = new THREE.MeshStandardMaterial({ color: 0x526170, roughness: 0.76 });
  const addRidge = (radius, profile) => {
    const points = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(...profile(i / 12)));
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, radius, 8), ridgeMaterial);
    mesh.castShadow = mesh.receiveShadow = true;
    roof.add(mesh);
  };
  addRidge(0.18, u => upper(1, u, 1, 0.085));
  for (let side = 0; side < 4; side++) {
    addRidge(0.10, t => lower(side, 0, t * 0.99, 0.065));
    const rafterCount = side % 2 === 0 ? 21 : 17;
    for (let i = 0; i < rafterCount; i++) {
      const u = (i + 1) / (rafterCount + 1);
      const [ax, ay, az] = lower(side, u, 0.035, -thickness - 0.075);
      const [bx, by, bz] = lower(side, u, 0.57, -thickness - 0.04);
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      box(M.templeWoodLight, x + (ax + bx) / 2, eaveY + (ay + by) / 2, z + (az + bz) / 2,
        0.115, 0.18, Math.hypot(dx, dy, dz), Math.atan2(dx, dz), -Math.atan2(dy, Math.hypot(dx, dz)));
    }
  }

  // Chigi forked finials and katsuogi logs sit on the new ridge.
  for (const side of [-1, 1]) {
    const u = 0.5 + side * 0.44;
    const [px, py] = upper(1, u, 1, 0.14);
    for (const lean of [-0.46, 0.46]) {
      box(M.templeWoodLight, x + px, eaveY + py + 0.50, z, 0.21, 1.50, 0.28, 0, lean);
      box(M.brassBell, x + px, eaveY + py + 1.16, z + Math.sin(lean) * 0.72,
        0.225, 0.14, 0.29, 0, lean);
    }
  }
  for (let i = -3; i <= 3; i++) {
    const [px, py] = upper(1, 0.5 + i * 0.113, 1, 0.24);
    cylinder(M.templeWoodLight, x + px, eaveY + py, z, 0.19, 1.65, 0, Math.PI / 2);
    for (const side of [-1, 1]) {
      cylinder(M.brassBell, x + px, eaveY + py, z + side * 0.83, 0.20, 0.06, 0, Math.PI / 2);
    }
  }
}

function buildMainShrine(x, y, z) {
  const W = 18.0, D = 14.0, H = 5.8;

  // Elevated Stone Foundation
  box(M.stoneLantern, x, y + 0.6, z, W + 3.0, 1.2, D + 3.0, 0, 0, 0, true);

  // Wooden Veranda Deck (Engawa) — walkable floor, not a prop wall
  box(M.templeWood, x, y + 1.3, z, W + 2.0, 0.25, D + 2.0, 0, 0, 0, false);

  // Entrance staircase (Steps)
  for (let i = 0; i < 5; i++) {
    box(M.templeWood, x, y + 0.2 + i * 0.24, z - D / 2 - 1.2 - (4 - i) * 0.45, 6.0, 0.26, 0.55, 0, 0, 0, false);
  }

  // Colonnade of dark wooden Hinoki pillars
  const colsX = 6, colsZ = 4;
  for (let ix = 0; ix <= colsX; ix++) {
    for (let iz = 0; iz <= colsZ; iz++) {
      const cx = x - W / 2 + (ix / colsX) * W;
      const cz = z - D / 2 + (iz / colsZ) * D;
      cylinder(M.templeWood, cx, y + 1.4 + H / 2, cz, 0.28, H, 0, 0, 0, true);
    }
  }

  // Crossbeams and bracket complexes
  box(M.templeWood, x, y + 1.4 + H - 0.2, z - D / 2, W + 1.2, 0.45, 0.45, 0, 0, 0, true);
  box(M.templeWood, x, y + 1.4 + H - 0.2, z + D / 2, W + 1.2, 0.45, 0.45, 0, 0, 0, true);
  box(M.templeWood, x - W / 2, y + 1.4 + H - 0.2, z, 0.45, 0.45, D + 1.2, 0, 0, 0, true);
  box(M.templeWood, x + W / 2, y + 1.4 + H - 0.2, z, 0.45, 0.45, D + 1.2, 0, 0, 0, true);

  // Shoji lattice walls
  box(M.shojiPaper, x - W / 2 + 0.2, y + 1.4 + H / 2 - 0.2, z, 0.08, H - 0.8, D - 1.2, 0, 0, 0, true);
  box(M.shojiPaper, x + W / 2 - 0.2, y + 1.4 + H / 2 - 0.2, z, 0.08, H - 0.8, D - 1.2, 0, 0, 0, true);
  box(M.shojiPaper, x, y + 1.4 + H / 2 - 0.2, z + D / 2 - 0.2, W - 1.2, H - 0.8, 0.08, 0, 0, 0, true);
  box(M.shojiPaper, x - W / 2 + 2.8, y + 1.4 + H / 2 - 0.2, z - D / 2 + 0.2, 4.4, H - 0.8, 0.08, 0, 0, 0, true);
  box(M.shojiPaper, x + W / 2 - 2.8, y + 1.4 + H / 2 - 0.2, z - D / 2 + 0.2, 4.4, H - 0.8, 0.08, 0, 0, 0, true);

  // Give the front screens real timber frames and visible kumiko.
  for (const center of [x - W / 2 + 2.8, x + W / 2 - 2.8]) {
    const screenZ = z - D / 2 + 0.12;
    for (const offset of [-2.2, -1.32, -0.44, 0.44, 1.32, 2.2]) {
      box(M.templeWoodLight, center + offset, y + 4.10, screenZ, 0.10, 5, 0.13);
    }
    for (const railY of [1.71, 2.78, 4.16, 5.52, 6.52]) {
      box(M.templeWoodLight, center, y + railY, screenZ, 4.48, 0.11, 0.13);
    }
  }
  for (let i = 0; i <= colsX; i++) {
    const cx = x - W / 2 + i * W / colsX;
    for (const side of [-1, 1]) {
      // The shallow and deep arms carry the extended front and rear rafters.
      box(M.templeWoodLight, cx, y + 1.4 + H - 0.27, z + side * (D / 2 + 0.17), 0.61, 0.20, 0.70);
      box(M.templeWoodLight, cx, y + 1.4 + H - 0.08, z + side * (D / 2 + 0.29), 0.76, 0.19, 0.97);
    }
  }

  buildMainShrineRoof(x, y + 1.4 + H + 0.06, z, W, D);

  // Sacred Braided Straw Rope (Shimenawa 注連縄) above portal.
  // Hung 0.8 m below the eave chōchin so the rope no longer bores through them.
  cylinder(M.shimenawa, x, y + 1.4 + H - 1.2, z - D / 2 - 0.3, 0.26, 6.4, 0, 0, Math.PI / 2, true);
  // Hanging white zigzag streamers (Shide 紙垂)
  for (let s = -2.2; s <= 2.2; s += 1.1) {
    box(M.shideWhite, x + s, y + 1.4 + H - 1.7, z - D / 2 - 0.35, 0.28, 0.75, 0.02, 0, 0, 0.15, true);
  }

  // Brass shrine bells (Suzu) and ceremonial cords
  for (const bx of [-1.2, 1.2]) {
    cylinder(M.toriiRed, x + bx, y + 1.4 + H - 2.0, z - D / 2 - 0.4, 0.06, 1.8, 0, 0, 0, true);
    cylinder(M.brassBell, x + bx, y + 1.4 + H - 1.5, z - D / 2 - 0.4, 0.32, 0.45, 0, 0, 0, true);
  }

  // Wooden coin offering box (Saisen-bako 賽銭箱)
  box(M.templeWoodLight, x, y + 1.9, z - D / 2 + 0.8, 2.6, 0.9, 1.4, 0, 0, 0, true);
  box(M.goldGiboshi, x, y + 2.38, z - D / 2 + 0.8, 2.4, 0.04, 1.2, 0, 0, 0, true);

  // Hanging Japanese Chōchin lanterns under the Haiden front eaves
  for (let i = -3.5; i <= 3.5; i += 1.0) {
    const cx = x + i * 1.8;
    const cy = y + 1.4 + H - 0.2;
    const cz = z - D / 2 - 0.25;
    cylinder(M.templeWood, cx, cy + 0.35, cz, 0.015, 0.7, 0, 0, 0, true);
    cylinder(M.chochinRed, cx, cy + 0.18, cz, 0.26, 0.08, 0, 0, 0, true);
    cylinder(M.chochinPaper, cx, cy - 0.15, cz, 0.28, 0.62, 0, 0, 0, true);
    cylinder(M.chochinRed, cx, cy - 0.48, cz, 0.26, 0.08, 0, 0, 0, true);
  }

  // Altar Candlesticks (Shokudai & Warisōsoku) flanking the Saisen-bako offering box
  for (const ox of [-1.8, -0.9, 0.9, 1.8]) {
    const cy = y + 1.45;
    const cz = z - D / 2 + 0.8;
    // Brass candlestick stand
    cylinder(M.brassBell, x + ox, cy + 0.15, cz, 0.08, 0.3, 0, 0, 0, true);
    cylinder(M.goldGiboshi, x + ox, cy + 0.32, cz, 0.14, 0.05, 0, 0, 0, true);
    // White wax candle
    cylinder(M.candleWax, x + ox, cy + 0.58, cz, 0.04, 0.48, 0, 0, 0, true);
    // Candle flame
    cylinder(M.candleFlame, x + ox, cy + 0.88, cz, 0.025, 0.14, 0, 0, 0, false);
  }

  // Altar prayer kneeling spot: "S'agenouiller et se relever le jour" / "S'agenouiller et se relever la nuit"
  furnitureInteractions.push({
    type: 'kneel',
    labelDay: "S'agenouiller et se relever le jour",
    labelNight: "S'agenouiller et se relever la nuit",
    label: "S'agenouiller devant l'autel",
    x: x, y: y + 0.15, z: z - D / 2 - 3.4,
    centerX: x, centerZ: z - D / 2 - 3.4,
    approachY: y + 0.15,
    yaw: 0, // facing north towards the altar
    halfWidth: 3.0, halfDepth: 1.8,
    triggerDistance: 2.2,
    occupied: false,
  });

  // Veranda benches for player to sit & meditate
  furnitureInteractions.push({
    type: 'sit',
    label: "S'asseoir sur la terrasse du temple  (E)",
    x: x - 4.5, y: y + 1.75, z: z - D / 2 + 0.3,
    centerX: x - 4.5, centerZ: z - D / 2 + 0.3,
    approachY: y + 1.45,
    yaw: 0,
    halfWidth: 1.2, halfDepth: 0.6,
    triggerDistance: 0.6,
    occupied: false,
  });
  furnitureInteractions.push({
    type: 'sit',
    label: "S'asseoir sur la terrasse du temple  (E)",
    x: x + 4.5, y: y + 1.75, z: z - D / 2 + 0.3,
    centerX: x + 4.5, centerZ: z - D / 2 + 0.3,
    approachY: y + 1.45,
    yaw: 0,
    halfWidth: 1.2, halfDepth: 0.6,
    triggerDistance: 0.6,
    occupied: false,
  });
}

// ---------------------------------------------------------------------------
// 6. Five-Story Pagoda (五重塔 Gojū-no-tō)
// ---------------------------------------------------------------------------
// Four hipped slopes meet at raised corners. Sampling the same profile for
// the tiles, soffit and fascia keeps their seams closed from every viewpoint.
function makePagodaRoof(halfSpan, rise, scale, crown) {
  const columns = 32;
  const inner = crown ? 0.14 : 0.42;
  const thickness = 0.15 * scale;
  const positions = [], uvs = [], indices = [];
  const geometry = new THREE.BufferGeometry();

  const addSurface = (angle, rows, sample, reverse = false) => {
    const first = positions.length / 3;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= columns; col++) {
        const u = col / columns * 2 - 1;
        const t = row / rows;
        const [px, py, pz] = sample(u, t);
        positions.push(px * cos + pz * sin, py, pz * cos - px * sin);
        uvs.push((u + 1) * halfSpan * 0.3, t * (halfSpan * (1 - inner) + rise * 0.35) * 0.3);
      }
    }
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const a = first + row * (columns + 1) + col;
        const b = a + 1, c = a + columns + 1, d = c + 1;
        if (reverse) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  };

  const profile = (u, t, tiled) => {
    const corner = Math.abs(u) ** 6;
    const radius = halfSpan * (1 - t * (1 - inner)) + 0.13 * scale * corner * (1 - t);
    const sweep = 0.49 * scale * corner * (1 - t) ** 2;
    const slope = rise * (0.16 * t + 0.84 * t ** 1.8);
    const tile = tiled ? 0.063 * scale * Math.sin((u + 1) * 4 * Math.PI) ** 2 : 0;
    return [u * radius, slope + sweep + tile, radius];
  };

  // Each material's indices are contiguous, so each roof needs two draws.
  for (let material = 0; material < 2; material++) {
    const start = indices.length;
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2;
      if (material === 0) {
        addSurface(angle, 8, (u, t) => profile(u, t, true));
      } else {
        addSurface(angle, 3, (u, t) => {
          const [px, py, pz] = profile(u, t, false);
          return [px, py - thickness, pz];
        }, true);
        addSurface(angle, 1, (u, t) => {
          const [px, py, pz] = profile(u, 0, t === 1);
          return [px, py - thickness * (1 - t), pz];
        });
      }
    }
    geometry.addGroup(start, indices.length - start, material);
  }

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildPagoda(x, y, z) {
  const tile = M.shingleDark.clone();
  tile.color.set(0x697b87);
  const soffit = M.templeWoodLight.clone();
  soffit.color.set(0x9a664a);

  // The original 10.3 m plinth still defines the obstacle at ground level.
  box(M.stoneLantern, x, y + 0.46, z, 10.3, 0.92, 10.3, 0, 0, 0, true);
  box(M.stonePaver, x, y + 0.98, z, 9.9, 0.14, 9.9);
  box(M.stoneLantern, x, y + 1.11, z, 9.3, 0.18, 9.3);

  let floor = y + 1.2;
  let summit = floor;
  for (let tier = 0; tier < 5; tier++) {
    const scale = 1 - tier * 0.115;
    const crown = tier === 4;
    const roomH = 3.64 - tier * 0.27;
    const wall = 3.18 * scale;
    const eave = 5.55 * scale;
    const rise = (crown ? 2.67 : 1.84) * scale;
    const roofY = floor + roomH;
    const gallery = wall + 0.58 * scale;

    box(M.templeWood, x, floor + roomH / 2, z, wall * 2, roomH, wall * 2, 0, 0, 0, true);
    box(M.templeWoodLight, x, floor + 0.11, z, gallery * 2, 0.22, gallery * 2);

    for (let face = 0; face < 4; face++) {
      const yaw = face * Math.PI / 2;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const frame = (mat, u, v, depth, width, height, thickness) =>
        box(mat, x + u * cos + depth * sin, floor + v, z + depth * cos - u * sin,
          width, height, thickness, yaw);

      // Three recessed bays, timber lintels and latticed shutters.
      const bay = wall * 2 / 3;
      for (const column of [-1.5, -0.5, 0.5, 1.5]) {
        frame(M.templeWoodLight, column * bay, roomH / 2, wall, 0.23 * scale, roomH, 0.28 * scale);
      }
      for (const railY of [0.29, roomH * 0.72]) {
        frame(M.toriiRed, 0, railY, wall + 0.035, wall * 2, 0.14 * scale, 0.20 * scale);
      }
      for (const bayIndex of [-1, 0, 1]) {
        const u = bayIndex * bay;
        const isDoor = tier === 0 && bayIndex === 0;
        frame(isDoor ? M.templeWoodLight : M.shojiPaper, u, roomH * 0.49, wall + 0.025,
          bay * 0.73, roomH * (isDoor ? 0.56 : 0.38), 0.09 * scale);
        for (const slat of [-0.28, -0.14, 0, 0.14, 0.28]) {
          frame(M.templeWood, u + slat * bay, roomH * 0.49, wall + 0.09,
            0.095 * scale, roomH * (isDoor ? 0.56 : 0.38), 0.08 * scale);
        }
        frame(M.templeWoodLight, u, roomH * 0.50, wall + 0.11, bay * 0.75, 0.11 * scale, 0.12 * scale);
      }

      // Stepped bracket sets reach out from the columns into the soffit.
      for (const u of [-wall, -wall / 3, wall / 3, wall]) {
        for (let step = 0; step < 3; step++) {
          const reach = (0.32 + step * 0.40) * scale;
          frame(step === 1 ? M.templeWoodLight : M.toriiRed,
            u, roomH - (0.74 - step * 0.23) * scale, wall + reach / 2,
            (0.31 + step * 0.16) * scale, 0.24 * scale, reach + 0.2 * scale);
        }
      }
      for (let rafter = -5; rafter <= 5; rafter++) {
        frame(M.templeWoodLight, rafter * wall / 5.5, roomH - 0.16 * scale, (wall + eave) / 2,
          0.11 * scale, 0.12 * scale, eave - wall - 0.14 * scale);
      }

      // Open balustrade above the plinth, with gaps between the uprights.
      for (const railY of [0.34, 0.92]) {
        frame(M.toriiRed, 0, railY * scale, gallery, gallery * 2, 0.11 * scale, 0.14 * scale);
      }
      for (let upright = -4; upright <= 4; upright++) {
        frame(M.toriiRed, upright * gallery / 4, 0.52 * scale, gallery,
          0.10 * scale, 0.79 * scale, 0.10 * scale);
      }
    }

    // Roofs have a curved underside. The structural core and plinth carry
    // collision, so the ornamental eaves need no enclosing collision box.
    const roof = new THREE.Mesh(makePagodaRoof(eave, rise, scale, crown), [tile, soffit]);
    roof.name = 'Pagoda roof ' + (tier + 1);
    roof.position.set(x, roofY, z);
    roof.castShadow = roof.receiveShadow = true;
    scenery.add(roof);

    // Fūtaku hang underneath the tips.
    const corner = eave + 0.13 * scale;
    for (const dx of [-corner, corner]) {
      for (const dz of [-corner, corner]) {
        cylinder(M.brassBell, x + dx, roofY + 0.22 * scale, z + dz, 0.028 * scale, 0.24 * scale);
        emit(G.taperCyl, M.brassBell, x + dx, roofY + 0.02 * scale, z + dz,
          0.23 * scale, 0.23 * scale, 0.23 * scale);
      }
    }

    summit = roofY + rise;
    floor = roofY + rise * 0.71;
  }

  // Bronze sōrin with a base over the roof opening and nine open rings.
  box(M.shingleDark, x, summit + 0.05, z, 1.0, 0.19, 1.0);
  cylinder(M.brassBell, x, summit + 0.51, z, 0.40, 0.82);
  cylinder(M.brassBell, x, summit + 2.50, z, 0.095, 4.65);
  for (let r = 0; r < 9; r++) {
    const diameter = 1.24 - r * 0.065;
    emit(G.ring, M.brassBell, x, summit + 1.05 + r * 0.37, z,
      diameter, diameter, 0.70, Math.PI / 2);
  }
  emit(G.smoothSphere, M.brassBell, x, summit + 4.86, z, 0.48, 0.62, 0.48);
  emit(G.cone, M.goldGiboshi, x, summit + 5.21, z, 0.27, 0.46, 0.27);
}

// ---------------------------------------------------------------------------
// 7. Zen Rock Garden (枯山水 Karesansui)
// ---------------------------------------------------------------------------
function buildZenGarden(x, y, z, width = 24, depth = 18) {
  // Low dark cedar frame — visual coping only. A kit prop here is a 22 m
  // wall: resolveWalls has no "standing above" test, so the lawn around the
  // bed would shove you back (same trap as the pond bed).
  box(M.templeWood, x, y + 0.2, z - depth / 2, width + 0.4, 0.4, 0.4, 0, 0, 0, false);
  box(M.templeWood, x, y + 0.2, z + depth / 2, width + 0.4, 0.4, 0.4, 0, 0, 0, false);
  box(M.templeWood, x - width / 2, y + 0.2, z, 0.4, 0.4, depth + 0.4, 0, 0, 0, false);
  box(M.templeWood, x + width / 2, y + 0.2, z, 0.4, 0.4, depth + 0.4, 0, 0, 0, false);

  // Raked white sand bed — walkable park floor, not a prop wall.
  box(M.zenGravel, x, y + 0.1, z, width - 0.4, 0.2, depth - 0.4, 0, 0, 0, false);

  // Traditional stone arrangements with moss bases
  const rockPlacements = [
    { dx: -4, dz: -2, sx: 2.2, sy: 2.8, sz: 1.8, ry: 0.4 },
    { dx: -2.2, dz: -1.2, sx: 1.4, sy: 1.6, sz: 1.2, ry: -0.6 },
    { dx: -5.4, dz: -2.8, sx: 1.2, sy: 1.3, sz: 1.1, ry: 0.8 },
    { dx: 5, dz: 3, sx: 2.6, sy: 1.9, sz: 2.2, ry: 1.1 },
    { dx: 6.8, dz: 4.2, sx: 1.5, sy: 1.2, sz: 1.3, ry: -0.3 },
  ];

  for (const rp of rockPlacements) {
    cylinder(M.mossGrass, x + rp.dx, y + 0.15, z + rp.dz, (rp.sx + rp.sz) * 0.7, 0.15, 0, 0, 0, true);
    box(M.stoneLantern, x + rp.dx, y + rp.sy / 2 + 0.1, z + rp.dz, rp.sx, rp.sy, rp.sz, rp.ry, 0.1, 0, true);
  }

  // Wooden viewing platform with cedar bench (walkable)
  box(M.templeWood, x, y + 0.45, z + depth / 2 + 1.8, 8.0, 0.3, 3.2, 0, 0, 0, false);
  box(M.templeWoodLight, x, y + 0.85, z + depth / 2 + 2.2, 5.0, 0.5, 0.7, 0, 0, 0, true);

  furnitureInteractions.push({
    type: 'sit',
    label: "S'asseoir et contempler le jardin zen  (E)",
    x, y: y + 1.1, z: z + depth / 2 + 2.2,
    centerX: x, centerZ: z + depth / 2 + 2.2,
    approachY: y + 0.5,
    yaw: Math.PI,
    halfWidth: 1.8, halfDepth: 0.6,
    triggerDistance: 0.6,
    occupied: false,
  });
}

// ---------------------------------------------------------------------------
// 8. Ema Prayer Votive Plaque Rack (絵馬掛け)
// ---------------------------------------------------------------------------
function buildEmaRack(x, y, z, ry = 0) {
  // Timber frame with gabled roof
  box(M.templeWood, x - 2.0, y + 1.5, z, 0.22, 3.0, 0.22, ry, 0, 0, true);
  box(M.templeWood, x + 2.0, y + 1.5, z, 0.22, 3.0, 0.22, ry, 0, 0, true);
  box(M.templeWood, x, y + 2.9, z, 4.4, 0.22, 0.22, ry, 0, 0, true);
  box(M.shingleDark, x, y + 3.2, z, 4.8, 0.25, 1.2, ry, 0, 0, true);

  // Horizontal rails & hanging Ema wooden plaques
  for (let r = 0; r < 4; r++) {
    const rY = y + 0.8 + r * 0.55;
    box(M.templeWood, x, rY, z, 4.0, 0.06, 0.06, ry, 0, 0, true);
    for (let e = -1.6; e <= 1.6; e += 0.45) {
      box(M.templeWoodLight, x + e, rY - 0.16, z + 0.04, 0.24, 0.18, 0.02, ry, 0, (Math.random() - 0.5) * 0.15, true);
    }
  }
}

// ---------------------------------------------------------------------------
// 9. Flora: Sakura, Japanese Pines, Maples & Bamboo
// ---------------------------------------------------------------------------
function growSakuraSprigs(mats, from, to, scale, seed, count) {
  const rnd = mulberry32(seed);
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const axis = end.clone().sub(start).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const across = new THREE.Vector3().crossVectors(axis,
    Math.abs(axis.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : up).normalize();
  const around = new THREE.Vector3().crossVectors(axis, across);
  const direction = new THREE.Vector3();
  const center = new THREE.Vector3();
  const twist = new THREE.Quaternion();

  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + (rnd() - 0.5) * 0.7;
    direction.copy(axis).multiplyScalar(0.38 + rnd() * 0.65)
      .addScaledVector(across, Math.cos(angle))
      .addScaledVector(around, Math.sin(angle))
      .addScaledVector(up, 0.25).normalize();
    const length = scale * (0.78 + rnd() * 1.03);
    const orientation = new THREE.Quaternion().setFromUnitVectors(up, direction)
      .multiply(twist.setFromAxisAngle(up, rnd() * Math.PI * 2));
    // The painted stem starts at y=240 in the 256px sheet. Align that
    // point with the bough, then fan the sprigs towards the light.
    center.lerpVectors(start, end, 0.2 + rnd() * 0.8).addScaledVector(direction, length * 112 / 256);
    foliageCards.push({
      mat: mats[Math.floor(rnd() * mats.length)], x: center.x, y: center.y, z: center.z,
      sx: length * (0.69 + rnd() * 0.24), sy: length, orientation,
    });
  }
}

function buildSakuraTree(x, y, z, scale = 1, isWhite = false) {
  const S = scale;
  const mat = isWhite ? M.sakuraBlossomWhite : M.sakuraBlossom;
  const bMat = M.treeTrunk;

  // Root flares anchoring trunk into the ground
  treeRootFlairs(bMat, x, y, z, S, 5);

  // Main Trunk (multi-segment continuous curved trunk tapering upwards)
  const p0 = [x, y, z];
  const p1 = [x + 0.08 * S, y + 1.2 * S, z - 0.05 * S];
  const p2 = [x - 0.06 * S, y + 2.4 * S, z + 0.07 * S];
  const p3 = [x + 0.03 * S, y + 3.5 * S, z + 0.02 * S];

  branch(bMat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.44 * S, 0.36 * S);
  branch(bMat, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.36 * S, 0.29 * S);
  branch(bMat, p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.29 * S, 0.23 * S);

  // Major Boughs & Sub-branches
  // 1. East/North-East Bough (Sweeping outwards and upwards)
  const b1_1 = [x + 1.2 * S, y + 4.3 * S, z - 0.9 * S];
  const b1_2 = [x + 2.3 * S, y + 4.9 * S, z - 1.6 * S];
  const b1_3 = [x + 1.5 * S, y + 5.5 * S, z - 0.4 * S];
  const b1_4 = [x + 2.8 * S, y + 5.2 * S, z - 2.2 * S];
  branch(bMat, p3[0], p3[1], p3[2], b1_1[0], b1_1[1], b1_1[2], 0.22 * S, 0.16 * S);
  branch(bMat, b1_1[0], b1_1[1], b1_1[2], b1_2[0], b1_2[1], b1_2[2], 0.16 * S, 0.11 * S);
  branch(bMat, b1_1[0], b1_1[1], b1_1[2], b1_3[0], b1_3[1], b1_3[2], 0.14 * S, 0.09 * S);
  branch(bMat, b1_2[0], b1_2[1], b1_2[2], b1_4[0], b1_4[1], b1_4[2], 0.10 * S, 0.06 * S);

  // 2. West/South-West Bough (Sweeping low and wide)
  const b2_1 = [x - 1.3 * S, y + 4.1 * S, z + 0.9 * S];
  const b2_2 = [x - 2.4 * S, y + 4.6 * S, z + 1.5 * S];
  const b2_3 = [x - 1.7 * S, y + 5.2 * S, z + 0.2 * S];
  const b2_4 = [x - 3.0 * S, y + 4.8 * S, z + 1.9 * S];
  branch(bMat, p3[0], p3[1], p3[2], b2_1[0], b2_1[1], b2_1[2], 0.22 * S, 0.16 * S);
  branch(bMat, b2_1[0], b2_1[1], b2_1[2], b2_2[0], b2_2[1], b2_2[2], 0.16 * S, 0.11 * S);
  branch(bMat, b2_1[0], b2_1[1], b2_1[2], b2_3[0], b2_3[1], b2_3[2], 0.14 * S, 0.09 * S);
  branch(bMat, b2_2[0], b2_2[1], b2_2[2], b2_4[0], b2_4[1], b2_4[2], 0.10 * S, 0.06 * S);

  // 3. South-East Bough (Spreading sideways)
  const b3_1 = [x + 1.0 * S, y + 4.2 * S, z + 1.2 * S];
  const b3_2 = [x + 1.9 * S, y + 4.7 * S, z + 2.0 * S];
  const b3_3 = [x + 2.4 * S, y + 5.0 * S, z + 2.6 * S];
  branch(bMat, p3[0], p3[1], p3[2], b3_1[0], b3_1[1], b3_1[2], 0.19 * S, 0.14 * S);
  branch(bMat, b3_1[0], b3_1[1], b3_1[2], b3_2[0], b3_2[1], b3_2[2], 0.14 * S, 0.09 * S);
  branch(bMat, b3_2[0], b3_2[1], b3_2[2], b3_3[0], b3_3[1], b3_3[2], 0.09 * S, 0.06 * S);

  // 4. North-West Bough (Upper reach)
  const b4_1 = [x - 0.9 * S, y + 4.6 * S, z - 1.1 * S];
  const b4_2 = [x - 1.6 * S, y + 5.4 * S, z - 1.7 * S];
  const b4_3 = [x - 2.1 * S, y + 5.8 * S, z - 2.2 * S];
  branch(bMat, p3[0], p3[1], p3[2], b4_1[0], b4_1[1], b4_1[2], 0.18 * S, 0.13 * S);
  branch(bMat, b4_1[0], b4_1[1], b4_1[2], b4_2[0], b4_2[1], b4_2[2], 0.13 * S, 0.08 * S);
  branch(bMat, b4_2[0], b4_2[1], b4_2[2], b4_3[0], b4_3[1], b4_3[2], 0.08 * S, 0.05 * S);

  // 5. Central Crown Apex
  const b5_1 = [x + 0.1 * S, y + 4.8 * S, z + 0.1 * S];
  const b5_2 = [x - 0.2 * S, y + 5.8 * S, z + 0.3 * S];
  const b5_3 = [x + 0.2 * S, y + 6.6 * S, z - 0.1 * S];
  branch(bMat, p3[0], p3[1], p3[2], b5_1[0], b5_1[1], b5_1[2], 0.19 * S, 0.14 * S);
  branch(bMat, b5_1[0], b5_1[1], b5_1[2], b5_2[0], b5_2[1], b5_2[2], 0.14 * S, 0.09 * S);
  branch(bMat, b5_2[0], b5_2[1], b5_2[2], b5_3[0], b5_3[1], b5_3[2], 0.09 * S, 0.05 * S);

  // The crown follows the boughs, leaving pockets of sky between them.
  const sprigBoughs = [
    [b1_1, b1_2, 34], [b1_1, b1_3, 37], [b1_2, b1_4, 37],
    [b2_1, b2_2, 33], [b2_1, b2_3, 39], [b2_2, b2_4, 37],
    [b3_1, b3_2, 27], [b3_2, b3_3, 39],
    [b4_1, b4_2, 29], [b4_2, b4_3, 41],
    [b5_1, b5_2, 47], [b5_2, b5_3, 38],
  ];
  sprigBoughs.forEach(([from, to, count], i) => {
    growSakuraSprigs(mat, from, to, S, seedAt(x, z, i + 1), count);
  });
}

function buildJapanesePine(x, y, z, scale = 1) {
  const S = scale;
  const bMat = M.treeTrunk;

  // Root flares
  treeRootFlairs(bMat, x, y, z, S, 4);

  // Windswept, sinuous trunk
  const p0 = [x, y, z];
  const p1 = [x + 0.25 * S, y + 1.2 * S, z + 0.15 * S];
  const p2 = [x + 0.55 * S, y + 2.4 * S, z + 0.35 * S];
  const p3 = [x + 0.35 * S, y + 3.5 * S, z + 0.20 * S];
  const p4 = [x - 0.10 * S, y + 4.4 * S, z - 0.10 * S];

  branch(bMat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.45 * S, 0.38 * S);
  branch(bMat, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.38 * S, 0.31 * S);
  branch(bMat, p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.31 * S, 0.24 * S);
  branch(bMat, p3[0], p3[1], p3[2], p4[0], p4[1], p4[2], 0.24 * S, 0.17 * S);

  // Lateral boughs supporting horizontal cloud pads (Niwaki style)
  // Low right bough
  const r1 = [x + 1.4 * S, y + 2.8 * S, z + 0.7 * S];
  const r2 = [x + 2.2 * S, y + 3.0 * S, z + 1.0 * S];
  branch(bMat, p2[0], p2[1], p2[2], r1[0], r1[1], r1[2], 0.20 * S, 0.13 * S);
  branch(bMat, r1[0], r1[1], r1[2], r2[0], r2[1], r2[2], 0.13 * S, 0.08 * S);

  // Mid left bough
  const l1 = [x - 0.9 * S, y + 3.7 * S, z - 0.3 * S];
  const l2 = [x - 1.8 * S, y + 3.8 * S, z - 0.6 * S];
  branch(bMat, p3[0], p3[1], p3[2], l1[0], l1[1], l1[2], 0.19 * S, 0.12 * S);
  branch(bMat, l1[0], l1[1], l1[2], l2[0], l2[1], l2[2], 0.12 * S, 0.07 * S);

  // Upper right bough
  const u1 = [x + 1.2 * S, y + 4.3 * S, z + 0.8 * S];
  const u2 = [x + 1.9 * S, y + 4.5 * S, z + 1.1 * S];
  branch(bMat, p4[0], p4[1], p4[2], u1[0], u1[1], u1[2], 0.16 * S, 0.10 * S);
  branch(bMat, u1[0], u1[1], u1[2], u2[0], u2[1], u2[2], 0.10 * S, 0.06 * S);

  // Apex bough
  const t1 = [x - 0.3 * S, y + 5.1 * S, z - 0.1 * S];
  branch(bMat, p4[0], p4[1], p4[2], t1[0], t1[1], t1[2], 0.15 * S, 0.08 * S);

  // Horizontal niwaki pine needle pads
  const pads = [
    { dx: 2.2, dy: 3.1, dz: 1.0, sx: 3.6, sy: 0.9, sz: 3.0 },
    { dx: -1.8, dy: 3.9, dz: -0.6, sx: 3.8, sy: 0.95, sz: 3.2 },
    { dx: 1.9, dy: 4.6, dz: 1.1, sx: 3.4, sy: 0.85, sz: 2.8 },
    { dx: -0.3, dy: 5.3, dz: -0.1, sx: 3.0, sy: 0.9, sz: 2.8 },
  ];
  pads.forEach((p, i) => {
    puffFoliage(M.pineFoliage, x + p.dx * S, y + p.dy * S, z + p.dz * S,
      p.sx * S * 0.5, p.sy * S * 0.5, p.sz * S * 0.5,
      { seed: seedAt(x, z, i + 20), count: 46, flatten: 0.72, cardScale: 0.38, pair: false });
  });
}

function buildMomijiMaple(x, y, z, scale = 1) {
  const S = scale;
  const bMat = M.treeTrunk;

  // Root flares
  treeRootFlairs(bMat, x, y, z, S, 4);

  // Delicate curving trunk with graceful arching stems
  const p0 = [x, y, z];
  const p1 = [x + 0.12 * S, y + 1.1 * S, z - 0.08 * S];
  const p2 = [x - 0.05 * S, y + 2.2 * S, z + 0.06 * S];
  const p3 = [x + 0.08 * S, y + 3.1 * S, z - 0.02 * S];

  branch(bMat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.32 * S, 0.25 * S);
  branch(bMat, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.25 * S, 0.20 * S);
  branch(bMat, p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.20 * S, 0.15 * S);

  // Arching branches
  // Branch A
  const a1 = [x - 1.2 * S, y + 3.3 * S, z + 0.7 * S];
  const a2 = [x - 2.0 * S, y + 3.6 * S, z + 1.1 * S];
  branch(bMat, p2[0], p2[1], p2[2], a1[0], a1[1], a1[2], 0.16 * S, 0.10 * S);
  branch(bMat, a1[0], a1[1], a1[2], a2[0], a2[1], a2[2], 0.10 * S, 0.06 * S);

  // Branch B
  const b1 = [x + 1.3 * S, y + 3.5 * S, z - 0.8 * S];
  const b2 = [x + 2.1 * S, y + 3.8 * S, z - 1.2 * S];
  branch(bMat, p3[0], p3[1], p3[2], b1[0], b1[1], b1[2], 0.15 * S, 0.09 * S);
  branch(bMat, b1[0], b1[1], b1[2], b2[0], b2[1], b2[2], 0.09 * S, 0.05 * S);

  // Branch C (Crown)
  const c1 = [x - 0.2 * S, y + 4.1 * S, z + 0.1 * S];
  const c2 = [x + 0.1 * S, y + 4.7 * S, z - 0.1 * S];
  branch(bMat, p3[0], p3[1], p3[2], c1[0], c1[1], c1[2], 0.14 * S, 0.08 * S);
  branch(bMat, c1[0], c1[1], c1[2], c2[0], c2[1], c2[2], 0.08 * S, 0.05 * S);

  // Vibrant foliage clouds
  const clusters = [
    { dx: 0, dy: 4.2, dz: 0, sx: 3.8, sy: 2.4, sz: 3.8, count: 48, cardScale: 0.36 },
    { dx: -1.7, dy: 3.6, dz: 0.9, sx: 3.2, sy: 2.0, sz: 3.2, count: 42, cardScale: 0.38 },
    { dx: 1.8, dy: 3.8, dz: -1.0, sx: 3.4, sy: 2.1, sz: 3.4, count: 43, cardScale: 0.37 },
    { dx: 0.1, dy: 4.8, dz: -0.1, sx: 3.0, sy: 1.9, sz: 3.0, count: 38, cardScale: 0.39 },
  ];
  clusters.forEach((c, i) => {
    puffFoliage(M.momijiRed, x + c.dx * S, y + c.dy * S, z + c.dz * S,
      c.sx * S * 0.5, c.sy * S * 0.5, c.sz * S * 0.5,
      { seed: seedAt(x, z, i + 40), count: c.count, cardScale: c.cardScale, pair: false });
  });
}

function buildBambooGrove(centerX, centerY, centerZ, count = 25, radius = 6) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const r = Math.sqrt(Math.random()) * radius;
    const bx = centerX + Math.cos(angle) * r;
    const bz = centerZ + Math.sin(angle) * r;
    const bh = 8.0 + Math.random() * 4.5;
    const tilt = (Math.random() - 0.5) * 0.06;

    cylinder(M.bambooGreen, bx, centerY + bh / 2, bz, 0.08, bh, 0, tilt, tilt, true);
    const leafSeed = seedAt(bx, bz, 70);
    const lr = mulberry32(leafSeed);
    for (let k = 0; k < 6; k++) {
      const yaw = (k / 6) * Math.PI * 2 + lr() * 0.4;
      const tx = bx + Math.cos(yaw) * 0.35;
      const ty = centerY + bh - 0.12 - lr() * 0.35;
      const tz = bz + Math.sin(yaw) * 0.35;

      branch(M.bambooGreen, bx, centerY + bh - 0.08, bz, tx, ty + 0.04, tz, 0.014, 0.007, false);

      const leafMat = Array.isArray(M.bambooLeaf) ? M.bambooLeaf[k % M.bambooLeaf.length] : M.bambooLeaf;
      foliageCards.push({
        mat: leafMat,
        x: tx,
        y: ty,
        z: tz,
        sx: 0.60 + lr() * 0.25,
        sy: 1.15 + lr() * 0.35,
        rx: 0.85 + lr() * 0.35,
        ry: yaw,
        rz: (lr() - 0.5) * 0.25,
      });
    }
  }
}

// Potted Dwarf Celestial Bamboo Arrangement (竹) for plaza urns
function buildCelestialPlanterBamboo(px, py, pz, seed = 1) {
  const rnd = mulberry32(seed >>> 0);
  const pickMat = arr => Array.isArray(arr) ? arr[(rnd() * arr.length) | 0] : arr;

  // 1. Lush soil & moss bed inside the golden urn
  cylinder(M.pondBed, px, py - 0.02, pz, 1.12, 0.06, 0, 0, 0, false);
  cylinder(M.mossGrass, px, py, pz, 1.08, 0.03, 0, 0, 0, false);

  // Decorative river stones in the moss bed
  const stoneCount = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < stoneCount; i++) {
    const sang = (i / stoneCount) * Math.PI * 2 + rnd() * 0.8;
    const srad = 0.42 + rnd() * 0.38;
    const sx = px + Math.cos(sang) * srad;
    const sz = pz + Math.sin(sang) * srad;
    const sSize = 0.14 + rnd() * 0.08;
    emit(G.sphere, M.stoneLantern, sx, py + sSize * 0.35, sz,
      sSize * (1 + rnd() * 0.3), sSize * 0.7, sSize * (1 + rnd() * 0.3),
      rnd() * 0.4, rnd() * Math.PI, 0, false);
  }

  // 2. Clump of 5 graceful bamboo culms of staggered heights & organic curvature
  const culmConfigs = [
    { ox: 0.02, oz: -0.04, h: 3.2, r: 0.055, nodes: 7, tilt: 0.03, tiltDir: 0.6 },
    { ox: 0.22, oz: 0.16,  h: 2.7, r: 0.048, nodes: 6, tilt: 0.05, tiltDir: 1.9 },
    { ox: -0.24, oz: 0.14, h: 2.3, r: 0.044, nodes: 5, tilt: 0.06, tiltDir: 3.5 },
    { ox: -0.12, oz: -0.26, h: 1.9, r: 0.038, nodes: 5, tilt: 0.07, tiltDir: 4.8 },
    { ox: 0.26, oz: -0.16, h: 1.4, r: 0.032, nodes: 4, tilt: 0.06, tiltDir: 5.7 },
  ];

  for (let c = 0; c < culmConfigs.length; c++) {
    const cfg = culmConfigs[c];
    const nodeCount = cfg.nodes;
    const segH = cfg.h / nodeCount;
    let currX = px + cfg.ox + (rnd() - 0.5) * 0.04;
    let currY = py;
    let currZ = pz + cfg.oz + (rnd() - 0.5) * 0.04;
    let currR = cfg.r;

    const tDir = cfg.tiltDir + (rnd() - 0.5) * 0.3;
    const tAngle = cfg.tilt;

    for (let s = 0; s < nodeCount; s++) {
      const nextR = Math.max(0.018, currR * 0.94);
      const leanStep = Math.sin((s / nodeCount) * Math.PI * 0.8) * tAngle * segH;
      const nextX = currX + Math.cos(tDir) * (0.02 + leanStep);
      const nextZ = currZ + Math.sin(tDir) * (0.02 + leanStep);
      const nextY = currY + segH;

      // Culm segment
      branch(M.bambooGreen, currX, currY, currZ, nextX, nextY, nextZ, currR, nextR, true);

      // Node ring accent at the joint
      cylinder(M.bambooGreen, nextX, nextY, nextZ, nextR * 1.32, 0.022, 0, 0, 0, false);
      cylinder(M.palaceGold, nextX, nextY, nextZ, nextR * 1.18, 0.008, 0, 0, 0, false);

      // Lateral branches emerge from upper nodes
      if (s >= 2) {
        const branchCount = (s === nodeCount - 1) ? 3 : (2 + (rnd() > 0.5 ? 1 : 0));
        for (let b = 0; b < branchCount; b++) {
          const bAngle = tDir + s * 1.8 + b * ((Math.PI * 2) / branchCount) + (rnd() - 0.5) * 0.35;
          const bLen = 0.35 + (1 - s / nodeCount) * 0.30 + rnd() * 0.12;

          const midX = nextX + Math.cos(bAngle) * bLen * 0.52;
          const midY = nextY + 0.14 + rnd() * 0.05;
          const midZ = nextZ + Math.sin(bAngle) * bLen * 0.52;

          const tipX = nextX + Math.cos(bAngle) * bLen;
          const tipY = nextY + 0.08 - rnd() * 0.06;
          const tipZ = nextZ + Math.sin(bAngle) * bLen;

          branch(M.bambooGreen, nextX, nextY, nextZ, midX, midY, midZ, 0.016, 0.011, false);
          branch(M.bambooGreen, midX, midY, midZ, tipX, tipY, tipZ, 0.011, 0.006, false);

          const leafMat = pickMat(M.bambooLeaf);
          const cScale = 0.55 + rnd() * 0.15;
          const yaw = bAngle + (rnd() - 0.5) * 0.3;
          const pitch = 0.65 + rnd() * 0.25;
          const roll = (rnd() - 0.5) * 0.3;

          foliageCards.push({
            mat: leafMat,
            x: tipX,
            y: tipY,
            z: tipZ,
            sx: cScale * (rnd() < 0.5 ? 0.75 : -0.75),
            sy: cScale * 1.15,
            rx: pitch,
            ry: yaw,
            rz: roll,
          });

          foliageCards.push({
            mat: pickMat(M.bambooLeaf),
            x: tipX + Math.cos(bAngle + 0.4) * 0.05,
            y: tipY - 0.03,
            z: tipZ + Math.sin(bAngle + 0.4) * 0.05,
            sx: cScale * 0.65,
            sy: cScale * 1.0,
            rx: pitch + 0.18,
            ry: yaw + Math.PI * 0.42,
            rz: roll - 0.15,
          });
        }
      }

      // Culm apex crown
      if (s === nodeCount - 1) {
        for (let k = 0; k < 3; k++) {
          const kAngle = (k / 3) * Math.PI * 2 + rnd() * 0.4;
          const kLen = 0.28 + rnd() * 0.10;
          const kTipX = nextX + Math.cos(kAngle) * kLen;
          const kTipY = nextY + 0.12 - rnd() * 0.04;
          const kTipZ = nextZ + Math.sin(kAngle) * kLen;

          branch(M.bambooGreen, nextX, nextY, nextZ, kTipX, kTipY, kTipZ, 0.010, 0.005, false);

          const cScale = 0.52 + rnd() * 0.12;
          foliageCards.push({
            mat: pickMat(M.bambooLeaf),
            x: kTipX,
            y: kTipY,
            z: kTipZ,
            sx: cScale * 0.7,
            sy: cScale * 1.1,
            rx: 0.7 + rnd() * 0.2,
            ry: kAngle,
            rz: (rnd() - 0.5) * 0.2,
          });
        }
      }

      currX = nextX;
      currY = nextY;
      currZ = nextZ;
      currR = nextR;
    }
  }
}

// Potted Dwarf Celestial Sakura Bonsai (桜盆栽) for plaza urns
function buildCelestialPlanterSakura(px, py, pz, seed = 1) {
  const rnd = mulberry32(seed >>> 0);
  const S = 0.48;

  cylinder(M.pondBed, px, py - 0.02, pz, 1.12, 0.06, 0, 0, 0, false);
  cylinder(M.mossGrass, px, py, pz, 1.08, 0.03, 0, 0, 0, false);

  treeRootFlairs(M.treeTrunk, px, py, pz, S * 1.2, 4);

  const p0 = [px, py, pz];
  const p1 = [px + 0.08 * S, py + 1.1 * S, pz - 0.06 * S];
  const p2 = [px - 0.12 * S, py + 2.2 * S, pz + 0.08 * S];
  const p3 = [px + 0.06 * S, py + 3.2 * S, pz + 0.02 * S];

  branch(M.treeTrunk, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.28 * S, 0.22 * S);
  branch(M.treeTrunk, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.22 * S, 0.17 * S);
  branch(M.treeTrunk, p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], 0.17 * S, 0.13 * S);

  const boughs = [
    { dx: 1.4 * S, dy: 3.8 * S, dz: -0.9 * S, tipDx: 2.2 * S, tipDy: 4.2 * S, tipDz: -1.3 * S },
    { dx: -1.3 * S, dy: 3.7 * S, dz: 1.0 * S,  tipDx: -2.1 * S, tipDy: 4.0 * S, tipDz: 1.5 * S },
    { dx: 1.1 * S, dy: 3.9 * S, dz: 1.2 * S,  tipDx: 1.7 * S, tipDy: 4.3 * S, tipDz: 1.8 * S },
    { dx: -0.9 * S, dy: 4.1 * S, dz: -1.0 * S, tipDx: -1.5 * S, tipDy: 4.6 * S, tipDz: -1.4 * S },
  ];

  const apex = [px + 0.05 * S, py + 4.2 * S, pz + 0.05 * S];
  branch(M.treeTrunk, p3[0], p3[1], p3[2], apex[0], apex[1], apex[2], 0.13 * S, 0.08 * S);

  boughs.forEach((b, i) => {
    const midX = px + b.dx, midY = py + b.dy, midZ = pz + b.dz;
    const tipX = px + b.tipDx, tipY = py + b.tipDy, tipZ = pz + b.tipDz;
    branch(M.treeTrunk, p3[0], p3[1], p3[2], midX, midY, midZ, 0.14 * S, 0.09 * S);
    branch(M.treeTrunk, midX, midY, midZ, tipX, tipY, tipZ, 0.09 * S, 0.05 * S);

    growSakuraSprigs(M.sakuraBlossom, [midX, midY, midZ], [tipX, tipY, tipZ],
      S, seed + i * 13, 30);
  });

  growSakuraSprigs(M.sakuraBlossom, p3, apex, S, seed + 99, 34);
}

// ---------------------------------------------------------------------------
// 10. Celestial Tower & Cloud Sanctuary (Tour Céleste & Palais Blanc des Nuages)
// ---------------------------------------------------------------------------
function buildSkyClouds(centerX, centerZ, {
  altitude = 180, count = 22, radius = 52,
  plazaRadius = 26, floorY = 180.2,
} = {}) {
  // Cloud fluff is a 70% white transparent sphere with depthWrite off. Any
  // puff that overlaps the plaza disc sits between the camera and the
  // checkerboard and reads as a milk veil on the tiles (the ring used to
  // start at r≈27 with 13 m radii, so the inner lobes crossed the whole
  // terrace and poked ~0.9 m above the walking surface).
  const FLOOR_CLEAR = 0.55;
  const EDGE_CLEAR = 1.4;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (Math.sin(i * 3.7) * 0.35);
    const r = radius * (0.90 + (i % 4) * 0.12);
    const cx = centerX + Math.cos(angle) * r;
    const cz = centerZ + Math.sin(angle) * r;
    const cy = altitude - 10 + (Math.sin(i * 2.1) * 4);

    for (let p = 0; p < 4; p++) {
      let px = cx + Math.cos(p * 1.5) * 5.5;
      let pz = cz + Math.sin(p * 1.5) * 5.5;
      let py = cy + (p % 2) * 1.8;
      const sx = 16 + (p % 3) * 5;
      const sy = 4.5 + (p % 2) * 2;
      const sz = 14 + ((p + 1) % 3) * 5;
      const reach = Math.max(sx, sz) * 0.5;
      const dist = Math.hypot(px - centerX, pz - centerZ);
      const minDist = plazaRadius + reach + EDGE_CLEAR;
      if (dist > 0.001 && dist < minDist) {
        const s = minDist / dist;
        px = centerX + (px - centerX) * s;
        pz = centerZ + (pz - centerZ) * s;
      }
      const hy = sy * 0.5;
      const maxTop = floorY - FLOOR_CLEAR;
      if (py + hy > maxTop) py = maxTop - hy;
      emit(G.sphere, M.cloudFluff, px, py, pz, sx, sy, sz, 0, p * 0.6, 0, false);
    }
  }
}

// The palace chandelier's real PointLight, kept out here so the day/night
// switch can reach it. Declared before the builder runs: a `let` further down
// the module would still be in its temporal dead zone when it is assigned.
let palaceChandelierLight = null;
let palaceTableLight = null;
let hermitLight = null;
let fountainWaterMaps = [];
let earthGlobeSpin = null;
let earthGlobeMat = null;
// Dimmed clone of M.chandelierGlow for the globe room's overhead lanterns —
// full brightness that close above a real Earth texture just blows it out
// to white, so this wing gets its own, softer copy (kept in sync with day/
// night in setShintoTime instead of always matching the shared material).
let globeRoomGlow = null;
// Real PointLight for the west-wing cupola. Replaces the night-pool emitter
// that sat inside the chandelier glass at intensity 17 and crushed the globe
// to a black silhouette. Always on: the wing is walled, so the sun never
// reaches the NASA texture either.
let globeRoomLight = null;
let incenseSmokeMesh = null;
const incenseSmokeData = [];
const INCENSE_SMOKE_COUNT = 40;
const _incenseDummy = new THREE.Object3D();

function makeIncenseSmokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 40, 2, 32, 28, 30);
  grad.addColorStop(0, 'rgba(255, 250, 240, 0.55)');
  grad.addColorStop(0.35, 'rgba(210, 200, 188, 0.28)');
  grad.addColorStop(1, 'rgba(180, 170, 160, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildIncenseSmoke(ox, oy, oz) {
  const geo = new THREE.PlaneGeometry(1, 1.4);
  const mat = new THREE.MeshBasicMaterial({
    map: makeIncenseSmokeTexture(),
    color: 0xe8e0d4,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  incenseSmokeMesh = new THREE.InstancedMesh(geo, mat, INCENSE_SMOKE_COUNT);
  incenseSmokeMesh.frustumCulled = false;
  incenseSmokeData.length = 0;
  const m = new THREE.Matrix4();
  for (let i = 0; i < INCENSE_SMOKE_COUNT; i++) {
    const age = Math.random();
    incenseSmokeData.push({
      ox, oy, oz,
      age,
      life: 2.4 + Math.random() * 2.2,
      driftX: (Math.random() - 0.5) * 0.12,
      driftZ: (Math.random() - 0.5) * 0.12,
      spin: (Math.random() - 0.5) * 0.6,
      phase: Math.random() * Math.PI * 2,
    });
    m.makeScale(0.01, 0.01, 0.01);
    m.setPosition(ox, oy, oz);
    incenseSmokeMesh.setMatrixAt(i, m);
  }
  incenseSmokeMesh.instanceMatrix.needsUpdate = true;
  scenery.add(incenseSmokeMesh);
}

function tickIncenseSmoke(dt, t) {
  if (!incenseSmokeMesh) return;
  const cam = camera.position;
  for (let i = 0; i < INCENSE_SMOKE_COUNT; i++) {
    const s = incenseSmokeData[i];
    s.age += dt / s.life;
    if (s.age >= 1) {
      s.age -= 1;
      s.life = 2.4 + Math.random() * 2.2;
      s.driftX = (Math.random() - 0.5) * 0.12;
      s.driftZ = (Math.random() - 0.5) * 0.12;
    }
    const u = s.age;
    const fade = u < 0.12 ? u / 0.12 : (u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1);
    const scx = (0.08 + u * 0.22) * fade;
    const scy = (0.14 + u * 0.38) * fade;
    const px = s.ox + s.driftX * u * 2.4 + Math.sin(t * 0.7 + s.phase) * 0.03 * u;
    const py = s.oy + u * 0.55;
    const pz = s.oz + s.driftZ * u * 2.4 + Math.cos(t * 0.55 + s.phase) * 0.03 * u;
    _incenseDummy.position.set(px, py, pz);
    _incenseDummy.lookAt(cam);
    _incenseDummy.rotateZ(s.spin * t);
    _incenseDummy.scale.set(scx, scy, 1);
    _incenseDummy.updateMatrix();
    incenseSmokeMesh.setMatrixAt(i, _incenseDummy.matrix);
  }
  incenseSmokeMesh.instanceMatrix.needsUpdate = true;
}

function buildDeskGlobe(x, y, z, radius = 0.74) {
  const geo = new THREE.SphereGeometry(radius, 96, 64);

  // Real satellite colour + normal maps (Earth as it actually looks from
  // orbit), on a plain matte MeshStandardMaterial rather than the old
  // clearcoat MeshPhysicalMaterial — the clearcoat's mirror-sharp highlight
  // is what turned the overhead lantern light into a blinding hotspot.
  // emissiveMap = the same NASA sheet so the oceans keep their own blue at
  // night instead of falling to a black disc under a dimmed chandelier;
  // intensity is swapped in setShintoTime.
  const mat = new THREE.MeshStandardMaterial({
    map: earthColorT,
    emissiveMap: earthColorT,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.10,
    normalMap: earthNormalT,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.88,
    metalness: 0.0,
    color: 0xe8eef6,
  });
  earthGlobeMat = mat;
  const earth = new THREE.Mesh(geo, mat);
  earth.castShadow = true;
  earth.receiveShadow = true;

  const spin = new THREE.Group();
  spin.add(earth);

  const root = new THREE.Group();
  root.position.set(x, y, z);
  // Sidereal tilt: the pole leans 23.4° so the globe is a terrestrial
  // mappemonde, not a lamp on a vertical pin.
  root.rotation.z = -23.44 * Math.PI / 180;
  root.add(spin);

  const merR = radius + 0.05;
  const merPts = [];
  for (let i = 0; i <= 36; i++) {
    const a = -Math.PI / 2 + Math.PI * (i / 36);
    merPts.push(new THREE.Vector3(Math.cos(a) * merR, Math.sin(a) * merR, 0));
  }
  const meridian = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(merPts), 36, 0.016, 7, false),
    M.palaceGold
  );
  meridian.castShadow = true;
  root.add(meridian);

  const axis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, radius * 2 + 0.16, 10),
    M.palaceGold
  );
  root.add(axis);
  for (const pole of [-1, 1]) {
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), M.goldGiboshi);
    finial.position.y = pole * (radius + 0.09);
    root.add(finial);
  }

  scenery.add(root);
  earthGlobeSpin = spin;
}

// Stone wall-fountain on the celestial checkerboard. Built to the garden
// monument in the reference: dark granite, Greek-key frame, a falling sheet
// into a grate, ivy climbing both flanks.
function buildPlazaWallFountain(cx, floorY, cz, yaw) {
  const nx = Math.sin(yaw);
  const nz = Math.cos(yaw);
  const tx = Math.cos(yaw);
  const tz = -Math.sin(yaw);
  const at = (along, up, out) => [
    cx + tx * along + nx * out,
    floorY + up,
    cz + tz * along + nz * out,
  ];
  const put = (mat, along, up, out, sx, sy, sz, prop = true) => {
    const p = at(along, up, out);
    box(mat, p[0], p[1], p[2], sx, sy, sz, yaw, 0, 0, prop);
  };
  const putCyl = (mat, along, up, out, r, h, prop = false) => {
    const p = at(along, up, out);
    cylinder(mat, p[0], p[1], p[2], r, h, yaw, 0, 0, prop);
  };

  const W = 3.45;
  const H = 5.05;
  const D = 0.72;
  const NICHE_W = 1.62;
  const NICHE_H = 3.42;
  const NICHE_Y0 = 0.62;
  const FRAME = 0.24;
  const jambW = (W - NICHE_W) / 2;
  const aboveH = H - (NICHE_Y0 + NICHE_H);

  // Jambs, sill and lintel leave a real recess; the wet back plate sits at
  // the far face so the sheet hangs in a cavity instead of on a painted hole.
  put(M.fountainStone, -(NICHE_W + jambW) / 2, H / 2, -D / 2, jambW, H, D, true);
  put(M.fountainStone, (NICHE_W + jambW) / 2, H / 2, -D / 2, jambW, H, D, true);
  put(M.fountainStone, 0, NICHE_Y0 / 2, -D / 2, NICHE_W, NICHE_Y0, D, true);
  put(M.fountainStone, 0, NICHE_Y0 + NICHE_H + aboveH / 2, -D / 2, NICHE_W, aboveH, D, true);
  put(M.fountainWetStone, 0, NICHE_Y0 + NICHE_H / 2, -D + 0.06,
    NICHE_W, NICHE_H, 0.12, false);

  // Greek-key frame around the niche.
  const fy = NICHE_Y0 + NICHE_H / 2;
  put(M.fountainMeander, 0, NICHE_Y0 + NICHE_H + FRAME / 2, 0.055,
    NICHE_W + FRAME * 2, FRAME, 0.11, false);
  put(M.fountainMeander, 0, NICHE_Y0 - FRAME / 2, 0.055,
    NICHE_W + FRAME * 2, FRAME, 0.11, false);
  put(M.fountainMeander, -(NICHE_W + FRAME) / 2, fy, 0.055,
    FRAME, NICHE_H, 0.11, false);
  put(M.fountainMeander, (NICHE_W + FRAME) / 2, fy, 0.055,
    FRAME, NICHE_H, 0.11, false);

  // Outer molded surround, one step proud of the meander.
  const outer = FRAME + 0.10;
  put(M.fountainStone, 0, NICHE_Y0 + NICHE_H + FRAME + 0.07, 0.07,
    NICHE_W + outer * 2 + 0.08, 0.14, 0.14, false);
  put(M.fountainStone, 0, NICHE_Y0 - FRAME - 0.07, 0.07,
    NICHE_W + outer * 2 + 0.08, 0.14, 0.14, false);
  put(M.fountainStone, -(NICHE_W + outer) / 2 - 0.04, fy, 0.07,
    0.14, NICHE_H + FRAME * 2, 0.14, false);
  put(M.fountainStone, (NICHE_W + outer) / 2 + 0.04, fy, 0.07,
    0.14, NICHE_H + FRAME * 2, 0.14, false);

  // Cornice: stepped cap, tiled drip edge, cloud reliefs on the frieze.
  put(M.fountainStone, 0, H - 0.18, 0.08, W + 0.38, 0.16, D + 0.28, true);
  put(M.fountainStone, 0, H + 0.02, 0.02, W + 0.18, 0.14, D + 0.12, false);
  put(M.fountainStone, 0, H - 0.42, 0.06, W - 0.15, 0.28, 0.16, false);
  const drips = 11;
  for (let i = 0; i < drips; i++) {
    const a = -W * 0.46 + (i / (drips - 1)) * W * 0.92;
    putCyl(M.fountainStone, a, H - 0.05, D * 0.42, 0.065, 0.10, false);
  }
  for (const side of [-1, 1]) {
    putCyl(M.fountainStone, side * 0.55, H - 0.44, 0.14, 0.22, 0.10, false);
    put(M.fountainStone, side * 0.55, H - 0.50, 0.16, 0.42, 0.08, 0.18, false);
  }

  // Wet paving apron and the drain grate in front of the sheet.
  put(M.fountainWetStone, 0, 0.018, 0.62, W + 0.15, 0.036, 1.22, false);
  put(M.fountainIron, 0, -0.04, 0.62, 2.95, 0.08, 1.02, false);
  const bars = 14;
  for (let i = 0; i < bars; i++) {
    const o = 0.18 + (i / (bars - 1)) * 0.88;
    put(M.fountainIron, 0, 0.028, o, 2.88, 0.03, 0.045, false);
  }
  put(M.fountainIron, 0, 0.03, 0.14, 2.95, 0.04, 0.06, false);
  put(M.fountainIron, 0, 0.03, 1.10, 2.95, 0.04, 0.06, false);
  put(M.fountainIron, -1.46, 0.03, 0.62, 0.06, 0.04, 1.02, false);
  put(M.fountainIron, 1.46, 0.03, 0.62, 0.06, 0.04, 1.02, false);

  // Lip at the foot of the niche where the sheet breaks.
  put(M.fountainStone, 0, NICHE_Y0 - 0.04, 0.12, NICHE_W + 0.08, 0.08, 0.18, false);

  // Moss in the lower corners, as on the wet granite.
  for (const side of [-1, 1]) {
    put(M.mossGrass, side * (W * 0.38), 0.55, 0.10, 0.55, 1.15, 0.08, false);
    put(M.mossGrass, side * (W * 0.42), 1.8, 0.08, 0.22, 0.55, 0.06, false);
  }

  // Falling sheet + splash live in scenery so their UVs can scroll. Local +Z
  // of the group is the facing direction.
  const waterRoot = new THREE.Group();
  waterRoot.position.set(cx, floorY, cz);
  waterRoot.rotation.y = yaw;
  scenery.add(waterRoot);

  const mkFall = (map, opacity, zOff) => {
    const mat = new THREE.MeshStandardMaterial({
      map,
      color: 0xffffff,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.12,
      metalness: 0.0,
      emissive: 0x8eb8c4,
      emissiveIntensity: 0.22,
    });
    fountainWaterMaps.push({ map, speed: 0.42 + zOff * 0.8 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(NICHE_W * 0.94, NICHE_H * 0.96), mat);
    mesh.position.set(0, NICHE_Y0 + NICHE_H / 2, zOff);
    mesh.renderOrder = 2;
    waterRoot.add(mesh);
  };
  mkFall(fountainFallT, 0.78, -0.22);
  mkFall(fountainFallT2, 0.55, -0.12);

  const foamMat = new THREE.MeshBasicMaterial({
    map: fountainFoamT,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(NICHE_W * 1.05, 0.55), foamMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0, 0.07, 0.28);
  foam.renderOrder = 3;
  waterRoot.add(foam);

  const mist = new THREE.Mesh(new THREE.PlaneGeometry(NICHE_W * 0.9, 0.42), foamMat);
  mist.position.set(0, 0.28, 0.18);
  mist.renderOrder = 3;
  waterRoot.add(mist);

  // Ivy climbing both flanks — denser and lower on the right, with a fern
  // skirt, matching the reference.
  const ivyOn = (along, up, out, rx, ry, rz, seed, count, scale) => {
    const p = at(along, up, out);
    puffFoliage(M.ivyLeaf, p[0], p[1], p[2], rx, ry, rz, {
      seed, count, cardScale: scale, pair: true,
    });
  };
  for (let i = 0; i < 6; i++) {
    ivyOn(-(W * 0.48), 0.55 + i * 0.72, 0.12 + (i % 2) * 0.08,
      0.55, 0.55, 0.38, 70 + i * 9, 8, 0.42);
  }
  for (let i = 0; i < 8; i++) {
    ivyOn(W * 0.48, 0.45 + i * 0.58, 0.14 + (i % 3) * 0.07,
      0.62, 0.58, 0.42, 140 + i * 11, 10, 0.46);
  }
  // Wrap a little onto the front so the mass isn't a flat hedge.
  ivyOn(-(W * 0.38), 1.1, 0.28, 0.35, 0.7, 0.22, 201, 7, 0.38);
  ivyOn(W * 0.40, 0.9, 0.32, 0.40, 0.85, 0.24, 211, 9, 0.40);
  ivyOn(W * 0.42, 2.4, 0.26, 0.32, 0.55, 0.20, 221, 7, 0.36);
  // Fern skirt, lower right.
  {
    const p = at(W * 0.52, 0.45, 0.38);
    puffFoliage(M.bambooLeaf, p[0], p[1], p[2], 0.55, 0.5, 0.45, {
      seed: 233, count: 9, cardScale: 0.48, pair: true,
    });
  }
}

const summitPlatforms = [];
const summitPlatformHalfSector = Math.PI / G.cyl.parameters.radialSegments;

function buildSummitPlatform(x, y, z, radius, height) {
  cylinder(M.palaceGoldFloor, x, y, z, radius, height);
  summitPlatforms.push({ x, z, radius, top: y + height / 2 });
}

function buildCelestialTowerAndSanctuary(x = 55, y = 0.15, z = 15) {
  const SUMMIT_Y = 180.0;
  const TOWER_R = 3.2;
  const PLATFORM_R = 26.0;

  // 1. Earth Plinth & Grand Approach Gateway
  // Octagonal base plinth
  cylinder(M.stonePaver, x, y + 0.3, z, 9.0, 0.6, 0, 0, 0, false);
  cylinder(M.stonePaver, x, y + 0.7, z, 7.5, 0.4, 0, 0, 0, false);
  
  // Decorative stone lanterns and incense braziers
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    const px = x + Math.cos(ang) * 8.2;
    const pz = z + Math.sin(ang) * 8.2;
    cylinder(M.stoneLantern, px, y + 1.2, pz, 0.45, 1.8, 0, 0, 0, true);
    cylinder(M.goldGiboshi, px, y + 2.2, pz, 0.25, 0.4, 0, 0, 0, false);
  }

  // Grand Entrance Torii Arch / Portal facing South
  cylinder(M.toriiRed, x - 3.2, y + 3.0, z + 7.5, 0.35, 5.0, 0, 0, 0, true);
  cylinder(M.toriiRed, x + 3.2, y + 3.0, z + 7.5, 0.35, 5.0, 0, 0, 0, true);
  box(M.toriiRed, x, y + 5.5, z + 7.5, 8.4, 0.4, 0.45, 0, 0, 0, true);
  box(M.toriiBlack, x, y + 6.0, z + 7.5, 9.2, 0.35, 0.6, 0, 0, 0, true);

  // 2. Tower Shaft (Rising from y + 0.8 to SUMMIT_Y - 5)
  const shaftH = SUMMIT_Y - y - 6;
  cylinder(M.towerIvory, x, y + shaftH / 2 + 0.8, z, TOWER_R, shaftH, 0, 0, 0, true);

  // 4 Fluted decorative pilasters along cardinal directions
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const px = x + Math.cos(ang) * (TOWER_R + 0.15);
    const pz = z + Math.sin(ang) * (TOWER_R + 0.15);
    box(M.towerIvory, px, y + shaftH / 2 + 0.8, pz, 0.6, shaftH, 0.6, ang, 0, 0, true);
  }

  // Ornamental Golden Rings every 14 meters
  for (let hy = y + 14; hy < SUMMIT_Y - 10; hy += 14) {
    cylinder(M.towerGold, x, hy, z, TOWER_R + 0.35, 0.6, 0, 0, 0, true);
    // 4 glowing lanterns around each ring
    for (let la = 0; la < 4; la++) {
      const lang = (la / 4) * Math.PI * 2 + (hy * 0.1);
      const lx = x + Math.cos(lang) * (TOWER_R + 0.6);
      const lz = z + Math.sin(lang) * (TOWER_R + 0.6);
      cylinder(M.lanternGlow, lx, hy, lz, 0.22, 0.45, 0, 0, 0, false);
    }
  }

  // Exterior Spiral Steps wrapping around the shaft for physical climbing
  const totalSteps = 120;
  for (let s = 0; s < totalSteps; s++) {
    const t = s / totalSteps;
    const sy = y + 1.2 + t * (SUMMIT_Y - 12);
    const sa = t * Math.PI * 18;
    const sx = x + Math.cos(sa) * (TOWER_R + 0.7);
    const sz = z + Math.sin(sa) * (TOWER_R + 0.7);
    box(M.stonePaver, sx, sy, sz, 1.6, 0.18, 0.75, -sa, 0, 0, false);
    box(M.palaceGold, sx + Math.cos(sa) * 0.8, sy + 0.5, sz + Math.sin(sa) * 0.8, 0.08, 0.9, 0.08, -sa, 0, 0, false);
  }

  // 3. Intermediate Cloud Pagoda / Mid-Way Rest Station (Altitude 85m)
  const MID_Y = 85.0;
  cylinder(M.templeWood, x, MID_Y - 0.5, z, 9.5, 0.8, 0, 0, 0, false);
  cylinder(M.shingleDark, x, MID_Y + 3.8, z, 10.5, 0.45, 0, 0, 0, false);
  // Red perimeter railing and bells
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    const px = x + Math.cos(ang) * 9.0;
    const pz = z + Math.sin(ang) * 9.0;
    cylinder(M.bridgeRed, px, MID_Y + 0.5, pz, 0.1, 1.0, 0, 0, 0, false);
    cylinder(M.brassBell, px, MID_Y + 3.5, pz, 0.08, 0.2, 0, 0, 0, false);
  }
  // Mid-way rest benches
  box(M.templeWoodLight, x + 4.5, MID_Y + 0.4, z, 2.4, 0.4, 0.8, 0, 0, 0, true);
  box(M.templeWoodLight, x - 4.5, MID_Y + 0.4, z, 2.4, 0.4, 0.8, 0, 0, 0, true);

  // 4. Summit Floating Sanctuary (Altitude 180m)
  // Inverted Hemisphere Bowl underneath
  emit(G.invDome, M.towerIvory, x, SUMMIT_Y - 0.2, z, PLATFORM_R * 2 + 1, 18, PLATFORM_R * 2 + 1, 0, 0, 0, false);
  // Gold lotus cantilever ribs supporting the bowl
  for (let r = 0; r < 8; r++) {
    const rang = (r / 8) * Math.PI * 2;
    const rx = x + Math.cos(rang) * 14.0;
    const rz = z + Math.sin(rang) * 14.0;
    box(M.palaceGold, rx, SUMMIT_Y - 6.0, rz, 1.2, 11.0, 1.2, rang, 0.35, 0, false);
  }

  // Main Checkerboard Plaza Floor (Sol en Damier - Top exactly at 180.20m)
  // A single cylinder: the box once stacked here duplicated the cylinder's own
  // top face exactly (same y, same 0.4 height, and fully inside its radius),
  // so the GPU depth test had two coincident faces to arbitrate on every
  // frame — the flicker underfoot walking across it.
  cylinder(M.checkerPlaza, x, SUMMIT_Y, z, PLATFORM_R, 0.4, 0, 0, 0, false);

  // Perimeter Golden Balustrade & Pillars — posts alone, ~5m apart, read as
  // lamp posts with the void wide open between them at 180m up. A connecting
  // rail turns them into an actual railing without boxing in the view.
  const balustradeCount = 28;
  let prevRailX = null, prevRailZ = null;
  for (let b = 0; b <= balustradeCount; b++) {
    const bang = (b / balustradeCount) * Math.PI * 2;
    const bx = x + Math.cos(bang) * (PLATFORM_R - 0.6);
    const bz = z + Math.sin(bang) * (PLATFORM_R - 0.6);
    if (b < balustradeCount) {
      cylinder(M.palaceWhite, bx, SUMMIT_Y + 0.7, bz, 0.35, 1.2, 0, 0, 0, true);
      cylinder(M.palaceGold, bx, SUMMIT_Y + 1.4, bz, 0.22, 0.3, 0, 0, 0, true);
      // Glowing orbs on lookout pillars
      if (b % 2 === 0) {
        cylinder(M.lanternGlow, bx, SUMMIT_Y + 1.7, bz, 0.18, 0.3, 0, 0, 0, false);
      }
    }
    if (prevRailX !== null) {
      branch(M.palaceGold, prevRailX, SUMMIT_Y + 1.5, prevRailZ, bx, SUMMIT_Y + 1.5, bz, 0.05, 0.05, true);
      branch(M.palaceWhite, prevRailX, SUMMIT_Y + 0.55, prevRailZ, bx, SUMMIT_Y + 0.55, bz, 0.045, 0.045, true);
    }
    prevRailX = bx; prevRailZ = bz;
  }

  // Sacred Reflection Pool at South Entrance of Plaza
  buildSummitPlatform(x, SUMMIT_Y + 0.30, z + 16, 5.2, 0.35);
  cylinder(M.water, x, SUMMIT_Y + 0.32, z + 16, 4.8, 0.2, 0, 0, 0, false);
  cylinder(M.goldGiboshi, x, SUMMIT_Y + 1.0, z + 16, 0.6, 1.2, 0, 0, 0, true);

  // 8 Sculpted Planters with Celestial Dwarf Trees around the plaza
  for (let p = 0; p < 8; p++) {
    const pang = (p / 8) * Math.PI * 2 + 0.4;
    const px = x + Math.cos(pang) * 20.5;
    const pz = z + Math.sin(pang) * 20.5;
    // Planter urn
    cylinder(M.palaceWhite, px, SUMMIT_Y + 0.6, pz, 1.1, 0.8, 0, 0, 0, true);
    cylinder(M.palaceGold, px, SUMMIT_Y + 1.05, pz, 1.2, 0.12, 0, 0, 0, true);
    // Miniature celestial sakura / bamboo bonsai arrangements
    if (p % 2 === 0) {
      buildCelestialPlanterSakura(px, SUMMIT_Y + 1.06, pz, p * 17 + 5);
    } else {
      buildCelestialPlanterBamboo(px, SUMMIT_Y + 1.06, pz, p * 23 + 11);
    }
  }

  // Wall-fountain on the open checkerboard, just east of the hermit — the
  // spot the player stands on when they talk to him. Faces west so the sheet
  // is the backdrop of that conversation.
  buildPlazaWallFountain(x + 4.6, SUMMIT_Y + 0.20, z + 5.6, -Math.PI / 2);

  // 5. The Rounded White Palace (Palais Blanc aux dômes - Accessible & Walkable!)
  const PALACE_Z = z - 8.0;

  // The plaza cylinder already *is* the hall floor. A white podium and a second
  // checker slab used to sit 5 mm over it; at y=180 those three coplanar tops
  // z-fought as you walked — same stacking that used to flicker the plaza
  // itself, which is why the plaza is a single cylinder now.

  // Floor plane the interior is dressed against: the plaza cylinder's top.
  const FLOOR_Y = SUMMIT_Y + 0.20;
  const ROT_R = 7.0;
  const WALL_T = 0.44;
  const WALL_H = 5.2;
  const WALL_Y = SUMMIT_Y + 2.7;   // wall centre — and the porthole centreline

  // Panels are extruded once per size and then instanced, so the ten bays of
  // the rotunda, the six of each wing and the two flanks of the south screen
  // cost three geometries between them.
  const rotPanelGeo = piercedWall(2.98, WALL_H, 0.62, 0, WALL_T);
  const wingPanelGeo = piercedWall(3.45, 4.1, 0.44, 0.05, 0.36);
  const screenPanelGeo = piercedWall(3.58, WALL_H, 0.60, 0, 0.40);

  // A porthole's furniture: gilt hoop, glazing, and the two crossed bars.
  // `ang` is the direction the wall faces, so its outward normal is
  // (cos ang, 0, sin ang). A torus points along its local +Z, which Ry sends to
  // (sin ry, 0, cos ry) — hence PI/2 - ang. A box's local +X goes to
  // (cos ry, 0, -sin ry), so yaw -ang puts local X on the normal and leaves
  // local Z running along the wall; the cylinder rides that same frame once rz
  // has tipped its axis off +Y onto local +X.
  const roundWindow = (px, py, pz, r, ang) => {
    emit(G.ring, M.palaceGold, px, py, pz, r * 2 + 0.08, r * 2 + 0.08, r * 2 + 0.08,
      0, Math.PI / 2 - ang, 0, false);
    cylinder(M.palaceGlass, px, py, pz, r * 0.97, 0.12, -ang, 0, -Math.PI / 2, false);
    box(M.palaceGold, px, py, pz, 0.07, 0.07, r * 1.94, -ang, 0, 0, false);
    box(M.palaceGold, px, py, pz, 0.07, r * 1.94, 0.07, -ang, 0, 0, false);
  };

  // --- Central Rotunda (Enclosed Hall, Radius 7.0m) ---
  //
  // The bays between the columns were handed (2.6, 5.0, 0.4) at a yaw of
  // -midAng, which lays their 2.6 m span along the *radius*: sixteen thin fins
  // pointing outward with 2.3 m of open sky between each pair, which is why the
  // hall had no walls to speak of. Under the 'YXZ' compose a yaw of -a sends
  // local X to the outward normal, so the tangent chord is local Z — the panel
  // geometry is built with its width on X and its thickness on Z instead, and
  // aimed with PI/2 - a.
  const rotSegments = 16;
  // Doorways: east (0), south (4), west (8) — each widened by dropping the bay
  // on either side of it, which leaves a 5.4 m opening under a 45° arc.
  const openCol = new Set([0, 4, 8]);
  const openBay = new Set([15, 0, 3, 4, 7, 8]);
  for (let s = 0; s < rotSegments; s++) {
    const ang = (s / rotSegments) * Math.PI * 2;
    if (!openCol.has(s)) {
      const wx = x + Math.cos(ang) * ROT_R;
      const wz = PALACE_Z + Math.sin(ang) * ROT_R;
      cylinder(M.palaceWhite, wx, SUMMIT_Y + 2.7, wz, 0.55, 5.4, 0, 0, 0, true);
      cylinder(M.palaceGold, wx, FLOOR_Y + 0.22, wz, 0.68, 0.44, 0, 0, 0, true);
      cylinder(M.palaceGold, wx, SUMMIT_Y + 5.2, wz, 0.65, 0.35, 0, 0, 0, false);
    }
    if (openBay.has(s)) continue;

    const midAng = ((s + 0.5) / rotSegments) * Math.PI * 2;
    const mx = x + Math.cos(midAng) * ROT_R;
    const mz = PALACE_Z + Math.sin(midAng) * ROT_R;
    emit(rotPanelGeo, M.palaceWhite, mx, WALL_Y, mz, 1, 1, 1, 0, Math.PI / 2 - midAng, 0, true);
    // Gilt skirting and frieze, so the bay reads as masonry rather than as a slab.
    box(M.palaceGold, mx, FLOOR_Y + 0.30, mz, WALL_T + 0.16, 0.60, 3.02, -midAng, 0, 0, true);
    box(M.palaceGold, mx, SUMMIT_Y + 5.10, mz, WALL_T + 0.16, 0.34, 3.02, -midAng, 0, 0, false);
    roundWindow(mx, WALL_Y, mz, 0.62, midAng);
  }

  // Grand Arched South Entrance Portal (clear opening ~5.4m under a 5.2m head)
  const DOOR_Z = PALACE_Z + 6.8;
  for (const side of [-1, 1]) {
    box(M.palaceWhite, x + side * 2.9, SUMMIT_Y + 2.7, DOOR_Z, 0.9, 5.4, 0.9, 0, 0, 0, true);
    box(M.palaceGold, x + side * 2.9, FLOOR_Y + 0.28, DOOR_Z, 1.1, 0.56, 1.1, 0, 0, 0, true);
    box(M.palaceGold, x + side * 2.9, SUMMIT_Y + 5.05, DOOR_Z, 1.1, 0.4, 1.1, 0, 0, 0, false);
  }
  box(M.palaceGold, x, SUMMIT_Y + 5.2, DOOR_Z, 6.8, 0.5, 1.2, 0, 0, 0, false);
  // Rounded Arch Hood atop the entrance
  emit(G.dome, M.palaceWhite, x, SUMMIT_Y + 5.2, DOOR_Z, 5.8, 2.8, 2.0, 0, 0, 0, false);

  // --- Noble-timber Doors, Thrown Open ---
  //
  // Two keyaki leaves on the jambs, swung ~70° so they stand almost along the
  // approach and leave 3.3 m of clear walking between their free edges. Each
  // leaf is built in its own frame: `dir` runs hinge → free edge, `nrm` is the
  // face it presents, and every stud and band is placed as hinge + dir·t + nrm·u.
  const DOOR_W = 2.25, DOOR_H = 4.3, DOOR_SWING = 1.22;
  const DOOR_Y = FLOOR_Y + DOOR_H / 2;
  // Timber sill across the threshold. Nine centimetres proud, well under the
  // half-metre the ground snap steps over, so it is trim and not a kerb.
  box(M.palaceDoorWood, x, FLOOR_Y + 0.09, DOOR_Z, 6.0, 0.18, 0.6, 0, 0, 0, false);
  for (const side of [-1, 1]) {
    const hingeX = x + side * 2.45;
    const yaw = side < 0 ? -DOOR_SWING : DOOR_SWING - Math.PI;
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);   // local +X under Ry(yaw)
    const nx = Math.sin(yaw), nz = Math.cos(yaw);    // local +Z under Ry(yaw)
    const at = (t, u = 0) => [hingeX + dx * t + nx * u, DOOR_Z + dz * t + nz * u];

    const [lx, lz] = at(DOOR_W / 2);
    box(M.palaceDoorWood, lx, DOOR_Y, lz, DOOR_W, DOOR_H, 0.16, yaw, 0, 0, true);
    // Gilt stiles at the hinge and the free edge, and three cross rails.
    for (const t of [0.11, DOOR_W - 0.11]) {
      const [sx2, sz2] = at(t);
      box(M.palaceGold, sx2, DOOR_Y, sz2, 0.22, DOOR_H, 0.22, yaw, 0, 0, true);
    }
    for (const h of [0.28, DOOR_H / 2, DOOR_H - 0.28]) {
      box(M.palaceGold, lx, FLOOR_Y + h, lz, DOOR_W, 0.17, 0.22, yaw, 0, 0, true);
    }
    // Boss studs, four courses of three, on the face that shows from the plaza.
    for (let r = 0; r < 4; r++) {
      for (let cI = 0; cI < 3; cI++) {
        const [bx, bz] = at(0.5 + cI * 0.62, side * 0.1);
        cylinder(M.goldGiboshi, bx, FLOOR_Y + 0.85 + r * 0.85, bz, 0.11, 0.12,
          yaw - Math.PI / 2, 0, -Math.PI / 2, false);
      }
    }
    // Pull ring, lying flat on the leaf.
    const [px2, pz2] = at(DOOR_W - 0.45, side * 0.12);
    emit(G.ring, M.goldGiboshi, px2, FLOOR_Y + 1.95, pz2, 0.62, 0.62, 0.62, 0, yaw, 0, false);
  }
  // Kumiko transom filling the head of the portal above the open leaves.
  box(M.palaceDoorWood, x, FLOOR_Y + DOOR_H + 0.06, DOOR_Z, 5.4, 0.13, 0.32, 0, 0, 0, false);
  box(M.palaceDoorWood, x, SUMMIT_Y + 4.86, DOOR_Z, 5.4, 0.13, 0.32, 0, 0, 0, false);
  for (let i = 0; i <= 12; i++) {
    box(M.palaceGold, x - 2.55 + i * 0.425, FLOOR_Y + DOOR_H + 0.22, DOOR_Z,
      0.07, 0.42, 0.16, 0, 0, 0, false);
  }

  // Crescent Colonnade Portico on the Plaza (Welcoming Curved Entrance).
  // Bare columns ~1.8m apart left the sky showing clean through every gap —
  // the naked-pole look the shrine visit was flagged for. A close-packed row
  // of uprights between each pair reads as an actual wall, and a cornice
  // spanning column to column ties the row together, both without the
  // rotation math a flat panel would need to sit tangent to this radius.
  const crescentCols = [];
  for (let c = -3; c <= 3; c++) {
    if (Math.abs(c) < 1) continue; // Keep center wide open
    const ca = (c / 4) * 0.75;
    const cx = x + Math.sin(ca) * 9.5;
    const cz = PALACE_Z + Math.cos(ca) * 9.5;
    cylinder(M.palaceWhite, cx, SUMMIT_Y + 2.5, cz, 0.38, 4.6, 0, 0, 0, true);
    cylinder(M.palaceGold, cx, SUMMIT_Y + 4.7, cz, 0.48, 0.25, 0, 0, 0, true);
    crescentCols.push({ c, ca, x: cx, z: cz });
  }
  for (let i = 0; i < crescentCols.length - 1; i++) {
    const a = crescentCols[i], b = crescentCols[i + 1];
    if (b.c - a.c !== 1) continue; // straddles the open centre gap
    for (let t = 0.2; t < 0.99; t += 0.2) {
      const sa = a.ca + (b.ca - a.ca) * t;
      const sx = x + Math.sin(sa) * 9.5;
      const sz = PALACE_Z + Math.cos(sa) * 9.5;
      cylinder(M.palaceWhite, sx, SUMMIT_Y + 2.3, sz, 0.22, 4.2, 0, 0, 0, true);
    }
    branch(M.palaceGold, a.x, SUMMIT_Y + 4.7, a.z, b.x, SUMMIT_Y + 4.7, b.z, 0.16, 0.16, false);
  }

  // Vaulted Dome Ceiling atop Central Rotunda (High above at Y = 185.5m - Hollow Interior!)
  emit(G.dome, M.palaceWhite, x, SUMMIT_Y + 5.4, PALACE_Z, 14.4, 8.2, 14.4, 0, 0, 0, false);
  // Night-sky vault just inside it, plus gilt meridian ribs springing from the
  // wall head. Without the inner shell the hall looked up at bare sky: the outer
  // dome's normals point away, so it draws nothing at all from underneath.
  emit(G.dome, M.palaceVault, x, SUMMIT_Y + 5.32, PALACE_Z, 13.9, 7.9, 13.9, 0, 0, 0, false);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (let k = 0; k < 6; k++) {
      const t0 = k / 6, t1 = (k + 1) / 6;
      const p = tt => [
        x + Math.cos(a) * 6.9 * Math.cos(tt * Math.PI / 2),
        SUMMIT_Y + 5.32 + 3.9 * Math.sin(tt * Math.PI / 2),
        PALACE_Z + Math.sin(a) * 6.9 * Math.cos(tt * Math.PI / 2),
      ];
      const [ax, ay, az] = p(t0), [bx2, by2, bz2] = p(t1);
      branch(M.palaceGold, ax, ay, az, bx2, by2, bz2, 0.055, 0.055, false);
    }
  }
  // Golden Needle Spire atop Main Dome
  cylinder(M.palaceGold, x, SUMMIT_Y + 11.5, PALACE_Z, 0.35, 4.5, 0, 0, 0, false);
  cylinder(M.goldGiboshi, x, SUMMIT_Y + 14.0, PALACE_Z, 0.65, 0.9, 0, 0, 0, false);

  // --- Celestial Chandelier (Lustre) hanging in the Dome ---
  //
  // Two gilt hoops on chains, ringed with hanging lanterns around a luminous
  // core. The hoops take G.hoop rather than G.ring: a torus scales its tube
  // with its radius, and G.ring's 0.15 tube ratio would put a half-metre-thick
  // doughnut on a three-metre hoop.
  const CHAND_Y = SUMMIT_Y + 6.3;
  cylinder(M.palaceGold, x, SUMMIT_Y + 8.9, PALACE_Z, 0.10, 3.6, 0, 0, 0, false);
  emit(G.dome, M.palaceGold, x, SUMMIT_Y + 10.6, PALACE_Z, 1.7, 0.8, 1.7, 0, 0, 0, false);
  emit(G.hoop, M.palaceGold, x, CHAND_Y + 1.15, PALACE_Z, 3.6, 3.6, 3.6, Math.PI / 2, 0, 0, false);
  emit(G.hoop, M.palaceGold, x, CHAND_Y, PALACE_Z, 6.4, 6.4, 6.4, Math.PI / 2, 0, 0, false);

  const hangLantern = (hx, hy, hz, s, glowMat = M.chandelierGlow) => {
    cylinder(M.palaceGold, hx, hy + 0.34 * s, hz, 0.035, 0.7 * s, 0, 0, 0, false);
    cylinder(M.palaceGold, hx, hy - 0.02 * s, hz, 0.20 * s, 0.10 * s, 0, 0, 0, false);
    cylinder(glowMat, hx, hy - 0.30 * s, hz, 0.24 * s, 0.56 * s, 0, 0, 0, false);
    cylinder(M.goldGiboshi, hx, hy - 0.64 * s, hz, 0.11 * s, 0.20 * s, 0, 0, 0, false);
  };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const hx = x + Math.cos(a) * 3.2, hz = PALACE_Z + Math.sin(a) * 3.2;
    hangLantern(hx, CHAND_Y - 0.12, hz, 1.0);
    // Chain up to the inner hoop, and a droplet under the rim.
    branch(M.palaceGold, hx, CHAND_Y + 0.22, hz,
      x + Math.cos(a) * 1.8, CHAND_Y + 1.15, PALACE_Z + Math.sin(a) * 1.8, 0.026, 0.026, false);
    emit(G.cone, M.chandelierGlow, x + Math.cos(a + 0.26) * 3.2, CHAND_Y - 0.34,
      PALACE_Z + Math.sin(a + 0.26) * 3.2, 0.22, 0.5, 0.22, Math.PI, 0, 0, false);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    hangLantern(x + Math.cos(a) * 1.8, CHAND_Y + 1.0, PALACE_Z + Math.sin(a) * 1.8, 0.78);
    branch(M.palaceGold, x + Math.cos(a) * 1.8, CHAND_Y + 1.38, PALACE_Z + Math.sin(a) * 1.8,
      x, SUMMIT_Y + 8.0, PALACE_Z, 0.026, 0.026, false);
  }
  // Luminous core in a gilt cage.
  emit(G.sphere, M.chandelierGlow, x, CHAND_Y + 0.35, PALACE_Z, 0.95, 0.95, 0.95, 0, 0, 0, false);
  emit(G.hoop, M.palaceGold, x, CHAND_Y + 0.35, PALACE_Z, 1.5, 1.5, 1.5, Math.PI / 2, 0, 0, false);
  emit(G.hoop, M.palaceGold, x, CHAND_Y + 0.35, PALACE_Z, 1.5, 1.5, 1.5, 0, 0, 0, false);
  emit(G.hoop, M.palaceGold, x, CHAND_Y + 0.35, PALACE_Z, 1.5, 1.5, 1.5, 0, Math.PI / 2, 0, false);
  cylinder(M.goldGiboshi, x, CHAND_Y - 0.55, PALACE_Z, 0.20, 0.55, 0, 0, 0, false);

  // The one real light inside: the emissive lanterns above only paint themselves,
  // and now that the rotunda has walls the sun no longer reaches the floor.
  // Kept low so the marble table and its candles carry the sanctuary instead
  // of the dome washing the room white.
  palaceChandelierLight = new THREE.PointLight(0xffc38a, 8, 22, 1.85);
  palaceChandelierLight.position.set(x, CHAND_Y - 0.9, PALACE_Z);
  scene.add(palaceChandelierLight);

  // --- Interior Partitions (Cloisons) ---
  //
  // Two screens across the round hall: a full-height wall that cuts off an
  // entrance vestibule behind the doors, and a low shoji partition that closes
  // the throne off as a sanctuary. Both leave a wide central opening, so the
  // axis from the door to the dais stays walkable end to end.
  const VEST_Z = PALACE_Z + 4.6;
  const VEST_HALF = Math.sqrt(ROT_R * ROT_R - 4.6 * 4.6);   // chord at that depth
  for (const side of [-1, 1]) {
    const bx = x + side * (1.7 + VEST_HALF) / 2;
    emit(screenPanelGeo, M.palaceWhite, bx, WALL_Y, VEST_Z, 1, 1, 1, 0, 0, 0, true);
    box(M.palaceGold, bx, FLOOR_Y + 0.30, VEST_Z, 3.6, 0.60, 0.56, 0, 0, 0, true);
    box(M.palaceGold, bx, SUMMIT_Y + 5.10, VEST_Z, 3.6, 0.34, 0.56, 0, 0, 0, false);
    roundWindow(bx, WALL_Y, VEST_Z, 0.60, Math.PI / 2);
    box(M.palaceGold, x + side * 1.7, WALL_Y, VEST_Z, 0.32, WALL_H, 0.56, 0, 0, 0, true);
  }
  // Head of the vestibule doorway: 3.4m wide, 3.6m clear.
  box(M.palaceWhite, x, SUMMIT_Y + 4.62, VEST_Z, 3.4, 1.36, 0.40, 0, 0, 0, false);
  box(M.palaceGold, x, SUMMIT_Y + 3.86, VEST_Z, 3.9, 0.28, 0.54, 0, 0, 0, false);

  const SANC_Z = PALACE_Z - 0.5;
  // Stops 4.6 m out leaving clear aisle to each wing
  const SANC_HALF = 4.6;
  for (const side of [-1, 1]) {
    const w = SANC_HALF - 2.1;
    const bx = x + side * (2.1 + SANC_HALF) / 2;
    box(M.palaceWhite, bx, FLOOR_Y + 0.55, SANC_Z, w, 1.10, 0.34, 0, 0, 0, true);
    box(M.palaceGold, bx, FLOOR_Y + 1.16, SANC_Z, w, 0.13, 0.44, 0, 0, 0, true);
    box(M.shojiPaper, bx, FLOOR_Y + 2.28, SANC_Z, w - 0.22, 2.10, 0.10, 0, 0, 0, true);
    box(M.palaceGold, bx, FLOOR_Y + 3.44, SANC_Z, w, 0.22, 0.46, 0, 0, 0, false);
    // Kumiko grid over the paper.
    const bars = Math.max(2, Math.round(w / 0.62));
    for (let i = 1; i < bars; i++) {
      box(M.palaceGold, bx - w / 2 + (w * i) / bars, FLOOR_Y + 2.28, SANC_Z,
        0.07, 2.10, 0.17, 0, 0, 0, false);
    }
    for (const h of [1.62, 2.28, 2.94]) {
      box(M.palaceGold, bx, FLOOR_Y + h, SANC_Z, w - 0.22, 0.06, 0.17, 0, 0, 0, false);
    }
    // Gilt posts on the sanctuary doorway's jamb and on the free end
    for (const px2 of [x + side * 2.1, x + side * SANC_HALF]) {
      cylinder(M.palaceGold, px2, FLOOR_Y + 1.78, SANC_Z, 0.17, 3.56, 0, 0, 0, true);
      cylinder(M.goldGiboshi, px2, FLOOR_Y + 3.72, SANC_Z, 0.23, 0.36, 0, 0, 0, false);
    }
  }

  // Interior Throne / Meditation Dais at North Rear of Hall.
  // Bottom is 2 cm into the plaza so this disc and the damier never share a plane.
  buildSummitPlatform(x, SUMMIT_Y + 0.38, PALACE_Z - 3.2, 3.2, 0.4);
  const TABLE_X = x;
  const TABLE_Z = PALACE_Z - 3.2;
  const TABLE_TOP = SUMMIT_Y + 1.025;
  box(M.palaceMarble, TABLE_X, SUMMIT_Y + 0.8, TABLE_Z, 2.4, 0.45, 1.4, 0, 0, 0, true);
  box(M.palaceGold, TABLE_X, TABLE_TOP + 0.01, TABLE_Z, 2.52, 0.03, 1.52, 0, 0, 0, false);
  box(M.palaceGold, TABLE_X, SUMMIT_Y + 0.59, TABLE_Z, 2.46, 0.05, 1.46, 0, 0, 0, false);
  cylinder(M.goldGiboshi, x - 1.6, SUMMIT_Y + 1.2, PALACE_Z - 3.2, 0.25, 0.8, 0, 0, 0, true);
  cylinder(M.goldGiboshi, x + 1.6, SUMMIT_Y + 1.2, PALACE_Z - 3.2, 0.25, 0.8, 0, 0, 0, true);

  // Japanese meditation set — kept on the far half of the slab (−Z, in front
  // of the sitter) so nothing clips the seated pose.
  {
    const top = TABLE_TOP;
    const tz = TABLE_Z;

    // Kōro (香炉) — bronze incense burner with ash and three senkō sticks.
    const kx = TABLE_X + 0.02, kz = tz - 0.34;
    cylinder(M.brassBell, kx, top + 0.045, kz, 0.09, 0.09, 0, 0, 0, false);
    cylinder(M.brassBell, kx, top + 0.095, kz, 0.105, 0.018, 0, 0, 0, false);
    cylinder(M.incenseAsh, kx, top + 0.102, kz, 0.078, 0.016, 0, 0, 0, false);
    for (let f = 0; f < 3; f++) {
      const fa = (f / 3) * Math.PI * 2;
      cylinder(M.brassBell, kx + Math.cos(fa) * 0.065, top + 0.016, kz + Math.sin(fa) * 0.065,
        0.014, 0.032, 0, 0, 0, false);
    }
    const sticks = [
      { dx: 0.010, dz: -0.008, rx: 0.14, rz: 0.06 },
      { dx: -0.012, dz: 0.004, rx: -0.10, rz: 0.12 },
      { dx: 0.004, dz: 0.014, rx: 0.08, rz: -0.11 },
    ];
    for (const s of sticks) {
      const h = 0.17;
      cylinder(M.incenseStick, kx + s.dx, top + 0.102 + h / 2, kz + s.dz, 0.0075, h, 0, s.rx, s.rz, false);
      cylinder(M.candleFlame, kx + s.dx + Math.sin(s.rz) * h * 0.35, top + 0.102 + h + 0.01,
        kz + s.dz - Math.sin(s.rx) * h * 0.35, 0.006, 0.014, 0, 0, 0, false);
    }

    // Warisōsoku — brass candlestick and a lit stick of wax, left of the kōro.
    const cx = TABLE_X - 0.58, cz = tz - 0.30;
    cylinder(M.brassBell, cx, top + 0.03, cz, 0.045, 0.06, 0, 0, 0, false);
    cylinder(M.goldGiboshi, cx, top + 0.065, cz, 0.055, 0.016, 0, 0, 0, false);
    cylinder(M.candleWax, cx, top + 0.15, cz, 0.016, 0.15, 0, 0, 0, false);
    cylinder(M.candleFlame, cx, top + 0.24, cz, 0.012, 0.055, 0, 0, 0, false);

    // Orin (おりん) — singing bowl on a vermilion cushion, wooden bachi beside it.
    const bx = TABLE_X + 0.55, bz = tz - 0.28;
    cylinder(M.lacquerVermilion, bx, top + 0.018, bz, 0.09, 0.036, 0, 0, 0, false);
    emit(G.dome, M.brassBell, bx, top + 0.07, bz, 0.16, 0.09, 0.16, Math.PI, 0, 0, false);
    cylinder(M.templeWood, bx + 0.16, top + 0.012, bz + 0.02, 0.01, 0.15, 0, 0, Math.PI / 2, false);
    cylinder(M.templeWoodLight, bx + 0.23, top + 0.016, bz + 0.02, 0.018, 0.03, 0, 0, Math.PI / 2, false);

    // Chabana — celadon vase with a small bamboo spray, far left.
    const vx = TABLE_X - 0.92, vz = tz - 0.42;
    cylinder(M.celadon, vx, top + 0.07, vz, 0.038, 0.14, 0, 0, 0, false);
    cylinder(M.celadon, vx, top + 0.145, vz, 0.032, 0.02, 0, 0, 0, false);
    cylinder(M.bambooGreen, vx + 0.01, top + 0.26, vz, 0.008, 0.22, 0, 0.18, 0.08, false);
    puffFoliage(M.bambooLeaf, vx + 0.02, top + 0.36, vz, 0.16, 0.18, 0.16,
      { seed: 91, count: 7, cardScale: 0.18 });

    // Mizutama — offering cup of water, far right.
    const wx = TABLE_X + 0.92, wz = tz - 0.40;
    cylinder(M.celadon, wx, top + 0.035, wz, 0.04, 0.07, 0, 0, 0, false);
    cylinder(M.water, wx, top + 0.068, wz, 0.032, 0.012, 0, 0, 0, false);

    // Folded sutra booklet (orihon) and juzu prayer beads, mid-front.
    box(M.palaceDoorWood, TABLE_X - 0.22, top + 0.012, tz - 0.12, 0.13, 0.022, 0.09, 0.35, 0, 0, false);
    box(M.shideWhite, TABLE_X - 0.215, top + 0.018, tz - 0.118, 0.11, 0.012, 0.078, 0.35, 0, 0, false);
    emit(G.ring, M.goldGiboshi, TABLE_X + 0.20, top + 0.012, tz - 0.14, 0.13, 0.13, 0.13, Math.PI / 2, 0.4, 0, false);
    box(M.lacquerVermilion, TABLE_X + 0.265, top + 0.01, tz - 0.12, 0.012, 0.008, 0.05, 0.5, 0, 0, false);

    // Shinto rice offering — small dish with a mound, left of the kōro.
    cylinder(M.shideWhite, TABLE_X - 0.28, top + 0.01, tz - 0.42, 0.05, 0.012, 0, 0, 0, false);
    emit(G.sphere, M.shideWhite, TABLE_X - 0.28, top + 0.032, tz - 0.42, 0.055, 0.032, 0.055, 0, 0, 0, false);

    // Warm pool on the marble from the candle and the incense embers.
    palaceTableLight = new THREE.PointLight(0xffaa66, 2.4, 5.2, 2.1);
    palaceTableLight.position.set(kx, top + 0.22, kz);
    scene.add(palaceTableLight);

    buildIncenseSmoke(kx, top + 0.28, kz);
  }

  // --- Celestial Carpets ---
  //
  // Twelve millimetres proud of the checker slab: clear of its top face so the
  // depth test never has to arbitrate, and far under the half-metre ledge the
  // ground snap steps onto, so a rug stays something you walk over.
  const RUG_T = 0.05;
  const rugY = FLOOR_Y + 0.012 - RUG_T / 2;
  const roundRug = (rx2, rz2, r, y0 = rugY) =>
    emit(G.disc, M.carpetRound, rx2, y0, rz2, r * 2, RUG_T, r * 2, 0, 0, 0, false);
  // A runner is a row of square stamps, the way a woven one repeats its medallion.
  const runnerRug = (rx2, rz2, w, d) => {
    const n = Math.max(1, Math.round(Math.max(w, d) / Math.min(w, d)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      if (w >= d) box(M.carpetPanel, rx2 + t * w, rugY, rz2, w / n, RUG_T, d, 0, 0, 0, false);
      else box(M.carpetPanel, rx2, rugY, rz2 + t * d, w, RUG_T, d / n, 0, 0, 0, false);
    }
  };

  runnerRug(x, PALACE_Z + 5.85, 4.6, 2.0);                       // vestibule
  roundRug(x, PALACE_Z + 2.55, 1.85);                            // hall, on axis
  roundRug(x, PALACE_Z - 3.2, 2.35, SUMMIT_Y + 0.612 - RUG_T / 2); // under the throne
  for (const side of [-1, 1]) {
    roundRug(x + side * 4.2, PALACE_Z + 2.55, 1.6);
    // Golden incense urns off the axis, one at each flanking medallion's centre.
    cylinder(M.palaceGold, x + side * 4.2, SUMMIT_Y + 0.7, PALACE_Z + 2.55, 0.65, 1.0, 0, 0, 0, true);
    cylinder(M.lanternGlow, x + side * 4.2, SUMMIT_Y + 1.3, PALACE_Z + 2.55, 0.35, 0.25, 0, 0, 0, false);
    runnerRug(x + side * 5.25, PALACE_Z, 3.6, 2.4);              // passage to the wing
  }

  // --- Flanking Wing Pavilions (Walkable Rooms, R = 4.2m) ---
  //
  // Same fix as the rotunda: the bays sit on the chords *between* the columns
  // with their width tangent, so the pavilion is a room and not a ring of posts.
  const WEST_X = x - 10.5;
  const EAST_X = x + 10.5;
  const buildWing = (WX, openIdx, opts = {}) => {
    for (let w = 0; w < 8; w++) {
      const wa = (w / 8) * Math.PI * 2;
      if (w !== openIdx) {
        const wx = WX + Math.cos(wa) * 4.2;
        const wz = PALACE_Z + Math.sin(wa) * 4.2;
        cylinder(M.palaceWhite, wx, SUMMIT_Y + 2.1, wz, 0.45, 4.2, 0, 0, 0, true);
        cylinder(M.palaceGold, wx, SUMMIT_Y + 4.15, wz, 0.55, 0.3, 0, 0, 0, true);
      }
      // Skip the two bays flanking the doorway, so the opening is a full 90°.
      if (w === openIdx || w === (openIdx + 7) % 8) continue;
      const ma = ((w + 0.5) / 8) * Math.PI * 2;
      const mx = WX + Math.cos(ma) * 4.2;
      const mz = PALACE_Z + Math.sin(ma) * 4.2;
      emit(wingPanelGeo, M.palaceWhite, mx, SUMMIT_Y + 2.05, mz, 1, 1, 1, 0, Math.PI / 2 - ma, 0, true);
      box(M.palaceGold, mx, FLOOR_Y + 0.26, mz, 0.5, 0.52, 3.5, -ma, 0, 0, true);
      box(M.palaceGold, mx, SUMMIT_Y + 3.94, mz, 0.5, 0.28, 3.5, -ma, 0, 0, false);
      roundWindow(mx, SUMMIT_Y + 2.1, mz, 0.44, ma);
    }
    emit(G.dome, M.palaceWhite, WX, SUMMIT_Y + 4.1, PALACE_Z, 8.8, 4.8, 8.8, 0, 0, 0, false);
    emit(G.dome, M.palaceVaultSmall, WX, SUMMIT_Y + 4.04, PALACE_Z, 8.4, 4.6, 8.4, 0, 0, 0, false);
    cylinder(M.palaceGold, WX, SUMMIT_Y + 7.4, PALACE_Z, 0.22, 2.2, 0, 0, 0, false);
    // Each wing keeps its own small chandelier under the cupola, hung clear of
    // head height: the cupola only springs at 184.1, so it cannot go much higher.
    cylinder(M.palaceGold, WX, SUMMIT_Y + 4.0, PALACE_Z, 0.07, 0.9, 0, 0, 0, false);
    emit(G.hoop, M.palaceGold, WX, SUMMIT_Y + 3.5, PALACE_Z, 2.3, 2.3, 2.3, Math.PI / 2, 0, 0, false);
    // A room with the real Earth globe wants soft, even light to see the
    // continents by — a dimmer clone of the shared glow keeps this cupola's
    // lanterns from blooming into the blinding hotspot the full-brightness
    // material makes directly overhead. Dark albedo so a colocated PointLight
    // cannot relight the glass into a white bloom disc.
    const glow = opts.dim ? (globeRoomGlow = M.chandelierGlow.clone()) : M.chandelierGlow;
    if (opts.dim) {
      glow.color.setHex(0x3a2a18);
      glow.emissiveIntensity = M.chandelierGlow.emissiveIntensity * 0.18;
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      hangLantern(WX + Math.cos(a) * 1.15, SUMMIT_Y + 3.45, PALACE_Z + Math.sin(a) * 1.15, 0.62, glow);
    }
    emit(G.sphere, glow, WX, SUMMIT_Y + 3.6, PALACE_Z, 0.62, 0.62, 0.62, 0, 0, 0, false);
    roundRug(WX, PALACE_Z, 2.9);
  };
  buildWing(WEST_X, 0, { dim: true }); // doorway faces east, back to the rotunda — globe room
  buildWing(EAST_X, 4);   // doorway faces west

  // Soft chandelier light for the globe room. Cool-white and low: warm 17-candela
  // from a metre above the sphere is what turned the NASA oceans black.
  // Offset toward the doorway so the lamp is still the chandelier's, but it
  // lights the face you walk in on instead of punching a white cap on the pole.
  globeRoomLight = new THREE.PointLight(0xf0e6d4, 2.4, 8.5, 2.0);
  globeRoomLight.position.set(WEST_X + 0.85, SUMMIT_Y + 3.05, PALACE_Z);
  scene.add(globeRoomLight);

  // West Room terrestrial globe (mappemonde) — stand stays in the kit so it
  // collides; the sphere itself is a dedicated mesh so it can spin on its tilt.
  cylinder(M.palaceGold, WEST_X, SUMMIT_Y + 0.6, PALACE_Z, 0.8, 0.8, 0, 0, 0, true);
  cylinder(M.palaceGoldFloor, WEST_X, SUMMIT_Y + 1.05, PALACE_Z, 0.62, 0.16, 0, 0, 0, false);
  buildDeskGlobe(WEST_X, SUMMIT_Y + 1.92, PALACE_Z, 0.74);

  // East Room Table — a round maki-e lacquer table on six cabriole legs, in
  // place of the old water font.
  //
  // Every round part here is G.disc (48 sides) rather than the 16-sided G.cyl:
  // at two metres across, sixteen sides read as a visible hexadecagon, which is
  // most of why the old font looked like a stack of drums. The silhouette is
  // legs and open air instead of one solid mass, and the gilt is confined to
  // thin mouldings on the profile — untextured gold over a large flat face is
  // what turns to mustard under this room's lamp.
  {
    const ET_X = EAST_X, ET_Z = PALACE_Z;
    const ET_TOP = SUMMIT_Y + 0.86;   // the lacquer's top face
    const disc = (mat, dy, r, h, prop = false) =>
      emit(G.disc, mat, ET_X, SUMMIT_Y + dy, ET_Z, r * 2, h, r * 2, 0, 0, 0, prop);
    const flatHoop = (dy, dia) =>
      emit(G.hoop, M.palaceGold, ET_X, SUMMIT_Y + dy, ET_Z, dia, dia, dia,
        Math.PI / 2, 0, 0, false);

    // Slab, the gilt bead wrapping its edge, and the chamfer beneath.
    disc(M.makieLacquer, 0.8325, 1.00, 0.055, true);
    flatHoop(0.826, 2.03);
    disc(M.tableLacquer, 0.780, 0.95, 0.050, false);
    disc(M.goldGiboshi, 0.743, 0.80, 0.024, false);

    // Apron, banded top and bottom, with carved brackets around its face.
    // Yaw of -a puts a box's local +X on the outward normal, the same frame
    // the rotunda's wall panels and porthole bars are placed in.
    disc(M.tableLacquer, 0.666, 0.72, 0.130, true);
    disc(M.goldGiboshi, 0.600, 0.735, 0.022, false);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      box(M.palaceGold, ET_X + Math.cos(a) * 0.725, SUMMIT_Y + 0.666,
        ET_Z + Math.sin(a) * 0.725, 0.035, 0.075, 0.05, -a, 0, 0, false);
    }

    // Cabriole legs. One quadratic Bézier in the (radius, height) plane gives
    // the knee its bulge and the ankle its draw-in; the stretcher hoop is
    // placed by evaluating that same curve, so it cannot drift off the legs.
    const legR = t => (1 - t) * (1 - t) * 0.62 + 2 * (1 - t) * t * 0.99 + t * t * 0.80;
    const legY = t => (1 - t) * (1 - t) * 0.600 + 2 * (1 - t) * t * 0.400 + t * t * 0.225;
    const legW = t => 0.056 + t * (0.028 - 0.056) + 0.013 * Math.sin(Math.PI * t);
    const SEG = 6;
    for (let i = 0; i < 6; i++) {
      // Offset by 30° so no leg stands dead centre in the doorway view.
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let s = 0; s < SEG; s++) {
        const t0 = s / SEG, t1 = (s + 1) / SEG;
        branch(M.tableLacquer,
          ET_X + ca * legR(t0), SUMMIT_Y + legY(t0), ET_Z + sa * legR(t0),
          ET_X + ca * legR(t1), SUMMIT_Y + legY(t1), ET_Z + sa * legR(t1),
          legW(t0), legW(t1), false);
      }
      // Gilt shoe, sunk a few millimetres into the floor so no gap shows.
      cylinder(M.palaceGold, ET_X + ca * legR(1), SUMMIT_Y + 0.222,
        ET_Z + sa * legR(1), 0.042, 0.055, 0, 0, 0, false);
    }
    const ST = 0.88;   // stretcher sits at the ankles, not across the knees
    flatHoop(legY(ST), legR(ST) * 2);

    // Bonsai (盆栽) — a moyogi pine in a shallow unglazed pot, set well
    // off-centre so the maki-e medallion still reads. The asymmetry is the
    // point of the display, not a compromise.
    const px = ET_X + 0.40, pz = ET_Z - 0.18, top = ET_TOP;
    // Pot: wide and shallow on four small feet. A deep box reads as a crate;
    // the whole look of a bonsai pot is that the tree overhangs it.
    for (const fx of [-0.17, 0.17]) {
      for (const fz of [-0.11, 0.11]) {
        box(M.bonsaiPot, px + fx, top + 0.014, pz + fz, 0.06, 0.028, 0.06, 0, 0, 0, false);
      }
    }
    box(M.bonsaiPot, px, top + 0.063, pz, 0.44, 0.072, 0.32, 0, 0, 0, false);
    box(M.bonsaiPotGlaze, px, top + 0.107, pz, 0.475, 0.026, 0.355, 0, 0, 0, false);
    box(M.bonsaiSoil, px, top + 0.116, pz, 0.40, 0.016, 0.28, 0, 0, 0, false);
    emit(G.dome, M.bonsaiSoil, px - 0.02, top + 0.120, pz, 0.32, 0.055, 0.23, 0, 0, 0, false);
    // Moss cushions and a suiseki accent stone on the soil.
    emit(G.dome, M.bonsaiMoss, px + 0.12, top + 0.124, pz + 0.06, 0.15, 0.030, 0.11, 0, 0, 0, false);
    emit(G.dome, M.bonsaiMoss, px - 0.14, top + 0.122, pz - 0.05, 0.11, 0.026, 0.09, 0, 0, 0, false);
    emit(G.dome, M.bonsaiMoss, px + 0.02, top + 0.126, pz - 0.08, 0.10, 0.024, 0.08, 0, 0, 0, false);
    box(M.stoneLantern, px + 0.16, top + 0.140, pz - 0.07, 0.075, 0.055, 0.055, 0.6, 0.2, 0.3, false);

    // Trunk: a stout nebari flaring into an S of three tapering stages, with
    // two branches carrying the lower pads. Pine bark, not incense-stick brown.
    const k0 = [px - 0.05, top + 0.12, pz + 0.03];
    const k1 = [px + 0.02, top + 0.22, pz - 0.02];
    const k2 = [px - 0.03, top + 0.31, pz + 0.02];
    const k3 = [px + 0.01, top + 0.38, pz - 0.01];
    emit(G.dome, M.treeTrunk, px - 0.05, top + 0.125, pz + 0.03, 0.14, 0.05, 0.14, 0, 0, 0, false);
    branch(M.treeTrunk, ...k0, ...k1, 0.048, 0.034, false);
    branch(M.treeTrunk, ...k1, ...k2, 0.034, 0.024, false);
    branch(M.treeTrunk, ...k2, ...k3, 0.024, 0.014, false);
    branch(M.treeTrunk, px + 0.01, top + 0.235, pz - 0.015,
      px + 0.20, top + 0.265, pz - 0.07, 0.022, 0.010, false);
    branch(M.treeTrunk, px - 0.02, top + 0.320, pz + 0.015,
      px - 0.19, top + 0.345, pz + 0.06, 0.018, 0.009, false);

    // Three clipped pads — an odd number, and dense: a pad is a solid mass of
    // needles read from across the room, so a handful of small cards reads as
    // a bare twig. Only lightly flattened, so each pad keeps its own volume.
    puffFoliage(M.pineFoliage, px + 0.21, top + 0.295, pz - 0.075, 0.23, 0.085, 0.20,
      { seed: 151, count: 16, cardScale: 0.95, flatten: 0.35 });
    puffFoliage(M.pineFoliage, px - 0.20, top + 0.375, pz + 0.065, 0.20, 0.075, 0.17,
      { seed: 152, count: 14, cardScale: 0.95, flatten: 0.35 });
    puffFoliage(M.pineFoliage, px + 0.02, top + 0.425, pz - 0.01, 0.24, 0.095, 0.21,
      { seed: 153, count: 18, cardScale: 0.95, flatten: 0.30 });
  }

  // Covered passages joining the rotunda to the wings
  for (const WX of [WEST_X, EAST_X]) {
    const px = (x + WX) / 2;
    box(M.palaceWhite, px, SUMMIT_Y + 4.2, PALACE_Z, 3.5, 0.4, 5.2, 0, 0, 0, false);
    box(M.palaceGold, px, SUMMIT_Y + 4.44, PALACE_Z, 3.7, 0.16, 5.4, 0, 0, 0, false);
    for (const side of [-1, 1]) {
      cylinder(M.palaceWhite, px, SUMMIT_Y + 2.0, PALACE_Z + side * 2.3, 0.3, 3.8, 0, 0, 0, true);
      cylinder(M.palaceGold, px, SUMMIT_Y + 3.95, PALACE_Z + side * 2.3, 0.38, 0.26, 0, 0, 0, true);
    }
  }

  // 6. Floating Cloud Layers in the Sky — a collar around and below the
  // plaza, never through it (transparent puffs on the damier washed the tiles
  // white).
  buildSkyClouds(x, z, {
    altitude: SUMMIT_Y - 2,
    count: 22,
    radius: 52,
    plazaRadius: PLATFORM_R,
    floorY: SUMMIT_Y + 0.20,
  });

  // 7. Register Interactive Climbing & Teleport Spots
  furnitureInteractions.push({
    type: 'towerAscent',
    label: "Escalader la Tour Céleste vers le Paradis  (E)",
    x: x, y: 1.2, z: z + 8.5,
    centerX: x, centerZ: z + 8.5,
    approachY: 0.85,
    yaw: 0,
    halfWidth: 3.5, halfDepth: 3.5,
    triggerDistance: 3.2,
    occupied: false,
  });

  furnitureInteractions.push({
    type: 'towerDescent',
    label: "Redescendre sur Terre au Sanctuaire  (E)",
    x: x, y: SUMMIT_Y + 0.7, z: z + 24.5,
    centerX: x, centerZ: z + 24.5,
    approachY: 180.20,
    yaw: Math.PI,
    halfWidth: 3.5, halfDepth: 3.5,
    triggerDistance: 3.2,
    occupied: false,
  });

  furnitureInteractions.push({
    type: 'sit',
    label: "Méditer dans le Palais Céleste  (E)",
    x: x, y: 181.1, z: PALACE_Z - 3.2,
    centerX: x, centerZ: PALACE_Z - 3.2,
    approachY: 180.20,
    yaw: Math.PI,
    halfWidth: 1.5, halfDepth: 1.5,
    triggerDistance: 1.5,
    occupied: false,
  });
}

// ---------------------------------------------------------------------------
// 11. Sakura Falling Petals Particle System
// ---------------------------------------------------------------------------
const PETAL_COUNT = 450;
const petalGeo = new THREE.PlaneGeometry(0.16, 0.20);
// Untextured, these quads read as pink confetti rectangles the moment one drifts
// close to the camera. Same petal the blossoms are built from, alpha-tested down
// to its own outline.
const petalT = canvasTexture((() => {
  const c = makeCanvas(64);
  const g = c.getContext('2d');
  g.translate(32, 58);
  drawSakuraPetal(g, 52, 24, '#ff9dbb', '#ffd0e0');
  return c;
})());
const petalMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  map: petalT,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.92,
  alphaTest: 0.35,
  depthWrite: false,
});
const petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT);
const petalData = [];
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < PETAL_COUNT; i++) {
    const x = (Math.random() - 0.5) * 140;
    const y = Math.random() * 26 + 1;
    const z = (Math.random() - 0.5) * 160 + 20;
    const speedY = 0.6 + Math.random() * 0.8;
    const speedX = 0.4 + Math.random() * 0.6;
    const rotSpeed = (Math.random() - 0.5) * 2.5;
    petalData.push({ x, y, z, speedY, speedX, rotSpeed, rot: Math.random() * Math.PI * 2 });

    _p.set(x, y, z);
    _e.set(Math.random(), Math.random(), Math.random());
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    petalMesh.setMatrixAt(i, _m);
  }
  petalMesh.instanceMatrix.needsUpdate = true;
  scenery.add(petalMesh);
}

function tickSakuraPetals(dt, t) {
  const gust = .65 * Math.sin(t * .81) + .36 * Math.sin(t * 1.43);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < PETAL_COUNT; i++) {
    const p = petalData[i];
    p.y -= p.speedY * (1 + .26 * Math.sin(p.rot)) * dt;
    p.x += (p.speedX + Math.sin(p.y * .4 + i) * .5 + gust * (.7 + .3 * Math.cos(p.z * .16))) * dt;
    p.z += Math.cos(p.y * 0.3 + i) * 0.4 * dt;
    p.rot += p.rotSpeed * dt;

    if (p.y < 0.1) {
      p.y = 22 + Math.random() * 6;
      p.x = (Math.random() - 0.5) * 140;
      p.z = (Math.random() - 0.5) * 160 + 20;
    }

    _p.set(p.x, p.y, p.z);
    _e.set(Math.sin(p.rot), p.rot, Math.cos(p.rot * 0.7));
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    petalMesh.setMatrixAt(i, _m);
  }
  petalMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// 11. Sacred Koi Pond (神池)
// ---------------------------------------------------------------------------
const pondMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(POND_W, POND_D, 32, 32),
  M.water
);
pondMesh.rotation.x = -Math.PI / 2;
pondMesh.position.set(0, POND_WATER_Y, POND_Z);
scenery.add(pondMesh);

// Pond bed is scenery only. As a kit prop it is a 38×28 m wall: resolveWalls
// has no "standing above" test, so anyone on the pier/bridge is shoved back.
{
  const pondBed = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 28), M.pondBed);
  pondBed.position.set(0, -0.6, POND_Z);
  pondBed.receiveShadow = true;
  scenery.add(pondBed);
}
{
  const rimGap = LANDING_W / 2 + 0.1;
  const rimHalf = 19;
  const segW = rimHalf - rimGap;
  const segX = rimGap + segW / 2;
  box(M.stonePaver, -segX, 0.42, POND_Z0 - 0.5, segW, 0.4, 1.8, 0, 0, 0, true);
  box(M.stonePaver,  segX, 0.42, POND_Z0 - 0.5, segW, 0.4, 1.8, 0, 0, 0, true);
  box(M.stonePaver, -segX, 0.42, POND_Z1 + 0.5, segW, 0.4, 1.8, 0, 0, 0, true);
  box(M.stonePaver,  segX, 0.42, POND_Z1 + 0.5, segW, 0.4, 1.8, 0, 0, 0, true);
}
box(M.stonePaver, -18.5, 0.42, POND_Z, 1.8, 0.4, 28, 0, 0, 0, true);
box(M.stonePaver, 18.5, 0.42, POND_Z, 1.8, 0.4, 28, 0, 0, 0, true);

// Stepping stones and water lily pads
const lilyMat = new THREE.MeshStandardMaterial({ color: 0x366838, roughness: 0.6 });
const lotusFlowerMat = new THREE.MeshStandardMaterial({ color: 0xff88aa, roughness: 0.5 });
for (let l = 0; l < 24; l++) {
  const lx = (Math.random() - 0.5) * 30;
  const lz = 32 + (Math.random() - 0.5) * 20;
  if (Math.abs(lx) < 2.8) continue; // Keep under the bridge clear
  cylinder(lilyMat, lx, 0.51, lz, 0.4 + Math.random() * 0.35, 0.02, Math.random() * Math.PI, 0, 0, false);
  if (l % 3 === 0) {
    cylinder(lotusFlowerMat, lx, 0.56, lz, 0.18, 0.12, 0, 0, 0, false);
  }
}

// ---------------------------------------------------------------------------
// 12. Main Ground, Sando Path & Parking Lot
// ---------------------------------------------------------------------------
// Main garden lawn terrain
// The lawn is one 280×320 m plane: it needs its own tiling (≈2.8 m per tile),
// far denser than the moss caps that share M.mossGrass' texture.
const lawnGrass = tex('./textures/la/grass_diffuse.jpg', 100, 114);
const mainGround = new THREE.Mesh(
  new THREE.PlaneGeometry(280, 320),
  new THREE.MeshStandardMaterial({
    color: 0x5f7d46, roughness: 0.94, metalness: 0.02, map: lawnGrass,
  })
);
mainGround.rotation.x = -Math.PI / 2;
mainGround.position.set(0, 0, 50);
mainGround.receiveShadow = true;
scenery.add(mainGround);

// Sando split around the pond: the 140 m slab used to run underwater.
function sandoRun(z0, z1) {
  const z = (z0 + z1) / 2;
  const d = z1 - z0;
  box(M.stonePaver, SANDO_X, SANDO_Y, z, SANDO_W, SANDO_H, d, 0, 0, 0, false);
  // Ishidatami kerbs. Flagged as props they become a pair of 50–60 m walls
  // that trap you on the sando — you cannot step onto the lawn at all.
  box(M.stoneLantern, -2.9, 0.14, z, 0.5, 0.26, d, 0, 0, 0, false);
  box(M.stoneLantern, 2.9, 0.14, z, 0.5, 0.26, d, 0, 0, 0, false);
}
sandoRun(SANDO_AXIS_Z0, SANDO_SOUTH_Z1);
sandoRun(SANDO_NORTH_Z0, SANDO_AXIS_Z1);

// Double row of stone lanterns along the Sando. `y = 0` is the lawn plane;
// 0.15 left a hand of daylight under every kiso.
for (let z = -20; z <= 90; z += 9) {
  if (z > 16 && z < 50) continue; // pond + bridge crossing
  buildStoneLantern(-3.8, 0, z, 1.0, 0);
  buildStoneLantern(3.8, 0, z, 1.0, Math.PI);
}
buildStoneLantern(-3.8, 0, 48.2, 1.0, 0);
buildStoneLantern(3.8, 0, 48.2, 1.0, Math.PI);

// Parking lot (Z: -100 to -24). Perpendicular stalls: dividers run along Z
// (stall depth), 4.2 m apart on X. buildCar is +X-forward, so yaw π/2 puts
// the length down the stall, toward the torii.
const PARK_BAY_PITCH = 4.2;
const PARK_BAY_DEPTH = 6.0;
const PARK_BAY_Z = -50;
const PARK_LINE_I0 = -5;
const PARK_YAW = Math.PI / 2;
const parkingGround = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 90),
  M.asphalt
);
parkingGround.rotation.x = -Math.PI / 2;
parkingGround.position.set(0, 0.05, -65);
parkingGround.receiveShadow = true;
scenery.add(parkingGround);

for (let i = PARK_LINE_I0; i <= 5; i++) {
  box(M.parkingLine, i * PARK_BAY_PITCH, 0.08, PARK_BAY_Z, 0.15, 0.02, PARK_BAY_DEPTH, 0, 0, 0, false);
}

function parkBayX(k) {
  return (PARK_LINE_I0 + k + 0.5) * PARK_BAY_PITCH;
}

// ---------------------------------------------------------------------------
// 13. Assemble the Shinto Shrine Complex
// ---------------------------------------------------------------------------
// Grand Entrance Torii
const grandToriiPerch = buildTorii(0, 0.1, -22, 1.15);

// Chōzuya Purification Pavilion
buildChozuya(-9.5, 0.15, 12);

// Taiko-bashi Arched Red Bridge across pond
buildTaikoBashi();

// Main Haiden Shrine Hall
buildMainShrine(0, 0.15, 95);

// Five-Story Pagoda
buildPagoda(-26, 0.15, 82);

// Zen Rock Garden
buildZenGarden(ZEN_X, ZEN_Y, ZEN_Z, ZEN_W, ZEN_D);

// Ema rack
buildEmaRack(8.5, 0.15, 65, -0.4);

// Flora Placement
// Sakura trees flanking Sando, pond and shrine
buildSakuraTree(-12, 0.1, -10, 1.1);
buildSakuraTree(12, 0.1, -12, 1.15);
buildSakuraTree(-14, 0.1, 8, 1.2, true);
buildSakuraTree(14, 0.1, 14, 1.1);
buildSakuraTree(-16, 0.1, 48, 1.25);
buildSakuraTree(16, 0.1, 52, 1.2, true);
buildSakuraTree(-38, 0.1, 92, 1.3);
buildSakuraTree(38, 0.1, 96, 1.25);
buildSakuraTree(-18, 0.1, 115, 1.2);
buildSakuraTree(18, 0.1, 115, 1.15, true);

// Japanese Black Pines
buildJapanesePine(-10, 0.1, 26, 1.2);
buildJapanesePine(10, 0.1, 38, 1.15);
buildJapanesePine(-32, 0.1, 65, 1.3);
buildJapanesePine(36, 0.1, 62, 1.25);

// Autumn Maples (Momiji)
buildMomijiMaple(-8, 0.1, 44, 1.0);
buildMomijiMaple(8, 0.1, 22, 1.1);
buildMomijiMaple(-20, 0.1, 75, 1.15);
buildMomijiMaple(20, 0.1, 72, 1.1);

// Dense Bamboo Groves
buildBambooGrove(-48, 0.1, 40, 35, 12);
buildBambooGrove(48, 0.1, 45, 35, 12);
buildBambooGrove(-45, 0.1, 100, 30, 10);
buildBambooGrove(45, 0.1, 100, 30, 10);
buildBambooGrove(0, 0.1, 135, 45, 16);

// Celestial Cloud Tower & White Palace Sanctuary (Ascension to Heaven)
buildCelestialTowerAndSanctuary(55, 0.15, 15);
// After the palace: its plaza planters and the meditation-table chabana
// push into the same card list as the grove, so one flush covers them all.
flushFoliageCards();

// ---------------------------------------------------------------------------
// 14. Vehicles & Return Car on Parking Lot
// ---------------------------------------------------------------------------
// Arrival cinematic mesh only — never left parked on the lot. The shrine is
// far from the airport, so no airliner belongs on this asphalt.
function buildSimpleAirliner() {
  const g = new THREE.Group();
  // Fuselage
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 34, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
  fuse.rotation.x = Math.PI / 2;
  fuse.position.y = 3.5;
  g.add(fuse);
  // Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.0, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
  nose.position.set(0, 3.5, -17);
  g.add(nose);
  // Wings
  const wing = new THREE.Mesh(new THREE.BoxGeometry(32, 0.4, 5.5), new THREE.MeshStandardMaterial({ color: 0xe0e5ec, roughness: 0.4 }));
  wing.position.set(0, 3.0, 0);
  g.add(wing);
  // Tail fin
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.2, 4.0), new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.35 }));
  tail.position.set(0, 6.0, 15);
  g.add(tail);
  return g;
}

// Parked scenery cars — one per stall, centred between the painted dividers.
// Bays 4–5 (around x = 0) stay empty so the walk toward the torii is clear.
const car1 = buildCar('sedan', 0xe8eef5, { metallic: true });
car1.position.set(parkBayX(1), 0.1, PARK_BAY_Z);
car1.rotation.y = PARK_YAW;
world.add(car1);

const car2 = buildCar('suv', 0x1e242c, { metallic: false });
car2.position.set(parkBayX(2), 0.1, PARK_BAY_Z);
car2.rotation.y = PARK_YAW;
world.add(car2);

const car3 = buildCar('coupe', 0xb82828, { metallic: true });
car3.position.set(parkBayX(7), 0.1, PARK_BAY_Z);
car3.rotation.y = PARK_YAW;
world.add(car3);

// Turn off headlights, DRLs and taillights of all parked scenery cars
function turnOffCarLights(car) {
  car.traverse(child => {
    if (child.isMesh && child.material) {
      if (Array.isArray(child.material)) {
        child.material = child.material.map(m => {
          const cloned = m.clone();
          if (cloned.emissive) {
            cloned.emissive.set(0x000000);
            cloned.emissiveIntensity = 0;
          }
          return cloned;
        });
      } else {
        const cloned = child.material.clone();
        if (cloned.emissive) {
          cloned.emissive.set(0x000000);
          cloned.emissiveIntensity = 0;
        }
        child.material = cloned;
      }
    }
  });
}
turnOffCarLights(car1);
turnOffCarLights(car2);
turnOffCarLights(car3);

// The Interactive Return Car ("Retour à LA")
const RETURN_CAR_X = parkBayX(8);
const RETURN_CAR_Y = 0.1;
const RETURN_CAR_Z = PARK_BAY_Z;
const RETURN_CAR_YAW = PARK_YAW;

const returnCar = buildCar('sedan', 0x223c58, { metallic: true });
returnCar.position.set(RETURN_CAR_X, RETURN_CAR_Y, RETURN_CAR_Z);
returnCar.rotation.y = RETURN_CAR_YAW;
world.add(returnCar);

// Keep returnCar's headlights, DRL and taillights bright and powered
returnCar.traverse(child => {
  if (child.isMesh && child.material) {
    if (Array.isArray(child.material)) {
      child.material = child.material.map(m => m.clone());
    } else {
      child.material = child.material.clone();
      if (child.material.emissive) {
        child.material.emissiveIntensity = Math.max(1.6, child.material.emissiveIntensity || 1.6);
      }
    }
  }
});

// Hazard Indicator (clignotants / warning) lights on returnCar
const indicatorMat = new THREE.MeshStandardMaterial({
  color: 0xffaa22,
  emissive: 0xff7700,
  emissiveIntensity: 4.0,
  roughness: 0.15,
  metalness: 0.1,
});

// Front turn signals (left & right)
const geomFrontInd = new THREE.BoxGeometry(0.10, 0.07, 0.22);
const indFL = new THREE.Mesh(geomFrontInd, indicatorMat);
indFL.position.set(2.46, 0.79, 0.68);
returnCar.add(indFL);

const indFR = new THREE.Mesh(geomFrontInd, indicatorMat);
indFR.position.set(2.46, 0.79, -0.68);
returnCar.add(indFR);

// Rear turn signals (left & right)
const geomRearInd = new THREE.BoxGeometry(0.10, 0.07, 0.22);
const indRL = new THREE.Mesh(geomRearInd, indicatorMat);
indRL.position.set(-2.50, 0.88, 0.70);
returnCar.add(indRL);

const indRR = new THREE.Mesh(geomRearInd, indicatorMat);
indRR.position.set(-2.50, 0.88, -0.70);
returnCar.add(indRR);

// Side mirror repeater indicators
const geomMirrorInd = new THREE.BoxGeometry(0.12, 0.035, 0.045);
const indML = new THREE.Mesh(geomMirrorInd, indicatorMat);
indML.position.set(0.72, 1.09, 1.02);
returnCar.add(indML);

const indMR = new THREE.Mesh(geomMirrorInd, indicatorMat);
indMR.position.set(0.72, 1.09, -1.02);
returnCar.add(indMR);

// Flashing amber point lights for realistic reflection and parking lot cast
const hazardLightF = new THREE.PointLight(0xff9900, 2.5, 9.0, 1.8);
hazardLightF.position.set(2.6, 0.82, 0);
returnCar.add(hazardLightF);

const hazardLightR = new THREE.PointLight(0xff7700, 2.5, 9.0, 1.8);
hazardLightR.position.set(-2.6, 0.90, 0);
returnCar.add(hazardLightR);

// Subtle pulsing ground waypoint ring around the return car
const returnCarRingMat = new THREE.MeshBasicMaterial({
  color: 0x5fd7ff,
  transparent: true,
  opacity: 0.35,
  side: THREE.DoubleSide,
});
const returnCarRing = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.7, 36), returnCarRingMat);
returnCarRing.rotation.x = -Math.PI / 2;
returnCarRing.position.set(RETURN_CAR_X, 0.12, RETURN_CAR_Z);
world.add(returnCarRing);

const returnCarBounds = carBounds('sedan');
const returnCarInteraction = {
  type: 'travel',
  label: 'Retour à LA',
  x: RETURN_CAR_X, y: RETURN_CAR_Y, z: RETURN_CAR_Z,
  centerX: RETURN_CAR_X, centerZ: RETURN_CAR_Z,
  approachY: RETURN_CAR_Y + 0.5,
  yaw: RETURN_CAR_YAW,
  halfWidth: returnCarBounds.length / 2,
  halfDepth: returnCarBounds.width / 2,
  triggerDistance: 1.4,
  occupied: false,
};

// ---------------------------------------------------------------------------
// 15. Night Mode Scene Architecture (Lights, Candles, Sky Lanterns, Fireflies, Moon & Stars)
// ---------------------------------------------------------------------------
const nightGroup = new THREE.Group();
scene.add(nightGroup);
nightGroup.visible = false;

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 220, 140, 0.75)');
  grad.addColorStop(0.70, 'rgba(255, 140, 30, 0.25)');
  grad.addColorStop(1, 'rgba(255, 80, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = makeGlowTexture();

function makeFireflyTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.3, 'rgba(230, 255, 100, 0.9)');
  grad.addColorStop(0.65, 'rgba(180, 255, 50, 0.35)');
  grad.addColorStop(1, 'rgba(120, 255, 20, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const fireflyTex = makeFireflyTexture();

// Starfield & Moon
const STAR_COUNT = 750;
const starGeo = new THREE.PlaneGeometry(0.55, 0.55);
const starMat = new THREE.MeshBasicMaterial({
  map: glowTex,
  color: 0xffffff,
  transparent: true,
  opacity: 0.85,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const starMesh = new THREE.InstancedMesh(starGeo, starMat, STAR_COUNT);
const starData = [];
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (let i = 0; i < STAR_COUNT; i++) {
    const radius = 180 + Math.random() * 220;
    const phi = Math.random() * Math.PI * 0.44;
    const theta = Math.random() * Math.PI * 2;
    const x = radius * Math.sin(phi) * Math.cos(theta);
    const y = radius * Math.cos(phi) + 20;
    const z = radius * Math.sin(phi) * Math.sin(theta) + 40;
    const baseScale = 0.6 + Math.random() * 1.4;
    const twinkleSpeed = 1.2 + Math.random() * 3.5;
    const phase = Math.random() * Math.PI * 2;
    starData.push({ x, y, z, baseScale, twinkleSpeed, phase });

    _p.set(x, y, z);
    _s.set(baseScale, baseScale, baseScale);
    _m.compose(_p, _q, _s);
    starMesh.setMatrixAt(i, _m);
  }
  starMesh.instanceMatrix.needsUpdate = true;
  nightGroup.add(starMesh);
}

// Full Glowing Moon
{
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(7.5, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xf4f9ff })
  );
  moonMesh.position.set(-65, 130, 240);
  nightGroup.add(moonMesh);

  const moonHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 42),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xb5d8ff,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  moonHalo.position.copy(moonMesh.position);
  moonHalo.position.z -= 1.0;
  nightGroup.add(moonHalo);
}

// Strategic light sources throughout the Shrine Precinct.
//
// These are declared as *emitters*, not as real lights. The precinct wants ~31
// of them (22 lantern candles + 9 landmarks), but WebGL shades every fragment
// against every visible light in the scene: past roughly 16 the standard
// material shaders spill registers and the frame rate collapses — measured at
// 13 fps with all of them lit, against 60 with eight. So a fixed-size pool of
// real PointLights is re-targeted every frame onto the emitters that matter
// from where the camera stands. Keeping the pool size constant is what avoids
// a shader recompile storm: three.js rebuilds every program whenever the
// number of visible lights changes.
const NIGHT_POOL_SIZE = 8;
const nightEmitters = [];
function addNightLight(x, y, z, color, intensity, distance, decay = 1.8) {
  const e = {
    pos: new THREE.Vector3(x, y, z),
    color: new THREE.Color(color),
    base: intensity,
    intensity,
    distance,
    decay,
    key: 0,
    active: false,
  };
  nightEmitters.push(e);
  return e;
}

const nightPool = [];
for (let i = 0; i < NIGHT_POOL_SIZE; i++) {
  const light = new THREE.PointLight(0xffffff, 0, 10, 1.8);
  nightGroup.add(light);
  nightPool.push({ light, emitter: null, fade: 0 });
}

const _nightCam = new THREE.Vector3();
let nightSelectTimer = 0;
function updateNightLights(dt) {
  if (!nightGroup.visible) return;
  camera.getWorldPosition(_nightCam);

  nightSelectTimer -= dt;
  if (nightSelectTimer <= 0) {
    nightSelectTimer = 0.1;
    // Rank by signed distance to each source's sphere of influence, so a candle
    // you are standing next to outranks the pagoda floodlight until you get
    // near the pagoda. Sources beyond their own reach light nothing visible;
    // their additive glow sprites keep carrying them at a distance.
    for (const e of nightEmitters) e.key = e.pos.distanceTo(_nightCam) - e.distance * 1.15;
    nightEmitters.sort((a, b) => a.key - b.key);
    for (let i = 0; i < nightEmitters.length; i++) nightEmitters[i].active = i < NIGHT_POOL_SIZE;

    // Emitters that stay in range keep the slot they already hold, so only the
    // genuinely new ones have to fade in.
    const held = new Set();
    for (const slot of nightPool) {
      if (slot.emitter && slot.emitter.active) held.add(slot.emitter);
      else slot.emitter = null;
    }
    let next = 0;
    for (const slot of nightPool) {
      if (slot.emitter) continue;
      while (next < nightEmitters.length
        && (!nightEmitters[next].active || held.has(nightEmitters[next]))) next++;
      if (next >= nightEmitters.length) break;
      slot.emitter = nightEmitters[next];
      slot.fade = 0;
      held.add(nightEmitters[next]);
      next++;
    }
  }

  for (const slot of nightPool) {
    if (!slot.emitter) { slot.light.intensity = 0; continue; }
    slot.fade = Math.min(1, slot.fade + dt * 3.5);
    slot.light.position.copy(slot.emitter.pos);
    slot.light.color.copy(slot.emitter.color);
    slot.light.distance = slot.emitter.distance;
    slot.light.decay = slot.emitter.decay;
    slot.light.intensity = slot.emitter.intensity * slot.fade;
  }
}

// Stone lanterns: a candle in every hibukuro, lighting the sando warm and low.
const sandoCandleLights = [];
{
  const n = stoneLanternSpots.length;
  const discGeo = new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xb83a0e,
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lanternDiscMesh = new THREE.InstancedMesh(discGeo, discMat, n);

  const dishMesh = new THREE.InstancedMesh(G.cyl, M.brassBell, n);
  const waxMesh = new THREE.InstancedMesh(G.cyl, M.candleWax, n);
  const flameGeo = new THREE.ConeGeometry(0.03, 0.14, 8);
  const flameMesh = new THREE.InstancedMesh(flameGeo, M.candleFlame, n);

  const haloGeo = new THREE.PlaneGeometry(0.62, 0.78);
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xc44812,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, n);

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  const _qy = new THREE.Quaternion();
  stoneLanternSpots.forEach((sp, i) => {
    const S = sp.scale;
    const r = 3.1 * S;
    _p.set(sp.x, sp.y + 0.04, sp.z);
    _q.identity();
    _s.set(r, 1, r);
    _m.compose(_p, _q, _s);
    lanternDiscMesh.setMatrixAt(i, _m);

    // Brass dish on the chūdai
    _p.set(sp.x, sp.y + 1.96 * S, sp.z);
    _s.set(0.17 * S, 0.035 * S, 0.17 * S);
    _m.compose(_p, _q, _s);
    dishMesh.setMatrixAt(i, _m);

    // White wax
    _p.set(sp.x, sp.y + 2.12 * S, sp.z);
    _s.set(0.068 * S, 0.26 * S, 0.068 * S);
    _m.compose(_p, _q, _s);
    waxMesh.setMatrixAt(i, _m);

    // Flame
    _p.set(sp.x, sp.y + 2.30 * S, sp.z);
    _s.set(S, S, S);
    _m.compose(_p, _q, _s);
    flameMesh.setMatrixAt(i, _m);

    // Halo facing the sando so the flame reads from the path
    _qy.setFromAxisAngle(_p.set(0, 1, 0), sp.x > 0 ? -Math.PI / 2 : Math.PI / 2);
    _p.set(sp.x, sp.y + 2.32 * S, sp.z);
    _s.set(S, S, S);
    _m.compose(_p, _qy, _s);
    haloMesh.setMatrixAt(i, _m);

    const toward = sp.x > 0 ? -0.3 : 0.3;
    const emitter = addNightLight(
      sp.x + toward, sp.y + 2.28 * S, sp.z,
      0xb83a0e, 6.4, 9.2, 1.9
    );
    sandoCandleLights.push({
      emitter,
      base: 6.4,
      phase: i * 0.73,
      speed: 5.4 + (i % 5) * 0.85,
    });
  });
  lanternDiscMesh.instanceMatrix.needsUpdate = true;
  dishMesh.instanceMatrix.needsUpdate = true;
  waxMesh.instanceMatrix.needsUpdate = true;
  flameMesh.instanceMatrix.needsUpdate = true;
  haloMesh.instanceMatrix.needsUpdate = true;
  nightGroup.add(lanternDiscMesh, dishMesh, waxMesh, flameMesh, haloMesh);
}

// Altar & Saisen-bako warm radiance
addNightLight(0, 2.6, 88.5, 0xff8824, 24, 15);
addNightLight(0, 3.8, 92.0, 0xff9430, 20, 16);

// Chōzuya Water Pavilion
addNightLight(-9.5, 1.8, 12, 0xff9a40, 16, 12);

// Taiko-bashi Bridge Piers & Waters
addNightLight(0, 3.4, 24, 0xff7c20, 18, 14);
addNightLight(0, 3.4, 40, 0xff7c20, 18, 14);

// Five-Story Pagoda
addNightLight(-26, 2.8, 82, 0xff8c2c, 22, 18);

// Zen Rock Garden
addNightLight(28, 2.2, 87.8, 0xff9a38, 14, 12);

// Grand Torii Gate Dramatic Uplights
addNightLight(-3.6, 0.4, -22, 0xff3814, 28, 18);
addNightLight(3.6, 0.4, -22, 0xff3814, 28, 18);

// Sky Palace wing cupolas. The rotunda's own chandelier is a permanent light
// rather than a pooled emitter — it has to carry the walled hall by day too.
// West (globe) wing: same idea — globeRoomLight, not a pool emitter. The old
// intensity-17 source sat inside the cupola glass and crushed the Earth globe.
addNightLight(65.5, 183.1, 7, 0xffc884, 12, 11);

// Celestial Tower — subdued, softer ambient lighting so the timber reads subtly at night
// without washing out into an overpowering yellow column. Sparkles carry the lively color show.
addNightLight(55, 8, 15, 0xe0c8a8, 6.0, 16);
addNightLight(55, 42, 15, 0xd0c0a0, 4.5, 14);
addNightLight(55, 85, 15, 0xd0c0a0, 4.5, 14);
addNightLight(55, 138, 15, 0xd0c0a0, 4.0, 14);

// ---------------------------------------------------------------------------
// Celestial Tower sparkle — Dynamic Multicolored Scintillation (Yellow -> Emerald -> Red)
// ---------------------------------------------------------------------------
function makeSparkleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const cx = 64, cy = 64;

  // 1. Soft radial glow halo
  const gradHalo = g.createRadialGradient(cx, cy, 0, cx, cy, 64);
  gradHalo.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gradHalo.addColorStop(0.18, 'rgba(255, 255, 255, 0.65)');
  gradHalo.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
  gradHalo.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gradHalo;
  g.fillRect(0, 0, 128, 128);

  // 2. Crisp 4-point cross starburst rays (horizontal & vertical)
  const drawRay = (w, h) => {
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h));
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.6)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
    g.fill();
  };
  drawRay(58, 2.4);
  drawRay(2.4, 58);

  // Diagonal rays for diamond sparkle
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI / 4);
  const gradDiag = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  gradDiag.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
  gradDiag.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gradDiag;
  g.beginPath();
  g.ellipse(0, 0, 24, 1.6, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(0, 0, 1.6, 24, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 3. Ultra-bright center core
  const gradCore = g.createRadialGradient(cx, cy, 0, cx, cy, 7);
  gradCore.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  gradCore.addColorStop(0.55, 'rgba(255, 255, 255, 0.9)');
  gradCore.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  g.fillStyle = gradCore;
  g.beginPath();
  g.arc(cx, cy, 7, 0, Math.PI * 2);
  g.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const sparkleTex = makeSparkleTexture();

const TOWER_SPARKLE_COUNT = 1800;
const towerSparkleGeo = new THREE.PlaneGeometry(1, 1);
const towerSparkleMat = new THREE.MeshBasicMaterial({
  map: sparkleTex,
  color: 0xffd52b,
  transparent: true,
  opacity: 1,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
  side: THREE.DoubleSide,
});
const towerSparkleMesh = new THREE.InstancedMesh(towerSparkleGeo, towerSparkleMat, TOWER_SPARKLE_COUNT);
const towerSparkleData = [];
{
  const TOWER_CX = 55, TOWER_CZ = 15, TOWER_R = 3.42;
  const Y0 = 1.6, Y1 = 180.5;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (let i = 0; i < TOWER_SPARKLE_COUNT; i++) {
    const t = i / TOWER_SPARKLE_COUNT;
    const y = Y0 + t * (Y1 - Y0) + (Math.random() - 0.5) * 0.8;
    const ang = i * 2.3999632 + Math.random() * 0.45;
    
    // Multi-layer sparkle distribution:
    // ~65% close to the tower shaft
    // ~25% along steps and ornamental rings
    // ~10% floating celestial aura dust
    const roll = Math.random();
    let r;
    if (roll < 0.65) {
      r = TOWER_R + 0.06 + Math.random() * 0.26;
    } else if (roll < 0.90) {
      r = TOWER_R + 0.35 + Math.random() * 0.90;
    } else {
      r = TOWER_R + 1.25 + Math.random() * 1.60;
    }

    const x = TOWER_CX + Math.cos(ang) * r;
    const z = TOWER_CZ + Math.sin(ang) * r;
    const isHero = Math.random() < 0.08;
    const baseScale = isHero ? (0.75 + Math.random() * 0.55) : (0.28 + Math.random() * 0.42);

    towerSparkleData.push({
      origX: x, origZ: z, origY: y,
      r, ang,
      baseScale,
      driftSpeed: 0.15 + Math.random() * 0.35,
      speed: 8.0 + Math.random() * 16.0,
      phase: Math.random() * Math.PI * 2,
      thresh: isHero ? 0.35 : (0.45 + Math.random() * 0.35),
      idle: isHero ? 0.04 : (0.06 + Math.random() * 0.06),
      twinklePower: isHero ? 3.6 : (1.9 + Math.random() * 1.4),
    });
    _p.set(x, y, z);
    _s.set(baseScale * 0.12, baseScale * 0.12, baseScale * 0.12);
    _m.compose(_p, _q, _s);
    towerSparkleMesh.setMatrixAt(i, _m);
  }
  towerSparkleMesh.instanceMatrix.needsUpdate = true;
  towerSparkleMesh.frustumCulled = false;
  nightGroup.add(towerSparkleMesh);
}

// 10-second alternating color palette:
// 10s Jaune (Gold/Yellow) -> 10s Vert Émeraude (Emerald Green) -> 10s Rouge (Ruby Red) -> Repeat
const SPARKLE_COLOR_YELLOW  = new THREE.Color(0xffd52b); // Jaune / Or éclatant
const SPARKLE_COLOR_EMERALD = new THREE.Color(0x05f07a); // Vert émeraude vibrant
const SPARKLE_COLOR_RED     = new THREE.Color(0xff2a4a); // Rouge rubis éclatant
const _sparkleColorTmp      = new THREE.Color();

function getTowerSparkleColor(t, out) {
  const cycle = t % 30.0; // 30 second total cycle
  const TRANSITION = 1.0; // 1s smooth blend at 10s boundaries

  if (cycle < 10.0) {
    // 0s - 10s: Yellow phase
    if (cycle > (10.0 - TRANSITION)) {
      const a = (cycle - (10.0 - TRANSITION)) / TRANSITION;
      const s = a * a * (3 - 2 * a);
      out.copy(SPARKLE_COLOR_YELLOW).lerp(SPARKLE_COLOR_EMERALD, s);
    } else {
      out.copy(SPARKLE_COLOR_YELLOW);
    }
  } else if (cycle < 20.0) {
    // 10s - 20s: Emerald Green phase
    const p = cycle - 10.0;
    if (p > (10.0 - TRANSITION)) {
      const a = (p - (10.0 - TRANSITION)) / TRANSITION;
      const s = a * a * (3 - 2 * a);
      out.copy(SPARKLE_COLOR_EMERALD).lerp(SPARKLE_COLOR_RED, s);
    } else {
      out.copy(SPARKLE_COLOR_EMERALD);
    }
  } else {
    // 20s - 30s: Red phase
    const p = cycle - 20.0;
    if (p > (10.0 - TRANSITION)) {
      const a = (p - (10.0 - TRANSITION)) / TRANSITION;
      const s = a * a * (3 - 2 * a);
      out.copy(SPARKLE_COLOR_RED).lerp(SPARKLE_COLOR_YELLOW, s);
    } else {
      out.copy(SPARKLE_COLOR_RED);
    }
  }
  return out;
}

const _sparkleDummy = new THREE.Object3D();
function tickTowerSparkles(t) {
  if (!nightGroup.visible) return;
  camera.getWorldPosition(_nightCam);

  // Update dynamic color sequence
  getTowerSparkleColor(t, _sparkleColorTmp);
  towerSparkleMat.color.copy(_sparkleColorTmp);

  for (let i = 0; i < TOWER_SPARKLE_COUNT; i++) {
    const s = towerSparkleData[i];
    const n = Math.sin(t * s.speed + s.phase);
    const flash = n > s.thresh ? 1.0 + Math.pow((n - s.thresh) / (1.0 - s.thresh), 1.8) * s.twinklePower : s.idle;
    const sc = s.baseScale * flash;

    // Gentle celestial drift
    const curAng = s.ang + t * s.driftSpeed * 0.08;
    const px = 55 + Math.cos(curAng) * s.r;
    const pz = 15 + Math.sin(curAng) * s.r;
    const py = s.origY + Math.sin(t * 0.6 + s.phase) * 0.16;

    _sparkleDummy.position.set(px, py, pz);
    _sparkleDummy.lookAt(_nightCam);
    _sparkleDummy.scale.set(sc, sc, sc);
    _sparkleDummy.updateMatrix();
    towerSparkleMesh.setMatrixAt(i, _sparkleDummy.matrix);
  }
  towerSparkleMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Floating Sky Lanterns (Tōrō Nagashi / Bougies dans des petits cartons qui s'envolent)
// ---------------------------------------------------------------------------
const SKY_LANTERN_COUNT = 85;
const skyBoxGeo = new THREE.BoxGeometry(0.44, 0.62, 0.44);
const skyBoxMesh = new THREE.InstancedMesh(skyBoxGeo, M.skyLanternPaper, SKY_LANTERN_COUNT);

const skyFlameGeo = new THREE.SphereGeometry(0.12, 8, 8);
const skyFlameMesh = new THREE.InstancedMesh(skyFlameGeo, M.candleFlame, SKY_LANTERN_COUNT);

const skyHaloGeo = new THREE.PlaneGeometry(1.6, 1.6);
const skyHaloMat = new THREE.MeshBasicMaterial({
  map: glowTex,
  color: 0xff9922,
  transparent: true,
  opacity: 0.55,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const skyHaloMesh = new THREE.InstancedMesh(skyHaloGeo, skyHaloMat, SKY_LANTERN_COUNT);

const skyLanternData = [];
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
  for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
    const x = (Math.random() - 0.5) * 140;
    const y = 1.0 + Math.random() * 56;
    const z = (Math.random() - 0.5) * 170 + 40;
    const speedY = 0.5 + Math.random() * 0.7;
    const speedX = 0.15 + (Math.random() - 0.5) * 0.4;
    const speedZ = 0.12 + (Math.random() - 0.5) * 0.35;
    const swayAmp = 0.08 + Math.random() * 0.14;
    const swayFreq = 1.0 + Math.random() * 1.6;
    const phase = Math.random() * Math.PI * 2;
    const rotY = Math.random() * Math.PI * 2;
    const rotSpeed = (Math.random() - 0.5) * 0.35;
    const scale = 0.85 + Math.random() * 0.45;

    skyLanternData.push({ x, y, z, speedY, speedX, speedZ, swayAmp, swayFreq, phase, rotY, rotSpeed, scale });

    _p.set(x, y, z);
    _e.set(0, rotY, 0);
    _q.setFromEuler(_e);
    _s.set(scale, scale, scale);
    _m.compose(_p, _q, _s);
    skyBoxMesh.setMatrixAt(i, _m);
    skyFlameMesh.setMatrixAt(i, _m);
    skyHaloMesh.setMatrixAt(i, _m);
  }
  skyBoxMesh.instanceMatrix.needsUpdate = true;
  skyFlameMesh.instanceMatrix.needsUpdate = true;
  skyHaloMesh.instanceMatrix.needsUpdate = true;
  nightGroup.add(skyBoxMesh, skyFlameMesh, skyHaloMesh);
}

function tickSkyLanterns(dt, t) {
  if (!nightGroup.visible) return;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
  for (let i = 0; i < SKY_LANTERN_COUNT; i++) {
    const p = skyLanternData[i];
    p.y += p.speedY * dt;
    p.x += (p.speedX + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp) * dt;
    p.z += (p.speedZ + Math.cos(t * p.swayFreq * 0.8 + p.phase) * p.swayAmp) * dt;
    p.rotY += p.rotSpeed * dt;

    if (p.y > 60) {
      p.y = 0.8 + Math.random() * 2.5;
      p.x = (Math.random() - 0.5) * 120;
      p.z = (Math.random() - 0.5) * 140 + 40;
    }

    _p.set(p.x, p.y, p.z);
    _e.set(Math.sin(t * p.swayFreq + p.phase) * 0.1, p.rotY, Math.cos(t * p.swayFreq + p.phase) * 0.1);
    _q.setFromEuler(_e);
    _s.set(p.scale, p.scale, p.scale);
    _m.compose(_p, _q, _s);
    skyBoxMesh.setMatrixAt(i, _m);
    skyFlameMesh.setMatrixAt(i, _m);

    // Halo faces camera roughly
    _s.set(p.scale * 1.5, p.scale * 1.5, p.scale * 1.5);
    _m.compose(_p, _q, _s);
    skyHaloMesh.setMatrixAt(i, _m);
  }
  skyBoxMesh.instanceMatrix.needsUpdate = true;
  skyFlameMesh.instanceMatrix.needsUpdate = true;
  skyHaloMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Floating Water Lanterns on the Sacred Koi Pond (Shōrō Nagashi)
// ---------------------------------------------------------------------------
const WATER_LANTERN_COUNT = 18;
const waterBoxGeo = new THREE.BoxGeometry(0.38, 0.46, 0.38);
const waterBoxMesh = new THREE.InstancedMesh(waterBoxGeo, M.skyLanternPaper, WATER_LANTERN_COUNT);
const waterFloatGeo = new THREE.BoxGeometry(0.52, 0.06, 0.52);
const waterFloatMesh = new THREE.InstancedMesh(waterFloatGeo, M.waterLanternWood, WATER_LANTERN_COUNT);

const waterLanternData = [];
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < WATER_LANTERN_COUNT; i++) {
    const angle = (i / WATER_LANTERN_COUNT) * Math.PI * 2 + Math.random() * 0.3;
    const rx = 4.0 + Math.random() * 11.0;
    const rz = 3.0 + Math.random() * 7.5;
    const origX = (i % 2 === 0 ? 1 : -1) * rx;
    const origZ = POND_Z + Math.sin(angle) * rz;
    const phase = Math.random() * Math.PI * 2;
    const rotSpeed = (Math.random() - 0.5) * 0.2;
    waterLanternData.push({ origX, origZ, x: origX, z: origZ, phase, rotSpeed, rotY: Math.random() * Math.PI * 2 });

    _p.set(origX, POND_WATER_Y + 0.26, origZ);
    _m.compose(_p, _q, _s);
    waterBoxMesh.setMatrixAt(i, _m);

    _p.set(origX, POND_WATER_Y + 0.03, origZ);
    _m.compose(_p, _q, _s);
    waterFloatMesh.setMatrixAt(i, _m);
  }
  waterBoxMesh.instanceMatrix.needsUpdate = true;
  waterFloatMesh.instanceMatrix.needsUpdate = true;
  nightGroup.add(waterBoxMesh, waterFloatMesh);
}

const lanternReflections = lightVeils(nightGroup, {
  origins: waterLanternData.map(p => [p.x, POND_WATER_Y + .012, p.z]),
  axis: [0,0,2.4], width: 1.15, tint: 0xff9638, opacity: .78, reflection: true,
});
const rippleTime = { value: 0 };
ripples(M.water, rippleTime);
function tickWaterLanterns(dt, t) {
  if (!nightGroup.visible) return;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < WATER_LANTERN_COUNT; i++) {
    const p = waterLanternData[i];
    p.rotY += p.rotSpeed * dt;
    const curX = p.origX + Math.sin(t * 0.4 + p.phase) * 1.2;
    const curZ = p.origZ + Math.cos(t * 0.35 + p.phase) * 1.2;
    const curY = POND_WATER_Y + Math.sin(t * 1.6 + p.phase) * 0.015;

    lanternReflections.place(i, curX, POND_WATER_Y + .012, curZ);
    _p.set(curX, curY + 0.26, curZ);
    _e.set(Math.sin(t * 1.5 + p.phase) * 0.04, p.rotY, Math.cos(t * 1.5 + p.phase) * 0.04);
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    waterBoxMesh.setMatrixAt(i, _m);

    _p.set(curX, curY + 0.03, curZ);
    _m.compose(_p, _q, _s);
    waterFloatMesh.setMatrixAt(i, _m);
  }
  waterBoxMesh.instanceMatrix.needsUpdate = true;
  waterFloatMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Fireflies Particle Swarm (Lucioles / Hotaru 蛍)
// ---------------------------------------------------------------------------
const FIREFLY_COUNT = 240;
const fireflyGeo = new THREE.PlaneGeometry(0.36, 0.36);
const fireflyMat = new THREE.MeshBasicMaterial({
  map: fireflyTex,
  color: 0xd4ff44,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const fireflyMesh = new THREE.InstancedMesh(fireflyGeo, fireflyMat, FIREFLY_COUNT);
const fireflyData = [];
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  const clusters = [
    { cx: 28, cy: 1.2, cz: 78, rx: 11, rz: 9, h: 3.5, weight: 0.25 },     // Zen garden
    { cx: 0, cy: 0.9, cz: 32, rx: 18, rz: 12, h: 3.0, weight: 0.25 },     // Sacred Koi pond
    { cx: -45, cy: 1.5, cz: 42, rx: 12, rz: 12, h: 5.5, weight: 0.18 },   // West Bamboo grove
    { cx: 45, cy: 1.5, cz: 45, rx: 12, rz: 12, h: 5.5, weight: 0.18 },    // East Bamboo grove
    { cx: 0, cy: 1.8, cz: 88, rx: 8, rz: 8, h: 3.2, weight: 0.14 },       // Haiden Altar steps
  ];

  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const c = clusters[i % clusters.length];
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random());
    const x = c.cx + Math.cos(angle) * (r * c.rx);
    const z = c.cz + Math.sin(angle) * (r * c.rz);
    const y = c.cy + Math.random() * c.h;
    const speed = 0.4 + Math.random() * 0.6;
    const blinkFreq = 1.8 + Math.random() * 3.2;
    const phase = Math.random() * Math.PI * 2;
    const baseScale = 0.75 + Math.random() * 0.55;
    const driftX = (Math.random() - 0.5) * 2;
    const driftZ = (Math.random() - 0.5) * 2;
    fireflyData.push({ x, y, z, origX: x, origY: y, origZ: z, speed, blinkFreq, phase, baseScale, driftX, driftZ });

    _p.set(x, y, z);
    _s.set(baseScale, baseScale, baseScale);
    _m.compose(_p, _q, _s);
    fireflyMesh.setMatrixAt(i, _m);
  }
  fireflyMesh.instanceMatrix.needsUpdate = true;
  nightGroup.add(fireflyMesh);
}

function tickFireflies(dt, t) {
  if (!nightGroup.visible) return;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const f = fireflyData[i];
    const curX = f.origX + Math.sin(t * f.speed + f.phase) * 1.8 + Math.sin(t * 0.5 + f.driftX) * 0.8;
    const curY = f.origY + Math.sin(t * (f.speed * 1.3) + f.phase) * 0.6 + Math.cos(t * 0.8 + f.phase) * 0.3;
    const curZ = f.origZ + Math.cos(t * (f.speed * 0.9) + f.phase) * 1.8 + Math.cos(t * 0.4 + f.driftZ) * 0.8;

    // Bioluminescent pulsation
    const pulse = Math.pow(Math.max(0, Math.sin(t * f.blinkFreq + f.phase)), 4.0);
    const scale = f.baseScale * (0.08 + pulse * 1.35);

    _p.set(curX, Math.max(0.4, curY), curZ);
    _s.set(scale, scale, scale);
    _m.compose(_p, _q, _s);
    fireflyMesh.setMatrixAt(i, _m);
  }
  fireflyMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Day & Night Cycle Management
// ---------------------------------------------------------------------------
function syncWorldTimeButtons(night) {
  document.querySelectorAll('.tt-btn').forEach(btn =>
    btn.classList.toggle('active', night ? btn.dataset.time === 'night' : btn.dataset.time === 'day'));
}

const DAY_LIGHT_STATE = {
  sky: 0xcfe0ea,
  fogColor: 0xd8e6ee,
  fogNear: 48,
  fogFar: 405,
  exposure: 1.05,
  hemi: { sky: 0xe4f2ff, ground: 0x7a8366, intensity: 0.85 },
  sun: { intensity: 2.7, visible: true },
  envIntensity: 0.65,
  lanternGlow: { emissive: 0xffaa44, emissiveIntensity: 2.4 },
  chandelierGlow: { emissive: 0xffb45c, emissiveIntensity: 0.38 },
  candleWax: { emissive: 0x000000, emissiveIntensity: 0 },
  towerIvory: { emissive: 0x000000, emissiveIntensity: 0 },
  towerGold: { emissive: 0x000000, emissiveIntensity: 0 },
  water: { color: 0x234a42, roughness: 0.08, opacity: 0.88 },
  // Daylight only wants a whisper of bloom on the brightest speculars.
  bloom: { strength: 0.14, radius: 0.42, threshold: 1.26 },
};

const NIGHT_LIGHT_STATE = {
  sky: 0x050814,
  fogColor: 0x070e1c,
  fogNear: 26,
  fogFar: 332,
  exposure: 0.94,
  hemi: { sky: 0x182844, ground: 0x080c14, intensity: 0.45 },
  moon: { intensity: 0.85, visible: true },
  envIntensity: 0.20,
  lanternGlow: { emissive: 0xff8820, emissiveIntensity: 5.8 },
  chandelierGlow: { emissive: 0xffa049, emissiveIntensity: 0.48 },
  candleWax: { emissive: 0x5a1c08, emissiveIntensity: 0.55 },
  // Subdued, darker night illumination for the tower shaft — lets the ivory wood texture and geometry
  // breathe with subtle nocturnal ambient depth instead of being an overpowering solid yellow column.
  // The rich dynamic sparkles carry the brilliant colors.
  towerIvory: { emissive: 0x0a101b, emissiveIntensity: 0.08 },
  towerGold: { emissive: 0x1e1808, emissiveIntensity: 0.18 },
  water: { color: 0x0c1e28, roughness: 0.04, opacity: 0.92 },
  // Flames, chōchin and fireflies should bleed into the air, but the threshold
  // stays above the lit shoji panels — catch those too and the haiden washes
  // out into a white slab at close range.
  bloom: { strength: 0.32, radius: 0.54, threshold: 1.04 },
};

function setShintoTime(night, smooth = false) {
  window.__nightMode = night;
  syncWorldTimeButtons(night);

  const applyState = () => {
    scene.background.setHex(night ? NIGHT_LIGHT_STATE.sky : DAY_LIGHT_STATE.sky);
    scene.fog.color.setHex(night ? NIGHT_LIGHT_STATE.fogColor : DAY_LIGHT_STATE.fogColor);
    scene.fog.near = night ? NIGHT_LIGHT_STATE.fogNear : DAY_LIGHT_STATE.fogNear;
    scene.fog.far = night ? NIGHT_LIGHT_STATE.fogFar : DAY_LIGHT_STATE.fogFar;
    renderer.toneMappingExposure = night ? NIGHT_LIGHT_STATE.exposure : DAY_LIGHT_STATE.exposure;

    sun.visible = !night;
    sun.intensity = night ? 0 : DAY_LIGHT_STATE.sun.intensity;
    moon.visible = night;
    moon.intensity = night ? NIGHT_LIGHT_STATE.moon.intensity : 0;
    if (night) {
      csm.setLightColorAndIntensity(0x9bc8f5, 0.4);
      csm.setLightDirection(new THREE.Vector3().subVectors(moon.target.position, moon.position).normalize());
    } else {
      csm.setLightColorAndIntensity(0xfff5e6, 2.7);
      csm.setLightDirection(SUN_DIR.clone().negate().normalize());
    }

    hemi.color.setHex(night ? NIGHT_LIGHT_STATE.hemi.sky : DAY_LIGHT_STATE.hemi.sky);
    hemi.groundColor.setHex(night ? NIGHT_LIGHT_STATE.hemi.ground : DAY_LIGHT_STATE.hemi.ground);
    hemi.intensity = night ? NIGHT_LIGHT_STATE.hemi.intensity : DAY_LIGHT_STATE.hemi.intensity;
    scene.environmentIntensity = night ? NIGHT_LIGHT_STATE.envIntensity : DAY_LIGHT_STATE.envIntensity;
    for (const mat of [...M.sakuraBlossom, ...M.sakuraBlossomWhite]) {
      mat.emissiveIntensity = night ? 0.016 : 0.2;
    }

    // The palace chandelier stays lit around the clock — the hall is walled now
    // — but it stays dim so the marble table and its candles keep the sanctuary
    // intimate. The table's own PointLight does the close work.
    if (palaceChandelierLight) palaceChandelierLight.intensity = night ? 10 : 8;
    if (palaceTableLight) palaceTableLight.intensity = night ? 3.1 : 2.4;
    if (hermitLight) hermitLight.intensity = night ? 2.6 : 0;
    // Globe-room chandelier: cooler and much dimmer at night so the NASA
    // ocean albedo can read as blue instead of a gold-blown silhouette.
    if (globeRoomLight) {
      globeRoomLight.intensity = night ? 1.35 : 2.4;
      globeRoomLight.color.setHex(night ? 0xdcd6cc : 0xf0e6d4);
    }
    if (earthGlobeMat) {
      earthGlobeMat.emissiveIntensity = night ? 0.48 : 0.10;
    }

    M.lanternGlow.emissive.setHex(night ? NIGHT_LIGHT_STATE.lanternGlow.emissive : DAY_LIGHT_STATE.lanternGlow.emissive);
    M.lanternGlow.emissiveIntensity = night ? NIGHT_LIGHT_STATE.lanternGlow.emissiveIntensity : DAY_LIGHT_STATE.lanternGlow.emissiveIntensity;
    M.chandelierGlow.emissive.setHex(night ? NIGHT_LIGHT_STATE.chandelierGlow.emissive : DAY_LIGHT_STATE.chandelierGlow.emissive);
    M.chandelierGlow.emissiveIntensity = night ? NIGHT_LIGHT_STATE.chandelierGlow.emissiveIntensity : DAY_LIGHT_STATE.chandelierGlow.emissiveIntensity;
    if (globeRoomGlow) {
      globeRoomGlow.emissive.copy(M.chandelierGlow.emissive);
      // Stay well under the night bloom threshold (0.75) so the cupola reads
      // as a lamp, not a white disc eating the globe.
      globeRoomGlow.emissiveIntensity = night ? 0.32 : M.chandelierGlow.emissiveIntensity * 0.22;
    }
    M.candleWax.emissive.setHex(night ? NIGHT_LIGHT_STATE.candleWax.emissive : DAY_LIGHT_STATE.candleWax.emissive);
    M.candleWax.emissiveIntensity = night ? NIGHT_LIGHT_STATE.candleWax.emissiveIntensity : DAY_LIGHT_STATE.candleWax.emissiveIntensity;
    M.towerIvory.emissive.setHex(night ? NIGHT_LIGHT_STATE.towerIvory.emissive : DAY_LIGHT_STATE.towerIvory.emissive);
    M.towerIvory.emissiveIntensity = night ? NIGHT_LIGHT_STATE.towerIvory.emissiveIntensity : DAY_LIGHT_STATE.towerIvory.emissiveIntensity;
    M.towerGold.emissive.setHex(night ? NIGHT_LIGHT_STATE.towerGold.emissive : DAY_LIGHT_STATE.towerGold.emissive);
    M.towerGold.emissiveIntensity = night ? NIGHT_LIGHT_STATE.towerGold.emissiveIntensity : DAY_LIGHT_STATE.towerGold.emissiveIntensity;
    M.shojiPaper.emissive = night ? new THREE.Color(0xff8833) : new THREE.Color(0x000000);
    M.shojiPaper.emissiveIntensity = night ? 0.35 : 0;
    M.water.color.setHex(night ? NIGHT_LIGHT_STATE.water.color : DAY_LIGHT_STATE.water.color);
    M.water.opacity = night ? NIGHT_LIGHT_STATE.water.opacity : DAY_LIGHT_STATE.water.opacity;
    M.water.roughness = night ? NIGHT_LIGHT_STATE.water.roughness : DAY_LIGHT_STATE.water.roughness;

    applySky(night ? NIGHT_SKY : DAY_SKY);

    const b = night ? NIGHT_LIGHT_STATE.bloom : DAY_LIGHT_STATE.bloom;
    bloom.strength = b.strength;
    bloom.radius = b.radius;
    bloom.threshold = b.threshold;

    nightGroup.visible = night;
  };

  if (smooth && fadeEl) {
    fadeEl.style.opacity = '1';
    setTimeout(() => {
      applyState();
      fadeEl.style.opacity = '0';
    }, 280);
  } else {
    applyState();
  }
}

// ---------------------------------------------------------------------------
// 16. Flush Kits & Collision World
// ---------------------------------------------------------------------------
flushKits();

// Sky clouds are scenery, not architecture. Left in `world` each puff handed
// the collision pass a 30 m box; they now sit below and outside the plaza,
// but `scenery` is the right bucket anyway — drawn, never swept for AABBs.
for (const im of [...world.children]) {
  if (im.material === M.cloudFluff) scenery.add(im);
}

const bw = buildCityBoxes(world);
// Add collision boxes for key bounds and structures
{
  const push = (x0, y0, z0, x1, y1, z1, prop = true) => {
    bw.add({ x0, y0, z0, x1, y1, z1, collide: true, tall: y1 - y0 > 9, prop });
  };
  // Outer perimeter barriers
  push(-80, 0, -110, 80, 6, -100);
  push(-80, 0, 150, 80, 6, 160);
  push(-90, 0, -110, -75, 6, 160);
  push(75, 0, -110, 90, 6, 160);
  // Follow each balustrade in short sections. A single tall box would
  // block jumps above the low approaches of the curved bridge.
  const railHalfWidth = BRIDGE_RAIL_WIDTH / 2;
  const sections = 48;
  for (let i = 0; i < sections; i++) {
    const z0 = THREE.MathUtils.lerp(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, i / sections);
    const z1 = THREE.MathUtils.lerp(SOUTH_WOOD_Z0, NORTH_WOOD_Z1, (i + 1) / sections);
    const y0 = crossingTop(z0), y1 = crossingTop(z1);
    for (const side of [-1, 1]) {
      const x = BRIDGE_X + side * BRIDGE_RAIL_X;
      push(x - railHalfWidth, Math.min(y0, y1) + 0.025, z0,
        x + railHalfWidth, Math.max(y0, y1) + 1.035, z1);
    }
  }
  // West-wing globe: the spinning mesh lives in scenery (no AABB), so a
  // modest prop box keeps you from walking through the sphere.
  push(44.5 - 0.85, 180.2, 7 - 0.85, 44.5 + 0.85, 182.75, 7 + 0.85, true);
}

// ---------------------------------------------------------------------------
// 16. Fauna & Crowd (Kitsune fox, crows, cat, visitors)
// ---------------------------------------------------------------------------
try {
  loadSpecies(['fox', 'crow', 'cat']).then(faunaSpecies => {
    // Sacred Kitsune foxes guarding the Haiden entrance
    if (faunaSpecies.fox) {
      placeAnimal(faunaSpecies.fox, -4.2, 0.8, 88, 0.4, fauna, { clip: 'Survey' });
      placeAnimal(faunaSpecies.fox, 4.2, 0.8, 88, -0.4, fauna, { clip: 'Survey' });
    }
    // Crow perched on the Grand Torii
    if (faunaSpecies.crow) {
      placeAnimal(faunaSpecies.crow, ...grandToriiPerch, 0.3, fauna, { clip: 'Idle' });
      placeAnimal(faunaSpecies.crow, 2.8, 9.8, -22, -0.3, fauna, { clip: 'Idle' });
    }
    // Temple cat resting on the Haiden Engawa deck
    if (faunaSpecies.cat) {
      placeAnimal(faunaSpecies.cat, -6.5, 1.45, 93, Math.PI * 0.6, fauna);
    }
  }).catch(e => console.warn('[shinto] fauna load issue:', e));
} catch (e) {
  console.warn('[shinto] fauna init issue:', e);
}

// ---------------------------------------------------------------------------
// 17. Character Materials & Player
// ---------------------------------------------------------------------------
const CHAR_MATS = await fetch('./chars/data/materials.json').then(r => r.json()).catch(() => ({}));
const charTexCache = {};
const charTexFile = file => file.replace(/\.(tga|psd|tif|png)$/i, '.webp');
function charTexture(file, srgb = true) {
  const path = charTexFile(file);
  const key = path + (srgb ? '' : '#lin');
  if (!charTexCache[key]) {
    const t = new THREE.Texture();
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    charTexCache[key] = t;
    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(path), {
      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      flipY: false,
    }).then(loaded => {
      copyCompressedTextureProps(t, loaded);
    }).catch(err => {
      console.warn(`[shinto charTexture] Failed to load ${path}:`, err);
      new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(path), fallbackTex => {
        t.image = fallbackTex.image;
        t.needsUpdate = true;
      });
    });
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
  m.metalness = Math.min(rec.metallic ?? 0, 0.08);
  m.roughness = THREE.MathUtils.clamp(1 - (rec.smoothness ?? 0.25), 0.55, 1);
  if (rec.mode === 1) {
    m.alphaTest = rec.cutoff ?? 0.5;
    m.alphaToCoverage = true;
    m.side = THREE.DoubleSide;
  } else if (rec.mode >= 2) {
    m.transparent = true;
    m.opacity = Math.max(rec.color[3] ?? 1, rec.mode >= 3 ? 0.05 : 0.32);
    m.depthWrite = rec.mode < 3;
    m.side = THREE.DoubleSide;
    if (rec.mode >= 3) { m.roughness = 0.06; m.metalness = 0; }
  }
  const n = name.toLowerCase();
  // Keep the fallback outfit in natural linen tones for the shrine.
  if (n.includes('tshirt')) { m.map = null; m.color.set('#f7f2e8'); m.side = THREE.DoubleSide; }
  else if (n.includes('pants')) {
    m.map = null;
    m.color.set('#e3d9c3');
    m.roughness = 0.92;
    m.metalness = 0;
  }
  else if (n.includes('hat') && !n.includes('that')) { m.map = null; m.color.set('#fff4b0'); }
  else if (n.includes('shoes')) { m.map = null; m.color.set('#e7dfcd'); }
  else if (n.includes('backpack')) { m.map = null; m.color.set('#ffe27a'); }
  m.needsUpdate = true;
  return m;
}

let player = null;
// Parking / lawn sit at 0.1. The sando, bridge, shrine deck and a few
// other slabs stand proud of that — a constant groundY left the feet
// buried in the raised central alley (and anywhere else the stone is higher).
const BASE_GROUND = 0.1;
function groundFn(x, z, yFrom, feetY) {
  const curY = feetY ?? (ctrl ? ctrl.pos.y : 0);

  // Celestial Tower & Cloud Sanctuary
  const TOWER_X = 55, TOWER_Z = 15;
  const distTower = Math.hypot(x - TOWER_X, z - TOWER_Z);

  // 1. Summit Floating Sanctuary (Altitude ~180m)
  if (curY > 120) {
    if (distTower <= 26.5) {
      for (const platform of summitPlatforms) {
        const dx = x - platform.x;
        const dz = z - platform.z;
        const distance = Math.hypot(dx, dz);
        if (distance > platform.radius) continue;
        // Project onto the nearest side's normal to match the cylinder's flat edges.
        const angle = Math.abs(Math.atan2(dx, dz));
        const fromNormal = angle % (2 * summitPlatformHalfSector) - summitPlatformHalfSector;
        const apothem = platform.radius * Math.cos(summitPlatformHalfSector);
        if (distance * Math.cos(fromNormal) <= apothem) return platform.top;
      }
      // Entire checkerboard plaza, esplanade, and palace interior
      return 180.20;
    }
  } else if (curY > 40 && curY <= 120) {
    // 2. Intermediate Cloud Pagoda Station (Altitude 85m)
    if (distTower <= 9.5) {
      return 85.0;
    }
  }

  // 3. Base Tower Plaza Plinth (Ground level)
  if (distTower <= 9.0) {
    return 0.85;
  }

  // Main shrine deck & stairs — buildMainShrine(0, 0.15, 95)
  {
    const sx = 0, sy = 0.15, sz = 95, W = 18, D = 14;
    if (Math.abs(x - sx) <= (W + 2) / 2 && Math.abs(z - sz) <= (D + 2) / 2) {
      return sy + 1.3 + 0.125;
    }
    if (Math.abs(x - sx) <= 3.1) {
      for (let i = 4; i >= 0; i--) {
        const stepZ = sz - D / 2 - 1.2 - (4 - i) * 0.45;
        if (Math.abs(z - stepZ) <= 0.32) return sy + 0.2 + i * 0.24 + 0.13;
      }
    }
  }
  // Timber crossing (flat approaches + cosine drum)
  if (Math.abs(x - BRIDGE_X) <= BRIDGE_W / 2 &&
      z >= SOUTH_WOOD_Z0 && z <= NORTH_WOOD_Z1) {
    return crossingTop(z);
  }
  // Stone piers at the pond banks
  if (Math.abs(x - BRIDGE_X) <= LANDING_W / 2) {
    if (Math.abs(z - SOUTH_LAND_Z) <= LANDING_D / 2 ||
        Math.abs(z - NORTH_LAND_Z) <= LANDING_D / 2) {
      return DECK_TOP;
    }
  }
  // Two-step climb from the sando onto each pier
  if (Math.abs(x - SANDO_X) <= SANDO_W / 2 + 0.12) {
    if (Math.abs(z - SOUTH_STEP0_Z) <= STEP_D / 2 + 0.04 ||
        Math.abs(z - NORTH_STEP0_Z) <= STEP_D / 2 + 0.04) {
      return STEP0_TOP;
    }
    if (Math.abs(z - SOUTH_STEP1_Z) <= STEP_D / 2 + 0.04 ||
        Math.abs(z - NORTH_STEP1_Z) <= STEP_D / 2 + 0.04) {
      return STEP1_TOP;
    }
  }
  // Chōzuya paved floor — buildChozuya(-9.5, 0.15, 12)
  if (Math.abs(x + 9.5) <= 3 && Math.abs(z - 12) <= 2.5) return 0.45;
  // Zen garden viewing platform
  if (Math.abs(x - ZEN_X) <= 4 && Math.abs(z - ZEN_DECK_Z) <= 1.6) return ZEN_DECK_TOP;
  // Raked sand bed — walk across the lawn and onto the white park
  if (Math.abs(x - ZEN_X) <= ZEN_SAND_HALF_W && Math.abs(z - ZEN_Z) <= ZEN_SAND_HALF_D) {
    return ZEN_SAND_TOP;
  }
  // Split sando (does not cross the pond)
  if (Math.abs(x - SANDO_X) <= SANDO_W / 2 &&
      ((z >= SANDO_AXIS_Z0 && z <= SANDO_SOUTH_Z1) ||
       (z >= SANDO_NORTH_Z0 && z <= SANDO_AXIS_Z1))) {
    return SANDO_TOP;
  }
  return BASE_GROUND;
}
const castFn = () => false;

const ctrl = new Controller(bw, groundFn, castFn, {
  onReset: () => ctrl.rescueTo(spawnPoint),
  onLand: impact => { if (player) player.onLand(impact); },
});

const params = new URLSearchParams(location.search);
const arrivedByFlight = params.get('arrival') === 'flight';

// Default spawn on the parking lot facing the Grand Torii Gate
const parkingSpawnPoint = new THREE.Vector3(0, 1.4, -42);
const spawnPoint = parkingSpawnPoint.clone();
ctrl.rescueTo(spawnPoint);

const rig = new CameraRig(camera, bw);
interiorView(rig, quality, [
  viewRoom(0, 95, 20, 16, 1.575, 8),
  viewRoom(-9.5, 12, 6, 5, .15, 4),
  viewRoom(-26, 82, 9, 9, .15, 6),
  viewRoom(55, 15, 16, 16, 85, 90),
  viewRoom(55, 7, 30, 13, 180, 187),
]);
const input = new Input(renderer.domElement);
function requestGamePointerLock() {
  try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (_) {}
}
input.yaw = Math.PI;

// Start fetching the avatar immediately, but do not hold the whole map behind
// its complete traversal-animation set. The garden becomes playable first and
// the character appears as soon as its rig is ready.
player = new Player(scene);
player.load('girl', girlMatFor).then(async () => {
  player.addWardrobePart('hairCrown', harmoniseHair(player, {
    scalp: await charImage(CHAR_MATS?.MAT_SurvGirl_Head?.tex || 'survgirl_head_diff.webp'),
    strands: await charImage(CHAR_MATS?.MAT_SurvGirl_Hair?.tex || 'survgirl_hair_diff.webp'),
    strandsAO: await charImage(CHAR_MATS?.MAT_SurvGirl_Hair?.aoTex || 'survgirl_hair_ao.webp'),
  }));
}).catch(e => console.warn('[shinto] player load issue:', e));

// The hermit lives at the remote celestial plaza and is not required to enter
// the ground map. Load him in the background: awaiting his rig here kept the
// start overlay up long after the playable scene and player were ready.
initTurtleHermit({
  scene,
  furnitureInteractions,
  posX: 55,
  posY: 180.20,
  posZ: 20.5,
  yaw: 0,
}).then(() => {
  // He stands out on the open checkerboard, past the chandelier's 22 m reach.
  // A small warm light keeps his pale trim readable at night.
  hermitLight = new THREE.PointLight(0xffb877, 0, 6.5, 2.0);
  hermitLight.position.set(55, 181.2, 20.5);
  scene.add(hermitLight);
}).catch(e => console.warn('[shinto] hermit load issue:', e));

// ---------------------------------------------------------------------------
// 18. Interaction & Travel Handling
// ---------------------------------------------------------------------------
const forward = new THREE.Vector3();
const clock = new THREE.Clock();
let started = false, animationStarted = false, usedLock = false, paused = false;
let activeFurnitureInteraction = null;
let furnitureInteractionCooldown = 0;
let promptedFurniture = null;
let furnitureActionRequested = false;
let choosingFurniturePrompt = false;
let choosingKneelMode = false;
let kneelModeRequested = null;
let travelInProgress = false;
let releasedSpot = null;
const RELEASE_RADIUS = 1.2;
const interactionExitKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE'];
const interactionInputHeld = () => interactionExitKeys.some(code => input.down(code));

// In-flight landing cutscene state
let flightLandingActive = arrivedByFlight;
let flightLandingTimer = 0;
const FLIGHT_LANDING_DURATION = 4.2;

// Landing airliner mesh for cutscene
const landingPlane = buildSimpleAirliner();
landingPlane.visible = arrivedByFlight;
scene.add(landingPlane);

mergeStaticAssembly(landingPlane, { replaceInPlace: true });
mergeStaticAssembly(car1, { replaceInPlace: true, excludePredicate: node => node.userData?.wheel === true });
mergeStaticAssembly(car2, { replaceInPlace: true, excludePredicate: node => node.userData?.wheel === true });
mergeStaticAssembly(car3, { replaceInPlace: true, excludePredicate: node => node.userData?.wheel === true });
csm.setupSceneMaterials(scene);
calibrateScenePBR(scene);

function distanceToFurniture(spot, position) {
  const dx = position.x - spot.centerX;
  const dz = position.z - spot.centerZ;
  const c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  return Math.hypot(
    Math.max(0, Math.abs(localX) - spot.halfWidth),
    Math.max(0, Math.abs(localZ) - spot.halfDepth));
}

function setFurniturePrompt(spot) {
  if (promptedFurniture === spot) return;
  promptedFurniture = spot;
  furnitureActionRequested = false;
  kneelModeRequested = null;
  const isKneel = spot?.type === 'kneel';
  const showSingle = Boolean(spot) && !isKneel;

  furniturePrompt.textContent = showSingle ? (spot.label || "S'asseoir") : '';
  furniturePrompt.classList.toggle('show', showSingle);
  furniturePrompt.setAttribute('aria-hidden', showSingle ? 'false' : 'true');

  if (kneelPromptGroup) {
    kneelPromptGroup.classList.toggle('show', isKneel);
    kneelPromptGroup.setAttribute('aria-hidden', isKneel ? 'false' : 'true');
  }

  const stealLock = (showSingle && !spot.keepLock) || isKneel;
  choosingFurniturePrompt = showSingle;
  choosingKneelMode = isKneel;

  if (stealLock) {
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
  } else if (started && !paused && !showSingle && !isKneel) {
    requestGamePointerLock();
  }
}

furniturePrompt.addEventListener('click', event => {
  event.stopPropagation();
  if (!promptedFurniture) return;
  furnitureActionRequested = true;
  choosingFurniturePrompt = false;
  requestGamePointerLock();
});

function requestKneelMode(mode, event) {
  event?.stopPropagation();
  if (promptedFurniture?.type !== 'kneel') return;
  kneelModeRequested = mode;
  choosingKneelMode = false;
  requestGamePointerLock();
}
kneelDayPrompt?.addEventListener('click', event => requestKneelMode('day', event));
kneelNightPrompt?.addEventListener('click', event => requestKneelMode('night', event));

renderer.domElement.addEventListener('click', () => {
  if (started && !paused && !choosingFurniturePrompt && !choosingKneelMode && !isHermitDialogueOpen()
    && document.pointerLockElement !== renderer.domElement) {
    requestGamePointerLock();
  }
});

function enterFurnitureInteraction(spot, wakeMode = null) {
  setFurniturePrompt(null);
  activeFurnitureInteraction = {
    ...spot,
    source: spot,
    returnPosition: ctrl.pos.clone(),
    readyToExit: false,
    wakeMode,
  };
  ctrl.pos.set(spot.x, spot.y, spot.z);
  ctrl.prevY = spot.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = spot.type;
  ctrl.webOn = false;
  if (Number.isFinite(spot.yaw)) {
    input.yaw = spot.type === 'kneel' ? Math.PI : spot.yaw + Math.PI;
    input.pitch = spot.type === 'kneel' ? 0.05 : 0;
  }
}

function leaveFurnitureInteraction() {
  const interaction = activeFurnitureInteraction;
  if (!interaction) return;
  ctrl.pos.copy(interaction.returnPosition || parkingSpawnPoint);
  ctrl.prevY = ctrl.pos.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = 'ground';
  if (interaction.type === 'kneel' && interaction.wakeMode) {
    setShintoTime(interaction.wakeMode === 'night', true);
    const msg = document.getElementById('msg');
    if (msg) {
      msg.textContent = interaction.wakeMode === 'night'
        ? "Nuit sacrée — Les lanternes et bougies s'illuminent sous les étoiles"
        : "Aube sereine — Le sanctuaire s'éveille dans la lumière du matin";
      msg.style.opacity = '1';
      setTimeout(() => { if (msg) msg.style.opacity = '0'; }, 4000);
    }
  }
  releasedSpot = interaction.source;
  activeFurnitureInteraction = null;
  furnitureInteractionCooldown = 0.65;
}

function updateFurnitureInteraction(dt) {
  if (travelInProgress) return true;
  if (furnitureInteractionCooldown > 0) furnitureInteractionCooldown -= dt;
  // The hermit's dialogue is a modal of its own: while it is up, clicks and
  // keys belong to it, not to whatever spot the player happens to stand on.
  if (isHermitDialogueOpen()) {
    setFurniturePrompt(null);
    return true;
  }
  if (activeFurnitureInteraction) {
    setFurniturePrompt(null);
    activeFurnitureInteraction.time = (activeFurnitureInteraction.time || 0) + dt;
    if (input.pressed('KeyR')) {
      if (activeFurnitureInteraction.type === 'kneel' && activeFurnitureInteraction.wakeMode) {
        setShintoTime(activeFurnitureInteraction.wakeMode === 'night', false);
      }
      activeFurnitureInteraction = null;
      furnitureInteractionCooldown = 0.65;
      ctrl.rescueTo(parkingSpawnPoint);
      return true;
    }
    const inputHeld = interactionExitKeys.some(code => input.down(code) || input.pressed(code)) || input.pressed('LMB');
    if (!inputHeld && activeFurnitureInteraction.time > 0.1) {
      activeFurnitureInteraction.readyToExit = true;
    }
    if (inputHeld && (activeFurnitureInteraction.readyToExit || activeFurnitureInteraction.time > 0.4)) {
      leaveFurnitureInteraction();
      return false;
    }
    return true;
  }
  if (releasedSpot && distanceToFurniture(releasedSpot, ctrl.pos) > RELEASE_RADIUS) releasedSpot = null;
  if (furnitureInteractionCooldown > 0 || ctrl.mode !== 'ground') {
    setFurniturePrompt(null);
    return false;
  }
  let nearest = null, nearestDistance = Infinity;
  for (const spot of [returnCarInteraction, ...furnitureInteractions]) {
    if (spot === releasedSpot || spot.occupied) continue;
    if (Math.abs(ctrl.pos.y - spot.approachY) > (spot.type === 'travel' ? 1.4 : (spot.type === 'towerAscent' || spot.type === 'towerDescent' ? 2.5 : (spot.type === 'kneel' ? 1.2 : 0.8)))) continue;
    const distance = distanceToFurniture(spot, ctrl.pos);
    if (distance < (spot.triggerDistance ?? 0.6) && distance < nearestDistance) {
      nearest = spot;
      nearestDistance = distance;
    }
  }
  setFurniturePrompt(nearest);
  if (nearest) {
    if (nearest.type === 'kneel') {
      if (kneelModeRequested) {
        const mode = kneelModeRequested;
        kneelModeRequested = null;
        enterFurnitureInteraction(nearest, mode);
        return true;
      }
    } else if (furnitureActionRequested || input.pressed('KeyE')
      // A bare click does not start a conversation. The canvas records
      // mousedown whether or not the pointer is locked, and showing the
      // hermit's prompt releases the lock — so every click anywhere on screen
      // was opening his dialogue. He answers to his own prompt, or to E.
      || (input.pressed('LMB') && nearest.type !== 'talk_hermit')) {
      furnitureActionRequested = false;
      if (nearest.type === 'travel') {
        travelInProgress = true;
        setFurniturePrompt(null);
        if (fadeEl) fadeEl.style.opacity = '1';
        setTimeout(() => {
          navigateToWorld('index.html?map=airport&arrival=japan');
        }, 400);
        return true;
      }
      if (nearest.type === 'towerAscent') {
        setFurniturePrompt(null);
        if (fadeEl) {
          fadeEl.style.opacity = '1';
          setTimeout(() => {
            ctrl.rescueTo(new THREE.Vector3(55, 180.20, 24));
            input.yaw = Math.PI; // Face north towards the checkered plaza and white palace
            input.pitch = 0;
            const msg = document.getElementById('msg');
            if (msg) {
              msg.textContent = "Sanctuaire Céleste — Vous atteignez le Palais Blanc au-dessus des nuages";
              msg.style.opacity = '1';
              setTimeout(() => { if (msg) msg.style.opacity = '0'; }, 5000);
            }
            fadeEl.style.opacity = '0';
          }, 450);
        } else {
          ctrl.rescueTo(new THREE.Vector3(55, 180.20, 24));
        }
        furnitureInteractionCooldown = 1.0;
        return true;
      }
      if (nearest.type === 'talk_hermit') {
        setFurniturePrompt(null);
        triggerHermitDialogue();
        furnitureInteractionCooldown = 0.6;
        return true;
      }
      if (nearest.type === 'towerDescent') {
        setFurniturePrompt(null);
        if (fadeEl) {
          fadeEl.style.opacity = '1';
          setTimeout(() => {
            ctrl.rescueTo(new THREE.Vector3(55, 0.85, 26));
            input.yaw = 0;
            input.pitch = 0;
            const msg = document.getElementById('msg');
            if (msg) {
              msg.textContent = "Sanctuaire Shinto — Vous voilà de retour sur Terre";
              msg.style.opacity = '1';
              setTimeout(() => { if (msg) msg.style.opacity = '0'; }, 5000);
            }
            fadeEl.style.opacity = '0';
          }, 450);
        } else {
          ctrl.rescueTo(new THREE.Vector3(55, 0.85, 26));
        }
        furnitureInteractionCooldown = 1.0;
        return true;
      }
      enterFurnitureInteraction(nearest);
    }
  }
  return activeFurnitureInteraction !== null;
}

// ---------------------------------------------------------------------------
// 19. Flight Landing Cutscene Animation
// ---------------------------------------------------------------------------
function updateFlightLanding(dt) {
  if (!flightLandingActive) return;
  flightLandingTimer += dt;
  const t = flightLandingTimer;

  if (t < 3.2) {
    // Phase 1 (0 to 3.2s): distant airliner over the Japanese countryside
    const u = t / 3.2;
    const descent = 1 - u;
    landingPlane.position.set(-80, 18 + descent * descent * 50, -320 + u * 80);
    landingPlane.rotation.set(descent * 0.12, 0, 0);

    camera.position.set(40, 22, -12);
    camera.lookAt(landingPlane.position.x, landingPlane.position.y + 4, landingPlane.position.z);

    if (fadeEl && t < 0.8) {
      fadeEl.style.opacity = String(1 - t / 0.8);
    }
  } else {
    flightLandingActive = false;
    landingPlane.visible = false;
    ctrl.rescueTo(parkingSpawnPoint);

    const msg = document.getElementById('msg');
    if (msg) {
      msg.textContent = 'Arrivée au temple — le grand torii est devant vous';
      msg.style.opacity = '1';
      setTimeout(() => { if (msg) msg.style.opacity = '0'; }, 3500);
    }
  }
}

// ---------------------------------------------------------------------------
// 20. Game Loop & HUD
// ---------------------------------------------------------------------------
function updateHud() {
  if (hudMode) hudMode.textContent = ctrl.mode;
  if (hudSpeed) hudSpeed.textContent = (ctrl.vel.length() * 3.6).toFixed(0);
  if (hudHeight) hudHeight.textContent = Math.max(0, ctrl.pos.y).toFixed(1);
}

function updateAvatar(dt) {
  if (!player?.mixer) return;
  player.setOutfit({ hat: false, backpack: false, kimono: true });
  const interaction = activeFurnitureInteraction;
  const floorY = interaction ? (ctrl.groundY() ?? interaction.approachY) : undefined;
  player.update({
    dt, mode: ctrl.mode, pos: ctrl.pos, vel: ctrl.vel,
    webOn: ctrl.webOn, webHand: ctrl.webHand, anchor: ctrl.anchor,
    ropeSlack: ctrl.webOn ? Math.max(0, ctrl.pos.distanceTo(ctrl.anchor) - ctrl.ropeLen) : 0,
    posture: interaction?.type,
    facingYaw: interaction?.yaw,
    floorY,
  });
}

function tickSandoCandles(t) {
  if (!nightGroup.visible) return;
  for (const c of sandoCandleLights) {
    const flick = 0.84 + 0.16 * Math.sin(t * c.speed + c.phase)
      + 0.07 * Math.sin(t * c.speed * 2.15 + c.phase * 1.4);
    c.emitter.intensity = c.base * flick;
  }
}

function tickStarTwinkle(dt, t) {
  if (!nightGroup.visible) return;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (let i = 0; i < STAR_COUNT; i++) {
    const st = starData[i];
    const twinkle = 0.55 + 0.45 * Math.sin(t * st.twinkleSpeed + st.phase);
    const s = st.baseScale * twinkle;
    _p.set(st.x, st.y, st.z);
    _s.set(s, s, s);
    _m.compose(_p, _q, _s);
    starMesh.setMatrixAt(i, _m);
  }
  starMesh.instanceMatrix.needsUpdate = true;
}

// Both the shadow box and the night light pool are keyed off where the camera
// ends up this frame, so they are refreshed right before the draw.
function preRender(dt) {
  updateSunShadow(camera.position);
  updateNightLights(dt);
}

const worldView = createWorldView({
  camera, input, postProcessing, csm, clock, lock: requestGamePointerLock,
  onPhotoMove: (pos, dt) => {
    preRender(dt);
    if (nightGroup.visible) lanternReflections.update(clock.elapsedTime, !quality.low);
  },
  ready: () => started && !paused && !flightLandingActive && !isHermitDialogueOpen(),
  lighting: { get: () => window.__nightMode ? 'night' : 'day', set: t => setShintoTime(t === 'night') },
});

function animate() {
  requestAnimationFrame(animate);
  const elapsedFrame = worldView.frame(paused);
  if (elapsedFrame === null) return;
  const dt = Math.min(0.033, elapsedFrame);
  const t = clock.elapsedTime;

  // Animate water normal map ripples
  waterN.offset.x = t * 0.012;
  waterN.offset.y = -t * 0.008;
  for (const fall of fountainWaterMaps) {
    // Positive V offset shifts the sheet downward on the niche plane.
    fall.map.offset.y += dt * fall.speed;
  }

  // Animate falling sakura petals
  rippleTime.value = t;
  tickSakuraPetals(dt, t);
  tickIncenseSmoke(dt, t);
  if (earthGlobeSpin) earthGlobeSpin.rotation.y += dt * 0.12;
  updateTurtleHermit(dt, ctrl.pos);
  if (palaceTableLight) {
    const base = window.__nightMode ? 3.1 : 2.4;
    palaceTableLight.intensity = base
      * (0.9 + 0.08 * Math.sin(t * 7.4) + 0.05 * Math.sin(t * 13.1));
  }

  // Animate night visual systems (Sky lanterns, water lanterns, fireflies, stars)
  if (nightGroup.visible) {
    tickSkyLanterns(dt, t);
    tickWaterLanterns(dt, t);
    lanternReflections.update(t, !quality.low);
    M.lanternGlow.emissiveIntensity = NIGHT_LIGHT_STATE.lanternGlow.emissiveIntensity *
      (1 + .042 * Math.sin(t * 5.3) + .023 * Math.sin(t * 9.2));
    tickFireflies(dt, t);
    tickStarTwinkle(dt, t);
    tickSandoCandles(t);
    tickTowerSparkles(t);
  }

  // Animate blinking hazard lights (clignotants) and beacon on the return car
  const hazardOn = (t % 0.85) < 0.45;
  if (indicatorMat) {
    indicatorMat.emissiveIntensity = hazardOn ? 4.2 : 0.04;
    indicatorMat.color.setHex(hazardOn ? 0xffaa22 : 0x331800);
  }
  if (hazardLightF) hazardLightF.intensity = hazardOn ? 2.5 : 0;
  if (hazardLightR) hazardLightR.intensity = hazardOn ? 2.5 : 0;
  if (returnCarRingMat) returnCarRingMat.opacity = 0.22 + 0.15 * Math.sin(t * 3.8);

  if (flightLandingActive) {
    updateFlightLanding(dt);
    preRender(dt);
    worldView.shadows.update();
    postProcessing.render(dt);
    input.endFrame();
    return;
  }

  if (started && !paused) {
    input.updateLook(dt);
    const cp = Math.cos(input.pitch);
    forward.set(-Math.sin(input.yaw) * cp, Math.sin(input.pitch), -Math.cos(input.yaw) * cp).normalize();
    const locked = updateFurnitureInteraction(dt);
    if (!locked) {
      ctrl.update(dt, input, input.yaw, forward);
      updateFurnitureInteraction(0);
    }
    if (ctrl.pos.y < -60) ctrl.rescueTo(parkingSpawnPoint);
  }

  updateAvatar(dt);
  rig.update(dt, input, ctrl);
  updateHud();
  preRender(dt);
  worldView.shadows.update();
  postProcessing.render(dt);
  input.endFrame();
}
function resumePlay() {
  overlay.style.display = 'none';
  paused = false;
  requestGamePointerLock();
}
function startShinto() {
  if (started) { resumePlay(); return; }
  setFurniturePrompt(null);
  started = true;
  setShintoTime(window.__nightMode === true);
  resumePlay();
  if (!animationStarted) {
    animationStarted = true;
    // Let the browser paint the dismissed overlay before the first expensive
    // WebGL frame. Starting the loop during module evaluation prevented queued
    // click events from running and looked exactly like a frozen loader.
    setTimeout(() => requestAnimationFrame(animate), 80);
  }
}
// Prepare programs for the car park and the precinct together. The first
// turn away from the torii otherwise links shaders during the walk.
if (!isSoftwareGL) await postProcessing.prepareScene();
window.__startShinto = startShinto;
// index.html dispatches the start action, including clicks made while loading.
if (startBtn) {
  startBtn.disabled = false;
  startBtn.querySelector('.brief-shinto').textContent = 'Entrer dans le temple';
}
window.addEventListener('keydown', e => {
  if (!started && (e.code === 'Enter' || e.code === 'Space')) {
    startShinto();
  }
});

// If initial night mode set in query params
if (params.get('night') === '1' || window.__nightMode === true) {
  setShintoTime(true);
}

if (arrivedByFlight || window.__startRequested) {
  startShinto();
}

document.addEventListener('pointerlockchange', () => {
  if (worldView.active) return;
  const hasLock = document.pointerLockElement !== null;
  usedLock = usedLock || hasLock;
  if ((choosingFurniturePrompt || choosingKneelMode || isHermitDialogueOpen()) && !hasLock) {
    paused = false;
    overlay.style.display = 'none';
    return;
  }
  if (!started) return;
  if (usedLock && !hasLock) {
    paused = true;
    setFurniturePrompt(null);
    overlay.style.display = 'flex';
  } else if (hasLock) {
    paused = false;
    overlay.style.display = 'none';
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postProcessing.setSize(window.innerWidth, window.innerHeight);
});

registerWorldLifecycle('shinto', {
  scene,
  camera,
  composer: postProcessing.composer,
  postProcessing,
  csm,
  input,
  mixers: [],
  extraDisposables: [],
  onDispose: () => {
    worldView.dispose();
    environmentClosed = true;
  },
});

window.__shinto = {
  THREE, scene, camera, renderer, composer, bloom, sun, world, ctrl, rig, input, player, spawnPoint,
  furnitureInteractions, setShintoTime, enterFurnitureInteraction, leaveFurnitureInteraction,
};
} // end createWorld

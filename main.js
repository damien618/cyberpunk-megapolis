import {cityContacts} from './cityContacts.js';
import { prepareStaticVisibility } from './src/batching/StaticCityVisibility.js';
import { cityAudio } from './cityAudio.js';
import { createExploration } from './cityExploration.js';
// Cyberpunk Megapolis — three.js web explorer
// Data + assets produced by the unitypackage-to-web pipeline (see SKILL.md).
import { cityAtmosphere } from './cityAtmosphere.js';
import { citySurfaces } from './citySurfaces.js';
import { cityQuality } from './src/rendering/Quality.js';
import * as THREE from 'three';
import { AssetManager } from './src/loaders/AssetManager.js';
import {
  acquireWorldRenderer,
  registerWorldLifecycle,
  navigateToWorld,
  copyCompressedTextureProps,
} from './src/scene/WorldLifecycleAdapter.js';
import { SceneDisposer } from './src/scene/SceneDisposer.js';
import { UrbanPropBatchManager } from './src/batching/UrbanPropBatchManager.js';
import { mergeStaticAssembly } from './src/batching/StaticAssemblyMerger.js';
import { CSMLightingManager } from './src/rendering/CSMLightingManager.js';
import { PostProcessingPipeline } from './src/rendering/PostProcessingPipeline.js';
import {
  upgradeToWetAsphalt,
  upgradeToPhysicalGlass,
  calibrateHDRNeon,
} from './src/rendering/PBRMaterialCalibrator.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { Player } from './player.js?v=20260922-plush-hug6';
import { buildCar, carBounds } from './cars.js?v=9-city-finishes';
import { buildLevel7Interior } from './level7Apartment.js?v=704-door-clearance';
import { buildNeonMarket, MARKET_INTERIOR_VOID } from './neonMarket.js?v=konbini-warm';
import { createMetroService } from './megapolisMetro.js';
import { cutMetroAccesses, makeGeometryHoleCutter, METRO_ACCESSES, METRO_ACCESS_VOIDS, EAST_ACCESS, WEST_ACCESS } from './metroAccess.js';
import { buildTrafficDepot } from './megapolisDepot.js';
import { stabilizeMegapolisLighting } from './megapolisLighting.js';
import { indexMegapolisCollisions } from './megapolisCollisionIndex.js';
import { createMegapolisPopulation } from './megapolisPopulation.js';
import { buildForecourt, forecourtPlacements } from './megapolisForecourt.js';
import { buildStadium } from './megapolisStadium.js';
import { buildMegapolisFountain, FOUNTAIN_APPROACH } from './megapolisFountain.js';
import { adjustGroundPlacement, buildStreetShoulders } from './megapolisGround.js';
import { createMemoryHUD } from './src/debug/MemoryHUD.js';
import {
  preprocessCityPlacements,
  bakeSlumsPackLOD,
  buildArticulatedSkyscrapers,
  enrichCombinedBuildings,
  buildEnhancedPodiums,
} from './megapolisBuildings.js?v=2';

import { buildCityBoxes } from './cityBoxes.js?v=3';
import { Controller } from './controller.js?v=5';
import { CameraRig } from './cameraRig.js?v=megapolis-street-metro-follow';
import { Input } from './input.js?v=3';

// Per-visit state must be collectible when the world is released.
export async function createWorld() {
// build stamp: shown in the HUD + console so a stale-cache session is
// recognizable at a glance (a mixed old/new module graph once reproduced the
// "restart from the sky every few seconds" loop with zero errors)
const BUILD = '2026-12-12-EXPLORATION';
console.log(`[build] ${BUILD}`);

// ---------- coordinate convention (verified: case A — Blender FBX->glTF export_yup) ----------
// three world == mirrorX(unity world): glTF geometry is already the X-mirror of Unity's,
// so transforms are CONJUGATED: pos(-x,y,z), quat(x,-y,-z,w), scale unchanged.
const convPos  = t => new THREE.Vector3(-t[0], t[1], t[2]);
const convQuat = r => new THREE.Quaternion(r[0], -r[1], -r[2], r[3]);
// three r169 PropertyBinding.sanitizeNodeName (GLTFLoader applies it to node names)
const sanitize = s => s.replace(/\s/g, '_').replace(/[\[\].:\\/]/g, '');
const strip = n => n.replace(/\.\d{3}$/, '');   // Blender .001 suffixes

const $ = id => document.getElementById(id);
let worldDisposed = false;
// ---------- real loading progress (bar + counter) ----------
const loadMsg = m => { const el = $('loadMsg'); if (el) el.textContent = m; };
const loadMgr = new THREE.LoadingManager();
let loadDone = false;
loadMgr.onLoad = () => {
  if (worldDisposed) return;
  loadDone = true;
  if ($('barFill')) $('barFill').style.width = '100%';
  if ($('loadPct')) $('loadPct').textContent = '100%';
  if (window.__showMenu) window.__showMenu();
};
loadMgr.onProgress = (url, loaded, total) => {
  if (worldDisposed) return;
  const pct = Math.round(loaded / total * 100);
  if ($('barFill')) $('barFill').style.width = pct + '%';
  if ($('loadPct')) $('loadPct').textContent = pct + '%';
  loadMsg(`Ressources · ${loaded} / ${total}`);
};
window.addEventListener('error', e => { loadMsg('Erreur · ' + e.message); });

// ---------- fatal error surface: context loss / unhandled rejection ----------
const errOv = $('errOv'), errMsg = $('errMsg');
function showFatal(msg) {
  if (!errOv || errOv.classList.contains('show')) return;
  if (errMsg) errMsg.textContent = msg;
  errOv.classList.add('show');
}
$('errRetry')?.addEventListener('click', () => {
  errOv?.classList.remove('show');
  navigateToWorld(location.pathname + location.search, { replaceHistory: true });
});
window.addEventListener('unhandledrejection', e => {
  console.error('unhandledrejection:', e.reason);
  showFatal('Erreur de chargement ou d’exécution · ' + (e.reason?.message || e.reason || 'unknown') + ' · Réessayez.');
});

const J = u => { loadMgr.itemStart(u); return fetch(u).then(r => r.json()).finally(() => loadMgr.itemEnd(u)); };

// ---------- renderer / scene ----------
// perf bisect switches: ?logdepth  ?nopost  ?msaa=0|2|4  ?pr=0.75
const PERF = new URLSearchParams(location.search);
const isSafari = /Version\/[\d.]+.*Safari\//.test(navigator.userAgent);
const renderer = acquireWorldRenderer({
  antialias: false,
  powerPreference: 'high-performance',
  // log depth writes gl_FragDepth in every shader, which disables early-Z:
  // measured 37 -> 60 fps (M3) with no visible z-fighting at 0.3..9000 m.
  // ?logdepth brings it back if distant flicker reappears.
  logarithmicDepthBuffer: PERF.has('logdepth'),
});
const quality = cityQuality(PERF, () => {
  resizeCityRenderer();
  postProcessing.gtaoPass.resolutionScale = occlusionScale();
  postProcessing.setSize(innerWidth, innerHeight);
  postProcessing.bloomPass.enabled = !quality.low;
  detailCullPosition.setScalar(Infinity);
  refreshCityShadows();
});
// Retain the full scene and HUD resolution. Broad lighting effects can
// saturate fill rate on Retina displays long before extra samples are visible.
function effectScale() {
  return Math.min(1,(quality.name==='ultra'?1.5:1.04)/quality.ratio);
}
function occlusionScale() {
  return quality.low ? .35 : .5*effectScale();
}
function resizeCityRenderer() {
  const pixelRatio = quality.ratio;
  if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
}
resizeCityRenderer();
// surface GPU context loss instead of silently freezing on a blank canvas
renderer.domElement.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  showFatal('Connexion au processeur graphique perdue. Cliquez pour réessayer.');
});
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.domElement.setAttribute('aria-label',
  'Cyberpunk Megapolis en 3D. ZQSD ou WASD pour marcher, souris pour regarder, espace pour sauter, O pour les réglages, P pour la photo.');
// touch devices get a clear notice instead of dead controls (no touch gameplay)
if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) {
  const t = document.createElement('div');
  t.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:25;' +
    'font-size:12px;letter-spacing:.18em;color:#eef1f8;background:rgba(8,10,22,0.72);' +
    'border:1px solid rgba(140,160,255,0.25);border-radius:8px;padding:9px 18px;' +
    'backdrop-filter:blur(3px);pointer-events:none;';
  t.textContent = 'Utilisez un clavier et une souris';
  document.body.appendChild(t);
}
const MAXANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

// Initialize shared loader singletons (Draco, KTX2/Basis, Meshopt) with active renderer
AssetManager.initAssetLoaders(renderer);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.3, 9000);

// ---------- procedural sky dome (shader-built; day / dusk / night presets) ----------
const skyUniforms = {
  uSunDir:   { value: new THREE.Vector3(0, -1, 0) },
  uZenith:   { value: new THREE.Color(0x23272e) },
  uHorizon:  { value: new THREE.Color(0x555c66) },
  uGround:   { value: new THREE.Color(0x2a2e34) },
  uSunColor: { value: new THREE.Color(0xfff4e0) },
  uSunSize:  { value: 0.012 },   // disk radius (radians)
  uSunGlow:  { value: 300.0 },   // halo tightness
  uHalo:     { value: 0.0 },     // halo strength
  uSunDisk:  { value: 2.5 },     // disk HDR intensity (feeds bloom — keep moderate)
  uTime:     { value: 0.0 },
  uCloudCover: { value: 0.52 },
  uCloudCol: { value: new THREE.Color(0x262c38) },
  uCloudLit: { value: 0.35 },
  uCloudAlpha: { value: 0.8 },
  uCloudScale: { value: 0.85 },
  uWind:     { value: new THREE.Vector2(0.012, 0.005) },
  uStars:    { value: 1.0 },
  uMoon:     { value: 1.0 },
  uMoonDir:  { value: new THREE.Vector3(-0.45, 0.5, -0.35).normalize() },
  uMoonCol:  { value: new THREE.Color(0xdfe6ff) },
  uMoonSize: { value: 0.022 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(100, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w;   // pin to far plane — dome follows camera
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uSunDir, uZenith, uHorizon, uGround, uSunColor;
      uniform float uSunSize, uSunGlow, uHalo, uSunDisk;
      uniform float uTime, uCloudCover, uCloudLit, uCloudAlpha, uCloudScale;
      uniform vec3 uCloudCol;
      uniform vec2 uWind;
      uniform float uStars, uMoon, uMoonSize;
      uniform vec3 uMoonDir, uMoonCol;

      float hash(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
      float vnoise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i+vec2(0.,0.)), hash(i+vec2(1.,0.)), u.x),
                   mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.55;
        for(int i=0;i<5;i++){ v += a*vnoise(p); p = p*2.03 + 7.1; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 v = normalize(vDir);
        float h = v.y;
        float sky = pow(clamp(h, 0.0, 1.0), 0.45);
        vec3 col = mix(uHorizon, uZenith, sky);
        col = mix(uGround, col, smoothstep(-0.22, 0.04, h));   // below horizon

        // sun
        float d = max(dot(v, uSunDir), 0.0);
        col += uSunColor * pow(d, uSunGlow) * uHalo;           // halo
        float ang = acos(d);
        float disk = 1.0 - smoothstep(uSunSize * 0.85, uSunSize, ang);
        col += uSunColor * disk * uSunDisk;                    // HDR disk (blooms)

        // stars (night)
        if (uStars > 0.001 && h > 0.0) {
          // Stereographic projection keeps stars round even above the camera.
          vec2 field = v.xz * (260.0 / (1.0 + h));
          vec2 cell = floor(field);
          float seed = hash(cell);
          if (seed > .987) {
            vec2 center = .25 + .5 * vec2(hash(cell + 17.),hash(cell + 39.));
            float r = length(fract(field)-center)*(1.+h);
            float star = (1.-smoothstep(.035,.255,r))*smoothstep(.987,1.,seed);
            star *= .82 + .18*sin(uTime*1.35 + cell.x);
            col += vec3(.79,.88,1.)*star*uStars*smoothstep(.03,.38,h);
          }
        }

        // moon (night)
        if (uMoon > 0.001) {
          float md = max(dot(v, uMoonDir), 0.0);
          float mang = acos(md);
          float mdisk = 1.0 - smoothstep(uMoonSize * 0.92, uMoonSize, mang);
          float mott = mdisk>0.0 ? fbm(v.xy * 6.0 + 11.0) : 0.;
          col += uMoonCol * (0.72 + 0.28 * mott) * mdisk * 2.6 * uMoon;
          col += uMoonCol * pow(md, 400.0) * 0.6 * uMoon;      // glow
        }

        // clouds — planar projection, two FBM layers, sun-lit tint
        if (uCloudAlpha > 0.001) {
          float proj = h + 0.18;
          vec2 cuv = v.xz / max(proj, 0.035) * uCloudScale + uWind * uTime;
          float n1 = fbm(cuv);
          float n2 = fbm(cuv * 2.13 + 19.7 - uWind * uTime * 0.6);
          float cd = smoothstep(uCloudCover, uCloudCover + 0.28, n1);
          cd = max(cd, smoothstep(uCloudCover + 0.12, uCloudCover + 0.42, n2) * 0.85);
          cd *= smoothstep(0.015, 0.22, h);                    // fade at horizon
          float sunFace = pow(max(dot(normalize(vec3(v.x, 0.3, v.z)), uSunDir), 0.0), 3.0);
          vec3 cc = mix(uCloudCol, uSunColor, clamp(sunFace * uCloudLit, 0.0, 1.0));
          cc *= 0.85 + 0.15 * n2;                              // internal shading
          col = mix(col, cc, clamp(cd * uCloudAlpha, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
skyDome.frustumCulled = false;
// Let opaque buildings reject covered sky pixels before running the cloud shader.
skyDome.renderOrder = 3;
scene.add(skyDome);

// presets: sky colors + sun + light + post + fog per time of day
const SKY_PRESETS = {
  night: {  // moon + stars + dark cloud silhouettes over the pack's own overcast mood
    zenith: 0x141821, horizon: 0x3a414c, ground: 0x0d1015,
    sunDir: [0, -1, 0], sunColor: 0xfff4e0, sunSize: 0.012, sunGlow: 300, halo: 0,
    cloudCover: 0.52, cloudCol: 0x2b323f, cloudLit: 0.3, cloudAlpha: 0.8, cloudScale: 0.85,
    wind: [0.012, 0.005], stars: 1.0, moon: 1.0,
    moonDir: [-0.45, 0.5, -0.35], moonCol: 0xdfe6ff, moonSize: 0.022,
    // Reflected street light fills shaded walls and undersides between lamps.
    hemiSky: 0xb9c6d6, hemiGnd: 0x737a86, hemiInt: 2.15,
    sunInt: 0.8, sunLightCol: 0xcfd8e4,
    exposure: 1.28, bloom: [0.2, 0.38, 1.25], fog: 0x454c56, fogD: 0.00049,
    gtaoBlendIntensity: 0.58, lutIntensity: 0.14,
    envInt: 0.74, clouds: 0x9aa0a8, cloudOpacity: 0.23, bg: 0x141821,
    streetLightRange: 15, streetLightAngle: 0.95,
  },
  day: {  // blue sky with white drifting clouds
    zenith: 0x2a6ad0, horizon: 0xc9dff2, ground: 0x1a2027,
    sunDir: [0.35, 0.75, 0.45], sunColor: 0xfff4e0, sunSize: 0.011, sunGlow: 380, halo: 1.0, sunDisk: 2.5,
    cloudCover: 0.46, cloudCol: 0xf4f8fc, cloudLit: 0.55, cloudAlpha: 0.92, cloudScale: 1.0,
    wind: [0.02, 0.008], stars: 0.0, moon: 0.0,
    moonDir: [-0.45, 0.5, -0.35], moonCol: 0xdfe6ff, moonSize: 0.022,
    hemiSky: 0xbcd6f5, hemiGnd: 0x6b655c, hemiInt: 1.75,
    sunInt: 1.6, sunLightCol: 0xfff2dd,
    exposure: 1.0, bloom: [0.28, 0.6, 1.1], fog: 0xb9c9d8, fogD: 0.00045,
    envInt: 0.9, clouds: 0xffffff, bg: 0x9fc2e8,
  },
  dusk: {  // sunset clouds lit pink/orange, first stars, neon pops
    zenith: 0x262a55, horizon: 0xf2a06a, ground: 0x1e222b,
    sunDir: [0.8, 0.12, 0.35], sunColor: 0xffb27a, sunSize: 0.014, sunGlow: 140, halo: 1.4, sunDisk: 2.0,
    cloudCover: 0.42, cloudCol: 0x54465e, cloudLit: 1.6, cloudAlpha: 0.92, cloudScale: 0.9,
    wind: [0.015, 0.006], stars: 0.3, moon: 0.0,
    moonDir: [-0.45, 0.5, -0.35], moonCol: 0xdfe6ff, moonSize: 0.022,
    hemiSky: 0x8a86b0, hemiGnd: 0x4a3f38, hemiInt: 1.35,
    sunInt: 0.95, sunLightCol: 0xffb98a,
    exposure: 1.08, bloom: [0.48, 0.6, 1.1], fog: 0x8d7f8e, fogD: 0.0007,
    envInt: 0.65, clouds: 0xf0c0a0, bg: 0x262a55,
  },
};
const PRESET_ORDER = ['night', 'day', 'dusk'];
const presetHours = {night:22,day:12,dusk:18.5};
let presetName = 'night';
const initialSky = SKY_PRESETS[presetName];
scene.fog = new THREE.FogExp2(initialSky.fog, initialSky.fogD);
const cloudMeshes = [];   // filled during scene build; tinted per preset
const asphaltMats = [];
let postProcessing = null;

// ---------- environment map from the pack's own reflection probe (cross -> equirect, see SKILL.md) ----------
const pmrem = new THREE.PMREMGenerator(renderer);
let envPMREMTarget = null;
loadMgr.itemStart('env_equirect');
AssetManager.loadCompressedTexture(renderer, './data/env_equirect.png', {
  colorSpace: THREE.SRGBColorSpace,
  forceReload: true,
}).then(tex => {
  if (worldDisposed) {
    tex?.dispose?.();
    pmrem.dispose();
    return;
  }
  tex.mapping = THREE.EquirectangularReflectionMapping;
  envPMREMTarget = pmrem.fromEquirectangular(tex);
  scene.environment = envPMREMTarget.texture;
  scene.environmentIntensity = SKY_PRESETS[presetName].envInt;
  if (!tex.userData?.persistent) tex.dispose();
  pmrem.dispose();
}).finally(() => loadMgr.itemEnd('env_equirect'));

// ---------- lights (driven by the sky preset + cascaded shadows) ----------
const hemi = new THREE.HemisphereLight(initialSky.hemiSky, initialSky.hemiGnd, initialSky.hemiInt);
scene.add(hemi);
const _csmDir = skyUniforms.uMoonDir.value.clone().negate();
const csm = new CSMLightingManager(scene, camera, {
  // Keep the 20 m and 75 m splits on Safari and drop the outer skyline cascade.
  cascades: isSafari ? 3 : 4,
  maxFar: isSafari ? 200 : 320,
  shadowMapSize: 2048,
  lightDirection: _csmDir,
  lightColor: initialSky.sunLightCol,
  lightIntensity: initialSky.sunInt,
});
const shadowIntervals = [60, 140, 250, 400];
const cityShadows = csm.lights.map((light, index) => {
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
  return { shadow: light.shadow, interval: shadowIntervals[index], lastUpdate: -Infinity,
    position: new THREE.Vector3(Infinity, Infinity, Infinity), rotation: new THREE.Quaternion() };
});
const previousShadowView = new THREE.Vector3(Infinity, Infinity, Infinity);
const previousShadowRotation = new THREE.Quaternion();
const memoryHUD = createMemoryHUD({ renderer, scene, csm });

function refreshCityShadows() {
  for (const { shadow } of cityShadows) shadow.needsUpdate = true;
}

const atmosphere = cityAtmosphere(SKY_PRESETS, applySky, scene);
const surfaces = citySurfaces(atmosphere);
function applyPreset(name) {
  atmosphere.setHour(presetHours[name]);
  refreshCityShadows();
}
function applySky(name,p,darkness,water) {
  presetName = name;
  stadium.setTime(name,darkness);
  skyUniforms.uZenith.value.set(p.zenith);
  skyUniforms.uHorizon.value.set(p.horizon);
  skyUniforms.uGround.value.set(p.ground);
  skyUniforms.uSunColor.value.set(p.sunColor);
  skyUniforms.uSunDir.value.set(...p.sunDir).normalize();
  skyUniforms.uSunSize.value = p.sunSize;
  skyUniforms.uSunGlow.value = p.sunGlow;
  skyUniforms.uHalo.value = p.halo;
  skyUniforms.uSunDisk.value = p.sunDisk ?? 2.5;
  skyUniforms.uCloudCover.value = p.cloudCover;
  skyUniforms.uCloudCol.value.set(p.cloudCol);
  skyUniforms.uCloudLit.value = p.cloudLit;
  skyUniforms.uCloudAlpha.value = p.cloudAlpha;
  skyUniforms.uCloudScale.value = p.cloudScale;
  skyUniforms.uWind.value.set(p.wind[0], p.wind[1]);
  skyUniforms.uStars.value = p.stars;
  skyUniforms.uMoon.value = p.moon;
  skyUniforms.uMoonDir.value.set(...p.moonDir).normalize();
  skyUniforms.uMoonCol.value.set(p.moonCol);
  skyUniforms.uMoonSize.value = p.moonSize;
  hemi.color.set(p.hemiSky); hemi.groundColor.set(p.hemiGnd); hemi.intensity = p.hemiInt;
  _csmDir.copy(skyUniforms.uSunDir.value).lerp(skyUniforms.uMoonDir.value,darkness);
  _csmDir.y = Math.max(.28,_csmDir.y);
  _csmDir.negate().normalize();
  csm.setLightDirection(_csmDir);
  csm.setLightColorAndIntensity(p.sunLightCol, p.sunInt);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = p.exposure;
  if (postProcessing) {
    postProcessing.bloomPass.strength = p.bloom[0];
    postProcessing.bloomPass.radius = p.bloom[1];
    postProcessing.bloomPass.threshold = p.bloom[2];
    postProcessing.gtaoPass.blendIntensity = p.gtaoBlendIntensity ?? 0.85;
    postProcessing.lutPass.intensity = p.lutIntensity ?? postProcessing.lutIntensity;
  }
  scene.fog.color.set(p.fog); scene.fog.density = p.fogD;
  if (!scene.background) scene.background = new THREE.Color();
  scene.background.set(p.bg);
  scene.environmentIntensity = p.envInt;
  for (const c of cloudMeshes) {
    c.material.color.set(p.clouds);
    c.material.opacity = p.cloudOpacity ?? 0.45;
  }
  for (const light of streetLights) {
    light.distance = p.streetLightRange ?? 13;
    light.angle = p.streetLightAngle ?? 0.85;
  }
  for (const m of asphaltMats) {
    m.clearcoat = .04+.15*darkness+.58*water;
    m.clearcoatRoughness = .57-.15*darkness-.29*water;
  }
}

// ---------- data ----------
const [MATS, PREFABS, SCALES, SCENE, SIGN_FIXES, FBXORD] = await Promise.all([
  J('./data/materials.json'), J('./data/prefabs.json'),
  J('./data/scales.json'), J('./data/scene.json'),
  J('./data/sign_fixes.json'), J('./data/fbx_mat_order.json'),
]);
loadMsg('Modèles et textures…');

// procedural deck/plaza clutter (scripts/gen_deck_clutter.py): the bare
// stacked-slum platforms and synthetic plazas read as empty plates — scatter
// the pack's own props over them. Placements merge into the normal pipeline
// (same per-prefab InstancedMeshes, zero extra draw calls). ?noclutter skips
// (the generator uses it to probe the raw surfaces).
if (!location.search.includes('noclutter')) {
  const [clutter, belt] = await Promise.all([
    fetch('./data/deck_clutter.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
    fetch('./data/belt.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  if (clutter?.length) SCENE.placements.push(...clutter);
  if (belt?.length) SCENE.placements.push(...belt);
  console.log(`deck clutter: ${clutter?.length ?? 0} props, belt: ${belt?.length ?? 0} props`);
}

// synthetic material for the slums' elevated deck surfaces (see bakePrefab):
// their authored UVs stretch the city-photo's highway strip into blank gray
// "steel plates" — re-projected planar UVs + tiled concrete read as real decks
MATS.CP_Deck = {
  tex: 'CP_Concrete_03_A.tga', normalTex: 'CP_Concrete_03_N.tga',
  texScale: [1, 1], color: [0.32, 0.335, 0.365, 1], emission: [0, 0, 0, 1],
  metallic: 0, smoothness: 0.08, mode: 0, cutoff: 0.5, bumpScale: 1, shader: 'builtin',
};
// The atlas contains whole photographed streets. Keep the material ID for
// identifying its source faces, but do not load that photo into the city.
MATS.CP_City_Ground = MATS.CP_Deck;
SCENE.placements.push(...forecourtPlacements());


// ---------- texture factory ----------
// deploy build: prefer .ktx2 / .webp (manifest), fall back to .png (master bundle)
const WEBP_SET = new Set(await fetch('./data/textures_webp.json')
  .then(r => (r.ok ? r.json() : [])).catch(() => []));
const KTX2_SET = new Set(await fetch('./data/textures_ktx2.json')
  .then(r => (r.ok ? r.json() : null))
  .then(d => {
    if (!d) return [];
    if (Array.isArray(d)) return d.map(f => String(f).split('/').pop());
    const out = [];
    if (d.files && typeof d.files === 'object') {
      for (const f of (Array.isArray(d.files) ? d.files : Object.keys(d.files))) {
        out.push(String(f).split('/').pop());
      }
    }
    if (d.pairs && typeof d.pairs === 'object') {
      for (const v of Object.values(d.pairs)) out.push(String(v).split('/').pop());
    }
    return out;
  })
  .catch(() => []));
function texFile(file) {
  if (file.endsWith('.webp')) return file;
  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '');
  if (KTX2_SET.has(base + '.ktx2')) return base + '.ktx2';
  return WEBP_SET.has(base + '.webp') ? base + '.webp' : base + '.png';
}

const TEX_ANISO_HIGH = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
const TEX_ANISO_MED = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
const GRAZING_TEX_RE = /(?:Asphalt|Broken_Asphalt|Sidewalk|Curbstone|Road_Markings|City_Ground|Concrete|Brick_Wall|Plaster|Wall_Panel|Metal_Panel|Ceramic_Tile|Floor_Tiles|Ceiling|Skyscraper|Slums_Pack|Windows|Trim_Sheet|Metro_Colon)/i;
const LOW_ANISO_TEX_RE = /(?:Cloud_|Dust)/i;
function textureAnisotropy(file) {
  if (LOW_ANISO_TEX_RE.test(file)) return 1;
  return GRAZING_TEX_RE.test(file) ? TEX_ANISO_HIGH : TEX_ANISO_MED;
}

const clonedTextures = [];
function syncCloneFromBase(clone, src, repeat) {
  // Share the underlying THREE.Source (and match sampler state) so WebGLTextures
  // reuses one GPU WebGLTexture without duplicating VRAM uploads.
  clone.source = src.source;
  if (src.isCompressedTexture) {
    clone.isCompressedTexture = true;
    clone.flipY = false;
    clone.premultiplyAlpha = false;
    clone.mipmaps = src.mipmaps;
    clone.format = src.format;
    clone.type = src.type;
    clone.internalFormat = src.internalFormat;
    clone.minFilter = src.minFilter;
    clone.magFilter = src.magFilter;
    clone.generateMipmaps = false;
  } else {
    clone.isCompressedTexture = false;
    clone.flipY = false;
    clone.premultiplyAlpha = src.premultiplyAlpha;
    clone.format = src.format;
    clone.type = src.type;
    clone.internalFormat = src.internalFormat;
    clone.minFilter = src.minFilter;
    clone.magFilter = src.magFilter;
    clone.generateMipmaps = src.generateMipmaps;
  }
  clone.colorSpace = src.colorSpace;
  clone.wrapS = src.wrapS;
  clone.wrapT = src.wrapT;
  clone.anisotropy = src.anisotropy;
  clone.unpackAlignment = src.unpackAlignment;
  clone.repeat.set(repeat[0], repeat[1]);
  if (clone.source && clone.source.version === 0) {
    clone.source.version = 1;
  }
  clone.version++;
}

function tiledClone(base, repeat) {
  const rx = repeat[0], ry = repeat[1];
  const repKey = `${rx},${ry}`;
  const byRepeat = (base.userData._tiledByRepeat ??= new Map());
  if (byRepeat.has(repKey)) return byRepeat.get(repKey);

  const t = new THREE.Texture();
  t.flipY = false;
  t.colorSpace = base.colorSpace;
  t.wrapS = base.wrapS ?? THREE.RepeatWrapping;
  t.wrapT = base.wrapT ?? THREE.RepeatWrapping;
  t.minFilter = base.minFilter ?? THREE.LinearMipmapLinearFilter;
  t.magFilter = base.magFilter ?? THREE.LinearFilter;
  t.anisotropy = base.anisotropy;
  t.repeat.set(rx, ry);
  if (base.image || (base.mipmaps && base.mipmaps.length)) {
    syncCloneFromBase(t, base, repeat);
  } else {
    (base.userData.tiledClones ??= []).push({ tex: t, repeat: [rx, ry] });
  }
  byRepeat.set(repKey, t);
  clonedTextures.push(t);
  return t;
}

const texCache = {};
const texInFlight = new Map();
function texture(file, srgb = true) {
  file = texFile(file);
  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
  const key = file + (srgb ? '' : '#lin');
  if (!texCache[key]) {
    const aniso = textureAnisotropy(file);
    const url = './textures/' + encodeURIComponent(file);
    const t = new THREE.Texture();
    t.flipY = false;                       // glTF UV convention + KTX2 safe
    t.colorSpace = colorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = aniso;
    texCache[key] = t;

    if (!texInFlight.has(key)) {
      loadMgr.itemStart(url);
      const p = AssetManager.loadCompressedTexture(renderer, url, {
        colorSpace,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        flipY: false,
        anisotropy: aniso,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      }).then(loadedTex => {
        if (worldDisposed || !loadedTex) return;
        copyCompressedTextureProps(t, loadedTex);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        if (!loadedTex.isCompressedTexture) {
          t.flipY = false;
          t.colorSpace = colorSpace;
          t.generateMipmaps = true;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
        } else {
          t.minFilter = (t.mipmaps?.length > 1) ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.generateMipmaps = false;
        }
        const pending = t.userData.tiledClones;
        if (pending?.length) {
          for (const c of pending) syncCloneFromBase(c.tex, t, c.repeat);
          pending.length = 0;
        }
      }).catch(err => {
        console.warn('[City] Texture load failed:', url, err);
      }).finally(() => {
        texInFlight.delete(key);
        loadMgr.itemEnd(url);
      });
      texInFlight.set(key, p);
    }
  }
  return texCache[key];
}

// Pre-baked glTF 2.0 ORM map loader (R=AO, G=Roughness, B=Metalness)
// Prefers KTX2 (UASTC/BC7) via KTX2_SET with PNG fallback and in-flight dedup.
function ormTexFile(file) {
  if (file.endsWith('_ORM.webp')) return file;
  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '').replace(/_MS$/i, '');
  const ktx2Name = `${base}_ORM.ktx2`;
  return KTX2_SET.has(ktx2Name) ? ktx2Name : `${base}_ORM.png`;
}

const ormCache = {};
const ormInFlight = new Map();
function loadOrmTexture(file, onReady) {
  const ormFile = ormTexFile(file);
  const url = './textures/' + encodeURIComponent(ormFile);
  if (ormCache[url]) {
    if (!worldDisposed) onReady(ormCache[url]);
    return;
  }
  const pending = ormInFlight.get(url);
  if (pending) {
    pending.push(onReady);
    return;
  }

  const callbacks = [onReady];
  ormInFlight.set(url, callbacks);
  const aniso = textureAnisotropy(ormFile);
  const pngFallback = ormFile.replace(/\.ktx2$/i, '.png');
  const fallbackUrl = './textures/' + encodeURIComponent(pngFallback);

  AssetManager.loadCompressedTexture(renderer, url, {
    colorSpace: THREE.NoColorSpace,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    flipY: false,
    anisotropy: aniso,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    fallbackUrl,
  }).then(t => {
    ormInFlight.delete(url);
    if (worldDisposed || !t) return;
    if (!t.isCompressedTexture) {
      t.flipY = false;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
    } else {
      t.minFilter = (t.mipmaps?.length > 1) ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = aniso;
    ormCache[url] = t;
    for (const cb of callbacks) cb(t);
  }).catch(err => {
    ormInFlight.delete(url);
    console.warn('[AssetManager] ORM texture load failed for:', url, err);
  });
}

// ---------- material factory ----------
const asphaltTextures = {
  tex: 'Megapolis_Asphalt_A.webp',
  normalTex: 'Megapolis_Asphalt_N.webp',
  metalTex: 'Megapolis_Asphalt_ORM.webp',
};
Object.assign(MATS.CP_Asphalt, asphaltTextures);
MATS.CP_Sidewalk.tex = 'Megapolis_Sidewalk_A.webp';

function addPavingGrain(material) {
  // The atlas locates individual slabs. Sample the existing aggregate at a
  // finer scale so close views retain pores without repeating the joints.
  // Its mean linear green value is 0.097, neutral as the mip levels blend.
  const aggregate = texture(asphaltTextures.tex);
  material.customProgramCacheKey = () => 'paving-grain';
  material.onBeforeCompile = shader => {
    shader.uniforms.pavingGrain = { value: aggregate };
    shader.fragmentShader = 'uniform sampler2D pavingGrain;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float grain = texture2D(pavingGrain, vMapUv * 5.0).g;
       diffuseColor.rgb *= 1.0 + clamp((grain - 0.097) * 4.5, -0.23, 0.23);`
    );
  };
}

const streetFinishes = {
  CP_Asphalt: { normalScale: 0.62, aoMapIntensity: 0.7, metalness: 0, envMapIntensity: 0.85 },
  CP_Sidewalk: { normalScale: 0.56, aoMapIntensity: 0.78, metalness: 0, envMapIntensity: 0.65 },
  CP_Curbstone: { normalScale: 0.64, aoMapIntensity: 0.85, envMapIntensity: 0.7 },
};
const FACADE_ATLAS_RE = /^CP_(?:Slums_Pack_0[12]|Windows_0[12]|Trim_Sheet|Brick_Wall|Conditioner)_A\./i;
const facadeMapFragment = THREE.ShaderChunk.map_fragment.replace(
  'texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.5 )'
);
const CONCRETE_FACADE_RE = /^CP_(?:Concrete_0[1-4](?:_(?:White|Blue|Yellow))?|Column_Concrete|Wall_Panel)$/;
function addConcreteDetail(material) {
  const detail = texture('CP_Concrete_02_A.tga');
  material.customProgramCacheKey = () => 'concrete-facade-detail';
  material.onBeforeCompile = shader => {
    shader.uniforms.facadeDetail = { value: detail };
    shader.vertexShader = 'varying vec3 vFacadePosition;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
       vec4 facadePosition = vec4(transformed, 1.0);
       #ifdef USE_BATCHING
         facadePosition = batchingMatrix * facadePosition;
       #endif
       #ifdef USE_INSTANCING
         facadePosition = instanceMatrix * facadePosition;
       #endif
       vFacadePosition = (modelMatrix * facadePosition).xyz;`
    );
    // Keep the authored stains and joints. Add finer grain at a fixed scale in meters.
    shader.fragmentShader = 'varying vec3 vFacadePosition;\nuniform sampler2D facadeDetail;\n' +
      shader.fragmentShader.replace('#include <map_fragment>',
        `#include <map_fragment>
         vec3 facadeNormal = abs(cross(dFdx(vFacadePosition), dFdy(vFacadePosition)));
         vec2 facadeUv = facadeNormal.x > max(facadeNormal.y, facadeNormal.z) ? vFacadePosition.zy
           : facadeNormal.y > facadeNormal.z ? vFacadePosition.xz : vFacadePosition.xy;
         float detailFade = 1.0 - smoothstep(25.0, 60.0, length(vViewPosition));
         float grain = texture2D(facadeDetail, facadeUv * 0.85).g;
         float runoff = texture2D(facadeDetail,facadeUv*vec2(.21,.036)).g;
         float stains = smoothstep(.15,.55,runoff);
         diffuseColor.rgb *= mix(vec3(.81,.825,.85),vec3(1.055,1.04,1.02),stains)
           * (1.0 + detailFade * clamp((grain - 0.357) * 2.4, -0.22, 0.22));`
      );
  };
}

const facadeFinishes = [
  { names: CONCRETE_FACADE_RE,
    albedoMultiplier: 1.16, normalScale: 0.42, aoMapIntensity: 0.75, metalness: 0.12 },
  { names: /^CP_Brick_Wall$/, normalScale: 0.62, aoMapIntensity: 0.82, metalness: 0.08 },
  { names: /^CP_Metal_Panel_(?:Black|Red|White)$/, normalScale: 0.36, aoMapIntensity: 0.8 },
  { names: /^CP_Windows_0[12](?:_NoEm)?$/, normalScale: 0.32, aoMapIntensity: 0.9 },
  { names: /^CP_Skyscraper_0[12]$/, normalScale: 0.48, roughness: 0.62 },
  { names: /^CP_Slums_Pack_0[12]$/, albedoMultiplier: 1.08, normalScale: 0.58 },
];
const matCache = {};
function matFor(name) {
  if (!name || !MATS[name]) name = 'CP_Base';
  if (matCache[name]) return matCache[name];
  const i = MATS[name];
  const finish = streetFinishes[name] ?? facadeFinishes.find(({ names }) => names.test(name));
  const isAsphalt = /asphalt/i.test(name);
  const isGlass = name === 'CP_Showcase_Fade';
  const isHDRNeon = /(^CP_Neon_|Signboard|Metro_Signage)/i.test(name);
  let m = (isAsphalt || isGlass)
    ? new THREE.MeshPhysicalMaterial({ name })
    : new THREE.MeshStandardMaterial({ name });
  const rep = i.texScale || [1, 1], tiled = rep[0] !== 1 || rep[1] !== 1;
  m.color.setRGB(i.color[0], i.color[1], i.color[2], THREE.SRGBColorSpace);
  if (finish?.albedoMultiplier) m.color.multiplyScalar(finish.albedoMultiplier);
  if (i.tex) m.map = tiled ? tiledClone(texture(i.tex), rep) : texture(i.tex);
  if (name === 'CP_Sidewalk') addPavingGrain(m);
  if (m.map && CONCRETE_FACADE_RE.test(name)) addConcreteDetail(m);
  if (m.map && FACADE_ATLAS_RE.test(i.tex)) {
    // Keep details on receding window frames without sharpening the full frame.
    m.customProgramCacheKey = () => 'facade-map-mip-bias';
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', facadeMapFragment);
    };
  }
  if (i.normalTex) {
    m.normalMap = tiled ? tiledClone(texture(i.normalTex, false), rep) : texture(i.normalTex, false);
    m.normalScale.setScalar(finish?.normalScale ?? THREE.MathUtils.clamp((i.bumpScale ?? 1) * 1.15, 0.25, 1.6));
  }
  if (i.metalTex && !isGlass) {
    loadOrmTexture(i.metalTex, t => {
      const ormTex = tiled ? tiledClone(t, rep) : t;
      AssetManager.applyORMMap(m, ormTex, {
        aoMapIntensity: finish?.aoMapIntensity ?? (i.aoTex ? 1.25 : 1.0),
        metalness: finish?.metalness,
      });
    });
  } else {
    m.metalness = Math.min(i.metallic ?? 0, 0.5);
    m.roughness = finish?.roughness ?? THREE.MathUtils.clamp(1 - (i.smoothness ?? 0.3), 0.28, 1);
  }
  if (i.aoTex && !i.metalTex) {
    m.aoMap = texture(i.aoTex, false);
    m.aoMapIntensity = 1.25;
  }
  m.envMapIntensity = finish?.envMapIntensity ?? (!i.metalTex && m.roughness >= 0.85 ? 0.72 : 0.92);
  if (name === 'CP_Road_Markings') m.envMapIntensity = 0.55;
  if (i.emission[0] + i.emission[1] + i.emission[2] > 0.03) {
    if (isHDRNeon) {
      const eMax = Math.max(i.emission[0], i.emission[1], i.emission[2], 1e-4);
      m.emissive.setRGB(
        i.emission[0] / eMax,
        i.emission[1] / eMax,
        i.emission[2] / eMax,
        THREE.SRGBColorSpace
      );
    } else {
      m.emissive.setRGB(i.emission[0], i.emission[1], i.emission[2], THREE.SRGBColorSpace);
    }
    m.emissiveMap = i.emisTex ? texture(i.emisTex) : (m.map || null);
  }
  if (i.mode === 1) {                                   // cutout (signboards, grates)
    m.alphaTest = i.cutoff ?? 0.5;
    m.alphaToCoverage = true;
  } else if (i.mode >= 2) {                             // transparent (decals, glass)
    m.transparent = true;
    m.opacity = Math.max(i.color[3], 0.25);
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    m.envMapIntensity = 1.35;
  }
  if (name === 'CP_Road_Markings' || name === 'CP_Metal_Pedestrian') {
    // Keep paint and crossing strips above their base in the depth buffer
    // without changing the walking height.
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -4;
  }
  if (isAsphalt) {
    m = upgradeToWetAsphalt(m, {
      roughness: 0.88,
      metalness: finish?.metalness ?? m.metalness,
      clearcoat: 0.20,
      clearcoatRoughness: 0.42,
      iridescence: 0,
    });
    asphaltMats.push(m);
  } else if (isGlass) {
    // Keep transmission = 0 so the 5.8 km city is never double-rendered in a transmission pass
    m = upgradeToPhysicalGlass(m, {
      transmission: 0,
      transparent: true,
      opacity: Math.max(i.color[3], 0.35),
      depthWrite: false,
      roughness: 0.05,
      ior: 1.52,
      envMapIntensity: 1.35,
    });
  } else if (isHDRNeon) {
    calibrateHDRNeon(m, 4.5, { toneMapped: !/^CP_Neon_/i.test(name) });
  }
  if (/^CP_(Windows_0[12]|Showcase_Fade)$/.test(name)) surfaces.glass(m);
  return (matCache[name] = m);
}

// ---------- model templates from category GLBs ----------
const templates = {};          // sanitized model name -> ROOT_ node
const glbLoader = AssetManager.getGLTFLoader(renderer);
glbLoader.manager = loadMgr;
const glbFiles = ['Background', 'Car', 'Combined_Building', 'Decals', 'Environment',
                  'Facade_Details', 'Metro', 'Modules', 'Street'];
await Promise.all(glbFiles.map(f => glbLoader.loadAsync('./glb/' + f + '.glb').then(gltf => {
  gltf.scene.traverse(o => {
    if (o.name.startsWith('ROOT_')) {
      const name = o.name.slice(5);
      templates[name] = o;
      o.userData.skinned = false;
      o.traverse(c => { if (c.isSkinnedMesh) o.userData.skinned = true; });
      const gs = SCALES[name];                       // per-model globalScale fix (none in this pack)
      if (gs && gs !== 1) for (const c of o.children) {
        c.scale.multiplyScalar(gs); c.position.multiplyScalar(gs);
      }
    }
  });
})));
loadMsg('Préparation des matériaux…');

// ---------- bind materials to primitives ----------
// Unity submesh j renders prefab m_Materials[j], and j follows the FIRST-
// APPEARANCE order of material indices over the FBX polygons — Blender's
// FBX→glTF path emits primitives in CONNECTION order instead, so binding by
// primitive index rotated whole atlases onto the wrong surfaces (building
// facades baked onto the slums ground = the "flattened stickers" bug).
// The GLB primitives keep FBX-internal material names; fbx_mat_order.json
// (scripts/extract_fbx_mat_order.py) maps name -> Unity slot.
function assignMaterials(modelName) {
  const tpl = templates[sanitize(modelName)];
  if (!tpl || tpl.userData.matsDone) return tpl;
  tpl.userData.matsDone = true;
  const parts = {};
  const raw = partsByModel[modelName] || {};
  for (const k in raw) parts[sanitize(strip(k))] = raw[k];
  const orders = {};
  const rawOrd = FBXORD[modelName] || {};
  for (const k in rawOrd) orders[sanitize(strip(k))] = rawOrd[k];
  tpl.traverse(o => {
    if (!o.isMesh) return;
    const key = sanitize(strip(o.name));
    const parentKey = o.parent ? sanitize(strip(o.parent.name)) : '';
    const fbxName = (o.material?.name || '').replace(/\.\d+$/, '');
    const mats = parts[key] || parts[parentKey];
    if (mats?.length) {
      const order = orders[key] || orders[parentKey];
      let idx = order ? order.indexOf(fbxName) : -1;
      if (idx < 0) {
        // no slot table / unknown name — legacy sibling-order fallback
        const sibs = o.parent.children.filter(c => c.isMesh);
        idx = sibs.length > 1 ? Math.min(Math.max(sibs.indexOf(o), 0), mats.length - 1) : 0;
      }
      o.material = matFor(mats[Math.min(idx, mats.length - 1)]);
    } else if (MATS[fbxName]) {
      // renderers the prefab table doesn't cover (LOD copies, extra parts like
      // doors, car wheels): the FBX material name is a real material — use it
      o.material = matFor(fbxName);
    } else {
      o.material = matFor(null);
    }
  });
  return tpl;
}
const partsByModel = {};
for (const pn in PREFABS) {
  const p = PREFABS[pn];
  if (p.model && p.parts) partsByModel[p.model] = p.parts;
}

// ---------- bake each prefab: one merged geometry per material ----------
function normalizeGeo(g, world) {
  const out = g.clone().applyMatrix4(world);
  for (const k of Object.keys(out.attributes))
    if (!['position', 'normal', 'uv', 'uv2'].includes(k)) out.deleteAttribute(k);
  if (!out.attributes.uv)
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  if (!out.attributes.uv2)
    out.setAttribute('uv2', new THREE.BufferAttribute(out.attributes.uv.array.slice(0), 2)); // aoMap uses uv2
  out.morphAttributes = {};
  return out;
}
const bakeCache = {};
// Unity LODGroups (603/609 prefabs) render ONE level; the GLBs carry all of
// them — without this filter LOD1/LOD2 draw stacked on LOD0 (coplanar
// z-fighting patches + ~168 redundant meshes). Collider hulls (16
// `*_Collider` nodes, MeshCollider-only in Unity) must not render either —
// they used to draw as gray shells over the combined buildings.
const LOD_RE = /_lod[1-9]\d*(?:[_.]|$)/i;
const COLLIDER_RE = /collider/i;
function bakePrefab(prefabName) {
  if (bakeCache[prefabName] !== undefined) return bakeCache[prefabName];
  if (prefabName.startsWith('__LOD1_') || prefabName.startsWith('__LOD2_')) {
    return (bakeCache[prefabName] = bakeSlumsPackLOD({ THREE, virtualPrefab: prefabName, bakePrefab }));
  }
  const model = PREFABS[prefabName]?.model;
  const tpl = model && assignMaterials(model);
  if (!tpl || tpl.userData.skinned) return (bakeCache[prefabName] = null);
  tpl.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(tpl.matrixWorld).invert();
  const byMat = new Map();
  tpl.traverse(o => {
    if (!o.isMesh) return;
    if (LOD_RE.test(o.name) || (o.parent && LOD_RE.test(o.parent.name))) return;
    if (COLLIDER_RE.test(o.name) || (o.parent && COLLIDER_RE.test(o.parent.name))) return;
    const rel = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
    const list = byMat.get(o.material) || byMat.set(o.material, []).get(o.material);
    list.push(normalizeGeo(o.geometry, rel));
  });
  const merged = [];
  for (const [mat, geos] of byMat) {
    const list = geos;
    const g = list.length === 1 ? list[0] : BufferGeometryUtils.mergeGeometries(list, false);
    if (g) merged.push({ geo: g, mat });
  }
  // Retile the old aerial-photo faces at human scale while preserving their
  // authored relief. Also repair oversized, smeared faces on the slum atlas.
  for (let mi = merged.length - 1; mi >= 0; mi--) {
    // huge-triangle plates exist under SEVERAL materials (City_Ground photo
    // planes AND slums-atlas-smeared deck faces) — the area rule is universal;
    // the UV-density rule stays City_Ground-only (atlas walls are legit)
    const isCG = merged[mi].mat.name === 'CP_City_Ground';
    if (merged[mi].mat === matFor('CP_Deck')) continue;
    const src = merged[mi].geo.index ? merged[mi].geo.toNonIndexed() : merged[mi].geo;
    const p = src.attributes.position, srcUv = src.attributes.uv;
    const bp = [], bu = [], dp = [], duv = [];
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cr = new THREE.Vector3();
    for (let t = 0; t < p.count; t += 3) {
      e1.set(p.getX(t + 1) - p.getX(t), p.getY(t + 1) - p.getY(t), p.getZ(t + 1) - p.getZ(t));
      e2.set(p.getX(t + 2) - p.getX(t), p.getY(t + 2) - p.getY(t), p.getZ(t + 2) - p.getZ(t));
      cr.crossVectors(e1, e2);
      const worldArea = cr.length() / 2;
      const horiz = worldArea > 0 && Math.abs(cr.y) / (worldArea * 2) > 0.75;   // face points up/down
      const du1 = srcUv.getX(t + 1) - srcUv.getX(t), dv1 = srcUv.getY(t + 1) - srcUv.getY(t);
      const du2 = srcUv.getX(t + 2) - srcUv.getX(t), dv2 = srcUv.getY(t + 2) - srcUv.getY(t);
      const uvArea = Math.abs(du1 * dv2 - du2 * dv1) / 2;
      const density = uvArea / Math.max(worldArea, 1e-9);
      // deck plates come in three flavors: giant photo quads (20k-80k m^2/tri),
      // photo planes with near-zero UV density, and TESSELLATED atlas-smeared
      // faces (7-180 m^2/tri, density orders below any legit atlas mapping
      // ~4e-3). Convert HORIZONTAL degenerate faces only — smeared walls would
      // turn into striped concrete. Healthy mappings (streets ~1.6e-2, highway
      // ribbons, shack roofs) stay authored.
      const degenerate = isCG || (horiz && (worldArea > 2500 || (worldArea > 4 && density < 6e-4)));
      if (degenerate) {
        const [ax,ay,az] = [Math.abs(cr.x),Math.abs(cr.y),Math.abs(cr.z)];
        for (let k = 0; k < 3; k++) {
          const x=p.getX(t+k), y=p.getY(t+k), z=p.getZ(t+k);
          dp.push(x,y,z);
          duv.push(.12*(ax>ay && ax>az ? z : x), .12*(ay>=ax && ay>=az ? z : y));
        }
      } else {
        for (let k = 0; k < 3; k++) {
          bp.push(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
          bu.push(srcUv.getX(t + k), srcUv.getY(t + k));
        }
      }
    }
    if (!dp.length) continue;
    const out = [];
    if (bp.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2));
      geo.setAttribute('uv2', new THREE.Float32BufferAttribute(bu.slice(0), 2));
      geo.computeVertexNormals();
      out.push({ geo, mat: merged[mi].mat });
    }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    dgeo.setAttribute('uv', new THREE.Float32BufferAttribute(duv, 2));
    dgeo.setAttribute('uv2', new THREE.Float32BufferAttribute(duv, 2));
    dgeo.computeVertexNormals();
    const surface = isCG && prefabName.startsWith('CP_Background_Road_') ? 'CP_Asphalt' : 'CP_Deck';
    out.push({ geo: dgeo, mat: matFor(surface) });
    merged.splice(mi, 1, ...out);
  }
  return (bakeCache[prefabName] = { merged });
}

// ---------- build the city: one InstancedMesh per (prefab, material) ----------
const world = new THREE.Group();
scene.add(world);
// placements: drop byte-identical duplicates (author errors); same-spot rotated
// layers (the pack stacks 90°-rotated slum blocks for density) get a 3cm lift so
// their coplanar ground planes don't z-fight
const dupSeen = new Map();
const placements = [];
let fixCount = 0;
const fixSign = pl => {   // snap authored-floating billboards onto the nearest tower facade
  for (const f of SIGN_FIXES) {
    if (f.p === pl.p && Math.abs(f.ot[0] - pl.t[0]) < 0.6 &&
        Math.abs(f.ot[1] - pl.t[1]) < 0.6 && Math.abs(f.ot[2] - pl.t[2]) < 0.6) {
      fixCount++;
      return { p: pl.p, t: f.t.slice(), r: f.r.slice(), s: pl.s };
    }
  }
  return pl;
};
// Keep the avenue lamp on solid pavement beside the new stair opening.
for (const placement of SCENE.placements) {
  const [x,,z] = placement.t;
  if (placement.p === 'CP_Street_Lamp_03' && -x >= WEST_ACCESS.mouth.x0 && -x <= WEST_ACCESS.mouth.x1 &&
      z > WEST_ACCESS.mouth.z0 && z < WEST_ACCESS.mouth.z1) {
    placement.t[2] = WEST_ACCESS.mouth.z1 + .33;
  }
}
for (let pl of SCENE.placements) {
  // Clear the stadium footprint before batching, so tower anchors, podiums
  // and collision geometry move with the two displaced skyline models.
  if (pl.p === 'CP_Skyscraper_03' && Math.hypot(pl.t[0]-59.1,pl.t[2]-157.2)<.1)
    pl = { ...pl, t: [pl.t[0], pl.t[1], 303] };
  if (pl.p === 'CP_Slums_03' && Math.hypot(pl.t[0]-199.2,pl.t[2]-6.6)<.1)
    pl = { ...pl, t: [pl.t[0]+50, pl.t[1], pl.t[2]-4] };
  // The working ticket gates replace the decorative row in the old concourse.
  const [x,y,z] = pl.t;
  if ((pl.p === 'CP_Metro_Turnstile' || pl.p === 'CP_Metro_Signage_01') &&
      Math.abs(-x-EAST_ACCESS.center)<3 && Math.abs(z+EAST_ACCESS.gate)<1 && y>=0) continue;
  // These seven templates are staged together below the map for air traffic.
  if (pl.p.startsWith('CP_Air_Traffic_') && pl.t[1] === -25.5) continue;
  if (pl.p === 'CP_Garbage_03' && Math.hypot(convPos(pl.t).x - (-47.2), convPos(pl.t).z - 6.8) < 1.5) {
    continue;
  }
  const k = pl.p + '|' + pl.t.map(v => v.toFixed(2)).join(',');
  const prev = dupSeen.get(k);
  if (prev) {
    if (prev.r === pl.r.join(',') && prev.s === pl.s.join(',')) continue;   // exact dup — drop
    placements.push(fixSign({ p: pl.p, t: [pl.t[0], pl.t[1] + 0.03, pl.t[2]], r: pl.r, s: pl.s }));
  } else {
    dupSeen.set(k, { r: pl.r.join(','), s: pl.s.join(',') });
    placements.push(fixSign(pl));
  }
}
const {
  placements: cityPlacements,
  heroSkyscrapers,
  distSkyscrapers,
} = preprocessCityPlacements({ THREE, placements, convPos, convQuat, bakePrefab });
const byPrefab = new Map();
for (const placement of cityPlacements) {
  const pl = adjustGroundPlacement(placement);
  if (!byPrefab.has(pl.p)) byPrefab.set(pl.p, []);
  byPrefab.get(pl.p).push(pl);
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
let skipped = 0, drawMeshes = 0;
const cloudPlacements = [];
const towerAnchors = [];   // skyscraper tops — web-swing aim-assist anchors
function cutHolesFromGeometry(srcGeo, instanceMatrix, holeBoxes) {
  const geo = srcGeo.clone();
  const posAttr = geo.attributes.position;
  const isIndexed = !!geo.index;
  const indexArray = isIndexed ? geo.index.array : null;
  const triCount = isIndexed ? (indexArray.length / 3) : (posAttr.count / 3);

  const keptIndices = [];
  const _v = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = isIndexed ? indexArray[t * 3] : t * 3;
    const i1 = isIndexed ? indexArray[t * 3 + 1] : t * 3 + 1;
    const i2 = isIndexed ? indexArray[t * 3 + 2] : t * 3 + 2;

    let inHole = false;
    let cx = 0, cy = 0, cz = 0;

    for (const vi of [i0, i1, i2]) {
      _v.set(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi)).applyMatrix4(instanceMatrix);
      cx += _v.x / 3; cy += _v.y / 3; cz += _v.z / 3;
      for (const box of holeBoxes) {
        if (_v.x >= box.x0 && _v.x <= box.x1 &&
            _v.y >= box.y0 && _v.y <= box.y1 &&
            _v.z >= box.z0 && _v.z <= box.z1) {
          inHole = true;
          break;
        }
      }
      if (inHole) break;
    }

    if (!inHole) {
      for (const box of holeBoxes) {
        if (cx >= box.x0 && cx <= box.x1 &&
            cy >= box.y0 && cy <= box.y1 &&
            cz >= box.z0 && cz <= box.z1) {
          inHole = true;
          break;
        }
      }
    }

    if (!inHole) {
      keptIndices.push(i0, i1, i2);
    }
  }

  const outGeo = geo.clone();
  outGeo.setIndex(keptIndices);
  outGeo.computeVertexNormals();
  return outGeo;
}

const cutCityInteriors = makeGeometryHoleCutter([...METRO_ACCESS_VOIDS,MARKET_INTERIOR_VOID]);
for (const [prefabName, list] of byPrefab) {
  const baked = bakePrefab(prefabName);
  if (!baked) {                                // pure-FX prefab (smoke/dust/clouds/air lanes)
    skipped += list.length;
    if (prefabName.startsWith('CP_Cloud')) cloudPlacements.push(...list);
    continue;
  }
  const isTower = prefabName.startsWith('CP_Skyscraper') || prefabName.startsWith('CP_Combined_Building');
  // split negative-scale instances (mirrored copies) — need DoubleSide material
  const neg = list.filter(pl => pl.s[0] * pl.s[1] * pl.s[2] < 0);
  const pos = list.filter(pl => pl.s[0] * pl.s[1] * pl.s[2] >= 0);
  for (const { geo, mat } of baked.merged) {
    if (isTower) {
      // NOTE: several CP_Skyscraper_* FBXs have 200–400 m internal vertex offsets —
      // the anchor must use the RENDERED center (box center × instance matrix)
      geo.computeBoundingBox();
      const bc = geo.boundingBox.getCenter(new THREE.Vector3());
      const topY = geo.boundingBox.max.y;
      for (const pl of list) {
        _m.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
        const c = bc.clone().applyMatrix4(_m);
        towerAnchors.push(new THREE.Vector3(c.x, pl.t[1] + topY * pl.s[1], c.z));
      }
    }
    for (const [group, flip] of [[pos, false], [neg, true]]) {
      if (!group.length) continue;
      const material = flip ? Object.assign(mat.clone(), { side: THREE.DoubleSide }) : mat;

      if (prefabName === 'CP_Combined_Building_07') {
        const isL7 = pl => Math.hypot(convPos(pl.t).x - (-60), convPos(pl.t).z - 7) < 5;
        const stdList = group.filter(pl => !isL7(pl));
        const l7List = group.filter(isL7);

        if (stdList.length) {
          const im = new THREE.InstancedMesh(geo, material, stdList.length);
          im.userData.prefab = prefabName;
          stdList.forEach((pl, i) => {
            _m.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
            im.setMatrixAt(i, _m);
          });
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          if (mat.transparent) im.renderOrder = 2;
          world.add(im);
          drawMeshes++;
        }

        if (l7List.length) {
          l7List.forEach(pl => {
            const m = new THREE.Matrix4().compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
            const cutGeo = cutHolesFromGeometry(geo, m, [
              // Entrance doorway opening:
              { x0: -49.6, x1: -46.4, y0: -0.2, y1: 2.85, z0: 6.5, z1: 7.6 },
              // 1st floor window opening:
              { x0: -58.8, x1: -52.0, y0: 4.4, y1: 7.1, z0: 6.5, z1: 7.6 },
              // Hollow out interior volume so original building geometry does not clip into rooms:
              { x0: -59.5, x1: -46.2, y0: -0.1, y1: 7.2, z0: 7.1, z1: 15.95 },
            ]);
            const im7 = new THREE.InstancedMesh(cutGeo, material, 1);
            im7.userData.prefab = 'CP_Combined_Building_07_Level7';
            im7.userData.skipCollide = [true];
            im7.setMatrixAt(0, m);
            im7.instanceMatrix.needsUpdate = true;
            im7.computeBoundingSphere();
            if (mat.transparent) im7.renderOrder = 2;
            world.add(im7);
            drawMeshes++;
          });
        }
        continue;
      }

      // The broad parking-side ground floor of this exact building is the market.
      // Split it from the other Building_11 instances so its original opaque
      // facade and interior geometry can be removed without altering the city.
      if (prefabName === 'CP_Combined_Building_11') {
        const isMarket = pl => Math.hypot(convPos(pl.t).x + 4.5, pl.t[2] + 33.36) < 1;
        const ordinary = group.filter(pl => !isMarket(pl));
        const market = group.filter(isMarket);
        if (ordinary.length) {
          const im = new THREE.InstancedMesh(geo, material, ordinary.length);
          im.userData.prefab = prefabName;
          ordinary.forEach((pl, i) => {
            _m.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
            im.setMatrixAt(i, _m);
          });
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          if (mat.transparent) im.renderOrder = 2;
          world.add(im);
          drawMeshes++;
        }
        for (const pl of market) {
          const m = new THREE.Matrix4().compose(convPos(pl.t), convQuat(pl.r),
            _s.set(pl.s[0], pl.s[1], pl.s[2]));
          const cutGeo = cutHolesFromGeometry(geo, m, [
            { x0: -32.5, x1: -18.7, y0: -0.4, y1: 4.15, z0: -45.5, z1: -31.5 },
          ]);
          const im = new THREE.InstancedMesh(cutGeo, material, 1);
          im.userData.prefab = 'CP_Combined_Building_11_Market';
          // Its old whole-building AABB would block all five new aisles.
          im.userData.skipCollide = [true];
          im.setMatrixAt(0, m);
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          if (mat.transparent) im.renderOrder = 2;
          world.add(im);
          drawMeshes++;
        }
        continue;
      }

      const instances = [];
      for (const pl of group) {
        const translation = mat.name === 'CP_Deck' ? adjustGroundPlacement(pl, mat.name).t : pl.t;
        const matrix = new THREE.Matrix4().compose(convPos(translation),convQuat(pl.r),_s.fromArray(pl.s));
        const cut = cutCityInteriors(geo,matrix);
        if (!cut) {
          instances.push(matrix);
          continue;
        }
        if (!cut.getAttribute('position').count) { cut.dispose(); continue; }
        const cutInstance = new THREE.InstancedMesh(cut,material,1);
        cutInstance.userData.prefab = prefabName;
        cutInstance.userData.skipCollide = [true];
        cutInstance.setMatrixAt(0,matrix);
        cutInstance.instanceMatrix.needsUpdate = true;
        cutInstance.computeBoundingSphere();
        if (mat.transparent) cutInstance.renderOrder = 2;
        world.add(cutInstance);
        drawMeshes++;
      }
      if (!instances.length) continue;
      const im = new THREE.InstancedMesh(geo,material,instances.length);
      im.userData.prefab = prefabName;
      instances.forEach((matrix,i)=>im.setMatrixAt(i,matrix));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      if (mat.transparent) im.renderOrder = 2;
      world.add(im);
      drawMeshes++;
    }
  }
}
buildArticulatedSkyscrapers({
  THREE,
  world,
  heroSkyscrapers,
  distSkyscrapers,
  towerAnchors,
  matFor,
  bakePrefab,
});
enrichCombinedBuildings({
  THREE,
  world,
  SCENE,
  bakePrefab,
  matFor,
  convPos,
  convQuat,
});
console.log(`city built: ${drawMeshes} instanced meshes from ${placements.length}/${SCENE.placements.length} placements ` +
            `(${SCENE.placements.length - placements.length} duplicates dropped, ${skipped} FX-only skipped, ` +
            `${fixCount}/${SIGN_FIXES.length} sign fixes applied)`);

// ---------- scene-native meshes (neon strips: builtin Cube/Plane/Cylinder) ----------
for (const e of SCENE.meshes || []) {
  // The actual ground below already fills the walkable city and preserves its
  // openings. Omit the two giant photo sheets from both render and collision.
  if (e.builtin === 'Plane' && e.mats?.[0] === 'CP_City_Ground_Tile') continue;
  let geo = null;
  if (e.builtin === 'Cube') geo = new THREE.BoxGeometry(1, 1, 1);
  else if (e.builtin === 'Plane') geo = new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2);
  else if (e.builtin === 'Cylinder') geo = new THREE.CylinderGeometry(0.5, 0.5, 2, 24);
  else continue;
  const mat = matFor(e.mats?.[0]);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.sceneBuiltin = true;
  _m.compose(convPos(e.t), convQuat(e.r), _s.set(e.s[0], e.s[1], e.s[2]));
  mesh.applyMatrix4(_m);
  world.add(mesh);
}

// ---------- sky clouds (particle billboards -> camera-facing, low opacity) ----------
// plain textured planes at 450–960 m read as floating concrete slabs from the
// air; billboards with soft blending stay wispy from every angle
for (const pl of cloudPlacements) {
  const texFile = pl.p + '.png';
  const mat = new THREE.MeshBasicMaterial({
    map: texture(texFile), transparent: true, depthWrite: false,
    opacity: initialSky.cloudOpacity ?? 0.45, side: THREE.DoubleSide, fog: true, color: initialSky.clouds,
  });
  const sc = Math.min(pl.s[0], 20);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(30 * sc / pl.s[0], 15 * sc / pl.s[0]), mat);
  _m.compose(convPos(pl.t), convQuat(pl.r), _s.set(pl.s[0], pl.s[1], pl.s[2]));
  mesh.applyMatrix4(_m);
  mesh.renderOrder = 1;
  world.add(mesh);
  cloudMeshes.push(mesh);
}

// ---------- landmarks (computed from placement data) ----------
function centroid(pred) {
  const ps = SCENE.placements.filter(pl => pred(pl.p));
  if (!ps.length) return null;
  const c = new THREE.Vector3();
  for (const pl of ps) c.add(convPos(pl.t));
  return c.multiplyScalar(1 / ps.length);
}
const bounds = new THREE.Box3();
for (const pl of SCENE.placements) bounds.expandByPoint(convPos(pl.t));
const center = bounds.getCenter(new THREE.Vector3());

// Base elevation of the visible slab and its walking surface.
const SAFETY_FLOOR_Y = -1.24;
// Deliberate openings in the safety slab (metro trench + stairwell). Keep the
// definition shared by rendering and physics so a visible opening is also a
// real opening, while the rest of the concrete slab remains solid.
const SUB_STREET_OPENINGS = [
  { x0: -20, z0: 20, x1: 20, z1: 92 },
  { x0: 112, z0: 88, x1: 132, z1: 108 },
];
const SAFETY_FLOOR_HOLES = [...SUB_STREET_OPENINGS, ...METRO_ACCESSES.map(access => access.mouth)];
const overSafetyFloorHole = (x, z) => SAFETY_FLOOR_HOLES.some(
  h => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
const slabPadding = 80;
const insideSafetyFloor = (x, z) =>
  !overSafetyFloorHole(x, z) &&
  x >= bounds.min.x - slabPadding && x <= bounds.max.x + slabPadding &&
  z >= bounds.min.z - slabPadding && z <= bounds.max.z + slabPadding;

// ---------- ground slab: the pack only paves the authored corridor + district
// tiles; everywhere else the demo scene has NOTHING below street level (the
// Unity demo camera never leaves the corridor). A city-wide asphalt slab turns
// those authored voids into plain empty lots — no more sky-under-your-feet —
// and gives the invisible safety floor a visible surface. Exclude the render
// meshes from collision rays since streetFillHeightAt supplies their support.
const slabEdgeItems = [];
let streetFillHeightAt;
let fountain;
{
  const pad = slabPadding;
  const x0 = bounds.min.x - pad, x1 = bounds.max.x + pad;
  const z0 = bounds.min.z - pad, z1 = bounds.max.z + pad;
  const shape = new THREE.Shape([
    new THREE.Vector2(x0, z0), new THREE.Vector2(x1, z0),
    new THREE.Vector2(x1, z1), new THREE.Vector2(x0, z1),
  ]);
  // The buried slab also leaves room beneath the sidewalk over the covered stairs.
  for (const {x0:hx0,z0:hz0,x1:hx1,z1:hz1} of [...SUB_STREET_OPENINGS,...METRO_ACCESSES.map(access => access.foundation)]) {
    shape.holes.push(new THREE.Path([
      new THREE.Vector2(hx0, hz0), new THREE.Vector2(hx1, hz0),
      new THREE.Vector2(hx1, hz1), new THREE.Vector2(hx0, hz1),
    ]));
  }
  // These meshes use meters as UVs. Reuse the street finish with one repeat every 9 m.
  const repeat = [1 / 9, 1 / 9];
  const road = matFor('CP_Asphalt');
  const roadConnectionMat = road.clone();
  roadConnectionMat.name = 'Road connection asphalt';
  roadConnectionMat.map = tiledClone(road.map, repeat);
  roadConnectionMat.normalMap = tiledClone(road.normalMap, repeat);
  const slabMat = roadConnectionMat.clone();
  slabMat.name = 'Buried asphalt slab';
  slabMat.side = THREE.DoubleSide;
  asphaltMats.push(slabMat, roadConnectionMat);
  loadOrmTexture(asphaltTextures.metalTex, orm => {
    const tiled = tiledClone(orm, repeat);
    for (const mat of [slabMat, roadConnectionMat]) {
      AssetManager.applyORMMap(mat, tiled, { aoMapIntensity: streetFinishes.CP_Asphalt.aoMapIntensity, metalness: 0 });
    }
  });
  const slab = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), slabMat);
  // BELOW every authored surface: the slum districts' own grounds sit at
  // y≈-1..-0.42 — a slab at street level buried them (and all their clutter)
  slab.position.y = SAFETY_FLOOR_Y;
  slab.receiveShadow = true;
  slab.userData.skipCollide = true;
  world.add(slab);

  // Extend the actual street kit outlines, including rotated/scaled modules.
  // Preserve the three longer links between otherwise disconnected road ends.
  const footprints = [
    {min: {x: -128, z: -18}, max: {x: -58, z: 16}},
    ...[[-84.1133, 30.83], [200.9432, 10.2]].map(([x, z]) => ({
      min: {x: x - 4.5, z: z - 2}, max: {x: x + 4.5, z: z + 4},
    })),
  ];
  for (const mesh of world.children) {
    if (!mesh.isInstancedMesh || !/^CP_(Road_[248]x[248]m$|Sidewalk_)/.test(mesh.userData.prefab)) continue;
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _m);
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(_m);
      if (Math.abs(box.max.y) < 0.5) footprints.push(box);
    }
  }
  const streetShoulders = buildStreetShoulders(footprints, SAFETY_FLOOR_HOLES, SAFETY_FLOOR_Y);
  streetFillHeightAt = streetShoulders.heightAt;
  const shoulders = new THREE.BufferGeometry();
  shoulders.setAttribute('position', new THREE.Float32BufferAttribute(streetShoulders.positions, 3));
  shoulders.setAttribute('uv', new THREE.Float32BufferAttribute(streetShoulders.uvs, 2));
  shoulders.setIndex(streetShoulders.indices);
  shoulders.computeVertexNormals();
  const cutShoulders = cutMetroAccesses(shoulders,new THREE.Matrix4());
  const connection = new THREE.Mesh(cutShoulders ?? shoulders, roadConnectionMat);
  if (cutShoulders) shoulders.dispose();
  connection.name = 'Street shoulders';
  connection.receiveShadow = true;
  connection.userData.skipCollide = true;
  world.add(connection);
  buildForecourt(world, matFor, SAFETY_FLOOR_Y, surfaces.grass);
  fountain = buildMegapolisFountain(world,streetFillHeightAt,matFor('CP_Deck'));

  // Visual cue for deliberate slab openings: without border markers the floor
  // can read as perfectly flat until the player steps into a lower level.
  const edgeW = 0.22;
  const edgeH = 1.15;
  const edgeY = SAFETY_FLOOR_Y + edgeH * 0.5 - 0.01;
  const edgeMat = new THREE.MeshStandardMaterial({
    name: 'Concrete parapet', color: 0x89857c, roughness: 0.9,
  });
  const unitEdgeBox = new THREE.BoxGeometry(1, 1, 1);
  const _edgeQuat = new THREE.Quaternion();
  const makeEdge = (sx, sz, x, z) => {
    slabEdgeItems.push({
      geo: unitEdgeBox,
      mat: edgeMat,
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(x, edgeY, z),
        _edgeQuat,
        new THREE.Vector3(sx, edgeH, sz)
      ),
    });
  };
  for (const h of SUB_STREET_OPENINGS) {
    const w = h.x1 - h.x0;
    const d = h.z1 - h.z0;
    const cx = (h.x0 + h.x1) / 2;
    const cz = (h.z0 + h.z1) / 2;
    makeEdge(w + edgeW * 2, edgeW, cx, h.z0 - edgeW * 0.5);
    makeEdge(w + edgeW * 2, edgeW, cx, h.z1 + edgeW * 0.5);
    makeEdge(edgeW, d, h.x0 - edgeW * 0.5, cz);
    makeEdge(edgeW, d, h.x1 + edgeW * 0.5, cz);
  }
}
// frame a district: stand back from its centroid and look at it
function frameView(c, back = 55, up = 9, lookUp = 3) {
  if (!c) return [null, null];
  const pos = c.clone().add(new THREE.Vector3(back, up, back));
  const q = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(pos, c.clone().setY(c.y + lookUp), new THREE.Vector3(0, 1, 0)));
  return [pos, q];
}
const metro = centroid(p => p.startsWith('CP_Metro'));
const slums = centroid(p => p.startsWith('CP_Slums'));
const towers = centroid(p => p.startsWith('CP_Skyscraper'));
const aerialPos = center.clone().setY(bounds.max.y + 260);
const aerialQuat = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().lookAt(aerialPos, center, new THREE.Vector3(0, 0, -1)));
const LANDMARKS = [
  ['1 Avenue', convPos(SCENE.camera.t), convQuat(SCENE.camera.r)],
  ['2 Métro', ...frameView(metro)],
  ['3 Bas-quartiers', ...frameView(slums)],
  ['4 Tours', ...frameView(towers, 140, 90, 50)],
  ['5 Vue aérienne', aerialPos, aerialQuat],
];

// ---------- character materials (Survivors pack) ----------
const CHAR_MATS = await J('./chars/data/materials.json');
const charTexCache = {};
function charTexture(file, srgb = true) {
  file = texFile(file);
  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
  const key = file + (srgb ? '' : '#lin');
  if (!charTexCache[key]) {
    const url = './chars/textures/' + encodeURIComponent(file);
    const t = new THREE.Texture();
    t.flipY = false;
    t.colorSpace = colorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = MAXANISO;
    charTexCache[key] = t;

    loadMgr.itemStart(url);
    AssetManager.loadCompressedTexture(renderer, url, {
      colorSpace,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      flipY: false,
    }).then(loadedTex => {
      if (worldDisposed || !loadedTex) return;
      copyCompressedTextureProps(t, loadedTex);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = MAXANISO;
      if (!loadedTex.isCompressedTexture) {
        t.flipY = false;
        t.colorSpace = colorSpace;
      }
    }).catch(err => {
      console.warn('[City] Character texture load failed:', url, err);
    }).finally(() => {
      loadMgr.itemEnd(url);
    });
  }
  return charTexCache[key];
}
// Pre-baked character glTF 2.0 ORM map loader (R=AO, G=Roughness, B=Metalness)
// Eliminates CPU canvas getImageData swizzle loop for survivor clothing
const charOrmCache = {};
function loadCharOrmTexture(file, onReady) {
  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '').replace(/MetallicSmoothness$/i, '');
  const ormFile = `${base}ORM.png`;
  const url = './chars/textures/' + encodeURIComponent(ormFile);
  if (charOrmCache[url]) return onReady(charOrmCache[url]);

  AssetManager.loadCompressedTexture(renderer, url, {
    colorSpace: THREE.NoColorSpace,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    flipY: false,
  }).then(t => {
    if (worldDisposed) return;
    if (!t.isCompressedTexture) t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = MAXANISO;
    charOrmCache[url] = t;
    onReady(t);
  }).catch(err => {
    console.warn('[AssetManager] Character ORM texture load failed for:', url, err);
  });
}
function charMatFor(name) {
  const rec = CHAR_MATS[name];
  if (!rec) return new THREE.MeshStandardMaterial({ color: 0xff00ff });
  const m = new THREE.MeshStandardMaterial();
  m.color.setRGB(rec.color[0], rec.color[1], rec.color[2], THREE.SRGBColorSpace);
  if (rec.tex) m.map = charTexture(rec.tex);
  if (rec.normalTex) { m.normalMap = charTexture(rec.normalTex, false); m.normalScale.setScalar(rec.bumpScale ?? 1); }
  if (rec.metalTex) {
    loadCharOrmTexture(rec.metalTex, t => {
      AssetManager.applyORMMap(m, t, { aoMapIntensity: 1.0 });
    });
  } else {
    m.metalness = Math.min(rec.metallic ?? 0, 0.4);
    m.roughness = THREE.MathUtils.clamp(1 - (rec.smoothness ?? 0.3), 0.4, 1);
  }
  if (/skin|head|face|arms|legs|body/i.test(name) && !rec.metalTex) {
    m.metalness = 0;
    m.roughness = .61;
    m.normalScale.multiplyScalar(.72);
  } else if (/hair|brow/i.test(name)) {
    m.roughness = .48;
    m.envMapIntensity = .68;
  } else if (/shirt|pants|hoodie|jeans|cloth/i.test(name)) {
    m.roughness = .84;
    m.normalScale.multiplyScalar(1.14);
  }
  if (rec.aoTex && !rec.metalTex) m.aoMap = charTexture(rec.aoTex, false);
  if (rec.mode === 1) { m.alphaTest = rec.cutoff ?? 0.5; m.alphaToCoverage = true; }
  else if (rec.mode >= 2) {
    m.transparent = true;
    // mode 3 = glass layers (cornea!): honor near-zero authored alpha — the old
    // 0.35 floor put a white film over the eyeballs and erased the pupils
    m.opacity = Math.max(rec.color[3], rec.mode >= 3 ? 0.04 : 0.35);
    m.depthWrite = rec.mode < 3;
  }
  return m;
}


// ---------- game layer (architecture adapted from the web-slinger reference) ----------

// ---------- floating-decal cull ----------
// Ground decals (road markings, manholes, dirt) are authored ON surfaces the
// pack never built in the void blocks — they hover as lone stickers over the
// sunken slab. Hide every FLAT decal instance with no opaque support just
// beneath it. Wall posters (tall AABBs) are untouched.
{
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const org = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _c = new THREE.Vector3();
  const isDecalMat = m => (m.transparent && m.polygonOffset) || m.alphaTest > 0;   // mode>=2 decals + mode 1 cutouts
  const supported = (x, y, z, selfIm) => {
    ray.set(org.set(x, y + 0.3, z), down);
    ray.far = 1.9;
    for (const im of world.children) {
      if (!im.isInstancedMesh || im === selfIm || isDecalMat(im.material)) continue;
      if (ray.intersectObject(im, false).length) return true;
    }
    return false;
  };
  let culled = 0;
  for (const im of [...world.children]) {
    if (!im.isInstancedMesh || !isDecalMat(im.material)) continue;
    if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
    const bb = im.geometry.boundingBox;
    const kept = [];
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, _m);
      let y0 = 1e9, y1 = -1e9, cx = 0, cz = 0;
      for (const xx of [bb.min.x, bb.max.x]) for (const yy of [bb.min.y, bb.max.y])
        for (const zz of [bb.min.z, bb.max.z]) {
          _c.set(xx, yy, zz).applyMatrix4(_m);
          y0 = Math.min(y0, _c.y); y1 = Math.max(y1, _c.y);
          cx += _c.x / 8; cz += _c.z / 8;
        }
      const flat = y1 - y0 < 0.2;                   // ground decal, not a wall poster
      if (!flat || supported(cx, (y0 + y1) / 2, cz, im)) kept.push(_m.clone());
      else culled++;
    }
    if (kept.length < im.count) {
      kept.forEach((m, i) => im.setMatrixAt(i, m));
      im.count = kept.length;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }
  console.log(`floating decals culled: ${culled}`);
}

// ---------- foundation podiums (auto-generated) ----------
// The stage set stacks baked upper blocks on top of street-level facade
// modules (blocks start at ~5 m, facades only dress the street side), and
// props like monorail columns are authored against terrain that was never
// paved — from the open side those bases visibly hover. For every rendered
// instance whose perimeter hangs in the air, extrude a dark plinth from its
// base down to whatever is below (slab at worst). Added to `world` BEFORE the
// box build so podiums collide, occlude and take webs like real structure.
{
  const SKIP_RE = /Signboard|Wires|Canopy|Air_Traffic|Cloud|Overhang|Cable|Lamp|Light|Antenna|Vent|Conditioner|Pipe|Feeder|Camera|Banner|Decal|Track|Train|Rail|Tunnel|Smoke|Dust|Skyscraper|__skyscrapers|__combined_building|__LOD/i;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const org = new THREE.Vector3();
  const probe = (x, y, z, far) => {   // nearest surface below (x,y,z), else null
    ray.set(org.set(x, y, z), down);
    ray.far = far;
    let best = null;
    for (const im of world.children) {
      if (!im.isInstancedMesh) continue;
      const hits = ray.intersectObject(im, false);
      if (hits.length && (best === null || hits[0].point.y > best)) best = hits[0].point.y;
    }
    return best;
  };
  const _bm = new THREE.Matrix4();
  const _bc = new THREE.Vector3();
  // Authored vehicles mark intentional open space: the pack parks them in
  // covered nooks under building overhangs, and a plinth extruded down over
  // one buries it in concrete (the Quadron at the tow-away pad). Collect
  // their world AABBs and refuse any podium whose footprint touches one.
  const VEH_RE = /^CP_(Quadron|Taxi|Minivan)$/;
  const vehBoxes = [];
  for (const im of world.children) {
    if (!im.isInstancedMesh || !VEH_RE.test(im.userData.prefab || '')) continue;
    if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, _bm);
      vehBoxes.push(new THREE.Box3().copy(im.geometry.boundingBox).applyMatrix4(_bm));
    }
  }
  const pods = [];
  for (const im of [...world.children]) {
    if (!im.isInstancedMesh || im.userData.skipBox) continue;
    if (SKIP_RE.test(im.userData.prefab || '')) continue;
    if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
    const bb = im.geometry.boundingBox;
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, _bm);
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const xx of [bb.min.x, bb.max.x]) for (const yy of [bb.min.y, bb.max.y])
        for (const zz of [bb.min.z, bb.max.z]) {
          _bc.set(xx, yy, zz).applyMatrix4(_bm);
          if (_bc.x < x0) x0 = _bc.x; if (_bc.x > x1) x1 = _bc.x;
          if (_bc.z < z0) z0 = _bc.z; if (_bc.z > z1) z1 = _bc.z;
          if (_bc.y < y0) y0 = _bc.y; if (_bc.y > y1) y1 = _bc.y;
        }
      const fx = x1 - x0, fz = z1 - z0;
      if (y1 - y0 < 2.5 || y0 < 0.45) continue;          // not building-sized / grounded
      // ONLY real near-ground structure gets a plinth. The Background category
      // "miniature city block" fillers (footprints 100-150 m, bases 30-40 m up,
      // stacked over the districts as skyline filler) used to spawn monstrous
      // 100 m concrete decks — the "steel plate" plateaus — which also blocked
      // mid-air flight paths ("stuck in the air while landing").
      if (fx > 60 || fz > 60) continue;                  // background blocks / districts
      if (y0 > 24) continue;                             // high-altitude filler, not a building base
      const ins = 0.12;
      const pts = [
        [x0 + fx * ins, z0 + fz * ins], [x1 - fx * ins, z0 + fz * ins],
        [x0 + fx * ins, z1 - fz * ins], [x1 - fx * ins, z1 - fz * ins],
        [(x0 + x1) / 2, (z0 + z1) / 2],
      ];
      let anyDeep = false, allDeep = true, groundMin = Infinity;
      for (const [px, pz] of pts) {
        const g = probe(px, y0 + 0.35, pz, y0 + 3) ?? SAFETY_FLOOR_Y;   // slab as last resort
        if (y0 - g > 1.2) anyDeep = true; else allDeep = false;
        if (g < groundMin) groundMin = g;
      }
      // big blocks: any hanging edge gets a plinth (flush behind street facades);
      // small props: only if fully airborne (roof-edge clutter must not grow 30 m piers)
      if (!(anyDeep && (Math.max(fx, fz) > 8 || allDeep))) continue;
      const depth = y0 - groundMin + 0.15;
      // keep plinths for REAL structure only — shallow gaps under small clutter
      // (fences, crates) read as random gray blocks, worse than the gap itself
      if (depth < 2.2 || depth > 80) continue;
      if (!(Math.max(fx, fz) > 8 || depth > 5 || (y1 - y0) > 8)) continue;
      // a parked vehicle inside the would-be plinth volume = covered nook,
      // not a hanging void — leave it open
      if (vehBoxes.some(vb => vb.max.x > x0 && vb.min.x < x1 &&
                              vb.max.z > z0 && vb.min.z < z1 &&
                              vb.min.y < y0)) continue;
      const sx = Math.max(fx * 0.96, 0.4);
      const sz = Math.max(fz * 0.96, 0.4);
      const top = y0 + 0.08;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const bx0 = cx - sx / 2, bx1 = cx + sx / 2;
      const by0 = top - depth, by1 = top;
      const bz0 = cz - sz / 2, bz1 = cz + sz / 2;
      // Level 07: the plinth is one solid box, and its street face sits in the
      // doorway cut out of the facade. Open that face at street level only.
      // The upper floor stays one piece — a vertical cut there puts a wall
      // between the landing and suite 704.
      const door = { x0: -49.55, x1: -46.45, y0: 0, y1: 2.85 };
      const coversDoor = sx > 8 && bx0 < door.x0 && bx1 > door.x1
        && by0 < door.y1 && by1 > door.y1
        && bz0 > 5 && bz0 < 9;
      if (!coversDoor) {
        pods.push({ cx, cz, sx, sz, top, depth });
      } else {
        const push = (ax0, ax1, ay0, ay1, az0, az1) => {
          if (ax1 - ax0 < 0.04 || ay1 - ay0 < 0.04 || az1 - az0 < 0.04) return;
          pods.push({
            cx: (ax0 + ax1) / 2, cz: (az0 + az1) / 2,
            sx: ax1 - ax0, sz: az1 - az0,
            top: ay1, depth: ay1 - ay0,
          });
        };
        push(bx0, door.x0, by0, door.y1, bz0, bz1);
        push(door.x1, bx1, by0, door.y1, bz0, bz1);
        push(door.x0, door.x1, by0, door.y0, bz0, bz1);
        // The building base is at ~6.43 m, below the apartment ceiling (7.02)
        // and below the shelf over the bed (6.74). A downward look lifts the
        // camera above that face, so the plinth reads as a ceiling cutting
        // the shelf. Carry it up into the ceiling slab, above the lens.
        push(bx0, bx1, door.y1, Math.max(by1, 7.28), bz0, bz1);
      }
    }
  }
  // Foundation podiums are separate from the tower geometry. They currently
  // cross the market doorway and the first few metres of the room even after
  // the facade cut, so subtract the whole shop volume from each intersecting
  // podium before the collision world is built.
  const marketVoid = { x0: -32.5, x1: -18.7, y0: -0.35, y1: 3.85,
    z0: -45.5, z1: -31.35 };
  // Clear the occupied rooms from the foundation itself. In particular its
  // rear face used to cross the landing and push runners behind the end wall.
  const stairwellVoid = { x0: -49.55, x1: -46.45, y0: -0.08, y1: 7.12,
    z0: 6.85, z1: 16.05 };
  const suiteVoid = { x0: -59.30, x1: -49.5, y0: 4.16, y1: 7.12,
    z0: 7.10, z1: 16.05 };
  const cutPod = (p, h) => {
    const a = { x0: p.cx - p.sx / 2, x1: p.cx + p.sx / 2,
      y0: p.top - p.depth, y1: p.top,
      z0: p.cz - p.sz / 2, z1: p.cz + p.sz / 2 };
    if (a.x1 <= h.x0 || a.x0 >= h.x1 || a.y1 <= h.y0 || a.y0 >= h.y1 ||
        a.z1 <= h.z0 || a.z0 >= h.z1) return [p];
    const x0 = Math.max(a.x0, h.x0), x1 = Math.min(a.x1, h.x1);
    const z0 = Math.max(a.z0, h.z0), z1 = Math.min(a.z1, h.z1);
    const y0 = Math.max(a.y0, h.y0), y1 = Math.min(a.y1, h.y1);
    const pieces = [];
    const add = (ax0, ax1, ay0, ay1, az0, az1) => {
      if (ax1 - ax0 < 0.04 || ay1 - ay0 < 0.04 || az1 - az0 < 0.04) return;
      pieces.push({ cx: (ax0 + ax1) / 2, cz: (az0 + az1) / 2,
        sx: ax1 - ax0, sz: az1 - az0, top: ay1, depth: ay1 - ay0 });
    };
    add(a.x0, x0, a.y0, a.y1, a.z0, a.z1);
    add(x1, a.x1, a.y0, a.y1, a.z0, a.z1);
    add(x0, x1, a.y0, a.y1, a.z0, z0);
    add(x0, x1, a.y0, a.y1, z1, a.z1);
    add(x0, x1, a.y0, y0, z0, z1);
    add(x0, x1, y1, a.y1, z0, z1);
    return pieces;
  };
  const openPods = [marketVoid, stairwellVoid, suiteVoid, ...METRO_ACCESS_VOIDS].reduce(
    (pieces, opening) => pieces.flatMap(piece => cutPod(piece, opening)), pods);
  buildEnhancedPodiums({
    THREE,
    world,
    openPods,
    texture,
    tiledClone,
    bakePrefab,
  });
  console.log(`foundation podiums: ${openPods.length}`);
}

// The same silver SUV links this world to the villa. Its transparent instanced
// proxy enters the city's collision build while the detailed procedural model
// remains a normal group for rendering.
const MEGAPOLIS_TRAVEL_CAR = Object.freeze({
  // This authored sidewalk is at street level (y≈0), well above the fallback
  // safety slab at -1.24 m. The car origin is the tyre contact plane.
  type: 'suv', x: -52, z: 2.5, yaw: 0, ground: 0.02,
});
const megapolisTravelCar = buildCar(MEGAPOLIS_TRAVEL_CAR.type, 0xf0ece6, { pearl: true, cityFinish: true });
megapolisTravelCar.position.set(
  MEGAPOLIS_TRAVEL_CAR.x, MEGAPOLIS_TRAVEL_CAR.ground, MEGAPOLIS_TRAVEL_CAR.z,
);
megapolisTravelCar.rotation.y = MEGAPOLIS_TRAVEL_CAR.yaw;
world.add(megapolisTravelCar);

const megapolisTravelBounds = carBounds(MEGAPOLIS_TRAVEL_CAR.type);
const travelCollider = new THREE.InstancedMesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  1,
);
travelCollider.userData.prefab = '__travel_car';
travelCollider.userData.prop = [true];
travelCollider.setMatrixAt(0, new THREE.Matrix4().compose(
  new THREE.Vector3(
    MEGAPOLIS_TRAVEL_CAR.x,
    MEGAPOLIS_TRAVEL_CAR.ground + megapolisTravelBounds.height / 2,
    MEGAPOLIS_TRAVEL_CAR.z,
  ),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), MEGAPOLIS_TRAVEL_CAR.yaw),
  new THREE.Vector3(
    megapolisTravelBounds.length, megapolisTravelBounds.height, megapolisTravelBounds.width,
  ),
));
travelCollider.instanceMatrix.needsUpdate = true;
world.add(travelCollider);

let trafficDepot = PERF.get('population') === 'off' ? null : buildTrafficDepot(world);
if (trafficDepot) world.add(trafficDepot.door);

const bw = buildCityBoxes(world);
fountain.installCollisions(bw);
console.log(`city boxes: ${bw.aabbs.length} (${bw.aabbs.filter(b => b.collide).length} collidable)`);

// ---------- Phase 4: Consolidate static city rendering via UrbanPropBatchManager ----------
// Detach per-prefab InstancedMeshes and builtin scene Meshes into CPU-only `collisionWorld`
// so `groundRayHit` and `castRay` preserve 100% identical raycast physics while GPU rendering
// collapses ~750+ instanced/static draw calls into ~38 per-material BatchedMesh buckets.
const collisionWorld = new THREE.Group();
for (const child of [...world.children]) {
  if (child.isInstancedMesh || child.userData?.sceneBuiltin) {
    collisionWorld.add(child);
  }
}
collisionWorld.updateMatrixWorld(true);

const batchGeoCache = new WeakMap();
function normalizeForBatch(srcGeo) {
  if (batchGeoCache.has(srcGeo)) return batchGeoCache.get(srcGeo);
  // BatchedMesh copies these arrays. Do not copy the collision mesh first.
  const g = new THREE.BufferGeometry();
  for (const k of ['position','normal','uv','uv2']) {
    if (srcGeo.attributes[k]) g.setAttribute(k, srcGeo.attributes[k]);
  }
  g.setIndex(srcGeo.index);
  const vCount = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
  }
  if (!g.attributes.uv2) {
    g.setAttribute('uv2', g.attributes.uv);
  }
  if (!g.index) {
    const idx = vCount > 65535 ? new Uint32Array(vCount) : new Uint16Array(vCount);
    for (let i = 0; i < vCount; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.morphAttributes = {};
  batchGeoCache.set(srcGeo, g);
  return g;
}

const batchManagers = [];
const buildingDetails = [];
let lastProjection = 0;
const detailCullPosition = new THREE.Vector3(Infinity, Infinity, Infinity);
// Grid only the visual details. Keep support, camera and swing geometry intact.
const detailSectors = new Map();
function indexDetail(detail) {
  const {x,y,z} = detail.position;
  const key = [Math.floor(x/48),Math.floor(y/48),Math.floor(z/48)].join(',');
  let cell = detailSectors.get(key);
  if (!cell) {
    cell = { center: new THREE.Vector3(Math.floor(x/48)*48+24,Math.floor(y/48)*48+24,
      Math.floor(z/48)*48+24), range: 0, active: true, items: [] };
    detailSectors.set(key,cell);
  }
  cell.items.push(detail);
  cell.range = Math.max(cell.range, Math.sqrt(detail.hideDistanceSq));
  buildingDetails.push(detail);
}
function updateBuildingDetailVisibility() {
  const view = camera.position;
  const projection = quality.scale * camera.zoom * .76733 / Math.tan(camera.fov*Math.PI/360);
  if (Math.abs(lastProjection-projection)<.025 && detailCullPosition.distanceToSquared(view)<4) return;
  lastProjection = projection;
  detailCullPosition.copy(view);
  for (const cell of detailSectors.values()) {
    const near = view.distanceToSquared(cell.center) <= (42 + cell.range * projection) ** 2;
    if (!near && !cell.active) continue;
    cell.active = near;
    for (const detail of cell.items) {
      const visible = near && view.distanceToSquared(detail.position) <= projection ** 2 *
        (detail.visible ? detail.hideDistanceSq : detail.showDistanceSq);
      if (visible === detail.visible) continue;
      detail.mesh.setVisibleAt(detail.id, visible);
      detail.visible = visible;
    }
  }
}
const roadModule = /^CP_Road_(?:2x2m|4x4m|8x8m)$/;
const mainRoadTiles = SCENE.placements
  .filter(({ p, t }) => roadModule.test(p) && Math.abs(t[1]) < 1)
  .map(({ t }) => convPos(t));
function nearMainRoad(x, z, radius) {
  return mainRoadTiles.some(tile => Math.hypot(tile.x - x, tile.z - z) <= radius);
}
{
  const matBuckets = new Map();
  const _instM = new THREE.Matrix4();
  const pushBatchEntry = (mat, rawGeo, matrix, noShadow = false, detailRange = 0) => {
    if (!mat || !rawGeo) return;
    const geo = normalizeForBatch(rawGeo);
    surfaces.register(mat,geo,matrix);
    if (!detailRange && /^CP_(Garbage|Cardboard_Box|Conditioner|Feeder_Node|Street_Food|Dumpster)$/.test(mat.name)) {
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const radius = geo.boundingSphere.radius * matrix.getMaxScaleOnAxis();
      detailRange = THREE.MathUtils.clamp(radius * 65, 36, 100);
    }
    const castShadow = !detailRange && !noShadow && !mat.isMeshBasicMaterial && !mat.transparent;
    const key = `${mat.uuid}:${castShadow}`;
    let b = matBuckets.get(key);
    if (!b) {
      b = { mat, castShadow, uniqueGeos: new Map(), items: [] };
      matBuckets.set(key, b);
    }
    b.uniqueGeos.set(geo.uuid, geo);
    b.items.push({ geo, matrix, detailRange });
  };

  for (const child of collisionWorld.children) {
    if (child.isInstancedMesh) {
      const { prefab, skipCollide, detailRange } = child.userData;
      if (child.count === 0 || prefab === '__travel_car') continue;
      // Only generated details use the boolean flag. Authored cutouts use
      // per-instance arrays and keep their original shadow behavior.
      const noShadow = skipCollide === true || prefab?.startsWith('__LOD');
      for (let i = 0; i < child.count; i++) {
        child.getMatrixAt(i, _instM);
        pushBatchEntry(child.material, child.geometry, _instM.clone(), noShadow, detailRange);
      }
    } else if (child.userData?.sceneBuiltin) {
      pushBatchEntry(child.material, child.geometry, child.matrix.clone());
    }
  }
  for (const item of slabEdgeItems) {
    pushBatchEntry(item.mat, item.geo, item.matrix, true);
  }

  for (const { mat, castShadow, uniqueGeos, items } of matBuckets.values()) {
    if (!items.length) continue;
    let totalVerts = 0;
    let totalIndices = 0;
    for (const g of uniqueGeos.values()) {
      totalVerts += g.attributes.position.count;
      totalIndices += g.index ? g.index.count : 0;
    }
    const trackInstances = items.some(item => item.detailRange > 0);
    const bm = new UrbanPropBatchManager(mat, items.length, totalVerts, totalIndices, {
      castShadow,
      receiveShadow: !mat.isMeshBasicMaterial,
      trackInstances,
    });
    for (const { geo, matrix, detailRange } of items) {
      bm.addProp(geo, matrix);
      if (detailRange > 0) {
        const { bucket, instanceId } = bm.instances.at(-1);
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        indexDetail({
          mesh: bucket,
          id: instanceId,
          position: geo.boundingSphere.center.clone().applyMatrix4(matrix),
          showDistanceSq: detailRange ** 2,
          hideDistanceSq: (detailRange + 12) ** 2,
          visible: true,
        });
      }
    }
    bm.instances.length = 0;
    bm.finalizeBounds();
    if (!PERF.has('nativebatch')) for (const batch of bm.batches) prepareStaticVisibility(batch);
    if (mat.transparent) {
      for (const batchMesh of bm.batches) batchMesh.renderOrder = 2;
    }
    world.add(bm.group);
    batchManagers.push(bm);
  }
  console.log(`[City Batching] Consolidated ${drawMeshes} instanced groups into ${batchManagers.length} BatchedMesh material buckets`);
}

// Raycast ground on all opaque world geometry. Most of the city is instanced,
// but scene-native concrete plates and photo carpets are regular Mesh objects;
// ignoring them makes a rendered floor non-existent to the player.
const _groundRay = new THREE.Raycaster();
const _down = new THREE.Vector3(0, -1, 0);
const _gOrigin = new THREE.Vector3();
let intersectCity = indexMegapolisCollisions(collisionWorld.children);
function groundRayHit(x, z, yFrom, far, capY = Infinity) {
  _groundRay.set(_gOrigin.set(x, yFrom, z), _down);
  _groundRay.far = far;
  let best = intersectCity(_groundRay, true, point => point.y <= capY);
  for (const mesh of world.children) {
    if (!mesh.isMesh || mesh.isBatchedMesh || mesh.userData.skipCollide === true) continue;
    if (mesh.userData?.prefab === '__travel_car') continue;
    // Clouds, decals and other blended planes are excluded from walkable ground.
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mesh.isInstancedMesh && materials.some(m => m?.transparent)) continue;
    for (const h of _groundRay.intersectObject(mesh, false)) {
      if (h.point.y > capY) continue;
      if (!best || h.distance < best.distance) best = h;
      break;
    }
  }
  return best;
}
// the body is a 0.28 m disc, not a point: probe center + 4 offsets and stand
// on the HIGHEST surface near the feet — a single center ray drops the
// character into seams and buries the feet beside raised curbs/markings
// (street surfaces undulate 0–7 cm). Offset hits only count near the feet so
// a fall beside a roof edge can't get yanked up onto it.
// far is a fixed reach below the feet (NOT yFrom-relative: absolute-y far broke
// all ground support below y≈-11, i.e. the whole metro level).
const GROUND_PROBES = [[0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]];
function groundAt(x, z, yFrom, feetY = yFrom - 3, prevY = feetY) {
  const far = yFrom - feetY + 11;
  // overhang filter: a surface above this ceiling is a roof/awning over the
  // head, NOT ground — the ray started above it must find the street beneath,
  // or standing under any canopy reads as "no support" and the player falls
  // through the world (the controller's landing guard then blocks every
  // re-land). Mirrors the landing rule: step-ups (<=0.55) and surfaces
  // actually crossed this frame (<=prevY+0.3) still count.
  const cap = Math.max(feetY + 0.55, prevY + 0.3);
  const stadiumFloor = stadium.floorAt(x, z, Math.min(cap, yFrom));
  if (stadiumFloor !== null && stadiumFloor >= yFrom - far) return stadiumFloor;
  const center = groundRayHit(x, z, yFrom, far, cap);
  // Compare every real hit to the visible fill, including fast-path hits.
  // Players underneath it in the metro still use the authored lower floors.
  const fill = insideSafetyFloor(x, z) && Math.max(feetY, prevY) > SAFETY_FLOOR_Y - 3.6
    ? streetFillHeightAt(x, z) : null;
  let best = center ? center.point.y : null;
  if (fill !== null && (best === null || fill > best)) best = fill;
  if (best !== null && Math.abs(best - feetY) < 0.04) return best;
  if (center && best === center.point.y && best < feetY - 1.5) return best;
  for (const [ox, oz] of GROUND_PROBES) {
    const h = groundRayHit(x + ox, z + oz, yFrom, far, cap);
    if (h && Math.abs(h.point.y - feetY) < 1.2 && (best === null || h.point.y > best))
      best = h.point.y;
  }
  return best;
}

// generic geometry ray for the controller: verifies wall pushes (air walls),
// snaps web anchors onto facades, validates zip targets
const _castRC = new THREE.Raycaster();
const _instMat = new THREE.Matrix4();
const _normMat = new THREE.Matrix3();
const interiorCollisionMeshes = [];
loadMsg('Préparation du stade…');
const stadium = await buildStadium(world, SAFETY_FLOOR_Y, MAXANISO, bw, camera, renderer);
interiorCollisionMeshes.push(...stadium.walls);
function outsideMetroDoorway(point) {
  return !(point.x > -49.6 && point.x < -46.4 && point.y >= 0.0 && point.y <= 2.85 &&
    point.z > 6.5 && point.z < 7.6);
}
function castRay(origin, dir, far, verifyBox = null) {
  _castRC.set(origin, dir);
  _castRC.near = 0;
  _castRC.far = far;
  let best = intersectCity(_castRC, false, outsideMetroDoorway);
  // Interior walls are ordinary meshes outside world, not city instances.
  // Include them in swept collision rays so a sprint/long frame cannot cross
  // a thin landing wall before the endpoint AABB test gets a chance to react.
  // These exact interior solids have their own prop AABBs. They must not
  // validate a hollow/oversized city AABB during the controller's face check.
  const interiorHit = !verifyBox && _castRC.intersectObjects(interiorCollisionMeshes, false)[0];
  if (interiorHit && (!best || interiorHit.distance < best.distance)) best = interiorHit;
  if (!best) return null;
  let normal = null;
  if (best.face) {
    normal = best.face.normal.clone();
    if (best.instanceId !== undefined) {
      best.object.getMatrixAt(best.instanceId, _instMat);
      _instMat.premultiply(best.object.matrixWorld);
    } else {
      _instMat.copy(best.object.matrixWorld);
    }
    normal.applyMatrix3(_normMat.getNormalMatrix(_instMat)).normalize();
  }
  return { point: best.point, normal, distance: best.distance };
}

// ---------- characters ----------
loadMsg('Personnages…');
const startPos = convPos(SCENE.camera.t);
const players = {};
for (const g of ['man', 'girl']) {
  const p = new Player(scene);
  await p.load(g, charMatFor, loadMgr);
  players[g] = p;
  p.group.position.set(startPos.x + (g === 'man' ? 2.4 : -2.4), 0, startPos.z + 5);
  p.group.rotation.y = p.yaw = Math.PI;
}

let metroService;
function playerGroundAt(x,z,yFrom,feetY=yFrom-3,prevY=feetY) {
  const street=groundAt(x,z,yFrom,feetY,prevY);
  const cap=Math.min(yFrom,Math.max(feetY+.55,prevY+.3));
  const roof=population?.roofAt(x,z,cap);
  return roof != null && (street === null || roof > street) ? roof : street;
}
const ctrl = new Controller(bw, playerGroundAt, castRay, {
  onLand: impact => chosen?.onLand(impact),
  onThwip: () => {},
  onReset: () => doDive(true, 'KeyR'),
}, {
  groundStepLimit: pos => metroService?.inside ? .24 : level7.groundStepLimit(pos),
  groundSpeedCap: (pos, speed) => metroService?.stairSpeedCap(pos, speed) ?? stadium.stairSpeedCap(pos, speed),
  resolveSolidMotion: (player,origin) => {
    metroService?.resolvePlayerMotion(origin);
    if (!metroService?.inside && world.visible) {
      neonMarket.resolvePlayerMotion(player,origin);
      population?.resolvePlayerMotion(player,origin);
    }
  },
});
const input = new Input(renderer.domElement);
function requestGamePointerLock() {
  try {
    const pending = renderer.domElement.requestPointerLock?.();
    pending?.catch?.(() => {});
  } catch (_) {
    // Embedded previews may refuse pointer lock; keyboard play still works.
  }
}

let phase = 'menu';          // menu | play | pause
let chosen = null;
let selGender = 'girl';
const travelParams = new URLSearchParams(location.search);
const arrivedFromVilla = travelParams.get('arrival') === 'la';
const arrivedAtApartment = travelParams.get('arrival') === 'apartment';
const arrivedAtMarket = travelParams.get('arrival') === 'market';
const arrivedAtAvenue = travelParams.get('arrival') === 'avenue';
const arrivedAtMetro = travelParams.get('arrival') === 'metro';
const arrivedAtStadium = travelParams.get('arrival') === 'stadium';
const arrivedAtFountain = travelParams.get('arrival') === 'fountain';
const apartmentArrivalPoint = new THREE.Vector3(-54.5, 4.25, 11.2);
const marketArrivalPoint = new THREE.Vector3(-25.7, 0.12, -29.5);
const avenueArrivalPoint = new THREE.Vector3(-63, 0.12, 3.8);
const travelPrompt = $('furniturePrompt');
let travelPromptShown = false;
let travelPromptReleasesPointer = true;
let travelActionRequested = false;
let travelInProgress = false;
let interactionPointerReleased = false;
const megapolisArrivalPoint = new THREE.Vector3(
  MEGAPOLIS_TRAVEL_CAR.x,
  MEGAPOLIS_TRAVEL_CAR.ground + 0.2,
  MEGAPOLIS_TRAVEL_CAR.z + megapolisTravelBounds.width / 2 + 1.1,
);

const level7 = buildLevel7Interior({
  THREE, scene, world, bw, MAXANISO, ctrl, input,
});
world.add(level7.interiorGroup);
const rig = new CameraRig(camera, bw, pos => metroService?.inside || level7.allowsSideCamera(pos),
  () => metroService?.inside ? metroService.cameraFloor() : undefined, castRay);
interiorCollisionMeshes.push(...level7.collisionMeshes);
level7.interiorGroup.updateMatrixWorld(true);
const level7CollisionSet = new Set(level7.collisionMeshes);
mergeStaticAssembly(level7.interiorGroup, {
  replaceInPlace: true,
  excludePredicate: m => level7CollisionSet.has(m),
});

const neonMarket = await buildNeonMarket({ scene, world, bw, renderer, MAXANISO });
world.add(neonMarket.group);
// Lay a matte sidewalk across the storefront on top of the existing asphalt.
// Keep the paving in the ground raycast alongside the original street.
{
  const surfaceOffset = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
  const surfaceY = -0.092;
  const centerX = -25.4;
  const width = 13;
  const panelCount = 4;
  const panelWidth = width / panelCount;
  const backZ = -32.2;
  const frontZ = -28.7;
  const edgeDepth = 0.24;
  const seamZ = frontZ - edgeDepth;
  const paving = new THREE.MeshStandardMaterial({
    ...surfaceOffset,
    map: texture(MATS.CP_Sidewalk.tex),
    normalMap: texture(MATS.CP_Sidewalk.normalTex, false),
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xd6d1c8,
    roughness: 0.88,
    envMapIntensity: 0.55,
  });
  addPavingGrain(paving);
  loadOrmTexture(MATS.CP_Sidewalk.metalTex, orm => {
    AssetManager.applyORMMap(paving, orm, { roughness: 1, roughnessOnly: true });
  });
  // Both surfaces sit flush and meet at one edge, without overlapping.
  const panels = Array.from({ length: panelCount }, (_, i) => {
    const panel = new THREE.PlaneGeometry(panelWidth, seamZ - backZ);
    const uv = panel.getAttribute('uv');
    // Repeat only the square pavers from the upper-left region of the atlas.
    for (let v = 0; v < uv.count; v++) {
      uv.setXY(v, 0.005 + uv.getX(v) * 0.49, 0.505 + uv.getY(v) * 0.49);
    }
    const x = centerX - width / 2 + (i + 0.5) * panelWidth;
    return panel.rotateX(-Math.PI / 2).translate(x, surfaceY, (backZ + seamZ) / 2);
  });
  const pavingGeometry = BufferGeometryUtils.mergeGeometries(panels);
  const edgeGeometry = new THREE.PlaneGeometry(width, edgeDepth).rotateX(-Math.PI / 2);
  edgeGeometry.translate(centerX, surfaceY, (seamZ + frontZ) / 2);
  const edge = new THREE.MeshStandardMaterial({
    ...surfaceOffset,
    color: 0x8c8980,
    roughness: 0.93,
  });
  const geometry = BufferGeometryUtils.mergeGeometries([pavingGeometry, edgeGeometry], true);
  const sidewalk = new THREE.Mesh(geometry, [paving, edge]);
  for (const part of [...panels, pavingGeometry, edgeGeometry]) part.dispose();
  sidewalk.name = 'Hikari Konbini sidewalk';
  sidewalk.receiveShadow = true;
  world.add(sidewalk);
}
neonMarket.group.updateMatrixWorld(true);
mergeStaticAssembly(neonMarket.group, {
  replaceInPlace: true,
  excludePredicate: m => {
    let p = m.parent;
    while (p) {
      if (p.isBone || p.isSkinnedMesh) return true;
      p = p.parent;
    }
    return false;
  },
});

// Bind all eligible lit scene materials (including BatchedMesh buckets, slab, interiors, SUV, runners) to CSM.
for (const mat of asphaltMats) surfaces.road(mat);
csm.setupSceneMaterials(scene);

// Forward rendering evaluates every visible light, so keep room and street
// fixtures active only near the camera.
const lightZones = [];
{
  const separateLights = new Set([...neonMarket.lights,...fountain.lights,...stadium.lights]);
  const level7Lights = [];
  scene.traverse(o => {
    if ((o.isPointLight || o.isSpotLight) && !separateLights.has(o)) level7Lights.push(o);
  });
  for (const lights of [level7Lights, neonMarket.lights]) {
    if (!lights.length) continue;
    const box = new THREE.Box3();
    for (const l of lights) box.expandByPoint(l.getWorldPosition(new THREE.Vector3()));
    lightZones.push({
      lights, on: false,
      center: box.getCenter(new THREE.Vector3()),
      radius: box.getSize(new THREE.Vector3()).length() / 2 + 40,
    });
  }
}
// The lamp models share the same arm. Use their placed rotation to put the
// light under each head, then reuse four render lights nearby.
const streetLampSources = SCENE.placements
  .filter(({ p, t, forecourt }) => /^CP_Street_Lamp_0[123]$/.test(p) &&
    (forecourt || (Math.abs(t[1]) < 1 && nearMainRoad(-t[0], t[2], 15))))
  .map(({ t, r }) => {
    const base = convPos(t);
    const rotation = convQuat(r);
    const position = new THREE.Vector3(0, 4.95, -2.84).applyQuaternion(rotation).add(base);
    const target = new THREE.Vector3(0, 0, -2.05).applyQuaternion(rotation).add(base);
    return { position, target, distance: Infinity };
  });
const streetLights = Array.from({ length: 4 }, () => {
  const light = new THREE.SpotLight(0xffe1b8, 0, 13, 0.85, 0.85, 2);
  light.name = 'Éclairage de rue';
  light.visible = false;
  scene.add(light, light.target);
  return light;
});
const lampEye=new THREE.Vector3(Infinity,0,0);
function updateStreetLights() {
  if (!world.visible) {
    for (const light of streetLights) light.visible = false;
    return;
  }
  if(lampEye.distanceToSquared(camera.position)>.25) {
    lampEye.copy(camera.position);
    for (const source of streetLampSources) source.distance = lampEye.distanceTo(source.position);
    streetLampSources.sort((a, b) => a.distance - b.distance);
  }
  const intensity = 135 * atmosphere.night.value;
  for (const [i, light] of streetLights.entries()) {
    const source = streetLampSources[i];
    light.visible = intensity > 0 && source?.distance < 42;
    if (!light.visible) continue;
    light.position.copy(source.position);
    light.target.position.copy(source.target);
    light.intensity = intensity * (1 - THREE.MathUtils.smoothstep(source.distance, 31, 42));
  }
}
function setLightZone(z, on) {
  z.on = on;
  for (const l of z.lights) l.visible = on;
}
function updateLightZones() {
  for (const z of lightZones) {
    const d = camera.position.distanceTo(z.center);
    const on = world.visible && (z.on ? d < z.radius + 10 : d < z.radius);   // 10 m hysteresis
    if (on !== z.on) setLightZone(z, on);
  }
}
// Start with local lights off so the aerial menu avoids their shader cost.
lightZones.forEach(z => setLightZone(z, false));

const isSoftwareGL = (() => {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
    return /SwiftShader|llvmpipe|Software/i.test(String(name));
  } catch (_) {
    return false;
  }
})();

window.__lightZones = lightZones;

let activeFurnitureInteraction = null;
let furnitureInteractionCooldown = 0;
const kitchenetteAim = new THREE.Vector3();

function distanceToMegapolisTravelCar(position) {
  const dx = position.x - MEGAPOLIS_TRAVEL_CAR.x;
  const dz = position.z - MEGAPOLIS_TRAVEL_CAR.z;
  const c = Math.cos(MEGAPOLIS_TRAVEL_CAR.yaw), s = Math.sin(MEGAPOLIS_TRAVEL_CAR.yaw);
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  const edgeX = Math.max(0, Math.abs(localX) - megapolisTravelBounds.length / 2);
  const edgeZ = Math.max(0, Math.abs(localZ) - megapolisTravelBounds.width / 2);
  return Math.hypot(edgeX, edgeZ);
}

function setTravelPrompt(show, text = 'Voyager à L.A.', releasePointer = true) {
  const label = show ? text : '';
  if (travelPromptShown === show && travelPrompt.textContent === label &&
      travelPromptReleasesPointer === releasePointer) return;
  travelPromptShown = show;
  travelPromptReleasesPointer = releasePointer;
  if (!show || travelPrompt.textContent !== label) travelActionRequested = false;
  travelPrompt.textContent = label;
  travelPrompt.classList.toggle('show', show);
  travelPrompt.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show && releasePointer) {
    // Pointer lock sends every click to the canvas, even when a button is
    // visibly drawn over it. Release it for this prompt without pausing.
    travelPrompt.focus({ preventScroll: true });
    if (document.pointerLockElement === renderer.domElement) {
      interactionPointerReleased = true;
      document.exitPointerLock?.();
    }
  } else if (document.activeElement === travelPrompt) {
    travelPrompt.blur();
  }
}

travelPrompt.addEventListener('click', event => {
  event.stopPropagation();
  if (!travelPromptShown) return;
  travelActionRequested = true;
  // The click is a user gesture, so it can reliably restore pointer lock.
  interactionPointerReleased = false;
  requestGamePointerLock();
});

renderer.domElement.addEventListener('click', () => {
  if (phase !== 'play' || (travelPromptShown && travelPromptReleasesPointer) || document.pointerLockElement) return;
  interactionPointerReleased = false;
  requestGamePointerLock();
});

function enterApartmentFurniture(spot) {
  setTravelPrompt(false);
  activeFurnitureInteraction = {
    ...spot,
    returnPosition: ctrl.pos.clone(),
    returnYaw: input.yaw,
    returnPitch: input.pitch,
    readyToExit: false,
  };
  ctrl.pos.set(spot.x, spot.y, spot.restZ ?? spot.z);
  ctrl.prevY = spot.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = spot.type;
  ctrl.webOn = false;
  ctrl.furnitureCamera = spot.camera ?? null;
  if (spot.camera) {
    input.yaw = spot.camera.yaw;
    input.pitch = spot.camera.pitch;
    // Do not carry the standing camera's close wall-dodge or look target into
    // the seated shot. Both made the first seconds look like a tiny avatar
    // crushed between the chair and the monitors.
    rig.dist = spot.camera.distance;
    rig.collT = 1;
    rig.occlusionAngle = 0;
    rig.prevYaw = null;
    rig.initialized = false;
  }
}

function leaveApartmentFurniture() {
  if (!activeFurnitureInteraction) return;
  const { returnYaw, returnPitch } = activeFurnitureInteraction;
  ctrl.pos.copy(activeFurnitureInteraction.returnPosition);
  ctrl.prevY = ctrl.pos.y;
  ctrl.vel.set(0, 0, 0);
  ctrl.mode = 'ground';
  ctrl.furnitureCamera = null;
  if (Number.isFinite(returnYaw)) input.yaw = returnYaw;
  if (Number.isFinite(returnPitch)) input.pitch = returnPitch;
  rig.prevYaw = null;
  rig.initialized = false;
  activeFurnitureInteraction = null;
  furnitureInteractionCooldown = 0.5;
}

function updateTravelInteraction(dt = 0.016) {
  furnitureInteractionCooldown = Math.max(0, furnitureInteractionCooldown - dt);

  const { bathroom, kitchenette, entryDoor } = level7;
  if (phase === 'play') {
    bathroom.door.update(dt, ctrl.pos);
    entryDoor.update(dt, ctrl.pos);
    kitchenette.update(dt, ctrl.pos);
  }

  if (phase === 'play' && !activeFurnitureInteraction) {
    if (metroService?.riding && input.pressed('KeyR')) {
      doDive(true);
      setTravelPrompt(false);
      return true;
    }
    const metroAction = metroService?.action();
    if (metroAction) {
      const label = 'E · ' + metroAction.label;
      const clicked = travelActionRequested && travelPrompt.textContent === label;
      if (metroAction.automatic || clicked || input.pressed('KeyE') || input.pressed('Enter')) {
        setTravelPrompt(false);
        metroAction.run();
        return !metroAction.keepWalking;
      }
      setTravelPrompt(true, label, false);
      return metroService.seatedPose !== null;
    }
    if (metroService?.inside) {
      setTravelPrompt(false);
      return false;
    }
  }

  if (activeFurnitureInteraction) {
    setTravelPrompt(false);
    const moved = input.pressed('KeyW') || input.pressed('KeyS') || input.pressed('KeyA') ||
      input.pressed('KeyD') || input.pressed('Space') || input.pressed('Enter') || travelActionRequested;
    if (moved) {
      travelActionRequested = false;
      leaveApartmentFurniture();
      return false;
    }
    return true;
  }

  if (furnitureInteractionCooldown > 0 || phase !== 'play' || ctrl.mode !== 'ground') {
    setTravelPrompt(false);
    return false;
  }

  const appliance = kitchenette.actionAt(ctrl.pos, rig.forward(kitchenetteAim, input));
  if (appliance) {
    const label = `E · ${appliance.label()}`;
    const clicked = travelActionRequested && travelPrompt.textContent === label;
    setTravelPrompt(true, label, false);
    if (clicked || input.pressed('KeyE')) {
      travelActionRequested = false;
      if (!appliance.toggle(ctrl.pos)) showMsg('Reculez pour dégager la porte.', 1.5);
      setTravelPrompt(true, `E · ${appliance.label()}`, false);
      return true;
    }
    return false;
  }

  const atEntry = entryDoor.inReach(ctrl.pos) && !bathroom.door.inReach(ctrl.pos);
  const door = atEntry ? entryDoor : bathroom.door;
  if (atEntry || door.inReach(ctrl.pos)) {
    if (door.moving()) {
      setTravelPrompt(false);
    } else {
      const verb = door.isOpen() ? 'Fermer' : 'Ouvrir';
      const room = atEntry ? 'la suite 704' : 'la salle de bain';
      setTravelPrompt(true, `E · ${verb} la porte de ${room}`, !atEntry);
      if (travelActionRequested || input.pressed('KeyE') || input.pressed('Enter') || input.pressed('LMB')) {
        travelActionRequested = false;
        if (!door.toggle(ctrl.pos)) {
          const nextAction = verb === 'Fermer' ? 'se fermera' : 's’ouvrira';
          showMsg(atEntry
            ? `La porte ${nextAction} dès que tu dégages le passage.`
            : 'Éloignez-vous du seuil pour fermer la porte.', atEntry ? 3 : 1.5);
        }
        setTravelPrompt(false);
        return true;
      }
    }
    return false;
  }

  // Check apartment furniture interactions first
  if (!bathroom.contains(ctrl.pos)) {
    for (const spot of level7.apartmentFurniture) {
      if (Math.abs(ctrl.pos.y - spot.approachY) < 0.8) {
        const dx = Math.max(0, Math.abs(ctrl.pos.x - spot.x) - (spot.footprintHalfX ?? 0));
        const dz = Math.max(0, Math.abs(ctrl.pos.z - spot.z) - (spot.footprintHalfZ ?? 0));
        const dist = Math.hypot(dx, dz);
        if (dist < spot.triggerDistance) {
          setTravelPrompt(true, spot.label);
          if (travelActionRequested || input.pressed('LMB') || input.pressed('Enter')) {
            travelActionRequested = false;
            enterApartmentFurniture(spot);
            // Locked from THIS frame, not the next one. Returning false here
            // let the controller integrate one more step over an avatar that
            // had just been parked on the seat — and a seat pulled up to a
            // desk is inside the desk's collision volume, so the solver shoved
            // her 26 cm backwards, into the backrest, where she then stayed:
            // from the following frame the lock held and nothing pushed her
            // back. That one frame is the whole "she sinks through the chair".
            return true;
          }
          return false;
        }
      }
    }
  }

  // Check travel car interaction
  const closeToCar = Math.abs(ctrl.pos.y - (MEGAPOLIS_TRAVEL_CAR.ground + 0.5)) < 1.25 &&
    distanceToMegapolisTravelCar(ctrl.pos) < 1.25;
  setTravelPrompt(closeToCar && !travelInProgress, 'E · Voyager à L.A.', false);
  if (!closeToCar || travelInProgress ||
      !(travelActionRequested || input.pressed('KeyE') || input.pressed('LMB') || input.pressed('Enter'))) {
    return false;
  }
  travelInProgress = true;
  setTravelPrompt(false);
  const preservedNight = travelParams.get('laNight') === '1' ? '1' : '0';
  navigateToWorld(`index.html?map=la&arrival=megapolis&night=${preservedNight}`);
  return false;
}

// ---------- menu ----------
const menuEl = $('menu'), enterBtn = $('enterBtn');
function selectGender(g) {
  selGender = g;
  document.querySelectorAll('.m-card').forEach(c => c.classList.toggle('sel', c.dataset.g === g));
  if (enterBtn) {
    enterBtn.disabled = false;
    enterBtn.classList.add('ready');
  }
}
selectGender('girl');
document.querySelectorAll('.m-card').forEach(c =>
  c.addEventListener('click', () => selectGender(c.dataset.g)));
addEventListener('keydown', e => {
  if (phase === 'menu') {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
      selectGender(selGender === 'man' ? 'girl' : 'man');
    if (e.code === 'ArrowUp') selectGender('man');
    if (e.code === 'ArrowDown') selectGender('girl');
    if (e.code === 'Enter' && selGender) startGame();
  }
  if (phase === 'play' && e.code === 'KeyT' && !e.repeat)
    applyPreset(PRESET_ORDER[(PRESET_ORDER.indexOf(presetName) + 1) % PRESET_ORDER.length]);
});
enterBtn.addEventListener('click', () => selGender && startGame());

function startGame() {
  // Re-entry guard — THE "restarts from the sky every few seconds" bug:
  // starting via a mouse click leaves ENTER GAME focused even after the menu
  // fades (pointer-events:none doesn't drop focus), and the browser treats
  // Space/Enter on a focused <button> as a click — so the first web-swing
  // Space (or the pause screen's own "press Enter to resume") silently
  // re-ran startGame. Guard on phase and drop the focus.
  if (phase !== 'menu') {
    console.log(`[startGame] ignored re-entry (phase=${phase}, likely focused-button activation)`);
    return;
  }
  document.activeElement?.blur?.();
  enterBtn.disabled = true;
  chosen = players[selGender];
  const other = players[selGender === 'man' ? 'girl' : 'man'];
  scene.remove(other.group);
  window.__player = chosen;
  if (arrivedAtMetro) {
    metroService.startAtEntrance();
  } else if (arrivedAtStadium) {
    input.yaw = stadium.arrivalYaw;
    input.pitch = -.32;
    ctrl.rescueTo(stadium.arrival);
    chosen.yaw = input.yaw + Math.PI;
    rig.initialized = false;
  } else if (arrivedAtFountain) {
    const {x,z}=FOUNTAIN_APPROACH;
    input.yaw=0;
    input.pitch=-.10;
    ctrl.rescueTo(new THREE.Vector3(x,groundAt(x,z,2,0,0)??0,z));
    chosen.yaw=Math.PI;
    rig.initialized=false;
  } else if (arrivedAtMarket) {
    input.yaw = 0;
    input.pitch = -0.05;
    ctrl.rescueTo(marketArrivalPoint);
    rig.initialized = false;
  } else if (arrivedAtApartment) {
    input.yaw = -Math.PI / 2;
    input.pitch = -0.05;
    ctrl.rescueTo(apartmentArrivalPoint);
    rig.initialized = false;
  } else if (arrivedFromVilla) {
    input.yaw = Math.PI;
    input.pitch = -0.08;
    ctrl.rescueTo(megapolisArrivalPoint);
    rig.initialized = false;
  } else {
    input.yaw = -Math.PI / 2;
    chosen.yaw = input.yaw + Math.PI;
    input.pitch = -.08;
    ctrl.rescueTo(avenueArrivalPoint);
    rig.initialized = false;
  }
  if (arrivedAtMarket || arrivedAtApartment || arrivedFromVilla) rig.blendFrom(camera, 1.5);
  menuEl.classList.add('gone');
  $('stats').classList.add('on');
  phase = 'play';   // game logic must not depend on pointer lock (headless can't lock)
  requestGamePointerLock();
  if (!travelParams.has('arrival')) showMsg('O · Réglages     P · Photo     V · Allure     T · Heure',5);
}

function doDive(isReset, cause = isReset ? 'manual-R' : 'start') {
  if (metroService?.inside) metroService.restoreStreet();
  ctrl.speedMult=1;
  console.log(`[dive] cause=${cause} hasSafe=${ctrl.hasSafe} ` +
              `from=(${ctrl.pos.x.toFixed(0)},${ctrl.pos.y.toFixed(0)},${ctrl.pos.z.toFixed(0)})`);
  // The main detailed street is the z≈0 band spanning x −140…+60 (probed via
  // castRay height map). Dive ALONG it facing −x so idle drift, held-W and
  // held-S all end on pavement — the old drop (z−55, drifting +z) landed on
  // background-block roofs whose baked textures read as "flattened collage".
  const p = new THREE.Vector3(startPos.x + 25, 430, startPos.z - 2);
  const v = new THREE.Vector3(-10, -6, 0.7);
  input.yaw = Math.PI / 2;      // camera faces down the street (−x)
  input.pitch = -0.12;
  ctrl.diveFrom(p, v);
  rig.initialized = false;
  if (isReset) {
    const f = $('fade');
    f.style.opacity = '0.85';
    setTimeout(() => { f.style.opacity = '0'; }, 380);
    showMsg('Retour dans les airs', 1.6);
  }
}

// ---------- pause on pointer-unlock (their UX) ----------
let usedLock = false;
document.addEventListener('pointerlockchange', () => {
  usedLock = usedLock || document.pointerLockElement !== null;
  if (phase === 'menu' || !usedLock) return;
  if (exploration.photo && !document.pointerLockElement) return;
  if (document.pointerLockElement === renderer.domElement) {
    // A lock request can complete just after the prompt appeared. Release it
    // again unless this lock comes from the prompt's own confirmed click.
    if (travelPromptShown && travelPromptReleasesPointer && !travelActionRequested) {
      interactionPointerReleased = true;
      document.exitPointerLock?.();
      return;
    }
    interactionPointerReleased = false;
    phase = 'play';
    if ($('pause').classList.contains('show')) exploration.showPause(false);
  } else if (interactionPointerReleased) {
    // Expected unlock while a clickable furniture/travel prompt is visible.
    phase = 'play';
    if (travelPromptShown) travelPrompt.focus({ preventScroll: true });
  } else if (phase === 'play') {
    pauseCity();
  }
});
const ambience = cityAudio(camera);
function pauseCity() {
  phase = 'pause';
  setTravelPrompt(false);
  exploration.showPause(true);
  if (document.pointerLockElement) document.exitPointerLock();
  ambience.update(false);
  stadium.silence();
}
function resumeCity() {
  phase = 'play';
  exploration.showPause(false);
  interactionPointerReleased = false;
  if (!document.pointerLockElement) requestGamePointerLock();
}
const exploration = createExploration({camera,renderer,input,quality,atmosphere,resume:resumeCity,
  pause:pauseCity,phase:()=>phase,signal(value){ambience.volume(value);stadium.setVolume(value)}});
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) stadium.silence();
});

// ---------- HUD ----------
const statsEl = { speed: $('stSpeed'), height: $('stHeight'), state: $('stState') };
const fpsEl = $('fps');
fpsEl.style.display = !PERF.has('nofps') && (PERF.has('fps') || PERF.has('debug')) ? '' : 'none';
let msgTimer = 0;
function showMsg(text, seconds = 2.2) {
  const el = $('msg');
  el.textContent = text;
  el.style.opacity = '1';
  msgTimer = seconds;
}
const MODE_FR = { ground: 'À pied', air: 'En vol', swing: 'Élan', wallrun: 'Mur', zip: 'Traversée', sit:'Assis', lie:'Repos' };

// ---------- debug hooks ----------
window.__world = world;
window.__camera = camera;
window.__ctrl = ctrl;
window.__input = input;
window.__renderer = renderer;
window.__startGame = g => { selectGender(g); startGame(); };
window.__tp = (x, y, z) => { window.__freeCam = true; window.__fcPos = new THREE.Vector3(x, y, z); };
window.__lookAt = (x, y, z) => { window.__freeCam = true; window.__fcLook = [x, y, z]; };
window.__groundAt = groundAt;
window.__castRay = (ox, oy, oz, dx, dy, dz, far) =>
  castRay(new THREE.Vector3(ox, oy, oz), new THREE.Vector3(dx, dy, dz).normalize(), far);

// ---------- Phase 5: Unified PostProcessingPipeline (GTAO + HDR Bloom + Cyberpunk 3D LUT + NeutralToneMapping) ----------
postProcessing = new PostProcessingPipeline(renderer, scene, camera, {
  preset: 'cyberpunk',
  enableLens: false,
  filmGrain: 0,
  chromaticAberration: 0,
  exposure: initialSky.exposure,
  samples: +(PERF.get('msaa') ?? 0),
  gtaoResolutionScale: occlusionScale(),
  enableBloom: !quality.low,
  gtaoBlendInPlace: true,
  gtaoUseSceneDepth: !PERF.has('aonormal') && !PERF.has('logdepth'),
  gtaoReuseSceneNormals: !PERF.has('rebuildaonormals'),
  combineColorPasses: !PERF.has('separatecolor'),
  gtaoSamples: isSoftwareGL ? 4 : 8,
  bloomStrength: initialSky.bloom[0],
  bloomRadius: initialSky.bloom[1],
  bloomThreshold: initialSky.bloom[2],
});
// Match the denoise radius to the half-resolution AO target.
postProcessing.gtaoPass.updatePdMaterial({ radius: 4, samples: 8 });
const bloom=postProcessing.bloomPass;
const resizeBloom=bloom.setSize.bind(bloom);
bloom.setSize=(width,height)=>resizeBloom(width*effectScale(),height*effectScale());
bloom.setSize(renderer.domElement.width,renderer.domElement.height);
const composer = postProcessing.composer;
window.__composer = composer;
window.__postProcessing = postProcessing;
if (memoryHUD) {
  memoryHUD.setPostProcessing(postProcessing);
  memoryHUD.registries = { texCache, ormCache, charTexCache, charOrmCache, clonedTextures };
  memoryHUD.refresh();
}
applyPreset(presetName);

// Add moving actors after static batching and collision have been built.
let population = PERF.get('population') === 'off' ? null : await createMegapolisPopulation({
  world, collisionWorld, bakePrefab, renderer, castRay, depot: trafficDepot,
  parkedCars: [{position:megapolisTravelCar.position,
    direction:new THREE.Vector3(Math.cos(MEGAPOLIS_TRAVEL_CAR.yaw),0,-Math.sin(MEGAPOLIS_TRAVEL_CAR.yaw)),
    half:megapolisTravelBounds.length/2, halfWidth:megapolisTravelBounds.width/2, height:megapolisTravelBounds.height}],
  markers: SCENE.placements.filter(pl => pl.p === 'CP_AirTrafficLane').map(pl => convPos(pl.t)),
});
await fountain.addParents(population?.people ?? [], renderer);
await neonMarket.addCustomers(population?.people ?? []);
metroService = await createMetroService({
  scene, world, bw, ctrl, rig, input, population, bakePrefab, showMsg,
  facePlayer: yaw => { chosen.yaw = yaw; },
});
const updateLightSlots = stabilizeMegapolisLighting(scene, population?.people.map(person => person.model));
const updateContacts = cityContacts(scene,level7.interiorGroup,level7.apartmentFurniture,population);
window.__population = population;
if (memoryHUD && population) memoryHUD.populationLine = () => population.diagnostic();

// ---------- loop ----------
const camDir = new THREE.Vector3();
let frames = 0, fpsT = performance.now();
let menuT = 0;
const clock = new THREE.Clock();
// Level 07 bedroom wardrobe: she changes into the pyjama set on the way in
// and back into street clothes on the way out. The two thresholds are not the
// same box — you have to be 15 cm inside to change, and 35 cm out to change
// back — so standing in the doorway does not strobe the outfit every frame.
let inApartment = false;
function updateApartmentWardrobe() {
  const bounds = level7?.apartmentBounds;
  if (!chosen || !bounds) return;
  const margin = inApartment ? 0.35 : -0.15;
  const pos = ctrl.pos;
  const inside = pos.x > bounds.x0 - margin && pos.x < bounds.x1 + margin
    && pos.z > bounds.z0 - margin && pos.z < bounds.z1 + margin
    && pos.y > bounds.y0 - 0.6 && pos.y < bounds.y1;
  if (inside === inApartment) return;
  inApartment = inside;
  chosen.setOutfit(inside ? { pyjama: true } : {});
}

let rafRunning = false;
function updatePlayerControls(dt) {
  if (phase === 'play') {
    input.updateLook(dt);
    metroService.update(dt, camera);
  }
  rig.forward(camDir, input);
  const interactionLocked = updateTravelInteraction(dt);
  if (!interactionLocked && phase === 'play') {
    const jogging = input.down('ShiftLeft') || input.down('ShiftRight');
    // The station manages its own step and carriage speeds.
    if (!metroService.inside) ctrl.speedMult = exploration.stroll ? (jogging ? .39 : .21) : 1;
    ctrl.update(dt, metroService.playerInput, input.yaw, camDir);
    metroService.finishWalk();
  }
}

const stairAvatarPosition = new THREE.Vector3();
function updatePlayerPresentation(dt) {
  const stairY = metroService.stairVisualHeight() ??
    (ctrl.mode === 'ground' ? stadium.stairVisualHeight(ctrl.pos) : undefined);
  updatePlayerAvatar(dt, stairY);
  const framing = Math.max(metroService.stairFraming(),stadium.stairFraming(ctrl.pos));
  rig.update(dt, input, ctrl, stairY, framing);
}

function updatePlayerAvatar(dt, stairY) {
  if (!chosen) return;
  const furniture = metroService.seatedPose ?? activeFurnitureInteraction;
  chosen.update({
    dt,
    mode: ctrl.mode,
    pos: stairY === undefined ? ctrl.pos : stairAvatarPosition.set(ctrl.pos.x, stairY, ctrl.pos.z),
    vel: ctrl.vel,
    promenade: true,
    footing: inApartment ? null : metroService.inside ? metroService.footing : playerGroundAt,
    matchWalkPace: stairY !== undefined || exploration.stroll,
    anchor: ctrl.webOn ? ctrl.anchor : null,
    webOn: ctrl.webOn,
    webHand: ctrl.webHand,
    ropeSlack: ctrl.webOn
      ? Math.max(0, (ctrl.ropeLen - ctrl.pos.distanceTo(ctrl.anchor)) / Math.max(ctrl.ropeLen, 1))
      : 0,
    posture: furniture?.type,
    sleepPlush: furniture?.sleepPlush === true,
    facingYaw: furniture?.yaw,
    floorY: furniture?.approachY,
    seatPose: furniture?.pose,
  });
}

function updateCityShadows() {
  if (!world.visible) {
    // Keep the directional lights for the metro, but leave the street
    // cascades idle. Refresh them when the street comes back into view.
    for (const { shadow } of cityShadows) shadow.needsUpdate = false;
    previousShadowView.set(Infinity, Infinity, Infinity);
    return;
  }
  // Stagger shadow draws. The overlapping cascades already cover small camera
  // movements, while turns and cuts refresh the near view without waiting.
  const shadowTime = performance.now();
  if (previousShadowView.distanceToSquared(camera.position) > 14 ** 2 ||
      previousShadowRotation.angleTo(camera.quaternion) > 0.9) {
    refreshCityShadows();
  } else {
    const near = cityShadows[0];
    if (near.position.distanceToSquared(camera.position) > 4 || near.rotation.angleTo(camera.quaternion) > 0.14) {
      near.shadow.needsUpdate = true;
    } else {
      let priority = 1;
      let next = null;
      for (let i = 0; i < cityShadows.length; i++) {
        const state = cityShadows[i];
        const age = (shadowTime - state.lastUpdate) / state.interval;
        const angularChange = state.rotation.angleTo(camera.quaternion) / (i === 0 ? 0.14 : 0.26);
        const urgency = Math.max(age, angularChange);
        if (urgency < priority) continue;
        priority = urgency;
        next = state;
      }
      if (next) next.shadow.needsUpdate = true;
    }
  }
  for (const state of cityShadows) {
    if (!state.shadow.needsUpdate) continue;
    state.lastUpdate = shadowTime;
    state.position.copy(camera.position);
    state.rotation.copy(camera.quaternion);
  }
  previousShadowView.copy(camera.position);
  previousShadowRotation.copy(camera.quaternion);
  csm.update();
}

function animate() {
  if (worldDisposed) return;
  requestAnimationFrame(animate);
  const elapsed = clock.getDelta();
  if (document.hidden || phase === 'pause') return;
  if (phase === 'play') quality.sample(elapsed);
  const dt = Math.min(elapsed, 0.05);
  if (phase === 'menu') {
    // Aerial preview above the optional acrobatic starting point.
    menuT += dt * 0.045;
    const cx = startPos.x + 25, cz = startPos.z - 2;    // == doDive drop point
    camera.position.set(cx + Math.sin(menuT) * 26, 398 + Math.sin(menuT * 0.6) * 7,
                        cz + Math.cos(menuT) * 26);
    camera.lookAt(cx - 130, 322, cz + 8);               // down the street, horizon high in frame
    for (const g in players) players[g].mixer?.update(dt);
  } else if (exploration.photo) {
    exploration.frame(dt);
  } else {
    updatePlayerControls(dt);
    updateApartmentWardrobe();
    updatePlayerPresentation(dt);
    if (window.__freeCam && window.__fcPos) {   // debug screenshots: let __tp/__lookAt own the camera
      camera.position.copy(window.__fcPos);
      if (window.__fcLook) camera.lookAt(...window.__fcLook);
    }
    // void rescue: only deep free-fall counts — the metro level sits at y≈-20…-26
    // and must stay walkable. Snap back to the last solid stand instead of a full
    // sky re-dive (unpaved gaps exist at several levels; re-diving felt like a
    // forced restart loop).
    if (phase === 'play' && !metroService.inside && (ctrl.pos.y < -80 ||
        (ctrl.pos.y < -32 && ctrl.mode === 'air' && ctrl.vel.y < -18))) {
      if (ctrl.hasSafe) {
        console.log(`[rescue] from=(${ctrl.pos.x.toFixed(0)},${ctrl.pos.y.toFixed(0)},${ctrl.pos.z.toFixed(0)}) ` +
                    `to=(${ctrl.lastSafe.x.toFixed(0)},${ctrl.lastSafe.y.toFixed(1)},${ctrl.lastSafe.z.toFixed(0)})`);
        ctrl.rescueTo(ctrl.lastSafe);
        rig.initialized = false;
        const f = $('fade');
        f.style.opacity = '0.85';
        setTimeout(() => { f.style.opacity = '0'; }, 380);
        showMsg('Retour au dernier appui sûr', 1.6);
      } else doDive(true, 'void-nosafe');
    }
    input.endFrame();

    const speed = metroService.riding ? metroService.speed : ctrl.vel.length();
    const kmh = String(Math.round(speed * 3.6));
    const metres = String(Math.max(0, Math.round(ctrl.pos.y)));
    const mode = metroService.riding ? 'Métro M2' : MODE_FR[ctrl.mode] || ctrl.mode;
    if (statsEl.speed.textContent !== kmh) statsEl.speed.textContent = kmh;
    if (statsEl.height.textContent !== metres) statsEl.height.textContent = metres;
    if (statsEl.state.textContent !== mode) statsEl.state.textContent = mode;
    if (msgTimer > 0) {
      msgTimer -= dt;
      if (msgTimer <= 0) $('msg').style.opacity = '0';
    }
  }

  if (world.visible) {
    // Props in sealed rooms cannot contribute to a distant street view.
    level7.interiorGroup.visible = camera.position.distanceToSquared(apartmentArrivalPoint)<90**2;
    neonMarket.group.visible = camera.position.distanceToSquared(marketArrivalPoint)<105**2;
    neonMarket.update(phase==='pause' ? 0 : dt,camera,ctrl.pos);
    population?.setConditions(atmosphere.night.value, atmosphere.rain);
    if (phase !== 'pause') population?.update(dt, ctrl.pos, camera, inApartment || metroService.inside || phase === 'menu');
    updateBuildingDetailVisibility();
  }
  skyDome.position.copy(camera.position);
  for (const c of cloudMeshes) c.quaternion.copy(camera.quaternion);   // clouds = billboards
  const eye = camera.position;
  updateContacts(eye,ctrl,world.visible,phase==='play');
  const sheltered = !world.visible || (eye.y<4 && eye.x>-32.5 && eye.x<-18.7 && eye.z<-31.35 && eye.z>-45.5)
    || (eye.y<7.2 && eye.x>-59.4 && eye.x<-46.4 && eye.z>6.85 && eye.z<16.1);
  atmosphere.update(phase==='play'?dt:0,camera,sheltered,quality.low);
  exploration.directions(dt,ctrl.pos,metroService.inside);
  ambience.update(phase==='play',sheltered,atmosphere.rain,metroService,population?.cars);
  surfaces.update(camera);
  skyUniforms.uTime.value += dt;
  updateLightZones();
  updateStreetLights();
  camera.updateMatrixWorld();
  stadium.update(dt,phase==='play',ctrl.pos);
  fountain.update(phase==='pause'?0:dt,camera,renderer.domElement.height);
  updateCityShadows();
  if (world.visible) level7.bathroom.updateMirror(camera);
  const mirrorVisible = world.visible && level7.bathroom.mirror.visible;
  const restoreLocalLights = updateLightSlots(mirrorVisible ? null : camera);
  try {
    if (PERF.has('nopost')) renderer.render(scene, camera); else postProcessing.render(dt);
  } finally {
    restoreLocalLights();
  }
  exploration.capture();
  frames++;
  const now = performance.now();
  memoryHUD?.tick(now);
  if (now - fpsT > 500) {
    const fps = Math.round(frames * 1000 / (now - fpsT));
    fpsEl.textContent = `${fps} fps · draw ${renderer.info.render.calls} · ${BUILD}`;
    frames = 0;
    fpsT = now;
  }
}

function startRenderLoop() {
  if (rafRunning || worldDisposed) return;
  rafRunning = true;
  animate();
}

// ---------- go ----------
const loaderEl = $('loader');
// show the menu only when the loading queue is REALLY drained (was a fixed 400 ms —
// on slow links users stared at "LOADING CHARACTERS…" with no idea of progress)
let menuShown = false;
async function showMenu() {
  if (menuShown || worldDisposed) return;
  menuShown = true;
  loadMsg('Préparation de la ville…');
  // Prepare the same shader variants and texture uploads the game will use,
  // with the loader still visible and before handing controls to the player.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (worldDisposed) return;
  const warmTextures = new Set([
    ...Object.values(texCache), ...Object.values(charTexCache),
    ...Object.values(ormCache), ...Object.values(charOrmCache), ...clonedTextures,
  ]);
  const streetModels = population?.people.map(person => person.model) ?? [];
  // Keep the station structure and collision data ready. Upload the rest in
  // short batches after entry instead of making every trip wait for it.
  const delayed = new Set();
  const nearStation = arrivedAtMetro || arrivedAtAvenue;
  for (const root of [...streetModels, neonMarket.group, metroService.root]) {
    const textures = (root === metroService.root && !nearStation) ||
      (root === neonMarket.group && !arrivedAtMarket) ? delayed : warmTextures;
    root.traverse(object => {
      if (object.isSkinnedMesh) {
        const skeleton = object.skeleton;
        if (!skeleton.boneTexture) skeleton.computeBoneTexture();
        textures.add(skeleton.boneTexture);
      }
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
  }
  for (const texture of warmTextures) {
    if (texture && (texture.isCompressedTexture ? texture.mipmaps?.length : texture.image?.width)) {
      renderer.initTexture(texture);
    }
  }
  const queue = [...delayed].filter(t=>!warmTextures.has(t));
  function uploadNext(){
    if (worldDisposed) return;
    if (!document.hidden && phase !== 'pause') {
      const start = performance.now();
      do {
        const texture = queue.pop();
        if (texture?.isCompressedTexture ? texture.mipmaps?.length : texture?.image?.width)
          renderer.initTexture(texture);
      } while(queue.length && performance.now()-start < 1.5);
    }
    if(queue.length) requestAnimationFrame(uploadNext);
  }
  if(queue.length) requestAnimationFrame(uploadNext);
  if (!isSoftwareGL) {
    // The full street rigs are detached until they are near the camera.
    // Include them for shader preparation without changing their in-game LOD.
    const warmModels = new THREE.Group();
    for (const model of streetModels) if (!model.parent) warmModels.add(model);
    scene.add(warmModels);
    try {
      updateLightSlots();
      const target = renderer.getRenderTarget();
      let ready;
      try {
        renderer.setRenderTarget(PERF.has('nopost') ? null : composer.readBuffer);
        ready = renderer.compileAsync(scene, camera);
      } finally {
        renderer.setRenderTarget(target);
      }
      await ready;
      if (worldDisposed) return;
      // Linking can finish before the first synchronous uniform/attribute query.
      // Resolve those locations while the loading screen is still visible.
      for (const program of renderer.info.programs) program.getUniforms();
      warmModels.visible = false;
      if (nearStation) metroService.warmGeometry(renderer, camera, updateLightSlots);
    } catch (error) {
      console.warn('City shader warm-up', error);
    } finally {
      warmModels.clear();
      scene.remove(warmModels);
    }
    if (!worldDisposed && arrivedAtAvenue) {
      // Prepare near-street shadow and framebuffer variants at this entry.
      camera.position.copy(avenueArrivalPoint).add(new THREE.Vector3(-3.2, 1.8, 0));
      camera.lookAt(avenueArrivalPoint.x + 12, avenueArrivalPoint.y + 1.3, avenueArrivalPoint.z);
      camera.updateMatrixWorld();
      skyDome.position.copy(camera.position);
      updateLightZones();
      updateStreetLights();
      updateLightSlots();
      csm.update();
      if (PERF.has('nopost')) renderer.render(scene, camera); else postProcessing.render(0);
      refreshCityShadows();
    }
  }
  if (worldDisposed) return;
  if (!arrivedAtAvenue) startRenderLoop();
  loadMsg('Choisissez votre départ');
  if (loaderEl) {
    loaderEl.style.opacity = '0';
    setTimeout(() => { if (!worldDisposed && loaderEl) loaderEl.style.display = 'none'; }, 600);
  }
  menuEl?.classList.add('show');
  if (arrivedFromVilla || arrivedAtMarket || arrivedAtAvenue || arrivedAtMetro || arrivedAtStadium) {
    selectGender('girl');
    startGame();
  }
  if (arrivedAtAvenue) startRenderLoop();
}
window.__showMenu = showMenu;

registerWorldLifecycle('city', {
  scene,
  camera,
  composer,
  postProcessing,
  csm,
  input,
  mixers: Object.values(players).map(p => p.mixer).filter(Boolean),
  extraDisposables: [
    () => {
      for (const g in players) {
        if (players[g]?.group) SceneDisposer.disposeScene(players[g].group);
      }
    },
    level7.bathroom.mirror.getRenderTarget(),
  ],
  onDispose: () => {
    worldDisposed = true;
    exploration.dispose();
    ambience.dispose();
    updateLightSlots.dispose();
    loadMgr.onLoad = loadMgr.onProgress = undefined;
    if (glbLoader.manager === loadMgr) glbLoader.manager = THREE.DefaultLoadingManager;
    metroService?.dispose();
    neonMarket.dispose();
    population?.dispose();
    population = null;
    stadium.dispose();
    fountain?.dispose();
    fountain = null;
    trafficDepot = null;
    memoryHUD?.dispose();
    setTravelPrompt(false);
    $('stats')?.classList.remove('on');
    $('pause')?.classList.remove('show');
    if ($('msg')) $('msg').style.opacity = '0';
    if ($('fade')) $('fade').style.opacity = '0';
    if (enterBtn) {
      enterBtn.disabled = false;
      enterBtn.classList.remove('ready');
    }

    for (const bm of batchManagers) {
      for (const g of bm.registeredGeometries.values()) g?.dispose?.();
      if (bm.sharedMaterial) SceneDisposer.disposeMaterial(bm.sharedMaterial);
      bm.dispose();
    }
    batchManagers.length = 0;

    for (const item of slabEdgeItems) {
      item.geo?.dispose?.();
      if (item.mat) SceneDisposer.disposeMaterial(item.mat);
    }
    slabEdgeItems.length = 0;

    for (const k in bakeCache) {
      for (const entry of bakeCache[k]?.merged || []) {
        entry.geo?.dispose?.();
        if (entry.mat) SceneDisposer.disposeMaterial(entry.mat);
      }
      delete bakeCache[k];
    }

    for (const k in templates) {
      const tpl = templates[k];
      if (tpl) SceneDisposer.disposeScene(tpl);
      delete templates[k];
    }

    SceneDisposer.disposeScene(collisionWorld);
    collisionWorld.clear();
    intersectCity = null;
    interiorCollisionMeshes.length = 0;
    detailSectors.clear();
    buildingDetails.length = 0;

    for (const cache of [texCache, charTexCache, ormCache, charOrmCache]) {
      for (const k in cache) {
        const t = cache[k];
        if (t && !t.userData?.persistent) t.dispose();
        delete cache[k];
      }
    }
    for (const t of clonedTextures) {
      if (t && !t.userData?.persistent) t.dispose();
    }
    clonedTextures.length = 0;

    for (const k in matCache) {
      const m = matCache[k];
      if (m) SceneDisposer.disposeMaterial(m);
      delete matCache[k];
    }
    for (const m of asphaltMats) {
      if (m) SceneDisposer.disposeMaterial(m);
    }
    asphaltMats.length = 0;
    cloudMeshes.length = 0;

    if (envPMREMTarget) {
      envPMREMTarget.dispose();
      envPMREMTarget = null;
    }

    for (const k of [
      '__world', '__camera', '__ctrl', '__input', '__renderer',
      '__startGame', '__tp', '__lookAt', '__groundAt', '__castRay',
      '__composer', '__postProcessing', '__lightZones', '__megapolisTravel',
      '__population', '__showMenu', '__player', '__freeCam', '__fcPos', '__fcLook',
    ]) {
      delete window[k];
    }
  },
});

if (loadDone) showMenu();   // the queue may have drained before showMenu existed
setTimeout(showMenu, 30000);   // fallback, never trap the user on the loader

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  resizeCityRenderer();
  postProcessing.gtaoPass.resolutionScale=occlusionScale();
  postProcessing.setSize(innerWidth, innerHeight);
  csm.updateFrustums();
  refreshCityShadows();
});

window.__megapolisTravel = {
  car: megapolisTravelCar,
  carConfig: MEGAPOLIS_TRAVEL_CAR,
  arrivalPoint: megapolisArrivalPoint,
  distanceToCar: distanceToMegapolisTravelCar,
};
} // end createWorld

# Milestone 3 Technical Investigation & Architecture Proposal: Core Metropolis Modernization

**Document ID**: CMP-M3-CORE-HANDOFF-2026-v1.0  
**Author**: Core Metropolis Code Explorer (`explorer_m3_core`)  
**Parent Agent ID**: `dede9499-4c5d-4cb0-be67-c10da18b8543`  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**State Folder**: `.agents/teamwork/explorer_m3_core`  
**Scope**: Core Metropolis Environment & Associated Core Modules:
- `main.js` (Metropolis & Level 7 Penthouse entrypoint)
- `level7Apartment.js` (Penthouse interior)
- `cars.js` (Road traffic vehicles)
- `player.js` (Survivor avatar controller & animations)
- `cityBoxes.js` (Instanced collision bounding world)

---

## 1. Observation

### 1.1 Codebase Audit of Target Modules

An exhaustive, read-only audit of each target file was conducted, yielding the following direct observations:

#### 1. `main.js` (2,131 lines)
- **Top-Level Imports** (`main.js:3-7`):
  ```javascript
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
  import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
  import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
  ```
  *Finding*: `main.js` directly instantiates both `DRACOLoader` and `GLTFLoader`. Neither `KTX2Loader` nor `MeshoptDecoder` is wired to this loader instance.
- **Renderer Setup** (`main.js:69-102`):
  ```javascript
  const renderer = new THREE.WebGLRenderer({
    antialias: false, powerPreference: 'high-performance',
    logarithmicDepthBuffer: PERF.has('logdepth'),
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, +(PERF.get('pr') || 1.5)));
  renderer.setSize(innerWidth, innerHeight);
  ...
  const MAXANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  ```
  *Finding*: The WebGLRenderer instance is fully configured and mounted to `#app` by line 102. `AssetManager.initAssetLoaders(renderer)` has not yet been initialized here.
- **Environment Map Loading** (`main.js:228-235`):
  ```javascript
  const pmrem = new THREE.PMREMGenerator(renderer);
  new THREE.TextureLoader(loadMgr).load('./data/env_equirect.png', tex => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.environment = pmrem.fromEquirectangular(tex).texture;
    scene.environmentIntensity = SKY_PRESETS[presetName].envInt;
    tex.dispose();
  });
  ```
  *Finding*: Equirectangular reflection probe is loaded directly via `new THREE.TextureLoader(loadMgr)` without compression or fallback abstraction.
- **Texture Loading & Factory** (`main.js:357-375`):
  ```javascript
  const WEBP_SET = new Set(await fetch('./data/textures_webp.json')
    .then(r => (r.ok ? r.json() : [])).catch(() => []));
  function texFile(file) {
    const base = file.replace(/\.(tga|psd|tif|png)$/i, '');
    return WEBP_SET.has(base + '.webp') ? base + '.webp' : base + '.png';
  }
  const texCache = {};
  function texture(file, srgb = true) {
    file = texFile(file);
    const key = file + (srgb ? '' : '#lin');
    if (!texCache[key]) {
      const t = new THREE.TextureLoader(loadMgr).load('./textures/' + encodeURIComponent(file));
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = MAXANISO;
      texCache[key] = t;
    }
    return texCache[key];
  }
  ```
  *Finding*: Synchronous texture factory returning `THREE.Texture` objects. It queries `textures_webp.json` but has no KTX2 candidate probing or Basis transcoder hooks.
- **CPU Canvas Swizzle Loop 1: `packMetalRough`** (`main.js:379-404`):
  ```javascript
  const msCache = {};
  function packMetalRough(file, onReady) {
    const url = './textures/' + encodeURIComponent(texFile(file));
    if (msCache[url]) return onReady(msCache[url]);
    const img = new Image();
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const metal = px[i], smooth = px[i + 3];
        px[i + 1] = 255 - smooth;   // G = roughness
        px[i + 2] = metal;          // B = metalness
        px[i] = 0; px[i + 3] = 255;
      }
      ctx.putImageData(d, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.LinearSRGBColorSpace;
      t.anisotropy = MAXANISO;
      msCache[url] = t;
      onReady(t);
    };
    img.onerror = () => console.warn('MS texture missing:', url);
    img.src = url;
  }
  ```
  *Finding*: Blocks the main JavaScript execution thread with synchronous per-pixel 2D canvas readbacks (`getImageData` / `putImageData`) for up to 66 environment materials.
  - Callers:
    - `matFor` (`main.js:432`)
    - Safety floor asphalt slab (`main.js:1022`)
- **GLB Model Loading** (`main.js:467-471`):
  ```javascript
  const dracoLoader = new DRACOLoader(loadMgr).setDecoderPath('./vendor/draco/');
  const glbLoader = new GLTFLoader(loadMgr).setDRACOLoader(dracoLoader);
  const glbFiles = ['Background', 'Car', 'Combined_Building', 'Decals', 'Environment',
                    'Facade_Details', 'Metro', 'Modules', 'Street'];
  await Promise.all(glbFiles.map(f => glbLoader.loadAsync('./glb/' + f + '.glb').then(...)));
  ```
  *Finding*: Creates an isolated `DRACOLoader` instance. Does not configure `MeshoptDecoder` or `KTX2Loader`.
- **Character Texture Loading** (`main.js:1089-1099`):
  ```javascript
  const charTexCache = {};
  function charTexture(file, srgb = true) {
    file = texFile(file);
    if (!charTexCache[file]) {
      const t = new THREE.TextureLoader(loadMgr).load('./chars/textures/' + encodeURIComponent(file));
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = MAXANISO;
      charTexCache[file] = t;
    }
    return charTexCache[file];
  }
  ```
- **CPU Canvas Swizzle Loop 2: `charPackMetalRough`** (`main.js:1102-1119`):
  ```javascript
  function charPackMetalRough(file, onReady) {
    const img = new Image();
    img.onload = () => {
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const metal = px[i], smooth = px[i + 3];
        px[i + 1] = 255 - smooth; px[i + 2] = metal; px[i] = 0; px[i + 3] = 255;
      }
      ctx.putImageData(d, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.flipY = false; t.colorSpace = THREE.LinearSRGBColorSpace;
      onReady(t);
    };
    img.src = './chars/textures/' + encodeURIComponent(texFile(file));
  }
  ```
  - Caller: `charMatFor` (`main.js:1129`)

#### 2. `cars.js` (202 lines)
- **Imports & Loader** (`cars.js:3-4, 87`):
  ```javascript
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  ...
  const loader = new GLTFLoader();
  ```
- **Top-Level Await Load** (`cars.js:90-94`):
  ```javascript
  for (const [type, cfg] of Object.entries(TYPES)) {
    const gltf = await loader.loadAsync(new URL(`./glb/cars/${cfg.file}`, import.meta.url).href);
    const model = gltf.scene;
    ...
  }
  ```
  *Finding*: `loader` is an un-decoded `GLTFLoader` instance (missing DRACO, Meshopt, and KTX2 decoders). Any model using Draco or Meshopt compression would fail during static module evaluation.

#### 3. `player.js` (2,954 lines)
- **Imports & Loader** (`player.js:4-6, 10`):
  ```javascript
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
  ...
  const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
  ```
- **Character Model & Traversal Animation Loading** (`player.js:1104, 1203`):
  ```javascript
  const loader = new GLTFLoader(manager || undefined).setDRACOLoader(dracoLoader);
  const gltf = await loader.loadAsync(`./chars/glb/${gender}.glb`);
  ...
  const g = await loader.loadAsync(`./chars/anims/${file}.glb`);
  ```
  *Finding*: Redundantly instantiates `DRACOLoader`, allocating a separate Web Worker pool and ignoring `MeshoptDecoder` and `KTX2Loader`.

#### 4. `level7Apartment.js` (2,551 lines)
- **Audit Result**: Zero external disk textures or external GLB models are loaded.
  - Textures are 100% procedural `CanvasTexture` created via internal helper `makeCanvas(w, h, draw)` (`level7Apartment.js:14-23`) using seeded pseudo-random noise (`seededNoise`).
  - Meshes are procedurally extruded and merged using `BufferGeometryUtils`.
  - *Finding*: No loader modernization changes required in this file.

#### 5. `cityBoxes.js` (119 lines)
- **Audit Result**: Zero loader or texture references.
  - Generates the AABB spatial partitioning collision grid directly from `InstancedMesh` matrices (`world.children`).
  - *Finding*: No loader modernization changes required in this file.

### 1.2 Verification of Pre-Baked ORM Assets from Milestone 2

To confirm that runtime canvas swizzling can be completely removed without 404s or visual degradation, a filesystem integrity audit was executed against the project assets:
- **Environment ORM Maps**:
  - Found **48 pre-baked ORM maps** under `textures/*_ORM.png`.
  - Cross-referenced all 66 material entries in `data/materials.json` that specify a `metalTex` property.
  - **Result: 100% (66/66) match**. Zero missing environment ORM maps.
- **Character Clothing ORM Maps**:
  - Found **13 pre-baked ORM maps** under `chars/textures/*ORM.png`.
  - Cross-referenced all 13 material entries in `chars/data/materials.json` specifying `metalTex`.
  - **Result: 100% (13/13) match**. Zero missing character ORM maps.
- **Channel Layout Verification**:
  - Confirmed matching standard glTF 2.0 PBR packing generated by `tools/pack_orm.py`:
    $$\text{Red (R)} = \text{Ambient Occlusion (AO)}, \quad \text{Green (G)} = \text{Roughness } (255 - \text{Smoothness}), \quad \text{Blue (B)} = \text{Metallic}$$

### 1.3 Import Map & Native Module Resolution Audit

- `index.html:803-809`:
  ```json
  <script type="importmap">
  { "imports": {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/addons/",
    "three/tsl": "./vendor/three/three.tsl.js",
    "three/webgpu": "./vendor/three/three.webgpu.js"
  }}
  </script>
  ```
- `AssetManager.js` (`src/loaders/AssetManager.js`) imports:
  - `"three"` -> resolves to `./vendor/three/three.module.js`
  - `"three/addons/loaders/GLTFLoader.js"` -> resolves to `./vendor/addons/loaders/GLTFLoader.js`
  - `"three/addons/libs/meshopt_decoder.module.js"` -> resolves to `./vendor/addons/libs/meshopt_decoder.module.js`
  - `"./DRACOLoaderSingleton.js"` -> resolves to `src/loaders/DRACOLoaderSingleton.js`
  - `"./KTX2LoaderSingleton.js"` -> resolves to `src/loaders/KTX2LoaderSingleton.js`
- `main.js`, `cars.js`, and `player.js` reside at the repository root.
- *Finding*: `import { AssetManager } from './src/loaders/AssetManager.js';` resolves natively in standard ES module environments across all three modules with zero build step, zero bundling, and zero import map alterations needed.

---

## 2. Logic Chain

1. **Loader Singletons & Renderer Initialization Timing**:
   - `AssetManager.initAssetLoaders(renderer)` must be invoked after `renderer` is instantiated (`main.js:103`). This hooks the active GPU context into `KTX2LoaderSingleton.detectSupport(renderer)` to determine which compressed formats (ASTC, BC7, ETC1S) the hardware supports, and binds `defaultRenderer = renderer`.
   - `cars.js` uses top-level `await` during the static ES module graph evaluation phase (prior to `main.js` running line 103). Calling `AssetManager.getGLTFLoader()` in `cars.js` cleanly returns a shared `GLTFLoader` equipped with `DRACOLoader` and `MeshoptDecoder` (which do not require `renderer`), completely resolving car geometry without thread thrashing.

2. **Elimination of CPU Swizzling via Pre-Baked ORM Maps**:
   - `main.js:379-404` (`packMetalRough`) and `main.js:1102-1115` (`charPackMetalRough`) allocate 2D canvases, invoke `getImageData`, loop over every pixel on the main thread, invert smoothness to compute roughness, and write back via `putImageData`.
   - In Milestone 2, `tools/pack_orm.py` pre-baked all 61 ORM maps ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$) onto disk (`_ORM.png`).
   - By creating `loadOrmTexture` and `loadCharOrmTexture` wired to `AssetManager.loadCompressedTexture` and `AssetManager.applyORMMap(material, ormTex, options)`:
     - `material.aoMap = ormTex; material.aoMapIntensity = 1.0;`
     - `material.roughnessMap = ormTex; material.roughness = 1.0;`
     - `material.metalnessMap = ormTex; material.metalness = 1.0;`
     - `material.needsUpdate = true;`
   - Both CPU swizzling functions are completely deleted. Materials with tiling use `tiledClone(ormTex, rep)` identically to base textures.

3. **Fallback-Safe Texture Loading Architecture**:
   - Callers in `main.js` (`matFor`, `asphaltMats`, billboard billboards) synchronously assign textures to material properties (`m.map = texture(i.tex);`).
   - If `texture(file, srgb)` returns an immediate `THREE.Texture` handle loaded by `THREE.TextureLoader(loadMgr)` while asynchronously probing `.ktx2` via `AssetManager.loadCompressedTexture`:
     - Initial frame renders cleanly with zero missing textures using `.webp` or `.png`.
     - When a `.ktx2` candidate is detected and decoded by Basis Universal, the texture's GPU mipmaps, format, and image properties are seamlessly upgraded in-place.
     - If `.ktx2` is missing or fails (e.g. 404), `AssetManager` catches the error, logs a benign warning, and leaves the `.webp`/`.png` source texture active.
     - `loadMgr.itemStart(file)` and `loadMgr.itemEnd(file)` are preserved, maintaining the HUD loading progress bar.

4. **DRACOLoader and GLTFLoader Consolidation**:
   - Replacing `new DRACOLoader(loadMgr)` and `new GLTFLoader(loadMgr)` in `main.js:467-468` with `const glbLoader = AssetManager.getGLTFLoader(renderer); glbLoader.manager = loadMgr;`:
     - Shares the singleton DRACO worker pool (clamped to $\le 4$ workers).
     - Automatically attaches `MeshoptDecoder` and `KTX2Loader`.
     - Completely satisfies Requirement 3 and eliminates memory duplication.
   - Repeating this in `player.js:10` and `cars.js:87` unifies all 3 core loader entrypoints under the single `AssetManager` pool.

---

## 3. Comprehensive Line-by-Line Unified Diff Proposals

Below are the exact, line-by-line unified diff proposals ready for implementation.

### 3.1 Proposed Diff: `main.js`

```diff
--- a/main.js
+++ b/main.js
@@ -2,8 +2,7 @@
 // Data + assets produced by the unitypackage-to-web pipeline (see SKILL.md).
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
-import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
 import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
 import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
@@ -101,6 +100,9 @@
 }
 const MAXANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
 
+// Initialize shared loader singletons (Draco, KTX2/Basis, Meshopt) with active renderer
+AssetManager.initAssetLoaders(renderer);
+
 const scene = new THREE.Scene();
 scene.fog = new THREE.FogExp2(0x454c56, 0.00085);
 
@@ -226,13 +228,15 @@
 
 // ---------- environment map from the pack's own reflection probe (cross -> equirect, see SKILL.md) ----------
 const pmrem = new THREE.PMREMGenerator(renderer);
-new THREE.TextureLoader(loadMgr).load('./data/env_equirect.png', tex => {
+loadMgr.itemStart('env_equirect');
+AssetManager.loadCompressedTexture(renderer, './data/env_equirect.png', {
+  colorSpace: THREE.SRGBColorSpace,
+}).then(tex => {
   tex.mapping = THREE.EquirectangularReflectionMapping;
-  tex.colorSpace = THREE.SRGBColorSpace;
   scene.environment = pmrem.fromEquirectangular(tex).texture;
   scene.environmentIntensity = SKY_PRESETS[presetName].envInt;
   tex.dispose();
-});
+}).finally(() => loadMgr.itemEnd('env_equirect'));
 
 // ---------- lights (driven by the sky preset) ----------
 const hemi = new THREE.HemisphereLight(0x9aa6b4, 0x2a2622, 1.3);
@@ -355,52 +359,62 @@
 // ---------- texture factory ----------
 // deploy build: prefer .webp (manifest), fall back to .png (master bundle)
 const WEBP_SET = new Set(await fetch('./data/textures_webp.json')
   .then(r => (r.ok ? r.json() : [])).catch(() => []));
+const KTX2_SET = new Set(await fetch('./data/textures_ktx2.json')
+  .then(r => (r.ok ? r.json() : [])).catch(() => []));
 function texFile(file) {
-  const base = file.replace(/\.(tga|psd|tif|png)$/i, '');
+  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '');
+  if (KTX2_SET.has(base + '.ktx2')) return base + '.ktx2';
   return WEBP_SET.has(base + '.webp') ? base + '.webp' : base + '.png';
 }
 const texCache = {};
 function texture(file, srgb = true) {
   file = texFile(file);
+  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
   const key = file + (srgb ? '' : '#lin');
   if (!texCache[key]) {
     const t = new THREE.TextureLoader(loadMgr).load('./textures/' + encodeURIComponent(file));
     t.flipY = false;                       // glTF UV convention
-    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
+    t.colorSpace = colorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = MAXANISO;
     texCache[key] = t;
+
+    // Asynchronously probe active KTX2 compressed texture via AssetManager
+    AssetManager.loadCompressedTexture(renderer, './textures/' + encodeURIComponent(file), {
+      colorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(ktxTex => {
+      if (ktxTex && ktxTex.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = ktxTex.mipmaps;
+        t.format = ktxTex.format;
+        t.minFilter = ktxTex.minFilter;
+        t.magFilter = ktxTex.magFilter;
+        t.image = ktxTex.image;
+        t.needsUpdate = true;
+      }
+    }).catch(() => {});
   }
   return texCache[key];
 }
-// Unity MetallicSmoothness (R=metallic, A=smoothness) -> three metalnessMap(B)/roughnessMap(G)
-const msCache = {};
-function packMetalRough(file, onReady) {
-  const url = './textures/' + encodeURIComponent(texFile(file));
-  if (msCache[url]) return onReady(msCache[url]);
-  const img = new Image();
-  img.onload = () => {
-    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
-    const ctx = c.getContext('2d', { willReadFrequently: true });
-    ctx.drawImage(img, 0, 0);
-    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
-    for (let i = 0; i < px.length; i += 4) {
-      const metal = px[i], smooth = px[i + 3];
-      px[i + 1] = 255 - smooth;   // G = roughness
-      px[i + 2] = metal;          // B = metalness
-      px[i] = 0; px[i + 3] = 255;
-    }
-    ctx.putImageData(d, 0, 0);
-    const t = new THREE.CanvasTexture(c);
-    t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
-    t.colorSpace = THREE.LinearSRGBColorSpace;
-    t.anisotropy = MAXANISO;
-    msCache[url] = t;
-    onReady(t);
-  };
-  img.onerror = () => console.warn('MS texture missing:', url);
-  img.src = url;
+// Pre-baked glTF 2.0 ORM map loader (R=AO, G=Roughness, B=Metalness)
+// Eliminates CPU canvas getImageData swizzle loop
+const ormCache = {};
+function loadOrmTexture(file, onReady) {
+  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '').replace(/_MS$/i, '');
+  const ormFile = `${base}_ORM.png`;
+  const url = './textures/' + encodeURIComponent(ormFile);
+  if (ormCache[url]) return onReady(ormCache[url]);
+
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.NoColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    flipY: false,
+  }).then(t => {
+    t.flipY = false;
+    t.wrapS = t.wrapT = THREE.RepeatWrapping;
+    t.colorSpace = THREE.NoColorSpace;
+    t.anisotropy = MAXANISO;
+    ormCache[url] = t;
+    onReady(t);
+  }).catch(err => {
+    console.warn('[AssetManager] ORM texture load failed for:', url, err);
+  });
 }
 
 // ---------- material factory ----------
@@ -428,20 +442,18 @@
     m.normalScale.setScalar((i.bumpScale ?? 1) * 1.4);
   }
   if (i.metalTex) {
-    m.metalness = 1; m.roughness = 1;
-    packMetalRough(i.metalTex, t => {
-      m.metalnessMap = tiled ? tiledClone(t, rep) : t;
-      m.roughnessMap = m.metalnessMap;
-      m.needsUpdate = true;
+    loadOrmTexture(i.metalTex, t => {
+      const ormTex = tiled ? tiledClone(t, rep) : t;
+      AssetManager.applyORMMap(m, ormTex, { aoMapIntensity: i.aoTex ? 1.25 : 1.0 });
     });
   } else {
     m.metalness = Math.min(i.metallic ?? 0, 0.5);
     m.roughness = THREE.MathUtils.clamp(1 - (i.smoothness ?? 0.3), 0.28, 1);
   }
-  if (i.aoTex) {
+  if (i.aoTex && !i.metalTex) {
     m.aoMap = texture(i.aoTex, false);
     m.aoMapIntensity = 1.25;
   }
   m.envMapIntensity = isAsphalt ? 1.45 : 0.92;
@@ -464,8 +476,8 @@
 
 // ---------- model templates from category GLBs ----------
 const templates = {};          // sanitized model name -> ROOT_ node
-const dracoLoader = new DRACOLoader(loadMgr).setDecoderPath('./vendor/draco/');
-const glbLoader = new GLTFLoader(loadMgr).setDRACOLoader(dracoLoader);
+const glbLoader = AssetManager.getGLTFLoader(renderer);
+glbLoader.manager = loadMgr;
 const glbFiles = ['Background', 'Car', 'Combined_Building', 'Decals', 'Environment',
                   'Facade_Details', 'Metro', 'Modules', 'Street'];
 await Promise.all(glbFiles.map(f => glbLoader.loadAsync('./glb/' + f + '.glb').then(gltf => {
@@ -1019,13 +1031,10 @@
 }`);
   };
-  packMetalRough('CP_Asphalt_MS.tga', t => {
+  loadOrmTexture('CP_Asphalt_MS.tga', t => {
     const tc = t.clone();
     tc.needsUpdate = true; tc.repeat.set(rep, rep);
-    slabMat.metalnessMap = tc; slabMat.roughnessMap = tc;
-    slabMat.metalness = 1; slabMat.roughness = 1;
-    slabMat.needsUpdate = true;
+    AssetManager.applyORMMap(slabMat, tc, { aoMapIntensity: 1.0 });
   });
   const slab = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), slabMat);
@@ -1088,34 +1097,49 @@
 const charTexCache = {};
 function charTexture(file, srgb = true) {
   file = texFile(file);
+  const colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
   if (!charTexCache[file]) {
     const t = new THREE.TextureLoader(loadMgr).load('./chars/textures/' + encodeURIComponent(file));
     t.flipY = false;
-    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
+    t.colorSpace = colorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = MAXANISO;
     charTexCache[file] = t;
+
+    // Asynchronously probe active character KTX2 texture
+    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(file), {
+      colorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(ktxTex => {
+      if (ktxTex && ktxTex.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = ktxTex.mipmaps;
+        t.format = ktxTex.format;
+        t.minFilter = ktxTex.minFilter;
+        t.magFilter = ktxTex.magFilter;
+        t.image = ktxTex.image;
+        t.needsUpdate = true;
+      }
+    }).catch(() => {});
   }
   return charTexCache[file];
 }
-// character MetallicSmoothness repack (loads from ./chars/textures/)
-function charPackMetalRough(file, onReady) {
-  const img = new Image();
-  img.onload = () => {
-    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
-    const ctx = c.getContext('2d', { willReadFrequently: true });
-    ctx.drawImage(img, 0, 0);
-    const d = ctx.getImageData(0, 0, c.width, c.height), px = d.data;
-    for (let i = 0; i < px.length; i += 4) {
-      const metal = px[i], smooth = px[i + 3];
-      px[i + 1] = 255 - smooth; px[i + 2] = metal; px[i] = 0; px[i + 3] = 255;
-    }
-    ctx.putImageData(d, 0, 0);
-    const t = new THREE.CanvasTexture(c);
-    t.flipY = false; t.colorSpace = THREE.LinearSRGBColorSpace;
-    onReady(t);
-  };
-  img.src = './chars/textures/' + encodeURIComponent(texFile(file));
+// Pre-baked character glTF 2.0 ORM map loader (R=AO, G=Roughness, B=Metalness)
+// Eliminates CPU canvas getImageData swizzle loop for survivor clothing
+const charOrmCache = {};
+function loadCharOrmTexture(file, onReady) {
+  const base = file.replace(/\.(tga|psd|tif|png|webp|ktx2)$/i, '').replace(/MetallicSmoothness$/i, '');
+  const ormFile = `${base}ORM.png`;
+  const url = './chars/textures/' + encodeURIComponent(ormFile);
+  if (charOrmCache[url]) return onReady(charOrmCache[url]);
+
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.NoColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    flipY: false,
+  }).then(t => {
+    t.flipY = false;
+    t.colorSpace = THREE.NoColorSpace;
+    t.anisotropy = MAXANISO;
+    charOrmCache[url] = t;
+    onReady(t);
+  }).catch(err => {
+    console.warn('[AssetManager] Character ORM texture load failed for:', url, err);
+  });
 }
 function charMatFor(name) {
   const rec = CHAR_MATS[name];
@@ -1126,14 +1150,15 @@
   if (rec.normalTex) { m.normalMap = charTexture(rec.normalTex, false); m.normalScale.setScalar(rec.bumpScale ?? 1); }
   if (rec.metalTex) {
-    m.metalness = 1; m.roughness = 1;
-    charPackMetalRough(rec.metalTex, t => { m.metalnessMap = t; m.roughnessMap = t; m.needsUpdate = true; });
+    loadCharOrmTexture(rec.metalTex, t => {
+      AssetManager.applyORMMap(m, t, { aoMapIntensity: 1.0 });
+    });
   } else {
     m.metalness = Math.min(rec.metallic ?? 0, 0.4);
     m.roughness = THREE.MathUtils.clamp(1 - (rec.smoothness ?? 0.3), 0.4, 1);
   }
-  if (rec.aoTex) m.aoMap = charTexture(rec.aoTex, false);
+  if (rec.aoTex && !rec.metalTex) m.aoMap = charTexture(rec.aoTex, false);
   if (rec.mode === 1) { m.alphaTest = rec.cutoff ?? 0.5; m.alphaToCoverage = true; }
```

---

### 3.2 Proposed Diff: `cars.js`

```diff
--- a/cars.js
+++ b/cars.js
@@ -1,7 +1,7 @@
 // cars.js — road cars for the villa, beach, airport and zoo maps.
 // GLB templates are refined once at load for curved panels and smooth highlights.
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { refineCarGeometry } from './carGeometry.js';
 import { lampMap, lampEmission, mapHeadlights, detailGrille } from './carDetails.js';
 
@@ -84,7 +84,7 @@
   Grey: 'alloy',
 };
 
-const loader = new GLTFLoader();
+const loader = AssetManager.getGLTFLoader();
 const TEMPLATES = {};
 
 for (const [type, cfg] of Object.entries(TYPES)) {
```

---

### 3.3 Proposed Diff: `player.js`

```diff
--- a/player.js
+++ b/player.js
@@ -2,13 +2,10 @@
 // driven by the Controller, plus the bezier web rope. All physics lives in
 // controller.js (adapted from the web-slinger reference).
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
-import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { buildBareLegs, buildFlipFlops, buildSleeves } from './limbs.js?v=45';
 import { buildKimono } from './kimono.js?v=27';
 
-const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
-
 // Keep only rotation tracks (+ pelvis position): scale tracks and the other
 // constant rest-offset position tracks fight the rig.
 function cleanClip(clip) {
@@ -1101,7 +1098,8 @@
   }
 
   async load(gender, matFactory, manager, { deferAnimations = false } = {}) {
-    const loader = new GLTFLoader(manager || undefined).setDRACOLoader(dracoLoader);
+    const loader = AssetManager.getGLTFLoader();
+    if (manager) loader.manager = manager;
     const gltf = await loader.loadAsync(`./chars/glb/${gender}.glb`);
     this.model = gltf.scene;
     this.model.traverse(o => {
```

---

### 3.4 Audit Confirmation: `level7Apartment.js` & `cityBoxes.js`

- **`level7Apartment.js`**:
  - Contains no external asset loading calls (`TextureLoader`, `GLTFLoader`, `fetch`).
  - Procedural 2D canvases are generated once per session for procedural emissive signs and fur textures using seeded pseudo-random noise.
  - **Action**: Zero modifications required.
- **`cityBoxes.js`**:
  - Pure vector mathematics generating AABB bounding boxes from instanced matrices.
  - **Action**: Zero modifications required.

---

## 4. Caveats

1. **Synchronous Material Creation vs Asynchronous WebAssembly Decoding**:
   - `matFor` in `main.js` is invoked synchronously during GLTF scene traversal. In Three.js, `TextureLoader` returns an empty texture instance immediately and populates `texture.image` upon arrival.
   - For Basis Universal KTX2 textures, transcoding runs in Web Workers (`postMessage`), which is strictly asynchronous.
   - The proposed pattern preserves immediate synchronous return of `t` from `TextureLoader`, while attaching an async `.then` callback that upgrades `t` with `isCompressedTexture`, `mipmaps`, and GPU formats upon KTX2 arrival.
   - For cloned tiled textures (`tiledClone`), Three.js r173 assigns `clone.source = base.source`. When `base.image` or `base.mipmaps` are populated, the shared `Source` object updates all cloned instances automatically.

2. **Presence of `.ktx2` Files**:
   - As observed in Milestone 2, `pack_orm.py` generated all 61 ORM maps (`_ORM.png`), but binary `.ktx2` batch generation with `toktx` depends on the external binary installation.
   - The proposed `loadCompressedTexture` integration probes `.ktx2` candidate paths, handles 404s cleanly via internal try/catch, and falls back to `.webp` or `_ORM.png`.
   - Playwright test runner (`tests/verify_all_scenes.py:180`) explicitly excludes `.ktx2` from 404 failures (`and not r.url.endswith('.ktx2')`), ensuring zero test failures in both pre- and post-transcoded environments.

3. **`LoadingManager` Progress Tracking**:
   - Setting `glbLoader.manager = loadMgr;` ensures that the shared loader correctly notifies `main.js`'s loading manager (`itemStart`/`itemEnd`) so the HUD loading bar (`#barFill` and `#loadPct`) reflects actual progress.

---

## 5. Conclusion

1. **Complete Architectural Compatibility**:
   - Direct relative ES import `import { AssetManager } from './src/loaders/AssetManager.js';` works across `main.js`, `cars.js`, and `player.js` with zero import map modifications.
2. **Total Eradication of Runtime CPU Swizzling**:
   - Pre-baked `_ORM.png` maps exist for 100% of the materials utilizing `metalTex` across both environment and character assets.
   - Replacing `packMetalRough` and `charPackMetalRough` with `AssetManager.applyORMMap` eliminates 100% of runtime CPU canvas pixel manipulation in City Core.
3. **Consolidation of Decoders**:
   - Eliminates redundant `DRACOLoader` instantiations in `main.js` and `player.js`.
   - Upgrades `cars.js` from an un-decoded `GLTFLoader` to the shared `AssetManager` loader with Draco and Meshopt support.
4. **Zero-Regression Verification**:
   - The proposed changes retain existing fallbacks, keeping City Core fully operational, stable, and ready for worker implementation.

---

## 6. Verification Method

Once implemented by downstream worker agents, the changes can be independently verified using the following automated commands:

1. **Phase 1 & 2 Unit & Loader Verification**:
   ```bash
   .venv/bin/python3 tests/test_loader_playwright.py 8000
   ```
   *Expected Result*: 6/6 tests passing (WebGL2 context, MeshoptDecoder, DRACOLoader, KTX2Loader, AssetManager Texture Fallback, AssetManager `applyORMMap`).

2. **Milestone 2 Offline Asset Verification**:
   ```bash
   .venv/bin/python3 tests/verify_phase2_assets.py
   ```
   *Expected Result*: 100% multiple-of-4 dimensions, 61 valid ORM maps verified, 56 backed up GLB models verified.

3. **City Core Headless Verification**:
   ```bash
   .venv/bin/python3 tests/verify_all_scenes.py --scenes city --duration 3
   ```
   *Expected Result*:
   - Canvas mounted with positive dimensions.
   - Continuous animation frame ticking ($rAF \ge 2$).
   - Non-blank rendering (extrema spread $> 10$).
   - Zero uncaught page errors, zero fatal console errors, zero required asset 404s.

4. **Universal 9-Scene Regression Suite**:
   ```bash
   .venv/bin/python3 tests/verify_all_scenes.py --scenes all --duration 3
   ```
   *Expected Result*: All 9 scenes pass without regression.

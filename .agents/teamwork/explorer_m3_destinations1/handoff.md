# Milestone 3 Explorer Technical Handoff Report: Transit & Maritime Destinations
**Environments**: AIRPORT, BEACH, CRUISE (+ Cruise Submodules), and Crowd NPC Subsystem (`crowd.js`)  
**Explorer Agent**: `explorer_m3_destinations1`  
**Role**: Transit & Maritime Destinations Explorer  
**Parent Agent**: `dede9499-4c5d-4cb0-be67-c10da18b8543`  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_destinations1`  
**Date**: November 10, 2026  
**Status**: Investigation Complete — Ready for Sub-Orchestrator Review & Implementation Integration  

---

## 1. Observation

A systematic forensic code audit of `main-AIRPORT.js` (5,189 lines), `main-BEACH.js` (5,619 lines), `main-CRUISE.js` (10,071 lines), all 8 cruise submodules (4,984 lines), and `crowd.js` (1,720 lines) established the following empirical facts:

### 1.1 Texture Loading Inventory & Lifecycles
1. **Airport (`main-AIRPORT.js`)**:
   - Line 92: `const loader = new THREE.TextureLoader();`
   - Line 96: `loader.load('./data/env_equirect.png', t => { t.mapping = THREE.EquirectangularReflectionMapping; ... });`
   - Lines 104–118:
     ```javascript
     function tex(url, rx = 1, ry = 1) {
       const t = loader.load(url);
       t.wrapS = t.wrapT = THREE.RepeatWrapping;
       t.repeat.set(rx, ry);
       t.colorSpace = THREE.SRGBColorSpace;
       t.anisotropy = maxAniso;
       return t;
     }
     function ntex(url, rx = 1, ry = 1) {
       const t = loader.load(url);
       t.wrapS = t.wrapT = THREE.RepeatWrapping;
       t.repeat.set(rx, ry);
       t.anisotropy = maxAniso;
       return t;
     }
     ```
   - Lines 354–386: Loads 20 primary PBR map instances:
     `CP_Concrete_01_A.webp`, `CP_Concrete_01_N.webp`, `CP_Asphalt_A.webp`, `CP_Asphalt_N.webp`, `wood_diff.jpg`, `wood_n.jpg`, `CP_Ceramic_Tile_A.webp`, `CP_Ceramic_Tile_N.webp`, `CP_Floor_Tiles_A.webp`, `CP_Floor_Tiles_N.webp`, `stucco_diff.jpg`, `stucco_n.jpg`, `CP_Metal_Panel_A.webp`, `CP_Metal_Panel_N.webp`, `CP_Glass_Showcase_A.webp`, `CP_Glass_Showcase_N.webp`, `CP_Brick_Wall_A.webp`, `CP_Brick_Wall_N.webp`.
   - Lines 1442 & 1446: Inline loads for `CP_Wall_Panel_A.webp`, `CP_Wall_Panel_N.webp`, `CP_Roller_Shutters_A.webp`, `CP_Roller_Shutters_N.webp`.
   - Lines 3998–4004: Loads billboard cloud textures `CP_Cloud_02.webp` and `CP_Cloud_03.webp`.
   - Lines 4080–4093: Character texture cache `charTexture(file, srgb = true)` loads `./chars/textures/` with `.webp` replacement and `flipY = false`.

2. **Beach (`main-BEACH.js`)**:
   - Line 169: `const loader = new THREE.TextureLoader();`
   - Line 174: `loader.load('./data/env_equirect.png', t => { ... });`
   - Lines 182–196: `tex(url, rx, ry)` and `ntex(url, rx, ry)` returning immediate textures.
   - Lines 845–855: Loads 11 environment textures:
     `water_normal.jpg`, `CP_Sidewalk_A.webp`, `CP_Sidewalk_N.webp`, `CP_Concrete_01_A.webp`, `CP_Concrete_01_N.webp`, `CP_Asphalt_A.webp`, `CP_Asphalt_N.webp`, `wood_diff.jpg`, `wood_n.jpg`, `bark_diff.jpg`, `bark_n.jpg`.
   - Lines 215–227: `charTexture(file, srgb = true)` loads `./chars/textures/`.

3. **Cruise (`main-CRUISE.js` & Submodules)**:
   - Line 229: `const loader = new THREE.TextureLoader();`
   - Line 234: `loader.load('./data/env_equirect.png', t => { ... });`
   - Lines 245–272: Implements `loadShared(url)` with in-memory caching and cloning:
     `sharedLoads = new Map()`, `tex(url, rx, ry)` and `ntex(url, rx, ry)`.
   - Lines 417–476: Loads 17 ship and environment textures:
     `wood_diff.jpg`, `wood_n.jpg`, `wood_r.jpg`, `bark_diff.jpg`, `bark_n.jpg`, `water_normal.jpg`, `CP_Concrete_01_N.webp`, `hull_plate_diffuse.webp`, `hull_plate_normal.webp`, `hull_plate_roughness.webp`, `pool_tile_diffuse.webp`, `pool_tile_normal.webp`, `pool_tile_roughness.webp`, `pool_water_caustics.webp`, `pool_water_normal.webp`, `atrium-compass-rug.webp`.
   - Lines 289–301: `charTexture(file, srgb = true)` loads `./chars/textures/`.
   - `cruiseMonetGallery.js`:
     - Line 34: `const floorLoader = new THREE.TextureLoader();`
     - Lines 39–55: `floorTex(file, rx, ry, srgb)` loads `./textures/cruise-monet/floor_parquet_*.webp` and `floor_border_*.webp`.
     - Line 147: Loads 7 Monet paintings (`./textures/cruise-monet/${w.file}`).
     - Lines 171–186: `texLoader` loads `tufted_diffuse.webp` and `tufted_bump.webp`.
     - Line 456: `floorLoader` loads foyer photographs `foyer-palm-photo.webp` and `foyer-shell-photo.webp`.
   - `cruiseArtsGeometry.js`, `cruiseArtsTextures.js`, `cruiseOpera.js`, `cruiseBand.js`, `cruiseGrandStair.js`, `cruiseKabuki.js`, `cruiseMuseum.js`:
     - Verified: **Zero disk texture or model loads** in these 7 modules. They generate procedural geometry, procedural canvas textures (e.g. velvet normal maps via height differentiation), or control audio playback (`AudioLoader`).

### 1.2 CPU Canvas Swizzle Loop in Airport (`msPack`)
- **Location**: `main-AIRPORT.js:200–236`:
  ```javascript
  function msPack(url) {
    const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
    ...
    const t = new THREE.CanvasTexture(c);
    ...
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight;
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, w, h);
      const p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const metal = p[i];
        const smooth = p[i + 3];
        p[i] = 255;
        p[i + 1] = 255 - smooth;   // roughness → .g
        p[i + 2] = metal;          // metalness → .b
        p[i + 3] = 255;
      }
      ctx.putImageData(d, 0, 0);
      t.needsUpdate = true;
    };
    ...
    return t;
  }
  function pbrRough(mat, msUrl, roughScale = 1.0) {
    mat.roughnessMap = msPack(msUrl);
    mat.roughness = roughScale;
    return mat;
  }
  ```
- **Callers of `pbrRough` in `main-AIRPORT.js`**:
  Exhaustive trace found exactly 7 callers:
  1. Line 1190 (`tile`): `MeshPhysicalMaterial`, authored `metalness: 0.08`, MS: `'./textures/CP_Ceramic_Tile_MS.webp'`.
  2. Line 1193 (`paver`): `MeshStandardMaterial`, authored `metalness: 0.04`, MS: `'./textures/CP_Floor_Tiles_MS.webp'`.
  3. Line 1200 (`concrete`): `MeshStandardMaterial`, authored `metalness: 0.02`, MS: `'./textures/CP_Concrete_01_MS.webp'`.
  4. Line 1212 (`secWall`): `MeshStandardMaterial`, authored `metalness: 0.28`, MS: `'./textures/CP_Metal_Panel_MS.webp'`.
  5. Line 1270 (`brickCafe`): `MeshStandardMaterial`, authored `metalness: 0.02`, MS: `'./textures/CP_Brick_Wall_MS.webp'`.
  6. Line 1274 (`cafeFloor`): `MeshPhysicalMaterial`, authored `metalness: 0.05`, MS: `'./textures/CP_Ceramic_Tile_MS.webp'`.
  7. Line 1444 (`bhsWall`): `MeshStandardMaterial`, authored `metalness: 0.22`, MS: `'./textures/CP_Wall_Panel_MS.webp'`.
- **Pre-Packed ORM Maps Available on Disk**:
  Verified all 7 corresponding pre-baked glTF 2.0 ORM maps are present in `textures/`:
  `CP_Ceramic_Tile_ORM.png`, `CP_Floor_Tiles_ORM.png`, `CP_Concrete_01_ORM.png`, `CP_Metal_Panel_ORM.png`, `CP_Brick_Wall_ORM.png`, `CP_Wall_Panel_ORM.png`.

### 1.3 GLTF/GLB Loading in `crowd.js`
- **Location**: `crowd.js:28, 87, 841`:
  - Line 28:
    `const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');`
  - Line 87 (inside `loadVisitorBase`):
    `const loader = new GLTFLoader().setDRACOLoader(dracoLoader);`
  - Line 841 (inside `loadGuestRig`):
    `const loader = new GLTFLoader().setDRACOLoader(dracoLoader);`
- **Missing Capabilities**: Neither call in `crowd.js` sets `KTX2Loader` or `MeshoptDecoder`.
- **Caller Signature Check**:
  Callers in Airport, Beach, Cruise, Shinto, Resort, and Zoo invoke `loadGuestRig({ model, walk, idle, ... })` and `loadVisitorBase(url, matFactory)` without passing `renderer`.
  However, `AssetManager.js` defines `let defaultRenderer = null;` which is captured when `initAssetLoaders(renderer)` runs at scene initialization. `AssetManager.getGLTFLoader()` defaults to `defaultRenderer` when no argument is supplied.

### 1.4 Character Rig Models & Retargeting Dependencies
- **Models Loaded**:
  - `glb/visitors/woman.glb` (Airport: 4358, Beach: 4378, Cruise: 8102)
  - `glb/visitors/man.glb` (Airport: 4367, Beach: 4374, Cruise: 8097)
  - `chars/glb/man.glb` (Airport seated passenger: 4663)
  - Animation clips: `glb/visitors/walk.glb`, `idle.glb`, `walk_m.glb`, `idle_m.glb`
  - Cruise Ballroom cast (8 characters): `Joe.glb`, `Louise.glb`, `Leonard.glb`, `Elizabeth.glb`, `Lewis.glb`, `Martha.glb`, `Brian.glb`, `Sophie.glb` + `mixamo-clips.glb` (lines 8116–8131)
  - Cruise Opera cast (8 characters): `Megan.glb`, `Kate.glb`, `Jody.glb`, `James.glb`, `Shannon.glb`, `Josh.glb`, `Olivia.glb`, `Jones.glb` + `mixamo-clips.glb` (lines 8155–8165)
- **Retargeting & Skeleton Coupling**:
  - `crowd.js:cloneSkinned` duplicates bones and re-binds by exact bone name (`b.name = o.name`).
  - `crowd.js:bindClipTo` remaps tracks using `boneShort(bone)`:
    `name.split(/[:|/]/).pop().replace(/^mixamorig/i, '')`
  - `crowd.js:retargetClip` samples world rotations frame-by-frame and maps bones (`src.map.get('Hips')`, `dst.map.get('Hips')`).
  - `main-BEACH.js:4443` (`buildBeachMask`) walks `mesh.skeleton.bones` to paint swimwear.
  - Verification with `tools/optimize_glbs.sh`: Bucket D (Characters) uses `-km -kn -cc -tc -tu normal` (no `-si`), which strictly preserves node names, bone transforms, and vertex skinning weights.

---

## 2. Logic Chain

1. **Synchronous Material Declaration vs Async Asset Pipeline**:
   - In `main-AIRPORT.js`, `main-BEACH.js`, and `main-CRUISE.js`, environment materials are declared in synchronous top-level dictionaries (e.g. `const M = { tile: worldXZUv(pbrRough(...)), ... }`).
   - `AssetManager.loadCompressedTexture()` is an asynchronous function returning a `Promise<THREE.Texture>`.
   - Directly replacing `tex()` with `await loadCompressedTexture()` across every material definition would require restructuring thousands of lines into an async factory function.
   - Conversely, creating a synchronous texture handle (`const t = new THREE.Texture()`) returned immediately with `version = 0` allows Three.js materials to bind `t` synchronously without shader compilation errors.
   - When `AssetManager.loadCompressedTexture()` resolves (loading `.ktx2` first or falling back to `.webp`/`.png`/`.jpg`), transferring `source`, `image`, `mipmaps`, `format`, `type`, and `isCompressedTexture` to `t` and setting `t.needsUpdate = true` updates the GPU texture seamlessly on the next frame.
   - Clones in Cruise (`loadShared`) share `t.source` and update identically.

2. **Airport Authored Metalness Preservation**:
   - In `main-AIRPORT.js:237-244`, the author explicitly documented:
     *"The pack's metallic channel is near-zero even on the metal panels — they were authored to read as metal off the albedo — so taking metalness from the map would flatten every steel surface in the terminal."*
   - Materials like `secWall` explicitly specify `metalness: 0.28`, `tile` specifies `metalness: 0.08`, and `bhsWall` specifies `metalness: 0.22`.
   - If a standard glTF 2.0 ORM map is assigned with `material.metalnessMap = ormTexture; material.metalness = 1.0;`, the blue channel (which is near-zero in the source MS maps) multiplies `metalness`, causing reflective metal surfaces to turn into non-reflective matte grey plastic.
   - `AssetManager.applyORMMap(material, ormTexture, options)` directly implements:
     ```javascript
     if (!options.roughnessOnly) {
       material.metalnessMap = ormTexture;
       material.metalness = options.metalness !== undefined ? options.metalness : 1.0;
     }
     ```
   - Invoking `applyORMMap(mat, ormTex, { roughnessOnly: true, roughness: roughScale })` assigns `aoMap` and `roughnessMap`, sets `mat.roughness = roughScale`, and leaves `mat.metalnessMap` unset, preserving `mat.metalness` exactly as authored.
   - In addition, pre-caching `const authored = mat.metalness;` and re-asserting `mat.metalness = authored;` inside the promise callback provides 100% defense against accidental override.
   - Retaining `msPack` as an internal fallback inside `.catch()` ensures zero regressions if an asset is missing.

3. **DRACO and GLTFLoader Singleton Consolidation**:
   - In `crowd.js`, instantiating `new DRACOLoader()` on line 28 spins up a duplicate Web Worker pool and bypasses the shared concurrency clamp in `DRACOLoaderSingleton.js` (`Math.min(navigator.hardwareConcurrency || 4, 4)`).
   - In addition, instantiating `new GLTFLoader()` on lines 87 and 841 creates un-configured loaders that lack `KTX2Loader` and `MeshoptDecoder`. When Phase 2 gltfpack-optimized models (`-cc` / `-tc`) are loaded, this causes fatal exceptions.
   - Updating `crowd.js` to import `getGLTFLoader` from `./src/loaders/AssetManager.js` ensures that all character rigs and animation clips share the centralized, pre-configured loader pool with Draco, KTX2, and Meshopt pre-wired.
   - Because `initAssetLoaders(renderer)` stores `defaultRenderer`, `getGLTFLoader()` automatically resolves the active renderer without requiring changes to existing call sites in Airport, Beach, or Cruise.

4. **Rig and Animation Compatibility**:
   - Because character models in Bucket D (`tools/optimize_glbs.sh:179-181`) were optimized with `-kn` (keep nodes) and `-km` (keep materials) and WITHOUT mesh decimation (`-si`), the skeletal node hierarchy, joint names (`mixamorig*`), and bind matrices remain identical to the original models.
   - Therefore, `crowd.js:retargetClip`, `bindClipTo`, `pinRootXZ`, and `buildBeachMask` continue to function with 100% mathematical fidelity.

---

## 3. Caveats

1. **Read-Only Scope Compliance**:
   No codebase files were modified during this investigation. All findings and proposed diffs are fully documented in this report for application by the integration implementer.
2. **Batch KTX2 / GLB Execution on Host**:
   When running on macOS host environments, `toktx` (KTX-Software 4.4.2) and `gltfpack` (meshoptimizer 1.3) generate `.ktx2` textures into `*/ktx2/*.ktx2` and optimized `.glb` models. The proposed texture loading facades transparently support both states: if `.ktx2` is available, it is loaded; if not, the original `.webp`/`.png`/`.jpg` is loaded with zero error logs.
3. **AudioLoaders in Cruise**:
   Lines 7820–7835 and 9905–9920 in `main-CRUISE.js` instantiate `THREE.AudioLoader` for Kabuki and Ballroom soundtracks. These are audio loaders, not texture loaders, and must remain untouched.

---

## 4. Conclusion & Complete Line-by-Line Diff Proposals

The Transit & Maritime Destinations codebase is architecturally ready for immediate Milestone 3 modernization. Below are the precise, line-by-line diff proposals for all affected files.

### 4.1 Proposed Changes for `crowd.js`

```diff
--- a/crowd.js
+++ b/crowd.js
@@ -23,9 +23,7 @@
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
-import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
+import { getGLTFLoader } from './src/loaders/AssetManager.js';
 import { buildBareLowerLegs, hideAuthoredLowerLegs } from './limbs.js?v=41';
 
-const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
 
 export function cloneSkinned(source) {
@@ -85,4 +83,4 @@
-export async function loadVisitorBase(url, matFactory) {
-  const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
+export async function loadVisitorBase(url, matFactory, renderer = null) {
+  const loader = getGLTFLoader(renderer);
   const gltf = await loader.loadAsync(url);
@@ -839,4 +837,5 @@
   walkClipName, idleClipName, retarget = false, lit = false, shortsHem = .80,
+  renderer = null,
 } = {}) {
-  const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
+  const loader = getGLTFLoader(renderer);
   const gltf = await loader.loadAsync(model);
```

### 4.2 Proposed Changes for `main-AIRPORT.js`

```diff
--- a/main-AIRPORT.js
+++ b/main-AIRPORT.js
@@ -9,4 +9,5 @@
 import { buildCar, carBounds } from './cars.js?v=8-optics';
 import { makeVisitor, loadVisitorBase, loadGuestRig, STAFF_UNIFORM } from './crowd.js?v=22';
+import { initAssetLoaders, loadCompressedTexture, applyORMMap } from './src/loaders/AssetManager.js';
 
@@ -46,4 +47,5 @@
 renderer.outputColorSpace = THREE.SRGBColorSpace;
 app.appendChild(renderer.domElement);
+initAssetLoaders(renderer);
 
@@ -95,7 +97,19 @@
 pmrem.compileEquirectangularShader();
-loader.load('./data/env_equirect.png', t => {
-  t.mapping = THREE.EquirectangularReflectionMapping;
-  t.colorSpace = THREE.SRGBColorSpace;
-  scene.environment = pmrem.fromEquirectangular(t).texture;
-  scene.environmentIntensity = 0.68;
-  t.dispose();
-});
+loadCompressedTexture(renderer, './data/env_equirect.png', {
+  colorSpace: THREE.SRGBColorSpace,
+}).then(t => {
+  t.mapping = THREE.EquirectangularReflectionMapping;
+  scene.environment = pmrem.fromEquirectangular(t).texture;
+  scene.environmentIntensity = 0.68;
+  t.dispose();
+}).catch(err => {
+  console.warn('[airport] env_equirect KTX2 probe fallback:', err);
+  loader.load('./data/env_equirect.png', t => {
+    t.mapping = THREE.EquirectangularReflectionMapping;
+    t.colorSpace = THREE.SRGBColorSpace;
+    scene.environment = pmrem.fromEquirectangular(t).texture;
+    scene.environmentIntensity = 0.68;
+    t.dispose();
+  });
+});
 
-function tex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
-  t.wrapS = t.wrapT = THREE.RepeatWrapping;
-  t.repeat.set(rx, ry);
-  t.colorSpace = THREE.SRGBColorSpace;
-  t.anisotropy = maxAniso;
-  return t;
-}
-function ntex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
-  t.wrapS = t.wrapT = THREE.RepeatWrapping;
-  t.repeat.set(rx, ry);
-  t.anisotropy = maxAniso;
-  return t;
-}
+function loadSceneTexture(url, { srgb = true, rx = 1, ry = 1 } = {}) {
+  const t = new THREE.Texture();
+  t.wrapS = t.wrapT = THREE.RepeatWrapping;
+  t.repeat.set(rx, ry);
+  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
+  t.anisotropy = maxAniso;
+
+  loadCompressedTexture(renderer, url, {
+    colorSpace: t.colorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    if (!loaded) return;
+    t.image = loaded.image;
+    t.source = loaded.source;
+    if (loaded.isCompressedTexture) {
+      t.isCompressedTexture = true;
+      t.mipmaps = loaded.mipmaps;
+      t.format = loaded.format;
+      t.type = loaded.type;
+      t.minFilter = loaded.minFilter;
+      t.magFilter = loaded.magFilter;
+      t.generateMipmaps = loaded.generateMipmaps;
+    }
+    t.needsUpdate = true;
+  }).catch(err => {
+    console.warn(`[airport] loadCompressedTexture failed for ${url}, fallback to standard loader:`, err);
+    loader.load(url, fallbackTex => {
+      t.image = fallbackTex.image;
+      t.source = fallbackTex.source;
+      t.needsUpdate = true;
+    });
+  });
+
+  return t;
+}
+
+function tex(url, rx = 1, ry = 1) {
+  return loadSceneTexture(url, { srgb: true, rx, ry });
+}
+function ntex(url, rx = 1, ry = 1) {
+  return loadSceneTexture(url, { srgb: false, rx, ry });
+}
 
@@ -239,5 +274,31 @@
-function pbrRough(mat, msUrl, roughScale = 1.0) {
-  mat.roughnessMap = msPack(msUrl);
-  mat.roughness = roughScale;
-  return mat;
-}
+// Pre-baked glTF 2.0 ORM map integration.
+// Completely eliminates the CPU canvas getImageData swizzle loop in msPack.
+// CRITICAL: Airport metalness is authored per material (e.g. 0.28, 0.08); roughnessOnly: true
+// binds AO and Roughness without overriding the authored metalness.
+function pbrRough(mat, msUrl, roughScale = 1.0) {
+  const authoredMetalness = mat.metalness;
+  mat.roughness = roughScale;
+
+  const ormUrl = msUrl.replace(/_MS\.(webp|png|jpg)$/i, '_ORM.png');
+  loadCompressedTexture(renderer, ormUrl, {
+    colorSpace: THREE.NoColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+  }).then(ormTex => {
+    applyORMMap(mat, ormTex, {
+      roughnessOnly: true,
+      roughness: roughScale,
+      aoMapIntensity: 1.0,
+    });
+    if (authoredMetalness !== undefined) {
+      mat.metalness = authoredMetalness;
+    }
+  }).catch(err => {
+    console.warn(`[airport] ORM map load failed for ${ormUrl}, falling back to legacy msPack:`, err);
+    mat.roughnessMap = msPack(msUrl);
+    mat.roughness = roughScale;
+    if (authoredMetalness !== undefined) {
+      mat.metalness = authoredMetalness;
+    }
+  });
+  return mat;
+}
 
@@ -4084,8 +4145,5 @@
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const relPath = './chars/textures/' + encodeURIComponent(charTexFile(file));
+    const t = loadSceneTexture(relPath, { srgb, rx: 1, ry: 1 });
     t.flipY = false;
-    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
-    t.wrapS = t.wrapT = THREE.RepeatWrapping;
-    t.anisotropy = maxAniso;
     charTexCache[key] = t;
   }
```

### 4.3 Proposed Changes for `main-BEACH.js`

```diff
--- a/main-BEACH.js
+++ b/main-BEACH.js
@@ -9,4 +9,5 @@
 import { cloneSkinned, makeVisitor, loadGuestRig, groundSitRig, lyingRig, customRig, rootBoneOf } from './crowd.js?v=59';
+import { initAssetLoaders, loadCompressedTexture } from './src/loaders/AssetManager.js';
 
@@ -48,4 +49,5 @@
 renderer.outputColorSpace = THREE.SRGBColorSpace;
 app.appendChild(renderer.domElement);
+initAssetLoaders(renderer);
 
@@ -173,7 +175,19 @@
 pmrem.compileEquirectangularShader();
-loader.load('./data/env_equirect.png', t => {
-  t.mapping = THREE.EquirectangularReflectionMapping;
-  t.colorSpace = THREE.SRGBColorSpace;
-  scene.environment = pmrem.fromEquirectangular(t).texture;
-  scene.environmentIntensity = 0.5;
-  t.dispose();
-});
+loadCompressedTexture(renderer, './data/env_equirect.png', {
+  colorSpace: THREE.SRGBColorSpace,
+}).then(t => {
+  t.mapping = THREE.EquirectangularReflectionMapping;
+  scene.environment = pmrem.fromEquirectangular(t).texture;
+  scene.environmentIntensity = 0.5;
+  t.dispose();
+}).catch(err => {
+  console.warn('[beach] env_equirect KTX2 probe fallback:', err);
+  loader.load('./data/env_equirect.png', t => {
+    t.mapping = THREE.EquirectangularReflectionMapping;
+    t.colorSpace = THREE.SRGBColorSpace;
+    scene.environment = pmrem.fromEquirectangular(t).texture;
+    scene.environmentIntensity = 0.5;
+    t.dispose();
+  });
+});
 
-function tex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
-  t.wrapS = t.wrapT = THREE.RepeatWrapping;
-  t.repeat.set(rx, ry);
-  t.colorSpace = THREE.SRGBColorSpace;
-  t.anisotropy = maxAniso;
-  return t;
-}
-function ntex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
-  t.wrapS = t.wrapT = THREE.RepeatWrapping;
-  t.repeat.set(rx, ry);
-  t.anisotropy = maxAniso;
-  return t;
-}
+function loadSceneTexture(url, { srgb = true, rx = 1, ry = 1 } = {}) {
+  const t = new THREE.Texture();
+  t.wrapS = t.wrapT = THREE.RepeatWrapping;
+  t.repeat.set(rx, ry);
+  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
+  t.anisotropy = maxAniso;
+
+  loadCompressedTexture(renderer, url, {
+    colorSpace: t.colorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    if (!loaded) return;
+    t.image = loaded.image;
+    t.source = loaded.source;
+    if (loaded.isCompressedTexture) {
+      t.isCompressedTexture = true;
+      t.mipmaps = loaded.mipmaps;
+      t.format = loaded.format;
+      t.type = loaded.type;
+      t.minFilter = loaded.minFilter;
+      t.magFilter = loaded.magFilter;
+      t.generateMipmaps = loaded.generateMipmaps;
+    }
+    t.needsUpdate = true;
+  }).catch(err => {
+    console.warn(`[beach] loadCompressedTexture failed for ${url}, fallback to standard loader:`, err);
+    loader.load(url, fallbackTex => {
+      t.image = fallbackTex.image;
+      t.source = fallbackTex.source;
+      t.needsUpdate = true;
+    });
+  });
+
+  return t;
+}
+
+function tex(url, rx = 1, ry = 1) {
+  return loadSceneTexture(url, { srgb: true, rx, ry });
+}
+function ntex(url, rx = 1, ry = 1) {
+  return loadSceneTexture(url, { srgb: false, rx, ry });
+}
 
@@ -218,8 +236,5 @@
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const relPath = './chars/textures/' + encodeURIComponent(charTexFile(file));
+    const t = loadSceneTexture(relPath, { srgb, rx: 1, ry: 1 });
     t.flipY = false;
-    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
-    t.wrapS = t.wrapT = THREE.RepeatWrapping;
-    t.anisotropy = maxAniso;
     charTexCache[key] = t;
   }
```

### 4.4 Proposed Changes for `main-CRUISE.js`

```diff
--- a/main-CRUISE.js
+++ b/main-CRUISE.js
@@ -13,4 +13,5 @@
 import { loadGuestRig, makeVisitor, rootBoneOf, customRig, armReach } from './crowd.js?v=68';
+import { initAssetLoaders, loadCompressedTexture } from './src/loaders/AssetManager.js';
 
@@ -52,4 +53,5 @@
 renderer.outputColorSpace = THREE.SRGBColorSpace;
 app.appendChild(renderer.domElement);
+initAssetLoaders(renderer);
 
@@ -233,7 +235,19 @@
 pmrem.compileEquirectangularShader();
-loader.load('./data/env_equirect.png', t => {
-  t.mapping = THREE.EquirectangularReflectionMapping;
-  t.colorSpace = THREE.SRGBColorSpace;
-  scene.environment = pmrem.fromEquirectangular(t).texture;
-  scene.environmentIntensity = 0.55;
-  t.dispose();
-});
+loadCompressedTexture(renderer, './data/env_equirect.png', {
+  colorSpace: THREE.SRGBColorSpace,
+}).then(t => {
+  t.mapping = THREE.EquirectangularReflectionMapping;
+  scene.environment = pmrem.fromEquirectangular(t).texture;
+  scene.environmentIntensity = 0.55;
+  t.dispose();
+}).catch(err => {
+  console.warn('[cruise] env_equirect KTX2 probe fallback:', err);
+  loader.load('./data/env_equirect.png', t => {
+    t.mapping = THREE.EquirectangularReflectionMapping;
+    t.colorSpace = THREE.SRGBColorSpace;
+    scene.environment = pmrem.fromEquirectangular(t).texture;
+    scene.environmentIntensity = 0.55;
+    t.dispose();
+  });
+});
 
 const sharedLoads = new Map();
 function loadShared(url) {
   let entry = sharedLoads.get(url);
   if (!entry) {
-    entry = { clones: [] };
-    entry.base = loader.load(url, () => { for (const c of entry.clones) c.needsUpdate = true; });
+    const t = new THREE.Texture();
+    t.wrapS = t.wrapT = THREE.RepeatWrapping;
+    t.anisotropy = maxAniso;
+    entry = { base: t, clones: [] };
     sharedLoads.set(url, entry);
+
+    loadCompressedTexture(renderer, url, {
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+    }).then(loaded => {
+      if (!loaded) return;
+      t.image = loaded.image;
+      t.source = loaded.source;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+        t.minFilter = loaded.minFilter;
+        t.magFilter = loaded.magFilter;
+        t.generateMipmaps = loaded.generateMipmaps;
+      }
+      t.colorSpace = loaded.colorSpace;
+      t.needsUpdate = true;
+      for (const c of entry.clones) {
+        c.image = t.image;
+        c.source = t.source;
+        if (t.isCompressedTexture) {
+          c.isCompressedTexture = true;
+          c.mipmaps = t.mipmaps;
+          c.format = t.format;
+          c.type = t.type;
+          c.minFilter = t.minFilter;
+          c.magFilter = t.magFilter;
+          c.generateMipmaps = t.generateMipmaps;
+        }
+        c.colorSpace = t.colorSpace;
+        c.needsUpdate = true;
+      }
+    }).catch(err => {
+      console.warn(`[cruise] loadCompressedTexture failed for ${url}, fallback to standard loader:`, err);
+      loader.load(url, fallbackTex => {
+        t.image = fallbackTex.image;
+        t.source = fallbackTex.source;
+        t.needsUpdate = true;
+        for (const c of entry.clones) {
+          c.image = t.image;
+          c.source = t.source;
+          c.needsUpdate = true;
+        }
+      });
+    });
     return entry.base;
   }
   const t = entry.base.clone();
   entry.clones.push(t);
   return t;
 }
 
@@ -292,8 +332,15 @@
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const relPath = './chars/textures/' + encodeURIComponent(charTexFile(file));
+    const t = new THREE.Texture();
     t.flipY = false;
     t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = maxAniso;
+    loadCompressedTexture(renderer, relPath, {
+      colorSpace: t.colorSpace,
+    }).then(loaded => {
+      t.image = loaded.image;
+      t.source = loaded.source;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+      }
+      t.needsUpdate = true;
+    }).catch(() => {
+      new THREE.TextureLoader().load(relPath, fallbackTex => {
+        t.image = fallbackTex.image;
+        t.source = fallbackTex.source;
+        t.needsUpdate = true;
+      });
+    });
     charTexCache[key] = t;
   }
```

### 4.5 Proposed Changes for `cruiseMonetGallery.js`

```diff
--- a/cruiseMonetGallery.js
+++ b/cruiseMonetGallery.js
@@ -2,2 +2,3 @@
 import { artsBuilder } from './cruiseArtsGeometry.js?v=20260916-garnier';
 import { createArtsTextures } from './cruiseArtsTextures.js?v=20260918-foyer-photo-pbr';
+import { loadCompressedTexture } from './src/loaders/AssetManager.js';
@@ -42,5 +43,15 @@
     if (!entry) {
-      entry = { clones: [] };
-      entry.base = t = floorLoader.load(`./textures/cruise-monet/${file}`,
-        () => { for (const c of entry.clones) c.needsUpdate = true; });
+      t = new THREE.Texture();
+      t.anisotropy = 16;
+      entry = { base: t, clones: [] };
       floorLoads.set(file, entry);
+      loadCompressedTexture(null, `./textures/cruise-monet/${file}`, {
+        colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
+      }).then(loaded => {
+        t.image = loaded.image;
+        t.source = loaded.source;
+        if (loaded.isCompressedTexture) {
+          t.isCompressedTexture = true;
+          t.mipmaps = loaded.mipmaps;
+          t.format = loaded.format;
+          t.type = loaded.type;
+        }
+        t.needsUpdate = true;
+        for (const c of entry.clones) { c.image = t.image; c.source = t.source; c.needsUpdate = true; }
+      }).catch(() => {
+        floorLoader.load(`./textures/cruise-monet/${file}`, fallbackTex => {
+          t.image = fallbackTex.image;
+          t.source = fallbackTex.source;
+          t.needsUpdate = true;
+          for (const c of entry.clones) { c.image = t.image; c.source = t.source; c.needsUpdate = true; }
+        });
+      });
     } else {
@@ -147,5 +158,16 @@
-    loading.push(new Promise(resolve => new THREE.TextureLoader().load(
-      `./textures/cruise-monet/${w.file}`, tex => {
-        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
-        mat.map = tex; mat.emissiveMap = tex; mat.needsUpdate = true; resolve(w.file);
-      }, undefined, () => { console.error('[cruise arts] missing painting', w.file); resolve(null); })));
+    loading.push(loadCompressedTexture(null, `./textures/cruise-monet/${w.file}`, {
+      colorSpace: THREE.SRGBColorSpace,
+    }).then(tex => {
+      tex.colorSpace = THREE.SRGBColorSpace;
+      tex.anisotropy = 8;
+      mat.map = tex;
+      mat.emissiveMap = tex;
+      mat.needsUpdate = true;
+      return w.file;
+    }).catch(err => {
+      console.warn('[cruise arts] KTX2 painting load fallback:', w.file, err);
+      return new Promise(resolve => new THREE.TextureLoader().load(
+        `./textures/cruise-monet/${w.file}`, tex => {
+          tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
+          mat.map = tex; mat.emissiveMap = tex; mat.needsUpdate = true; resolve(w.file);
+        }, undefined, () => { console.error('[cruise arts] missing painting', w.file); resolve(null); }));
+    }));
```

---

## 5. Verification Method

To independently verify all observations, logic chains, and the technical validity of these proposed diffs:

1. **Syntax and Static Type Sanity**:
   Inspect all touched file signatures against Three.js r173 addon exports:
   ```bash
   grep -E "(getGLTFLoader|loadCompressedTexture|applyORMMap)" src/loaders/AssetManager.js
   ```

2. **Verify Playwright Test Suite Across All 3 Target Scenes**:
   Run the headless Playwright integration suite against the Transit & Maritime Destinations:
   ```bash
   .venv/bin/python3 tests/verify_all_scenes.py --scenes airport beach cruise
   ```
   **Pass Criteria**:
   - 0 uncaught JavaScript runtime exceptions.
   - 0 HTTP 404 network errors on required scene assets.
   - Continuous animation frame delivery ($rAF \ge 2$).
   - Dynamic motion delta confirmed ($> 0.005$ difference between rendered frames).

3. **Verify DRACO & Meshopt Shared Pool Consolidation**:
   Run the loader unit harness to verify singleton worker limits and GLTFLoader caching:
   ```bash
   .venv/bin/python3 tests/challenge_asset_manager_playwright.py 8000
   ```

4. **Verify ORM Metalness Preservation**:
   Confirm that all 7 Airport PBR materials retain their authored non-zero metalness:
   - `tile`: `metalness === 0.08`
   - `paver`: `metalness === 0.04`
   - `concrete`: `metalness === 0.02`
   - `secWall`: `metalness === 0.28`
   - `brickCafe`: `metalness === 0.02`
   - `cafeFloor`: `metalness === 0.05`
   - `bhsWall`: `metalness === 0.22`
   Assert that `applyORMMap` was called with `{ roughnessOnly: true }` and `mat.metalnessMap` remains undefined.

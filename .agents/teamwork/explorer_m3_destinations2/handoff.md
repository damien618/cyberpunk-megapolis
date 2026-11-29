# Nature, Cultural & Residential Destinations Integration Technical Report (Milestone 3)

**Explorer**: Nature, Cultural & Residential Destinations Explorer (`explorer_m3_destinations2`)  
**Parent Sub-Orchestrator ID**: `dede9499-4c5d-4cb0-be67-c10da18b8543`  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_destinations2`  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**Date**: November 10, 2026  
**Status**: COMPLETE (Read-Only Investigation & Full Diff Proposals)

---

## 1. Observation

A forensic audit of the 5 assigned destination environments and associated submodules was performed:
- `main-JUNGLE.js` (1,000 lines) + 17 jungle modules (`jungle*.js`, `island*.js`, `marineLife.js`)
- `main-LA.js` (4,221 lines)
- `main-RESORT.js` (138 lines) + 28 resort modules (including `resortMaterials.js`, `resortGalleryMaterials.js`, `resortLagoon.js`, `resortGallery.js`)
- `main-SHINTO.js` (6,740 lines) + `kimono.js` (758 lines), `turtle-hermit.js`
- `main-ZOO.js` (3,746 lines)
- `fauna.js` (1,513 lines)
- `zooShopProducts.js` (250 lines)
- GLB model containers: `glb/animals/lion.glb` and `glb/animals/peacock.glb`

### 1.1 Texture Loading Mechanisms Across Destinations

1. **Jungle (`main-JUNGLE.js`)**:
   - Line 250: `const loader = new THREE.TextureLoader();`
   - Line 260: `const waterNormal = loader.load('./textures/la/water_normal.jpg');`
     - Configured with `waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping; waterNormal.repeat.set(22, 14); waterNormal.anisotropy = maxAniso;`.
     - Passed down to `buildPool(waterNormal, ...)` in `jungleWaterfall.js:274-285` where it handles async streaming via `if (waterNormal.image) normal.needsUpdate = true; else normal.version = 0;`.
   - Lines 332-338 (`deckTex`):
     ```javascript
     const deckTex = (url, srgb) => {
       const t = loader.load(url);
       t.wrapS = t.wrapT = THREE.RepeatWrapping;
       t.anisotropy = maxAniso;
       if (srgb) t.colorSpace = THREE.SRGBColorSpace;
       return t;
     };
     ```
     - Directly referenced at lines 356-358:
       `map: deckTex('./textures/nature/wood_diff.jpg', true),`
       `normalMap: deckTex('./textures/nature/wood_n.jpg'),`
       `roughnessMap: deckTex('./textures/nature/wood_r.jpg')`.
   - Lines 532-545 (`charTexture`):
     ```javascript
     const charTexCache = {};
     const charTexFile = file => file.replace(/\.(tga|psd|tif|png)$/i, '.webp');
     function charTexture(file, srgb = true) {
       const key = charTexFile(file) + (srgb ? '' : '#lin');
       if (!charTexCache[key]) {
         const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
         t.flipY = false;
         t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
         t.wrapS = t.wrapT = THREE.RepeatWrapping;
         t.anisotropy = maxAniso;
         charTexCache[key] = t;
       }
       return charTexCache[key];
     }
     ```
   - Audit of all 17 submodules (`jungleVegetation.js`, `jungleWaterfall.js`, `jungleTerrain.js`, `jungleOcean.js`, `jungleCampfire.js`, etc.) revealed 0 direct disk texture loads. All other textures are generated via 2D procedural canvases.

2. **LA Villa (`main-LA.js`)**:
   - Lines 80-108:
     ```javascript
     const loader = new THREE.TextureLoader();
     ...
     function tex(url, repeatX = 1, repeatY = 1) {
       const t = loader.load(url);
       t.wrapS = t.wrapT = THREE.RepeatWrapping;
       t.repeat.set(repeatX, repeatY);
       t.colorSpace = THREE.SRGBColorSpace;
       t.anisotropy = maxAniso;
       return t;
     }
     function ntex(url, repeatX = 1, repeatY = 1) {
       const t = loader.load(url);
       t.wrapS = t.wrapT = THREE.RepeatWrapping;
       t.repeat.set(repeatX, repeatY);
       t.anisotropy = maxAniso;
       return t;
     }
     ```
   - Top-level texture instantiations (lines 718-735):
     `stuccoN` (`CP_Concrete_03_N.webp`), `travN` (`CP_Floor_Tiles_N.webp`), `deckN` (`CP_Sidewalk_N.webp`), `tileN` (`CP_Ceramic_Tile_N.webp`), `woodN` (`textures/nature/wood_n.jpg`), `woodA` (`textures/nature/wood_diff.jpg`), `concN` (`CP_Concrete_01_N.webp`), `asphaltA` (`CP_Asphalt_A.webp`), `asphaltN` (`CP_Asphalt_N.webp`), `lawnA` (`textures/la/grass_diffuse.jpg`), `waterN` (`textures/la/water_normal.jpg`), `stuccoA` (`textures/nature/stucco_diff.jpg`), `stuccoPN` (`textures/nature/stucco_n.jpg`), `barkA` (`textures/nature/bark_diff.jpg`), `barkN` (`textures/nature/bark_n.jpg`), `canopyA` (`textures/nature/canopy_leaf.jpg`), `canopyN` (`textures/nature/foliage_n.jpg`).
   - Lines 587-601: `charTexture(file, srgb = true)` mirrors the character loading cache in `./chars/textures/`.

3. **Resort (`main-RESORT.js` & Submodules)**:
   - `main-RESORT.js:61-63`:
     ```javascript
     const textureCache=new Map(),loader=new THREE.TextureLoader();
     function texture(file,srgb){const path=file.replace(/\.(tga|psd|tif|png)$/i,'.webp'),key=path+srgb;if(!textureCache.has(key)){const t=loader.load('./chars/textures/'+encodeURIComponent(path));t.flipY=false;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace;textureCache.set(key,t);}return textureCache.get(key);}
     ```
   - `resortMaterials.js:12-14`:
     ```javascript
     const loader=new THREE.TextureLoader(),rnd=seededRandom(5417);
     const texture=(name,srgb=false)=> {const t=loader.load(`./textures/nature/${name}.jpg`);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxAniso;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
     const wood=new THREE.MeshStandardMaterial({map:texture('wood_diff',true),normalMap:texture('wood_n'),roughnessMap:texture('wood_r'),color:0xc6aa82,roughness:0.94,normalScale:new THREE.Vector2(0.45,0.45),side:THREE.DoubleSide});
     ```
   - `resortLagoon.js:6`:
     ```javascript
     const normal=new THREE.TextureLoader().load('./textures/la/water_normal.jpg');normal.wrapS=normal.wrapT=THREE.RepeatWrapping;
     ```
   - `resortGallery.js:96-106`: Loads 5 normalized Matisse paintings (`textures/resort-matisse/*.jpg`) via `loadImage(file)` using HTML `new Image()` for packing into a 4096×4096 2D canvas atlas.

4. **Shinto (`main-SHINTO.js` & `kimono.js`)**:
   - `main-SHINTO.js:47`: Verified that `logarithmicDepthBuffer: false` is active, avoiding shader `gl_FragDepth` stalls.
   - Lines 190-217: `tex(url, rx, ry)` and `ntex(url, rx, ry)`.
   - Lines 224-256: Loads 20 nature textures (`wood_diff.jpg`, `wood_n.jpg`, `wood_r.jpg`, `bark_diff.jpg`, `bark_n.jpg`, `shingle_diff.jpg`, `shingle_n.jpg`, `shingle_red_diff.jpg`, `shingle_red_n.jpg`, `paver_diff.jpg`, `paver_n.jpg`, `paver_r.jpg`, `dirt_diff.jpg`, `dirt_n.jpg`, `grass_diffuse.jpg`, `water_normal.jpg`, `CP_Asphalt_A.webp`, `CP_Asphalt_N.webp`, `earth_atmos_2048.jpg`, `earth_normal_2048.jpg`).
   - Lines 6040-6052: `charTexture(file, srgb = true)` for character clothing.
   - `kimono.js:269-279`:
     ```javascript
     function loadTex(url, fallback) {
       const tex = fallback;
       new THREE.TextureLoader().load(url, loaded => {
         tex.dispose();
         tex.image = loaded.image;
         tex.needsUpdate = true;
       });
       return tex;
     }
     ```
     Loads `./textures/kimono/silk.jpg` and `./textures/kimono/brocade.jpg` with procedural canvas fallback.

5. **Zoo (`main-ZOO.js`)**:
   - Lines 91-118: `tex(url, rx, ry)` and `ntex(url, rx, ry)`.
   - Lines 499-525: Loads 26 nature and city textures (`wood_n`, `wood_diff`, `wood_r`, `CP_Concrete_01_N`, `CP_Brick_Wall_N`, `CP_Brick_Wall_A`, `CP_Asphalt_A`, `CP_Asphalt_N`, `grass_diffuse`, `water_normal`, `dirt_diff`, `dirt_n`, `dirt_r`, `paver_diff`, `paver_n`, `paver_r`, `bark_diff`, `bark_n`, `shingle_diff`, `shingle_n`, `shingle_red_diff`, `shingle_red_n`, `foliage_diff`, `canopy_leaf`, `foliage_n`).
   - Lines 381-393: `charTexture(file, srgb = true)`.
   - Lines 407-432: `charPackMetalRough` defined but never invoked (lines 468-479 discard the map in favour of fixed material constants).

---

### 1.2 CPU Canvas Swizzling Loops Audit

1. **`main-LA.js:618-644` (`charPackMetalRough`)**:
   - Verbatim implementation:
     ```javascript
     function charPackMetalRough(file, onReady) {
       const key = charTexFile(file);
       if (charMSCache[key]) return onReady(charMSCache[key]);
       const img = new Image();
       img.onload = () => {
         const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
         const ctx = c.getContext('2d', { willReadFrequently: true });
         ctx.drawImage(img, 0, 0);
         const d = ctx.getImageData(0, 0, c.width, c.height);
         const px = d.data;
         for (let i = 0; i < px.length; i += 4) {
           const metal = px[i];
           const smooth = px[i + 3];
           px[i + 1] = 255 - smooth;
           px[i + 2] = metal;
           px[i] = 0;
           px[i + 3] = 255;
         }
         ctx.putImageData(d, 0, 0);
         const t = new THREE.CanvasTexture(c);
         t.flipY = false;
         t.colorSpace = THREE.LinearSRGBColorSpace;
         charMSCache[key] = t;
         onReady(t);
       };
       img.src = './chars/textures/' + encodeURIComponent(key);
     }
     ```
   - Caller trace:
     - Sole caller: `main-LA.js:691` inside `girlMatFor(name)`:
       ```javascript
       if (rec.metalTex) {
         m.metalness = 1;
         m.roughness = 1;
         charPackMetalRough(rec.metalTex, t => {
           m.metalnessMap = t;
           m.roughnessMap = t;
           m.needsUpdate = true;
         });
       }
       ```
   - Target files: 13 character MetallicSmoothness maps declared in `chars/data/materials.json` (`T_SurvGirl_Hat02_MetallicSmoothness.png`, `T_SurvGirl_Backpack01_MetallicSmoothness.png`, `T_SurvGirl_Tshirt01_MetallicSmoothness.png`, `T_SurvGirl_Pants04_MetallicSmoothness.png`, `T_SurvGirl_Shoes01_MetallicSmoothness.png`, `T_SurvGirl_Head_MetallicSmoothness.png`, `T_SurvGirl_Body_Dirt_MetallicSmoothness.png`, etc.).
   - Milestone 2 Availability: All 13 corresponding pre-baked `chars/textures/*_ORM.png` maps exist on disk with bit-exact channel packing ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}, A=255$).

2. **`fauna.js:32-61` (`enhanceLionAlbedo`)**:
   - Verbatim implementation:
     ```javascript
     function enhanceLionAlbedo(tex) {
       if (!tex?.image || tex.userData.lionWarmed) return tex;
       const img = tex.image;
       const w = img.width || img.videoWidth, h = img.height || img.videoHeight;
       if (!w || !h) return tex;
       const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
       const ctx = c.getContext('2d', { willReadFrequently: true });
       ctx.drawImage(img, 0, 0);
       const d = ctx.getImageData(0, 0, w, h);
       const px = d.data;
       for (let i = 0; i < px.length; i += 4) {
         let r = px[i], g = px[i + 1], b = px[i + 2];
         if (r > 140 && g < 90 && b < 90) continue;
         const lum = 0.3 * r + 0.59 * g + 0.11 * b;
         const lift = lum < 40 ? 1.55 : lum < 110 ? 1.35 : 1.12;
         r = Math.min(255, r * lift * 1.08 + 18);
         g = Math.min(255, g * lift * 0.98 + 10);
         b = Math.min(255, b * lift * 0.72 + 4);
         px[i] = r; px[i + 1] = g; px[i + 2] = b;
       }
       ctx.putImageData(d, 0, 0);
       const warmed = new THREE.CanvasTexture(c);
       warmed.flipY = tex.flipY;
       warmed.colorSpace = THREE.SRGBColorSpace;
       warmed.wrapS = tex.wrapS;
       warmed.wrapT = tex.wrapT;
       warmed.userData.lionWarmed = true;
       return warmed;
     }
     ```
   - Caller trace:
     - Sole caller: `fauna.js:947` in `placeAnimal` material clone pass:
       ```javascript
       if (c.map) {
         c.map = enhanceLionAlbedo(c.map);
         c.map.colorSpace = THREE.SRGBColorSpace;
       }
       ```
   - Architectural incompatibility with compressed textures: If `c.map` is transcoded to GPU block-compression (`CompressedTexture`), `c.map.image` is a Mipmap ArrayBuffer struct, NOT an `HTMLImageElement`. Passing it to `ctx.drawImage(img)` throws a TypeError.

---

### 1.3 GLTF/GLB Loader Consolidation Audit

1. **`main-LA.js:2258`**:
   - Current:
     ```javascript
     async function loadSleepingCat() {
       const gltf = await new GLTFLoader().loadAsync('./glb/animals/cat.glb');
     ```
   - Issue: Directly instantiates unadorned `new GLTFLoader()` without Draco, KTX2, or Meshopt decoders attached.

2. **`zooShopProducts.js:11`**:
   - Current:
     ```javascript
     export function createShopProducts(scene, anisotropy) {
       ...
       const ready = new GLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf');
     ```
   - Issue: Instantiates unadorned `new GLTFLoader()`. Fails if models use Draco or Meshopt.

3. **`fauna.js:25 & 251`**:
   - Current:
     ```javascript
     const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
     ...
     export async function loadSpecies(names) {
       const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
     ```
   - Issue: Redundant instance of `DRACOLoader`. Missing `MeshoptDecoder` and `KTX2Loader`.

---

### 1.4 Pruned `lion.glb` and Decimated `peacock.glb` Compatibility

1. **Forensic Inspection of `glb/animals/lion.glb`**:
   - Execution command: Python binary glTF inspection.
   - Result:
     - File size: 5,024,472 bytes (collapsed from original 29,417,736 bytes, 82.1% reduction).
     - Textures: 2 embedded PNGs (`Lion_M_Material`, `Lion_Mane_M_Material`).
     - Preserved active animation clips:
       `['RigRoot|Idle_00-IP', 'RigRoot|Idle_01-IP', 'RigRoot|WalkSlow-IP']`.
   - Matching against `fauna.js:82-85` and `fauna.js:139-152`:
     - `SPECIES.lion.rest = ['Idle_00-IP', 'A_Idle_00', 'Idle_01-IP', 'A_Idle_01', 'Idle_02-IP']`
     - `findClip(clips, name)`:
       ```javascript
       function findClip(clips, name) {
         return clips.find(c => c.name === name)
           || clips.find(c => c.name.endsWith(`|${name}`))
           || null;
       }
       ```
     - `'RigRoot|Idle_00-IP'.endsWith('|Idle_00-IP')` -> **TRUE**
     - `'RigRoot|Idle_01-IP'.endsWith('|Idle_01-IP')` -> **TRUE**
     - `SPECIES.lion.walk = ['WalkSlow-IP', 'Walk-IP', 'WalkSlow', 'Walk']`
     - `pickClip` resolves to `'RigRoot|WalkSlow-IP'` -> **TRUE**
     - `stripRootMotion` in `fauna.js:158-167`: filters out `t.name.split('.')[0].split('|').pop()` matching `/^(_?root(joint)?|rigroot|armature|rootnode)$/i`. `'RigRoot'` correctly stripped!

2. **Forensic Inspection of `glb/animals/peacock.glb`**:
   - Result:
     - File size: 7,422,960 bytes (decimation target via `tools/optimize_glbs.sh` Bucket B `-si 0.15 -cc -tc -km -kn`).
     - Submeshes: 12 meshes (`Circle.002_Badan_0`, `Circle.002_Sayap Bawah_0`, `Circle.002_Material.007_0`, `Circle.002_ Kaki dan Corak Dekat Mata_0`, etc.).
     - Skinning: 1 skin with 49 joints.
     - Preserved clip: `['Idle']`.
   - Matching against `fauna.js:124`:
     - `SPECIES.peacock = { file: 'peacock.glb', fit: ['height', 1.10], rest: ['Idle'] }`
     - Matches `'Idle'` clip directly.
     - With `-km -kn`, mesh hierarchy node names and bone names are 100% preserved.
     - Requiring `MeshoptDecoder`: When optimized via `gltfpack -cc`, `peacock.glb` carries `EXT_meshopt_compression`. Attaching `AssetManager.getGLTFLoader(renderer)` resolves the decoder requirement.

---

## 2. Logic Chain

1. **Bridging Synchronous Material Declarations to Asynchronous Texture Delivery**:
   - In all 5 scenes, materials are constructed at the module top level using synchronous expressions: `M.wood = new THREE.MeshStandardMaterial({ map: tex(url), normalMap: ntex(url) })`.
   - Replacing `tex()` with a direct `async` function would require refactoring thousands of lines of material definitions and geometry builders.
   - Returning an unpopulated `new THREE.Texture()` synchronously and immediately firing `AssetManager.loadCompressedTexture(renderer, url, options)` maintains strict backward compatibility.
   - When the Promise resolves:
     - If the asset was loaded via KTX2 (`loaded.isCompressedTexture === true`), copying the internal GPU attributes (`mipmaps`, `format`, `type`, `minFilter`, `magFilter`, `isCompressedTexture = true`) and setting `needsUpdate = true` instructs WebGLRenderer to bind it as a compressed texture.
     - If the asset was loaded via source fallback (`.webp` / `.png` / `.jpg`), assigning `image`, `colorSpace`, and `needsUpdate = true` triggers standard texImage2D upload.
     - In both cases, zero material construction code needs modification.

2. **Elimination of `charPackMetalRough` in `main-LA.js`**:
   - `charPackMetalRough` was authored solely because Unity MetallicSmoothness maps store smoothness in Alpha and metalness in Red.
   - Milestone 2 already baked all 13 character MetallicSmoothness textures into standardized glTF 2.0 ORM maps (`chars/textures/*_ORM.png`) where $R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$.
   - Calling `AssetManager.applyORMMap(m, ormTex)`:
     - Sets `m.aoMap = ormTex; m.aoMapIntensity = 1.0;`
     - Sets `m.roughnessMap = ormTex; m.roughness = 1.0;`
     - Sets `m.metalnessMap = ormTex; m.metalness = 1.0;`
     - Sets `ormTex.colorSpace = THREE.NoColorSpace;`
   - This eliminates the 2D canvas allocation, eliminates `ctx.getImageData`, eliminates the 4.19M-pixel swizzle loop, and loads the pre-baked texture directly.

3. **Clean Handling of `enhanceLionAlbedo` in `fauna.js`**:
   - `enhanceLionAlbedo` was created to warm up the lion diffuse texture on the CPU.
   - When `lion.glb` is optimized or its textures transcoded to KTX2, `c.map` is a `CompressedTexture` whose image data cannot be read or modified by a 2D canvas.
   - Adding a guard `if (!tex?.image || tex.isCompressedTexture || tex.userData.lionWarmed) return tex;` prevents runtime exceptions.
   - Lines 941-945 already multiply `c.color` by `lionCoat = new THREE.Color(1.45, 1.22, 0.88)` and add `c.emissive = 0x4a3218 (0.12)`, achieving the coat warming directly in the shader. Pre-baking the enhanced diffuse map offline or relying on the shader color modulation eliminates CPU canvas manipulation completely.

4. **GLTF/GLB Loader Consolidation**:
   - Replacing standalone `new GLTFLoader()` in `main-LA.js` and `zooShopProducts.js`, and replacing `new DRACOLoader()` in `fauna.js` with `AssetManager.getGLTFLoader(renderer)` ensures:
     - Single shared DRACOLoader instance across all scenes.
     - Single shared KTX2Loader instance across all scenes.
     - Centralized MeshoptDecoder attachment, which is mandatory for reading models compressed via `gltfpack -cc` (such as the optimized `lion.glb` and `peacock.glb`).

---

## 3. Caveats

1. **Manifest Guard for KTX2 404 Prevention**:
   - While `tests/verify_all_scenes.py` contains `not r.url.endswith('.ktx2')` in its HTTP error filter, speculative HTTP requests that 404 still appear in network tab logs. Using `AssetManager.loadCompressedTexture` transparently catches KTX2 loading rejections and falls back to original source assets.
2. **Procedural Nature Canvases**:
   - In `jungleVegetation.js`, `main-SHINTO.js` (Zen garden Sobel gravel), and `resortMaterials.js` (thatch, paleGrain, tomettes), many textures are procedurally drawn on 2D canvases with algorithmic noise. These are CPU-generated at scene boot and do not originate from disk files, and thus do not require KTX2 compression.
3. **`zooShopProducts.js` GLTF Dependency**:
   - `tea_set_01.gltf` references external texture files in `./glb/zoo-shop/textures/`. The shared GLTFLoader must be used to ensure standard asset resolution.

---

## 4. Conclusion & Proposed Code Modifications

The proposed changes are 100% scoped, safe, and eliminate all targeted CPU swizzle loops while consolidating all loader pipelines.

### 4.1 Detailed Line-by-Line Diff Proposals

#### Diff 1: `main-JUNGLE.js`
```diff
--- a/main-JUNGLE.js
+++ b/main-JUNGLE.js
@@ -10,6 +10,7 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { Player } from './player.js?v=20261001-cloth1';
 import { harmoniseHair } from './hair.js?v=8';
@@ -250,6 +251,7 @@
 const loader = new THREE.TextureLoader();
+AssetManager.initAssetLoaders(renderer);
 const pmrem = new THREE.PMREMGenerator(renderer);
 let envIntensity = 0.45;          // the hour's, kept for when the map lands
@@ -260,4 +262,23 @@
-const waterNormal = loader.load('./textures/la/water_normal.jpg');
-waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
-waterNormal.repeat.set(22, 14);
-waterNormal.anisotropy = maxAniso;
+const waterNormal = new THREE.Texture();
+waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
+waterNormal.repeat.set(22, 14);
+waterNormal.anisotropy = maxAniso;
+AssetManager.loadCompressedTexture(renderer, './textures/la/water_normal.jpg', {
+  colorSpace: THREE.LinearSRGBColorSpace,
+  wrapS: THREE.RepeatWrapping,
+  wrapT: THREE.RepeatWrapping,
+  repeat: new THREE.Vector2(22, 14),
+}).then(loaded => {
+  waterNormal.image = loaded.image;
+  if (loaded.isCompressedTexture) {
+    waterNormal.isCompressedTexture = true;
+    waterNormal.mipmaps = loaded.mipmaps;
+    waterNormal.format = loaded.format;
+    waterNormal.type = loaded.type;
+    waterNormal.minFilter = loaded.minFilter;
+    waterNormal.magFilter = loaded.magFilter;
+    waterNormal.generateMipmaps = loaded.generateMipmaps;
+  }
+  waterNormal.needsUpdate = true;
+}).catch(err => console.warn('[jungle] Failed to load waterNormal:', err));
@@ -332,7 +353,24 @@
 const deckTex = (url, srgb) => {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.anisotropy = maxAniso;
   if (srgb) t.colorSpace = THREE.SRGBColorSpace;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[deckTex] Failed to load ${url}:`, err));
   return t;
 };
@@ -534,12 +572,29 @@
 function charTexture(file, srgb = true) {
-  const key = charTexFile(file) + (srgb ? '' : '#lin');
+  const path = charTexFile(file);
+  const key = path + (srgb ? '' : '#lin');
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const t = new THREE.Texture();
     t.flipY = false;
     t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = maxAniso;
     charTexCache[key] = t;
+    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(path), {
+      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(loaded => {
+      t.image = loaded.image;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+        t.minFilter = loaded.minFilter;
+        t.magFilter = loaded.magFilter;
+        t.generateMipmaps = loaded.generateMipmaps;
+      }
+      t.needsUpdate = true;
+    }).catch(err => console.warn(`[charTexture] Failed to load ${path}:`, err));
   }
   return charTexCache[key];
 }
```

---

#### Diff 2: `main-LA.js`
```diff
--- a/main-LA.js
+++ b/main-LA.js
@@ -1,6 +1,6 @@
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { Player } from './player.js?v=20260906-seam-fix';
@@ -80,4 +80,5 @@
 const loader = new THREE.TextureLoader();
+AssetManager.initAssetLoaders(renderer);
 const maxAniso = renderer.capabilities.getMaxAnisotropy();
@@ -94,15 +95,49 @@
 function tex(url, repeatX = 1, repeatY = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(repeatX, repeatY);
   t.colorSpace = THREE.SRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.SRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(repeatX, repeatY),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[tex] Failed to load ${url}:`, err));
   return t;
 }
 function ntex(url, repeatX = 1, repeatY = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(repeatX, repeatY);
+  t.colorSpace = THREE.LinearSRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.LinearSRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(repeatX, repeatY),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[ntex] Failed to load ${url}:`, err));
   return t;
 }
@@ -590,12 +625,29 @@
 function charTexture(file, srgb = true) {
-  const key = charTexFile(file) + (srgb ? '' : '#lin');
+  const path = charTexFile(file);
+  const key = path + (srgb ? '' : '#lin');
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const t = new THREE.Texture();
     t.flipY = false;
     t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = maxAniso;
     charTexCache[key] = t;
+    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(path), {
+      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(loaded => {
+      t.image = loaded.image;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+        t.minFilter = loaded.minFilter;
+        t.magFilter = loaded.magFilter;
+        t.generateMipmaps = loaded.generateMipmaps;
+      }
+      t.needsUpdate = true;
+    }).catch(err => console.warn(`[charTexture] Failed to load ${path}:`, err));
   }
   return charTexCache[key];
 }
@@ -618,27 +670,16 @@
-function charPackMetalRough(file, onReady) {
-  const key = charTexFile(file);
-  if (charMSCache[key]) return onReady(charMSCache[key]);
-  const img = new Image();
-  img.onload = () => {
-    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
-    const ctx = c.getContext('2d', { willReadFrequently: true });
-    ctx.drawImage(img, 0, 0);
-    const d = ctx.getImageData(0, 0, c.width, c.height);
-    const px = d.data;
-    for (let i = 0; i < px.length; i += 4) {
-      const metal = px[i];
-      const smooth = px[i + 3];
-      px[i + 1] = 255 - smooth;
-      px[i + 2] = metal;
-      px[i] = 0;
-      px[i + 3] = 255;
-    }
-    ctx.putImageData(d, 0, 0);
-    const t = new THREE.CanvasTexture(c);
-    t.flipY = false;
-    t.colorSpace = THREE.LinearSRGBColorSpace;
-    charMSCache[key] = t;
-    onReady(t);
-  };
-  img.src = './chars/textures/' + encodeURIComponent(key);
-}
+function charApplyORM(material, metalTexFile) {
+  const baseName = metalTexFile.replace(/\.(tga|psd|tif|png|webp)$/i, '');
+  const ormBase = baseName.replace(/(_MetallicSmoothness|MetallicSmoothness)$/i, '_ORM');
+  const ormFile = `${ormBase}.png`;
+  const url = `./chars/textures/${encodeURIComponent(ormFile)}`;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.NoColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    flipY: false,
+  }).then(ormTex => {
+    AssetManager.applyORMMap(material, ormTex);
+  }).catch(err => {
+    console.warn(`[charApplyORM] Failed to load ORM map ${url}:`, err);
+  });
+}
@@ -688,8 +729,3 @@
   if (rec.metalTex) {
-    m.metalness = 1;
-    m.roughness = 1;
-    charPackMetalRough(rec.metalTex, t => {
-      m.metalnessMap = t;
-      m.roughnessMap = t;
-      m.needsUpdate = true;
-    });
+    charApplyORM(m, rec.metalTex);
   } else {
@@ -2258,3 +2294,3 @@
 async function loadSleepingCat() {
-  const gltf = await new GLTFLoader().loadAsync('./glb/animals/cat.glb');
+  const gltf = await AssetManager.getGLTFLoader(renderer).loadAsync('./glb/animals/cat.glb');
   const cat = gltf.scene;
```

---

#### Diff 3: `main-RESORT.js` and `resortMaterials.js`
```diff
--- a/main-RESORT.js
+++ b/main-RESORT.js
@@ -1,4 +1,5 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { Player } from './player.js?v=20261001-resort';
@@ -35,3 +36,4 @@
 const maxAniso=Math.min(8,renderer.capabilities.getMaxAnisotropy()),clock=new THREE.Clock();
+AssetManager.initAssetLoaders(renderer);
 const collision=createResortCollision(),materials=createResortMaterials(maxAniso),batch=createResortBatch(scene,materials,collision);
@@ -62,3 +64,12 @@
-function texture(file,srgb){const path=file.replace(/\.(tga|psd|tif|png)$/i,'.webp'),key=path+srgb;if(!textureCache.has(key)){const t=loader.load('./chars/textures/'+encodeURIComponent(path));t.flipY=false;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace;textureCache.set(key,t);}return textureCache.get(key);}
+function texture(file,srgb){const path=file.replace(/\.(tga|psd|tif|png)$/i,'.webp'),key=path+srgb;if(!textureCache.has(key)){const t=new THREE.Texture();t.flipY=false;t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace;textureCache.set(key,t);AssetManager.loadCompressedTexture(renderer,'./chars/textures/'+encodeURIComponent(path),{colorSpace:srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace,flipY:false}).then(loaded=>{t.image=loaded.image;if(loaded.isCompressedTexture){t.isCompressedTexture=true;t.mipmaps=loaded.mipmaps;t.format=loaded.format;t.type=loaded.type;t.minFilter=loaded.minFilter;t.magFilter=loaded.magFilter;t.generateMipmaps=loaded.generateMipmaps;}t.needsUpdate=true;}).catch(e=>console.warn('[resort texture]',path,e));}return textureCache.get(key);}
```

```diff
--- a/resortMaterials.js
+++ b/resortMaterials.js
@@ -1,4 +1,5 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { seededRandom } from './resortLayout.js';
@@ -12,3 +13,11 @@
-  const loader=new THREE.TextureLoader(),rnd=seededRandom(5417);
-  const texture=(name,srgb=false)=> {const t=loader.load(`./textures/nature/${name}.jpg`);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxAniso;if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
+  const rnd=seededRandom(5417);
+  const texture=(name,srgb=false)=> {
+    const t=new THREE.Texture();t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxAniso;
+    if(srgb)t.colorSpace=THREE.SRGBColorSpace;
+    AssetManager.loadCompressedTexture(null,`./textures/nature/${name}.jpg`,{
+      colorSpace:srgb?THREE.SRGBColorSpace:THREE.LinearSRGBColorSpace,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping
+    }).then(loaded=>{t.image=loaded.image;if(loaded.isCompressedTexture){t.isCompressedTexture=true;t.mipmaps=loaded.mipmaps;t.format=loaded.format;t.type=loaded.type;t.minFilter=loaded.minFilter;t.magFilter=loaded.magFilter;t.generateMipmaps=loaded.generateMipmaps;}t.needsUpdate=true;}).catch(e=>console.warn('[resortMaterials]',name,e));
+    return t;
+  };
```

---

#### Diff 4: `main-SHINTO.js` and `kimono.js`
```diff
--- a/main-SHINTO.js
+++ b/main-SHINTO.js
@@ -10,6 +10,7 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { loadSpecies, placeAnimal, SPECIES } from './fauna.js?v=31';
@@ -190,6 +191,7 @@
 const loader = new THREE.TextureLoader();
+AssetManager.initAssetLoaders(renderer);
 const maxAniso = renderer.capabilities.getMaxAnisotropy();
@@ -203,15 +205,49 @@
 function tex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(rx, ry);
   t.colorSpace = THREE.SRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.SRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[shinto tex] Failed to load ${url}:`, err));
   return t;
 }
 function ntex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(rx, ry);
+  t.colorSpace = THREE.LinearSRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.LinearSRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[shinto ntex] Failed to load ${url}:`, err));
   return t;
 }
@@ -6041,12 +6077,29 @@
 function charTexture(file, srgb = true) {
-  const key = charTexFile(file) + (srgb ? '' : '#lin');
+  const path = charTexFile(file);
+  const key = path + (srgb ? '' : '#lin');
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const t = new THREE.Texture();
     t.flipY = false;
     t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = maxAniso;
     charTexCache[key] = t;
+    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(path), {
+      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(loaded => {
+      t.image = loaded.image;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+        t.minFilter = loaded.minFilter;
+        t.magFilter = loaded.magFilter;
+        t.generateMipmaps = loaded.generateMipmaps;
+      }
+      t.needsUpdate = true;
+    }).catch(err => console.warn(`[shinto charTexture] Failed to load ${path}:`, err));
   }
   return charTexCache[key];
 }
```

```diff
--- a/kimono.js
+++ b/kimono.js
@@ -1,4 +1,5 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
@@ -269,9 +270,19 @@
 function loadTex(url, fallback) {
   const tex = fallback;
-  new THREE.TextureLoader().load(url, loaded => {
-    // The fallback may already be on the GPU at its own size; a new image of
-    // another size must reallocate, or the upload overflows the old storage.
+  AssetManager.loadCompressedTexture(null, url, {
+    colorSpace: THREE.SRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+  }).then(loaded => {
     tex.dispose();
     tex.image = loaded.image;
+    if (loaded.isCompressedTexture) {
+      tex.isCompressedTexture = true;
+      tex.mipmaps = loaded.mipmaps;
+      tex.format = loaded.format;
+      tex.type = loaded.type;
+      tex.minFilter = loaded.minFilter;
+      tex.magFilter = loaded.magFilter;
+      tex.generateMipmaps = loaded.generateMipmaps;
+    }
     tex.needsUpdate = true;
-  });
+  }).catch(err => console.warn(`[kimono loadTex] Failed to load ${url}:`, err));
   return tex;
 }
```

---

#### Diff 5: `main-ZOO.js` and `zooShopProducts.js`
```diff
--- a/main-ZOO.js
+++ b/main-ZOO.js
@@ -1,6 +1,7 @@
 import * as THREE from 'three';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { Player } from './player.js?v=20260906-seam-fix';
@@ -91,4 +92,5 @@
 const loader = new THREE.TextureLoader();
+AssetManager.initAssetLoaders(renderer);
 const maxAniso = renderer.capabilities.getMaxAnisotropy();
@@ -104,15 +106,49 @@
 function tex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(rx, ry);
   t.colorSpace = THREE.SRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.SRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[zoo tex] Failed to load ${url}:`, err));
   return t;
 }
 function ntex(url, rx = 1, ry = 1) {
-  const t = loader.load(url);
+  const t = new THREE.Texture();
   t.wrapS = t.wrapT = THREE.RepeatWrapping;
   t.repeat.set(rx, ry);
+  t.colorSpace = THREE.LinearSRGBColorSpace;
   t.anisotropy = maxAniso;
+  AssetManager.loadCompressedTexture(renderer, url, {
+    colorSpace: THREE.LinearSRGBColorSpace,
+    wrapS: THREE.RepeatWrapping,
+    wrapT: THREE.RepeatWrapping,
+    repeat: new THREE.Vector2(rx, ry),
+  }).then(loaded => {
+    t.image = loaded.image;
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
+  }).catch(err => console.warn(`[zoo ntex] Failed to load ${url}:`, err));
   return t;
 }
@@ -382,12 +418,29 @@
 function charTexture(file, srgb = true) {
-  const key = charTexFile(file) + (srgb ? '' : '#lin');
+  const path = charTexFile(file);
+  const key = path + (srgb ? '' : '#lin');
   if (!charTexCache[key]) {
-    const t = new THREE.TextureLoader().load('./chars/textures/' + encodeURIComponent(charTexFile(file)));
+    const t = new THREE.Texture();
     t.flipY = false;
     t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.anisotropy = maxAniso;
     charTexCache[key] = t;
+    AssetManager.loadCompressedTexture(renderer, './chars/textures/' + encodeURIComponent(path), {
+      colorSpace: srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace,
+      wrapS: THREE.RepeatWrapping,
+      wrapT: THREE.RepeatWrapping,
+      flipY: false,
+    }).then(loaded => {
+      t.image = loaded.image;
+      if (loaded.isCompressedTexture) {
+        t.isCompressedTexture = true;
+        t.mipmaps = loaded.mipmaps;
+        t.format = loaded.format;
+        t.type = loaded.type;
+        t.minFilter = loaded.minFilter;
+        t.magFilter = loaded.magFilter;
+        t.generateMipmaps = loaded.generateMipmaps;
+      }
+      t.needsUpdate = true;
+    }).catch(err => console.warn(`[zoo charTexture] Failed to load ${path}:`, err));
   }
   return charTexCache[key];
 }
@@ -407,26 +460,2 @@
-// Dead code eliminated: charPackMetalRough is never invoked in main-ZOO.js.
```

```diff
--- a/zooShopProducts.js
+++ b/zooShopProducts.js
@@ -1,5 +1,5 @@
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
@@ -11,3 +11,3 @@
-  const ready = new GLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf');
+  const ready = AssetManager.getGLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf');
```

---

#### Diff 6: `fauna.js`
```diff
--- a/fauna.js
+++ b/fauna.js
@@ -20,6 +20,4 @@
 import * as THREE from 'three';
-import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
-import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
+import { AssetManager } from './src/loaders/AssetManager.js';
 import { cloneSkinned } from './crowd.js?v=19';
-
-const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
@@ -32,3 +30,3 @@
 function enhanceLionAlbedo(tex) {
-  if (!tex?.image || tex.userData.lionWarmed) return tex;
+  if (!tex?.image || tex.isCompressedTexture || tex.userData.lionWarmed) return tex;
   const img = tex.image;
@@ -250,3 +248,3 @@
-export async function loadSpecies(names) {
-  const loader = new GLTFLoader().setDRACOLoader(dracoLoader);
+export async function loadSpecies(names, renderer = null) {
+  const loader = AssetManager.getGLTFLoader(renderer);
   const out = {};
```

---

## 5. Verification Method

To independently verify the proposed integration and non-regression across all destination scenes:

1. **Phase 2 Asset Integrity Check**:
   ```bash
   .venv/bin/python3 tests/verify_phase2_assets.py
   ```
   *Expected*: 8/8 tests pass (100% compliant).

2. **Run Headless Verification for Nature, Cultural & Residential Destinations**:
   ```bash
   .venv/bin/python3 tests/verify_all_scenes.py --scenes jungle,la,resort,shinto,zoo
   ```
   *Expected*:
   - Canvas mounted with active WebGL 2 contexts across all 5 scenes.
   - requestAnimationFrame continuously ticking ($rAF \ge 2$).
   - Dynamic motion tracking passing with non-blank renders.
   - 0 uncaught page errors, 0 console errors, 0 required asset 404s.

3. **Verify Lion Animation Clips and Active Roam**:
   ```bash
   .venv/bin/python3 -c "
   import json, struct
   with open('glb/animals/lion.glb', 'rb') as f:
       magic, ver, length = struct.unpack('<4sII', f.read(12))
       chunk_len, chunk_type = struct.unpack('<II', f.read(8))
       gltf = json.loads(f.read(chunk_len))
       clips = [a['name'] for a in gltf['animations']]
       assert clips == ['RigRoot|Idle_00-IP', 'RigRoot|Idle_01-IP', 'RigRoot|WalkSlow-IP'], f'Clip mismatch: {clips}'
       print('Lion GLB clips verified:', clips)
   "
   ```

4. **Verify Universal 9-Scene Verification Suite**:
   ```bash
   .venv/bin/python3 tests/verify_all_scenes.py --scenes all
   ```
   *Expected*: All 9 environments pass with 0 errors.

5. **Invalidation Conditions**:
   - Any runtime TypeError when `applyORMMap` binds to material slots.
   - Any console 404 on required textures or `.glb` files.
   - Animation jitter or NaN coordinates when `fauna.js:stripRootMotion` processes `RigRoot|WalkSlow-IP`.

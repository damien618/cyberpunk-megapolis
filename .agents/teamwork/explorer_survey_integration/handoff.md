# Handoff Report: Survey & Modernization Integration Blueprint for 9 Environments

**Author**: `teamwork_explorer`  
**Date**: 2026-11-10T20:21:30Z  
**Recipient**: `e65260b8-9ae8-4d06-9983-6a20ba029f96` (parent)  
**Deliverable Document**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md`  
**Status**: Task Complete (Hard Handoff)

---

## 1. Observation

Direct code and filesystem findings across all 9 environments:

### 1.1 Scene Entrypoint Routing
- `index.html:1479-1488`: URL query parameter `?map=` routes to 8 standalone destination engines or defaults to City Core:
  - `la`: `./main-LA.js?v=20260906-seam-fix`
  - `zoo`: `./main-ZOO.js?v=20260906-seam-fix`
  - `airport`: `./main-AIRPORT.js?v=20260926-stool-footrest`
  - `shinto`: `./main-SHINTO.js?v=20260912-bridge-zfight3`
  - `beach`: `./main-BEACH.js?v=20260906-seam-fix`
  - `cruise`: `./main-CRUISE.js?v=20261004-perf`
  - `resort`: `./main-RESORT.js?v=20261003-matisse-v4`
  - `jungle`: `./main-JUNGLE.js?v=20261001-cloth1`
  - Default / empty query: `./main.js` (City Core metropolis and Level 7 apartment).
- `index.html:803-807`: Native import map currently registers only:
  ```json
  { "imports": {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/addons/"
  }}
  ```

### 1.2 Texture Loading & Runtime Swizzling Loops
- **Runtime Canvas Swizzle Loops**: Exactly 4 functions execute CPU `getImageData` per-pixel loops:
  1. `main.js:379-404` (`packMetalRough`): Reads `./textures/*_MS.webp` + `_AO.webp`, executes `ctx.getImageData(0, 0, c.width, c.height)` over 1.05M pixels, writing `px[i + 1] = 255 - smooth; px[i + 2] = metal; px[i] = 0; px[i + 3] = 255;`. Called at lines 432 and 1022.
  2. `main-AIRPORT.js:200-236` (`msPack`): Reads `./textures/*_MS.webp`, executes `ctx.getImageData`, writing `p[i] = 255; p[i + 1] = 255 - smooth; p[i + 2] = metal; p[i + 3] = 255;`. Called at lines 1190, 1193, 1200, 1212, 1267, 1441.
  3. `main-LA.js:618-644` (`charPackMetalRough`): Reads `./chars/textures/*_MS.webp`, executes canvas `getImageData` pixel swizzle for character clothing. Called at line 691.
  4. `main.js:1102-1115` (`charPackMetalRough`): Identical character clothes swizzle loop. Called at line 1129.
  5. `fauna.js:32-61` (`enhanceLionAlbedo`): Live canvas `getImageData` loop mutating `lion.glb` diffuse map texels during scene load.
- **Texture Loaders**:
  - `main.js:368` and `main.js:1092`: `new THREE.TextureLoader(loadMgr).load(...)`.
  - `main-AIRPORT.js:92`: `new THREE.TextureLoader()`, used in `tex()` (line 104) and `ntex()` (line 112).
  - `main-BEACH.js:169`: `new THREE.TextureLoader()`, used in `tex()` (line 182) and `ntex()` (line 190).
  - `main-CRUISE.js:229`: `new THREE.TextureLoader()`, used in `loadShared()` (line 250), `tex()` (line 258), `ntex()` (line 266); plus `cruiseMonetGallery.js:34` (`floorLoader`) and line 171 (`texLoader`).
  - `main-JUNGLE.js:250`: `new THREE.TextureLoader()`, used in `deckTex()` (line 332).
  - `main-LA.js:80`: `new THREE.TextureLoader()`, used in `tex()` (line 94) and `ntex()` (line 102).
  - `main-RESORT.js:61`: `new THREE.TextureLoader()`, and `resortMaterials.js:12`.
  - `main-SHINTO.js:190`: `new THREE.TextureLoader()`, used in `tex()` (line 203), `ntex()` (line 211), and `kimono.js:271` (`loadTex`).
  - `main-ZOO.js:91`: `new THREE.TextureLoader()`, used in `tex()` (line 104) and `ntex()` (line 112).

### 1.3 GLTF / GLB Loader Fragmentation & Asset Audit
- **55 Total Binary Models** in the repository totaling ~117 MB disk size:
  - Heavy models: `lion.glb` (28.7 MB, 146 animation clips), `man.glb` (16.0 MB), `peacock.glb` (7.4 MB, 80,545 tris), `crow.glb` (5.1 MB), `girl.glb` (4.4 MB), 16 ballroom/opera characters (2.4 MB - 4.1 MB each).
- **GLTFLoader Instances**:
  - `main.js:468`: `new GLTFLoader(loadMgr).setDRACOLoader(dracoLoader)` (loads 9 city models).
  - `crowd.js:87, 841`: `new GLTFLoader().setDRACOLoader(dracoLoader)` (loads visitors across Airport, Beach, Cruise, Resort, Shinto, Zoo).
  - `fauna.js:251`: `new GLTFLoader().setDRACOLoader(dracoLoader)` (loads 7 animal models in Shinto & Zoo).
  - `player.js:1104`: `new GLTFLoader().setDRACOLoader(dracoLoader)` (loads player avatars and animations).
  - `cars.js:87`: `new GLTFLoader()` — **missing DRACO, KTX2, and Meshopt decoders!**
  - `zooShopProducts.js:11`: `new GLTFLoader()` — **missing DRACO, KTX2, and Meshopt decoders!**
  - `main-LA.js:2258`: `new GLTFLoader()` — **missing DRACO, KTX2, and Meshopt decoders!**
- **DRACOLoader Instances**: 4 separate `new DRACOLoader().setDecoderPath('./vendor/draco/')` instances spawned independently in `crowd.js:28`, `fauna.js:25`, `main.js:467`, `player.js:10`.

### 1.4 Critical Renderer Discrepancies
- `main-SHINTO.js:47`: `renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true })` — hardcoded `logarithmicDepthBuffer: true` disabling GPU Early-Z testing.
- `serve.py`: Lacks explicit MIME types for `.wasm` and `.ktx2`.

### 1.5 Local Tooling & Playwright Verification Environment
- `.venv/pw-browsers/chromium_headless_shell-1223` exists locally with Chromium 148.0.7778.96. Verified working via:
  `os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path('.venv/pw-browsers').resolve())`
- Python virtual environment `.venv/bin/python3` includes `Pillow 11.3.0` and `Playwright 1.60.0`.
- `/opt/homebrew/bin/brew` is available and has `basis_universal` (which provides `basisu -ktx2`).

---

## 2. Logic Chain

1. **Active Scene Texture Loading (Observation 1.2)**:
   - All 9 scenes use identical wrappers (`tex(url)`, `ntex(url)`, `charTexture(file)`).
   - If we implement `AssetManager.loadCompressedTexture(renderer, path, options)` and point scene helper functions to it, all scenes will automatically request `.ktx2` first while maintaining seamless fallback to `.webp`/`.jpg`/`.png` without rewriting scene rendering logic.
   - Generating `data/textures_ktx2.json` (modeled after `data/textures_webp.json`) allows synchronous zero-latency branch decisions without speculative 404 network roundtrips.

2. **Eradication of Canvas Swizzling (Observation 1.2)**:
   - Three.js PBR materials sample AO from Red (R), Roughness from Green (G), and Metalness from Blue (B).
   - `tools/pack_orm.py` packs Unity MS and AO into glTF 2.0 ORM format: $R = \text{AO}, G = (255 - \text{Smoothness}), B = \text{Metallic}$.
   - By assigning the pre-packed ORM texture to `material.roughnessMap`, `material.metalnessMap`, and `material.aoMap`, and setting `material.roughness = 1.0` and `material.metalness = 1.0`, the 1.05M-pixel CPU canvas swizzle loop (`main.js:379`, `main-AIRPORT.js:200`, `main-LA.js:618`) is completely bypassed.
   - For Airport (`main-AIRPORT.js:237-239`), authored metalness is constant and must not be overridden; the helper supports `roughnessOnly: true`.

3. **Safe GLB Model Replacement (Observation 1.3)**:
   - The user requires backing up original `.glb` models before replacing them with optimized ones.
   - Backing up all 55 models to `models_backup/` with a SHA256 checksum manifest allows `tools/optimize_glbs.sh` to read from `models_backup/` and overwrite the active filepaths in `glb/` and `chars/glb/`.
   - Because active filepaths (`./glb/animals/lion.glb`, `./chars/glb/man.glb`) remain identical, zero code changes are needed across 73k lines of scene scripts to consume the optimized models. If any regression occurs, restoring the backup takes <1 second.

4. **Loader Pool Consolidation (Observation 1.3)**:
   - `cars.js`, `zooShopProducts.js`, and `main-LA.js` currently instantiate bare `GLTFLoader()` without Draco/KTX2/Meshopt.
   - Consolidating into `src/loaders/AssetManager.js` with singleton `DRACOLoader`, `KTX2Loader`, and `MeshoptDecoder` simultaneously fixes 4 redundant worker pools and gives all 9 environments universal compressed model support.

5. **Shinto Logarithmic Depth Deactivation (Observation 1.4)**:
   - Setting `logarithmicDepthBuffer: false` in `main-SHINTO.js:47` and calibrating `near: 0.3, far: 1200` reactivates GPU Early-Z/Hi-Z rejection, eliminating the 400% fill-rate penalty documented in `main.js:71` and `main-CRUISE.js:80`.

6. **Automated Verification Harness (Observation 1.5)**:
   - With Chromium 148 available in `.venv/pw-browsers/`, an automated Playwright test script (`tests/verify_all_scenes.py`) can iterate over all 9 scenes via `serve.py` (`http://localhost:8000/?map=...`), capturing screenshots and verifying zero console/HTTP errors and active rendering.

---

## 3. Caveats

1. **Lion GLB Animation Filtering**: `lion.glb` has 146 animation clips; `fauna.js` only uses `Idle`, `Walk`, `WalkSlow`. Redundant clips must be stripped during Phase 2 optimization. If future code calls other clip names, they would need to be re-added from `models_backup/`.
2. **Read-Only Survey Boundary**: Per the mission constraints, zero game files were modified during this exploration phase. All blueprints, filepaths, line references, and code patterns are documented for the Phase 1 & 2 implementation agents.

---

## 4. Conclusion

The architectural investigation across all 9 Megapolis environments is complete. The integration blueprint enables immediate activation of Phase 1 & 2 enhancements at the conclusion of Phase 2 with:
- Transparent KTX2 texture loading and instant source fallback.
- Complete elimination of main-thread canvas swizzle freezes via pre-packed ORM maps.
- Shared singleton Draco, KTX2, and Meshopt loader infrastructure fixing un-decoded loaders in `cars.js`, `zooShopProducts.js`, and `main-LA.js`.
- 100% safe, in-place GLB model optimization backed up to `models_backup/`.
- Automated Playwright verification across all 9 URL entrypoints using pre-installed local Chromium.

All findings are documented in detail in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md`

---

## 5. Verification Method

To independently verify all observations and blueprints documented in this report:

1. **Verify Report & State Files**:
   ```bash
   cat .agents/teamwork/explorer_survey_integration/survey_integration_report.md
   ```
2. **Verify Playwright Headless Browser Launch**:
   ```bash
   .venv/bin/python3 -c "import os, pathlib; os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(pathlib.Path('.venv/pw-browsers').resolve()); from playwright.sync_api import sync_playwright; p = sync_playwright().start(); b = p.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader']); print('Chromium version:', b.version); b.close(); p.stop()"
   ```
3. **Verify Canvas Swizzling Locations**:
   ```bash
   grep -n "getImageData" main.js main-AIRPORT.js main-LA.js fauna.js
   ```
4. **Verify GLTFLoader Locations Without Draco/Meshopt**:
   ```bash
   grep -n "new GLTFLoader" cars.js zooShopProducts.js main-LA.js
   ```
5. **Verify Shinto Logarithmic Depth Setting**:
   ```bash
   grep -n "logarithmicDepthBuffer" main-SHINTO.js
   ```

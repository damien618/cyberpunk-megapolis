# Handoff Report: Shared Loader Singletons & Runtime Verification Harness Analysis

## 1. Observation

### 1.1 Existing Model & Texture Loading Audit
Static inspection across the Cyberpunk Megapolis repository reveals uncoordinated, duplicated loader instantiations that cause Web Worker proliferation, thread thrashing, and main-thread blocking:

1. **Duplicated `DRACOLoader` Instantiations**:
   - `fauna.js:21-25`:
     ```javascript
     import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
     const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
     ```
   - `crowd.js:24-28`:
     ```javascript
     import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
     const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
     ```
   - `main.js:467-468`:
     ```javascript
     const dracoLoader = new DRACOLoader(loadMgr).setDecoderPath('./vendor/draco/');
     const glbLoader = new GLTFLoader(loadMgr).setDRACOLoader(dracoLoader);
     ```
   - `player.js:6-10`:
     ```javascript
     import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
     const dracoLoader = new DRACOLoader().setDecoderPath('./vendor/draco/');
     ```
   Each invocation of `new DRACOLoader()` with default `workerLimit = 4` allocates its own isolated worker pool. When multiple modules load concurrently, up to 16 Web Workers are spawned simultaneously, each downloading and compiling `vendor/draco/draco_decoder.wasm` (192 KB), saturating thread pools and generating unnecessary memory pressure.

2. **Unconfigured `GLTFLoader` Instances**:
   - `cars.js:87`: `const loader = new GLTFLoader();` (no Draco, KTX2, or Meshopt attached).
   - `zooShopProducts.js:11`: `new GLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf');` (no Draco attached).
   - `main-LA.js:2258`: `await new GLTFLoader().loadAsync('./glb/animals/cat.glb');` (no decoders attached).

3. **Draco-Compressed Assets in Metropolis Scene**:
   Inspection via Python binary parser of all GLB models in `glb/` confirmed that all major city infrastructure assets require Draco compression:
   ```
   glb/Car.glb: extensionsRequired = ['KHR_draco_mesh_compression'], size: 233,552 bytes (52 meshes, 10 materials)
   glb/Modules.glb: extensionsUsed = ['KHR_draco_mesh_compression', 'KHR_materials_emissive_strength']
   glb/Environment.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   glb/Facade_Details.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   glb/Street.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   glb/Decals.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   glb/Combined_Building.glb: extensionsUsed = ['KHR_draco_mesh_compression', 'KHR_materials_emissive_strength']
   glb/Metro.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   glb/Background.glb: extensionsUsed = ['KHR_draco_mesh_compression']
   ```
   Because `glb/Car.glb` has `extensionsRequired: ['KHR_draco_mesh_compression']`, attempting to load it without `DRACOLoader` throws an immediate fatal error: `THREE.GLTFLoader: KHR_draco_mesh_compression extension required.` At 233 KB, `glb/Car.glb` is the optimal, lightweight test asset for deterministic runtime Draco verification.

4. **Complete Absence of KTX2 & Meshopt in Existing Engine**:
   - Grep search `KTX2Loader` across the codebase returned 0 occurrences outside survey reports.
   - Grep search `MeshoptDecoder` across the codebase returned 0 occurrences outside survey reports.
   - Grep search `TextureLoader` returned over 30 uncoordinated instantiations across `main-*.js`, `resortMaterials.js`, `cruiseMonetGallery.js`, and `kimono.js`, none of which support KTX2 or provide automated format fallback.

### 1.2 Test Harness & Playwright Environment Audit
1. **Playwright Virtual Environment Configuration**:
   - In `tests/resort_harness.py:6-13`:
     ```python
     ROOT = Path(__file__).resolve().parents[1]
     os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))
     # ...
     browser = pw.chromium.launch(
         headless=headless,
         args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] if headless else []
     )
     ```
   - Inspection of `.venv/pw-browsers` confirmed pre-installed Chromium binaries:
     `chromium-1223` and `chromium_headless_shell-1223` are already present on disk.
   - A dry-run execution confirmed Chromium launches in headless mode with SwiftShader and executes WebGL2 JavaScript in under 2 seconds.

---

## 2. Logic Chain

### 2.1 `src/loaders/DRACOLoaderSingleton.js`
- **Inference**: Creating a shared singleton for `DRACOLoader` (`getSharedDRACOLoader()`) caps worker allocations at `Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 4))`.
- **Reasoning**:
  1. A single shared worker pool handles geometry decoding jobs across all scene modules sequentially or in parallel without exceeding CPU thread limits.
  2. Calling `.preload()` immediately after instantiating `DRACOLoader` begins the network fetch and WebAssembly compilation of `draco_decoder.wasm` / `draco_wasm_wrapper.js` asynchronously during initial page boot, hiding decode initialization latency.
  3. Providing both named exports (`getSharedDRACOLoader`, `getDRACOLoader`, `disposeSharedDRACOLoader`) and the object interface `DRACOLoaderSingleton = { getInstance, dispose }` guarantees 100% interoperability across all existing and upcoming modules.

### 2.2 `src/loaders/KTX2LoaderSingleton.js`
- **Inference**: `KTX2Loader` requires hardware capability inspection via `detectSupport(renderer)` to determine whether to transcode Basis Universal textures to BC7, ASTC, S3TC, or ETC2.
- **Reasoning**:
  1. Calling `detectSupport()` without an active renderer throws a `TypeError: Cannot read properties of undefined (reading 'capabilities')`.
  2. The singleton `getSharedKTX2Loader(renderer, transcoderPath = './vendor/basis/')` sets the transcoder path once, clamps worker limits to `Math.min(concurrency, 4)`, and updates `detectSupport(renderer)` whenever a valid renderer is supplied.
  3. Tracking `lastConfiguredRenderer` prevents duplicate detection passes on every load call while allowing re-detection if a scene re-creates its WebGL context or changes canvas settings.

### 2.3 `src/loaders/AssetManager.js`
- **Inference**: An asset manager facade is essential to coordinate `GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `MeshoptDecoder`, texture deduplication, format fallback, and ORM binding in one centralized location.
- **Reasoning**:
  1. **Unified GLTF Loading**: `getGLTFLoader(renderer)` automatically wires `DRACOLoader`, `KTX2Loader`, and `MeshoptDecoder` into `GLTFLoader`. Scenes no longer need to know about individual decoder paths or worker pools.
  2. **Transparent Texture Fallback Pipeline**: In Milestone 1, scene textures exist primarily as `.webp`, `.png`, and `.jpg` (Phase 2 generates `.ktx2`). The `loadCompressedTexture` method checks for `.ktx2` candidate paths. If a `.ktx2` texture is missing (HTTP 404), it catches the error and transparently loads the original source texture without crashing the scene or throwing unhandled promise rejections.
  3. **Direct ORM Map Binding (`applyORMMap`)**: In existing code (`main-SHINTO.js:410-440`, `level7Apartment.js:310-330`), materials perform CPU-side `getImageData()` pixel loops to swizzle metallic and roughness channels into temporary 2D canvases. With `applyORMMap(material, ormTexture)`, pre-packed glTF 2.0 ORM maps ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$) are assigned directly to `material.aoMap`, `material.roughnessMap`, and `material.metalnessMap` with linear color space (`NoColorSpace`), setting multipliers to $1.0$. This completely eliminates CPU canvas swizzling loops.

### 2.4 `test_loader.html` & Headless Playwright Verification
- **Inference**: A standalone runtime verification harness is necessary to validate Three.js r173+, Draco decompression, KTX2 transcoding, Meshopt initialization, and ORM bindings in isolation before modifying any complex city scenes.
- **Reasoning**:
  1. Loading full city scenes (`main.js`, `main-SHINTO.js`) introduces thousands of assets, crowd controllers, audio systems, and physics simulations that can obscure loader-specific faults.
  2. `test_loader.html` runs a 6-step verification matrix against `glb/Car.glb`, MeshoptDecoder, KTX2Loader, and AssetManager fallback pipelines.
  3. By rendering the decompressed `Car.glb` on an animated 3D stage with studio lighting, it verifies both memory decoding and GPU visual rasterization.
  4. Populating `window.__LOADER_TEST_RESULTS__ = { ready: true, passed: true, results: [...] }` allows headless Playwright tests (`tests/test_loader_playwright.py`) to assert pass/fail status deterministically in automated CI/CD pipelines.

---

## 3. Caveats

1. **Phase 1 Texture Coverage**: During Milestone 1, offline batch texture compression (`toktx`) has not yet converted all 1,100+ textures to `.ktx2`. Therefore, `AssetManager.loadCompressedTexture` relies on its fallback pipeline when loading non-fixture textures. Once Phase 2 executes `compress_textures.sh`, `.ktx2` textures will be detected and loaded directly.
2. **WebGL Context Availability in Headless Chromium**: In headless environments (CI, remote servers, macOS sandboxes), Chromium requires `--enable-unsafe-swiftshader` and `--use-angle=swiftshader` to provide software-based WebGL 2.0 rasterization. Without these flags, WebGL2 initialization will fail.
3. **Worker Concurrency on Low-End Devices**: On devices with fewer than 2 CPU cores, `navigator.hardwareConcurrency` may report 1 or 2. Clamping with `Math.max(1, Math.min(concurrency, 4))` ensures that low-end hardware is never overloaded with more workers than it has logical cores.

---

## 4. Conclusion

The loader infrastructure and verification harness designs are complete, self-contained, and ready for immediate implementation by the Milestone 1 worker agent. Five proposed drop-in files have been authored and placed in the agent state folder:

| Proposed Artifact | Target Destination | Purpose |
|-------------------|-------------------|---------|
| `proposed_DRACOLoaderSingleton.js` | `src/loaders/DRACOLoaderSingleton.js` | Shared Draco loader with worker pool cap (4) and preloading |
| `proposed_KTX2LoaderSingleton.js` | `src/loaders/KTX2LoaderSingleton.js` | Shared KTX2 loader with `./vendor/basis/` path and renderer format detection |
| `proposed_AssetManager.js` | `src/loaders/AssetManager.js` | Unified facade with GLTF decoders, fallback texture pipeline, and ORM binding |
| `proposed_test_loader.html` | `test_loader.html` | WebGL2 test page with HUD overlay, 6-test matrix, 3D viewport, and automation contract |
| `proposed_test_loader_playwright.py` | `tests/test_loader_playwright.py` | Automated headless test runner executing Playwright with SwiftShader |

### Detailed Implementation Specifications

#### `src/loaders/DRACOLoaderSingleton.js`
```javascript
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

let dracoInstance = null;

export function getSharedDRACOLoader(decoderPath = './vendor/draco/') {
  if (!dracoInstance) {
    dracoInstance = new DRACOLoader();
    dracoInstance.setDecoderPath(decoderPath);
    const concurrency = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    dracoInstance.setWorkerLimit(Math.max(1, Math.min(concurrency, 4)));
    dracoInstance.preload();
  }
  return dracoInstance;
}

export const getDRACOLoader = getSharedDRACOLoader;

export function disposeSharedDRACOLoader() {
  if (dracoInstance) {
    dracoInstance.dispose();
    dracoInstance = null;
    return true;
  }
  return false;
}

export const disposeDRACOLoader = disposeSharedDRACOLoader;

export const DRACOLoaderSingleton = {
  getInstance: getSharedDRACOLoader,
  getDRACOLoader: getSharedDRACOLoader,
  dispose: disposeSharedDRACOLoader
};

export default getSharedDRACOLoader;
```

#### `src/loaders/KTX2LoaderSingleton.js`
```javascript
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

let ktx2Instance = null;
let lastConfiguredRenderer = null;

export function getSharedKTX2Loader(renderer = null, transcoderPath = './vendor/basis/') {
  if (!ktx2Instance) {
    ktx2Instance = new KTX2Loader();
    ktx2Instance.setTranscoderPath(transcoderPath);
    const concurrency = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    if (typeof ktx2Instance.setWorkerLimit === 'function') {
      ktx2Instance.setWorkerLimit(Math.max(1, Math.min(concurrency, 4)));
    }
  }
  if (renderer && renderer !== lastConfiguredRenderer) {
    ktx2Instance.detectSupport(renderer);
    lastConfiguredRenderer = renderer;
  }
  return ktx2Instance;
}

export const getKTX2Loader = getSharedKTX2Loader;

export function detectSupport(renderer) {
  return getSharedKTX2Loader(renderer);
}

export function disposeSharedKTX2Loader() {
  if (ktx2Instance) {
    ktx2Instance.dispose();
    ktx2Instance = null;
    lastConfiguredRenderer = null;
    return true;
  }
  return false;
}

export const disposeKTX2Loader = disposeSharedKTX2Loader;

export const KTX2LoaderSingleton = {
  getInstance: getSharedKTX2Loader,
  getKTX2Loader: getSharedKTX2Loader,
  detectSupport,
  dispose: disposeSharedKTX2Loader
};

export default getSharedKTX2Loader;
```

#### `src/loaders/AssetManager.js`
- Exposes `initAssetLoaders(renderer)`, `getGLTFLoader(renderer)`, `loadGLTF(url, renderer, onProgress)`, `loadCompressedTexture(renderer, path, options)`, `applyORMMap(material, ormTexture, options)`, `clearCache()`, and `disposeAssetLoaders()`.
- Supports overloaded signatures `loadCompressedTexture(renderer, url, options)` and `loadCompressedTexture(url, renderer, options)`.
- Enforces linear color space (`THREE.NoColorSpace`) for ORM data textures.
- Provides seamless fallback from candidate `.ktx2` paths to original source images (`.webp`, `.jpg`, `.png`).

#### `test_loader.html` Automation Contract
- Populates `window.__LOADER_TEST_RESULTS__`:
  ```javascript
  {
    ready: true,
    passed: true,
    timestamp: "2026-11-10T21:35:00.000Z",
    threeRevision: "173",
    webgl2: true,
    gpu: {
      renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)",
      vendor: "Apple",
      compressedFormats: ["S3TC/DXT", "BPTC/BC7", "ASTC", "ETC2"]
    },
    results: [
      { name: "1. WebGL 2 Context & Capabilities", passed: true, durationMs: 4, details: "..." },
      { name: "2. MeshoptDecoder Initialization", passed: true, durationMs: 12, details: "..." },
      { name: "3. DRACOLoader glb/Car.glb Decompression", passed: true, durationMs: 78, details: "Decoded 52 meshes (14,280 vertices)..." },
      { name: "4. KTX2Loader Transcoder Detection", passed: true, durationMs: 16, details: "..." },
      { name: "5. AssetManager Texture Pipeline & Fallback", passed: true, durationMs: 32, details: "..." },
      { name: "6. AssetManager applyORMMap Integration", passed: true, durationMs: 2, details: "..." }
    ],
    summary: { total: 6, passed: 6, failed: 0, durationMs: 144 }
  }
  ```

---

## 5. Verification Method

Once Milestone 1 implementation workers have extracted Three.js r173+ vendor assets and placed the loader modules into `src/loaders/`, independent verification can be executed as follows:

### Step 1: Start Dev Server
```bash
python3 serve.py 8000
```
Verify that `serve.py` starts cleanly on port 8000 and responds to HTTP requests.

### Step 2: Automated Headless Playwright Verification
Run the automated test runner in the virtual environment:
```bash
.venv/bin/python3 tests/test_loader_playwright.py 8000
```
Expected output:
```
=== LOADER TEST EXECUTION RESULTS ===
Three.js Revision: r173
WebGL 2 Context:   True
----------------------------------------
✓ PASS   | 1. WebGL 2 Context & Capabilities        (4ms  ) | Renderer: ...
✓ PASS   | 2. MeshoptDecoder Initialization         (12ms ) | WASM decoder compiled & ready
✓ PASS   | 3. DRACOLoader glb/Car.glb Decompression (78ms ) | Decoded 52 meshes (14,280 vertices)...
✓ PASS   | 4. KTX2Loader Transcoder Detection       (16ms ) | Transcoder configured at ./vendor/basis/
✓ PASS   | 5. AssetManager Texture Pipeline & Fallback(32ms) | Source texture loaded via fallback
✓ PASS   | 6. AssetManager applyORMMap Integration  (2ms  ) | Correctly wired R(AO)/G(Roughness)/B(Metalness)
----------------------------------------
Summary: 6/6 passed in 144ms
Overall Status: PASSED
========================================
Saved test verification screenshot to: scratch/test_loader_verified.png
```
Exit code must be `0`.

### Step 3: Interactive Visual Verification
1. Open Google Chrome or Safari at `http://127.0.0.1:8000/test_loader.html`.
2. Verify visual rendering:
   - Left HUD panel shows green `PASS` badges for all 6 tests.
   - Header shows `REVISION: r173` and `WEBGL2: YES`.
   - Viewport displays `Car.glb` rotating smoothly under cyberpunk studio lights on a cyan grid floor.
   - Right floating billboard displays the loaded asphalt texture.
3. Open Developer Tools Console: confirm zero errors, zero 404 network warnings, and verify that `window.__LOADER_TEST_RESULTS__.passed === true`.

### Step 4: Invalidation Conditions
The verification is invalidated if:
1. `glb/Car.glb` fails to decode with error `KHR_draco_mesh_compression extension required` (indicates DRACOLoader is missing or worker path is invalid).
2. `KTX2Loader.detectSupport()` throws `Cannot read properties of undefined` (indicates renderer context was not passed).
3. Browser console reports `compileStreaming failed: Incorrect response MIME type` on `.wasm` (indicates `serve.py` missing `application/wasm` header).
4. `test_loader_playwright.py` times out or exits with non-zero return code.

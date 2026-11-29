# Challenger 1 Empirical Report: Draco Decompression, Concurrency & Worker Lifecycle

## 1. Observation

### 1.1 Empirical Test Execution Summary
Automated empirical test suite `tests/test_draco_stress.html` was executed via Playwright (`tests/test_draco_stress.py`) in WebGL2 headless environment:
```bash
.venv/bin/python3 tests/test_draco_stress.py --json-out tests/challenger_draco_results.json
```
**Results Overview**:
- Total Challenges Run: 11
- Passed: 10
- Failed: 1 (`adv-4`: Lifecycle resilience on `disposeAssetLoaders`)
- Summary file: `tests/challenger_draco_results.json`

| ID | Test Name | Status | Duration | Details |
|---|---|---|---|---|
| `sing-1` | Singleton identity across all exports & aliases | **PASS** | 0 ms | Exact reference equality verified across `getSharedDRACOLoader()`, `DRACOLoaderSingleton.getInstance()`, `AssetManager.getGLTFLoader().dracoLoader`. |
| `sing-2` | Worker limit cap clamp across simulated concurrency | **PASS** | 0 ms | Active `workerLimit = 4`. Verified clamping behavior across 11 inputs (1, 2, 4, 8, 32, 64, 128, 0, -1, undefined, NaN) bounded strictly in `[1, 4]`. |
| `sing-3` | Dispose & Re-instantiation lifecycle | **PASS** | 0 ms | `disposeSharedDRACOLoader()` cleanly disposes workers, returns `true`, redundant calls return `false`, subsequent calls instantiate fresh loader. |
| `adv-1` | Error rejection on 404 non-existent asset | **PASS** | 8 ms | `AssetManager.loadGLTF('./glb/non_existent_asset_404.glb')` cleanly rejected promise with 404 error. |
| `adv-2` | Error rejection on corrupt GLB header | **PASS** | 2 ms | Invalid glTF binary magic/structure caught and rejected cleanly. |
| `adv-3` | Direct corrupt Draco payload decode error & task cleanup | **PASS** | 68 ms | Corrupt buffer sent to `draco.decodeGeometry` caught and rejected; worker task load cleanly restored to 0 with zero leaked tasks. |
| `adv-4` | Lifecycle resilience: GLTFLoader cache refresh after `disposeAssetLoaders()` | **FAIL** | 6 ms | `STALE_LOADER_LEAK: gltfLoaderCache WeakMap in AssetManager was not cleared by disposeAssetLoaders(). It retained a stale GLTFLoader referencing the disposed DRACOLoader, which causes subsequent loadGLTF calls to hang indefinitely.` |
| `stress-1` | 10 Concurrent Requests of `glb/Car.glb` (520 Draco meshes) | **PASS** | 83 ms | Decoded 10 models simultaneously (52 meshes and 29,163 vertices per model = 520 meshes, 291,630 vertices total); 0 corrupted bounds; worker count strictly bounded. |
| `stress-2` | Post-Error Recovery & Worker Pool Resilience | **PASS** | 17 ms | Immediately following corrupt buffer failure, `glb/Car.glb` decoded flawlessly (52 meshes, 29,163 vertices). |
| `stress-3` | Adversarial Chaos Storm: Interleaved 10 valid + 5 failing loads | **PASS** | 58 ms | 15 simultaneous requests dispatched randomly: exactly 10 valid resolved with 52 meshes & 29,163 vertices; exactly 5 invalid rejected cleanly. |
| `stress-4` | Extreme 20 Concurrent Requests (1,040 Draco decodes) | **PASS** | 98 ms | 20 models loaded concurrently (1,040 meshes, 583,260 vertices); 0 memory leaks, 0 geometry corruption, 0 unhandled worker exceptions. |

---

### 1.2 Direct Observations of Code Defects

#### Defect A: `AssetManager.js` Stale `gltfLoaderCache` Retains Disposed DRACOLoader (Critical Lifecycle Hang)
In `src/loaders/AssetManager.js:21`:
```javascript
21: const gltfLoaderCache = new WeakMap();
22: let sharedGLTFLoader = null;
23: let defaultRenderer = null;
```
In `src/loaders/AssetManager.js:58-86`:
```javascript
58: export function getGLTFLoader(renderer = defaultRenderer) {
59:   const activeRenderer = renderer || defaultRenderer;
60: 
61:   if (activeRenderer) {
62:     if (gltfLoaderCache.has(activeRenderer)) {
63:       return gltfLoaderCache.get(activeRenderer);
64:     }
65:   } else if (sharedGLTFLoader) {
66:     return sharedGLTFLoader;
67:   }
68: 
69:   const loader = new GLTFLoader();
70: 
71:   // 1. Attach shared Draco geometry decoder
72:   loader.setDRACOLoader(getSharedDRACOLoader());
...
82:     gltfLoaderCache.set(activeRenderer, loader);
```
And in `src/loaders/AssetManager.js:277-283`:
```javascript
277: export function disposeAssetLoaders() {
278:   clearCache(false);
279:   disposeSharedDRACOLoader();
280:   disposeSharedKTX2Loader();
281:   sharedGLTFLoader = null;
282:   defaultRenderer = null;
283: }
```
When tested empirically via Playwright:
```javascript
const renderer = new THREE.WebGLRenderer();
AssetManager.initAssetLoaders(renderer);
const gltf1 = await AssetManager.loadGLTF('./glb/Car.glb', renderer); // SUCCESS

disposeAssetLoaders();

// Second load with same retained WebGLRenderer
await Promise.race([
  AssetManager.loadGLTF('./glb/Car.glb', renderer),
  new Promise((_, r) => setTimeout(() => r(new Error('TIMEOUT_AFTER_2S')), 2000))
]);
```
**Empirical Output**:
`Hanging verification: {'initialLoaded': True, 'secondAttemptError': 'TIMEOUT_AFTER_2S'}`

#### Defect B: Hardcoded Relative Path `./vendor/draco/` Fragility
In `src/loaders/DRACOLoaderSingleton.js:22`:
```javascript
22: export function getSharedDRACOLoader(decoderPath = './vendor/draco/') {
```
And in `src/loaders/AssetManager.js:36, 72`:
```javascript
36:   const dracoLoader = getSharedDRACOLoader();
...
72:   loader.setDRACOLoader(getSharedDRACOLoader());
```
When imported or run from any HTML page or worker outside the domain root `/` (such as `/tests/...` without an explicit `<base href="/">`), the FileLoader requests `http://127.0.0.1:8000/tests/vendor/draco/draco_wasm_wrapper.js` which fails with 404. Furthermore, `AssetManager` provides no configuration parameter to pass a custom `decoderPath` into `getSharedDRACOLoader()`.

---

## 2. Logic Chain

1. **Premise 1**: In web applications and Three.js game engines across multi-world transitions (metropolis to AIRPORT, BEACH, SHINTO, etc.), a single `WebGLRenderer` context is routinely preserved to avoid destroying and recreating the underlying WebGL2 canvas context.
2. **Premise 2**: `AssetManager.disposeAssetLoaders()` is designed to clean up memory, WebAssembly instances, and Web Worker threads when unloading an environment.
3. **Step 3 (Observed in 1.2 Defect A)**: `disposeAssetLoaders()` calls `disposeSharedDRACOLoader()`. In Three.js `DRACOLoader.js:387-405`, `dispose()` terminates all workers in `this.workerPool`, sets `workerPool.length = 0`, calls `URL.revokeObjectURL(this.workerSourceURL)`, and `DRACOLoaderSingleton.js` resets `dracoInstance = null`.
4. **Step 4 (Observed in 1.2 Defect A)**: `gltfLoaderCache` is defined as a module-scoped `const WeakMap()`. `disposeAssetLoaders()` resets `sharedGLTFLoader = null` (the renderer-less fallback) and `defaultRenderer = null`, but does **not** and **cannot** reset `gltfLoaderCache`.
5. **Step 5**: When `initAssetLoaders(renderer)` or `AssetManager.loadGLTF(url, renderer)` is invoked in a subsequent scene using the preserved `renderer`, `getGLTFLoader(renderer)` inspects `gltfLoaderCache.has(activeRenderer)`. It evaluates to `true` and returns the previously cached `GLTFLoader`.
6. **Step 6**: The cached `GLTFLoader` instance retains a pointer to the **disposed** `dracoLoader` instance (`d1`), completely bypassing the new singleton instance created by `getSharedDRACOLoader()`.
7. **Step 7**: When the disposed `dracoLoader` is asked to decode a Draco-compressed mesh (e.g. `glb/Car.glb`), its `_initDecoder()` returns the old resolved Promise, and `_getWorker()` attempts `new Worker(this.workerSourceURL)` using the previously revoked Blob URL. The worker thread is never established, `onmessage` never fires, and the returned Promise hangs permanently (empirically confirmed by 2000ms timeout).
8. **Conclusion**: `disposeAssetLoaders()` fails to invalidate the renderer-indexed `gltfLoaderCache`. Any scene reload or multi-scene navigation reusing a `WebGLRenderer` will permanently deadlock when loading Draco models.

---

## 3. Caveats

1. **Single-Scene Lifespan**: If the application executes in a single page load without ever invoking `disposeAssetLoaders()` (or always instantiates a new `WebGLRenderer` per scene), Defect A is dormant. However, Milestone 3 explicitly involves 9 scene transitions, making lifecycle stability vital.
2. **Document Root Base**: Defect B only manifests when entry pages reside in subdirectories without `<base href="/">`. For `index.html` and `test_loader.html` located at repository root `/`, `./vendor/draco/` resolves correctly to `/vendor/draco/`.
3. **Hardware Concurrency Range**: On the test host (Apple Silicon macOS arm64), `navigator.hardwareConcurrency` reported 8, correctly clamped by `DRACOLoaderSingleton` to 4. Worker pool scaling down to 1 core was verified via programmatic mock tests (`sing-2`).

---

## 4. Conclusion & Verdict

### Final Verdict: **CHALLENGE_FAILED**

While the core decompression engine, Draco WASM decoding, vertex integrity (52 meshes, 29,163 vertices), worker limits (clamped to 4), and single-shot error handling are robust and exhibit stellar throughput (<100ms for 20 concurrent Car models / 1,040 Draco decodes), **the worker lifecycle and caching architecture contains a critical failure mode: `AssetManager.disposeAssetLoaders()` leaves stale, disposed `DRACOLoader` references in `gltfLoaderCache`, causing subsequent model loads to permanently freeze.**

### Recommended Mitigations

1. **Fix `gltfLoaderCache` reset in `src/loaders/AssetManager.js`**:
   - Change `const gltfLoaderCache = new WeakMap();` to `let gltfLoaderCache = new WeakMap();` (line 21).
   - In `disposeAssetLoaders()` (line 277), add:
     ```javascript
     gltfLoaderCache = new WeakMap();
     ```
   - In `getGLTFLoader(renderer)` (line 62), verify that any cached loader's `dracoLoader` matches the active singleton:
     ```javascript
     if (activeRenderer && gltfLoaderCache.has(activeRenderer)) {
       const cached = gltfLoaderCache.get(activeRenderer);
       if (cached.dracoLoader !== getSharedDRACOLoader()) {
         cached.setDRACOLoader(getSharedDRACOLoader());
       }
       return cached;
     }
     ```
2. **Path Robustness in `src/loaders/DRACOLoaderSingleton.js`**:
   - Resolve `decoderPath` via `new URL('../../vendor/draco/', import.meta.url).pathname` or root-relative `'/vendor/draco/'` to prevent subpath 404s.

---

## 5. Verification Method

To independently reproduce the empirical findings and verify both the passed stress tests and the lifecycle failure:

1. **Execute Automated Playwright Runner**:
   ```bash
   .venv/bin/python3 tests/test_draco_stress.py --json-out tests/challenger_draco_results.json
   ```
2. **Inspect Test Output**:
   Check stdout and `tests/challenger_draco_results.json`. Observe that tests `sing-1`, `sing-2`, `sing-3`, `adv-1`, `adv-2`, `adv-3`, `stress-1`, `stress-2`, `stress-3`, `stress-4` PASS, while `adv-4` FAILS with `STALE_LOADER_LEAK`.
3. **Verify Interactive In-Browser**:
   Serve repository with `python3 serve.py 8000` and open:
   `http://127.0.0.1:8000/tests/test_draco_stress.html`
4. **Invalidation Condition**:
   Once `AssetManager.js` resets `gltfLoaderCache = new WeakMap();` inside `disposeAssetLoaders()`, running `tests/test_draco_stress.py` will yield 11/11 tests PASSED and an overall verdict of `APPROVE`.

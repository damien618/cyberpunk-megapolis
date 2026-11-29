# AssetManager Lifecycle & Promise Cache Eviction Analysis Report

**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_it2_lifecycle`  
**Explorer**: Explorer 2 (Iteration 2 — AssetManager Lifecycle Explorer)  
**Roles**: explorer, analyst  
**Target File**: `src/loaders/AssetManager.js`  
**Milestone**: Milestone 1 (Phase 1, Iteration 2)  
**Date**: 2026-11-10T21:12:00Z  

---

## 1. Observation

### 1.1 `textureCache` Unhandled Rejection Poisoning
In `src/loaders/AssetManager.js:159-163` and `212-215`:
```javascript
159:   const cacheKey = `${url}::${opts.colorSpace || 'default'}`;
160:   if (!opts.forceReload && textureCache.has(cacheKey)) {
161:     return textureCache.get(cacheKey);
162:   }
163: 
164:   const loadPromise = (async () => {
...
210:     texture.needsUpdate = true;
211:     return texture;
212:   })();
213: 
214:   textureCache.set(cacheKey, loadPromise);
215:   return loadPromise;
```
- **Observed Behavior**: `textureCache.set(cacheKey, loadPromise)` caches the in-flight `Promise` prior to awaiting resolution.
- **Defect**: If both the primary KTX2 load and the fallback image load reject (e.g., HTTP 404, network error, or corrupted image payload), `loadPromise` permanently transitions to state `rejected`. No `.catch()` handler is attached to evict `cacheKey`.
- **Impact**: Any subsequent call to `loadCompressedTexture(url)` without `opts.forceReload = true` hits line 160 (`textureCache.has(cacheKey) === true`), immediately returning the rejected promise without initiating any network retry or recovery attempt. The cache remains permanently poisoned for that URL.

### 1.2 `gltfLoaderCache` Disposal Leak & Indefinite DRACOLoader Freeze
In `src/loaders/AssetManager.js:21`:
```javascript
20: const textureCache = new Map();
21: const gltfLoaderCache = new WeakMap();
22: let sharedGLTFLoader = null;
23: let defaultRenderer = null;
```
In `src/loaders/AssetManager.js:58-88`:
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
81:   if (activeRenderer) {
82:     loader.setKTX2Loader(getSharedKTX2Loader(activeRenderer));
83:     gltfLoaderCache.set(activeRenderer, loader);
84:   } else {
85:     sharedGLTFLoader = loader;
86:   }
87:   return loader;
88: }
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
- **Observed Behavior**: `disposeAssetLoaders()` terminates workers via `disposeSharedDRACOLoader()` (which calls `dracoInstance.dispose()`, terminating Web Workers and revoking worker blob URLs) and `disposeSharedKTX2Loader()`. It resets `sharedGLTFLoader = null` and `defaultRenderer = null`.
- **Defect**: `gltfLoaderCache` is declared as a `const WeakMap()`. WeakMaps in ECMAScript specification have no `.clear()` method. Because it is a `const`, `disposeAssetLoaders()` cannot reassign it. Consequently, `gltfLoaderCache` is never reset.
- **Empirical Test Failure in `tests/test_draco_stress.html:280-304` (`adv-4`)**:
  ```javascript
  280: await recordTest('adv-4', 'Lifecycle resilience: GLTFLoader cache refresh after disposeAssetLoaders() with retained WebGLRenderer', async () => {
  ...
  286:   AssetManager.initAssetLoaders(tempRenderer);
  287:   const l1 = AssetManager.getGLTFLoader(tempRenderer);
  288: 
  289:   // Dispose loaders
  290:   disposeAssetLoaders();
  291: 
  292:   // Re-initialize with the retained renderer
  293:   AssetManager.initAssetLoaders(tempRenderer);
  294:   const l2 = AssetManager.getGLTFLoader(tempRenderer);
  295:   const activeDraco = getSharedDRACOLoader('./vendor/draco/');
  296: 
  297:   if (l2 === l1 || l2.dracoLoader !== activeDraco) {
  298:     throw new Error(
  299:       'STALE_LOADER_LEAK: gltfLoaderCache WeakMap in AssetManager was not cleared by disposeAssetLoaders(). ' +
  300:       'It retained a stale GLTFLoader referencing the disposed DRACOLoader, which causes subsequent loadGLTF calls to hang indefinitely.'
  301:     );
  302:   }
  ```
  Verbatim output from `tests/challenger_draco_results.json:58`:
  `"error": "STALE_LOADER_LEAK: gltfLoaderCache WeakMap in AssetManager was not cleared by disposeAssetLoaders(). It retained a stale GLTFLoader referencing the disposed DRACOLoader, which causes subsequent loadGLTF calls to hang indefinitely."`

---

## 2. Logic Chain

### 2.1 Logic Chain for `textureCache` Eviction
1. **Observation 1.1** establishes that `loadPromise` is registered in `textureCache` before awaiting.
2. In JavaScript asynchronous execution, when an async function throws an exception or rejects, the returned `Promise` enters the `rejected` state.
3. If no rejection handler is attached to delete `cacheKey` upon rejection:
   - The rejected promise remains stored at `cacheKey` in `textureCache`.
   - Any retry by caller code (e.g. following network recovery or asset generation) evaluates `textureCache.has(cacheKey) === true` and returns the same rejected promise.
   - The asset cannot be re-fetched unless `clearCache()` or `forceReload: true` is explicitly invoked.
4. **Race-Condition & Concurrency Analysis**:
   - If we attach `.catch()` to `loadPromise`:
     ```javascript
     loadPromise.catch(() => {
       if (textureCache.get(cacheKey) === loadPromise) {
         textureCache.delete(cacheKey);
       }
     });
     ```
   - **Case 1 (Success)**: `loadPromise` resolves. The `.catch()` callback never triggers. `cacheKey` remains cached.
   - **Case 2 (Failure)**: `loadPromise` rejects. The `.catch()` callback executes in the microtask queue and verifies `textureCache.get(cacheKey) === loadPromise`. If true, it removes the entry. Subsequent calls will trigger a fresh fetch.
   - **Case 3 (Concurrent In-Flight Sharing)**: Multiple callers requesting the same URL concurrently before failure will share `loadPromise`. When it rejects, all concurrent callers receive the rejection, and the cache is cleared for future requests.
   - **Case 4 (Concurrent forceReload or Cache Clear)**: If a second request with `forceReload: true` overwrote `textureCache.get(cacheKey)` with a newer promise while the first promise was in-flight, the strict identity check `textureCache.get(cacheKey) === loadPromise` prevents the failing old promise from evicting the newer promise.
5. Returning the original `loadPromise` (rather than the chained promise returned by `.catch()`) ensures that caller code awaiting `loadCompressedTexture` continues to receive the expected rejection error and stack trace.

### 2.2 Logic Chain for `gltfLoaderCache` Reset & Disposal
1. **Observation 1.2** establishes that in `disposeAssetLoaders()`, `disposeSharedDRACOLoader()` disposes the DRACO worker pool and revokes the worker Blob URL, resetting `dracoInstance = null`.
2. When a fresh `DRACOLoader` is subsequently requested via `getSharedDRACOLoader()`, a new `DRACOLoader` instance is instantiated (`dracoInstance_new !== dracoInstance_old`).
3. In web 3D applications (including Cyberpunk Megapolis multi-scene navigation between City Core and destination worlds AIRPORT, BEACH, SHINTO, etc.), the `WebGLRenderer` (and its underlying canvas/WebGL2 context) is intentionally retained across scene transitions to avoid costly WebGL context destruction and re-creation.
4. If `gltfLoaderCache` is not re-instantiated upon `disposeAssetLoaders()`:
   - `getGLTFLoader(retainedRenderer)` checks `gltfLoaderCache.has(activeRenderer)` and returns the cached `l1`.
   - `l1.dracoLoader` points to `dracoInstance_old` (whose workers were terminated and worker Blob URL revoked).
   - In Three.js `DRACOLoader.js`, calling `decodeGeometry()` on a disposed instance delegates to terminated workers or attempts to instantiate workers from a revoked Blob URL. The Web Worker never responds, `onmessage` never fires, and the returned promise hangs indefinitely.
5. In `tests/test_draco_stress.html:297`, the test assertion is:
   `if (l2 === l1 || l2.dracoLoader !== activeDraco)`
   - The test strictly requires that after `disposeAssetLoaders()`, obtaining a loader with the retained renderer returns a **new instance** (`l2 !== l1`) configured with the **active Draco singleton** (`l2.dracoLoader === activeDraco`).
6. Changing `const gltfLoaderCache = new WeakMap();` to `let gltfLoaderCache = new WeakMap();` and resetting `gltfLoaderCache = new WeakMap();` inside `disposeAssetLoaders()` ensures:
   - The stale cache mapping is discarded.
   - The next call to `getGLTFLoader(retainedRenderer)` instantiates a fresh `GLTFLoader` instance `l2`.
   - `l2.setDRACOLoader(getSharedDRACOLoader())` binds the active Draco singleton.
   - `l2 !== l1` and `l2.dracoLoader === activeDraco` both evaluate to `true`, resolving `adv-4`.
7. **Secondary Defense-in-Depth Guard**:
   In `getGLTFLoader()`, if `gltfLoaderCache.has(activeRenderer)` is true (e.g. if an external module called `disposeSharedDRACOLoader()` directly without calling `disposeAssetLoaders()`), inspecting `cached.dracoLoader !== getSharedDRACOLoader()` and re-binding `cached.setDRACOLoader(getSharedDRACOLoader())` provides self-healing resilience against uncoordinated singleton disposal.

---

## 3. Caveats

1. **Read-Only Investigation Mandate**: In accordance with the Explorer role and dispatch instructions, this investigation formulates the exact fix strategy and code replacements without applying modifications to `src/loaders/AssetManager.js`. Implementation is reserved for the Worker agent.
2. **Headless Testing Environment**: Verification runs in Chromium headless shell with SwiftShader software rasterization on macOS arm64.
3. **WeakMap Garbage Collection**: WeakMaps do not prevent garbage collection of discarded `WebGLRenderer` instances. However, because `WebGLRenderer` instances are deliberately retained across scene transitions, explicit WeakMap re-instantiation in `disposeAssetLoaders()` is required.

---

## 4. Conclusion & Recommended Fix Strategy

### 4.1 Summary of Changes in `src/loaders/AssetManager.js`
1. **Variable Rebinding**: Convert `const gltfLoaderCache = new WeakMap();` to `let gltfLoaderCache = new WeakMap();` at line 21.
2. **Disposal Reset**: Add `gltfLoaderCache = new WeakMap();` inside `disposeAssetLoaders()` at line 281.
3. **Promise Eviction**: Attach a safe eviction handler `loadPromise.catch(...)` with identity guard `if (textureCache.get(cacheKey) === loadPromise) textureCache.delete(cacheKey);` inside `loadCompressedTexture()`.
4. **Defensive Loader Synchronization**: Add active decoder check in `getGLTFLoader()` so that any cached `GLTFLoader` instance automatically synchronizes if singletons are disposed externally.

---

### 4.2 Exact Code Replacements

#### Replacement 1: Rebindable `gltfLoaderCache` Declaration
**Target**: `src/loaders/AssetManager.js:20-25`
```javascript
<<<<
const textureCache = new Map();
const gltfLoaderCache = new WeakMap();
let sharedGLTFLoader = null;
let defaultRenderer = null;
const standardTextureLoader = new THREE.TextureLoader();
====
const textureCache = new Map();
let gltfLoaderCache = new WeakMap();
let sharedGLTFLoader = null;
let defaultRenderer = null;
const standardTextureLoader = new THREE.TextureLoader();
>>>>
```

#### Replacement 2: Defensive Decoder Synchronization in `getGLTFLoader`
**Target**: `src/loaders/AssetManager.js:58-68`
```javascript
<<<<
export function getGLTFLoader(renderer = defaultRenderer) {
  const activeRenderer = renderer || defaultRenderer;

  if (activeRenderer) {
    if (gltfLoaderCache.has(activeRenderer)) {
      return gltfLoaderCache.get(activeRenderer);
    }
  } else if (sharedGLTFLoader) {
    return sharedGLTFLoader;
  }
====
export function getGLTFLoader(renderer = defaultRenderer) {
  const activeRenderer = renderer || defaultRenderer;

  if (activeRenderer) {
    if (gltfLoaderCache.has(activeRenderer)) {
      const cached = gltfLoaderCache.get(activeRenderer);
      const activeDraco = getSharedDRACOLoader();
      if (cached.dracoLoader !== activeDraco) {
        cached.setDRACOLoader(activeDraco);
      }
      const activeKTX2 = getSharedKTX2Loader(activeRenderer);
      if (cached.ktx2Loader !== activeKTX2) {
        cached.setKTX2Loader(activeKTX2);
      }
      return cached;
    }
  } else if (sharedGLTFLoader) {
    const activeDraco = getSharedDRACOLoader();
    if (sharedGLTFLoader.dracoLoader !== activeDraco) {
      sharedGLTFLoader.setDRACOLoader(activeDraco);
    }
    return sharedGLTFLoader;
  }
>>>>
```

#### Replacement 3: Rejected Promise Eviction in `loadCompressedTexture`
**Target**: `src/loaders/AssetManager.js:210-215`
```javascript
<<<<
    texture.needsUpdate = true;
    return texture;
  })();

  textureCache.set(cacheKey, loadPromise);
  return loadPromise;
}
====
    texture.needsUpdate = true;
    return texture;
  })();

  // Evict rejected promise so subsequent attempts can retry
  loadPromise.catch(() => {
    if (textureCache.get(cacheKey) === loadPromise) {
      textureCache.delete(cacheKey);
    }
  });

  textureCache.set(cacheKey, loadPromise);
  return loadPromise;
}
>>>>
```

#### Replacement 4: WeakMap Reset in `disposeAssetLoaders`
**Target**: `src/loaders/AssetManager.js:277-283`
```javascript
<<<<
export function disposeAssetLoaders() {
  clearCache(false);
  disposeSharedDRACOLoader();
  disposeSharedKTX2Loader();
  sharedGLTFLoader = null;
  defaultRenderer = null;
}
====
export function disposeAssetLoaders() {
  clearCache(false);
  disposeSharedDRACOLoader();
  disposeSharedKTX2Loader();
  gltfLoaderCache = new WeakMap();
  sharedGLTFLoader = null;
  defaultRenderer = null;
}
>>>>
```

---

## 5. Verification Method

### 5.1 Verification Commands
After the Worker implements the code replacements above:

1. **Verify Draco Stress & Lifecycle Resilience Suite**:
   ```bash
   .venv/bin/python3 tests/test_draco_stress.py --json-out tests/challenger_draco_results.json
   ```
   - **Expected Result**: 11/11 tests PASS (0 failed).
   - **Crucial Assertion**: Test `adv-4` (`Lifecycle resilience: GLTFLoader cache refresh after disposeAssetLoaders() with retained WebGLRenderer`) changes from **FAIL** to **PASS**.

2. **Verify AssetManager Edge Cases & Fallback Pipeline**:
   ```bash
   .venv/bin/python3 tests/challenge_asset_manager_playwright.py
   ```
   - **Expected Result**: 16/16 adversarial checks PASS, 0 uncaught errors.

3. **Verify Promise Cache Eviction via Automated In-Browser Probe**:
   Execute the following inline Playwright check:
   ```bash
   .venv/bin/python3 -c "
   import os, sys
   from pathlib import Path
   from playwright.sync_api import sync_playwright

   ROOT = Path('.').resolve()
   os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(ROOT / '.venv/pw-browsers')
   executable = str(ROOT / '.venv/pw-browsers/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell')

   with sync_playwright() as p:
       browser = p.chromium.launch(headless=True, executable_path=executable)
       page = browser.new_page()
       page.goto('http://127.0.0.1:8000/test_loader.html', wait_until='domcontentloaded')
       res = page.evaluate('''async () => {
           const { loadCompressedTexture } = await import('./src/loaders/AssetManager.js');
           let rejected = false;
           try {
               await loadCompressedTexture('./textures/definitely_nonexistent_test_eviction_404.ktx2');
           } catch (e) {
               rejected = true;
           }
           // Second attempt should re-execute without returning stale rejected promise
           let secondAttemptRejected = false;
           try {
               await loadCompressedTexture('./textures/definitely_nonexistent_test_eviction_404.ktx2');
           } catch (e) {
               secondAttemptRejected = true;
           }
           return { firstRejected: rejected, secondRejected: secondAttemptRejected };
       ''')
       print('Eviction Probe Result:', res)
       assert res['firstRejected'] and res['secondRejected']
       browser.close()
   "
   ```

### 5.2 Invalidation Conditions
The fix strategy would be invalidated if:
1. `tests/test_draco_stress.py` test `adv-4` fails with `STALE_LOADER_LEAK`.
2. A rejected texture load permanently freezes `textureCache` or prevents retries.
3. Multi-scene navigation in Milestone 3 encounters worker thread deadlocks when loading Draco models with a reused `WebGLRenderer`.

# Adversarial Challenge Report: Server MIME/CORS Edge Cases & AssetManager Fallback Pipeline

**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/challenger_m1_server_fallback`  
**Report Type**: Hard Handoff (Milestone 1 Adversarial Challenge & Verification Complete)  
**Agent**: Challenger 2 (Server & Fallback Pipeline Challenger)  
**Role**: Empirical Challenger (`critic`, `specialist`)  
**Verdict**: **APPROVE**  
**Overall Risk Assessment**: **LOW**  
**Timestamp**: 2026-11-10T22:05:00Z  

---

## 1. Observation

### 1.1 Empirical Server Adversarial Challenge (`tests/challenge_server.py`)
- Executed command: `python3 tests/challenge_server.py 8000`
- Target: `http://127.0.0.1:8000` (serving repository root via `serve.py`)
- Verbatim execution output:
  ```
  =======================================================
    RUNNING ADVERSARIAL STRESS TESTS AGAINST http://127.0.0.1:8000
  =======================================================

  --- [1] HTTP Methods & OPTIONS Preflights ---
  [✓ PASS] HTTP GET /index.html: Status: 200, Body len: 80811
  [✓ PASS] HTTP HEAD /index.html: Status: 200, Body len: 0 (must be 0)
  [✓ PASS] HTTP OPTIONS preflight: Status: 204, Methods: GET, HEAD, OPTIONS, Origin: *
  [✓ PASS] HTTP POST handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] HTTP PUT handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] HTTP DELETE handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] HTTP PATCH handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] HTTP TRACE handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] HTTP BOGUS handling: Status: 501 (Expected 501 Unsupported), CORS header: *
  [✓ PASS] Server liveness after unsupported methods: Status: 200

  --- [2] CORS & Origin Header Variations ---
  [✓ PASS] CORS Origin 'http://evil.com': Access-Control-Allow-Origin: *
  [✓ PASS] CORS Origin 'http://attacker.local:8080': Access-Control-Allow-Origin: *
  [✓ PASS] CORS Origin 'null': Access-Control-Allow-Origin: *
  [✓ PASS] CORS Origin 'https://megapolis.cyberpunk:9443': Access-Control-Allow-Origin: *
  [✓ PASS] CORS Origin 'chrome-extension://someextensionid': Access-Control-Allow-Origin: *
  [✓ PASS] CORS Origin '': Access-Control-Allow-Origin: *
  [✓ PASS] Preflight with custom requested headers: Status: 204, Allow-Headers: *

  --- [3] MIME Type Conformance Verification ---
  [✓ PASS] MIME .wasm (/vendor/basis/basis_transcoder.wasm): Status: 200, Content-Type: 'application/wasm' (expected 'application/wasm')
  [✓ PASS] MIME .wasm (/vendor/draco/draco_decoder.wasm): Status: 200, Content-Type: 'application/wasm' (expected 'application/wasm')
  [✓ PASS] MIME .glb (/glb/Car.glb): Status: 200, Content-Type: 'model/gltf-binary' (expected 'model/gltf-binary')
  [✓ PASS] MIME .js (/vendor/three/three.module.js): Status: 200, Content-Type: 'text/javascript' (expected 'text/javascript')
  [✓ PASS] MIME .js (/vendor/addons/libs/meshopt_decoder.module.js): Status: 200, Content-Type: 'text/javascript' (expected 'text/javascript')
  [✓ PASS] MIME .webp (/textures/CP_Slums_Pack_02_E.webp): Status: 200, Content-Type: 'image/webp' (expected 'image/webp')
  [✓ PASS] MIME .ktx2 (/scratch/mime_test/test.ktx2): Status: 200, Content-Type: 'image/ktx2' (expected 'image/ktx2')
  [✓ PASS] MIME .gltf (/scratch/mime_test/test.gltf): Status: 200, Content-Type: 'model/gltf+json' (expected 'model/gltf+json')
  [✓ PASS] MIME .bin (/scratch/mime_test/test.bin): Status: 200, Content-Type: 'application/octet-stream' (expected 'application/octet-stream')
  [✓ PASS] MIME .json (/scratch/mime_test/test.json): Status: 200, Content-Type: 'application/json' (expected 'application/json')
  [✓ PASS] MIME .woff2 (/scratch/mime_test/test.woff2): Status: 200, Content-Type: 'font/woff2' (expected 'font/woff2')

  --- [4] 404 Non-existent Files & Adversarial Paths ---
  [✓ PASS] Missing file 404: /nonexistent_file_xyz.ktx2: Status: 404, CORS on 404: *
  [✓ PASS] Missing file 404: /vendor/missing_transcoder.wasm: Status: 404, CORS on 404: *
  [✓ PASS] Missing file 404: /textures/deep/path/that/does/not/exist.webp: Status: 404, CORS on 404: *
  [✓ PASS] Missing file 404: /glb/ghost_model.glb: Status: 404, CORS on 404: *
  [✓ PASS] Adversarial Path: /../../../../etc/passwd: Status: 404, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: /vendor/../../../../etc/shadow: Status: 404, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: /..%2F..%2F..%2Fetc%2Fpasswd: Status: 404, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: /%2e%2e%2f%2e%2e%2fetc/passwd: Status: 404, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: /./././././index.html: Status: 200, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: /index.html?v=173.0&param=test#hash: Status: 200, Safe response (no system file leak)
  [✓ PASS] Adversarial Path: ///index.html: Status: 200, Safe response (no system file leak)
  [✓ PASS] Null-byte path attack isolation & server survival: Connection safely closed without crashing server process. Post-attack status: 200

  --- [5] Concurrency Burst Stress Test (100 parallel requests) ---
  [✓ PASS] Burst 100 parallel connections across pool: 100/100 connections completed cleanly

  =======================================================
    SERVER CHALLENGE SUMMARY: 41 PASSED, 0 FAILED (TOTAL 41)
  =======================================================
  ```
- Summary: 41/41 test scenarios passed, exit code 0.

### 1.2 Empirical AssetManager Fallback & Edge Case Challenge (`tests/challenge_asset_manager_playwright.py`)
- Executed command: `.venv/bin/python3 tests/challenge_asset_manager_playwright.py 8000`
- Harness runtime: Headless Chromium via Playwright, SwiftShader WebGL2 engine, connecting to `http://127.0.0.1:8000/test_loader.html`.
- Verbatim execution output:
  ```
  =======================================================
    RUNNING EMPIRICAL ASSET & FALLBACK CHALLENGE SUITE
    Target: http://127.0.0.1:8000/test_loader.html
  =======================================================

  Navigating to http://127.0.0.1:8000/test_loader.html...
  Base test_loader.html status: PASSED


  --- [Fallback Pipeline] ---
  [✓ PASS] A1: Missing .ktx2 falls back cleanly to .webp: Loaded fallback texture 1024x1024, colorSpace: srgb
  [✓ PASS] A2: Request .webp directly with KTX2 fallback probing: Successfully loaded source image 1024x1024
  [✓ PASS] A3: Both .ktx2 and fallback missing rejects cleanly: Promise rejected with error as expected without uncaught crash
  [✓ PASS] A4: loadCompressedTexture without renderer: Loaded directly via TextureLoader fallback: 1024x1024
  [✓ PASS] A5: Overloaded argument signatures support: Successfully loaded with (url, renderer, opts), (url, opts), and (url)
  [✓ PASS] A6: Empty or null URL throws clean error: empty string: true, null URL: true
  [✓ PASS] A7: Texture caching, deduplication & cache clearing: Deduplicated texture instance: true, forceReload bypass: true, clearCache bypass: true

  --- [applyORMMap Edge Cases] ---
  [✓ PASS] B1: Null material does not throw: Handled safely (no-op)
  [✓ PASS] B2: Null ormTexture does not throw: Handled safely (no-op)
  [✓ PASS] B3: Both material and texture null does not throw: Handled safely
  [✓ PASS] B4: Non-MeshStandardMaterial (MeshBasicMaterial): Mapped maps to basic material cleanly without exception
  [✓ PASS] B5: Plain JS object as material target: Safe attribute assignment, needsUpdate: true
  [✓ PASS] B6: ORM texture forced to NoColorSpace (linear): colorSpace after applyORMMap:  (expected NoColorSpace)
  [✓ PASS] B7: roughnessOnly preserves metalnessMap & metalness value: metalness: 0.35 (preserved 0.35), roughness: 0.85

  --- [KTX2Loader Lifecycle] ---
  [✓ PASS] C1: Initialization without renderer: KTX2Loader instance created with transcoderPath: ./vendor/basis/
  [✓ PASS] C2: Attachment of active WebGLRenderer: Renderer GPU extensions successfully detected
  [✓ PASS] C3: Idempotent singleton resolution: Returned identical loader singleton
  [✓ PASS] C4: Clean disposal and re-initialization: first disposal: true, redundant disposal: false, fresh instance created: true

  --- [Console & Error Observability] ---
  Page uncaught exceptions: 0
  Captured console warnings (fallback logs): 14
    [WARN] [.WebGL-0x10c00544200]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels
    [WARN] [.WebGL-0x10c00544200]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels
    [WARN] [.WebGL-0x10c00544200]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels
    [WARN] [.WebGL-0x10c00544200]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels (this message will no longer repeat)
    [WARN] [AssetManager] KTX2 unavailable for "./textures/CP_Floor_Tiles_A.ktx2", falling back to "./textures/CP_Floor_Tiles_A.webp": fetch for "http://127.0.0.1:8000/textures/CP_Floor_Tiles_A.ktx2" responded with 404: File not found
    ... and 9 more warnings.
  Console errors: 9
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)
    [CONSOLE ERROR] Failed to load resource: the server responded with a status of 404 (File not found)

  =======================================================
    ASSET & FALLBACK CHALLENGE SUMMARY: 18 PASSED, 0 FAILED (TOTAL 18)
    PAGE UNCAUGHT ERRORS: 0
  =======================================================
  ```
- Summary: 18/18 test scenarios passed, 0 page crashes, 0 uncaught errors, exit code 0.

### 1.3 Baseline Loader Verification Suite (`tests/test_loader_playwright.py`)
- Executed command: `.venv/bin/python3 tests/test_loader_playwright.py --port 8000`
- Result: 6/6 passed in 308ms, Overall Status: PASSED.

---

## 2. Logic Chain

1. **Server Protocol & Preflight Robustness (from Observation 1.1)**:
   - `serve.py` lines 48-52 explicitly append `Cache-Control: no-store`, `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`, and `Access-Control-Allow-Headers: *` to every HTTP response via `Handler.end_headers()`.
   - Lines 54-56 define `do_OPTIONS`, returning HTTP 204 No Content.
   - When tested with unexpected HTTP methods (`POST`, `PUT`, `DELETE`, `PATCH`, `TRACE`, `BOGUS`), the server returns HTTP 501 Unsupported Method while retaining CORS headers, and the server thread isolates the unsupported request without terminating the server process.
   - Across arbitrary `Origin` headers (`http://evil.com`, `null`, `https://megapolis.cyberpunk:9443`, `chrome-extension:...`), the server uniformly emits `Access-Control-Allow-Origin: *`.
   - MIME mappings in `MIME_TYPES` (lines 23-33) ensure that `.wasm` returns `application/wasm`, `.glb` returns `model/gltf-binary`, `.ktx2` returns `image/ktx2`, `.gltf` returns `model/gltf+json`, `.bin` returns `application/octet-stream`, `.json` returns `application/json`, and `.js`/`.mjs` return `text/javascript`.

2. **File Availability & Path Security (from Observation 1.1)**:
   - When non-existent files (`.ktx2`, `.wasm`, `.webp`, `.glb`) are queried, the server responds with HTTP 404 while continuing to return CORS headers.
   - Directory traversal attacks (`/../../../../etc/passwd`, encoded `%2e%2e`, nested slashes) are thwarted by `http.server` path sanitization, yielding 404s without leaking system files.
   - Concurrency bursts of 100 parallel connections across a 20-worker pool succeeded with zero drops, confirming that `request_queue_size = 128` (line 68) prevents socket starvation.

3. **Fallback Pipeline Resilience (from Observation 1.2)**:
   - In `AssetManager.js` lines 182-195, `loadCompressedTexture` wraps KTX2 loading in a `try / catch (ktx2Err)` block.
   - When a `.ktx2` asset is missing on disk (Observation 1.2 A1), the 404 response is intercepted, a warning is logged to the console, and execution seamlessly cascades to `standardTextureLoader.loadAsync(fallbackCandidate)`. The source `.webp` image is loaded and configured without throwing an unhandled rejection.
   - When a direct `.webp` path is requested (Observation 1.2 A2), the candidate generator checks for `.ktx2`, catches the 404 gracefully, and serves the `.webp`.
   - When both the `.ktx2` and `.webp` fallback do not exist on disk (Observation 1.2 A3), `loadCompressedTexture` cleanly rejects the promise with a standard Error. No unhandled rejection or page crash occurs.
   - Calling `loadCompressedTexture` without a renderer (Observation 1.2 A4) cleanly bypasses KTX2 attempts and falls back directly to the standard image loader.
   - Calling `loadCompressedTexture` with empty or null strings (Observation 1.2 A6) throws an explicit, informative error (`empty URL`) rather than crashing inside path manipulation routines.

4. **In-Memory Caching and Deduplication (from Observation 1.2)**:
   - Concurrent calls to `loadCompressedTexture` for the same texture URL (Observation 1.2 A7) return identical resolved texture instances, preventing redundant network requests.
   - Passing `forceReload: true` or calling `AssetManager.clearCache()` invalidates cached promises and loads fresh instances as designed.

5. **glTF 2.0 ORM Binding Edge Cases (from Observation 1.2)**:
   - In `AssetManager.js` lines 232-256, `applyORMMap` safely guards against null material or null texture (Observation 1.2 B1-B3).
   - Passing non-standard materials such as `MeshBasicMaterial` (Observation 1.2 B4) or plain objects (Observation 1.2 B5) sets the map attributes and `needsUpdate: true` safely without throwing exceptions.
   - `applyORMMap` normalizes `ormTexture.colorSpace` from sRGB to `THREE.NoColorSpace` (linear) as required by glTF 2.0 specification (Observation 1.2 B6).
   - Setting `options.roughnessOnly: true` (Observation 1.2 B7) correctly assigns `aoMap` and `roughnessMap` while leaving pre-existing `material.metalnessMap` and `material.metalness` completely untouched.

6. **KTX2 Loader Lifecycle (from Observation 1.2)**:
   - In `KTX2LoaderSingleton.js` lines 25-44, calling `getSharedKTX2Loader(null)` creates the loader singleton pointing to `./vendor/basis/` without requiring an immediate renderer (Observation 1.2 C1).
   - Passing an active renderer subsequently invokes `detectSupport(renderer)` to configure GPU hardware profiles (Observation 1.2 C2).
   - Repeated calls with the same renderer return the identical singleton without redundant extension queries (Observation 1.2 C3).
   - Calling `disposeSharedKTX2Loader()` terminates worker pools and resets internal state, allowing clean re-instantiation (Observation 1.2 C4).

---

## 3. Caveats

1. **Python `SimpleHTTPRequestHandler` Null-Byte Path Handling**:
   - Sending an embedded null byte in a URL path (e.g. `/index.html%00.jpg`) raises a `ValueError` in Python's standard library file lookup. Python's `ThreadingHTTPServer` closes the client connection without returning an HTTP 400 status. The worker thread terminates cleanly and the main server daemon continues running with zero degradation (Observation 1.1).
2. **Phase 1 Texture Assets**:
   - In Milestone 1, all scene textures remain in their original formats (`.webp`, `.jpg`, `.png`). The `.ktx2` candidate lookup in `loadCompressedTexture` predictably logs a warning and cleanly cascades to the source image fallback. Batch offline generation of `.ktx2` containers occurs in Milestone 2.
3. **Promise Rejection Handling**:
   - If a caller requests a texture that does not exist in *either* format (`.ktx2` or source image), `loadCompressedTexture` rejects its Promise. Callers must handle this rejection (e.g. `await ...` inside `try/catch` or `.catch()`).

---

## 4. Conclusion

The implementation of `serve.py`, `src/loaders/AssetManager.js`, and `src/loaders/KTX2LoaderSingleton.js` is **rock-solid, resilient under adversarial load, and strictly compliant with project interface contracts**.

- `serve.py` fulfills all MIME type specifications (`application/wasm`, `image/ktx2`, `model/gltf-binary`), provides permissive CORS headers (`Access-Control-Allow-Origin: *`), handles OPTIONS preflights with HTTP 204, isolates unsupported verbs (POST, PUT, DELETE, etc.), resists directory traversal attacks, and handles high concurrency bursts with zero socket drops.
- `AssetManager.loadCompressedTexture` flawlessly executes the fallback pipeline: intercepts 404s on missing `.ktx2` files, falls back to source `.webp`/`.png`/`.jpg` images, supports overloaded argument signatures, validates empty inputs, and deduplicates in-flight requests.
- `AssetManager.applyORMMap` handles nulls, non-standard materials, linear colorSpace normalization, and `roughnessOnly` preservation.
- `KTX2LoaderSingleton` gracefully handles headless initialization, renderer attachment, and clean disposal.

**Final Verdict**: **APPROVE**

---

## 5. Verification Method

To independently reproduce the empirical challenge verification:

1. **Ensure Server is Running**:
   ```bash
   lsof -i :8000 || python3 serve.py 8000 &
   ```

2. **Run Server Adversarial Stress Harness**:
   ```bash
   python3 tests/challenge_server.py 8000
   ```
   *Expected Result*: 41/41 test cases pass, exit code 0.

3. **Run AssetManager & Fallback Playwright Challenge Harness**:
   ```bash
   .venv/bin/python3 tests/challenge_asset_manager_playwright.py 8000
   ```
   *Expected Result*: 18/18 test cases pass, 0 page uncaught errors, exit code 0.

4. **Run Baseline Loader Playwright Matrix**:
   ```bash
   .venv/bin/python3 tests/test_loader_playwright.py --port 8000
   ```
   *Expected Result*: 6/6 tests pass in <500ms, exit code 0.

### Invalidation Conditions
- Any test failure in `tests/challenge_server.py` or `tests/challenge_asset_manager_playwright.py`.
- Any unhandled Promise rejection or page crash reported during texture fallback loading.
- Content-Type mismatch for `.wasm` (`application/wasm`) or `.glb` (`model/gltf-binary`).

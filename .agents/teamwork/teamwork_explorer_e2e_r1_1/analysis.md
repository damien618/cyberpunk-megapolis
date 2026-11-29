# E2E Infrastructure, Environment & 4-Tier Test Architecture Analysis

**Author**: Explorer 1 (`teamwork_explorer_e2e_r1_1`) — E2E Infra & Environment Explorer  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**State Folder**: `.agents/teamwork/teamwork_explorer_e2e_r1_1`  
**Target Milestone**: T1 (Test Strategy & Architecture — `TEST_INFRA.md`)  
**Timestamp**: 2026-11-10T20:35:00Z  

---

## Executive Summary

1. Headless WebGL2 rasterization on macOS Apple Silicon is fully verified via Playwright Chromium's bundled SwiftShader Vulkan device, but passing `--use-angle=swiftshader` completely breaks ANGLE initialization (`webgl2: False`); the test harness must use `['--ignore-gpu-blocklist', '--enable-webgl']` to achieve 100% reliable WebGL2 execution.
2. `serve.py` requires immediate MIME additions (`.ktx2: image/ktx2`, `.glb: model/gltf-binary`, `.gltf: model/gltf+json`, `.wasm: application/wasm`) and CORS headers (`Access-Control-Allow-Origin: *`) to support `WebAssembly.instantiateStreaming` and cross-thread asset transfers without browser network rejections.
3. A comprehensive 4-tier test architecture (Feature Coverage, Boundary/Corner, Pairwise Combinations, Real-World Workloads) covering all 12 features from `PROJECT.md` is specified to establish an authoritative opaque-box verification contract for `TEST_INFRA.md`.

---

## 1. Playwright Execution Environment on macOS

### 1.1 Python & Playwright Runtime Verification
Direct inspection of the project virtual environment yielded the following empirical configuration:
- **Python Binary**: `.venv/bin/python3` -> Python 3.9.6 (Clang 21.0.0, arm64-apple-darwin)
- **Playwright Package**: `playwright 1.60.0` (installed in `.venv/lib/python3.9/site-packages`)
- **Pillow Package**: `Pillow 11.3.0` (installed and operational)
- **Browsers Location**: `.venv/pw-browsers/`

When invoking Playwright scripts, the environment variable must be set:
```python
import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]  # or root directory
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))
```

### 1.2 Browser Binaries: Headless Shell vs Standard Chromium
Directory inspection of `.venv/pw-browsers/` revealed two Chromium candidates:
1. **Standard Chromium**:
   - Directory: `.venv/pw-browsers/chromium-1223/chrome-mac-arm64/`
   - Binary: `Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
   - Framework Libraries: `libEGL.dylib`, `libGLESv2.dylib`, `libvk_swiftshader.dylib`, `vk_swiftshader_icd.json`
   - Default Playwright executable when calling `p.chromium.launch()`.
2. **Chromium Headless Shell**:
   - Directory: `.venv/pw-browsers/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/`
   - Binary: `chrome-headless-shell`
   - Framework Libraries: Co-located `libEGL.dylib`, `libGLESv2.dylib`, `libvk_swiftshader.dylib`, `vk_swiftshader_icd.json`

#### Empirical Startup Benchmark:
A direct benchmark measuring launch-to-evaluation latency on this macOS host showed:
- `Google Chrome for Testing`: **0.229 seconds**
- `chrome-headless-shell`: **0.161 seconds** (~30% faster startup)

**Recommendation**: Default `p.chromium.launch(headless=True)` operates transparently with Google Chrome for Testing. If `chrome-headless-shell` is available at `os.environ['PLAYWRIGHT_BROWSERS_PATH'] / 'chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'`, test runners can optionally pass `executable_path` for faster CI execution while falling back to default Chromium launch if absent.

### 1.3 The SwiftShader & ANGLE Flag Matrix (Critical Empirical Finding)

In prior scripts (e.g. `tests/resort_harness.py`), the launch arguments included:
`args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader']`

We conducted systematic empirical tests across 9 flag combinations with Playwright Chromium on this macOS host:

| Flag Combination | WebGL2 Active? | ANGLE Renderer String | Result / Status |
|---|---|---|---|
| `[]` (Default headless) | **True** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)` | PASS (Uses SwiftShader Vulkan by default) |
| `['--ignore-gpu-blocklist', '--enable-webgl']` | **True** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)` | **OPTIMAL / PASS** |
| `['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader']` | **True** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)` | PASS |
| `['--use-gl=angle', '--use-angle=vulkan']` | **True** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0)), SwiftShader driver)` | PASS |
| `['--use-angle=swiftshader']` | **False** | `None` (`getContext('webgl2')` returns `null`) | **FATAL FAILURE** |
| `['--enable-unsafe-swiftshader', '--use-angle=swiftshader']` | **False** | `None` (`getContext('webgl2')` returns `null`) | **FATAL FAILURE** |
| `['--use-gl=swiftshader']` | **False** | `None` | FAIL |
| `['--use-gl=angle', '--use-angle=metal']` | **False** | `None` (Metal backend blocked in headless shell) | FAIL |
| `['--in-process-gpu', ...]` | **False** | `None` | FAIL |

#### Root Cause Analysis:
In Chromium 122+ / modern ANGLE, SwiftShader is no longer an ANGLE backend flavor (`--use-angle=swiftshader`). Instead, SwiftShader is provided as a software Vulkan ICD driver (`libvk_swiftshader.dylib`), and ANGLE runs its `vulkan` backend on top of that SwiftShader Vulkan device.
Passing `--use-angle=swiftshader` instructs ANGLE to load an obsolete, deleted backend, causing ANGLE initialization to abort and disabling WebGL completely!

#### WebGL2 Color Accuracy Verification:
We verified WebGL2 software rasterization accuracy by creating an offscreen canvas, clearing to RGBA `(0.2, 0.4, 0.8, 1.0)`, and reading back pixels via `gl.readPixels`:
```json
{
  "success": true,
  "r": 51,
  "g": 102,
  "b": 204,
  "a": 255
}
```
Math check: $51 / 255 = 0.200$, $102 / 255 = 0.400$, $204 / 255 = 0.800$. The rasterization precision and channel alignment under SwiftShader Vulkan is exact.

#### Canonical Chromium Launch Configuration:
```python
browser = playwright.chromium.launch(
    headless=True,
    args=[
        '--ignore-gpu-blocklist',
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--disable-web-security',  # Prevents local asset CORS issues in tests
    ]
)
```

---

## 2. Dev Server (`serve.py`) Execution & HTTP Protocol

### 2.1 Current `serve.py` Architecture
Direct inspection of `serve.py` lines 1-47 reveals:
- Server class: `Server(ThreadingHTTPServer)` with `daemon_threads = True`, `allow_reuse_address = True`, and `request_queue_size = 128`.
- Handler class: `Handler(SimpleHTTPRequestHandler)` sending `Cache-Control: no-store` on `end_headers()` and filtering logs for non-2xx status codes.
- Working directory: `Path(__file__).resolve().parent`.

### 2.2 Empirical MIME Resolution Gap
Testing Python 3.9's standard library `SimpleHTTPRequestHandler.extensions_map` and `mimetypes.guess_type` revealed missing MIME mappings:

| File Extension | Default `extensions_map` | Default `mimetypes.guess_type` | Browser Default / Risk | RFC / Specification Standard |
|---|---|---|---|---|
| `.wasm` | `None` | `application/wasm` | Can fallback to `octet-stream` on some OS | `application/wasm` (RFC 9510 / Wasm spec) |
| `.ktx2` | `None` | `None` | Served as `application/octet-stream` | `image/ktx2` (Khronos KTX 2.0 spec) |
| `.glb` | `None` | `None` | Served as `application/octet-stream` | `model/gltf-binary` (glTF 2.0 IANA) |
| `.gltf` | `None` | `None` | Served as `application/octet-stream` | `model/gltf+json` (glTF 2.0 IANA) |
| `.bin` | `None` | `application/octet-stream` | `application/octet-stream` | `application/octet-stream` |
| `.json` | `None` | `application/json` | `application/json` | `application/json` |
| `.hdr` | `None` | `None` | `application/octet-stream` | `application/octet-stream` |

**Critical Browser Impact**:
1. `WebAssembly.instantiateStreaming()`: Browser engines (Chrome, Firefox, Safari) strictly reject `.wasm` if the response `Content-Type` is not `application/wasm` with `TypeError: Response has unsupported MIME type`.
2. Three.js `KTX2Loader` and `GLTFLoader`: Rely on standard `fetch()` or `XMLHttpRequest`. Incorrect MIME types can cause texture loader warnings or parsing failures in strict browser configurations.
3. CORS Restrictions: In worker threads (`DRACOLoader` and `KTX2Loader` worker pools), cross-origin or local blob fetches require explicit CORS headers (`Access-Control-Allow-Origin: *`).

### 2.3 Required `serve.py` Remediation Specification
To guarantee 100% compliant HTTP delivery across both standalone server runs and test runners:

```python
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.wasm': 'application/wasm',
        '.ktx2': 'image/ktx2',
        '.glb': 'model/gltf-binary',
        '.gltf': 'model/gltf+json',
        '.bin': 'application/octet-stream',
        '.json': 'application/json',
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.hdr': 'application/octet-stream',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', '*')
        super().end_headers()
```

### 2.4 Server Process Spawning & Lifecycle in Test Harnesses
The test runner must accommodate three execution contexts:
1. **Dedicated CI Runner**: The test script automatically spawns an in-process or background `serve.py` instance.
2. **Developer Interactive Run**: A developer already has `python3 serve.py 8000` running in another terminal window.
3. **Dynamic Ephemeral Port**: Running on port `0` to avoid conflicts on multi-tenant CI machines.

#### Server Lifecycle Management Pattern:
```python
def ensure_server(host='127.0.0.1', port=8000, root_dir=ROOT):
    """Connect to existing server or spawn managed background ThreadingHTTPServer."""
    import socket
    # Probe if port is already active
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        if s.connect_ex((host, port)) == 0:
            return None, f"http://{host}:{port}"  # External server active

    # Start managed in-process ThreadingHTTPServer on background daemon thread
    server = Server((host, port), partial(Handler, directory=str(root_dir)))
    actual_port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://{host}:{actual_port}"
```

**Graceful Termination**:
When tests complete:
- If `server` was spawned: call `server.shutdown()`, `server.server_close()`.
- Thread is marked `daemon=True`, ensuring no hanging processes if the test runner exits prematurely.

---

## 3. The 4-Tier Test Architecture Matrix across Features 1–12

To achieve complete opaque-box verification without coupling test logic to internal implementation quirks, we define an exhaustive 4-tier testing matrix covering all 12 features from `PROJECT.md § Feature Inventory`.

```
========================================================================================================
TIER 1: FEATURE COVERAGE (Functional & API Contract Verification)
TIER 2: BOUNDARY & CORNER CASES (Stress, Degradation, Fallback & Edge Scenarios)
TIER 3: PAIRWISE COMBINATORIAL TESTING (Inter-feature Interactions & Multi-Factor Compatibility)
TIER 4: REAL-WORLD WORKLOADS & STABILITY (Grand Tour, VRAM/Heap Leaks, Frame Cadence, Long-Running Runs)
========================================================================================================
```

### 3.1 Tier 1: Feature Coverage Matrix (Features 1 through 12)

| # | Feature Target | Preconditions | Execution / Probe Command | Expected Result / Assertion |
|---|---|---|---|---|
| **F1** | Three.js r173+ Upgrade | Server active | Inspect `window.THREE?.REVISION` in browser context | `THREE.REVISION === '173'`; `three/addons/` imports resolve without 404s. |
| **F2** | Basis & Draco WASM Transcoders | Vendor files staged | HTTP GET `/vendor/basis/basis_transcoder.wasm` and `/vendor/draco/draco_decoder.wasm` | Both return HTTP 200, `Content-Type: application/wasm`, valid WASM magic `\x00asm`. |
| **F3** | Import Map & MIME Updates | `index.html` updated | HTTP HEAD requests for `.wasm`, `.ktx2`, `.glb`, `.gltf` | Response headers match `image/ktx2`, `model/gltf-binary`, `application/wasm`, `Access-Control-Allow-Origin: *`. |
| **F4** | Shared Loader Singletons & AssetManager | Modules loaded | Multiple calls to `getSharedDRACOLoader()`, `getSharedKTX2Loader()`, `getGLTFLoader()` | Same singleton instance returned (`loaderA === loaderB`); worker count $\le 4$. |
| **F5** | Shinto Depth Buffer & Camera Calibration | Load `/?map=shinto` | Inspect `renderer.capabilities.logarithmicDepthBuffer` and `camera.near` / `camera.far` | `logarithmicDepthBuffer === false`, `near === 0.3`, `far === 1200`. Zero depth precision exceptions. |
| **F6** | Runtime Verification Harness (`test_loader.html`) | `test_loader.html` loaded | Poll `window.__LOADER_TEST_RESULTS__` until `status !== 'PENDING'` | `status === 'PASS'`; all 4 tests (`draco`, `ktx2_uastc`, `ktx2_etc1s`, `meshopt`) report `passed: true`. |
| **F7** | Mult-of-4 Dimension Normalization | Textures processed | Inspect dimensions of 12 normalized Monet/Matisse textures via Pillow | $(w \pmod 4 == 0)$ and $(h \pmod 4 == 0)$ for all 12 files; aspect ratio shift $\le 0.17\%$. |
| **F8** | Offline ORM Pre-Packing Tool | Pipeline executed | Inspect City, Airport, LA, Zoo materials for roughness/metalness/ao maps | `material.roughnessMap === material.metalnessMap === material.aoMap`; 0 CPU `getImageData` swizzle calls. |
| **F9** | KTX2 Texture Batch Compression Pipeline | Textures compressed | Inspect `data/textures_ktx2.json` and load UASTC (Normals/ORM) & ETC1S (Albedo) | Transcoding succeeds on SwiftShader ANGLE; valid WebGL texture handles created. |
| **F10** | GLB Optimization & Clip Stripping | Models optimized | Inspect `lion.glb` animation clips and `peacock.glb` triangle count | `lion.glb` has exactly 3 clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`), size $<3\text{ MB}$; `peacock.glb` $\le 15\text{k}$ tris. |
| **F11** | Universal 9-Scene Integration & Fallbacks | All 9 scenes loaded | Automated sweep of 9 scene URLs (`/`, `?map=airport`, `?map=beach`, `?map=cruise`, `?map=jungle`, `?map=la`, `?map=resort`, `?map=shinto`, `?map=zoo`) | All 9 scenes initialize cleanly; 0 fatal errors, 0 required asset 404s, active rendering verified. |
| **F12** | Automated Playwright Verification Suite | Test scripts staged | Execute `.venv/bin/python3 tests/test_loader_playwright.py` and `tests/verify_all_scenes.py` | Both scripts return exit code 0; emit structured JSON test summary; publish `TEST_READY.md`. |

---

### 3.2 Tier 2: Boundary & Corner Cases (Stress & Resilience)

1. **B1: Transparent Fallback on Missing `.ktx2` Texture**:
   - *Test*: Route-abort `.ktx2` network requests for a specific scene texture (simulate uncompressed legacy or missing asset).
   - *Verification*: `AssetManager.loadCompressedTexture` catches HTTP 404 and loads fallback `.webp` / `.png`. Material renders visibly without blank canvas or uncaught exception.
2. **B2: Missing WASM Transcoder Fallback & Error Containment**:
   - *Test*: Route-intercept `/vendor/basis/basis_transcoder.wasm` with HTTP 500.
   - *Verification*: KTX2Loader reports error through standard Three.js error callback; fallback mechanism triggers without crashing main thread render loop.
3. **B3: Concurrency Spikes on Worker Pools**:
   - *Test*: Issue 64 simultaneous `loadCompressedTexture` and `DRACOLoader.load` requests within 100ms.
   - *Verification*: Shared worker pool throttles to $\le 4$ web workers (`Math.min(navigator.hardwareConcurrency, 4)`); all 64 promises resolve without worker crash or out-of-memory error.
4. **B4: Non-Standard Viewport Stress**:
   - *Test*: Resize browser page across extreme viewports: 3840x2160 (4K), 3440x1440 (Ultra-wide 21:9), 375x812 (Mobile portrait), 100x100 (Sub-miniature).
   - *Verification*: Perspective projection matrices update cleanly; aspect ratio calculations produce non-NaN values; WebGL viewport adjusts without rendering distortion.
5. **B5: Near-Clip Depth Frustum Stress in Shinto**:
   - *Test*: Position camera at $z = 0.31\text{m}$ (1cm in front of near clipping plane) in Shinto courtyard and view temple roof at $z = 900\text{m}$.
   - *Verification*: Depth buffer precision prevents z-fighting; player geometry does not clip prematurely; hardware Hi-Z culling operates without artifacts.
6. **B6: Roughness-Only ORM Material Parameter Preservation**:
   - *Test*: Load material with dielectric properties (`metalness: 0`, `roughness: 0.8`).
   - *Verification*: `AssetManager.applyORMMap(mat, tex, { roughnessOnly: true })` assigns roughness and AO while maintaining `material.metalness === 0` (does not blindly set metalness to 1.0).
7. **B7: Normalized Texture Aspect Ratio Preservation**:
   - *Test*: Load Monet and Matisse normalized textures in Cruise and Resort galleries.
   - *Verification*: Texture coordinates $(u, v)$ align accurately to 3D picture frames with sub-pixel edge alignment ($<0.17\%$ geometric variation).
8. **B8: Animation Clip Fallback on Stripped GLB**:
   - *Test*: Query Zoo lion model for a stripped clip name (e.g. `Idle_02`).
   - *Verification*: Returns `undefined` or null gracefully; does not throw unhandled TypeError; active clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`) animate seamlessly.

---

### 3.3 Tier 3: Pairwise Combinatorial Testing

To ensure modernization vectors do not conflict when combined, we define four core testing factors:

| Factor | Parameter Levels |
|---|---|
| **F_Asset (Asset Compression)** | [A1: KTX2 UASTC, A2: KTX2 ETC1S, A3: Fallback WebP/PNG, A4: Meshopt GLB, A5: Draco Mesh] |
| **F_Scene (Environment)** | [S1: City Core, S2: Airport, S3: Cruise, S4: Shinto, S5: Zoo, S6: Resort] |
| **F_Client (Rendering Context)** | [C1: SwiftShader Headless, C2: High-DPI ($dpr=2$), C3: Standard-DPI ($dpr=1$), C4: Viewport Resize during load] |
| **F_Network (Delivery Conditions)** | [N1: Fast direct HTTP, N2: Throttled network (50ms latency), N3: Cache bypass (?v=timestamp), N4: Simulated 404 fallback] |

#### Key Pairwise Interaction Suites:
1. **KTX2 UASTC Normal Maps + Shinto Calibrated Depth Frustum ($A1 \times S4$)**:
   - Validates that tangent-space normal decoding from UASTC textures renders correctly without normal inversion or precision conflicts under standard depth buffer (`logarithmicDepthBuffer: false`).
2. **Pre-baked ORM Maps + Fallback WebP Albedo ($A3 \times F8$)**:
   - Validates that when a scene falls back to WebP for albedo, the glTF 2.0 ORM texture still binds correctly to roughness/metalness/ao channels without re-activating canvas swizzling loops.
3. **Draco Compressed Geometry + Meshopt Decoded Skinned Mesh ($A4 \times A5 \times S2$)**:
   - Validates that the shared worker pool manages Draco geometry decoding and Meshopt SIMD decompression concurrently across 75 animated crowd models in Airport without thread deadlock.
4. **Stripped Lion Model + Fauna Animation Controller ($F10 \times S5$)**:
   - Validates that the 3-clip stripped `lion.glb` integrates with Three.js r173 `AnimationMixer` and `fauna.js` state machine without animation action errors.
5. **Multi-Scene Sequential Navigation (Grand Tour Session Persistence) ($S1 \rightarrow S4 \rightarrow S3 \rightarrow S6$)**:
   - Validates that singleton loaders (`DRACOLoaderSingleton`, `KTX2LoaderSingleton`) persist across consecutive scene loads in the same browser session without leaking Web Workers or GPU textures.
6. **KTX2 sRGB Albedo + ACESFilmic Tone Mapping ($A2 \times C1 \times S3$)**:
   - Validates color space handling (`texture.colorSpace = THREE.SRGBColorSpace`) ensuring textures do not appear washed out or double-gamma corrected under Three.js r173 color management.

---

### 3.4 Tier 4: Real-World Workloads & Stability (Endurance & Performance)

1. **W1: 9-Scene Automated Grand Tour**:
   - Playwright navigates through all 9 environments sequentially:
     `City (/)` -> `Airport (?map=airport)` -> `Beach (?map=beach)` -> `Cruise (?map=cruise)` -> `Jungle (?map=jungle)` -> `LA (?map=la)` -> `Resort (?map=resort)` -> `Shinto (?map=shinto)` -> `Zoo (?map=zoo)`.
   - Each scene renders actively for $\ge 3$ seconds.
   - Assert: 0 fatal page errors, 0 unhandled promise rejections, 0 missing critical asset HTTP 404s.
2. **W2: VRAM & JS Heap Stability (Leak Detection)**:
   - For City Core and Cruise (highest complexity scenes), run continuous 10-second render loops.
   - Sample `performance.memory.usedJSHeapSize` and `renderer.info.memory`:
     * `renderer.info.memory.textures` must remain constant after initial asset settle.
     * `renderer.info.memory.geometries` must remain constant after initial scene build.
     * JS heap must stabilize without monotonic growth (leak-free animation loop).
3. **W3: Rendering Cadence & Canvas Readback Verification**:
   - In each scene, query `renderer.info.render.frame`:
     * Frame count must advance $>60$ frames over a 2-second sampling interval (confirming active `requestAnimationFrame` loop).
   - Sample offscreen canvas pixels via WebGL `readPixels`:
     * Validate canvas is non-blank (at least 15% of sampled pixels contain non-background color values).
4. **W4: High-Concurrency Asset Streaming Stress**:
   - Simulate rapid concurrent asset fetching against `serve.py` (simulating multiple client tabs or parallel scene assets).
   - Assert: `serve.py` connection backlog (`request_queue_size = 128`) handles all socket connections without `ERR_CONNECTION_RESET` or dropped requests.

---

## 4. Test Harness Specifications for `TEST_INFRA.md`

### 4.1 Specification for `tests/test_loader_playwright.py` (Feature 6 & Milestone T2)

#### Purpose:
Standalone, deterministic test script verifying Three.js r173+ loaders (Draco, KTX2 UASTC, KTX2 ETC1S, MeshoptDecoder) using `test_loader.html`.

#### CLI Interface:
```bash
.venv/bin/python3 tests/test_loader_playwright.py [--port 8000] [--timeout 30] [--headless]
```

#### Operational Workflow:
1. Initialize environment: `os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))`.
2. Ensure HTTP server: verify `http://127.0.0.1:{port}` is reachable; if not, spawn managed background server.
3. Launch Chromium:
   ```python
   browser = playwright.chromium.launch(
       headless=True,
       args=['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader']
   )
   ```
4. Navigate to `http://127.0.0.1:{port}/test_loader.html`.
5. Listen for `pageerror` and `console` errors.
6. Poll `window.__LOADER_TEST_RESULTS__` with timeout:
   ```python
   page.wait_for_function(
       "() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.status !== 'PENDING'",
       timeout=timeout_seconds * 1000
   )
   ```
7. Extract results JSON from page:
   - Check `results["status"] === "PASS"`.
   - Check `results["tests"]["draco"]["status"] === "PASS"`.
   - Check `results["tests"]["ktx2_uastc"]["status"] === "PASS"`.
   - Check `results["tests"]["ktx2_etc1s"]["status"] === "PASS"`.
   - Check `results["tests"]["meshopt"]["status"] === "PASS"`.
8. Format clean visual output table with durations and pass/fail badges.
9. Exit with code `0` on 100% pass, non-zero on failure.

---

### 4.2 Specification for `tests/verify_all_scenes.py` (Features 11, 12 & Milestone T3)

#### Purpose:
Comprehensive multi-scene test runner sweeping all 9 Megapolis environments, intercepting browser console events, verifying 3D canvas rendering, and asserting zero regressions.

#### CLI Interface:
```bash
.venv/bin/python3 tests/verify_all_scenes.py [--port 8000] [--duration 4] [--scenes all|city,airport,...] [--output report.json]
```

#### Scene Matrix & Entrypoints:
| Index | Scene Name | URL Path | State Global / Hook | Render Indicator |
|---|---|---|---|---|
| 1 | City Core | `/index.html` | `window.__renderer` / `window.__world` | `renderer.info.render.frame > 0` |
| 2 | Airport | `/?map=airport` | `window.__airport` | `renderer.info.render.frame > 0` |
| 3 | Beach | `/?map=beach` | `window.__beach` | `renderer.info.render.frame > 0` |
| 4 | Cruise | `/?map=cruise` | `window.__cruise` | `renderer.info.render.frame > 0` |
| 5 | Jungle | `/?map=jungle` | `window.__jungle` | `renderer.info.render.frame > 0` |
| 6 | LA Villa | `/?map=la` | `window.__villa` | `renderer.info.render.frame > 0` |
| 7 | Resort | `/?map=resort` | `window.__resort` | `renderer.info.render.frame > 0` |
| 8 | Shinto Shrine | `/?map=shinto` | `window.__shinto` | `renderer.info.render.frame > 0` |
| 9 | Zoo | `/?map=zoo` | `window.__zoo` | `renderer.info.render.frame > 0` |

#### Console & Network Event Filtering Rules:
The test harness must distinguish true fatal errors from benign headless notices:

- **Benign Whitelist (Ignored)**:
  * AudioContext autoplay notices (`The AudioContext was not allowed to start...`)
  * WebGL vendor information / ANGLE initialization notices
  * Minor font loading metrics notices
  * Favicon HTTP 404 (non-critical asset)
  * `[build]` or informational console logs
- **Fatal Blacklist (Causes Test Failure)**:
  * Any unhandled JavaScript exception (`page.on('pageerror')`)
  * Any unhandled Promise rejection (`[Unhandled Rejection]`)
  * HTTP 4xx or 5xx on critical assets (`.js`, `.wasm`, `.ktx2`, `.glb`, `.png`, `.webp`, `.bin`, `.json`)
  * WebGL context loss (`webglcontextlost`)
  * Frame rate stalls (frame counter does not advance during active duration)
  * Blank canvas (all sampled pixels equal clear color)

#### JSON Report Schema:
`verify_all_scenes.py` will emit a structured report schema:
```json
{
  "timestamp": "2026-11-10T21:00:00Z",
  "environment": {
    "python": "3.9.6",
    "playwright": "1.60.0",
    "browser": "Chromium 1223 (SwiftShader Vulkan)",
    "os": "macOS (arm64)"
  },
  "summary": {
    "total_scenes": 9,
    "passed": 9,
    "failed": 0,
    "duration_seconds": 38.4
  },
  "scenes": [
    {
      "name": "airport",
      "url": "http://127.0.0.1:8000/?map=airport",
      "status": "PASS",
      "duration_seconds": 4.2,
      "frames_rendered": 184,
      "draw_calls": 782,
      "errors": [],
      "warnings": ["AudioContext suspended"]
    }
  ]
}
```

---

## 5. Quality Gates & Sign-off Criteria for `TEST_READY.md`

`TEST_READY.md` serves as the authoritative milestone completion signal published at the repository root. It certifies that the E2E testing infrastructure is complete, operational, and verified.

### Mandatory Acceptance Criteria:
1. **Infrastructure Health**:
   - `serve.py` serves `.wasm`, `.ktx2`, `.glb` with correct MIME types and CORS headers.
   - Headless Chromium launches under Playwright with SwiftShader WebGL2 rasterization active.
2. **Loader Suite Passing**:
   - `.venv/bin/python3 tests/test_loader_playwright.py` executes and exits with code 0.
   - All 4 loader decoders (Draco, KTX2 UASTC, KTX2 ETC1S, Meshopt) report PASS.
3. **9-Scene Sweep Passing**:
   - `.venv/bin/python3 tests/verify_all_scenes.py` executes across all 9 scenes and exits with code 0.
   - Zero fatal JavaScript errors or unhandled promise rejections.
   - Zero critical asset 404s.
   - Active 3D canvas rendering and frame counter progression verified across every scene.
4. **Zero Regressions**:
   - Shinto scene renders with standard depth buffer (`logarithmicDepthBuffer: false`) and near/far calibrated at 0.3m / 1200m.
   - Scene asset fallbacks verified operational.

---

## 6. Recommendations for `TEST_INFRA.md` Authoring

The suborchestrator should author `TEST_INFRA.md` structured around the following sections:
- **§1 Executive Summary & Philosophy**: Opaque-box requirement-driven testing, zero-regression mandate.
- **§2 Environment & Runtime Architecture**: Python 3.9, Playwright 1.60.0, `.venv/pw-browsers`, SwiftShader Vulkan flag requirements, `serve.py` MIME and CORS architecture.
- **§3 Four-Tier Test Architecture**: Complete mapping of Features 1–12 across Tier 1 (Feature Coverage), Tier 2 (Boundary/Corner), Tier 3 (Pairwise Combinations), Tier 4 (Workloads/Endurance).
- **§4 Test Harness Specifications**: Technical blueprints for `tests/test_loader_playwright.py` and `tests/verify_all_scenes.py`.
- **§5 Execution Runbook & Quality Gates**: CLI commands, exit codes, filtering rules, and `TEST_READY.md` sign-off criteria.

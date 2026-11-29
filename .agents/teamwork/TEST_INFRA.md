# Cyberpunk Megapolis: Comprehensive E2E Test Strategy & Infrastructure

**Document ID**: TEST-INFRA-CYBERPUNK-2026-v1.0  
**Status**: Authoritative Test Specification  
**Scope**: Cyberpunk Megapolis Modernization (Phases 1 & 2, Milestones M1–M4, Features 1–12)  
**Target Environments**: 9 Scenes (City Core Metropolis + 8 Destination Worlds: Airport, Beach, Cruise, Jungle, LA, Resort, Shinto, Zoo)  
**Execution Runtime**: Python 3.9+, Playwright 1.60.0+, Chromium Headless Shell 1223, SwiftShader Vulkan Device, Pillow 11.3.0  

---

## 1. Executive Summary & Quality Mandate

Cyberpunk Megapolis is an unbundled vanilla ES module 3D simulation executing in modern browsers across 9 distinct open-world environments. The modernization initiative upgrades the core graphics engine to Three.js r173+, deploys shared WebAssembly loaders (Draco, KTX2 / Basis Universal, Meshopt), executes an offline asset compression pipeline (ORM channel pre-packing, multiple-of-4 dimension normalization, dual-mode KTX2 texture transcoding, and gltfpack GLB optimization), and wires all 9 scenes to active compressed assets with transparent fallbacks and zero visual or runtime regressions.

To validate this overhaul with mathematical certainty, this document defines an **opaque-box, requirement-driven 4-tier verification strategy**. The test architecture exercises the running system through standard HTTP/WASM delivery and headless browser automation, testing public contracts, observable DOM artifacts, WebGL state, network streams, and rendered framebuffer pixels without invasive test instrumentation.

### Integrity Mandate
All verification procedures and test runners specified herein must maintain real state and execute genuine logic:
- **No dummy or facade implementations**: Tests must inspect actual WebGL render loops, decoded vertex attributes, transcoded GPU texture handles, and active animation mixers.
- **No hardcoded results**: Framebuffer verification performs true channel extrema sampling and inter-frame optical flow / difference analysis via Pillow.
- **Independent Audit Readiness**: All test outputs, JSON reports, and visual proof frames are formatted for forensic audit and automated CI gating.

---

## 2. Test Environment & Architectural Foundation

```
+-----------------------------------------------------------------------------------------+
|                                    HTTP Server Tier                                     |
|  `serve.py` (ThreadingHTTPServer, port 8000, request_queue_size=128, CORS, MIME Map)    |
|  Direct In-Process Route Interception Fallback (Zero-Socket Sandbox Support)            |
+-----------------------------------------------------------------------------------------+
                                             |
                   +-------------------------+-------------------------+
                   v                                                   v
+---------------------------------------+   +-----------------------------------------------+
|      test_loader_playwright.py        |   |             verify_all_scenes.py              |
|  - Targets `test_loader.html`         |   |  - Sweeps all 9 scene environments            |
|  - Draco Worker Pool (<=4 workers)    |   |  - Verifies DOM #app canvas mount             |
|  - Basis Universal KTX2 Transcoding   |   |  - Asserts WebGL2 active & not lost           |
|  - Meshopt SIMD/WASM Attribute Decode |   |  - rAF continuous ticking cadence             |
|  - AssetManager Texture Fallback      |   |  - Pillow pixel extrema spread (>10)          |
|  - Material ORM Linear Channel Map    |   |  - Dynamic inter-frame motion diff            |
|  - Structured Console & JSON Reports  |   |  - Whitelists benign logs, fails on errors    |
+---------------------------------------+   +-----------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
|                                    Acceptance Signoff                                   |
|               Exit code 0 on all tests • Zero fatal exceptions • TEST_READY.md           |
+-----------------------------------------------------------------------------------------+
```

### 2.1 Headless Chromium Execution & SwiftShader Vulkan

Headless WebGL 2 validation on macOS requires precise browser launch arguments. Under modern Chromium (Chromium 122+ / Chromium Headless Shell 1223), ANGLE provides WebGL translation via a software Vulkan ICD driver (`libvk_swiftshader.dylib`).

#### The SwiftShader Argument Directives:
- **Mandatory Flags**:
  ```python
  args = [
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--disable-web-security',
  ]
  ```
- **Prohibited Flags**:
  - `--use-angle=swiftshader` is **strictly prohibited**. The ANGLE SwiftShader backend was deprecated and removed in Chromium 122+. Passing `--use-angle=swiftshader` on macOS forces ANGLE to look for a non-existent backend, aborting initialization and causing `canvas.getContext('webgl2')` to return `null`.
- **Target Unmasked Renderer**:
  Under verified flags, the unmasked WebGL renderer string evaluates to:
  `"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)"` with `EXT_texture_compression_bptc`, `WEBGL_compressed_texture_s3tc`, `WEBGL_compressed_texture_astc`, and `WEBGL_compressed_texture_etc` active.

### 2.2 Server Architecture, MIME Types & Cross-Origin Policies

The development server (`serve.py`) operates a multi-threaded `ThreadingHTTPServer` with `request_queue_size = 128` to prevent socket overflow when modern browsers request dozens of unbundled ES modules simultaneously.

#### Critical MIME & Header Specifications:
- `.wasm`: `application/wasm` (strictly enforced by browser `WebAssembly.instantiateStreaming`)
- `.ktx2`: `image/ktx2` (enables worker texture loaders)
- `.glb`: `model/gltf-binary`
- `.gltf`: `model/gltf+json`
- `.bin`: `application/octet-stream`
- **CORS Headers**: `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`
- **Cache Policy**: `Cache-Control: no-store` (guarantees fresh modules during live development)

### 2.3 Dual Delivery Mechanism: HTTP & Direct Route Interception

To guarantee reliable execution across diverse developer machines, multi-tenant CI workers, and restricted sandbox containers where outbound socket connects are prohibited, test runners implement dual delivery:
1. **Primary**: TCP socket connection to `http://127.0.0.1:{port}` via active `serve.py` or managed in-process `ThreadingHTTPServer`.
2. **Transparent Fallback**: In restricted socket environments (e.g. `net::ERR_ACCESS_DENIED`), test runners register Playwright `page.route` handlers mapping requested URLs directly to repository files on disk with exact MIME headers and CORS attributes. Both pathways exercise identical Three.js module code, WASM binaries, shader pipelines, and WebGL rasterization.

---

## 3. The 4-Tier Test Architecture Matrix

The test strategy is organized into four complementary tiers ensuring depth, resilience, combinatorial stability, and endurance across all 12 modernization features.

```
+-----------------------------------------------------------------------------------------+
| TIER 1: FEATURE COVERAGE                                                                |
| Direct 1:1 validation of Features 1 through 12 against explicit functional criteria     |
+-----------------------------------------------------------------------------------------+
| TIER 2: BOUNDARY & CORNER CASES                                                         |
| Edge conditions, network faults, missing assets, aspect ratio deltas, worker saturation |
+-----------------------------------------------------------------------------------------+
| TIER 3: PAIRWISE COMBINATORIAL TESTING                                                  |
| Multi-factor interactions: Asset formats x Scene environments x Display contexts        |
+-----------------------------------------------------------------------------------------+
| TIER 4: REAL-WORLD WORKLOADS & STABILITY                                                |
| Grand Tour navigation, VRAM/JS memory leak detection, continuous frame cadence          |
+-----------------------------------------------------------------------------------------+
```

---

### 3.1 Tier 1: Feature Coverage Matrix (Features 1 through 12)

Every feature in `PROJECT.md § Feature Inventory` is mapped to an automated verification target:

| Feature # | Feature Name | Target Scope | Probing Method | Pass Verification Criteria |
|---|---|---|---|---|
| **F1** | Three.js r173+ Upgrade | `vendor/three/`, `vendor/addons/` | Evaluate `THREE.REVISION` in browser context; inspect module imports. | `THREE.REVISION === '173'`. Addons (`GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `BufferGeometryUtils`) resolve with zero 404s. |
| **F2** | Basis & Draco WASM Transcoders | `vendor/basis/`, `vendor/draco/` | HTTP fetch `/vendor/basis/basis_transcoder.wasm` and `/vendor/draco/draco_decoder.wasm`. | Return HTTP 200, MIME `application/wasm`, valid binary magic header `\x00asm`. |
| **F3** | Import Map & MIME Updates | `index.html`, `serve.py` | Query server headers for `.wasm`, `.ktx2`, `.glb`, `.gltf`. | Correct MIME types returned; `Access-Control-Allow-Origin: *` present; import map maps `three`, `three/addons/`. |
| **F4** | Shared Loader Singletons & AssetManager | `src/loaders/*.js` | Repeated calls to `getSharedDRACOLoader()`, `getSharedKTX2Loader()`, `getGLTFLoader()`. | Strict reference identity (`l1 === l2`); `workerLimit <= 4`; single shared worker pool. |
| **F5** | Shinto Depth Buffer & Camera Calibration | `main-SHINTO.js` | Inspect renderer capabilities and camera clipping planes in `?map=shinto`. | `renderer.capabilities.logarithmicDepthBuffer === false`; `camera.near === 0.3`; `camera.far === 1200`. Zero depth precision artifacts. |
| **F6** | Runtime Verification Test Harness | `test_loader.html` | Poll `window.__LOADER_TEST_RESULTS__` via `tests/test_loader_playwright.py`. | `status === 'complete'`; `passed === true`; all sub-tests (WebGL2, Meshopt, Draco, KTX2, Texture Fallback, ORM) pass. |
| **F7** | Mult-of-4 Dimension Normalization | `textures/cruise-monet/`, `textures/resort-matisse/` | Inspect dimensions of 12 normalized textures via Pillow. | $(w \pmod 4 == 0)$ and $(h \pmod 4 == 0)$ for all 12 files; aspect ratio distortion $< 0.17\%$. |
| **F8** | Offline ORM Pre-Packing Tool | `tools/pack_orm.py`, scene materials | Inspect material roughness/metalness/ao channels across City, Airport, LA, Zoo. | `material.roughnessMap === material.metalnessMap === material.aoMap`; 0 runtime canvas `getImageData` swizzle loops. |
| **F9** | KTX2 Texture Batch Compression Pipeline | `data/textures_ktx2.json`, `.ktx2` assets | Load UASTC (Normals/ORM) and ETC1S (Albedo) textures via `KTX2Loader`. | Basis transcoder generates valid GPU texture handles (BC7/DXT); mipmaps intact; linear color space on ORM/Normals. |
| **F10** | GLB Optimization & Clip Stripping | `glb/` models, `models_backup/` | Inspect `lion.glb` animation clips and `peacock.glb` triangle count. | `lion.glb` contains exactly 3 clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`), size $< 3\text{MB}$; `peacock.glb` $\le 15\text{k}$ triangles. |
| **F11** | Universal 9-Scene Integration & Fallback Wiring | All 9 scene environments | Sweep all 9 URLs via `tests/verify_all_scenes.py`. | All 9 scenes initialize cleanly; 0 fatal errors; 0 required asset 404s; canvas renders non-blank frames. |
| **F12** | Automated Playwright Verification Suite | `tests/` test runners | Execute `test_loader_playwright.py` and `verify_all_scenes.py` via `.venv/bin/python3`. | Exit code 0; emit structured JSON results; write `TEST_READY.md`. |

---

### 3.2 Tier 2: Boundary & Corner Cases (Stress & Resilience)

1. **B1: Transparent Fallback on Missing or Uncompressed Assets**:
   - *Scenario*: A scene requests a `.ktx2` texture that has not yet been compressed or has been removed.
   - *Verification*: `AssetManager.loadCompressedTexture` catches the HTTP 404 transparently and immediately loads the corresponding `.webp`, `.png`, or `.jpg` fallback. The material renders without visual disruption or unhandled promise rejection.
2. **B2: WASM Transcoder Failure Containment**:
   - *Scenario*: Transcoder network request fails or returns invalid bytes.
   - *Verification*: Loader catches error in promise chain; engine continues rendering without crashing the main animation loop.
3. **B3: Worker Pool Concurrency Capping**:
   - *Scenario*: Rapid batch loading of 64 meshes and textures during initial scene burst.
   - *Verification*: `DRACOLoaderSingleton` enforces `workerLimit = Math.min(navigator.hardwareConcurrency || 4, 4)`. No more than 4 web workers are spawned simultaneously, preventing worker thread exhaustion and OOM crashes.
4. **B4: Extreme Viewport Resizing**:
   - *Scenario*: Browser window undergoes dynamic resizing across extreme resolutions: 3840x2160 (4K UHD), 3440x1440 (Ultrawide), 375x812 (Mobile portrait), and 128x128 (Thumbnail).
   - *Verification*: Canvas width and height resize dynamically; camera aspect ratio updates without `NaN` or matrix inversion failures; WebGL viewport scales smoothly.
5. **B5: Shinto Near-Plane Depth Precision Stress**:
   - *Scenario*: Player camera positions within $0.35\text{m}$ of near geometry while distant shrine roofs are visible at $1000\text{m}$.
   - *Verification*: With `logarithmicDepthBuffer: false` and near plane calibrated to $0.3\text{m}$, Hi-Z / Early-Z hardware rejection functions without depth fighting or visual flickering.
6. **B6: Roughness-Only Material Parameter Preservation**:
   - *Scenario*: Pre-baked ORM map applied to dielectric materials (e.g. painted wood or matte plastic where metalness is 0.0).
   - *Verification*: `AssetManager.applyORMMap(material, tex, { roughnessOnly: true })` assigns roughness and occlusion while preserving `material.metalness === 0.0`, rather than coercing metalness to 1.0.
7. **B7: Normalized Texture Aspect Ratio Sub-Pixel Alignment**:
   - *Scenario*: Paintings in Cruise Monet Gallery and Resort Matisse Gallery rendered on 3D quad meshes.
   - *Verification*: Texture coordinates $(u, v)$ map cleanly to normalized image dimensions with $< 0.17\%$ geometric deviation, eliminating border bleeding or pixel distortion.
8. **B8: Animation Clip Fallback on Stripped GLBs**:
   - *Scenario*: Scene script queries an animation clip that was stripped from `lion.glb` (e.g. clip #14).
   - *Verification*: Returns `undefined` or null gracefully; active clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`) animate through Three.js `AnimationMixer` with zero exceptions.

---

### 3.3 Tier 3: Pairwise Combinatorial Testing

To guarantee that modernization improvements operate seamlessly in all configurations, the testing architecture evaluates combinations across four orthogonal factors:

```
Factor 1: Asset Format [A1: KTX2 UASTC, A2: KTX2 ETC1S, A3: Fallback WebP, A4: Meshopt GLB, A5: Draco Mesh]
Factor 2: Scene Environment [S1: City Core, S2: Airport, S3: Cruise, S4: Shinto, S5: Zoo, S6: Resort]
Factor 3: Display & DPI [D1: SwiftShader Headless (dpr=1), D2: Retina (dpr=2), D3: Dynamic Resize]
Factor 4: Network Profile [N1: Direct HTTP, N2: Intercepted Route, N3: Asset 404 Fallback]
```

#### Core Interaction Scenarios:
1. **$A1 \times S4 \times D1$ (UASTC Normal Maps + Shinto Calibrated Depth Frustum)**:
   Verifies tangent-space normal vector decoding under BC7 decompression alongside standard 24-bit depth buffering. Confirms no normal inversion or depth clipping anomalies.
2. **$A3 \times F8 \times S1$ (Pre-Baked ORM Map + Fallback WebP Albedo)**:
   Verifies that when albedo falls back to legacy `.webp`, the pre-packed ORM texture correctly binds to roughness, metalness, and AO channels without invoking main-thread canvas swizzling loops.
3. **$A4 \times A5 \times S2$ (Draco Geometry + Meshopt Skinned Crowd in Airport)**:
   Verifies that the shared loader worker pool decompresses Draco-compressed geometry while Meshopt decodes animated passenger models concurrently without thread deadlock or memory corruption.
4. **$F10 \times S5 \times N1$ (Stripped Lion Model + Fauna Animation Controller in Zoo)**:
   Verifies that the 3-clip optimized `lion.glb` correctly drives the zoo wildlife state machine through Three.js r173 `AnimationMixer`.
5. **$S1 \rightarrow S4 \rightarrow S3 \rightarrow S6$ (Sequential Multi-Scene Grand Tour Navigation)**:
   Verifies that singleton loaders (`DRACOLoaderSingleton`, `KTX2LoaderSingleton`) persist and reuse worker threads and WebAssembly modules across sequential scene transitions without leaking GPU textures or memory.
6. **$A2 \times S3 \times D1$ (KTX2 sRGB Albedo + ACESFilmic Tone Mapping in Cruise)**:
   Verifies color space preservation (`texture.colorSpace = THREE.SRGBColorSpace`) under Three.js r173 color management, ensuring art gallery paintings and ballroom materials do not suffer double gamma correction.

---

### 3.4 Tier 4: Real-World Workloads & Stability

1. **W1: 9-Scene Automated Grand Tour**:
   - The test runner navigates through all 9 environments sequentially in a single automated session.
   - Each scene is observed through active rendering for $\ge 3$ seconds.
   - **Assertion**: Zero uncaught exceptions, zero fatal console errors, zero required asset 404s, continuous frame progression across all 9 worlds.
2. **W2: VRAM & JS Heap Stability (Leak Detection)**:
   - Run extended 10-second observation loops on the highest-complexity scenes (City Core and Cruise).
   - Sample `performance.memory.usedJSHeapSize` and `renderer.info.memory`:
     - `renderer.info.memory.textures` must remain flat after initial scene settle.
     - `renderer.info.memory.geometries` must remain flat after initial scene build.
     - JS heap growth must plateau without unbounded linear climb.
3. **W3: Rendering Cadence & Canvas Readback Verification**:
   - Query `requestAnimationFrame` ticks: must advance $\ge 2$ ticks over observation window under SwiftShader CPU rasterization (confirming live animation loop).
   - Pillow channel extrema spread: max difference between color channels must exceed 10 (`spread > 10`), proving non-blank 3D render.
   - Inter-frame delta analysis: Pillow `ImageChops.difference(frame0, frame1).getbbox()` must be non-None, proving dynamic motion.
4. **W4: High-Concurrency Asset Streaming Stress**:
   - Stress test server backlog handling with 50+ concurrent module and texture asset requests.
   - Confirm zero socket connection drops or `net::ERR_CONNECTION_RESET` errors.

---

## 4. Test Harness Specifications & Implementations

### 4.1 Specification: `tests/test_loader_playwright.py` (Feature 6 & Milestone T2)

#### Purpose:
Deterministic standalone test runner verifying the core loader infrastructure in `test_loader.html`:
- WebGL 2 context and GPU capabilities
- `MeshoptDecoder` initialization and SIMD/WASM readiness
- `DRACOLoaderSingleton` glb/Car.glb geometry decompression with worker limit $\le 4$
- `KTX2LoaderSingleton` transcoder configuration and GPU format profiles
- `AssetManager.loadCompressedTexture` transparent fallback pipeline
- `AssetManager.applyORMMap` channel assignment and linear color space

#### CLI Interface:
```bash
.venv/bin/python3 tests/test_loader_playwright.py [--port 8000] [--timeout 35] [--json-out results.json] [--headless]
```

#### Verification Lifecycle:
1. Initialize environment: set `PLAYWRIGHT_BROWSERS_PATH` to `.venv/pw-browsers`.
2. Probe server availability on target port; connect to existing `serve.py` or spawn managed background instance.
3. Launch Chromium using verified flags (`--ignore-gpu-blocklist`, `--enable-webgl`, `--enable-unsafe-swiftshader`).
4. Attach event listeners for `pageerror`, `console`, and `requestfailed`.
5. Navigate to `http://127.0.0.1:{port}/test_loader.html` (with transparent route fallback on socket restriction).
6. Poll `window.__LOADER_TEST_RESULTS__` until `ready === true`.
7. Assert all sub-tests reported `passed === true`.
8. Format console table report and save visual proof screenshot to `scratch/test_loader_verified.png`.
9. Return exit code `0` on complete pass, `1` on failure.

---

### 4.2 Specification: `tests/verify_all_scenes.py` (Features 11, 12 & Milestone T3)

#### Purpose:
Automated test suite executing the 9-scene sweep across Cyberpunk Megapolis:
1. **City Core**: `/index.html` (Metropolis & Level 7 Penthouse)
2. **Airport**: `/index.html?map=airport` (Terminal & Airfield)
3. **Beach**: `/index.html?map=beach` (L.A. Coastline)
4. **Cruise**: `/index.html?map=cruise` (Luxury Liner & Art Gallery)
5. **Jungle**: `/index.html?map=jungle` (Tropical Waterfall)
6. **LA**: `/index.html?map=la` (Villa & Media Lounge)
7. **Resort**: `/index.html?map=resort` (Polynesian Village & Matisse Gallery)
8. **Shinto**: `/index.html?map=shinto` (Japanese Shrine)
9. **Zoo**: `/index.html?map=zoo` (Aviary & Wildlife Enclosure)

#### CLI Interface:
```bash
.venv/bin/python3 tests/verify_all_scenes.py [--port 8000] [--duration 3] [--timeout 40] [--scenes all|city,airport,...] [--json report.json]
```

#### Verification Lifecycle per Scene:
1. Launch clean browser page context ($960 \times 540$ viewport).
2. Attach console, page error, response, and request failure listeners.
3. Navigate to scene URL and wait for DOM content load.
4. Dismiss briefing overlay by triggering `#startBtn` / `window.__startRequested` / `window.__showMenu()`.
5. Verify DOM canvas:
   - `<canvas>` element exists as child of `#app`.
   - Canvas width and height are greater than zero.
   - WebGL context is active and `gl.isContextLost() === false`.
6. Sample Frame 0 screenshot via Playwright locator and Pillow:
   - Verify non-blank framebuffer (`spread = max(e[1] - e[0] for e in extrema[:3]) > 10`).
7. Measure animation loop cadence:
   - Count `requestAnimationFrame` ticks over observation duration ($\ge 2$ ticks under CPU rasterization).
8. Sample Frame 1 screenshot and evaluate inter-frame difference:
   - Calculate `ImageChops.difference(frame0, frame1).getbbox()`.
   - Verify dynamic motion.
9. Assert zero unhandled exceptions, zero fatal console errors, zero required asset 404s.
10. Return exit code `0` on universal pass, `1` on any failure.

---

## 5. Event Classification & Filtering Rules

Headless browser automation requires strict differentiation between fatal software bugs and expected browser sandbox/audio policies.

### 5.1 Benign Whitelist (Ignored by Test Runners)
The following events are standard browser notices and do not indicate application failure:
- **Audio Autoplay Notices**:
  - `The AudioContext was not allowed to start. It must be resumed (or created) after a user gesture on the page.`
  - `audio start refused`
  - `kabuki audio failed to load` / `ballroom audio failed to load`
- **Driver & Capability Notices**:
  - `GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels`
  - `THREE.WebGLRenderer: KHR_parallel_shader_compile extension not supported.`
  - `WebGL: INVALID_OPERATION: readPixels`
- **Optional Asset Graceful Notices**:
  - `[airport] MS map missing`
  - `[airport] cabin passenger model unavailable`
  - `[beach] crowd unavailable`
  - `[cruise] guest rig` / `[cruise] ballroom guest` / `[cruise] opera guest`
- **Network Teardown Aborts**:
  - `net::ERR_ABORTED` occurring during page teardown or context disposal.
  - Source map requests (`.map`) and favicon requests (`/favicon.ico`).

### 5.2 Fatal Blacklist (Triggers Immediate Test Failure)
The presence of any of the following triggers immediate failure:
- Any uncaught JavaScript exception (`page.on('pageerror')`).
- Console errors matching `[Page Error]`, `[Unhandled Rejection]`, or `[Map loading failed]`.
- HTTP 4xx or 5xx responses for core required assets (`.js`, `.wasm`, `.ktx2`, `.glb`, `.gltf`, `.png`, `.webp`, `.bin`, `.json`).
- WebGL context loss (`webglcontextlost` or `gl.isContextLost() === true`).
- Absence or zero dimension of `#app canvas`.
- Blank framebuffer (pixel channel spread $\le 10$).
- Stalled animation loop ($0$ or $1$ rAF ticks over observation window).

---

## 6. Verification & Forensic Audit Guide

To independently execute and verify the complete E2E test suite:

```bash
# 1. Execute Loader Infrastructure Verification
.venv/bin/python3 tests/test_loader_playwright.py --timeout 35

# 2. Execute Universal 9-Scene Verification Suite
.venv/bin/python3 tests/verify_all_scenes.py --duration 3 --timeout 40

# 3. Targeted Scene Verification (e.g. Shinto and Cruise)
.venv/bin/python3 tests/verify_all_scenes.py --scenes shinto,cruise --duration 3

# 4. Generate Machine-Readable JSON Audit Artifacts
.venv/bin/python3 tests/test_loader_playwright.py --json-out test_loader_results.json
.venv/bin/python3 tests/verify_all_scenes.py --json scenes_report.json
```

**Passing Signoff Criteria**:
- Both commands exit with status code `0`.
- All 6 loader tests report `PASS`.
- All 9 scene environments report `PASS`.
- `TEST_READY.md` generated with passing timestamp and audit checksums.

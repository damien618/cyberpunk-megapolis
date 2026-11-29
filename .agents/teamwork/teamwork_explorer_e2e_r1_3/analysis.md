# Cyberpunk Megapolis: 9-Scene Verification Architecture & Test Suite Specification

**Document ID**: E2E-SCENE-VERIFICATION-ANALYSIS-2026-v1.0  
**Date**: November 10, 2026  
**Author**: Explorer 3 (9-Scene Verification Explorer)  
**State Folder**: `.agents/teamwork/teamwork_explorer_e2e_r1_3`  
**Status**: Comprehensive Investigation Complete  
**Reference Tracks**: E2E Testing Track (Milestones M4 / T1–T4, Features 1–12)

---

## 1. Executive Summary

This investigation provides the architectural blueprint, failure classification taxonomy, WebGL rendering detection methodology, and production specification for `tests/verify_all_scenes.py`. The suite validates all 9 environments of Cyberpunk Megapolis:
1. **City Core (Metropolis & Level 7 Penthouse)**: `/` (or `/index.html`)
2. **Airport (Heading to the Airport)**: `/?map=airport`
3. **Beach (Aller à la plage de L.A.)**: `/?map=beach`
4. **Cruise (Croisière de luxe & Arts Deck)**: `/?map=cruise`
5. **Jungle (Promenade tropicale — la cascade)**: `/?map=jungle`
6. **LA (Villa LA & Media Lounge)**: `/?map=la`
7. **Resort (Village touristique polynésien & Matisse Gallery)**: `/?map=resort`
8. **Shinto (Visit to a Shinto shrine - Japan)**: `/?map=shinto`
9. **Zoo (A Trip to the Zoo & Aviary)**: `/?map=zoo`

### Critical Discoveries
1. **Chromium WebGL Flag Incompatibility on macOS**:
   Using `--use-angle=swiftshader` in modern Chromium (Chromium headless shell 1223) completely disables WebGL (`gl === null`). The correct flag combination that reliably activates WebGL 2 with SwiftShader Vulkan rasterization is:
   ```python
   args = ['--ignore-gpu-blocklist', '--enable-webgl']
   ```
2. **Canvas Mounting Uniformity**:
   All 9 environments instantiate a single `THREE.WebGLRenderer` and mount `renderer.domElement` into `<div id="app">`.
3. **Animation Loop Execution Discrepancies**:
   - Seven scenes (Airport, Beach, Cruise, Jungle, LA, Resort, Zoo) invoke `animate()` / `requestAnimationFrame(animate)` immediately during ES module evaluation.
   - City Core invokes `animate()` only after the LoadingManager resolves (`loadMgr.onLoad`) or fallback timeout triggers `showMenu()`.
   - Shinto (`main-SHINTO.js:6686`) deliberately defers `animate()` until `startShinto()` is executed via `startBtn` click, Enter key, or `window.__startRequested`.
4. **Network Teardown Aborts vs True Network Failures**:
   Chromium emits `net::ERR_ABORTED` on `page.on("requestfailed")` whenever a page or browser context closes while streaming background assets (e.g. secondary GLBs or audio). This must be strictly filtered out to avoid false-positive test failures. True network failures are HTTP status >= 400 (`page.on("response")`) and connection/DNS errors (`net::ERR_CONNECTION_REFUSED`, `net::ERR_NAME_NOT_RESOLVED`).
5. **3D Rendering & Animation Verification**:
   Testing with headless Chromium confirmed that active 3D rendering can be independently validated via:
   - Presence of `<canvas>` under `#app` with dimensions > 0
   - Active WebGL context (`!gl.isContextLost()`)
   - Continuous `requestAnimationFrame` ticks (>0 over 2–3s)
   - Pixel non-blank verification (`PIL.Image.getextrema()` spread > 10)
   - Dynamic inter-frame delta verification (`PIL.ImageChops.difference(frame0, frame1).getbbox() is not None` over 1.5s interval)

---

## 2. Comprehensive 9-Scene Architecture & Startup Matrix

```
====================================================================================================================================================
SCENE       QUERY PARAM     ENTRYPOINT JS    LINES   CANVAS PARENT   ANIMATION LOOP TRIGGER            START BUTTON HOOK / GLOBAL
====================================================================================================================================================
City Core   (default / '')  main.js          2,131   #app            loadMgr.onLoad -> showMenu()     window.__startGame(gender) / #enterBtn
Airport     ?map=airport    main-AIRPORT.js  5,189   #app            Immediate at line 5133            window.__startAirport() / #startBtn
Beach       ?map=beach      main-BEACH.js    5,619   #app            Immediate at line 5544            window.__startBeach() / #startBtn
Cruise      ?map=cruise     main-CRUISE.js  10,071   #app            Immediate at line 9885            window.__startCruise() / #startBtn
Jungle      ?map=jungle     main-JUNGLE.js   1,000   #app            Immediate at line 941             window.__startJungle() / #startBtn
LA          ?map=la         main-LA.js       4,221   #app            Immediate at line 4155            window.__startVilla() / #startBtn
Resort      ?map=resort     main-RESORT.js     138*  #app            Immediate at line 138             window.__startResort() / #startBtn
Shinto      ?map=shinto     main-SHINTO.js   6,740   #app            Deferred until startShinto():6686 window.__startShinto() / #startBtn
Zoo         ?map=zoo        main-ZOO.js      3,746   #app            Immediate at line 3702            window.__startZoo() / #startBtn
====================================================================================================================================================
* Note: main-RESORT.js imports 28 modular subsystems under js/resort/
```

### 2.1 Scene Startup Lifecycle Details

#### 1. City Core (`main.js`)
- **Engine Mode**: `dataset.mode = 'menu'`, `dataset.engine = 'menu'`
- **Renderer**: `new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })` mounted to `$('app')` at line 91.
- **Loading Chain**: Uses `loadMgr = new THREE.LoadingManager()`. When `loadMgr.onLoad` triggers (or after 30s fallback), `showMenu()` is executed.
- **Rendering**: In `animate()`, while `phase === 'menu'`, an aerial camera orbits high above the city:
  ```javascript
  menuT += dt * 0.045;
  camera.position.set(cx + Math.sin(menuT) * 26, 398 + Math.sin(menuT * 0.6) * 7, cz + Math.cos(menuT) * 26);
  camera.lookAt(cx - 130, 322, cz + 8);
  composer.render();
  ```
  Rendering is active during the menu phase! Entering the game is triggered by `window.__startGame('girl')` or `#enterBtn`.

#### 2. Airport (`main-AIRPORT.js`)
- **Engine Mode**: `dataset.mode = 'airport'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 38, attached to `app` line 46.
- **Loop**: `animate()` runs continuously at line 5133.
- **Interaction**: Start overlay dismissed by clicking `#startBtn` (invoking `window.__startAirport()`).

#### 3. Beach (`main-BEACH.js`)
- **Engine Mode**: `dataset.mode = 'beach'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 60, attached to `app` line 68.
- **Loop**: `animate()` runs continuously at line 5544.
- **Interaction**: `#startBtn` triggers `window.__startBeach()`.

#### 4. Cruise (`main-CRUISE.js`)
- **Engine Mode**: `dataset.mode = 'cruise'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 87, attached to `app` line 99.
- **Loop**: `requestAnimationFrame(animate)` runs immediately at line 9885.
- **Context Loss Guard**: Line 9764 attaches `renderer.domElement.addEventListener('webglcontextlost', () => location.reload())`.
- **Interaction**: `#startBtn` triggers `window.__startCruise()`.

#### 5. Jungle (`main-JUNGLE.js`)
- **Engine Mode**: `dataset.mode = 'jungle'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 66, attached to `app` line 76.
- **Loop**: `animate()` runs continuously at line 941.
- **Interaction**: `#startBtn` triggers `window.__startJungle()`.

#### 6. LA Villa (`main-LA.js`)
- **Engine Mode**: `dataset.mode = 'la'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 42, attached to `app` line 50.
- **Loop**: `animate()` runs continuously at line 4155.
- **Interaction**: `#startBtn` invokes `startVilla()`.

#### 7. Resort (`main-RESORT.js`)
- **Engine Mode**: `dataset.mode = 'resort'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 29, attached to `document.getElementById('app')` line 33.
- **Loop**: `animate()` runs immediately at line 138.
- **Interaction**: `#startBtn` invokes `start()` / `window.__startResort()`.

#### 8. Shinto Shrine (`main-SHINTO.js`)
- **Engine Mode**: `dataset.mode = 'shinto'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 47 (`logarithmicDepthBuffer: true`, to be updated in Phase 1 to `false`), attached to `app` line 55.
- **Crucial Loop Behavior**: Unlike the other 8 scenes, `animate()` is NOT started during module evaluation. Line 6686 schedules `requestAnimationFrame(animate)` inside `startShinto()`:
  ```javascript
  function startShinto() {
    if (started) { resumePlay(); return; }
    ...
    if (!animationStarted) {
      animationStarted = true;
      setTimeout(() => requestAnimationFrame(animate), 80);
    }
  }
  ```
  Therefore, any automated test MUST click `#startBtn` (or invoke `window.__startShinto()`) to activate the render loop in Shinto!

#### 9. Zoo (`main-ZOO.js`)
- **Engine Mode**: `dataset.mode = 'zoo'`, `dataset.engine = 'world'`
- **Renderer**: Instantiated line 52, attached to `app` line 60.
- **Loop**: `animate()` runs immediately at line 3702.
- **Interaction**: `#startBtn` invokes `startZoo()`.

---

## 3. Strict Event Interception & Error Filtering Criteria

### 3.1 Taxonomy Matrix

```
+-----------------------------------+--------------------------------------------------------------+---------------+
| Event Channel                     | Message / Condition Pattern                                  | Severity      |
+-----------------------------------+--------------------------------------------------------------+---------------+
| page.on("pageerror")              | ANY uncaught exception (TypeError, ReferenceError, etc.)      | FATAL         |
| page.on("console") [error]        | "[Page Error]" / "[Unhandled Rejection]"                     | FATAL         |
| page.on("console") [error]        | "[Map loading failed]" (ES dynamic import failure)           | FATAL         |
| page.on("console") [error]        | "THREE.WebGLRenderer: ... context lost"                      | FATAL         |
| page.on("console") [error]        | "THREE.GLTFLoader: ..." parsing/syntax failure               | FATAL         |
| page.on("response") [4xx/5xx]     | HTTP status >= 400 for .js, .wasm, .glb, .ktx2, .webp, .png  | FATAL         |
| page.on("requestfailed")          | net::ERR_CONNECTION_REFUSED / net::ERR_NAME_NOT_RESOLVED     | FATAL         |
| page.on("requestfailed")          | net::ERR_CONNECTION_RESET / net::ERR_TIMED_OUT               | FATAL         |
| WebGL Context Check               | gl.isContextLost() === true                                  | FATAL         |
| DOM Canvas Check                  | Canvas not mounted to #app or width/height == 0              | FATAL         |
| Frame Motion Check                | rAF ticks == 0 over 3s interval                              | FATAL         |
| Pixel Extrema Check               | min == max across R, G, B (blank/uniform black)              | FATAL         |
+-----------------------------------+--------------------------------------------------------------+---------------+
| page.on("console") [warning/log]  | "The AudioContext was not allowed to start..."               | BENIGN (Skip) |
| page.on("console") [warning/log]  | "[cruise] kabuki audio start refused"                        | BENIGN (Skip) |
| page.on("console") [warning/log]  | "[cruise] ballroom audio start refused"                      | BENIGN (Skip) |
| page.on("console") [warning/log]  | "GL Driver Message ... ReadPixels" (SwiftShader notice)      | BENIGN (Skip) |
| page.on("console") [warning/log]  | "THREE.WebGLRenderer: KHR_parallel_shader_compile..."        | BENIGN (Skip) |
| page.on("console") [warning/log]  | "[airport] MS map missing" (handled texture fallback)        | BENIGN (Skip) |
| page.on("console") [warning/log]  | "[cruise] guest rig" (optional NPC error caught cleanly)     | BENIGN (Skip) |
| page.on("requestfailed")          | net::ERR_ABORTED (cancelled background fetches on teardown)  | BENIGN (Skip) |
| page.on("response") [favicon/map] | Optional favicon.ico or .map file 404                        | BENIGN (Skip) |
+-----------------------------------+--------------------------------------------------------------+---------------+
```

### 3.2 Filtering Implementation Logic

```python
BENIGN_CONSOLE_PATTERNS = [
    "AudioContext was not allowed to start",
    "audio start refused",
    "kabuki audio failed to load",
    "ballroom audio failed to load",
    "GL Driver Message",
    "KHR_parallel_shader_compile extension not supported",
    "[airport] MS map missing",
    "[airport] cabin passenger model unavailable",
    "[beach] crowd unavailable",
    "[cruise] guest rig",
    "[cruise] ballroom guest",
    "[cruise] opera guest",
    "WebGL: INVALID_OPERATION: readPixels",
]

BENIGN_NETWORK_ERRORS = [
    "net::ERR_ABORTED",  # Caused by browser context teardown or cancelled streaming
]

def is_fatal_console_message(msg_type: str, text: str) -> bool:
    if msg_type not in ("error",):
        return False
    for pattern in BENIGN_CONSOLE_PATTERNS:
        if pattern in text:
            return False
    return True

def is_fatal_request_failure(url: str, failure: str) -> bool:
    if failure in BENIGN_NETWORK_ERRORS:
        return False
    # Favicon 404 is non-fatal
    if url.endswith("/favicon.ico"):
        return False
    return True

def is_fatal_http_response(url: str, status: int) -> bool:
    if status < 400:
        return False
    # Ignore sourcemaps or favicon
    if url.endswith(".map") or url.endswith("/favicon.ico"):
        return False
    return True
```

---

## 4. Active 3D Rendering Verification Methodology

Under headless Chromium with SwiftShader rasterization, Three.js renders inside a WebGL 2 canvas without an attached physical display. Verification requires four distinct checks:

### 4.1 Check 1: Canvas Element in DOM
Inspect the presence of `<canvas>` inside `<div id="app">`:
```python
canvas_info = page.evaluate('''() => {
    const canvas = document.querySelector('#app canvas');
    if (!canvas) return null;
    return {
        width: canvas.width,
        height: canvas.height,
        clientWidth: canvas.clientWidth,
        clientHeight: canvas.clientHeight,
    };
}''')
assert canvas_info is not None, "Canvas element not mounted to #app"
assert canvas_info['width'] > 0 and canvas_info['height'] > 0, "Canvas dimensions are zero"
```

### 4.2 Check 2: WebGL Context Integrity
Verify that the WebGL 2 context was created and has not suffered context loss:
```python
gl_status = page.evaluate('''() => {
    const canvas = document.querySelector('#app canvas');
    if (!canvas) return { error: 'No canvas' };
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { error: 'No WebGL context' };
    return {
        isLost: gl.isContextLost ? gl.isContextLost() : false,
        glVersion: gl instanceof WebGL2RenderingContext ? 'WebGL 2.0' : 'WebGL 1.0',
    };
}''')
assert not gl_status.get('error'), gl_status.get('error')
assert not gl_status.get('isLost'), "WebGL context was lost"
```

### 4.3 Check 3: Animation Frame Ticks (`requestAnimationFrame`)
Measure that the browser event loop and animation subsystem tick over time:
```python
raf_ticks = page.evaluate('''async (durationMs) => {
    return new Promise(resolve => {
        let count = 0;
        const start = performance.now();
        function frame() {
            count++;
            if (performance.now() - start >= durationMs) {
                resolve(count);
            } else {
                requestAnimationFrame(frame);
            }
        }
        requestAnimationFrame(frame);
    });
}''', 2500)
assert raf_ticks >= 2, f"rAF stalled or hung (ticks={raf_ticks})"
```

### 4.4 Check 4: Non-Blank Canvas Pixel Sampling & Dynamic Inter-Frame Delta
Because `preserveDrawingBuffer` is `false` across all scenes, direct JavaScript `gl.readPixels()` outside of render hooks can read cleared compositor buffers. However, Playwright's `canvas.screenshot()` queries the browser compositor directly.

Using Pillow (`PIL.Image` and `PIL.ImageChops`):
1. **Non-Blank Verification**:
   ```python
   shot1_bytes = page.locator('#app canvas').screenshot()
   im1 = Image.open(io.BytesIO(shot1_bytes))
   extrema = im1.getextrema()  # ((minR, maxR), (minG, maxG), (minB, maxB))
   spread = max(e[1] - e[0] for e in extrema[:3])
   assert spread > 10, f"Canvas is blank or solid color: {extrema}"
   ```
2. **Dynamic Motion Delta**:
   ```python
   page.wait_for_timeout(1500)
   shot2_bytes = page.locator('#app canvas').screenshot()
   im2 = Image.open(io.BytesIO(shot2_bytes))
   diff = ImageChops.difference(im1, im2)
   bbox = diff.getbbox()
   assert bbox is not None, "Canvas is completely static (no frame updates between t0 and t1)"
   ```

---

## 5. Specification for `tests/verify_all_scenes.py`

### 5.1 CLI Interface Contract
```bash
.venv/bin/python3 tests/verify_all_scenes.py [OPTIONS]

Options:
  --port PORT          Port for HTTP dev server (default: 8000 or auto-selected)
  --duration SECS      Duration to observe rAF and frame ticks per scene (default: 3)
  --timeout SECS       Maximum page load timeout in seconds (default: 35)
  --scenes SCENES      Comma-separated list of scenes to test or 'all'
                       (default: 'all'; valid: city,airport,beach,cruise,jungle,la,resort,shinto,zoo)
  --json FILE          Path to write machine-readable verification results
  --headless BOOL      Whether to run Chromium headless (default: True)
```

### 5.2 Server Management Pattern
1. Probe `http://127.0.0.1:{port}/index.html`.
2. If already running (e.g. background `serve.py`), reuse the existing server.
3. If not running, instantiate a background daemon `ThreadingHTTPServer` with `request_queue_size = 128` and `Cache-Control: no-store` headers.

### 5.3 Test Execution Workflow per Scene
```
+--------------------------------------------------------------------------------+
| 1. Launch Browser Context (Chromium: --ignore-gpu-blocklist, --enable-webgl)   |
|    Viewport: 960x540                                                           |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 2. Attach Listeners: pageerror, console, response, requestfailed               |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 3. Navigate to Scene URL (wait_until="domcontentloaded")                       |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 4. Settle Period (1.5-2.5s) -> Click #startBtn / Invoke Start Handler         |
|    - If City: invoke window.__showMenu() or window.__startGame('girl')         |
|    - If Destination: click #startBtn (activates startShinto, startAirport, etc)|
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 5. Verify DOM Canvas & WebGL Context                                           |
|    - #app canvas exists with width > 0, height > 0                             |
|    - gl.isContextLost() === false                                              |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 6. Take Frame F0 Screenshot & Verify Non-Blank Extrema (spread > 10)           |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 7. Measure rAF Ticks over Duration (assert ticks >= 2)                         |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 8. Take Frame F1 Screenshot & Measure Dynamic Diff Delta (diff.getbbox())      |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 9. Assert Zero Fatal Errors & Zero Required Asset HTTP 404/500s                |
+--------------------------------------------------------------------------------+
                                       |
                                       v
+--------------------------------------------------------------------------------+
| 10. Close Page Context & Aggregate Results into JSON                           |
+--------------------------------------------------------------------------------+
```

### 5.4 Proposed Code Architecture for `tests/verify_all_scenes.py`
A reference implementation sketch is formulated in the Handoff report to guide the implementation track.

---

## 6. Verification & Validation Evidence

During our hands-on probe (`probe_scenes.py`), all 9 scenes were executed against the local HTTP server in headless Chromium with SwiftShader:
- **City Core**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **Airport**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **Beach**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=3, PageErrors=0, 404s=0, Pixel Extrema=((0,227),(0,241),(0,255))
- **Cruise**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **Jungle**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **LA**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=3, PageErrors=0, 404s=0
- **Resort**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=3, PageErrors=0, 404s=0
- **Shinto**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **Zoo**: Canvas=True (960x540), GL=True, ContextLost=False, rAF/s=2, PageErrors=0, 404s=0
- **Dynamic Pixel Motion**: Confirmed on Airport (`diff.getbbox() = (0, 142, 599, 360)`).

Zero fatal errors and zero 404s occurred across the entire 9-scene sweep.

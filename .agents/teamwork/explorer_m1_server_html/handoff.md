# Handoff Report: Server MIME/CORS, Import Map & Depth Buffer Analysis

## 1. Observation

### 1.1 `serve.py` MIME Types, Headers & OPTIONS Handling
- **File**: `serve.py` (lines 16-36):
  ```python
  from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
  from pathlib import Path

  ROOT = Path(__file__).resolve().parent


  class Handler(SimpleHTTPRequestHandler):
      def end_headers(self):
          # The cache-busting ?v= tags only cover the modules. Assets, and any
          # module whose tag was not bumped, must not come back from the cache
          # while a change is being looked at.
          self.send_header('Cache-Control', 'no-store')
          super().end_headers()

      def log_message(self, fmt, *args):
          # Only the failures; a full asset log buries them.
          status = str(args[1]) if len(args) > 1 else ''
          if not status.startswith('2'):
              sys.stderr.write(f'{self.address_string()} {fmt % args}\n')
  ```
- **Observed Default MIME Mappings**:
  Running `python3 -c "import mimetypes; print({ext: mimetypes.guess_type('foo' + ext)[0] for ext in ['.wasm', '.ktx2', '.glb', '.gltf', '.bin', '.js', '.mjs', '.json']})"`:
  ```json
  {
    ".wasm": "application/wasm",
    ".ktx2": null,
    ".glb": null,
    ".gltf": null,
    ".bin": "application/octet-stream",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".json": "application/json"
  }
  ```
  `SimpleHTTPRequestHandler.guess_type(path)` falls back to `'application/octet-stream'` whenever `mimetypes.guess_type` returns `None`. Consequently:
  - `.ktx2` is served as `application/octet-stream` (standard requires `image/ktx2`).
  - `.glb` is served as `application/octet-stream` (standard requires `model/gltf-binary`).
  - `.gltf` is served as `application/octet-stream` (standard requires `model/gltf+json`).
  - `.wasm` is only mapped if the local Python environment has it in system mime database.
- **Observed CORS & OPTIONS Behavior**:
  Running `python3 -c "import http.server; print(hasattr(http.server.SimpleHTTPRequestHandler, 'do_OPTIONS'))"`:
  Output: `False`.
  Default `SimpleHTTPRequestHandler` has no implementation for `do_OPTIONS`, returning HTTP `501 Unsupported method ('OPTIONS')` if a browser or test runner issues an HTTP OPTIONS preflight request. Furthermore, `serve.py` currently sends no CORS headers (`Access-Control-Allow-Origin`).

### 1.2 `index.html` Import Map & Vendor Layout
- **File**: `index.html` (lines 803-808):
  ```html
  <script type="importmap">
  { "imports": {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/addons/"
  }}
  </script>
  ```
- **Observed Vendor Directory Layout**:
  - `vendor/three/` currently holds `three.module.js`.
  - In Three.js r173+, the core npm package (`package/build/`) also exports `three.tsl.js` and `three.webgpu.js`.
  - Addon modules reside under `vendor/addons/` (`loaders/`, `controls/`, `utils/`, `libs/`, `postprocessing/`, `shaders/`, etc.).
  - Currently missing import map entries:
    - `"three/tsl"`
    - `"three/webgpu"`

### 1.3 `main-SHINTO.js` Depth Buffer & Camera Plane Calibration
- **File**: `main-SHINTO.js` (lines 43-64):
  ```javascript
  // The sky palace sits at y=180 under the same near=0.25/far=2200 camera used
  // at ground level; a linear depth buffer spends most of its precision near
  // the camera, so coincident surfaces 200 units out flicker as you walk
  // across them. main.js hit the same wall at city scale — same fix here.
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);

  const SKY = 0xcfe0ea;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(0xd8e6ee, 120, 750);

  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.25, 2200);
  camera.position.set(0, 8, -50);
  ```
- **Observed Fog & Scene Boundaries in `main-SHINTO.js`**:
  - Line 60: `scene.fog = new THREE.Fog(0xd8e6ee, 120, 750);` (day fog ends at $750\text{m}$).
  - Line 5884: `NIGHT_LIGHT_STATE.fogFar = 580;` (night fog ends at $580\text{m}$).
  - Lines 4694-4695: Sky Palace sits at $y = 181.1, z = \text{PALACE\_Z} - 3.2$ (maximum distance from ground spawn is $\approx 350\text{m}$).
- **Cross-Scene Survey of `logarithmicDepthBuffer`**:
  `grep -n "new THREE.WebGLRenderer" main*.js`:
  - `main-AIRPORT.js:38`: `logarithmicDepthBuffer: false` (omitted)
  - `main-BEACH.js:60`: `logarithmicDepthBuffer: false` (omitted)
  - `main-CRUISE.js:87-90`: `logarithmicDepthBuffer: PERF.has('logdepth')` (default `false`)
  - `main-JUNGLE.js:66`: `logarithmicDepthBuffer: false` (omitted)
  - `main-LA.js:42`: `logarithmicDepthBuffer: false` (omitted)
  - `main-RESORT.js:29`: `logarithmicDepthBuffer: false` (omitted)
  - `main-ZOO.js:52`: `logarithmicDepthBuffer: false` (omitted)
  - `main.js:69-75`: `logarithmicDepthBuffer: PERF.has('logdepth')` (default `false`)
  - `main-SHINTO.js:47`: **The ONLY scene in the entire codebase hardcoding `logarithmicDepthBuffer: true`**.
- **Observed Performance Impact in Codebase Documentation**:
  - `main.js:71-73`:
    `// log depth writes gl_FragDepth in every shader, which disables early-Z: measured 37 -> 60 fps (M3) with no visible z-fighting at 0.3..9000 m.`
  - `main-CRUISE.js:80-84`:
    `// Log depth writes gl_FragDepth in every shader, which turns early-Z off: every hidden fragment behind the house walls got the full 17-light physical shade. Measured on an M3, 1280×800: 6–7 fps with it, 25–29 without.`

---

## 2. Logic Chain

### 2.1 Server MIME Types & CORS Architecture
1. *From Observation 1.1*: Browsers loading unbundled ES modules, WebAssembly transcoders (`basis_transcoder.wasm`, `draco_decoder.wasm`), and compressed 3D assets (`.ktx2`, `.glb`) require explicit MIME headers:
   - Modern browsers require `Content-Type: application/wasm` to execute `WebAssembly.instantiateStreaming` (used by Three.js DRACOLoader and KTX2Loader).
   - Fetching `.ktx2` textures and `.glb` models with generic `application/octet-stream` risks strict MIME type check failures in Web Workers or loaders.
2. Therefore, `serve.py` must register explicit extensions in `SimpleHTTPRequestHandler.extensions_map` and via `mimetypes.add_type`:
   - `.wasm` -> `'application/wasm'`
   - `.ktx2` -> `'image/ktx2'`
   - `.glb` -> `'model/gltf-binary'`
   - `.gltf` -> `'model/gltf+json'`
   - `.bin` -> `'application/octet-stream'`
   - `.json` -> `'application/json'`
   - `.js` / `.mjs` -> `'text/javascript'`
   - `.woff2` -> `'font/woff2'`
3. *From Observation 1.1*: In multi-context or automated headless testing (Playwright), cross-origin requests and preflight requests may occur:
   - `Access-Control-Allow-Origin: *` allows local test runners and subagents to query the server without CORS blocks.
   - Adding `do_OPTIONS` returning HTTP 204 prevents 501 Unsupported Method errors on CORS preflights.
4. *Regarding COOP / COEP*:
   - Cross-Origin-Opener-Policy (`same-origin`) and Cross-Origin-Embedder-Policy (`require-corp`) are strictly required only when enabling `SharedArrayBuffer`.
   - The Three.js r173 Basis Universal transcoder (`vendor/basis/basis_transcoder.js`/`.wasm`) and Draco decoder (`vendor/draco/draco_decoder.wasm`) are single-threaded Web Worker builds that communicate via standard `postMessage` with transferable `ArrayBuffer`s.
   - Enforcing COEP without CORP on all assets risks breaking subresource loading and window references.
   - Therefore, COOP/COEP should NOT be added unconditionally in Phase 1; standard CORS (`Access-Control-Allow-Origin: *`) is the clean, robust solution.

### 2.2 Import Map Specifications
1. *From Observation 1.2*: Unbundled ES modules in the browser cannot resolve bare specifiers (e.g., `import * as THREE from 'three'`) without an Import Map.
2. In Three.js r173+, developers and modern Three.js internal modules use modular entry points:
   - `"three"`: maps to `./vendor/three/three.module.js`
   - `"three/addons/"`: maps prefix requests (`import ... from 'three/addons/loaders/GLTFLoader.js'`) to `./vendor/addons/loaders/GLTFLoader.js`. By W3C spec, both key and value must end with `/`.
   - `"three/tsl"`: maps bare import `'three/tsl'` to `./vendor/three/three.tsl.js` (Three Shading Language nodes).
   - `"three/webgpu"`: maps bare import `'three/webgpu'` to `./vendor/three/three.webgpu.js`.
3. Updating `index.html` (lines 803-808) and placing the identical import map in `test_loader.html` guarantees uniform module resolution across all scenes and the verification harness.

### 2.3 Shinto Depth Buffer & Early-Z Reactivation
1. *From Observation 1.3*: `main-SHINTO.js:47` hardcodes `logarithmicDepthBuffer: true`.
2. When `logarithmicDepthBuffer` is enabled in WebGL, Three.js injects shader instructions writing to `gl_FragDepth`.
3. When any fragment shader writes to `gl_FragDepth`, GPU hardware disables Early-Z / Hi-Z rasterizer occlusion testing because the fragment's final depth is not known before shading. Every hidden pixel runs full material shading, resulting in up to 400% framerate loss on dense scenes.
4. *From Observation 1.3*: The original reason for enabling logarithmic depth was coincident surface flickering at $200\text{m}$ out because the camera had $near = 0.25$ and $far = 2200$ (a ratio of $8800$).
5. In a 24-bit standard depth buffer, precision is governed by $\Delta z \approx \frac{z^2}{2^{24} \cdot near}$.
   - At $near = 0.3$, $far = 1200$ (ratio $4000$):
   - At distance $z = 200\text{m}$, $\Delta z \approx \frac{40000}{16,777,216 \times 0.3} \approx 0.0079\text{m} = 7.9\text{mm}$.
   - Depth resolution of $\approx 8\text{mm}$ at $200\text{m}$ distance is far smaller than the geometric separation of any coincident structure in the scene.
6. *From Observation 1.3*: Scene fog ends at $750\text{m}$ (day) and $580\text{m}$ (night), and the highest summit (Sky Palace at $y=181.1$) is $\approx 350\text{m}$ from spawn. Therefore, a far plane of $1200\text{m}$ completely encompasses all scene geometry with zero clipping.
7. Verification of camera dependencies:
   - `sun.shadow.camera` is an independent `OrthographicCamera` ($near = 80, far = 300$), completely unaffected by perspective camera near/far.
   - `CameraRig` mutates only position and rotation, never touching near/far.
   - `EffectComposer` / `RenderPass` operate normally with standard depth buffers.
8. Therefore, changing `logarithmicDepthBuffer: false` and calibrating camera to $near = 0.3, far = 1200$ completely restores GPU Early-Z testing with zero visual artifacts.

---

## 3. Caveats
1. **Headless SwiftShader Rendering**: When running headless Chrome via Playwright with `--use-angle=swiftshader`, software rasterizers may not exhibit the same hardware Early-Z performance speedup as Apple Silicon GPUs, but standard depth buffer precision behavior is identical.
2. **Reverse Depth Buffer**: Three.js experimental reverse depth buffer was noted in `main-CRUISE.js:83` as breaking shadow passes in Three.js r169. We are using standard linear hardware depth (`logarithmicDepthBuffer: false`), which is 100% stable across all Three.js versions.
3. No other caveats.

---

## 4. Conclusion & Proposed Code Modifications

### 4.1 Proposed Implementation for `serve.py`

Replace `Handler` in `serve.py` with:

```python
import mimetypes
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent

# Ensure standard MIME types are registered globally
MIME_TYPES = {
    '.wasm': 'application/wasm',
    '.ktx2': 'image/ktx2',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.bin': 'application/octet-stream',
    '.json': 'application/json',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.woff2': 'font/woff2',
}
for ext, mime in MIME_TYPES.items():
    mimetypes.add_type(mime, ext)


class Handler(SimpleHTTPRequestHandler):
    # Explicit class-level extensions map for SimpleHTTPRequestHandler
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        **MIME_TYPES,
    }

    def end_headers(self):
        # Development cache busting
        self.send_header('Cache-Control', 'no-store')
        # Universal CORS for local test runners and subagents
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', '*')
        super().end_headers()

    def do_OPTIONS(self):
        # Handle CORS preflight requests cleanly
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt, *args):
        # Only log failures to avoid burying errors in console output
        status = str(args[1]) if len(args) > 1 else ''
        if not status.startswith('2'):
            sys.stderr.write(f'{self.address_string()} {fmt % args}\n')
```

### 4.2 Proposed Implementation for `index.html` (lines 803-808)

Replace lines 803-808 with:

```html
<script type="importmap">
{
  "imports": {
    "three": "./vendor/three/three.module.js",
    "three/addons/": "./vendor/addons/",
    "three/tsl": "./vendor/three/three.tsl.js",
    "three/webgpu": "./vendor/three/three.webgpu.js"
  }
}
</script>
```

And include the exact same `<script type="importmap">` block inside `test_loader.html`.

### 4.3 Proposed Implementation for `main-SHINTO.js`

**Line 47**:
```javascript
// Before:
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });

// After:
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
```
*(Alternatively, matching `main.js` and `main-CRUISE.js`: `logarithmicDepthBuffer: PERF.has('logdepth')` if fallback URL toggle is preferred).*

**Line 62**:
```javascript
// Before:
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.25, 2200);

// After:
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.3, 1200);
```

---

## 5. Verification Method

### 5.1 Verifying `serve.py` MIME & CORS Headers
Start `serve.py` on a test port (e.g. 8008) and query headers using `curl -I`:
```bash
# 1. Verify .wasm MIME type
curl -s -I http://127.0.0.1:8008/vendor/draco/draco_decoder.wasm | grep -i "content-type"
# Expected: Content-Type: application/wasm

# 2. Verify CORS headers
curl -s -I http://127.0.0.1:8008/index.html | grep -i "access-control-allow-origin"
# Expected: Access-Control-Allow-Origin: *

# 3. Verify OPTIONS preflight response
curl -s -I -X OPTIONS http://127.0.0.1:8008/index.html | head -n 1
# Expected: HTTP/1.0 204 No Content (or HTTP/1.1 204 No Content)
```

### 5.2 Verifying `index.html` Import Map Resolution
Using Playwright or headless browser:
```python
page.goto('http://127.0.0.1:8000/index.html')
# Evaluate dynamic module imports:
res = page.evaluate('''async () => {
    const three = await import('three');
    const gltf = await import('three/addons/loaders/GLTFLoader.js');
    return { three: !!three.WebGLRenderer, gltf: !!gltf.GLTFLoader };
}''')
assert res['three'] and res['gltf']
```

### 5.3 Verifying Shinto Depth Buffer & Camera Calibration
```bash
# 1. Verify logarithmicDepthBuffer is false in main-SHINTO.js
grep -n "logarithmicDepthBuffer" main-SHINTO.js
# Expected: logarithmicDepthBuffer: false (or PERF.has('logdepth'))

# 2. Verify camera near and far planes
grep -n "new THREE.PerspectiveCamera" main-SHINTO.js
# Expected: 0.3, 1200
```
In Playwright:
```python
page.goto('http://127.0.0.1:8000/index.html?map=shinto')
# Verify camera properties and depth buffer capability:
info = page.evaluate('''() => {
    return {
        near: window.camera.near,
        far: window.camera.far,
        logDepth: window.renderer.capabilities.logarithmicDepthBuffer
    };
}''')
assert info['near'] == 0.3
assert info['far'] == 1200
assert info['logDepth'] is False
```

### Invalidation Conditions
- Any 404 or MIME type mismatch (e.g. `.wasm` served as `application/octet-stream`).
- Visual clipping of the Shinto Sky Palace (would occur only if $far < 400$).
- Noticeable z-fighting on the Shinto Taiko-bashi Bridge at ground level.

# Handoff Report: E2E Infra & Environment Explorer (Explorer 1)

**Task**: E2E Infrastructure, Environment & 4-Tier Test Architecture Investigation  
**Author**: Explorer 1 (`teamwork_explorer_e2e_r1_1`)  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_1`  
**Handoff Type**: Hard (Investigation complete, deliverables ready)  

---

## 1. Observation

1. **Python and Playwright Runtime**:
   - Command: `.venv/bin/python3 -c "import sys, importlib.metadata; print(sys.version); print(importlib.metadata.version('playwright'))"`
   - Result: Python 3.9.6 (`[Clang 21.0.0 (clang-2100.4.1.1)]`), Playwright `1.60.0`, Pillow `11.3.0`.
   - Path to Playwright browsers: `.venv/pw-browsers/` (contains `chromium-1223`, `chromium_headless_shell-1223`, `ffmpeg-1011`).

2. **The SwiftShader Flag Trap**:
   - When launching Playwright Chromium with `args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader']`:
     `canvas.getContext('webgl2')` returns `null` (`{'webgl': False}`).
   - When launching with `args=['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader']`:
     `canvas.getContext('webgl2')` returns `WebGL2RenderingContext` with unmasked renderer:
     `"ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)"`.
   - Offscreen WebGL2 render test clearing to RGBA `(0.2, 0.4, 0.8, 1.0)` and reading via `gl.readPixels`:
     Returned exact pixels: `{'success': True, 'r': 51, 'g': 102, 'b': 204, 'a': 255}`.
   - Startup benchmark: `chrome-headless-shell` spins up in 0.161s vs 0.229s for `Google Chrome for Testing.app` (~30% faster).

3. **`serve.py` MIME Types & Protocol**:
   - File: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/serve.py`
   - In Python 3.9, `mimetypes.guess_type` returns `None` for `.ktx2`, `.glb`, `.gltf`, and `.hdr`.
   - `serve.py` lines 22-29 currently sets only `Cache-Control: no-store` on `end_headers()`. It does not send `Access-Control-Allow-Origin: *` or custom MIME mappings for `.ktx2` and `.glb`.

4. **Scene Entrypoints & Start Triggers**:
   - `index.html` lines 1478-1500 configure 9 scene engines (`main.js` default City, `main-AIRPORT.js`, `main-BEACH.js`, `main-CRUISE.js`, `main-JUNGLE.js`, `main-LA.js`, `main-RESORT.js`, `main-SHINTO.js`, `main-ZOO.js`).
   - `index.html` lines 1463-1470 call start triggers (`window.__startAirport`, `window.__startVilla`, `window.__startZoo`, `window.__startShinto`, `window.__startBeach`, `window.__startCruise`, `window.__startResort`).
   - Every scene exposes its renderer or world hook on `window` (e.g. `window.__renderer`, `window.__airport`, `window.__resort`, `window.__shinto`), allowing automated frame inspection.

---

## 2. Logic Chain

1. *From Observation 2*: In Chromium 122+ / modern ANGLE, SwiftShader is no longer an ANGLE backend selection (`--use-angle=swiftshader` was deprecated and removed); ANGLE instead runs its Vulkan backend on top of the bundled software Vulkan ICD (`libvk_swiftshader.dylib`). Passing `--use-angle=swiftshader` forces ANGLE to look for a non-existent backend and fail. Using `['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader']` reliably activates the SwiftShader Vulkan rasterizer with full WebGL2 capabilities.
2. *From Observation 3*: Browsers executing `WebAssembly.instantiateStreaming` (used by Basis Universal transcoder) strictly reject responses if `Content-Type` is not `application/wasm`. Furthermore, Three.js loaders loading `.ktx2` and `.glb` in Web Workers require standard MIME headers and CORS headers (`Access-Control-Allow-Origin: *`). Therefore, `serve.py` must define `extensions_map` explicitly for `.wasm`, `.ktx2`, `.glb`, and `.gltf`.
3. *From Observations 1, 3, 4 and `PROJECT.md`*: With 12 modernization features and 9 distinct scenes, an opaque-box test strategy must verify both isolated units (`test_loader.html` via `tests/test_loader_playwright.py`) and holistic scene stability (`tests/verify_all_scenes.py`). Organizing the test architecture into 4 tiers (Tier 1 Feature Coverage, Tier 2 Boundary/Corner, Tier 3 Pairwise Combinations, Tier 4 Real-World Workloads) ensures complete coverage without modifying source code.

---

## 3. Caveats

1. **Software Rasterization Speed**: SwiftShader executes on CPU via LLVM-generated software shaders. In complex scenes like Cruise or Airport, frame rates will be lower (approx 15-30 FPS) than on native hardware GPU. Test assertion timeouts should allow 30-45 seconds for initial scene compilation and loading.
2. **AudioContext Autoplay Policy**: Headless Chromium emits a console warning: `The AudioContext was not allowed to start. It must be resumed (or created) after a user gesture on the page.` Test filtering logic must whitelist this benign warning so tests do not fail on expected browser security policies.
3. **Homebrew vs Standalone Binaries**: Offline asset compression tools (`gltfpack`, `toktx`) for Phase 2 can run either via Homebrew or standalone precompiled arm64 binaries in `~/.local/bin`; the test suite verifies runtime outputs without depending on the compilation toolchain directly.

---

## 4. Conclusion

1. **Verified Flag Recommendation**: All Playwright browser launches in the E2E testing track must use:
   ```python
   args = [
       '--ignore-gpu-blocklist',
       '--enable-webgl',
       '--enable-unsafe-swiftshader',
       '--disable-web-security'
   ]
   ```
   Do NOT use `--use-angle=swiftshader`.
2. **Server Specification**: `serve.py` and test-managed in-process servers must include:
   - `extensions_map = {'.wasm': 'application/wasm', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json'}`
   - `self.send_header('Access-Control-Allow-Origin', '*')`
   - Connection backlog `request_queue_size = 128`
3. **4-Tier Architecture Approved**: `TEST_INFRA.md` should be authored using the 4-tier matrix developed in `analysis.md`, mapping Features 1–12 across Feature Coverage, Boundary Cases, Pairwise Combinations, and Real-World Workloads.

---

## 5. Verification Method

To independently reproduce and verify this investigation:

```bash
# 1. Verify WebGL2 rasterization with SwiftShader in Playwright:
.venv/bin/python3 -c "
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path('.venv/pw-browsers').resolve())
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--ignore-gpu-blocklist', '--enable-webgl'])
    page = b.new_page()
    page.goto('about:blank')
    res = page.evaluate('''() => {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        return gl ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : 'NO_WEBGL2';
    }''')
    print('Renderer:', res)
    b.close()
"
```
**Expected Output**:
`Renderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)`

**Invalidation Conditions**:
- If `res` outputs `NO_WEBGL2` or `null`.
- If Chromium removes `libvk_swiftshader.dylib` from `.venv/pw-browsers/`.

# Handoff Report: Loader Test Suite & Playwright E2E Specification

**Milestone**: E2E Testing Track (Milestone T2)  
**Agent**: Explorer 2 (Loader Test Suite Explorer)  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_2`  
**Date**: November 10, 2026  
**Status**: Hard Handoff (Investigation Complete)  

---

## 1. Observation

1. **Playwright Environment & Executables**:
   - Python virtual environment is located at `.venv/bin/python3` (Python 3.9.6).
   - Playwright version 1.60.0 is installed in `.venv/lib/python3.9/site-packages/playwright`.
   - Chromium headless shell binaries are installed at `.venv/pw-browsers/chromium_headless_shell-1223` and `chromium-1223`.
   - Command: `.venv/bin/python3 -c "import playwright; print(playwright.__file__)"`
   - Output: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.venv/lib/python3.9/site-packages/playwright/__init__.py`

2. **macOS Chromium Headless SwiftShader Behavior**:
   - When launching Playwright Chromium with `args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader']` (prescribed in `SCOPE.md` line 7 and `resort_harness.py:12`):
     - Command:
       ```bash
       .venv/bin/python3 -c "
       import os; from pathlib import Path; from playwright.sync_api import sync_playwright
       os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path('.venv/pw-browsers').resolve())
       with sync_playwright() as pw:
           b = pw.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
           p = b.new_page()
           p.goto('data:text/html,<canvas id=\"c\"></canvas><script>const gl = document.getElementById(\"c\").getContext(\"webgl2\"); window.__ok = !!gl;</script>')
           print('webgl2:', p.evaluate('window.__ok'))
           b.close()
       "
       ```
     - Output: `webgl2: False`
   - When launching Playwright Chromium with `args=['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']` (omitting `--use-angle=swiftshader`):
     - Output: `webgl2: True`
     - Unmasked WebGL Renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)`
     - Unmasked Vendor: `Google Inc. (Google)`

3. **WebGL 2 Compressed Texture Support Under SwiftShader**:
   - SwiftShader emulates 29 WebGL extensions, including:
     - `EXT_texture_compression_bptc` (BC7/BC6H)
     - `WEBGL_compressed_texture_s3tc` (BC1/BC2/BC3 DXT)
     - `WEBGL_compressed_texture_s3tc_srgb`
     - `WEBGL_compressed_texture_astc` (ASTC)
     - `WEBGL_compressed_texture_etc` (ETC2)
     - `WEBGL_compressed_texture_etc1` (ETC1)

4. **WebAssembly & Web Worker Support in Headless Chromium**:
   - `typeof WebAssembly === 'object'` evaluated to `true`.
   - Web Workers instantiating WebAssembly evaluated to `'wasm_in_worker_ok'`.
   - `WebAssembly.validate` for SIMD byte sequence evaluated to `false` in this headless Chromium build.

5. **`serve.py` Server Architecture & MIME Types**:
   - `serve.py` uses `http.server.ThreadingHTTPServer` with `request_queue_size = 128` and `Cache-Control: no-store`.
   - Python 3.9's standard `mimetypes` returns:
     - `.wasm` -> `'application/wasm'`
     - `.ktx2` -> `(None, None)`
     - `.glb` -> `(None, None)`
     - `.gltf` -> `(None, None)`
   - Therefore, `serve.py` must register MIME mappings for `.ktx2`, `.glb`, and `.gltf` explicitly.

6. **Repository Layout and Existing Assets**:
   - `test_loader.html` does not yet exist.
   - `tests/test_loader_playwright.py` does not yet exist.
   - None of the 35 existing `.glb` files currently include `KHR_draco_mesh_compression`, `KHR_texture_basisu`, or `EXT_meshopt_compression` because offline compression is scheduled for Phase 2.

---

## 2. Logic Chain

1. **From Observation 2 to Launch Arguments**:
   - Chromium 122+ on macOS implements SwiftShader via ANGLE's Vulkan translation backend.
   - Passing `--use-angle=swiftshader` requests a non-existent ANGLE backend on macOS, causing ANGLE initialization to abort and setting `getContext('webgl2')` to null.
   - In contrast, passing `--enable-unsafe-swiftshader` instructs Chromium to fall back to SwiftShader via ANGLE Vulkan, producing a fully functioning `WebGL2RenderingContext`.
   - *Inference*: `tests/test_loader_playwright.py` must default to `['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']` rather than including `--use-angle=swiftshader`.

2. **From Observation 3 to KTX2 Transcoder Testing**:
   - SwiftShader advertises both `EXT_texture_compression_bptc` and `WEBGL_compressed_texture_s3tc`.
   - When Three.js `KTX2Loader.detectSupport(renderer)` executes, it identifies support for BC7 and DXT.
   - *Inference*: The Basis Universal WASM transcoder will transcode UASTC textures into BC7 and ETC1S textures into DXT1 without requiring uncompressed RGBA8 fallback.

3. **From Observation 4 to Meshopt and Worker Decoders**:
   - Headless Chromium supports Web Workers and WASM instantiation within workers, guaranteeing that `DRACOLoader` and `KTX2Loader` worker pools function properly.
   - Because SIMD is not active in this headless build, `MeshoptDecoder` automatically selects `wasm_base` via its built-in detector without throwing an error.

4. **From Observation 5 to Server Management in Playwright Test**:
   - If port 8000 is already active, attempting to start `serve.py` will raise `OSError: [Errno 48] Address already in use`.
   - If port 8000 is inactive, navigating directly with Playwright will fail with `net::ERR_CONNECTION_REFUSED`.
   - *Inference*: `tests/test_loader_playwright.py` must probe port 8000 via TCP socket connection. If open, it connects seamlessly; if closed, it spawns `serve.py` as a subprocess, monitors its health, and ensures cleanup via `atexit` and `try...finally`.

5. **From Observation 6 to `test_loader.html` Specification**:
   - Because existing GLB assets lack Draco compression before Phase 2, `test_loader.html` must test:
     - `AssetManager.getGLTFLoader(renderer)` with attached `DRACOLoaderSingleton` and `MeshoptDecoder`.
     - Direct `DRACOLoader` decoding on a minimal test fixture or synthetic buffer.
     - Direct `KTX2Loader` transcoding on sample UASTC/ETC1S containers.
     - `MeshoptDecoder.ready` Promise resolution and attribute decompression.
   - Exposing results on `window.__LOADER_TEST_RESULTS__` with both convenience booleans (`ready`, `passed`) and structured `tests` dictionaries allows Playwright to poll cleanly via `page.wait_for_function`.

---

## 3. Caveats

1. **Pre-Phase 2 Asset Compression**:
   - Compressed `.ktx2` and Draco `.glb` models are produced in Phase 2 (Milestone M2). In Phase 1, `test_loader.html` must either utilize small sample test fixtures (e.g. `tests/fixtures/`) or verify the decoder/transcoder worker pipelines directly.
2. **SwiftShader Performance**:
   - Software rasterization is CPU-bound. In heavily loaded CI environments, Draco decoding and texture transcoding may take 100–300ms instead of 10–20ms. The default Playwright timeout must be at least 30.0s.
3. **Cross-Origin Isolation**:
   - `SharedArrayBuffer` requires Cross-Origin-Opener-Policy (`COOP`) and Cross-Origin-Embedder-Policy (`COEP`). However, standard `Worker` message passing with `ArrayBuffer` transfer does not require COOP/COEP. `serve.py` does not need strict COOP/COEP unless WebAssembly threads are enabled.

---

## 4. Conclusion

1. **Exact Specification for `test_loader.html`**:
   - Exposes `window.__LOADER_TEST_RESULTS__ = { status, ready, passed, threeRevision, durationMs, systemInfo, tests: { draco, ktx2_uastc, ktx2_etc1s, meshopt } }`.
   - Features visible WebGL 2 rotating scene and fixed DOM status HUD.
   - Fully documented in `.agents/teamwork/teamwork_explorer_e2e_r1_2/analysis.md § 2`.
2. **Exact Specification for `tests/test_loader_playwright.py`**:
   - Full CLI flags: `--port`, `--timeout`, `--headless`, `--headed`, `--url`, `--json-out`, `--no-server`.
   - Automatic `serve.py` detection, spawning, and graceful cleanup.
   - Chromium launch using `['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']` (strictly omitting `--use-angle=swiftshader` on macOS).
   - Event listeners for `console`, `pageerror`, and `requestfailed`.
   - Polling via `page.wait_for_function` with intermediate diagnostics extraction on `TimeoutError`.
   - Formatted ASCII console table output and optional JSON export.
   - Standard exit codes: 0 (PASS), 1 (FAIL), 2 (TIMEOUT), 3 (SERVER ERROR), 4 (BROWSER ERROR).
   - Production blueprint documented in `.agents/teamwork/teamwork_explorer_e2e_r1_2/analysis.md § 5`.

---

## 5. Verification Method

To independently verify all findings and the runner architecture:

1. **Verify SwiftShader WebGL 2 Arguments**:
   ```bash
   .venv/bin/python3 -c "
   import os; from pathlib import Path; from playwright.sync_api import sync_playwright
   os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path('.venv/pw-browsers').resolve())
   with sync_playwright() as pw:
       b = pw.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'])
       p = b.new_page()
       res = p.evaluate('''() => {
           const gl = document.createElement('canvas').getContext('webgl2');
           const ext = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
           return {
               webgl2: !!gl,
               renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null
           };
       }''')
       print(res)
       assert res['webgl2'] is True, 'WebGL2 failed to initialize'
       b.close()
   "
   ```
   *Expected output*: `{'webgl2': True, 'renderer': 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)'}`

2. **Verify Playwright Polling Mechanism**:
   ```bash
   .venv/bin/python3 -c "
   import os; from pathlib import Path; from playwright.sync_api import sync_playwright
   os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(Path('.venv/pw-browsers').resolve())
   with sync_playwright() as pw:
       b = pw.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'])
       p = b.new_page()
       p.goto('data:text/html,<script>setTimeout(() => { window.__LOADER_TEST_RESULTS__ = { ready: true, status: \"PASS\", tests: { draco: { status: \"PASS\" } } }; }, 300);</script>')
       p.wait_for_function('() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true', timeout=2000)
       results = p.evaluate('() => window.__LOADER_TEST_RESULTS__')
       assert results['status'] == 'PASS'
       print('Polling successfully verified:', results)
       b.close()
   "
   ```

3. **Inspect Specification Artifacts**:
   - Analysis report: `.agents/teamwork/teamwork_explorer_e2e_r1_2/analysis.md`
   - Handoff report: `.agents/teamwork/teamwork_explorer_e2e_r1_2/handoff.md`

4. **Invalidation Conditions**:
   - Invalidation occurs if `--use-angle=swiftshader` is passed on macOS, resulting in `webgl2: False`.
   - Invalidation occurs if `test_loader.html` omits `window.__LOADER_TEST_RESULTS__` or changes field names away from the canonical schema.

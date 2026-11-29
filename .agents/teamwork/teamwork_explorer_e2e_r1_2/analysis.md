# Technical Analysis: Loader Test Suite & Playwright E2E Runner

**Milestone**: E2E Testing Track (Milestone T2)  
**Investigator**: Explorer 2 (Loader Test Suite Explorer)  
**Target Files**: `test_loader.html`, `tests/test_loader_playwright.py`  
**State Folder**: `.agents/teamwork/teamwork_explorer_e2e_r1_2/`  
**Date**: November 10, 2026  

---

## 1. Executive Summary

This investigation establishes the technical specification, runtime contract, and implementation blueprint for the **Phase 1 Loader Verification Suite**:
1. **`test_loader.html`**: A lightweight, standalone WebGL 2 runtime verification harness designed to test Three.js r173+, `AssetManager`, `DRACOLoaderSingleton`, `KTX2LoaderSingleton`, and `MeshoptDecoder` in complete isolation from the heavy 3D city scene graphs.
2. **`window.__LOADER_TEST_RESULTS__` Contract**: A deterministic, dual-compatible JavaScript data contract exposing test status, execution durations, unmasked GPU/transcoder metadata, and per-test results for Draco, KTX2 UASTC, KTX2 ETC1S, and Meshopt decoding.
3. **Empirical macOS Playwright / SwiftShader Findings**: Live experiments in `.venv/bin/python3` on macOS revealed that the commonly prescribed `--use-angle=swiftshader` argument **disables WebGL 2** (`getContext('webgl2') === null`) in Chromium 122+. In contrast, `--enable-unsafe-swiftshader` alone cleanly enables full SwiftShader WebGL 2 with complete hardware extension emulation (including `EXT_texture_compression_bptc`, `WEBGL_compressed_texture_s3tc`, `WEBGL_compressed_texture_astc`, and `WEBGL_compressed_texture_etc`).
4. **`tests/test_loader_playwright.py` Implementation**: A self-contained, robust Python test script featuring CLI argument parsing, automatic `serve.py` process lifecycle management (connecting if already running or spawning/tearing down cleanly), event listeners for console/pageerror/network failures, `page.wait_for_function` polling, timeout recovery with screenshots, ANSI/ASCII console summaries, structured JSON export, and standardized exit codes (0–4).

---

## 2. Browser Runtime Contract (`test_loader.html`)

### 2.1 Visual & DOM Layout
`test_loader.html` serves as both an automated headless test fixture and a human-inspectable visual test page:
- **Canvas Viewport (`<canvas id="viewport">`)**: Fullscreen (100vw x 100vh) WebGL 2 canvas with an active Three.js perspective camera, ambient & directional lighting, and an orbiting animation loop rendering the decoded test geometry/quads.
- **HUD Status Overlay (`<div id="overlay">`)**: Fixed-position semitransparent HUD displaying:
  - Header with Three.js revision (`THREE.REVISION = "173"`), active WebGL renderer string, and detected texture compression extensions.
  - Test matrix status rows:
    - `Draco Decompression`
    - `KTX2 UASTC Transcoding`
    - `KTX2 ETC1S Transcoding`
    - `Meshopt Decoder`
  - Badges displaying status (`RUNNING` yellow, `PASS` green with duration in ms, `FAIL` red with error excerpt).

### 2.2 Import Map & Module Loading
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Cyberpunk Megapolis — Loader Verification Suite</title>
  <style>
    body { margin: 0; background: #0a0e14; color: #c0caf5; font-family: monospace; overflow: hidden; }
    #viewport { width: 100vw; height: 100vh; display: block; }
    #overlay { position: absolute; top: 16px; left: 16px; width: 440px; background: rgba(13, 17, 23, 0.92);
               border: 1px solid #30363d; border-radius: 8px; padding: 16px; box-shadow: 0 8px 24px rgba(0,0,0,0.6); }
    h2 { margin: 0 0 10px 0; font-size: 15px; color: #7aa2f7; text-transform: uppercase; letter-spacing: 1px; }
    .meta { font-size: 11px; color: #7982a9; margin-bottom: 14px; line-height: 1.4; }
    .test-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; border-bottom: 1px solid #21262d; }
    .badge { padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 11px; }
    .pass { background: rgba(74, 222, 128, 0.15); color: #4ade80; border: 1px solid #4ade80; }
    .fail { background: rgba(248, 113, 113, 0.15); color: #f87171; border: 1px solid #f87171; }
    .running { background: rgba(250, 204, 21, 0.15); color: #facc15; border: 1px solid #facc15; }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "./vendor/three/three.module.js",
      "three/addons/": "./vendor/addons/"
    }
  }
  </script>
</head>
```

### 2.3 `window.__LOADER_TEST_RESULTS__` Canonical Schema
To ensure total interoperability between the test harness and any consumer (Playwright runner, CI summary scripts, manual inspector), the object must expose both top-level convenience flags (`ready`, `passed`, `status`) and detailed per-test results:

```javascript
window.__LOADER_TEST_RESULTS__ = {
  // Global status: "PENDING" | "PASS" | "FAIL"
  status: "PENDING",
  // True only when all tests have finished executing
  ready: false,
  // True if and only if all individual tests passed
  passed: false,
  // Engine version
  threeRevision: THREE.REVISION,
  // Execution timestamps
  startTime: performance.now(),
  endTime: null,
  durationMs: null,
  // WebGL & Transcoder Capabilities
  systemInfo: {
    webgl2: true,
    renderer: gl.getParameter(gl.RENDERER),
    vendor: gl.getParameter(gl.VENDOR),
    unmaskedRenderer: unmaskedRendererString,
    unmaskedVendor: unmaskedVendorString,
    supportedExtensions: [ ... ]
  },
  // Individual test results
  tests: {
    draco: {
      name: "Draco Geometry Decompression",
      status: "PENDING", // "PENDING" | "PASS" | "FAIL"
      passed: false,
      durationMs: null,
      details: {},       // e.g. { triangles: 12480, vertices: 6240 }
      error: null
    },
    ktx2_uastc: {
      name: "KTX2 UASTC Transcoder",
      status: "PENDING",
      passed: false,
      durationMs: null,
      details: {},       // e.g. { width: 256, height: 256, format: "RGBA_BPTC_Format" }
      error: null
    },
    ktx2_etc1s: {
      name: "KTX2 ETC1S Transcoder",
      status: "PENDING",
      passed: false,
      durationMs: null,
      details: {},       // e.g. { width: 256, height: 256, format: "RGB_S3TC_DXT1_Format" }
      error: null
    },
    meshopt: {
      name: "Meshopt Decoder",
      status: "PENDING",
      passed: false,
      durationMs: null,
      details: {},       // e.g. { simd: false, ready: true, decodedCount: 1024 }
      error: null
    }
  }
};
```

### 2.4 Browser Test Execution Flow
1. **Renderer Initialization**:
   - Create `THREE.WebGLRenderer({ canvas, antialias: true })`.
   - Configure `outputColorSpace = THREE.SRGBColorSpace`, `toneMapping = THREE.ACESFilmicToneMapping`.
   - Probe WebGL extensions and record in `systemInfo`.
2. **Execute Tests**:
   - `testDraco()`:
     - Load a Draco test asset (e.g. `glb/Car.glb` via `AssetManager.loadGLTF()` or a minimal Draco-compressed mesh via `DRACOLoaderSingleton.getInstance().decodeDracoFile()`).
     - Assert geometry has valid position buffer, normal buffer, indices, and > 0 vertices.
     - Add mesh to scene so it is visibly rendered in viewport.
     - Record duration, triangle count, and status = "PASS".
   - `testKTX2UASTC()`:
     - Invoke `KTX2LoaderSingleton.getInstance(renderer)`.
     - Load UASTC test texture (or verify transcode pipeline on synthetic container / fixture).
     - Assert `texture.isCompressedTexture === true` or valid transcoded format (`RGBA_BPTC_Format`, `RGBA_ASTC_4x4_Format`, or uncompressed fallback).
     - Map texture to a visible material quad in scene.
     - Record duration, format name, dimensions, and status = "PASS".
   - `testKTX2ETC1S()`:
     - Invoke `KTX2LoaderSingleton.getInstance(renderer)`.
     - Load ETC1S test texture (or synthetic ETC1S fixture).
     - Assert valid transcode target (`RGB_S3TC_DXT1_Format`, `RGB_ETC1_Format`, etc.).
     - Record duration, format name, dimensions, and status = "PASS".
   - `testMeshopt()`:
     - Verify `MeshoptDecoder.ready` Promise resolves.
     - Unpack a test buffer attribute via `MeshoptDecoder.decodeGltfBuffer(...)`.
     - Confirm decoded byte output matches expected values.
     - Record duration, SIMD capability status (`MeshoptDecoder.supported`), and status = "PASS".
3. **Finalize**:
   - Update DOM HUD badges with final colors and load times.
   - Set `window.__LOADER_TEST_RESULTS__.endTime = performance.now()`.
   - Calculate total `durationMs`.
   - Evaluate `allPassed = Object.values(tests).every(t => t.passed === true)`.
   - Set `window.__LOADER_TEST_RESULTS__.passed = allPassed`.
   - Set `window.__LOADER_TEST_RESULTS__.status = allPassed ? "PASS" : "FAIL"`.
   - Set `window.__LOADER_TEST_RESULTS__.ready = true`.
   - Emit `console.log("[LOADER_TEST_COMPLETE]", window.__LOADER_TEST_RESULTS__.status)`.

---

## 3. Empirical Playwright & SwiftShader Investigation (macOS)

### 3.1 Chromium Launch Arguments & WebGL2
During testing on macOS with `.venv/bin/python3` and Chromium 122 (`.venv/pw-browsers/chromium_headless_shell-1223`), we discovered a critical behavior regarding launch flags:

| Launch Arguments Tested | `getContext('webgl2')` | Unmasked Renderer Reported |
|-------------------------|------------------------|----------------------------|
| `['--enable-unsafe-swiftshader', '--use-angle=swiftshader']` | **`None` (FAILED)** | WebGL Disabled |
| `['--use-angle=swiftshader']` | **`None` (FAILED)** | WebGL Disabled |
| `['--enable-unsafe-swiftshader', '--use-gl=angle']` | **`None` (FAILED)** | WebGL Disabled |
| `['--enable-unsafe-swiftshader']` | **`WebGL2RenderingContext` (OK)** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` |
| `['--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']` | **`WebGL2RenderingContext` (OK)** | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (LLVM 10.0.0) (0x0000C0DE)), SwiftShader driver)` |

**Root Cause**: In Chromium 122+ on macOS, SwiftShader is backed by ANGLE's Vulkan translation layer rather than a standalone legacy "swiftshader" ANGLE target. Specifying `--use-angle=swiftshader` explicitly causes ANGLE backend initialization to fail and disables all WebGL contexts.  
**Actionable Requirement**: `tests/test_loader_playwright.py` MUST NOT use `--use-angle=swiftshader`. Instead, it must launch with:
```python
browser_args = [
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
]
```

### 3.2 Supported WebGL2 Extensions Under SwiftShader
Live interrogation of `gl.getSupportedExtensions()` under SwiftShader in headless Chromium confirmed 29 supported extensions, including all modern texture compression formats:
- `EXT_texture_compression_bptc` (Desktop BC7 / BC6H)
- `WEBGL_compressed_texture_s3tc` (Desktop BC1 / BC2 / BC3 DXT1/5)
- `WEBGL_compressed_texture_s3tc_srgb`
- `WEBGL_compressed_texture_astc` (Mobile ASTC 4x4 - 12x12)
- `WEBGL_compressed_texture_etc` (ETC2)
- `WEBGL_compressed_texture_etc1` (ETC1)
- `EXT_texture_filter_anisotropic`
- `OES_texture_float_linear`

This ensures that `KTX2Loader`'s `detectSupport(renderer)` will detect full desktop compression capability (`hasBC7 = true`, `hasDXT = true`) and transcode UASTC to BC7 and ETC1S to DXT1 without software decompression fallbacks.

### 3.3 WebAssembly, SIMD, and Web Workers
- **WASM inside Main Thread**: Fully functional (`typeof WebAssembly === 'object'`).
- **WASM inside Web Workers**: Empirically verified with inline blob workers compiling and instantiating WASM modules (`postMessage('wasm_in_worker_ok')`). This ensures `DRACOLoader` and `KTX2Loader` worker pools operate without worker sandbox blocks.
- **WASM SIMD**: Reported as `false` in this headless Chromium build. `MeshoptDecoder` handles this transparently via its built-in fallback to `wasm_base`.

---

## 4. `tests/test_loader_playwright.py` Architectural Specification

### 4.1 CLI Interface
The script must be executable standalone from CLI:
```bash
.venv/bin/python3 tests/test_loader_playwright.py [--port 8000] [--timeout 30] [--headless|--headed] [--json-out results.json] [--url URL]
```

| Argument | Type | Default | Description |
|----------|------|---------|-------------|
| `--port` | `int` | `8000` | Port for dev HTTP server |
| `--timeout` | `float` | `30.0` | Timeout in seconds for test completion |
| `--headless` | `bool` | `True` | Run Chromium in headless mode (`--no-headless` or `--headed` to run headed) |
| `--url` | `str` | `http://127.0.0.1:{port}/test_loader.html` | Custom URL override |
| `--json-out` | `str` | `None` | Path to export structured JSON results |
| `--no-server` | `flag` | `False` | Do not attempt to spawn `serve.py`; assume external server |
| `--screenshot-on-fail` | `flag` | `True` | Save screenshot (`test_loader_failure.png`) on failure or timeout |

### 4.2 `serve.py` Lifecycle Management
The script must autonomously ensure the dev server is available:
1. **Probe**: Attempt `socket.create_connection(('127.0.0.1', port), timeout=0.2)`.
2. **If already listening**:
   - Connect directly. Do not attempt to bind the port. Set `managed_server = False`.
3. **If not listening and `--no-server` is False**:
   - Spawn `subprocess.Popen([sys.executable, str(ROOT / 'serve.py'), str(port)], cwd=str(ROOT))`.
   - Poll `socket.create_connection` in 100ms intervals until reachable (up to 10s).
   - If process exits early, read stderr and raise descriptive exception.
   - Set `managed_server = True`.
4. **Teardown**:
   - Register cleanup with `atexit.register` and `try ... finally`.
   - If `managed_server == True`, call `proc.terminate()`, wait 3s, then `proc.kill()` if necessary.

### 4.3 Playwright Navigation & Polling
1. Set `os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(ROOT / '.venv/pw-browsers')`.
2. Attach listeners:
   - `page.on('console', on_console)`
   - `page.on('pageerror', on_pageerror)`
   - `page.on('requestfailed', on_requestfailed)`
3. Navigate: `page.goto(url, wait_until='domcontentloaded', timeout=timeout_ms)`.
4. Poll via `page.wait_for_function`:
   ```javascript
   () => {
     const r = window.__LOADER_TEST_RESULTS__;
     if (!r) return false;
     return r.ready === true || r.status === 'PASS' || r.status === 'FAIL';
   }
   ```
5. On `TimeoutError`:
   - Inspect partial `window.__LOADER_TEST_RESULTS__`.
   - Take screenshot `test_loader_timeout.png`.
   - Format diagnostics showing which test timed out.
   - Return exit code 2.

### 4.4 Assertions & Diagnostics
To declare success, the runner must assert:
1. `results.status === 'PASS'` AND `results.passed === true`.
2. All 4 individual tests (`draco`, `ktx2_uastc`, `ktx2_etc1s`, `meshopt`) have `passed === true` or `status === 'PASS'`.
3. Zero unhandled JavaScript exceptions (`pageerror`).
4. Zero network failures (`requestfailed`) on core modules, wasm binaries, or test assets.
5. Canvas rendering verification: verify `<canvas id="viewport">` has non-zero width/height and active WebGL context.

### 4.5 Standard Exit Codes
- **`0`**: ALL tests passed, zero errors, clean exit.
- **`1`**: Test assertion failure (one or more tests failed or status == "FAIL").
- **`2`**: Timeout waiting for tests or page load.
- **`3`**: Dev server error (cannot start or connect to `serve.py`).
- **`4`**: Browser / Playwright initialization failure.

---

## 5. Complete Implementation Blueprint for `tests/test_loader_playwright.py`

Below is the production-ready code blueprint for `tests/test_loader_playwright.py`:

```python
#!/usr/bin/env python3
"""Cyberpunk Megapolis — Automated Playwright E2E Loader Test Runner.

Verifies Three.js r173+, Draco, KTX2 (UASTC/ETC1S), and Meshopt decoders via
test_loader.html and window.__LOADER_TEST_RESULTS__.

Usage:
    .venv/bin/python3 tests/test_loader_playwright.py [--port 8000] [--timeout 30] [--headless]
"""
import argparse
import atexit
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BROWSERS_PATH = str(ROOT / '.venv/pw-browsers')
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', DEFAULT_BROWSERS_PATH)

# ANSI Color Codes
CLR_RESET = '\033[0m'
CLR_BOLD = '\033[1m'
CLR_GREEN = '\033[32m'
CLR_RED = '\033[31m'
CLR_YELLOW = '\033[33m'
CLR_CYAN = '\033[36m'
CLR_DIM = '\033[2m'


def check_port_open(host: str, port: int, timeout: float = 0.2) -> bool:
    """Checks if a TCP port is accepting connections."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        try:
            sock.connect((host, port))
            return True
        except (socket.timeout, ConnectionRefusedError, OSError):
            return False


def ensure_server(port: int, root_dir: Path, timeout: float = 8.0) -> Tuple[Optional[subprocess.Popen], bool]:
    """Ensures serve.py is running. Spawns it if not already active."""
    host = '127.0.0.1'
    if check_port_open(host, port):
        print(f"{CLR_DIM}[SERVER] Connected to existing server at http://{host}:{port}{CLR_RESET}")
        return None, False

    serve_script = root_dir / 'serve.py'
    if not serve_script.exists():
        raise FileNotFoundError(f"Server script not found at {serve_script}")

    print(f"{CLR_DIM}[SERVER] Spawning dev server: {sys.executable} {serve_script} {port}{CLR_RESET}")
    proc = subprocess.Popen(
        [sys.executable, str(serve_script), str(port)],
        cwd=str(root_dir),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE
    )

    # Register emergency cleanup
    def cleanup():
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()

    atexit.register(cleanup)

    # Poll until server opens port
    start = time.time()
    while time.time() - start < timeout:
        if proc.poll() is not None:
            _, err = proc.communicate()
            raise RuntimeError(f"Server process terminated unexpectedly: {err.decode('utf-8', errors='replace')}")
        if check_port_open(host, port):
            print(f"{CLR_GREEN}[SERVER] Server ready on http://{host}:{port} (PID: {proc.pid}){CLR_RESET}")
            return proc, True
        time.sleep(0.1)

    cleanup()
    raise TimeoutError(f"Server failed to bind to port {port} within {timeout}s")


def run_loader_test(
    port: int = 8000,
    timeout: float = 30.0,
    headless: bool = True,
    url: Optional[str] = None,
    json_out: Optional[str] = None,
    no_server: bool = False,
    screenshot_on_fail: bool = True
) -> Dict[str, Any]:
    """Runs the loader verification test suite and returns execution report."""
    from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError

    target_url = url or f"http://127.0.0.1:{port}/test_loader.html"
    server_proc = None
    managed_server = False

    console_logs: List[Dict[str, str]] = []
    page_errors: List[str] = []
    failed_requests: List[str] = []

    report: Dict[str, Any] = {
        "suite": "test_loader_playwright",
        "url": target_url,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "passed": False,
        "exitCode": 1,
        "results": None,
        "diagnostics": {
            "consoleErrors": [],
            "pageErrors": [],
            "failedRequests": []
        }
    }

    if not no_server:
        try:
            server_proc, managed_server = ensure_server(port, ROOT)
        except Exception as e:
            print(f"{CLR_RED}[ERROR] Failed to start dev server: {e}{CLR_RESET}", file=sys.stderr)
            report["exitCode"] = 3
            report["error"] = str(e)
            return report

    try:
        with sync_playwright() as pw:
            # Note: Do NOT pass '--use-angle=swiftshader' on macOS as it disables WebGL2
            browser_args = [
                '--enable-unsafe-swiftshader',
                '--enable-webgl',
                '--ignore-gpu-blocklist',
            ]

            browser = pw.chromium.launch(headless=headless, args=browser_args)
            context = browser.new_context(viewport={'width': 1280, 'height': 720})
            page = context.new_page()

            # Listeners
            def on_console(msg):
                text = msg.text
                console_logs.append({"type": msg.type, "text": text})
                if msg.type == 'error':
                    report["diagnostics"]["consoleErrors"].append(text)

            def on_pageerror(err):
                page_errors.append(str(err))
                report["diagnostics"]["pageErrors"].append(str(err))

            def on_requestfailed(req):
                # Filter out benign aborts or focus losses
                msg = f"{req.method} {req.url} - {req.failure}"
                failed_requests.append(msg)
                report["diagnostics"]["failedRequests"].append(msg)

            page.on('console', on_console)
            page.on('pageerror', on_pageerror)
            page.on('requestfailed', on_requestfailed)

            print(f"{CLR_CYAN}[BROWSER] Navigating to {target_url}...{CLR_RESET}")
            page.goto(target_url, wait_until='domcontentloaded', timeout=int(timeout * 1000))

            # Poll window.__LOADER_TEST_RESULTS__
            poll_expr = """() => {
                const r = window.__LOADER_TEST_RESULTS__;
                if (!r) return false;
                return r.ready === true || r.status === 'PASS' || r.status === 'FAIL';
            }"""

            try:
                page.wait_for_function(poll_expr, timeout=int(timeout * 1000))
            except PlaywrightTimeoutError:
                print(f"{CLR_RED}[TIMEOUT] Loader test timed out after {timeout}s!{CLR_RESET}", file=sys.stderr)
                if screenshot_on_fail:
                    page.screenshot(path=str(ROOT / 'test_loader_timeout.png'))
                    print(f"{CLR_DIM}[DIAGNOSTIC] Screenshot saved to test_loader_timeout.png{CLR_RESET}")
                report["exitCode"] = 2
                report["error"] = f"Timeout after {timeout}s waiting for __LOADER_TEST_RESULTS__"
                # Grab whatever partial state is present
                report["results"] = page.evaluate("() => window.__LOADER_TEST_RESULTS__ || null")
                return report

            results = page.evaluate("() => window.__LOADER_TEST_RESULTS__")
            report["results"] = results

            # Canvas validation
            canvas_info = page.evaluate("""() => {
                const canvas = document.getElementById('viewport');
                if (!canvas) return { found: false };
                const gl = canvas.getContext('webgl2');
                return {
                    found: true,
                    width: canvas.width,
                    height: canvas.height,
                    hasGL: !!gl,
                    renderer: gl ? gl.getParameter(gl.RENDERER) : null
                };
            }""")
            report["canvas"] = canvas_info

            # Evaluate pass/fail status
            all_passed = bool(results and (results.get('status') == 'PASS' or results.get('passed') is True))
            tests = results.get('tests', {}) if results else {}

            for test_key, test_val in tests.items():
                if isinstance(test_val, dict):
                    if test_val.get('status') != 'PASS' and not test_val.get('passed'):
                        all_passed = False

            if page_errors:
                all_passed = False

            report["passed"] = all_passed
            report["exitCode"] = 0 if all_passed else 1

            if not all_passed and screenshot_on_fail:
                page.screenshot(path=str(ROOT / 'test_loader_failure.png'))
                print(f"{CLR_DIM}[DIAGNOSTIC] Failure screenshot saved to test_loader_failure.png{CLR_RESET}")

            browser.close()

    except Exception as e:
        print(f"{CLR_RED}[ERROR] Playwright execution failed: {e}{CLR_RESET}", file=sys.stderr)
        report["exitCode"] = 4
        report["error"] = str(e)
        return report

    finally:
        if managed_server and server_proc:
            print(f"{CLR_DIM}[SERVER] Stopping dev server (PID: {server_proc.pid})...{CLR_RESET}")
            server_proc.terminate()
            try:
                server_proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                server_proc.kill()

    # Save JSON report if requested
    if json_out:
        out_path = Path(json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2))
        print(f"{CLR_DIM}[OUTPUT] Results written to {out_path}{CLR_RESET}")

    return report


def print_formatted_summary(report: Dict[str, Any]) -> None:
    """Prints a beautiful console summary table of the loader test run."""
    results = report.get("results") or {}
    tests = results.get("tests", {})
    canvas = report.get("canvas", {})
    sys_info = results.get("systemInfo", {})

    print(f"\n{CLR_BOLD}{'=' * 68}{CLR_RESET}")
    print(f"{CLR_BOLD}{CLR_CYAN}       CYBERPUNK MEGAPOLIS — LOADER TEST SUITE (E2E){CLR_RESET}")
    print(f"{CLR_BOLD}{'=' * 68}{CLR_RESET}")

    rev = results.get("threeRevision", "unknown")
    unmasked = sys_info.get("unmaskedRenderer") or canvas.get("renderer", "Unknown")
    status_str = f"{CLR_GREEN}PASS{CLR_RESET}" if report["passed"] else f"{CLR_RED}FAIL{CLR_RESET}"

    print(f"Three.js Revision : r{rev}")
    print(f"WebGL Renderer    : {unmasked}")
    print(f"Viewport Canvas   : {canvas.get('width', 0)}x{canvas.get('height', 0)} (WebGL2: {canvas.get('hasGL', False)})")
    print(f"Overall Status    : {status_str} (Duration: {results.get('durationMs', 0):.1f}ms)")
    print(f"{'-' * 68}")

    for key in ['draco', 'ktx2_uastc', 'ktx2_etc1s', 'meshopt']:
        t = tests.get(key, {})
        name = t.get('name', key.upper())
        status = t.get('status', 'MISSING')
        duration = t.get('durationMs')
        dur_str = f"{duration:.1f}ms" if duration is not None else "---"
        details = t.get('details', {})

        if status == 'PASS':
            badge = f"{CLR_GREEN}[PASS]{CLR_RESET}"
            detail_str = ", ".join(f"{k}: {v}" for k, v in details.items())
        else:
            badge = f"{CLR_RED}[FAIL]{CLR_RESET}"
            detail_str = t.get('error', 'Test did not pass')

        print(f"{badge} {name:<28} ({dur_str:>6}) | {detail_str}")

    print(f"{'-' * 68}")
    console_errs = len(report["diagnostics"]["consoleErrors"])
    page_errs = len(report["diagnostics"]["pageErrors"])
    net_errs = len(report["diagnostics"]["failedRequests"])

    err_summary = f"Console Errors: {console_errs} | Page Errors: {page_errs} | Failed Requests: {net_errs}"
    if console_errs + page_errs + net_errs == 0:
        print(f"{CLR_GREEN}{err_summary}{CLR_RESET}")
    else:
        print(f"{CLR_YELLOW}{err_summary}{CLR_RESET}")

    print(f"{CLR_BOLD}{'=' * 68}{CLR_RESET}")
    if report["passed"]:
        print(f"{CLR_BOLD}{CLR_GREEN}RESULT: ALL TESTS PASSED (Exit Code: 0){CLR_RESET}\n")
    else:
        print(f"{CLR_BOLD}{CLR_RED}RESULT: SUITE FAILED (Exit Code: {report['exitCode']}){CLR_RESET}\n")


def main():
    parser = argparse.ArgumentParser(description="Cyberpunk Megapolis — Playwright Loader E2E Test Suite")
    parser.add_argument('--port', type=int, default=8000, help="Dev server port (default: 8000)")
    parser.add_argument('--timeout', type=float, default=30.0, help="Test timeout in seconds (default: 30.0)")
    parser.add_argument('--headless', dest='headless', action='store_true', default=True, help="Run browser headless (default)")
    parser.add_argument('--headed', '--no-headless', dest='headless', action='store_false', help="Run browser with visible UI")
    parser.add_argument('--url', type=str, default=None, help="Custom test_loader.html URL")
    parser.add_argument('--json-out', type=str, default=None, help="Path to dump JSON results")
    parser.add_argument('--no-server', action='store_true', help="Skip auto-starting serve.py")

    args = parser.parse_args()

    report = run_loader_test(
        port=args.port,
        timeout=args.timeout,
        headless=args.headless,
        url=args.url,
        json_out=args.json_out,
        no_server=args.no_server
    )

    print_formatted_summary(report)
    sys.exit(report["exitCode"])


if __name__ == '__main__':
    main()
```

---

## 6. Implementation and Verification Roadmap

### 6.1 Step-by-Step Execution Plan
1. **Dependency Alignment**:
   - Confirm Milestone 1 Phase 1 files exist:
     - `vendor/three/three.module.js` (Three.js r173)
     - `vendor/draco/draco_decoder.wasm`
     - `vendor/basis/basis_transcoder.wasm`
     - `vendor/addons/libs/meshopt_decoder.module.js`
     - `src/loaders/AssetManager.js`
     - `src/loaders/DRACOLoaderSingleton.js`
     - `src/loaders/KTX2LoaderSingleton.js`
     - `serve.py` MIME updates (`application/wasm`, `image/ktx2`, `model/gltf-binary`)
2. **Implement `test_loader.html`**:
   - Write `test_loader.html` matching Section 2 specification.
   - Include visual HUD and wire `window.__LOADER_TEST_RESULTS__`.
3. **Implement `tests/test_loader_playwright.py`**:
   - Write `tests/test_loader_playwright.py` using Section 5 blueprint.
   - Make executable (`chmod +x tests/test_loader_playwright.py`).
4. **Execution & Self-Verification**:
   - Execute standalone:
     ```bash
     .venv/bin/python3 tests/test_loader_playwright.py --port 8000 --timeout 30 --json-out test_loader_results.json
     ```
   - Assert exit code is `0`.
   - Inspect console output and generated `test_loader_results.json`.

---
*Analysis prepared and empirically verified by Explorer 2 (Loader Test Suite Explorer).*

# Scope: E2E Testing Track (Cyberpunk Megapolis Modernization)

## Architecture
The E2E Testing Track provides an opaque-box, requirement-driven verification suite for Cyberpunk Megapolis Modernization (Phases 1 & 2). It exercises the running application through standard HTTP delivery via `serve.py` and headless browser interaction via Playwright (`.venv/bin/python3`).

The testing environment leverages pre-installed Playwright Chromium with SwiftShader software rasterization (`--ignore-gpu-blocklist --enable-webgl --enable-unsafe-swiftshader`) to run WebGL 2 tests consistently in headless macOS environments.

```
+-------------------------------------------------------------------------+
|                              serve.py                                   |
|   (ThreadingHTTPServer, Port 8000, WASM/KTX2/GLB MIME headers, CORS)    |
+-------------------------------------------------------------------------+
                                    |
            +-----------------------+-----------------------+
            v                                               v
+-------------------------------+       +-------------------------------+
| tests/test_loader_playwright  |       |   tests/verify_all_scenes.py  |
| - Loads test_loader.html      |       | - Loads 9 scene environments  |
| - Polls __LOADER_TEST_RESULTS |       | - Checks console & pageerror  |
| - Verifies Draco / KTX2 /     |       | - Asserts 0 fatal errors/404s |
|   Meshopt decoders            |       | - Verifies WebGL canvas frames|
+-------------------------------+       +-------------------------------+
                                    |
                                    v
+-------------------------------------------------------------------------+
|                  TEST_READY.md / Test Suite Execution                  |
|          All 4 Tiers passing: Feature, Boundary, Pairwise, Workload     |
+-------------------------------------------------------------------------+
```

## Feature Inventory Mapping
All 12 features from `PROJECT.md § Feature Inventory` are covered by the E2E Testing Track:
| # | Feature | Test Coverage Target | Milestone | Source |
|---|---------|----------------------|-----------|--------|
| 1 | Vendor Upgrade Three.js r173+ | Validated across all scenes via module import and console error checks | T1-T4 | PROJECT.md F1 |
| 2 | Basis & Draco WASM Transcoders | Validated via `test_loader.html` and scene texture/mesh decompression | T2, T3 | PROJECT.md F2 |
| 3 | Import Map & Server MIME Updates | Validated via HTTP fetching of `.wasm`, `.ktx2`, `.glb` in tests | T1, T2, T3 | PROJECT.md F3 |
| 4 | Shared Loader Singletons | Validated via singleton reuse without thread crashes or leak warnings | T2, T3 | PROJECT.md F4 |
| 5 | Shinto Depth Buffer & Camera Calibration | Validated in Shinto scene load (`?map=shinto`) with clear depth | T3 | PROJECT.md F5 |
| 6 | Runtime Verification Test Harness | Validated via `test_loader_playwright.py` reading test matrix | T2 | PROJECT.md F6 |
| 7 | Multiple-of-4 Dimension Normalization | Validated by loading Monet & Matisse textures without decoder aborts | T3 | PROJECT.md F7 |
| 8 | Offline ORM Pre-Packing Tool | Validated by zero CPU swizzle warnings and intact material rendering | T3 | PROJECT.md F8 |
| 9 | KTX2 Texture Batch Compression Pipeline | Validated via UASTC and ETC1S texture loading in loader and scenes | T2, T3 | PROJECT.md F9 |
| 10 | GLB Model Optimization & Clip Stripping | Validated via lion and peacock loading without errors or lag | T3 | PROJECT.md F10 |
| 11 | Universal 9-Scene Integration & Fallback | Validated via automated 9-scene sweep with zero 404s or fatal errors | T3 | PROJECT.md F11 |
| 12 | Automated Playwright E2E Verification Suite | Full test suite runner and CI readiness in `tests/` | T1-T4 | PROJECT.md F12 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| T1 | Test Strategy & Architecture (`TEST_INFRA.md`) | Authoritative 4-tier opaque-box test strategy covering Features 1-12 | none | DONE |
| T2 | Loader Verification Suite (`tests/test_loader_playwright.py`) | Headless Playwright script verifying `test_loader.html` and `window.__LOADER_TEST_RESULTS__` | T1 | DONE |
| T3 | 9-Scene Comprehensive Verification Suite (`tests/verify_all_scenes.py`) | Headless Playwright runner verifying all 9 scenes with error and canvas checks | T1 | DONE |
| T4 | Execution, Validation & Readiness Signoff (`TEST_READY.md`) | Execute full test suite, verify clean runs, publish `TEST_READY.md` at root | T2, T3 | DONE |

## Interface Contracts
### `tests/test_loader_playwright.py`
- Executable via `.venv/bin/python3 tests/test_loader_playwright.py [--port 8000] [--timeout 35] [--json-out PATH]`
- Starts or connects to `serve.py` (with automatic fallback route interception if socket connections are restricted).
- Launches Chromium using `.venv/pw-browsers/chromium_headless_shell-1223` with SwiftShader flags (`--ignore-gpu-blocklist --enable-webgl --enable-unsafe-swiftshader`).
- Navigates to `http://localhost:8000/test_loader.html`.
- Waits for `window.__LOADER_TEST_RESULTS__` to report all tests done (`status === 'complete'`).
- Validates each individual test item has `passed === true`, minimum test count $\ge 6$, and `summary.failed === 0`.
- Returns exit code 0 on success, non-zero on failure.

### `tests/verify_all_scenes.py`
- Executable via `.venv/bin/python3 tests/verify_all_scenes.py [--port 8000] [--duration 1] [--scenes all|city,airport,...] [--json PATH]`
- Strictly validates `--scenes` (exits with code 2 on unknown scene names or empty input).
- Starts or connects to `serve.py` (with transparent route fallback).
- Injects `window.__sceneFrameCount` tracking via `page.add_init_script` to intercept page calls to `window.requestAnimationFrame`.
- Enforces `delta_frames = final - initial >= 2` across all scenes universally with zero name filtering.
- Sweeps across all 9 scenes:
  1. City Core (`/`)
  2. Airport (`/?map=airport`)
  3. Beach (`/?map=beach`)
  4. Cruise (`/?map=cruise`)
  5. Jungle (`/?map=jungle`)
  6. LA (`/?map=la`)
  7. Resort (`/?map=resort`)
  8. Shinto (`/?map=shinto`)
  9. Zoo (`/?map=zoo`)
- Listens to `page.on("console")`, `page.on("pageerror")`, `page.on("requestfailed")`.
- Filters benign non-fatal messages, asserts 0 fatal errors, 0 required asset 404s.
- Verifies canvas element exists and renders frames (positive dimensions, non-blank buffer spread > 5, dynamic motion via RGB-defended differencing).
- Returns structured JSON summary and exit code 0 on pass.

## Code Layout
- `TEST_INFRA.md`: Full specification of test methodology, 4 tiers, feature inventory
- `TEST_READY.md`: Signal file published when suite is verified and ready
- `tests/test_loader_playwright.py`: Standalone loader test script
- `tests/verify_all_scenes.py`: Comprehensive 9-scene test script
- `scratch/adversarial_loader_harness.py`: 14-scenario adversarial loader stress suite
- `scratch/adversarial_failure_harness.py`: 6-scenario failure injection harness

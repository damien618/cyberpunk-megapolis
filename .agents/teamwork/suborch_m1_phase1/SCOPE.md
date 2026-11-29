# Scope: Milestone 1 — Shared Loader Infrastructure, Three.js r173+ Upgrade & Runtime Verification Harness

## Architecture & Overview
Milestone 1 establishes the foundational asset pipeline and modern rendering core for the Cyberpunk Megapolis engine. It upgrades Three.js to r173+, sets up ES module import maps, configures the local HTTP dev server for WebAssembly and compressed texture MIME types, standardizes singleton loaders (Draco, KTX2, Meshopt) via a unified `AssetManager`, fixes depth buffer settings for GPU Early-Z, and provides a standalone runtime verification harness (`test_loader.html`).

## Feature Inventory
| # | Feature | Description | Milestone | Status | Source |
|---|---------|-------------|-----------|--------|--------|
| 1 | Three.js r173+ Vendor Upgrade | `tools/fetch_vendor.py` automated npm tgz fetcher & extraction for Three.js r173+, addons, Draco, Basis | M1 | DONE | Master Plan & Dispatch |
| 2 | ES Module Import Map | Update `index.html` lines 803-808 for `three`, `three/addons/`, `three/tsl`, `three/webgpu` | M1 | DONE | Master Plan & Dispatch |
| 3 | Dev Server MIME & CORS | Update `serve.py` with `.wasm`, `.ktx2`, `.glb`, `.gltf` MIME mappings and `Access-Control-Allow-Origin: *` | M1 | DONE | Master Plan & Dispatch |
| 4 | Loader Singletons & AssetManager | `DRACOLoaderSingleton.js`, `KTX2LoaderSingleton.js`, `AssetManager.js` in `src/loaders/` | M1 | DONE | Master Plan & Dispatch |
| 5 | Early-Z & Depth Buffer Fix | `main-SHINTO.js`: set `logarithmicDepthBuffer: false`, camera near `0.3`, far `1200` | M1 | DONE | Master Plan & Dispatch |
| 6 | Runtime Verification Harness | `test_loader.html` with WebGL2 viewport, interactive overlay, headless test matrix & `window.__LOADER_TEST_RESULTS__` | M1 | DONE | Master Plan & Dispatch |

## Code Layout & Deliverables
- Automated Fetcher: `tools/fetch_vendor.py` (29 files verified against npm `three-0.173.0.tgz`)
- Core & Addons: `vendor/three/` (`three.module.js`, `three.core.js`, `three.tsl.js`, `three.webgpu.js`), `vendor/addons/`, `vendor/basis/`, `vendor/draco/`
- Local Server: `serve.py` (MIME mappings for `.wasm`, `.ktx2`, `.glb`, `.gltf`, `.bin`, `.woff2`; CORS headers; `do_OPTIONS` returning 204)
- App Entry: `index.html` (ES native import map lines 803-810)
- Loader Infrastructure:
  - `src/loaders/DRACOLoaderSingleton.js` (clamped worker pool [1, 4], preloaded decoder)
  - `src/loaders/KTX2LoaderSingleton.js` (transcoder path `./vendor/basis/`, `detectSupport(renderer)`)
  - `src/loaders/AssetManager.js` (pre-wired GLTFLoader, transparent fallback, ORM channel swizzle elimination, promise rejection eviction, WeakMap lifecycle reset)
- Scene Depth Tuning: `main-SHINTO.js` (`logarithmicDepthBuffer: false`, camera near `0.3`, far `1200` restoring Early-Z/Hi-Z)
- Runtime Harness & Suites:
  - `test_loader.html` (standalone WebGL 2 viewport & dynamic test matrix)
  - `tests/test_loader_playwright.py` (headless Playwright test runner, positional & flag port support, 6/6 tests passing)
  - `tests/test_draco_stress.py` (concurrency & lifecycle resilience suite, 11/11 tests passing)
  - `tests/challenge_asset_manager_playwright.py` (23/23 tests passing)

## Gate Status
- Iteration 1: Gate FAIL (test runner CLI & console 404, WeakMap disposal reset)
- Iteration 2: Gate **PASS** (Reviewer 1 APPROVE, Reviewer 2 APPROVE, Challenger 1 APPROVE, Challenger 2 APPROVE, Forensic Auditor CLEAN)

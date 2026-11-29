# Project: Cyberpunk Megapolis Modernization (Phases 1 & 2)

## Architecture
Cyberpunk Megapolis is an expansive web-based 3D simulation running unbundled vanilla ES modules across 9 distinct environments (City Core metropolis + 8 destination worlds: AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO).
This modernization project upgrades the underlying engine to modern Three.js (r173+), integrates shared WebAssembly loaders (Draco, KTX2 / Basis Universal, Meshopt), executes an offline asset compression pipeline (ORM channel pre-packing, multiple-of-4 dimension normalization, dual-mode KTX2 texture transcoding, and gltfpack GLB optimization), and wires all 9 scenes to active compressed assets with transparent fallbacks and zero regressions.

```
                  +----------------------------------------------+
                  |                  index.html                  |
                  |       (ES Import Map: three, addons, tsl)    |
                  +----------------------------------------------+
                                         |
                                         v
                  +----------------------------------------------+
                  |         src/loaders/AssetManager.js          |
                  +----------------------------------------------+
                         /               |               \
                        v                v                v
          +--------------------+ +---------------+ +--------------------+
          | DRACOLoaderSingl.  | | KTX2LoaderSing| |   MeshoptDecoder   |
          | (Worker pool cap)  | | (Basis WASM)  | | (SIMD / WASM)      |
          +--------------------+ +---------------+ +--------------------+
                        \                |                /
                         v               v               v
                  +----------------------------------------------+
                  |          Shared THREE.GLTFLoader             |
                  +----------------------------------------------+
                                         |
         +-------------------------------+-------------------------------+
         |                               |                               |
         v                               v                               v
+------------------+           +-------------------+           +------------------+
|  City Core Scene |           |  AIRPORT / BEACH  |           | RESORT / SHINTO  |
|  (Metropolis)    |           |  CRUISE / JUNGLE  |           | LA / ZOO Scenes  |
+------------------+           +-------------------+           +------------------+
         |                               |                               |
         +-------------------------------+-------------------------------+
                                         |
                                         v
                  +----------------------------------------------+
                  |  Texture & Asset Loading Layer               |
                  |  - Try .ktx2 via KTX2LoaderSingleton         |
                  |  - Fast fallback to original source (.webp)  |
                  |  - Direct glTF 2.0 ORM (no CPU swizzling)    |
                  |  - Optimized GLBs (lion 3 clips, decimate)   |
                  +----------------------------------------------+
```

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Vendor Upgrade to Three.js r173+ | Core ES module (`three.module.js`), TSL (`three.tsl.js`), WebGPU (`three.webgpu.js`), and addons (`GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `PointerLockControls`, `BufferGeometryUtils`, `WorkerPool`, `ktx-parse`, `zstddec`, `ColorSpaces`, `meshopt_decoder`, postprocessing suite) | M1 | Survey / AUDIT_PLAN §4.1 |
| 2 | Basis Universal & Draco WASM Transcoders | `vendor/basis/basis_transcoder.js`/`.wasm` (527 KB) and `vendor/draco/` r173 WASM binaries | M1 | Survey / AUDIT_PLAN §4.4 |
| 3 | Import Map & Server MIME Updates | `index.html` import map registration (`three`, `three/addons/`, `three/tsl`, `three/webgpu`) and `serve.py` MIME mappings (`.wasm`, `.ktx2`, `.glb`) with CORS | M1 | Survey / AUDIT_PLAN §2.1.3 |
| 4 | Shared Loader Singletons & AssetManager | `src/loaders/DRACOLoaderSingleton.js`, `src/loaders/KTX2LoaderSingleton.js`, `src/loaders/AssetManager.js` with auto-wired GLTFLoader and `loadCompressedTexture` | M1 | Survey / AUDIT_PLAN §4.4 |
| 5 | Shinto Depth Buffer & Camera Calibration | Deactivate `logarithmicDepthBuffer: false` in `main-SHINTO.js:47`, set near 0.3m, far 1200m to restore GPU Early-Z/Hi-Z rejection | M1 | Survey / AUDIT_PLAN §2.2.2 |
| 6 | Runtime Verification Test Harness | Standalone `test_loader.html` verifying Draco, KTX2 UASTC, KTX2 ETC1S, and Meshopt decoding with `window.__LOADER_TEST_RESULTS__` | M1 | Survey / AUDIT_PLAN §5.1 |
| 7 | Multiple-of-4 Dimension Normalization | `tools/normalize_dimensions.py` scaling the 12 non-mult4 paintings (`cruise-monet/`, `resort-matisse/`) via Lanczos resampling (<0.17% delta) to prevent `toktx` aborts | M2 | Survey / AUDIT_PLAN §3.2 |
| 8 | Offline ORM Pre-Packing Tool | `tools/pack_orm.py` converting 61 MetallicSmoothness + 36 AO maps into glTF 2.0 ORM maps ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$), eliminating 5 CPU canvas swizzle loops | M2 | Survey / AUDIT_PLAN §3.2 |
| 9 | KTX2 Texture Batch Compression Pipeline | Setup `toktx` (KTX-Software 4.4.2), execute `tools/compress_textures.sh` for UASTC (Normals/ORM/Emissive) & ETC1S (Albedo), generate `data/textures_ktx2.json` | M2 | Survey / AUDIT_PLAN §3.1 |
| 10 | GLB Model Optimization & Clip Stripping | Safely backup 55 GLBs to `models_backup/`, strip 143 unused clips from `lion.glb` (`tools/strip_glb_clips.py`), decimate `peacock.glb` (80k -> 12k tris), run `tools/optimize_glbs.sh` via `gltfpack` | M2 | Survey / AUDIT_PLAN §3.2 |
| 11 | Universal 9-Scene Integration & Fallback Wiring | Wire `AssetManager` across City Core + 8 destination scenes, hooking `.ktx2` textures, binding pre-baked ORM maps, sharing loader pools, loading optimized GLBs, with original source fallbacks | M3 | Survey / User Request §2 |
| 12 | Automated Playwright E2E Verification Suite | Multi-tier test suite (`tests/verify_all_scenes.py`) validating all 9 scene URL parameters (`?map=...`) and `test_loader.html` with zero console/network errors and verified rendering | M4 | Survey / AUDIT_PLAN §5.3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Phase 1: Shared Loader Infrastructure & Runtime Verification Harness | Features 1–6: Three.js r173+, Basis/Draco WASM, import maps, `serve.py` MIME types, shared loaders, Shinto depth fix, `test_loader.html` | none | DONE |
| M2 | Phase 2: Offline Asset Compression Pipeline & Asset Generation | Features 7–10: `tools/normalize_dimensions.py`, `tools/pack_orm.py`, `tools/compress_textures.sh`, `tools/strip_glb_clips.py`, `models_backup/`, GLB optimization | M1 | DONE |
| M3 | Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks | Feature 11: Active scene integration across all 9 environments (City + AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO), bypassing canvas swizzling, with source texture fallback | M1, M2 | DONE |
| M4 | E2E Testing Track & Final Acceptance Verification | Feature 12: Dual-track test harness, automated Playwright verification across all 9 scenes + test_loader.html, `TEST_READY.md`, zero console errors, performance validation | M1, M2, M3 | DONE |

## Interface Contracts
### `src/loaders/DRACOLoaderSingleton.js`
- `getSharedDRACOLoader()`: returns singleton `THREE.DRACOLoader` instance pointing to `./vendor/draco/`, with `workerLimit` capped at `Math.min(navigator.hardwareConcurrency || 4, 4)`.

### `src/loaders/KTX2LoaderSingleton.js`
- `getSharedKTX2Loader(renderer)`: returns singleton `THREE.KTX2Loader` instance with `setTranscoderPath('./vendor/basis/')` and initialized with `detectSupport(renderer)`.

### `src/loaders/AssetManager.js`
- `initAssetLoaders(renderer)`: initializes singleton loaders with renderer context.
- `getGLTFLoader(renderer)`: returns singleton `THREE.GLTFLoader` with DRACOLoader, KTX2Loader, and MeshoptDecoder pre-wired.
- `loadCompressedTexture(renderer, path, options)`: checks if KTX2 is supported/available (via `data/textures_ktx2.json` or path replacement), attempts `.ktx2` load, falls back seamlessly to original source path (`.webp`, `.jpg`, `.png`).
- `applyORMMap(material, ormTexture, options)`: assigns pre-baked ORM map to `material.roughnessMap`, `material.metalnessMap`, and `material.aoMap`, setting `roughness = 1.0`, `metalness = 1.0` (or preserving metalness if `roughnessOnly: true`).

## Code Layout
- `vendor/three/`: `three.module.js`, `three.tsl.js`, `three.webgpu.js`
- `vendor/addons/`: Addon modules (`loaders/`, `controls/`, `utils/`, `math/`, `libs/`, `postprocessing/`, `shaders/`)
- `vendor/basis/`: `basis_transcoder.js`, `basis_transcoder.wasm`
- `vendor/draco/`: `draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js`
- `src/loaders/`: `DRACOLoaderSingleton.js`, `KTX2LoaderSingleton.js`, `AssetManager.js`
- `tools/`: `fetch_vendor.py`, `normalize_dimensions.py`, `pack_orm.py`, `compress_textures.sh`, `strip_glb_clips.py`, `optimize_glbs.sh`
- `models_backup/`: Read-only SHA256-verified backup of all 55 original uncompressed GLB models
- `tests/`: `verify_all_scenes.py`, `test_loader_playwright.py`
- `test_loader.html`: Standalone runtime verification harness

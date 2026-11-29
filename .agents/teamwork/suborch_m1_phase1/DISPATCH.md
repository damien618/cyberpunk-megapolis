## 2026-11-10T20:25:18Z

You are the Sub-Orchestrator for Milestone 1 (Phase 1: Shared Loader Infrastructure, Three.js r173+ Upgrade & Runtime Verification Harness).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1.
Your parent conversation ID is e65260b8-9ae8-4d06-9983-6a20ba029f96.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- Detailed Survey Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1/survey_phase1_report.md
- Master Plan Reference: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md

Your scope (Milestone 1):
1. Upgrade `vendor/` to Three.js r173+ cleanly using an automated fetch script (`tools/fetch_vendor.py` pulling official `three-0.173.0.tgz` from npm):
   - `vendor/three/three.module.js`, `three.tsl.js`, `three.webgpu.js`
   - `vendor/addons/loaders/GLTFLoader.js`, `DRACOLoader.js`, `KTX2Loader.js`
   - `vendor/addons/controls/PointerLockControls.js`
   - `vendor/addons/utils/BufferGeometryUtils.js`, `WorkerPool.js` (mandatory for KTX2Loader)
   - `vendor/addons/math/ColorSpaces.js` (mandatory for KTX2Loader)
   - `vendor/addons/libs/ktx-parse.module.js`, `zstddec.module.js` (mandatory for KTX2Loader)
   - `vendor/addons/libs/meshopt_decoder.module.js`
   - `vendor/addons/postprocessing/*` suite and `shaders/*`
   - `vendor/basis/basis_transcoder.js`, `basis_transcoder.wasm` (527 KB)
   - `vendor/draco/draco_decoder.js`, `draco_decoder.wasm`, `draco_wasm_wrapper.js`
2. Update `index.html` native import map (lines 803-808) supporting `three`, `three/addons/`, `three/tsl`, `three/webgpu`.
3. Update `serve.py` with `extensions_map` (`.wasm`: `application/wasm`, `.ktx2`: `image/ktx2`, `.glb`: `model/gltf-binary`, `.gltf`: `model/gltf+json`) and CORS headers (`Access-Control-Allow-Origin: *`).
4. Implement shared loader singletons:
   - `src/loaders/DRACOLoaderSingleton.js` (hardware concurrency worker pool limit).
   - `src/loaders/KTX2LoaderSingleton.js` (pointing to `./vendor/basis/`, `detectSupport(renderer)`).
   - `src/loaders/AssetManager.js` (providing shared `getGLTFLoader(renderer)` pre-wired with Draco, KTX2, Meshopt, and `loadCompressedTexture`).
5. Fix `main-SHINTO.js`:
   - Line 47: change `logarithmicDepthBuffer: true` to `logarithmicDepthBuffer: false`.
   - Line 62: set camera near `0.3`, far `1200` to restore GPU Early-Z/Hi-Z depth testing with zero z-fighting.
6. Create `test_loader.html` runtime verification harness:
   - Standalone minimal WebGL 2 viewport.
   - Interactive DOM status overlay & automated testing matrix: Draco mesh (`glb/Car.glb`), KTX2 UASTC, KTX2 ETC1S, Meshopt decoding.
   - Expose `window.__LOADER_TEST_RESULTS__` for headless assertions.

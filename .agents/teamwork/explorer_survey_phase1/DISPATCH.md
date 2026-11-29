## 2026-11-10T19:51:17Z
You are a read-only specification investigator (teamwork_spec_miner).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1.
You MUST NOT modify any source code files. You are strictly read-only and analytical.

Read ORIGINAL_REQUEST.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md and AUDIT_AND_MODERNIZATION_PLAN.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md.

Your objective is to conduct a thorough technical survey for **Phase 1: Shared Loader Infrastructure, Vendor Upgrade & Runtime Verification Harness**:
1. Inspect `vendor/three/` and `vendor/addons/` in the codebase. Document the current Three.js files, versions, and every addon file currently in use (GLTFLoader, DRACOLoader, PointerLockControls, BufferGeometryUtils, post-processing passes, etc.).
2. Determine how to upgrade to Three.js r173+ cleanly without a bundler:
   - Identify exact vendor files required: `three.module.js`, `three.tsl.js`, `three.webgpu.js`, required addons in `vendor/addons/` (loaders, controls, utils, postprocessing).
   - Identify Basis Universal WASM transcoders (`basis_transcoder.js`, `basis_transcoder.wasm`) needed in `vendor/basis/`.
   - Identify MeshoptDecoder (`meshopt_decoder.js` / WASM) needed for meshopt decompression.
   - Investigate how best to obtain/fetch or vendor these r173+ files (e.g. via npm pack three@0.173.0 / curl from unpkg/cdnjs / curl official three.js repo).
3. Inspect `index.html`: analyze import maps, script tags, CSS, and container elements. Detail exact updates needed for r173+ module paths.
4. Inspect `serve.py`: analyze existing MIME types and socket backlog. Specify the exact code changes needed to support `application/wasm` with proper caching/headers so that WebAssembly decoders (`basis_transcoder.wasm`, `draco_decoder.wasm`, `meshopt_decoder.wasm`) stream and instantiate cleanly without Chrome warnings.
5. Inspect `main-SHINTO.js`: locate line 47 (`logarithmicDepthBuffer: true`) and camera near/far setup. Document exact code changes to deactivate logarithmic depth and calibrate camera near (0.3m) / far (1200m) with zero z-fighting.
6. Detail architectural design for shared loaders:
   - `src/loaders/DRACOLoaderSingleton.js` (singleton pattern, worker pool limit based on hardwareConcurrency).
   - `src/loaders/KTX2LoaderSingleton.js` (singleton pattern, transcoder path `./vendor/basis/`, `detectSupport(renderer)`).
   - Shared `AssetManager.js` / loader wire-up wiring KTX2Loader and DRACOLoader and MeshoptDecoder into `GLTFLoader`.
7. Detail design for `test_loader.html`:
   - Standalone test harness page.
   - Minimal Three.js WebGL 2 viewport with orbit/simple camera.
   - Automated tests: test loading Draco-compressed mesh, test loading KTX2 UASTC texture, test loading KTX2 ETC1S texture, test loading Meshopt-compressed GLB.
   - DOM UI status indicator & console logging verification.

Document all findings with exact file paths, line numbers, code snippets, and action plans in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1/survey_phase1_report.md`
and produce your final handoff at:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1/handoff.md`.
Communicate your completion back to parent when done.

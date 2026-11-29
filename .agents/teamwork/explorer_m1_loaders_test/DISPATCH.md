# Dispatch to Explorer 3: Shared Loader Singletons & Runtime Verification Harness Analysis

Mandatory reading:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Existing models in `glb/` (e.g. `glb/Car.glb`, `glb/Shinto.glb`, etc.)

Task:
1. Design `src/loaders/DRACOLoaderSingleton.js`:
   - Singleton pattern exporting `getDRACOLoader()` or instance.
   - Configure decoder path (`vendor/draco/`).
   - Hardware concurrency worker pool limit (`navigator.hardwareConcurrency || 4`).
2. Design `src/loaders/KTX2LoaderSingleton.js`:
   - Singleton pattern exporting `getKTX2Loader(renderer)`.
   - Transcoder path (`vendor/basis/`).
   - Calling `detectSupport(renderer)`.
3. Design `src/loaders/AssetManager.js`:
   - Methods: `getGLTFLoader(renderer)`, `loadGLTF(url, renderer)`, `loadCompressedTexture(url, renderer)`.
   - Wire Draco loader, KTX2 loader, and Meshopt decoder (`MeshoptDecoder` from `three/addons/libs/meshopt_decoder.module.js`).
4. Design `test_loader.html`:
   - Minimal standalone WebGL 2 test page with Three.js r173 canvas.
   - Visual status HUD/overlay on screen showing pass/fail status of tests.
   - Test execution matrix:
     a. Draco geometry decoding via `glb/Car.glb` (or minimal test asset).
     b. KTX2 UASTC / ETC1S loading & transcoding (or synthetic / fixture verification).
     c. Meshopt decoding initialization.
   - Expose test results on `window.__LOADER_TEST_RESULTS__ = { ready: boolean, passed: boolean, results: [...] }` so it can be verified headlessly.
   - Propose headless automated runner script (e.g. `tools/verify_loaders.py` or node/playwright test).
Write your analysis and handoff report in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/handoff.md`


## 2026-11-10T20:27:17Z
You are Explorer 3 (Loaders & Test Harness Explorer) for Milestone 1.
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test.
Please read your dispatch instructions at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/DISPATCH.md.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md

Investigate and design DRACOLoaderSingleton.js, KTX2LoaderSingleton.js, AssetManager.js, and the test_loader.html runtime verification harness (including headless assertion strategy).
Deliver your structured handoff report to:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/handoff.md
Send a completion message back to me when finished.

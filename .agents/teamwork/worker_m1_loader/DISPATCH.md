# Dispatch to Worker: Milestone 1 Implementation

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Explorer 1 Handoff (Vendor & Extraction): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_vendor/handoff.md
- Explorer 2 Handoff (Server, Import Map, Early-Z): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_server_html/handoff.md
- Explorer 3 Handoff (Loaders & Test Harness): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/handoff.md
- Explorer 3 Proposed Source Files:
  - `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/proposed_DRACOLoaderSingleton.js`
  - `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/proposed_KTX2LoaderSingleton.js`
  - `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/proposed_AssetManager.js`
  - `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/proposed_test_loader.html`
  - `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_loaders_test/proposed_test_loader_playwright.py`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Write Ownership (Exclusive):
- `tools/fetch_vendor.py`
- `vendor/**`
- `serve.py`
- `index.html`
- `src/loaders/DRACOLoaderSingleton.js`
- `src/loaders/KTX2LoaderSingleton.js`
- `src/loaders/AssetManager.js`
- `main-SHINTO.js`
- `test_loader.html`
- `tests/test_loader_playwright.py`

Implementation Steps:
1. Implement `tools/fetch_vendor.py` per Explorer 1's specification and run it to fetch `three-0.173.0.tgz` from npm and extract all 29 mapped vendor files (including `three.core.js`, `three.tsl.js`, `three.webgpu.js`, KTX2 dependencies, Basis transcoders, Draco decoders, Meshopt decoder). Verify all files are present.
2. Update `serve.py` per Explorer 2's specification:
   - Add MIME mappings for `.wasm`, `.ktx2`, `.glb`, `.gltf`, `.bin`, `.woff2`.
   - Add CORS headers: `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`.
   - Implement `do_OPTIONS` handler.
3. Update `index.html` lines 803-808 with the native import map:
   - `"three": "./vendor/three/three.module.js"`
   - `"three/addons/": "./vendor/addons/"`
   - `"three/tsl": "./vendor/three/three.tsl.js"`
   - `"three/webgpu": "./vendor/three/three.webgpu.js"`
4. Implement loader singletons in `src/loaders/`:
   - `src/loaders/DRACOLoaderSingleton.js`
   - `src/loaders/KTX2LoaderSingleton.js`
   - `src/loaders/AssetManager.js`
5. Fix `main-SHINTO.js`:
   - Line 47: change `logarithmicDepthBuffer: true` to `logarithmicDepthBuffer: false`.
   - Line 62: set camera near `0.3`, far `1200`.
6. Implement `test_loader.html` and `tests/test_loader_playwright.py`.
7. Execute verification:
   - Start the dev server.
   - Run curl checks for MIME types and CORS headers.
   - Run `.venv/bin/python3 tests/test_loader_playwright.py 8000` (or whichever port is active).
   - Confirm all 6 tests in the test matrix pass and exit code is 0.

Deliver your structured handoff report to:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader/handoff.md`
Send a completion message back to me when finished.


## 2026-11-10T20:39:40Z
[Message from 13c865f5-3eac-409e-bf0e-f2d823f07253]
You are Worker 1 (Milestone 1 Implementation Worker) for Milestone 1.
Implement all 6 Milestone 1 deliverables per the specifications in DISPATCH.md.

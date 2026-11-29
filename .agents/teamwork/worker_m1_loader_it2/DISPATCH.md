# Dispatch to Worker 2: Milestone 1 Iteration 2 Bug Fixes & Verification

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md
- Explorer 1 (it2) Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_it2_harness/handoff.md
- Explorer 2 (it2) Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_it2_lifecycle/handoff.md
- Explorer 3 (it2) Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_it2_regression/handoff.md
- Reviewer 2 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/reviewer_m1_loaders/handoff.md
- Challenger 1 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/challenger_m1_draco_concurrency/handoff.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected. Ensure all command output reported in your handoff is authentic and completely unedited.

Write Ownership (Exclusive):
- `tests/test_loader_playwright.py`
- `src/loaders/AssetManager.js`

Tasks to Implement:
1. `tests/test_loader_playwright.py`:
   - Update `argparse` to support both optional positional port argument and `--port` without destination collision:
     ```python
     parser.add_argument('pos_port', nargs='?', type=int, default=None, metavar='PORT', help='Target HTTP server port (positional)')
     parser.add_argument('--port', type=int, default=None, help='Target HTTP server port')
     ...
     port = args.port if args.port is not None else (args.pos_port if args.pos_port is not None else 8000)
     ```
   - In `BENIGN_CONSOLE`, add `'Failed to load resource: the server responded with a status of 404'` (or contextual fallback probe filter) so that expected 404s when testing the fallback pipeline do not fail the test suite.
2. `src/loaders/AssetManager.js`:
   - Change `const gltfLoaderCache = new WeakMap();` to `let gltfLoaderCache = new WeakMap();`.
   - In `disposeAssetLoaders()`, add `gltfLoaderCache = new WeakMap();`.
   - In `getGLTFLoader()`, ensure cached loaders update their Draco/KTX2 decoders if singletons were disposed externally.
   - In `loadCompressedTexture()`, attach rejection eviction:
     ```javascript
     loadPromise.catch(() => {
       if (textureCache.get(cacheKey) === loadPromise) {
         textureCache.delete(cacheKey);
       }
     });
     ```

Verification to Execute:
1. Test runner CLI positional invocation:
   `.venv/bin/python3 tests/test_loader_playwright.py 8000`
   Verify exit code 0 and 6/6 tests passing.
2. Test runner CLI flag invocation:
   `.venv/bin/python3 tests/test_loader_playwright.py --port 8000`
   Verify exit code 0.
3. Draco concurrency & lifecycle stress suite:
   `.venv/bin/python3 tests/test_draco_stress.py`
   Verify exit code 0 and 11/11 tests passing (including `adv-4`).

Deliver your structured handoff report to:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader_it2/handoff.md`
Send a completion message back to me when finished.


## 2026-11-10T21:13:39Z
You are Worker 2 (Milestone 1 Fix Worker) for Milestone 1 Iteration 2.
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader_it2.

Please read your dispatch instructions at:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader_it2/DISPATCH.md

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/SCOPE.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected. Ensure all command output reported in your handoff is authentic and completely unedited.

Implement the exact fixes in tests/test_loader_playwright.py and src/loaders/AssetManager.js.
Execute the full verification suites (.venv/bin/python3 tests/test_loader_playwright.py 8000 and .venv/bin/python3 tests/test_draco_stress.py) and confirm 100% pass rates.
Deliver your report to:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m1_loader_it2/handoff.md
Send a completion message back to me when finished.

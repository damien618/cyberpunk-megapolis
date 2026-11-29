# Dispatch: Worker 1 (E2E Test Infrastructure & Test Runner Implementer)

## Context
E2E Testing Track Orchestration for Cyberpunk Megapolis Modernization (Phases 1 & 2).

## Mandatory Reading
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_e2e_testing/SCOPE.md
- Explorer 1 Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_1/handoff.md
- Explorer 2 Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_2/handoff.md
- Explorer 3 Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_3/handoff.md

## Scope & Write Ownership
You exclusively own and must implement:
1. `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/TEST_INFRA.md` (and copy to `.agents/teamwork/TEST_INFRA.md`): Authoritative 4-tier test strategy covering all 12 features from `PROJECT.md § Feature Inventory`.
2. `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/tests/test_loader_playwright.py`: Standalone Playwright test runner targeting `test_loader.html`, verifying `window.__LOADER_TEST_RESULTS__` (Draco, KTX2 UASTC, KTX2 ETC1S, MeshoptDecoder).
3. `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/tests/verify_all_scenes.py`: Comprehensive test runner covering all 9 environments (City default + 8 maps: airport, beach, cruise, jungle, la, resort, shinto, zoo), verifying 0 fatal errors, 0 required asset 404s, active WebGL rendering, rAF progression, and non-blank canvas output.
4. Any required supporting modules in `tests/`.

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Technical Requirements & Guidelines
1. **Playwright Browser Launch Flags**:
   - MUST use `['--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader']` with `PLAYWRIGHT_BROWSERS_PATH` pointing to `.venv/pw-browsers`.
   - DO NOT USE `--use-angle=swiftshader` (empirically proven to disable WebGL 2 on macOS Chromium 122+).
2. **Server Management**:
   - Check if port 8000 is open. If not open, start `serve.py` in background and clean up properly on exit.
   - Ensure MIME headers and CORS are supported.
3. **Execution & Verification**:
   - Run both test scripts using `.venv/bin/python3` to verify they execute properly, handle edge cases cleanly, and format clear terminal/JSON reports.
   - Document verification commands and test results in your handoff report.

## Deliverables
- State folder: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_e2e_r1`
- Write `changes.md` and `handoff.md` in your state folder.
- Send completion message to parent upon completion.


## 2026-11-10T20:45:53Z
You are Worker 1 (E2E Test Writer & Implementer) for the E2E Testing Track of Cyberpunk Megapolis Modernization.
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_e2e_r1.

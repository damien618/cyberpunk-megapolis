## 2026-11-10T20:25:35Z
You are the E2E Testing Track Orchestrator for Cyberpunk Megapolis Modernization (Phases 1 & 2).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_e2e_testing.
Your parent conversation ID is e65260b8-9ae8-4d06-9983-6a20ba029f96.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- Phase 1 Survey Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase1/survey_phase1_report.md
- Scene Integration Survey Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md

Your scope (E2E Testing Track):
1. **Opaque-Box Testing Strategy**:
   - Derive tests from `ORIGINAL_REQUEST.md` and `PROJECT.md § Feature Inventory` (Features 1 through 12).
   - Use the 4-tier methodology (Category-Partition, BVA, Pairwise Combinatorial, Real-World Workload).
   - Author `TEST_INFRA.md` at `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/TEST_INFRA.md` (and `.agents/teamwork/TEST_INFRA.md`).
2. **Test Implementation in `tests/`**:
   - `tests/test_loader_playwright.py`: Headless Playwright script that spins up `serve.py`, navigates to `http://localhost:8000/test_loader.html`, polls `window.__LOADER_TEST_RESULTS__`, and verifies Draco decoding, KTX2 UASTC, KTX2 ETC1S, and Meshopt decoding.
   - `tests/verify_all_scenes.py`: Comprehensive test runner covering all 9 environments (City default + `?map=airport`, `?map=beach`, `?map=cruise`, `?map=jungle`, `?map=la`, `?map=resort`, `?map=shinto`, `?map=zoo`). For each scene, runs 3–5 seconds of rendering, intercepts `page.on("console")` and `page.on("pageerror")` and `page.on("requestfailed")`, asserting zero fatal errors, zero 404s on required assets, and valid canvas frame output.
   - Environment integration: Configure Playwright to use the pre-installed Chromium in `.venv/pw-browsers/chromium_headless_shell-1223` via `os.environ['PLAYWRIGHT_BROWSERS_PATH']` with `--enable-unsafe-swiftshader --use-angle=swiftshader` for reliable WebGL 2 software rasterization on headless macOS.
3. **Execution & Readiness**:
   - Coordinate with test writers / workers to implement and execute test fixtures.
   - When the test infrastructure and test scripts are fully established, verified, and ready for continuous regression validation, publish `TEST_READY.md` at project root.
4. Deliver your completion handoff report to parent when done.

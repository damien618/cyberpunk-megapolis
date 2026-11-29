# Changes: E2E Test Hardening & Remediation (Worker 2)

**Track**: E2E Testing Track  
**Milestone**: Milestone T4 Readiness  
**Date**: 2026-11-10  
**Agent**: Worker 2 (`teamwork_worker_e2e_r2`)  

---

## 1. Summary of Changes

In response to findings from Challenger 1 (`teamwork_challenger_e2e_r1_1`), Challenger 2 (`teamwork_challenger_e2e_r1_2`), and the Forensic Auditor (`teamwork_auditor_e2e_r1`), both primary test runners were hardened against adversarial scenarios, false positives, silent omissions, and unhandled failure modes:

1. **`tests/test_loader_playwright.py`**:
   - Enforced item-level matrix validation: every individual test item in `results.get('results', [])` must have `item.get('passed') is True`.
   - Enforced zero failure summary: `results.get('summary', {}).get('failed', 0) == 0`.
   - Enforced minimum test count: `len(results.get('results', [])) >= 6` for production `test_loader.html`, and `>= 1` for mock matrix payloads (strictly rejecting empty `[]` test matrices).
   - Added post-completion event loop flush (`page.wait_for_timeout(200)`) to ensure late unhandled async page errors surface before evaluation.
   - Verified that all 14/14 tests in `scratch/adversarial_loader_harness.py` pass with exit code 0.

2. **`tests/verify_all_scenes.py`**:
   - **Strict Scene Argument Validation**: Validates `--scenes` input against known scene identifiers in `ALL_SCENES`. Any unknown scene name or empty `--scenes ""` causes immediate exit with status code 2 and usage instructions.
   - **Early PageError Detection**: Polling loop during canvas wait checks `page_errors` and `console_errors` every 100ms. If an unhandled JavaScript exception or shader crash occurs, the test runner fails immediately with diagnostic details rather than blocking for 35s.
   - **Pillow RGB Differencing Defense**: All screenshots are converted to `'RGB'` before differencing, and the difference image is defended with `.convert('RGB').getbbox()`, eliminating Pillow's RGBA `alpha_only=True` bounding box omission.
   - **Genuine Scene rAF & Three.js Frame Verification**: Replaced synthetic `requestAnimationFrame` loop in `page.evaluate` with page-level instrumentation (`window.__sceneFrameCount`) and Three.js renderer inspection (`window.__renderer.info.render.frame`).
   - **Canvas-Scoped Screenshotting**: Screenshots target `#app canvas` directly via locator, preventing body margins from masking solid-color or blank framebuffer failures.
   - Verified that all 6/6 tests in `scratch/adversarial_failure_harness.py` pass.

3. **`TEST_READY.md`**:
   - Published at repository root documenting test runner execution commands, 4-tier opaque-box test strategy, complete Feature Inventory (Features 1–12) mapping, and readiness certification.

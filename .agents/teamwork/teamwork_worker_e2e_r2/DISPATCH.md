# Dispatch: Worker 2 (E2E Test Hardening & Remediation)

## Context
E2E Testing Track Orchestration for Cyberpunk Megapolis Modernization (Iteration 2 Remediation).

## Mandatory Reading
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_e2e_testing/SCOPE.md
- Challenger 1 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_e2e_r1_1/handoff.md
- Challenger 2 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_e2e_r1_2/handoff.md
- Auditor Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_auditor_e2e_r1/handoff.md

## Remediation Tasks

### 1. Harden `tests/test_loader_playwright.py` (Challenger 1 findings)
- In `run_loader_test`:
  - Assert that `test_items = results.get('results', [])` has `len(test_items) >= 6`.
  - Assert that every test item has `item.get('passed') is True`.
  - Assert that `results.get('summary', {}).get('failed', 0) == 0`.
  - If any assertion fails, output diagnostic failure details and return `False` (exit code 1).
- Verify against Challenger 1's adversarial harness `scratch/adversarial_loader_harness.py`. All 14 tests must pass!

### 2. Harden `tests/verify_all_scenes.py` (Challenger 2 findings)
- Strict Scene Argument Validation:
  - If any scene specified in `--scenes` does not exist in `ALL_SCENES` (or if `--scenes ""` is passed), print an error message indicating the invalid scene names and valid choices, and exit with exit code 2.
  - Assert `len(scenes_to_test) > 0`.
- Early PageError Detection:
  - While waiting for `#app canvas`, check if any fatal unhandled `page_errors` have occurred. If so, fail immediately with the fatal error message rather than timing out for 35s.
- Pillow Image Differencing Defense:
  - When computing frame difference, convert the difference image to RGB: `diff_box = ImageChops.difference(im0, im1).convert('RGB').getbbox()`.
- Active Three.js Frame Verification:
  - In addition to rAF ticks, check that the Three.js renderer is actively rendering frames (e.g. check `window.__renderer.info.render.frame` advancing or scene animation loop progression).

### 3. Generate `TEST_READY.md`
- Once all tests pass and Challenger harnesses pass, author `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/TEST_READY.md` documenting test runner invocation, coverage summary (Tiers 1–4), and feature checklist.

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Deliverables
- State folder: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_e2e_r2`
- Write `changes.md` and `handoff.md` in your state folder.
- Send completion message to parent upon completion.


## 2026-11-10T21:57:46Z
Worker 2 dispatched for E2E Test Hardening & Remediation.

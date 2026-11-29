# Progress: Worker 3 (Integrity Remediation)

Last visited: 2026-11-10T23:39:30Z

## Status
In Progress

## Steps
- [x] Read DISPATCH.md, SCOPE.md, PROJECT.md, Reviewer 2 handoff report.
- [x] Created BRIEFING.md with mission, identity, constraints, and architecture plan.
- [x] Implement Task 1 in `tests/verify_all_scenes.py`:
  - Hooked `window.requestAnimationFrame` via `add_init_script` to increment `window.__sceneFrameCount`.
  - Sample `initial_frames` before observation window.
  - Sleep/observe for `duration` seconds via `page.wait_for_timeout(duration * 1000)`.
  - Sample `final_frames` and calculate `delta_frames = final - initial`.
  - Removed `and name == 'test_fail'` completely.
  - Removed synthetic Playwright rAF Promise loop.
  - Enforced `delta_frames >= 2` universally for all scenes without name filtering.
  - Returned both `raf_ticks: delta_frames` and `delta_frames: delta_frames`.
- [x] Implement Task 2 in `tests/test_loader_playwright.py`:
  - Removed `'mock_loader_pass.html'` reference on line 249.
- [x] Implement Task 3 in `TEST_READY.md`:
  - Accurately documented genuine frame tracking delta mechanism and decoupled loader checks.
- [x] Verified stalled static pattern WebGL:
  - `fail_static_pattern_webgl.html` with `name='city'` correctly raises `AssertionError: Scene city: Animation loop stalled (delta_frames=0 over 1s)`.
- [/] Run verification of `scratch/adversarial_loader_harness.py` (running).
- [ ] Run verification of `scratch/adversarial_failure_harness.py` (6/6).
- [ ] Run verification of `tests/verify_all_scenes.py --scenes city,zoo --duration 1`.
- [ ] Run verification of `tests/verify_all_scenes.py --scenes invalid_map` (code 2).
- [ ] Write `changes.md` and `handoff.md`.
- [ ] Notify parent orchestrator via send_message.

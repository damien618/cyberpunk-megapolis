# Handoff Report: Adversarial Challenge of `tests/verify_all_scenes.py` (Challenger 2)

**Milestone**: E2E Testing Track (Milestones T1–T4, Feature 12)  
**Agent**: Challenger 2 (Empirical Challenger & Adversarial Critic)  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_e2e_r1_2`  
**Date**: November 10, 2026  
**Status**: Hard Handoff (Adversarial stress-testing completed with empirical reproduction)  
**Verdict**: **REQUEST_CHANGES**

---

## 1. Observation

1. **Targeted Sweep Execution**:
   - Command: `.venv/bin/python3 tests/verify_all_scenes.py --scenes city,shinto --duration 1 --json scratch/test_city_shinto.json`
     * Result:
       ```
       ✓ PASS   | city         | 960x540     | 42     | 255     | YES     | 8.34s
       ✓ PASS   | shinto       | 960x540     | 2      | 255     | YES     | 104.85s
       Summary: 2/2 scenes verified in 113.95s. Overall Result: PASSED. Exit code: 0.
       ```
   - Command: `.venv/bin/python3 tests/verify_all_scenes.py --scenes zoo --duration 1 --json scratch/test_zoo.json`
     * Result:
       ```
       ✓ PASS   | zoo          | 960x540     | 62     | 247     | NO      | 19.61s
       Summary: 1/1 scenes verified in 22.4s. Overall Result: PASSED. Exit code: 0.
       ```

2. **Invalid Scene Names Input Testing**:
   - Command: `.venv/bin/python3 tests/verify_all_scenes.py --scenes invalid_map; echo "EXIT_CODE=$?"`
     * Output:
       ```
       Target Scenes: 0 scene(s)
       Summary: 0/0 scenes verified in 0.58s
       Overall Result: PASSED
       EXIT_CODE=0
       ```
   - Command: `.venv/bin/python3 tests/verify_all_scenes.py --scenes city,invalid_map; echo "EXIT_CODE=$?"`
     * Output:
       ```
       Target Scenes: 1 scene(s)
       ✓ PASS   | city         | 960x540     | 51     | 255     | YES     | 18.35s
       Summary: 1/1 scenes verified in 19.49s
       Overall Result: PASSED
       EXIT_CODE=0
       ```
   - Exact code in `tests/verify_all_scenes.py:317-320`:
     ```python
     if args.scenes == 'all':
         scenes_to_test = ALL_SCENES
     else:
         scene_names = [s.strip().lower() for s in args.scenes.split(',')]
         scenes_to_test = [s for s in ALL_SCENES if s[0] in scene_names]
     ```
     Unrecognized scene names are silently filtered out. When `scenes_to_test` is empty, `all_passed` remains `True`, and line 395 exits with `sys.exit(0)`.

3. **Decoupled rAF Measurement**:
   - In `scratch/adversarial_failure_harness.py`, an adversarial test fixture (`scratch/adversarial/fail_stalled_raf.html`) with no animation loop (no `requestAnimationFrame` invoked) was verified against `verify_scene`.
   - Result:
     ```
     [FAIL] Stalled rAF Loop: Unexpected PASS! Result: {'status': 'PASS', 'name': 'test_fail', 'raf_ticks': 61, ...}
     ```
   - Exact code in `tests/verify_all_scenes.py:244-255`:
     ```python
     raf_ticks = page.evaluate(
         '''async (ms) => new Promise(res => {
             let ticks = 0; const start = performance.now();
             function frame() {
                 ticks++;
                 if (performance.now() - start >= ms) res(ticks);
                 else requestAnimationFrame(frame);
             }
             requestAnimationFrame(frame);
         })''',
         duration * 1000,
     )
     ```
     This evaluates a synthetic rAF loop inside the browser context rather than measuring the Three.js scene's rendering ticks.

4. **Failure Condition Verifications**:
   - Context Loss: Caught with `Scene test_fail: WebGL context is lost`, exit code 1.
   - Asset 404: Caught with `Scene test_fail failed loading required assets: 404 ...`, exit code 1.
   - Blank Framebuffer: Caught with `Scene test_blank: Framebuffer is blank or solid color ((0, 0), (0, 0), (0, 0)) (spread=0)`, exit code 1.
   - Uncaught JS Error: Caught with `Scene test_fail encountered uncaught page errors: ...`, exit code 1 (when canvas mounts before crash).
   - Missing Canvas: Caught with `Page.wait_for_selector: Timeout 5000ms exceeded`, exit code 1. However, if a JavaScript crash occurs during initial evaluation, it blocks until selector timeout (35s) and masks the true fatal exception.

5. **Pillow Frame Differencing**:
   - In `scratch/stress_verify_runner.py`:
     ```python
     im1 = Image.new('RGBA', (10, 10), (100, 100, 100, 255))
     im2 = Image.new('RGBA', (10, 10), (100, 100, 100, 255))
     im2.putpixel((5, 5), (105, 100, 100, 255))
     d = ImageChops.difference(im1, im2)
     print(d.getbbox())  # Output: None
     ```
     Because `getbbox()` in Pillow defaults to `alpha_only=True` for RGBA images, constant alpha (diff=0) causes `getbbox()` to return `None`, ignoring RGB dynamics.

---

## 2. Logic Chain

1. **Dispatch Requirement vs. Observed CLI Behavior**:
   - Observation 2 directly contradicts Dispatch Task 3: *"Test invalid scene names and failure conditions (fatal errors, missing canvas, blank frame). Verify proper non-zero exit codes."*
   - Supplying `--scenes invalid_map` or `--scenes ""` yields `EXIT_CODE=0` and reports `PASSED`.
   - Supplying `--scenes city,invalid_scene` silently drops `invalid_scene`, tests only `city`, and exits with 0.
   - Therefore, input validation on scene names is broken and fails to enforce non-zero exit codes on invalid inputs.

2. **rAF Cadence Claim vs. Actual Measurement**:
   - The test claims to verify that the scene's animation loop is running (`rAF >= 2`).
   - Observation 3 proves that `page.evaluate` launches a new `requestAnimationFrame` loop that ticks independently of whether the scene's Three.js render loop is running.
   - In a completely stalled scene, `raf_ticks` returned 61, masking the animation failure.

3. **Error Reporting Fidelity**:
   - Observation 4 shows that while exit code 1 is correctly produced when canvas is missing, any fatal JavaScript exception that prevents canvas mounting is buried behind a 35-second `TimeoutError` on `#app canvas`.

4. **Image Differencing Robustness**:
   - Observation 5 demonstrates that Pillow `ImageChops.difference(im0, im1).getbbox()` can return `None` on valid pixel deltas if the screenshot has an RGBA mode.

---

## 3. Caveats

1. **Normal Scene Integrity**: All 9 real game scenes currently render properly without errors in baseline execution. The findings represent flaws in test runner rigor, boundary handling, and diagnostic fidelity, not crashes in the game's WebGL shaders.
2. **Execution Time**: Individual scene runs under CPU SwiftShader require between 8s (City) and 105s (Shinto). Full 9-scene sweeps take ~8.5 minutes.

---

## 4. Conclusion

**Verdict: REQUEST_CHANGES**

`tests/verify_all_scenes.py` must be updated with the following 4 fixes before final signoff:

1. **Strict Scene Name Validation**: Check `args.scenes` against known scene keys; if any invalid scene name is supplied or if 0 valid scenes are selected, print an error and exit with code 2.
2. **Accurate rAF/Render Loop Documentation or Hook**: Either hook into the Three.js scene renderer counter (or `window.__sceneFrameCount`) or explicitly label `raf_ticks` as `browser_raf_ticks` to avoid false claims of verifying scene animation loops.
3. **Early Exception Catching on Canvas Timeout**: Catch `TimeoutError` on `#app canvas` and immediately raise any collected `page_errors` so developers see the underlying JavaScript crash.
4. **RGBA Differencing Defense**: Ensure screenshot differencing converts images via `.convert('RGB')` before `ImageChops.difference` and `.getbbox()` calls.

---

## 5. Verification Method

To independently verify these findings:

```bash
# 1. Reproduce Invalid Scene Exit Code 0 Defect
.venv/bin/python3 tests/verify_all_scenes.py --scenes invalid_map; echo "EXIT_CODE=$?"
# Expected by Dispatch: non-zero exit code. Actual: 0 (PASSED)

# 2. Reproduce Partial Invalid Scene Silent Drop
.venv/bin/python3 tests/verify_all_scenes.py --scenes city,invalid_map; echo "EXIT_CODE=$?"
# Observed: 1/1 verified, invalid_map silently dropped, EXIT_CODE=0

# 3. Reproduce Decoupled rAF False Pass
.venv/bin/python3 scratch/adversarial_failure_harness.py
# Observed: Stalled rAF Loop reported raf_ticks: 61 and PASS

# 4. Reproduce Pillow RGBA getbbox Trimming Bug
.venv/bin/python3 scratch/stress_verify_runner.py
# Observed: 1-pixel diff bbox returns None on RGBA images
```

**Invalidation Conditions**:
- If `--scenes invalid_map` exits with non-zero code (e.g. exit code 2) and prints an unknown scene error.
- If `--scenes city,invalid_map` rejects the invalid scene name rather than silently ignoring it.
- If stalled animation loops cannot produce false positive rAF counts.

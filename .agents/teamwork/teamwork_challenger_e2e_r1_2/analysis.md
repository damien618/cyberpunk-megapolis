# Adversarial Review & Empirical Challenge Report: `tests/verify_all_scenes.py`

**Reviewer**: Challenger 2 (Empirical Challenger & Adversarial Critic)  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_e2e_r1_2`  
**Date**: November 10, 2026  
**Target Artifact**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/tests/verify_all_scenes.py`  
**Verdict**: **REQUEST_CHANGES**

---

## Challenge Summary

**Overall risk assessment**: **HIGH**

While `tests/verify_all_scenes.py` successfully runs and passes normal end-to-end scene sweeps under SwiftShader headless execution (`city,shinto` and `zoo`), empirical adversarial stress testing revealed **four significant defects and behavioral vulnerabilities**:

1. **[CRITICAL] Silent Exit Code 0 on Invalid Scene Names**: Running `--scenes invalid_map` or `--scenes ""` executes 0 scenes, reports `Overall Result: PASSED`, and exits with code 0 (`EXIT_CODE=0`). Furthermore, passing a typo such as `--scenes city,shinto_typo` silently discards the typo, tests only `city`, and passes with exit code 0.
2. **[HIGH] Decoupled rAF Cadence Check**: The `rAF` measurement in `page.evaluate()` measures the browser window's `requestAnimationFrame` loop created inside Playwright, **not** the scene's Three.js animation or render loop. In an adversarial test where the page had zero animation loop (`fail_stalled_raf.html`), the runner falsely reported `rAF: 61` and passed.
3. **[MEDIUM] Diagnostic Masking of Root-Cause JavaScript Exceptions**: If a fatal JavaScript crash occurs during scene initialization before the canvas element mounts to `#app`, `verify_scene` blocks on `page.wait_for_selector('#app canvas')` for the full 35s timeout. It then raises a generic Playwright `TimeoutError`, completely hiding the actual fatal JavaScript exception captured in `page_errors`.
4. **[MEDIUM] Pillow Differencing Vulnerability with RGBA Transparency**: `ImageChops.difference(im0, im1).getbbox()` defaults to `alpha_only=True` in Pillow. When diffing RGBA frames where alpha remains 255 (difference 0), `getbbox()` trims all pixels and returns `None`, falsely reporting no motion even if RGB channels underwent dynamic changes.

---

## Detailed Empirical Challenges

### [CRITICAL] Challenge 1: Silent Pass and Exit Code 0 on Invalid Scene Arguments

- **Assumption Challenged**: The test runner enforces proper input validation and returns a non-zero exit code when given invalid scene names or when no tests are executed.
- **Empirical Attack Scenario**:
  Executed CLI commands with invalid scene names:
  ```bash
  .venv/bin/python3 tests/verify_all_scenes.py --scenes invalid_map; echo "EXIT_CODE=$?"
  .venv/bin/python3 tests/verify_all_scenes.py --scenes city,invalid_map; echo "EXIT_CODE=$?"
  .venv/bin/python3 tests/verify_all_scenes.py --scenes ""; echo "EXIT_CODE=$?"
  ```
- **Observed Results**:
  ```text
  $ .venv/bin/python3 tests/verify_all_scenes.py --scenes invalid_map
  ==================================================================================
        CYBERPUNK MEGAPOLIS — 9-SCENE COMPREHENSIVE VERIFICATION SUITE
  ==================================================================================
  Target Scenes: 0 scene(s)
  Observation Window: 1s per scene
  Base URL: http://127.0.0.1:8000
  ----------------------------------------------------------------------------------
  STATUS   | SCENE        | CANVAS      | rAF    | SPREAD  | MOTION  | TIME
  ----------------------------------------------------------------------------------
  ----------------------------------------------------------------------------------
  Summary: 0/0 scenes verified in 0.58s
  Overall Result: PASSED
  ==================================================================================
  EXIT_CODE=0
  ```
  And for partial invalid scene names:
  ```text
  $ .venv/bin/python3 tests/verify_all_scenes.py --scenes city,invalid_map
  ✓ PASS   | city         | 960x540     | 51     | 255     | YES     | 18.35s
  Summary: 1/1 scenes verified in 19.49s
  Overall Result: PASSED
  EXIT_CODE=0
  ```
- **Root Cause**:
  Lines 317–320 in `tests/verify_all_scenes.py`:
  ```python
  if args.scenes == 'all':
      scenes_to_test = ALL_SCENES
  else:
      scene_names = [s.strip().lower() for s in args.scenes.split(',')]
      scenes_to_test = [s for s in ALL_SCENES if s[0] in scene_names]
  ```
  `scenes_to_test` filters only matching scenes without verifying if any elements in `scene_names` were unrecognized. When `scenes_to_test` is empty, the loop executes zero iterations, `results` is `{}` (`total_count = 0`), `all_passed` remains `True`, and line 395 executes `sys.exit(0 if all_passed else 1)` -> `sys.exit(0)`.
- **Blast Radius**:
  High. In continuous integration or developer workflows, typos in target scenes (e.g. `--scenes shinto,ariport`) or running deleted scene names will silently pass without running the intended tests, causing false positives and masking regressions.
- **Mitigation**:
  Validate `scene_names` strictly before running tests:
  ```python
  valid_scene_map = {s[0]: s for s in ALL_SCENES}
  if args.scenes == 'all':
      scenes_to_test = ALL_SCENES
  else:
      scene_names = [s.strip().lower() for s in args.scenes.split(',') if s.strip()]
      unknown_scenes = [name for name in scene_names if name not in valid_scene_map]
      if unknown_scenes:
          sys.stderr.write(
              f"Error: Unknown scene(s): {', '.join(unknown_scenes)}. "
              f"Available scenes: {', '.join(sorted(valid_scene_map.keys()))}\n"
          )
          sys.exit(2)
      if not scene_names:
          sys.stderr.write("Error: No scenes specified.\n")
          sys.exit(2)
      scenes_to_test = [valid_scene_map[name] for name in scene_names]
  ```

---

### [HIGH] Challenge 2: Deceptive rAF Cadence Check

- **Assumption Challenged**: The `rAF` column in the test suite verifies that the 3D scene's animation loop is ticking continuously.
- **Empirical Attack Scenario**:
  Injected an adversarial test page (`scratch/adversarial/fail_stalled_raf.html`) where the Three.js/WebGL animation loop was completely dead (no `requestAnimationFrame` called, static canvas). Ran `verify_scene` against this page.
- **Observed Results**:
  ```text
  [FAIL] Stalled rAF Loop: Unexpected PASS! Result: {
      'status': 'PASS',
      'name': 'test_fail',
      'label': 'Stalled rAF Loop',
      'duration_sec': 2.1,
      'canvas': {'width': 960, 'height': 540, 'hasGL': True, 'isLost': False},
      'raf_ticks': 61,
      'pixel_spread': 204,
      'dynamic_motion': False,
      'screenshot': '.../scratch/scenes/test_fail.png'
  }
  ```
- **Root Cause**:
  Lines 244–255 in `tests/verify_all_scenes.py`:
  ```python
  # Measure rAF Cadence over duration window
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
  This creates an independent callback closure calling `window.requestAnimationFrame`. It does **not** count the scene's internal render loop frames. As long as the browser process is alive and not locked up by a synchronous infinite loop, this independent closure ticks at 60 FPS, reporting `rAF: 61` even if the scene's rendering is completely frozen.
- **Blast Radius**:
  High. Gives false confidence that a scene's render loop is running when only the browser event loop is responsive. Actual frame rendering is only attested by pixel differencing (`dynamic_motion`), which itself is not asserted as fatal (e.g. `zoo` passed with `dynamic_motion: False`).
- **Mitigation**:
  1. Hook into the renderer frame counter if exposed (e.g. `window.__renderer?.info?.render?.frame` or an instrumentation hook `window.__sceneFrameCount++`).
  2. If relying on browser rAF, explicitly rename the metric to `browser_raf_ticks` or `event_loop_ticks` and document that it measures main-thread liveness rather than scene render throughput.

---

### [MEDIUM] Challenge 3: Masking of Fatal JavaScript Exceptions During Initialization

- **Assumption Challenged**: When a scene fails due to an uncaught JavaScript error, the test runner surfaces the error message.
- **Empirical Attack Scenario**:
  Created a test case where a JavaScript error occurs during script evaluation before `<canvas>` is mounted to `#app`.
- **Observed Results**:
  ```text
  [WARN] Missing Canvas: Caught exception, but expected 'Canvas missing or selector timeout', got:
  'Page.wait_for_selector: Timeout 5000ms exceeded.
  Call log:
    - waiting for locator("#app canvas") to be visible'
  ```
  `verify_scene` waited the full 35-second timeout on `page.wait_for_selector('#app canvas')` and threw `TimeoutError`. Lines 276–277 (`if page_errors: raise AssertionError(...)`) were never reached. The console/page error that actually caused the canvas never to appear was completely masked.
- **Blast Radius**:
  Medium. The test correctly fails, but the developer has to debug an uninformative `Timeout 35000ms exceeded` rather than seeing the direct traceback of the syntax/module/runtime error.
- **Mitigation**:
  Catch timeout and inspect `page_errors` immediately:
  ```python
  try:
      page.wait_for_selector('#app canvas', timeout=timeout * 1000)
  except Exception as e:
      if page_errors:
          raise AssertionError(f"Scene {name} failed to mount canvas due to fatal page error: {'; '.join(page_errors)}") from e
      raise e
  ```

---

### [MEDIUM] Challenge 4: Pillow Differencing Alpha-Trimming Fragility

- **Assumption Challenged**: `ImageChops.difference(im0, im1).getbbox()` reliably detects all dynamic pixel changes across frames.
- **Empirical Attack Scenario**:
  Tested differencing with RGBA buffers in Pillow:
  ```python
  im1 = Image.new('RGBA', (10, 10), (100, 100, 100, 255))
  im2 = Image.new('RGBA', (10, 10), (100, 100, 100, 255))
  im2.putpixel((5, 5), (105, 100, 100, 255)) # Red changed by 5
  d = ImageChops.difference(im1, im2)
  print(d.getbbox()) # Returns None!
  ```
- **Observed Results**:
  Because both images have full alpha (255), the difference image has `alpha = 255 - 255 = 0`. By default in Pillow, `getbbox(alpha_only=True)` on RGBA images trims transparent pixels. Because alpha is 0 everywhere, `getbbox()` returns `None`, ignoring RGB changes completely!
  In Playwright's default screenshot mode (`RGB`), this does not trigger. However, if any scene or canvas configuration produces an `RGBA` screenshot (e.g. transparency, `omit_background=True`), dynamic motion detection fails silently.
- **Blast Radius**:
  Low to Medium.
- **Mitigation**:
  Convert screenshots to `RGB` before differencing:
  ```python
  im0_rgb = im0.convert('RGB')
  im1_rgb = im1.convert('RGB')
  diff = ImageChops.difference(im0_rgb, im1_rgb)
  has_motion = diff.getbbox() is not None
  ```

---

## Stress Test Results Matrix

| Scenario / Test | Expected Result | Actual Result | Verdict |
|---|---|---|---|
| `--scenes city,shinto` | Both scenes pass with active WebGL & frames | Passed in 113.95s (`city` 8.34s, `shinto` 104.85s) | **PASS** |
| `--scenes zoo` | Zoo scene passes | Passed in 22.4s (rAF 62, spread 247) | **PASS** |
| `--scenes invalid_map` | Fail with non-zero exit code (e.g. code 1 or 2) | Exited with code 0 (`Summary: 0/0`, `PASSED`) | **FAIL (Defect 1)** |
| `--scenes city,invalid_map` | Reject invalid scene with non-zero exit code | Dropped invalid scene, ran city, exited code 0 | **FAIL (Defect 1)** |
| `--scenes ""` | Reject empty input with non-zero exit code | Exited code 0 (`Summary: 0/0`, `PASSED`) | **FAIL (Defect 1)** |
| Missing `#app canvas` | Detect missing canvas and fail with non-zero code | Caught via selector timeout, exit code 1 | **PASS** (exit code) / **WARN** (masked error) |
| Solid black/blank canvas | Detect `spread <= 5` and fail with non-zero code | Caught `spread=0 <= 5`, exit code 1 | **PASS** |
| WebGL Context Lost | Detect context lost and fail with non-zero code | Caught `WebGL context is lost`, exit code 1 | **PASS** |
| Required Asset 404 | Detect 404 and fail with non-zero code | Caught `failed loading required assets: 404...`, exit code 1 | **PASS** |
| Uncaught JS Page Error | Detect `pageerror` and fail with non-zero code | Caught `encountered uncaught page errors: ...`, exit code 1 | **PASS** |
| Stalled Animation Loop | Detect zero/stalled Three.js scene frames | False pass (`raf_ticks: 61`) because rAF is decoupled | **FAIL (Defect 2)** |
| Pillow RGBA Differencing | Detect color change when alpha is constant | Ignored due to Pillow `alpha_only=True` default | **FAIL (Defect 4)** |

---

## Unchallenged Areas

- **10-minute continuous soak per scene**: SwiftShader CPU emulation took ~8.5 minutes for a single 1-second pass of all 9 scenes. Multi-hour soak testing was not run due to execution time constraints.
- **WebGPU backend transition**: All tests currently run via WebGL 2 software emulation via ANGLE SwiftShader Vulkan; native WebGPU headless pipeline was out of scope for Phase 1/2.

# Adversarial Verification & Stress Test Report — Milestone 2 (Phase 2)

**Challenger**: Challenger 4 (`challenger_m2_4`)  
**Role**: Empirical Challenger (critic, specialist)  
**Date**: November 10, 2026  
**Target Milestone**: Milestone 2 Phase 2 (Offline Asset Compression Pipeline & Asset Generation)  
**Parent Agent**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  

---

## Challenge Summary

**Overall risk assessment**: LOW (APPROVED)

Empirical execution of the complete Milestone 2 Phase 2 test suite was performed independently. Zero defects, zero regressions, and zero non-deterministic behaviors were discovered across all five evaluation areas:
1. Bit-exact channel math across all 61 pre-packed `_ORM.png` maps (zero crosstalk, zero clamping).
2. Multiple-of-4 dimension normalization across 399/399 textures with strict preservation of the 12 museum paintings ($\Delta \text{px} \le 2\text{px}$, $\Delta \text{AR} < 0.17\%$) and zero modifications to non-museum textures.
3. Binary structure and runtime animation playback of `lion.glb` (glTF 2.0 header, 715 accessors, 717 bufferViews, exactly 3 clips, monotonic timestamps, zero NaN transformation matrices under 30-frame Playwright evaluation).
4. `models_backup/` SHA256 integrity (56/56 hashes verified) and namespace collision safety (`chars/glb/man.glb` vs `glb/visitors/man.glb`).
5. Headless Playwright runtime loader stress testing under sequential bursts, 3-process concurrency, and 5-process high-concurrency conditions (100% pass rate, 0 console errors, 0 page errors, 0 uncaught promise rejections).

---

## Challenges & Adversarial Probes

### Probe 1: ORM Channel Mathematical Soundness & Crosstalk Immunity

- **Assumption challenged**: Pre-baking ORM maps via `tools/pack_orm.py` preserves full dynamic range and zero channel crosstalk when packing $R=\text{AO}$, $G=255-\text{Smoothness}$, $B=\text{Metalness}$, $A=255$.
- **Attack scenario**: Inadvertent color profile conversions (e.g. sRGB gamma distortion applied to linear roughness/metalness data), clipping of extrema, channel bleed, or default alpha degradation.
- **Empirical verification**:
  - Script: `.venv/bin/python3 tests/adversarial_challenge_m2.py` (Challenge 1)
  - Scanned all 61 ORM files (48 environment in `textures/`, 13 character in `chars/textures/`).
  - Total pixels audited: **79,691,776 pixels** verified bit-by-bit against source `_MS.webp` and `_AO.webp` using `ImageChops.difference`.
  - High-density sampling: **31,171 sample points** (corners, centers, boundaries, plus 500 uniform random points per texture).
  - Extrema dynamic range: Roughness $G \in [0, 255]$, Metalness $B \in [0, 255]$.
  - Channel crosstalk errors: **0**
  - Clamping violations: **0**
- **Result**: PASS

---

### Probe 2: Texture Dimension Alignment & Museum Painting Preservation

- **Assumption challenged**: Dimension normalization satisfies GPU block-compression requirements ($w \pmod 4 = 0$, $h \pmod 4 = 0$) without perceptually distorting or blurring the 12 museum paintings, and without altering any already compliant textures.
- **Attack scenario**: Rescaling could distort high-resolution museum paintings or touch unrelated assets in `textures/`, `chars/`, `data/`.
- **Empirical verification**:
  - Script: `.venv/bin/python3 tests/adversarial_challenge_m2.py` (Challenge 2)
  - Total active texture files audited: **399 active images**.
  - Multiple-of-4 compliance: **399/399 (100.0%)** satisfy $w \pmod 4 = 0$ and $h \pmod 4 = 0$.
  - 12 museum paintings audited against Git `HEAD`:
    - `textures/cruise-monet/clouds.jpg`: 2560x1207 $\to$ 2560x1208 ($\Delta w=0\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0828\%$)
    - `textures/cruise-monet/honolulu.jpg`: 2560x1251 $\to$ 2560x1252 ($\Delta w=0\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0799\%$)
    - `textures/cruise-monet/met.jpg`: 2560x1670 $\to$ 2560x1672 ($\Delta w=0\text{px}, \Delta h=2\text{px}, |\Delta \text{AR}|=0.1196\%$)
    - `textures/cruise-monet/monet-044.jpg`: 2560x1191 $\to$ 2560x1192 ($\Delta w=0\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0839\%$)
    - `textures/cruise-monet/san-francisco.jpg`: 2090x2560 $\to$ 2088x2560 ($\Delta w=2\text{px}, \Delta h=0\text{px}, |\Delta \text{AR}|=0.0957\%$)
    - `textures/cruise-monet/seerosen.jpg`: 2560x1897 $\to$ 2560x1896 ($\Delta w=0\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0527\%$)
    - `textures/cruise-monet/willow.jpg`: 1309x1215 $\to$ 1308x1216 ($\Delta w=1\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.1586\%$)
    - `textures/resort-matisse/danse.jpg`: 2000x1377 $\to$ 2000x1376 ($\Delta w=0\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0727\%$)
    - `textures/resort-matisse/femme-aquarium.jpg`: 843x672 $\to$ 844x672 ($\Delta w=1\text{px}, \Delta h=0\text{px}, |\Delta \text{AR}|=0.1186\%$)
    - `textures/resort-matisse/femme-divan-rose.jpg`: 843x694 $\to$ 844x696 ($\Delta w=1\text{px}, \Delta h=2\text{px}, |\Delta \text{AR}|=0.1691\%$)
    - `textures/resort-matisse/poissons-palette.jpg`: 1551x2000 $\to$ 1552x2000 ($\Delta w=1\text{px}, \Delta h=0\text{px}, |\Delta \text{AR}|=0.0645\%$)
    - `textures/resort-matisse/pommes.jpg`: 843x1103 $\to$ 844x1104 ($\Delta w=1\text{px}, \Delta h=1\text{px}, |\Delta \text{AR}|=0.0279\%$)
  - Maximum pixel delta: $\Delta w = 2\text{px}, \Delta h = 2\text{px}$ ($\le 2\text{px}$: PASS).
  - Maximum aspect ratio delta: $0.1691\%$ ($< 0.17\%$: PASS).
  - Non-museum texture modification check: `git diff --name-only` confirms **exactly 12** texture files modified. Zero unintended textures altered.
- **Result**: PASS

---

### Probe 3: `lion.glb` Binary Format Spec Conformance & Animation Pruning

- **Assumption challenged**: Stripping 143 unused animation clips preserves glTF 2.0 binary chunk alignment, accessor-bufferView bounds, skin binding matrices, and runtime Playwright Three.js playback.
- **Attack scenario**: Pruning animation tracks could leave dangling accessor references, invalid bufferView byte offsets, broken bone hierarchies, or cause NaN transforms in `AnimationMixer`.
- **Empirical verification**:
  - Script: `.venv/bin/python3 tests/adversarial_challenge_m2.py` (Challenge 3)
  - glTF 2.0 Binary Header: Magic `0x46546C67`, Version 2, Total length: 5,259,324 bytes (5.02 MB vs original 28.05 MB, 82.1% reduction).
  - Chunk 0: JSON length 214,364 bytes.
  - Chunk 1: BIN length 5,044,932 bytes.
  - Animation count: exactly **3** active clips: `RigRoot|Idle_00-IP`, `RigRoot|Idle_01-IP`, `RigRoot|WalkSlow-IP`.
  - Accessors: exactly **715** accessors verified with 0 out-of-bounds offsets.
  - BufferViews: exactly **717** bufferViews verified (715 binary buffer views + 2 embedded images).
  - Monotonicity: 100% of animation sampler input timestamps verified strictly monotonically increasing.
  - Dynamic Three.js Playwright runtime test: Evaluated `AssetManager.loadGLTF('./glb/animals/lion.glb')` in headless Chromium with SwiftShader. Played all 3 clips simultaneously for 30 animation ticks (`mixer.update(0.033)`). Zero NaN values in transformation matrices (`hasNaN: false`, `clipCount: 3`).
- **Result**: PASS

---

### Probe 4: `models_backup/` Collision Safety & Checksum Verification

- **Assumption challenged**: Backing up models preserved all original uncompressed models with collision safety between namespaces having identical file names.
- **Attack scenario**: Player rig `chars/glb/man.glb` and visitor NPC `glb/visitors/man.glb` could overwrite each other in a flat backup structure.
- **Empirical verification**:
  - Script: `.venv/bin/python3 tests/adversarial_challenge_m2.py` (Challenge 4)
  - `models_backup/checksums.sha256`: **56/56 entries verified** matching actual file SHA256 hashes.
  - Collision check:
    - `models_backup/chars/glb/man.glb`: 16,302,372 bytes, SHA256 `dfbbcd6d9fe52263...`
    - `models_backup/glb/visitors/man.glb`: 2,634,368 bytes, SHA256 `65c4ef97cc14f2de...`
    - Size delta: 13,668,004 bytes (83.8% delta). Completely distinct files safely separated by relative path directories.
- **Result**: PASS

---

### Probe 5: Worker 3 Fixes Verification (DFD Transfer Function & Atomic GLB Optimization)

- **Assumption challenged**: Worker 3's fix to Khronos DFD transfer function parsing and atomic GLB optimization withstands adversarial testing.
- **Attack scenario**: DFD byte 14 parsing fails for non-standard DFD sizes; `optimize_glbs.sh` leaves temporary files or corrupts GLBs on SIGINT/abort.
- **Empirical verification**:
  - Script: `.venv/bin/python3 tests/test_challenger_manifest.py`:
    - Linear KTX2 (`dfd_transfer_fn=1`, `dfd_version=2`) parsed as `oetf='linear'` (PASS).
    - 302/302 bidirectional pairs verified (PASS).
  - Script: `.venv/bin/python3 tests/test_challenger_optimize_glbs.py`:
    - Context directory verified for all 56 backup files (PASS).
    - gltfpack abort scenario retains destination and purges `.opt.tmp` (PASS).
    - Truncated output ($\le 1024$ bytes) safely caught (PASS).
    - Valid output atomically replaced (PASS).
  - Script: `.venv/bin/python3 tests/verify_phase2_assets.py`:
    - All 8 checks passed (PASS).
- **Result**: PASS

---

## Stress Test Results

| Test Scenario | Stress Load | Expected Behavior | Actual Behavior | Result |
|---|---|---|---|---|
| Sequential Playwright Bursts | 3 sequential runs of `test_loader_playwright.py 8000` | 6/6 tests pass, 0 page/console errors | Seq-1 (2.57s): 6/6 OK<br>Seq-2 (2.40s): 6/6 OK<br>Seq-3 (2.42s): 6/6 OK | **PASS** |
| Concurrent Playwright Multi-Process | 3 concurrent processes on ports 8001, 8002, 8003 | 100% pass rate, no socket or route collisions | Conc-1 (4.43s): 6/6 OK<br>Conc-2 (4.35s): 6/6 OK<br>Conc-3 (4.39s): 6/6 OK | **PASS** |
| High-Concurrency Extreme Stress | 5 simultaneous headless Chromium processes on ports 8100-8104 | Complete execution without resource exhaustion or timeouts | All 5 instances passed cleanly in 10.32s (100% pass rate, 0 errors) | **PASS** |
| ORM Full-Pixel Difference Matrix | 61 textures, 79,691,776 pixels | Zero difference bounding boxes | Zero difference across R, G, B, A for all 61 textures | **PASS** |
| Non-Museum Dimension Immutability | 399 repository textures | Only 12 non-mult4 paintings modified | Git diff confirms exactly 12 museum paintings modified | **PASS** |
| glTF BufferView Bounds Integrity | 715 accessors, 717 bufferViews in `lion.glb` | Zero OOB offsets, 4-byte aligned | All byte offsets valid and 4-byte aligned | **PASS** |

---

## Unchallenged Areas

- **Full Scene Integration Wiring (Milestone 3)**: Wiring `AssetManager.js` across all 9 environments (City Core + 8 destination scenes) to replace source textures with `.ktx2` and bind pre-baked ORMs is scheduled for Milestone 3 per the project roadmap. Milestone 2 scope is strictly offline asset generation and tool validation.

---

## Final Verdict

**Verdict**: **APPROVE**

All requirements of Milestone 2 Phase 2 have been empirically verified, stressed, and validated. No regressions, defects, or stability issues were found. The codebase and asset artifacts are ready to proceed to Milestone 3.

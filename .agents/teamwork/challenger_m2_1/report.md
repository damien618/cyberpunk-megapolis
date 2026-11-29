# Adversarial Challenge Report: Milestone 2 Phase 2 Assets

**Target**: Offline Asset Compression Pipeline & Asset Generation Deliverables  
**Agent**: Challenger 1 (`challenger_m2_1` / Empirical Challenger)  
**Parent Agent ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Date**: November 10, 2026  
**Final Verdict**: **APPROVE**  

---

## 1. Executive Summary

An exhaustive adversarial empirical audit was conducted on all Milestone 2 Phase 2 deliverables:
1. **61 Generated `_ORM.png` Maps**: High-density pixel-by-pixel audit across 79,691,776 pixels and 31,171 targeted/random sample coordinates comparing against source `_MS.webp` and `_AO.webp` files.
2. **Texture Dimension Normalization**: Complete survey of all 399 image assets across `textures/`, `chars/textures/`, `data/`, and `glb/zoo-shop/textures/` for multiple-of-4 compliance ($w \pmod 4 == 0, h \pmod 4 == 0$), plus mathematical diffing of the 12 museum paintings against original git `HEAD` binaries.
3. **`glb/animals/lion.glb` glTF 2.0 Binary Integrity**: Raw binary parsing of the 12-byte container header, JSON chunk (Chunk 0), BIN chunk (Chunk 1), all 715 accessors, 717 bufferViews, 2 mesh primitives, 1 skin, 3 animation clips, and dynamic Three.js WebGL2 runtime simulation.
4. **`models_backup/` Integrity & Namespace Collision Defense**: SHA256 cryptographic verification of all 56 backed-up model assets against `checksums.sha256` and verification of player rig `chars/glb/man.glb` vs crowd visitor `glb/visitors/man.glb`.

**Overall Risk Assessment**: **LOW** (Zero regressions, zero mathematical defects, 100% compliant with glTF 2.0 and GPU block-compression standards).

---

## 2. Adversarial Challenge Findings

### Challenge 1: 61 `_ORM.png` Maps Channel Math, Crosstalk & Clamping

- **Challenged Hypothesis**: Did the offline vectorised packing tool (`tools/pack_orm.py`) introduce channel crosstalk, incorrect channel inversion, clipping/clamping artifacts, or alpha transparency leakage?
- **Empirical Attack Methodology**:
  - Script: `tests/adversarial_challenge_m2.py::challenge_1_orm_maps()`
  - Parsed all 61 files (48 environment in `textures/`, 13 character in `chars/textures/`).
  - Audited 33 paired AO maps and 28 standalone MetallicSmoothness maps ($R=255$ fallback).
  - Executed whole-image difference tests via Pillow `ImageChops.difference()` across every single pixel ($79,691,776$ pixels total).
  - Asserted channel layout:
    - $\text{Red} \equiv \text{AO}$ (or 255 if standalone)
    - $\text{Green} \equiv 255 - \text{Smoothness}$ ($\text{Roughness}$)
    - $\text{Blue} \equiv \text{Metalness}$ (from MS Red channel)
    - $\text{Alpha} \equiv 255$ (Strictly opaque)
  - Evaluated dataset-wide extrema:
    - Full Roughness (G) span: $[0, 255]$ with zero clipping.
    - Full Metalness (B) span: $[0, 255]$ matching source MS bounds.
  - Sampled 31,171 coordinate points (corners, centers, mid-edges, and 500 uniform random coordinates per texture).
- **Result**:
  - Whole-image pixel differences: **0** across all 61 maps (100% bit-exact).
  - Crosstalk deviations: **0**.
  - Clamping violations: **0**.
  - Alpha deviations: **0** (all 61 maps have uniform $\alpha = 255$).
- **Verdict**: **PASS (Robust)**.

---

### Challenge 2: Texture Dimension Normalization & Museum Paintings

- **Challenged Hypothesis**: Did any scene texture violate multiple-of-4 block compression alignment, did the 12 museum paintings incur geometric distortion exceeding $0.17\%$, or were non-museum textures rescaled unnecessarily?
- **Empirical Attack Methodology**:
  - Script: `tests/adversarial_challenge_m2.py::challenge_2_texture_dimensions()`
  - Audited all 399 active image textures in `textures/`, `chars/textures/`, `data/`, and `glb/zoo-shop/textures/`.
  - For the 12 museum paintings (`textures/cruise-monet/` [7 files] and `textures/resort-matisse/` [5 files]), extracted original unscaled byte streams from `git show HEAD:<path>`.
  - Calculated $\Delta w$, $\Delta h$, original aspect ratio ($AR_{orig}$), normalized aspect ratio ($AR_{norm}$), and percentage distortion $|\Delta AR| = \frac{|AR_{norm} - AR_{orig}|}{AR_{orig}} \times 100\%$.
  - Checked repository git diff for unintended image modifications.
- **Observed Metrics for 12 Paintings**:
  1. `cruise-monet/clouds.jpg`: $2560\times 1207 \to 2560\times 1208$ ($dw=0\text{px}, dh=1\text{px}, |\Delta AR|=0.0828\%$)
  2. `cruise-monet/honolulu.jpg`: $2560\times 1251 \to 2560\times 1252$ ($dw=0\text{px}, dh=1\text{px}, |\Delta AR|=0.0799\%$)
  3. `cruise-monet/met.jpg`: $2560\times 1670 \to 2560\times 1672$ ($dw=0\text{px}, dh=2\text{px}, |\Delta AR|=0.1196\%$)
  4. `cruise-monet/monet-044.jpg`: $2560\times 1191 \to 2560\times 1192$ ($dw=0\text{px}, dh=1\text{px}, |\Delta AR|=0.0839\%$)
  5. `cruise-monet/san-francisco.jpg`: $2090\times 2560 \to 2088\times 2560$ ($dw=2\text{px}, dh=0\text{px}, |\Delta AR|=0.0957\%$)
  6. `cruise-monet/seerosen.jpg`: $2560\times 1897 \to 2560\times 1896$ ($dw=0\text{px}, dh=1\text{px}, |\Delta AR|=0.0527\%$)
  7. `cruise-monet/willow.jpg`: $1309\times 1215 \to 1308\times 1216$ ($dw=1\text{px}, dh=1\text{px}, |\Delta AR|=0.1586\%$)
  8. `resort-matisse/danse.jpg`: $2000\times 1377 \to 2000\times 1376$ ($dw=0\text{px}, dh=1\text{px}, |\Delta AR|=0.0727\%$)
  9. `resort-matisse/femme-aquarium.jpg`: $843\times 672 \to 844\times 672$ ($dw=1\text{px}, dh=0\text{px}, |\Delta AR|=0.1186\%$)
  10. `resort-matisse/femme-divan-rose.jpg`: $843\times 694 \to 844\times 696$ ($dw=1\text{px}, dh=2\text{px}, |\Delta AR|=0.1691\%$)
  11. `resort-matisse/poissons-palette.jpg`: $1551\times 2000 \to 1552\times 2000$ ($dw=1\text{px}, dh=0\text{px}, |\Delta AR|=0.0645\%$)
  12. `resort-matisse/pommes.jpg`: $843\times 1103 \to 844\times 1104$ ($dw=1\text{px}, dh=1\text{px}, |\Delta AR|=0.0279\%$)
- **Summary**:
  - Maximum pixel delta: $\max(dw, dh) = 2\text{px} \le 2\text{px}$ (PASS).
  - Maximum aspect ratio distortion: $0.1691\% < 0.17\%$ (PASS).
  - Active textures satisfying $w \pmod 4 == 0, h \pmod 4 == 0$: **399 of 399 (100%)**.
  - Non-museum textures modified in git: **0** (git diff confirms only the 12 paintings were modified).
- **Verdict**: **PASS (Robust)**.

---

### Challenge 3: `glb/animals/lion.glb` Binary glTF 2.0 Specification & Animation Rig

- **Challenged Hypothesis**: Did the animation pruning script (`tools/strip_glb_clips.py`) leave dangling accessor indices, corrupted bufferView offsets, non-4-byte byte alignments, or broken animation sampler timestamp buffers?
- **Empirical Attack Methodology**:
  - Script: `tests/adversarial_challenge_m2.py::challenge_3_lion_glb()`
  - Parsed binary glTF 2.0 header: magic `0x46546C67`, version 2, total length 5,259,324 bytes.
  - Verified Chunk 0 (JSON: 214,364 bytes) and Chunk 1 (BIN: 5,044,932 bytes).
  - Verified animation array:
    - Count: exactly 3 clips.
    - Preserved clip names: `['RigRoot|Idle_00-IP', 'RigRoot|Idle_01-IP', 'RigRoot|WalkSlow-IP']`.
    - Zero orphaned or stripped clips remained in JSON or binary.
  - Verified accessors & bufferViews:
    - Declared accessors: **715** (down from 37,149 original).
    - Declared bufferViews: **717** (715 accessor slices + 2 embedded PNG image slices).
    - Every bufferView satisfies $offset \ge 0$, $offset + length \le len(bin)$, and $offset \pmod 4 == 0$.
    - Every accessor satisfies $bv\_idx \in [0, 717)$ and $byteOffset + count \times componentSize \times numComp \le bv.byteLength$.
  - Remapping integrity:
    - Mesh primitives (2 meshes, 2 primitives): all attribute and index accessor references are within $[0, 715)$.
    - Skins (1 skin): `inverseBindMatrices` accessor is within $[0, 715)$ and typed as `MAT4` `FLOAT` (componentType 5126).
    - Animation samplers: all `input` and `output` accessors are within $[0, 715)$.
    - Input timestamps: verified strictly monotonic increasing keyframe timestamps across all samplers.
  - Dynamic Runtime Animation Stress Test:
    - Executed headless Playwright session loading `lion.glb` into Three.js r173 `GLTFLoader`.
    - Created `THREE.AnimationMixer` binding all 3 clips simultaneously.
    - Stepped animation mixer through 30 frames at 33ms intervals.
    - Traversed all scene graph node matrix elements; verified zero `NaN` values and valid scene hierarchy.
- **Verdict**: **PASS (Robust)**.

---

### Challenge 4: `models_backup/` Integrity & Namespace Collision Avoidance

- **Challenged Hypothesis**: Does the model backup contain truncated files, mismatched SHA256 hashes, or namespace overwrites between `chars/glb/man.glb` (player model) and `glb/visitors/man.glb` (crowd visitor)?
- **Empirical Attack Methodology**:
  - Script: `tests/adversarial_challenge_m2.py::challenge_4_models_backup()`
  - Audited `models_backup/checksums.sha256` containing 56 entries.
  - Recomputed SHA256 hashes independently on disk for all 56 model files.
  - Inspected `chars/glb/man.glb` vs `glb/visitors/man.glb`.
- **Results**:
  - Checksum matches: **56 of 56 (100% OK)**.
  - Player model: `models_backup/chars/glb/man.glb` (16,302,372 bytes, SHA256: `dfbbcd6d9fe522638aea5b95ac954b11bf7b97d7c8b0233ce84b186f610b5598`).
  - Visitor model: `models_backup/glb/visitors/man.glb` (2,634,368 bytes, SHA256: `65c4ef97cc14f2debbb3eda877615bb3c2ad02b93aae82ba843b9e9aa5faae14`).
  - Collision status: **Zero collision**. Relative subdirectories (`chars/glb/` and `glb/visitors/`) fully isolate the models.
- **Verdict**: **PASS (Robust)**.

---

## 3. Stress Test Results Matrix

| # | Test Scenario | Expected Behavior | Actual Behavior | Status |
|---|---------------|-------------------|-----------------|--------|
| 1 | Full-image difference test on 61 `_ORM.png` maps ($79.69\times 10^6$ px) | Bit-exact match with source MS/AO channel math | Diff bbox is `None` across all 61 maps | **PASS** |
| 2 | High-density random sampling (31,171 coordinates) | $R=\text{AO/255}, G=255-S, B=M, A=255$ | Zero deviations observed | **PASS** |
| 3 | Channel crosstalk & color clamping analysis | Extrema match source bounds $[0, 255]$ with zero spillover | G and B cover full $[0, 255]$ range, 0 clamping errors | **PASS** |
| 4 | Repository-wide texture dimensions ($w \pmod 4 == 0, h \pmod 4 == 0$) | 100% compliant across 399 active textures | 399/399 satisfy multiple-of-4 alignment | **PASS** |
| 5 | Museum paintings Lanczos aspect ratio change | $|\Delta AR| < 0.17\%$ and $|\Delta| \le 2\text{px}$ | Max $|\Delta AR| = 0.1691\%$, max $|\Delta| = 2\text{px}$ | **PASS** |
| 6 | Non-museum texture preservation | Zero unneeded rescales | Exactly 12 paintings modified in git diff | **PASS** |
| 7 | `lion.glb` animation array inspection | Exactly 3 clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`) | Exactly 3 clips present; 143 stripped | **PASS** |
| 8 | `lion.glb` glTF 2.0 accessor & bufferView bounds | All 715 accessors reference valid 4-byte aligned views | 715/715 accessors within bufferView bounds, 0 OOB | **PASS** |
| 9 | `lion.glb` Three.js runtime animation playback | Loads cleanly, ticks 3 clips with no NaNs | Loaded in Three.js WebGL2, played 30 frames, 0 NaNs | **PASS** |
| 10 | `models_backup/` SHA256 integrity manifest | 56/56 model files match checksums | 56/56 files verified OK via independent SHA256 | **PASS** |
| 11 | `man.glb` namespace collision defense | Distinct sizes & checksums for player vs visitor | 16.3 MB vs 2.6 MB, completely distinct hashes | **PASS** |
| 12 | Three.js r173 Loader verification regression (`test_loader_playwright.py`) | 6/6 tests pass with 0 errors | 6/6 tests pass in 574ms | **PASS** |

---

## 4. Unchallenged Areas

- **Binary Batch Compression via `toktx` and `gltfpack`**: As documented in Worker 1 and Worker 2 handoffs, external CLI binary staging (`gltfpack` and `toktx`) requires user permission for unsandboxed commands or manual download to `~/.local/bin`. Once staged on `$PATH`, the authored runner scripts `tools/optimize_glbs.sh` and `tools/compress_textures.sh` will produce the final KTX2 textures and meshopt-quantized GLBs.

---

## 5. Explicit Recommendation & Verdict

All four assignment areas have been thoroughly challenged with zero defects found.

**VERDICT: APPROVE**

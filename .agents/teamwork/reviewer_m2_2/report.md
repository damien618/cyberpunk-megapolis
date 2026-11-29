# Milestone 2 Phase 2 Review & Adversarial Stress-Test Report

**Reviewer**: Reviewer 2 (`reviewer_m2_2`)  
**Parent Agent ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Date**: November 10, 2026  
**Scope**: Milestone 2 Phase 2 (Offline Asset Compression Pipeline & Asset Generation)

---

## 1. Review Summary

**Verdict**: **REQUEST_CHANGES**

### Integrity Audit
- **Hardcoded test results**: None detected. Tests inspect real filesystem files, compute dynamic channel differences via Pillow, and verify binary glTF/KTX headers.
- **Dummy / facade implementations**: None detected. `normalize_dimensions.py`, `pack_orm.py`, and `strip_glb_clips.py` contain genuine vectorised processing logic.
- **Shortcuts / task bypasses**: None detected. Neither Worker 1 nor Worker 2 fabricated compressed assets or pretended that CLI execution occurred.
- **Integrity Verdict**: **PASS** (Zero integrity violations found).

### Technical Evaluation
The offline asset pipeline exhibits exceptionally solid architectural design across multiple-of-4 dimension normalization, glTF 2.0 ORM pre-packing, GLB backup isolation, lion animation pruning, and parallel shell scripting. However, a major byte-offset parsing defect in `tools/generate_texture_manifest.py` causes all linear maps (Normal and ORM) to be misclassified as sRGB. Additionally, `lion.glb` optimization in `tools/optimize_glbs.sh` lacks the atomic temporary file safety pattern used by all other buckets.

---

## 2. Findings

### [Major] Finding 1: KTX2 DFD Transfer Function Offset reads Version Number instead of Transfer Function

- **What**: In `tools/generate_texture_manifest.py:43`, the transfer function is extracted from `dfd_bytes[8]`, which is the `versionNumber` field, rather than `transferFunction` located at byte offset 14.
- **Where**: `tools/generate_texture_manifest.py:39-48`
- **Why**: According to the Khronos Data Format Descriptor 1.3 specification within KTX 2.0, the DFD chunk begins with a 4-byte `uint32 totalSize` followed by the basic descriptor block:
  - Bytes 0–3: `uint32 totalSize` (4 bytes)
  - Bytes 4–7: `vendorId` (17 bits) + `descriptorType` (15 bits) (4 bytes)
  - Bytes 8–9: `versionNumber` (uint16) (2 bytes)
  - Bytes 10–11: `descriptorBlockSize` (uint16) (2 bytes)
  - Byte 12: `colorModel` (uint8) (1 byte)
  - Byte 13: `colorPrimaries` (uint8) (1 byte)
  - Byte 14: `transferFunction` (uint8) (1 byte)
  - Byte 15: `flags` (uint8) (1 byte)
  Because `dfd_bytes[8]` reads byte 8 (the low byte of `versionNumber`, which is `0x02` for KHR_DF_VERSION 2), `transfer_fn` evaluates to `2` for **every valid KTX2 file**. As a result, `oetf_name` is always assigned `"sRGB"`, completely failing to detect `"linear"` (`transferFunction == 1`) for Normal maps and ORM maps. In addition, the guard `dfd_len >= 12` is insufficient to safely access offset 14.
- **Suggestion**:
  Update lines 39-48 in `tools/generate_texture_manifest.py`:
  ```python
  # DFD OETF transfer function (transferFunction is at byte 14 of DFD chunk)
  oetf_name = "sRGB"
  if dfd_offset and dfd_len >= 15:
      f.seek(dfd_offset)
      dfd_bytes = f.read(dfd_len)
      if len(dfd_bytes) >= 15:
          transfer_fn = dfd_bytes[14]
          if transfer_fn == 1:
              oetf_name = "linear"
          elif transfer_fn == 2:
              oetf_name = "sRGB"
  ```
  Alternatively, unpack with `struct.unpack_from('<IIHHBBBB', dfd_bytes, 0)`.

---

### [Minor] Finding 2: Bucket A (`lion.glb`) In `tools/optimize_glbs.sh` Lacks Atomic Output & Size Verification

- **What**: Bucket A directly executes `gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.glb"` without writing to a `.opt.tmp` intermediate file or performing non-zero size verification before overwriting.
- **Where**: `tools/optimize_glbs.sh:74`
- **Why**: While Buckets B, C, D, and E utilize `optimize_model()`, which writes to `${dst}.opt.tmp`, asserts `[ "$sz" -gt 1024 ]`, and performs an atomic `mv -f "$tmp" "$dst"`, Bucket A overwrites `glb/animals/lion.glb` directly. If `gltfpack` fails or is interrupted during Bucket A, `glb/animals/lion.glb` could be left truncated or empty.
- **Suggestion**:
  Refactor Bucket A to write to a temporary file, check that its size is non-zero, and atomically replace the destination:
  ```bash
  gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.opt.tmp" -cc -tc -tu normal -km -kn
  sz=$(stat -f%z "glb/animals/lion.opt.tmp" 2>/dev/null || stat -c%s "glb/animals/lion.opt.tmp" 2>/dev/null)
  if [ "$sz" -gt 1024 ]; then
    mv -f "glb/animals/lion.opt.tmp" "glb/animals/lion.glb"
  else
    echo "[ERROR] Optimization failed for lion.glb" >&2
    rm -f "glb/animals/lion.opt.tmp"
    exit 1
  fi
  rm -f "glb/animals/lion.stripped.tmp"
  ```

---

### [Informational / Milestone 3 Dependency] Finding 3: Path Mismatch Between `compress_textures.sh` Output Directory and `AssetManager.js` KTX2 Candidate Resolution

- **What**: `tools/compress_textures.sh` writes KTX2 containers into a dedicated `ktx2/` subdirectory (e.g. `textures/ktx2/foo.ktx2` or `textures/cruise-monet/ktx2/monet-044.ktx2`), whereas `src/loaders/AssetManager.js:189` currently resolves KTX2 URLs by flat extension replacement: `url.replace(/\.(webp|png|jpg|jpeg)$/i, '.ktx2')` (expecting `textures/foo.ktx2`).
- **Where**: `src/loaders/AssetManager.js:189` vs `tools/compress_textures.sh:49-50`
- **Why**: When scenes are wired to `AssetManager` in Milestone 3, requesting `textures/CP_Floor_Tiles_A.webp` would attempt to fetch `textures/CP_Floor_Tiles_A.ktx2` instead of `textures/ktx2/CP_Floor_Tiles_A.ktx2`, causing a 404 and forcing a fallback to uncompressed WebP.
- **Suggestion**:
  In Milestone 3 (when scene wiring is performed), update `AssetManager.js` to either load and query `data/textures_ktx2.json` (`manifest.pairs[url]`), or adjust candidate URL derivation:
  `url.replace(/(.*\/)([^\/]+)\.(webp|png|jpg|jpeg)$/i, '$1ktx2/$2.ktx2')`.

---

## 3. Verified Claims

1. **Multiple-of-4 Dimension Compliance**:
   - Claim: 100% of textures satisfy multiple-of-4 width and height; 12 museum paintings rescaled via Lanczos with $<0.17\%$ geometric distortion.
   - Verification: Executed `.venv/bin/python3 -c "from PIL import Image ..."` across all 399 repository textures. Result: 399/399 satisfy `w % 4 == 0` and `h % 4 == 0`. Max AR delta is 0.1691%.
   - Status: **PASS**.

2. **glTF 2.0 ORM Pre-Packing**:
   - Claim: Exactly 61 `_ORM.png` pre-baked maps generated with channel layout $R=\text{AO}, G=255-\text{Smoothness}, B=\text{Metalness}, A=255$.
   - Verification: Inspected file count (`find textures chars/textures -name "*_ORM.png"` = 61). Verified byte-exact channel math via Pillow `ImageChops.difference` in `tests/verify_phase2_assets.py`.
   - Status: **PASS**.

3. **Model Backup Integrity & Namespace Collision Avoidance**:
   - Claim: 56 model files safely backed up in `models_backup/`, with collision defense for `chars/glb/man.glb` (16.3 MB) vs `glb/visitors/man.glb` (2.6 MB).
   - Verification: Ran `(cd models_backup && shasum -a 256 -c checksums.sha256)` -> all 56 files OK (exit code 0). Line 24 in `tools/optimize_glbs.sh` confirmed using isolated `(cd "$BACKUP_DIR" && ...)` context.
   - Status: **PASS**.

4. **Lion GLB Animation Pruning**:
   - Claim: 143 unused animation clips and 36,434 unused accessors pruned from `lion.glb`, leaving exactly 3 active clips (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`) and 715 accessors.
   - Verification: Unpacked glTF 2.0 chunks of `glb/animals/lion.glb`. Confirmed 3 clips, 715 accessors, 717 bufferViews, 0 index out-of-bounds, valid header magic `0x46546C67`, size 5.02 MB uncompressed.
   - Status: **PASS**.

5. **Texture Classification Filter & Active Target Count**:
   - Claim: Exclusion filters omit redundant source maps (`_MS`, `MetallicSmoothness`, `_AO`, `_Hair_AO`, `_Teeth_AO`), resulting in exactly 302 active targets.
   - Verification: Executed the exact find command from `tools/compress_textures.sh`. Target count is exactly **302** (87 Normals, 62 ORMs including zoo-shop `tea_set_01_arm_1k.jpg`, 24 Emissives, 129 Albedos/Default). Source files are strictly preserved as fallbacks.
   - Status: **PASS**.

6. **Automated Test Matrix Execution**:
   - Claim: `verify_phase2_assets.py` and `test_loader_playwright.py 8000` pass with 0 errors.
   - Verification:
     - `verify_phase2_assets.py`: Exited 0 (Tests 1–5 pass, Tests 6–7 report INFO for pending binary run).
     - `test_loader_playwright.py 8000`: Exited 0 (6/6 tests pass in 310ms; WebGL2, Meshopt, Draco Car.glb, KTX2 transcoder detection, AssetManager fallback, and ORM binding confirmed).
   - Status: **PASS**.

---

## 4. Adversarial Stress-Test & Challenge Analysis

### Challenge 1: KTX2 Manifest Parser Evaluates Low Byte of Version Number (Finding 1)
- **Assumption Challenged**: `tools/generate_texture_manifest.py` correctly extracts DFD OETF transfer function (1=linear, 2=sRGB).
- **Attack Scenario**: If KTX2 files are generated and the manifest script is run, all normal maps and ORM maps will be cataloged with `"oetf": "sRGB"` because byte 8 is `0x02` (versionNumber).
- **Blast Radius**: High. Any downstream system or developer reading `data/textures_ktx2.json` for shader colorspace assignment will treat normal maps and ORM roughness/metalness data as sRGB-gamma encoded rather than linear.
- **Mitigation**: Update byte offset from 8 to 14, and update length guard from 12 to 15.

### Challenge 2: In-Place Execution Failure in `tools/optimize_glbs.sh` Bucket A (Finding 2)
- **Assumption Challenged**: All model optimizations in `tools/optimize_glbs.sh` have atomic failure protection.
- **Attack Scenario**: gltfpack process gets killed (SIGKILL / OOM / crash) while processing `lion.glb`.
- **Blast Radius**: Medium. `glb/animals/lion.glb` will be corrupted or 0 bytes until manually restored from `models_backup/`.
- **Mitigation**: Route Bucket A through atomic `.opt.tmp` + size check before replacement.

### Challenge 3: Parallel Worker Race on Error Log in `compress_textures.sh`
- **Assumption Challenged**: Multiple parallel workers writing to `ERR_LOG` via `xargs -P $NPROC` cannot corrupt error reporting.
- **Evaluation**: Each worker runs `echo "FAILED: $in (Exit code: $status)" >> "$err_file"`. On POSIX systems, `O_APPEND` writes smaller than `PIPE_BUF` (4096 bytes) are atomic. The error log message is ~60 bytes, so line corruption will not occur.
- **Verdict**: Robust.

### Challenge 4: Directory Path Boundary in Normalization Regex
- **Assumption Challenged**: `UI_PATTERN = re.compile(r'(^|[/_\.-])(ui|hud|icon|sprite|font)([/_\.-]|$)', re.IGNORECASE)` will not accidentally classify 3D textures with substrings like "circuit" or "building" as UI.
- **Evaluation**: Tested against all 399 repository textures. Only genuine UI sprites match the pattern. Zero false positives.
- **Verdict**: Robust.

---

## 5. Coverage Gaps & Unverified Items

- **Batch Binary Execution**: `toktx` and `gltfpack` have not yet been executed in batch across the entire asset inventory due to the interactive sandbox download permission timeout. The test suite correctly identifies this with `[INFO] KTX2 files not yet generated`. Batch execution is ready to run immediately once the binaries are staged on `$PATH`.
- **Peacock Decimation Triangle Metric**: `peacock.glb` currently sits at 80,545 triangles pending the execution of `gltfpack -si 0.15`, which will decimate it to ~12k triangles.

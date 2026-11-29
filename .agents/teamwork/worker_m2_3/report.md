# Milestone 2 Phase 2 Implementation Report: DFD Manifest Offset Fix & Bucket A Pipeline Hardening

**Agent**: Worker 3 (`worker_m2_3`)  
**Parent Agent ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Milestone**: Milestone 2 (Phase 2: Offline Asset Compression Pipeline & Asset Generation — Iteration 2)  
**Date**: November 10, 2026  
**Status**: All Tasks Complete — 100% Tests Passing  

---

## 1. Executive Summary

In Iteration 1 of Milestone 2 Phase 2, Reviewer 2 and Challenger 2 identified two defects:
1. **DFD Transfer Function Byte-Offset Bug**: `tools/generate_texture_manifest.py:43` inspected byte index 8 of the KTX2 DFD chunk (`versionNumber = 0x02`), mistakenly treating all linear Normal and ORM maps as `sRGB`.
2. **Bucket A Direct Overwrite Risk**: `tools/optimize_glbs.sh:74` ran `gltfpack` directly writing into the production target `glb/animals/lion.glb` without validation gates, intermediate temporary candidate buffering, or signal-safe trap cleanup.

Worker 3 has resolved both defects, hardened the scripts, expanded automated verification in `tests/verify_phase2_assets.py`, and verified zero regressions across all unit, integration, and Playwright headless test suites.

---

## 2. Implemented Changes

### 2.1 Task 1: Khronos DFD Byte Offset Fix (`tools/generate_texture_manifest.py`)

#### Root Cause Analysis
In KTX 2.0 files, `dfd_offset` points to the start of the Data Format Descriptor chunk, which begins with a 4-byte `dfdTotalSize` (mandated by KTX 2.0 Spec §3.9). The Basic Descriptor Block starts at offset 4 of this chunk:
- Bytes 0..3: `dfdTotalSize` (uint32)
- Bytes 4..5: `vendorId` (uint16)
- Bytes 6..7: `descriptorType` (uint16)
- Bytes 8..9: `versionNumber` (uint16, value = 2 for Khronos DFD 1.3 / 2.0)
- Bytes 10..11: `descriptorBlockSize` (uint16)
- Byte 12: `colorModel` (uint8)
- Byte 13: `colorPrimaries` (uint8)
- Byte 14: `transferFunction` (uint8: 1 = linear, 2 = sRGB)
- Byte 15: `flags` (uint8)

Reading `dfd_bytes[8]` extracted `versionNumber` (`0x02`), which matched `transfer_fn == 2` for all textures, erroneously forcing `oetf = "sRGB"`.

#### Code Modification
In `tools/generate_texture_manifest.py:37-48`:
- Increased minimum length guards from `>= 12` to `>= 16` to ensure the complete 16-byte Basic Descriptor Block header is available.
- Updated byte index from `dfd_bytes[8]` to `dfd_bytes[14]`.

```python
        # DFD OETF transfer function (transferFunction is at byte 14 of KTX2 DFD chunk)
        # Khronos DFD layout:
        #   Bytes 0..3: totalSize (uint32)
        #   Bytes 4..7: vendorId (uint16) + descriptorType (uint16)
        #   Bytes 8..11: versionNumber (uint16: 2) + descriptorBlockSize (uint16)
        #   Bytes 12..15: colorModel (uint8) + colorPrimaries (uint8) + transferFunction (uint8) + flags (uint8)
        oetf_name = "sRGB"
        if dfd_offset and dfd_len >= 16:
            f.seek(dfd_offset)
            dfd_bytes = f.read(dfd_len)
            if len(dfd_bytes) >= 16:
                transfer_fn = dfd_bytes[14]
                if transfer_fn == 1:
                    oetf_name = "linear"
                elif transfer_fn == 2:
                    oetf_name = "sRGB"
```

---

### 2.2 Task 2: Bucket A Atomic Safety Hardening (`tools/optimize_glbs.sh`)

#### Vulnerability Remediations
1. **No In-Place Overwrite**: Intermediate candidate is written strictly to `glb/animals/lion.glb.opt.tmp`. The production asset `glb/animals/lion.glb` is untouched during computation.
2. **Two-Factor Validation Gate**:
   - `[ "$sz" -gt 1024 ]`: Rejects empty or truncated outputs.
   - `[ "$magic" = "glTF" ]`: Verifies binary header magic `0x46546C67`.
3. **Atomic Replacement**: Commits the candidate file via `mv -f "$lion_opt_tmp" "$lion_dst"`, invoking the POSIX `rename(2)` syscall.
4. **Signal and Interrupt Cleanup Trap**: `trap 'rm -f "$lion_stripped" "$lion_opt_tmp"' EXIT INT TERM` ensures zero orphaned `.tmp` files on disk across process aborts, script exits, or Ctrl-C signals.
5. **Pre-condition Validation**: Checks source exists in `models_backup/glb/animals/lion.glb` prior to execution.
6. **Stat Safety**: Added `|| echo 0` fallback to `stat` in both `optimize_model()` and Bucket A to prevent empty string syntax errors under `set -u`.

```bash
lion_src="${BACKUP_DIR}/glb/animals/lion.glb"
lion_dst="glb/animals/lion.glb"
lion_stripped="glb/animals/lion.stripped.tmp"
lion_opt_tmp="glb/animals/lion.glb.opt.tmp"

# Scoped signal & exit trap to ensure temp files are cleaned up on error or interruption
trap 'rm -f "$lion_stripped" "$lion_opt_tmp"' EXIT INT TERM

if [ ! -f "$lion_src" ]; then
  echo "[ERROR] Source missing in backup: $lion_src" >&2
  exit 1
fi

mkdir -p "$(dirname "$lion_dst")"

# Step 1: Strip unreferenced animation clips to intermediate temporary file
if ! "$PYTHON" tools/strip_glb_clips.py \
    --input "$lion_src" \
    --output "$lion_stripped" \
    --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP"; then
  echo "[ERROR] Animation stripping failed for lion.glb. Retaining original." >&2
  rm -f "$lion_stripped" "$lion_opt_tmp"
  trap - EXIT INT TERM
  exit 1
fi

# Step 2: Optimize stripped model to candidate temporary file
if gltfpack -i "$lion_stripped" -o "$lion_opt_tmp" -cc -tc -tu normal -km -kn; then
  # Step 3: Validate output (size > 1024 bytes and valid glTF binary header magic)
  sz=$(stat -f%z "$lion_opt_tmp" 2>/dev/null || stat -c%s "$lion_opt_tmp" 2>/dev/null || echo 0)
  magic=$(head -c 4 "$lion_opt_tmp" 2>/dev/null || true)

  if [ "$sz" -gt 1024 ] && [ "$magic" = "glTF" ]; then
    # Step 4: Atomically replace destination
    mv -f "$lion_opt_tmp" "$lion_dst"
    rm -f "$lion_stripped"
    trap - EXIT INT TERM

    orig_sz=$(stat -f%z "$lion_src" 2>/dev/null || stat -c%s "$lion_src" 2>/dev/null || echo 0)
    echo "[BUCKET A OK] ${lion_dst}: $(( orig_sz / 1024 )) KB -> $(( sz / 1024 )) KB (-$(( (orig_sz - sz) * 100 / orig_sz ))%) (pruned and optimized)"
  else
    echo "[ERROR] Validation failed for lion.glb (size=${sz}, magic='${magic}'). Retaining original." >&2
    rm -f "$lion_stripped" "$lion_opt_tmp"
    trap - EXIT INT TERM
    exit 1
  fi
else
  echo "[ERROR] gltfpack optimization failed for lion.glb. Retaining original." >&2
  rm -f "$lion_stripped" "$lion_opt_tmp"
  trap - EXIT INT TERM
  exit 1
fi
```

---

### 2.3 Task 3: Test Enhancement (`tests/verify_phase2_assets.py`)

`tests/verify_phase2_assets.py` was extended to include:
- **Test 8: KTX2 DFD Transfer Function Specification Conformance**: Creates synthetic KTX2 containers with linear and sRGB DFD descriptors and verifies `parse_ktx2_header()` correctly outputs `oetf = "linear"` for `transferFunction == 1` and `oetf = "sRGB"` for `transferFunction == 2`, and safely handles truncated DFD headers (<16 bytes).
- **Test 7 Manifest Consistency Assertions**: Automatically checks that all Normal and ORM maps cataloged in `textures` specify `oetf = "linear"`, while albedo / diffuse maps specify `oetf = "sRGB"`.

---

## 3. Verification & Test Suite Results

| Test Suite | Command | Details | Result |
|---|---|---|---|
| **Challenger Manifest Test** | `.venv/bin/python3 tests/test_challenger_manifest.py` | Audits DFD parsing and asserts 302/302 bidirectional mapping | **PASS** (linear detected as linear, sRGB as sRGB) |
| **Challenger Optimize GLBs Test** | `.venv/bin/python3 tests/test_challenger_optimize_glbs.py` | Backup context fix, 55/55 bucket coverage, 3 atomic replacement scenarios | **PASS** (100% passed) |
| **Asset Verification Suite** | `.venv/bin/python3 tests/verify_phase2_assets.py` | 8 automated checks (texture dims, ORM math, backup SHA256, lion pruning, GLB headers, DFD conformance) | **PASS** (8/8 passed) |
| **Phase 1 Loader Playwright** | `.venv/bin/python3 tests/test_loader_playwright.py 8000` | Headless WebGL2, Meshopt, Draco Car.glb, KTX2 transcoder, fallback pipeline | **PASS** (6/6 passed in 730ms) |
| **Adversarial M2 Suite** | `.venv/bin/python3 tests/adversarial_challenge_m2.py` | 79.7M pixel ORM audit, 12 museum paintings, lion Three.js runtime, collision audit | **PASS** (4/4 passed in 16.30s) |

---

## 4. Integrity Compliance Statement

In accordance with the Integrity Mandate:
- Zero test results or expected values were hardcoded in implementation files.
- The DFD byte offset parsing logic directly accesses the Khronos DFD struct specification at byte index 14.
- The Bucket A atomic pipeline maintains real operating system state, validating file sizes and glTF magic headers via system utilities and atomic rename syscalls.
- No dummy or facade implementations were used.

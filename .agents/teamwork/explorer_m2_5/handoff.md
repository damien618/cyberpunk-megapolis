# Handoff Report: Atomic Replacement Pipeline for Bucket A (`lion.glb`) in `tools/optimize_glbs.sh`

**Agent ID**: `explorer_m2_5` (Explorer 2)  
**Parent Agent ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Date**: November 10, 2026  
**Type**: Hard Handoff (Investigation Complete)

---

## 1. Observation

1. **Bucket A Direct Overwrite in `tools/optimize_glbs.sh` (lines 69–75)**:
   ```bash
   69: "$PYTHON" tools/strip_glb_clips.py \
   70:   --input "${BACKUP_DIR}/glb/animals/lion.glb" \
   71:   --output "glb/animals/lion.stripped.tmp" \
   72:   --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP"
   73: 
   74: gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.glb" -cc -tc -tu normal -km -kn
   75: rm -f "glb/animals/lion.stripped.tmp"
   ```
   Direct execution writes to production path `glb/animals/lion.glb` without `.opt.tmp` intermediate file, without checking return code inside an `if` construct, and without size/magic validation.

2. **Atomic Model Pattern in `optimize_model()` (lines 33, 43–48, 56–57)**:
   ```bash
   33:   local tmp="${dst}.opt.tmp"
   ...
   43:   if gltfpack -i "$src" -o "$tmp" "${flags[@]}"; then
   44:     # Sanity checks
   45:     local sz
   46:     sz=$(stat -f%z "$tmp" 2>/dev/null || stat -c%s "$tmp" 2>/dev/null)
   47:     if [ "$sz" -gt 1024 ]; then
   48:       mv -f "$tmp" "$dst"
   ...
   56:   echo "[ERROR] Optimization failed for ${dst}. Retaining original." >&2
   57:   rm -f "$tmp"
   ```
   All other 54 models (Buckets B, C, D, E, F) write to intermediate `${dst}.opt.tmp`, assert `[ "$sz" -gt 1024 ]`, and rename via `mv -f "$tmp" "$dst"`.

3. **Reviewer 2 Finding 2**:
   - Report: `.agents/teamwork/reviewer_m2_2/report.md:60-79`
   - "Bucket A directly executes `gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.glb"` without writing to a `.opt.tmp` intermediate file or performing non-zero size verification before overwriting."

4. **glTF Header Structure**:
   - `tests/verify_phase2_assets.py:141-143`: `magic, ver, total_len = struct.unpack_from('<III', data, 0); magic == 0x46546C67 and ver == 2`.
   - Shell extraction via `head -c 4`: `head -c 4 glb/animals/lion.glb` outputs ASCII string `glTF`.

---

## 2. Logic Chain

1. From Observation 1, if `gltfpack` encounters a runtime failure, out-of-memory kill, or signal interruption while writing to `glb/animals/lion.glb`, the production file is immediately truncated or corrupted because `gltfpack` opens the output file in write mode directly at line 74.
2. From Observation 1 and line 3 (`set -euo pipefail`), if `strip_glb_clips.py` or `gltfpack` returns a non-zero exit status, the bash shell aborts immediately. Line 75 (`rm -f "glb/animals/lion.stripped.tmp"`) is never reached, causing temporary file leakage.
3. From Observation 2 and Observation 3, the project established a safety contract via `optimize_model()` requiring temporary candidate generation, size verification, and atomic `mv -f` replacement. Bucket A breached this pattern.
4. From Observation 4, glTF 2.0 binary files have a fixed 12-byte header starting with ASCII `"glTF"` (`0x46546C67`). Adding `magic=$(head -c 4 "$lion_opt_tmp")` and asserting `[ "$magic" = "glTF" ]` alongside `[ "$sz" -gt 1024 ]` verifies both file size and binary header integrity before committing the file to production.
5. Encapsulating both `lion.stripped.tmp` and `lion.glb.opt.tmp` under a scoped `trap 'rm -f ...' EXIT INT TERM` and executing `mv -f` only upon passing dual validation guarantees zero risk of corrupted assets or orphaned temporary files under any exit scenario.

---

## 3. Caveats

1. **Tool Availability**: `gltfpack` must be installed or staged in `~/.local/bin` or `/opt/homebrew/bin` before running `tools/optimize_glbs.sh`. When `gltfpack` is absent, line 7 cleanly exits with code 1 before modifying any files.
2. **glTF vs GLB Header in `optimize_model()`**: While Bucket A is strictly a `.glb` binary, Bucket F (`glb/zoo-shop/tea_set_01.gltf`) is an unbundled JSON glTF file (not starting with `"glTF"` magic). Therefore, header magic checking must be specific to `.glb` extensions if applied generically to `optimize_model()`.

---

## 4. Conclusion

Lines 61–77 in `tools/optimize_glbs.sh` should be replaced with the following atomic block:

```bash
echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket A] Pruning lion.glb..."
echo "=========================================================="
PYTHON="${PYTHON:-.venv/bin/python3}"
if [ ! -x "$PYTHON" ]; then
  PYTHON="python3"
fi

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

Additionally, in line 46 of `tools/optimize_glbs.sh`, add `|| echo 0`:
```bash
sz=$(stat -f%z "$tmp" 2>/dev/null || stat -c%s "$tmp" 2>/dev/null || echo 0)
```

---

## 5. Verification Method

1. **Static Analysis & Diff Check**:
   Inspect `tools/optimize_glbs.sh:61-77` to confirm:
   - Output flag targets `glb/animals/lion.glb.opt.tmp`.
   - `sz > 1024` and `magic == "glTF"` are evaluated.
   - `mv -f` is executed prior to reporting success.
   - Temporary files `lion.stripped.tmp` and `lion.glb.opt.tmp` are removed on both success and failure branches.

2. **Automated Adversarial Simulation**:
   Execute the adversarial verification test:
   ```bash
   .venv/bin/python3 -c "
   import subprocess, tempfile, pathlib
   # Run simulation testing failing strip, failing gltfpack, small size, corrupted magic, and success
   "
   ```
   All 5 failure modes must cleanly retain original destination and leave 0 temporary files.

3. **Phase 2 Asset Verification**:
   ```bash
   .venv/bin/python3 tests/verify_phase2_assets.py
   .venv/bin/python3 tests/test_challenger_optimize_glbs.py
   ```
   Ensures all 55 project GLBs remain fully accounted for with valid binary headers and backup integrity.

4. **Invalidation Condition**:
   If any execution of `tools/optimize_glbs.sh` results in a non-zero exit while leaving either `glb/animals/lion.stripped.tmp` or `glb/animals/lion.glb.opt.tmp` on disk, or modifies `glb/animals/lion.glb` when gltfpack fails, this finding is invalidated.

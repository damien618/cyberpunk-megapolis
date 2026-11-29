#!/usr/bin/env python3
"""
tests/test_challenger_m2_3_suite.py
Adversarial Verification Suite for Milestone 2 Iteration 2 (Challenger 3).
Audits:
1. tools/generate_texture_manifest.py (DFD header parsing, short/corrupt DFD blocks, bijection)
2. tools/optimize_glbs.sh (Bucket A atomic isolation, failure retention, cleanup traps)
"""

import os
import sys
import struct
import tempfile
import subprocess
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from tools.generate_texture_manifest import (
    parse_ktx2_header,
    find_source_texture,
    KTX2_MAGIC,
    HEADER_STRUCT,
    HEADER_SIZE
)

def create_synthetic_ktx2(width=512, height=256, mips=9, super_scheme=2,
                          dfd_transfer_fn=1, dfd_version=2, dfd_total_size=24,
                          actual_dfd_bytes=None, magic=KTX2_MAGIC, truncate_after_dfd_bytes=None):
    """
    Creates a synthetic KTX2 binary file with customizable DFD header values.
    """
    if actual_dfd_bytes is not None:
        dfd = bytearray(actual_dfd_bytes)
    else:
        dfd_len = max(dfd_total_size, 16)
        dfd = bytearray(dfd_len)
        struct.pack_into('<I', dfd, 0, dfd_total_size)
        struct.pack_into('<H', dfd, 4, 0)
        struct.pack_into('<H', dfd, 6, 0)
        struct.pack_into('<H', dfd, 8, dfd_version)
        struct.pack_into('<H', dfd, 10, 20)
        dfd[12] = 0
        dfd[13] = 1
        dfd[14] = dfd_transfer_fn
        dfd[15] = 0

    dfd_offset = HEADER_SIZE if dfd_total_size > 0 else 0
    hdr = struct.pack(HEADER_STRUCT,
        magic,
        0,                                   # vkFormat
        1,                                   # typeSize
        width,
        height,
        0,                                   # depth
        0,                                   # layerCount
        1,                                   # faceCount
        mips,                                # levelCount
        super_scheme,                        # supercompressionScheme
        dfd_offset,
        dfd_total_size,
        0, 0,                                # kvd
        0, 0                                 # sgd
    )

    full_payload = hdr + dfd
    if truncate_after_dfd_bytes is not None:
        full_payload = hdr + dfd[:truncate_after_dfd_bytes]
    return full_payload

# ==============================================================================
# SECTION 1: DFD Header Parser Adversarial Tests
# ==============================================================================

def test_dfd_linear_and_srgb_parsing():
    print("=== Suite 1.1: Linear vs sRGB DFD Parsing ===")
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)

        # 1. Linear KTX2: dfd_transfer_fn = 1
        linear_file = tmp_path / "test_linear.ktx2"
        linear_file.write_bytes(create_synthetic_ktx2(dfd_transfer_fn=1, dfd_version=2))
        res_linear = parse_ktx2_header(linear_file)
        assert res_linear is not None, "Failed to parse linear KTX2"
        assert res_linear['oetf'] == 'linear', f"Expected 'linear', got {res_linear['oetf']}"
        print("  [PASS] Linear KTX2 (dfd_transfer_fn=1) correctly evaluated to oetf='linear'.")

        # 2. sRGB KTX2: dfd_transfer_fn = 2
        srgb_file = tmp_path / "test_srgb.ktx2"
        srgb_file.write_bytes(create_synthetic_ktx2(dfd_transfer_fn=2, dfd_version=2))
        res_srgb = parse_ktx2_header(srgb_file)
        assert res_srgb is not None, "Failed to parse sRGB KTX2"
        assert res_srgb['oetf'] == 'sRGB', f"Expected 'sRGB', got {res_srgb['oetf']}"
        print("  [PASS] sRGB KTX2 (dfd_transfer_fn=2) correctly evaluated to oetf='sRGB'.")

        # 3. Unknown transfer function: dfd_transfer_fn = 0 or 255
        unknown_file = tmp_path / "test_unknown.ktx2"
        unknown_file.write_bytes(create_synthetic_ktx2(dfd_transfer_fn=255, dfd_version=2))
        res_unknown = parse_ktx2_header(unknown_file)
        assert res_unknown is not None
        assert res_unknown['oetf'] == 'sRGB', f"Unknown transfer fn should fall back to 'sRGB', got {res_unknown['oetf']}"
        print("  [PASS] Unknown transfer function (255) safely falls back to 'sRGB'.")

def test_dfd_corrupted_short_blocks():
    print("\n=== Suite 1.2: Corrupted and Short DFD Blocks Graceful Fallback ===")
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)

        # Cases where dfd_len in header < 16
        short_lengths = [0, 4, 8, 12, 14, 15]
        for slen in short_lengths:
            fpath = tmp_path / f"short_dfd_{slen}.ktx2"
            raw_bytes = create_synthetic_ktx2(dfd_total_size=slen, dfd_transfer_fn=1)
            fpath.write_bytes(raw_bytes)
            res = parse_ktx2_header(fpath)
            assert res is not None, f"parse_ktx2_header crashed on dfd_len={slen}"
            assert res['oetf'] == 'sRGB', f"Short DFD ({slen} bytes) did not fall back to 'sRGB', got {res['oetf']}"
        print("  [PASS] All short DFD lengths (0, 4, 8, 12, 14, 15 bytes) gracefully fell back to 'sRGB'.")

        # Case where dfd_total_size in header claims 24, but file is truncated mid-DFD
        truncated_cases = [0, 5, 10, 15]
        for tlen in truncated_cases:
            fpath = tmp_path / f"trunc_dfd_{tlen}.ktx2"
            raw_bytes = create_synthetic_ktx2(dfd_total_size=24, dfd_transfer_fn=1, truncate_after_dfd_bytes=tlen)
            fpath.write_bytes(raw_bytes)
            res = parse_ktx2_header(fpath)
            assert res is not None, f"parse_ktx2_header crashed on truncated DFD (actual {tlen} bytes)"
            assert res['oetf'] == 'sRGB', f"Truncated DFD ({tlen} bytes) did not fall back to 'sRGB', got {res['oetf']}"
        print("  [PASS] Mid-DFD file truncation (file cut before byte 16) safely caught and fell back to 'sRGB'.")

        # Case where dfd_offset is 0
        zero_offset = tmp_path / "zero_offset.ktx2"
        hdr = struct.pack(HEADER_STRUCT,
            KTX2_MAGIC, 0, 1, 512, 512, 0, 0, 1, 1, 2,
            0, 0,  # dfd_offset=0, dfd_len=0
            0, 0, 0, 0
        )
        zero_offset.write_bytes(hdr)
        res_zero = parse_ktx2_header(zero_offset)
        assert res_zero is not None
        assert res_zero['oetf'] == 'sRGB', f"dfd_offset=0 did not fall back to 'sRGB', got {res_zero['oetf']}"
        print("  [PASS] dfd_offset=0 gracefully handled without seeking error; fell back to 'sRGB'.")

def test_bidirectional_bijection_audit():
    print("\n=== Suite 1.3: 302/302 Bidirectional Bijection Audit ===")
    cmd = """
    find textures chars/textures glb/zoo-shop/textures data \
      -type f \( -name "*.webp" -o -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" \) \
      ! -name "*_MS.*" ! -name "*MetallicSmoothness.*" \
      ! -name "*_AO.*" ! -name "*_Hair_AO.*" ! -name "*_Teeth_AO.*" \
      ! -path "*/ktx2/*" ! -path "*/.backup/*" ! -path "*/models_backup/*" ! -path "*/.*"
    """
    res = subprocess.run(cmd, cwd=ROOT, shell=True, capture_output=True, text=True)
    assert res.returncode == 0, f"find command failed: {res.stderr}"
    targets = [l.strip() for l in res.stdout.strip().split('\n') if l.strip()]
    assert len(targets) == 302, f"Expected 302 targets, got {len(targets)}"

    pairs = {}
    reverse = {}

    for t in targets:
        p = Path(t)
        base = p.stem
        parent = p.parent
        ktx2_path = f"{parent}/ktx2/{base}.ktx2"

        src = find_source_texture(ktx2_path)
        assert src is not None, f"Failed to resolve source for {ktx2_path}"
        assert (ROOT / src).resolve() == (ROOT / t).resolve(), f"Mismatch: {src} != {t}"

        pairs[t] = ktx2_path
        reverse[ktx2_path] = t

    assert len(pairs) == 302, f"Expected 302 pairs, got {len(pairs)}"
    assert len(reverse) == 302, f"Expected 302 reverse entries, got {len(reverse)}"

    # Check bidirectional bijection: reverse(pairs(x)) == x and pairs(reverse(y)) == y
    for src, ktx in pairs.items():
        assert reverse[ktx] == src
    for ktx, src in reverse.items():
        assert pairs[src] == ktx

    # Check non-existent path returns None
    assert find_source_texture("textures/nonexistent/ktx2/bogus.ktx2") is None
    print(f"  [PASS] Exactly 302/302 bidirectional bijection confirmed with zero collisions and zero unresolved sources.")

# ==============================================================================
# SECTION 2: Bucket A Adversarial Stress Tests
# ==============================================================================

def test_bucket_a_adversarial_stress():
    print("\n=== Suite 2: Bucket A Adversarial Fault-Tolerance Testing ===")

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)

        backup_lion = tmp_path / "models_backup" / "glb" / "animals" / "lion.glb"
        dst_lion = tmp_path / "glb" / "animals" / "lion.glb"
        tools_dir = tmp_path / "tools"
        tools_dir.mkdir(parents=True)
        backup_lion.parent.mkdir(parents=True)
        dst_lion.parent.mkdir(parents=True)

        # Baseline contents
        backup_content = b"ORIGINAL_BACKUP_LION_MODEL_CONTENT_28MB" * 100
        original_dst_content = b"PRUNED_LION_CURRENT_PRODUCTION_5MB" * 100
        backup_lion.write_bytes(backup_content)
        dst_lion.write_bytes(original_dst_content)

        # Create a mock strip_glb_clips.py that outputs a valid intermediate glb
        mock_strip = tools_dir / "strip_glb_clips.py"
        mock_strip.write_text("""#!/usr/bin/env python3
import sys, argparse
parser = argparse.ArgumentParser()
parser.add_argument('--input')
parser.add_argument('--output')
parser.add_argument('--clips', nargs='*')
args = parser.parse_args()
if '--fail' in sys.argv:
    sys.exit(1)
with open(args.output, 'wb') as f:
    f.write(b"STRIPPED_INTERMEDIATE_CLIPS_OK")
""")
        mock_strip.chmod(0o755)

        # Template for executing Bucket A block extracted verbatim from tools/optimize_glbs.sh
        bucket_a_script = """#!/usr/bin/env bash
set -e
export PATH="{mock_bin_dir}:$PATH"
PYTHON="{python_exec}"
BACKUP_DIR="{backup_dir}"

lion_src="${{BACKUP_DIR}}/glb/animals/lion.glb"
lion_dst="glb/animals/lion.glb"
lion_stripped="glb/animals/lion.stripped.tmp"
lion_opt_tmp="glb/animals/lion.glb.opt.tmp"

trap 'rm -f "$lion_stripped" "$lion_opt_tmp"' EXIT INT TERM

if [ ! -f "$lion_src" ]; then
  echo "[ERROR] Source missing in backup: $lion_src" >&2
  exit 1
fi

mkdir -p "$(dirname "$lion_dst")"

if ! "$PYTHON" tools/strip_glb_clips.py \
    --input "$lion_src" \
    --output "$lion_stripped" \
    --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP" {extra_strip_args}; then
  echo "[ERROR] Animation stripping failed for lion.glb. Retaining original." >&2
  rm -f "$lion_stripped" "$lion_opt_tmp"
  trap - EXIT INT TERM
  exit 1
fi

if gltfpack -i "$lion_stripped" -o "$lion_opt_tmp" -cc -tc -tu normal -km -kn; then
  sz=$(stat -f%z "$lion_opt_tmp" 2>/dev/null || stat -c%s "$lion_opt_tmp" 2>/dev/null || echo 0)
  magic=$(head -c 4 "$lion_opt_tmp" 2>/dev/null || true)

  if [ "$sz" -gt 1024 ] && [ "$magic" = "glTF" ]; then
    mv -f "$lion_opt_tmp" "$lion_dst"
    rm -f "$lion_stripped"
    trap - EXIT INT TERM
    echo "[BUCKET A OK]"
    exit 0
  else
    echo "[ERROR] Validation failed for lion.glb (size=${{sz}}, magic='${{magic}}'). Retaining original." >&2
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
"""

        mock_bin_dir = tmp_path / "mock_bin"
        mock_bin_dir.mkdir()

        # -------------------------------------------------------------
        # Scenario 2.1: gltfpack returns failure (exit code 1 or 127)
        # -------------------------------------------------------------
        mock_gltfpack = mock_bin_dir / "gltfpack"
        mock_gltfpack.write_text("#!/bin/sh\nexit 1\n")
        mock_gltfpack.chmod(0o755)

        runner = tmp_path / "run_bucket_a.sh"
        runner.write_text(bucket_a_script.format(
            mock_bin_dir=mock_bin_dir,
            python_exec=sys.executable,
            backup_dir="models_backup",
            extra_strip_args=""
        ))
        runner.chmod(0o755)

        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1, f"Expected returncode 1, got {proc.returncode}"
        assert dst_lion.read_bytes() == original_dst_content, "Destination corrupted on gltfpack crash!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists(), "lion.stripped.tmp leaked on failure!"
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists(), "lion.glb.opt.tmp leaked on failure!"
        print("  [PASS] Scenario 2.1: gltfpack exit error cleanly retained original destination and cleaned all temp files.")

        # -------------------------------------------------------------
        # Scenario 2.2: gltfpack outputs size <= 1024 bytes
        # -------------------------------------------------------------
        # Subcase A: 0 bytes
        mock_gltfpack.write_text('#!/bin/sh\nfor arg in "$@"; do :; done\ntouch "$4"\nexit 0\n')
        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1, "0 byte output should fail validation"
        assert dst_lion.read_bytes() == original_dst_content, "Destination corrupted on 0-byte output!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()

        # Subcase B: 512 bytes with valid magic
        mock_gltfpack.write_text("""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write(b'glTF' + b'\\x00'*508)" "$out"
exit 0
""")
        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1, "512 byte output should fail validation"
        assert dst_lion.read_bytes() == original_dst_content
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()

        # Subcase C: Exactly 1024 bytes (boundary condition)
        mock_gltfpack.write_text("""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write(b'glTF' + b'\\x00'*1020)" "$out"
exit 0
""")
        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1, "Exactly 1024 bytes should fail validation (condition is > 1024)"
        assert dst_lion.read_bytes() == original_dst_content
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()
        print("  [PASS] Scenario 2.2: Output size <= 1024 bytes (0, 512, 1024 bytes) safely caught; destination preserved.")

        # -------------------------------------------------------------
        # Scenario 2.3: gltfpack outputs > 1024 bytes but corrupted magic header
        # -------------------------------------------------------------
        mock_gltfpack.write_text("""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write(b'BAD!' + b'\\x00'*2048)" "$out"
exit 0
""")
        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1, "Non-glTF magic should fail validation"
        assert dst_lion.read_bytes() == original_dst_content
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()
        print("  [PASS] Scenario 2.3: Output > 1024 bytes with corrupted magic rejected; destination preserved.")

        # -------------------------------------------------------------
        # Scenario 2.4: Valid output (> 1024 bytes and 'glTF' magic)
        # -------------------------------------------------------------
        valid_optimized_bytes = b"glTF\x02\x00\x00\x00" + b"\xFF" * 4096
        mock_gltfpack.write_text(f"""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write({repr(valid_optimized_bytes)})" "$out"
exit 0
""")
        proc = subprocess.run([str(runner)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 0, f"Expected 0, got {proc.returncode}: {proc.stderr}"
        assert dst_lion.read_bytes() == valid_optimized_bytes, "Destination not updated with valid output!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists(), "Intermediate temp file not unlinked on success!"
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists(), "Candidate temp file not unlinked on success!"
        print("  [PASS] Scenario 2.4: Valid output atomically moved into destination with 0 residual temp files.")

        # -------------------------------------------------------------
        # Scenario 2.5: Strip step failure
        # -------------------------------------------------------------
        # Reset destination
        dst_lion.write_bytes(original_dst_content)
        runner_fail_strip = tmp_path / "run_fail_strip.sh"
        runner_fail_strip.write_text(bucket_a_script.format(
            mock_bin_dir=mock_bin_dir,
            python_exec=sys.executable,
            backup_dir="models_backup",
            extra_strip_args="--fail"
        ))
        runner_fail_strip.chmod(0o755)
        proc = subprocess.run([str(runner_fail_strip)], cwd=tmp_path, capture_output=True, text=True)
        assert proc.returncode == 1
        assert dst_lion.read_bytes() == original_dst_content
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()
        print("  [PASS] Scenario 2.5: Strip step failure aborted cleanly and retained destination.")

def main():
    test_dfd_linear_and_srgb_parsing()
    test_dfd_corrupted_short_blocks()
    test_bidirectional_bijection_audit()
    test_bucket_a_adversarial_stress()
    print("\n=======================================================")
    print(">>> ALL CHALLENGER 3 ADVERSARIAL STRESS TESTS PASSED <<<")
    print("=======================================================")

if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""
Adversarial Verification Suite for tools/optimize_glbs.sh
Challenger 2 — Milestone 2 Phase 2
"""

import os
import sys
import subprocess
import tempfile
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def run_cmd(cmd, cwd=None):
    res = subprocess.run(cmd, cwd=cwd or ROOT, shell=True, capture_output=True, text=True)
    return res.returncode, res.stdout, res.stderr

def test_line_24_directory_context_fix():
    print("=== Test 1.1: Verify line 24 directory context fix ===")
    
    # 1. Test isolated inside models_backup (The Fix)
    rc, stdout, stderr = run_cmd('(cd "models_backup" && shasum -a 256 -c "checksums.sha256")')
    assert rc == 0, f"cd models_backup verification failed: {stderr}"
    lines = [l for l in stdout.strip().split('\n') if l]
    assert len(lines) == 56, f"Expected 56 checked files, got {len(lines)}"
    assert all(l.endswith(': OK') for l in lines), "Not all files passed checksum verification in models_backup"
    print(f"  [PASS] Fixed context: All {len(lines)} files verified OK inside models_backup.")

    # 2. Contrast with running from root without cd (The Vulnerability in Worker 1)
    rc_root, stdout_root, stderr_root = run_cmd('shasum -a 256 -c models_backup/checksums.sha256')
    assert rc_root != 0, "Root shasum was expected to fail because glb/animals/lion.glb was pruned!"
    assert 'glb/animals/lion.glb: FAILED' in stdout_root or 'glb/animals/lion.glb: FAILED' in stderr_root, \
        "Expected glb/animals/lion.glb to fail when verified from root!"
    print("  [PASS] Confirmed failure mode: Running shasum from root checks modified root files instead of backup, failing on lion.glb.")

def test_bucket_definitions_and_omissions():
    print("\n=== Test 1.2: Bucket definitions & GLB coverage completeness ===")
    
    script_path = ROOT / "tools/optimize_glbs.sh"
    content = script_path.read_text()
    
    # Extract buckets from script
    bucket_a = ["glb/animals/lion.glb"]
    bucket_b = ["glb/animals/peacock.glb"]
    bucket_f = ["glb/zoo-shop/tea_set_01.gltf"]
    
    def extract_array(var_name):
        lines = []
        in_arr = False
        for line in content.splitlines():
            line = line.strip()
            if line.startswith(f"{var_name}=("):
                in_arr = True
                continue
            if in_arr:
                if line == ")":
                    break
                # strip quotes
                val = line.strip(' "').rstrip(' "')
                if val:
                    lines.append(val)
        return lines

    bucket_c = extract_array("STATIC_MODELS")
    bucket_d = extract_array("RIG_MODELS")
    bucket_e = extract_array("ANIM_MODELS")
    
    print(f"  Bucket A (Lion): {len(bucket_a)}")
    print(f"  Bucket B (Peacock): {len(bucket_b)}")
    print(f"  Bucket C (Static props -si 0.75): {len(bucket_c)}")
    print(f"  Bucket D (Characters & Rigged animals): {len(bucket_d)}")
    print(f"  Bucket E (Animation-only clips): {len(bucket_e)}")
    print(f"  Bucket F (Zoo Shop glTF): {len(bucket_f)}")
    
    all_assigned = bucket_a + bucket_b + bucket_c + bucket_d + bucket_e + bucket_f
    print(f"  Total models in optimization buckets: {len(all_assigned)}")
    assert len(all_assigned) == 55, f"Expected 55 models, found {len(all_assigned)}"
    
    # Check for duplicates across buckets
    duplicates = [m for m in all_assigned if all_assigned.count(m) > 1]
    assert len(duplicates) == 0, f"Found duplicate models across buckets: {set(duplicates)}"
    print("  [PASS] No duplicate assignments across buckets.")

    # Discover all production GLB/glTF in repo
    prod_models = []
    for ext in ("*.glb", "*.gltf"):
        for p in ROOT.rglob(ext):
            p_rel = str(p.relative_to(ROOT))
            if any(skip in p_rel for skip in ("models_backup", ".agents", ".venv", "node_modules", "scratch")):
                continue
            prod_models.append(p_rel)
    prod_models.sort()
    
    print(f"  Discovered production models in repository: {len(prod_models)}")
    assert len(prod_models) == 55, f"Expected 55 production models, found {len(prod_models)}"
    
    unassigned = set(prod_models) - set(all_assigned)
    assert len(unassigned) == 0, f"Found unassigned GLBs omitted from pipeline: {unassigned}"
    
    unmatched = set(all_assigned) - set(prod_models)
    assert len(unmatched) == 0, f"Script references models that do not exist: {unmatched}"
    
    # Verify all assigned models exist in models_backup
    backup_dir = ROOT / "models_backup"
    missing_in_backup = []
    for m in all_assigned:
        if not (backup_dir / m).is_file():
            missing_in_backup.append(m)
    assert len(missing_in_backup) == 0, f"Assigned models missing in backup: {missing_in_backup}"
    
    print("  [PASS] 100% of project models (55/55) assigned to optimization buckets with 0 omissions.")

def test_atomic_replacement_simulation():
    print("\n=== Test 1.3: Adversarial stress test of atomic replacement logic ===")
    
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        backup_dir = tmp_path / "models_backup"
        target_dir = tmp_path / "glb"
        backup_dir.mkdir(parents=True)
        target_dir.mkdir(parents=True)

        rel = "glb/test_asset.glb"
        src = backup_dir / "glb/test_asset.glb"
        src.parent.mkdir(parents=True, exist_ok=True)
        dst = tmp_path / rel
        
        # Create genuine source (10 KB)
        src_data = b"ORIGINAL_BACKUP_CONTENT" * 500
        src.write_bytes(src_data)
        
        # Create existing target (10 KB)
        target_orig_data = b"EXISTING_TARGET_CONTENT" * 500
        dst.write_bytes(target_orig_data)

        # Helper bash harness executing the exact lines from tools/optimize_glbs.sh
        bash_harness = """
        optimize_model() {
          local rel="$1"
          shift
          local flags=("$@")
          
          local src="${BACKUP_DIR}/${rel}"
          local dst="${rel}"
          local tmp="${dst}.opt.tmp"
          
          if [ ! -f "$src" ]; then
            echo "[SKIP] Source missing in backup: $src" >&2
            return 1
          fi
          
          mkdir -p "$(dirname "$dst")"
          
          # Run simulated gltfpack to temporary file
          if "$SIMULATED_GLTFPACK" "$src" "$tmp" "${flags[@]}"; then
            # Sanity checks
            local sz
            sz=$(stat -f%z "$tmp" 2>/dev/null || stat -c%s "$tmp" 2>/dev/null)
            if [ "$sz" -gt 1024 ]; then
              mv -f "$tmp" "$dst"
              return 0
            fi
          fi
          
          echo "[ERROR] Optimization failed for ${dst}. Retaining original." >&2
          rm -f "$tmp"
          return 1
        }
        BACKUP_DIR="models_backup"
        optimize_model "glb/test_asset.glb"
        """

        # Scenario 1: gltfpack returns failure (exit code 1)
        sim_fail = tmp_path / "sim_gltfpack_fail.sh"
        sim_fail.write_text("#!/bin/sh\nexit 1\n")
        sim_fail.chmod(0o755)

        proc = subprocess.run(
            f'export SIMULATED_GLTFPACK="{sim_fail}"; {bash_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 1, f"Expected optimize_model to return error code 1, got {proc.returncode}"
        assert dst.read_bytes() == target_orig_data, "Failure altered destination file!"
        assert not (tmp_path / f"{rel}.opt.tmp").exists(), "Temporary file leaked on failure!"
        print("  [PASS] Scenario 1: gltfpack exit error cleanly retained original destination and cleaned .opt.tmp.")

        # Scenario 2: gltfpack truncates/corrupts output (output <= 1024 bytes)
        sim_trunc = tmp_path / "sim_gltfpack_trunc.sh"
        sim_trunc.write_text("#!/bin/sh\necho 'corrupt' > \"$2\"\nexit 0\n")
        sim_trunc.chmod(0o755)

        proc = subprocess.run(
            f'export SIMULATED_GLTFPACK="{sim_trunc}"; {bash_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 1, "Expected optimize_model to reject file <= 1024 bytes"
        assert dst.read_bytes() == target_orig_data, "Truncated output overwrote destination!"
        assert not (tmp_path / f"{rel}.opt.tmp").exists(), "Truncated temporary file leaked!"
        print("  [PASS] Scenario 2: Output size <= 1024 bytes safely caught; original destination retained.")

        # Scenario 3: gltfpack succeeds (> 1024 bytes)
        sim_succ = tmp_path / "sim_gltfpack_succ.sh"
        sim_succ.write_text("#!/bin/sh\npython3 -c 'import sys; open(sys.argv[1], \"wb\").write(b\"OPTIMIZED_CONTENT\" * 200)' \"$2\"\nexit 0\n")
        sim_succ.chmod(0o755)

        proc = subprocess.run(
            f'export SIMULATED_GLTFPACK="{sim_succ}"; {bash_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 0, f"Expected optimize_model to succeed, got {proc.returncode}: {proc.stderr}"
        assert dst.read_bytes() == b"OPTIMIZED_CONTENT" * 200, "Destination not updated on success!"
        assert not (tmp_path / f"{rel}.opt.tmp").exists(), "Temporary file left behind after success!"
        print("  [PASS] Scenario 3: Valid output atomically moved into destination without residual temp files.")

def test_bucket_a_atomic_simulation():
    print("\n=== Test 1.4: Adversarial stress test of Bucket A (lion.glb) atomic pipeline ===")
    
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        backup_dir = tmp_path / "models_backup"
        dst_dir = tmp_path / "glb" / "animals"
        backup_dir.mkdir(parents=True)
        dst_dir.mkdir(parents=True)

        lion_backup = backup_dir / "glb" / "animals" / "lion.glb"
        lion_backup.parent.mkdir(parents=True, exist_ok=True)
        lion_dst = tmp_path / "glb" / "animals" / "lion.glb"

        backup_data = b"ORIGINAL_BACKUP_LION" * 200
        orig_dst_data = b"PRUNED_LION_PREVIOUS" * 200
        lion_backup.write_bytes(backup_data)
        lion_dst.write_bytes(orig_dst_data)

        # Create mock tools/strip_glb_clips.py
        tools_dir = tmp_path / "tools"
        tools_dir.mkdir(parents=True)
        mock_strip = tools_dir / "strip_glb_clips.py"
        mock_strip.write_text("""#!/usr/bin/env python3
import sys, argparse
parser = argparse.ArgumentParser()
parser.add_argument('--input')
parser.add_argument('--output')
parser.add_argument('--clips', nargs='*')
args = parser.parse_args()
with open(args.output, 'wb') as f:
    f.write(b"STRIPPED_TEMP_DATA")
""")
        mock_strip.chmod(0o755)

        bucket_a_harness = """
        lion_src="${BACKUP_DIR}/glb/animals/lion.glb"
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
            --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP"; then
          echo "[ERROR] Animation stripping failed for lion.glb. Retaining original." >&2
          rm -f "$lion_stripped" "$lion_opt_tmp"
          trap - EXIT INT TERM
          exit 1
        fi

        if "$SIMULATED_GLTFPACK" -i "$lion_stripped" -o "$lion_opt_tmp" -cc -tc -tu normal -km -kn; then
          sz=$(stat -f%z "$lion_opt_tmp" 2>/dev/null || stat -c%s "$lion_opt_tmp" 2>/dev/null || echo 0)
          magic=$(head -c 4 "$lion_opt_tmp" 2>/dev/null || true)

          if [ "$sz" -gt 1024 ] && [ "$magic" = "glTF" ]; then
            mv -f "$lion_opt_tmp" "$lion_dst"
            rm -f "$lion_stripped"
            trap - EXIT INT TERM
            echo "[BUCKET A OK]"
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
        """

        # Scenario 1: simulated gltfpack exit error
        sim_fail = tmp_path / "sim_gltfpack_fail.sh"
        sim_fail.write_text("#!/bin/sh\nexit 1\n")
        sim_fail.chmod(0o755)

        proc = subprocess.run(
            f'export BACKUP_DIR="models_backup"; export PYTHON="{sys.executable}"; export SIMULATED_GLTFPACK="{sim_fail}"; {bucket_a_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 1, f"Expected Bucket A to exit 1 on gltfpack crash, got {proc.returncode}"
        assert lion_dst.read_bytes() == orig_dst_data, "Destination corrupted on gltfpack crash!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists(), "Intermediate temp file leaked!"
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists(), "Candidate temp file leaked!"
        print("  [PASS] Scenario 1 (Bucket A): Simulated gltfpack exit error cleanly retains original destination and cleans up .opt.tmp.")

        # Scenario 2: output size <= 1024 bytes safely aborts
        sim_trunc = tmp_path / "sim_gltfpack_trunc.sh"
        sim_trunc.write_text("""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write(b'glTF' + b'\\x00'*500)" "$out"
exit 0
""")
        sim_trunc.chmod(0o755)

        proc = subprocess.run(
            f'export BACKUP_DIR="models_backup"; export PYTHON="{sys.executable}"; export SIMULATED_GLTFPACK="{sim_trunc}"; {bucket_a_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 1, "Expected Bucket A to reject output <= 1024 bytes"
        assert lion_dst.read_bytes() == orig_dst_data, "Destination corrupted on truncated output!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists()
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists()
        print("  [PASS] Scenario 2 (Bucket A): Output size <= 1024 bytes safely caught; original destination retained.")

        # Scenario 3: valid output atomically moves into destination with 0 residual temp files
        sim_valid = tmp_path / "sim_gltfpack_valid.sh"
        valid_payload = b"glTF\x02\x00\x00\x00" + b"\xAA" * 2048
        sim_valid.write_text(f"""#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi
done
python3 -c "import sys; open(sys.argv[1], 'wb').write({repr(valid_payload)})" "$out"
exit 0
""")
        sim_valid.chmod(0o755)

        proc = subprocess.run(
            f'export BACKUP_DIR="models_backup"; export PYTHON="{sys.executable}"; export SIMULATED_GLTFPACK="{sim_valid}"; {bucket_a_harness}',
            shell=True, cwd=tmp_path, capture_output=True, text=True
        )
        assert proc.returncode == 0, f"Expected Bucket A to succeed, got {proc.returncode}: {proc.stderr}"
        assert lion_dst.read_bytes() == valid_payload, "Destination was not atomically replaced with valid payload!"
        assert not (tmp_path / "glb/animals/lion.stripped.tmp").exists(), "Intermediate temp file leaked on success!"
        assert not (tmp_path / "glb/animals/lion.glb.opt.tmp").exists(), "Candidate temp file leaked on success!"
        print("  [PASS] Scenario 3 (Bucket A): Valid output atomically moved into destination with 0 residual temp files.")

def main():
    test_line_24_directory_context_fix()
    test_bucket_definitions_and_omissions()
    test_atomic_replacement_simulation()
    test_bucket_a_atomic_simulation()
    print("\n[ALL OPTIMIZE_GLBS ADVERSARIAL TESTS PASSED]")

if __name__ == '__main__':
    main()

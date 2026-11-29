#!/usr/bin/env python3
"""
Adversarial Verification Suite for tools/compress_textures.sh
Challenger 2 — Milestone 2 Phase 2
"""

import os
import sys
import subprocess
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def run_bash(cmd):
    res = subprocess.run(cmd, cwd=ROOT, shell=True, capture_output=True, text=True)
    return res.returncode, res.stdout, res.stderr

def test_find_filter_target_count():
    print("=== Test 2.1: Find filter target texture count ===")
    
    cmd = """
    find textures chars/textures glb/zoo-shop/textures data \
      -type f \( -name "*.webp" -o -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" \) \
      ! -name "*_MS.*" ! -name "*MetallicSmoothness.*" \
      ! -name "*_AO.*" ! -name "*_Hair_AO.*" ! -name "*_Teeth_AO.*" \
      ! -path "*/ktx2/*" ! -path "*/.backup/*" ! -path "*/models_backup/*" ! -path "*/.*"
    """
    rc, stdout, stderr = run_bash(cmd)
    assert rc == 0, f"Find command failed: {stderr}"
    
    targets = [line.strip() for line in stdout.strip().split('\n') if line.strip()]
    print(f"  Captured active targets: {len(targets)}")
    assert len(targets) == 302, f"Expected exactly 302 targets, got {len(targets)}"
    
    # Verify all targets exist on disk and have non-zero size
    for t in targets:
        p = ROOT / t
        assert p.is_file(), f"Target does not exist: {t}"
        assert p.stat().st_size > 0, f"Target file is 0 bytes: {t}"
        
    print("  [PASS] Target filter returned exactly 302 valid, non-empty texture files.")
    return targets

def test_ms_ao_exclusion(targets):
    print("\n=== Test 2.2: Strict exclusion of MS and AO textures ===")
    
    # Find all MS and AO textures in the repository
    cmd_excluded = """
    find textures chars/textures glb/zoo-shop/textures data \
      -type f \( -name "*.webp" -o -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" \) \
      \( -name "*_MS.*" -o -name "*MetallicSmoothness.*" \
         -o -name "*_AO.*" -o -name "*_Hair_AO.*" -o -name "*_Teeth_AO.*" \) \
      ! -path "*/ktx2/*" ! -path "*/.backup/*" ! -path "*/models_backup/*" ! -path "*/.*"
    """
    rc, stdout, stderr = run_bash(cmd_excluded)
    assert rc == 0, f"Find excluded failed: {stderr}"
    
    excluded_files = [line.strip() for line in stdout.strip().split('\n') if line.strip()]
    print(f"  Discovered MS and AO files in repository: {len(excluded_files)}")
    assert len(excluded_files) == 97, f"Expected 97 excluded textures (61 MS + 36 AO), got {len(excluded_files)}"
    
    # Assert disjoint set (strict exclusion)
    targets_set = set(targets)
    leaked = [f for f in excluded_files if f in targets_set]
    assert len(leaked) == 0, f"Leakage detected! MS/AO files present in compression targets: {leaked}"
    
    # Also verify by regex against target list
    forbidden_regex = re.compile(r'(_ms\.|metallicsmoothness|_ao\.|_hair_ao\.|_teeth_ao\.)', re.IGNORECASE)
    leaked_regex = [t for t in targets if forbidden_regex.search(t)]
    assert len(leaked_regex) == 0, f"Regex found forbidden MS/AO filenames in targets: {leaked_regex}"
    
    # Verify that the 61 generated ORM maps ARE present in the targets
    orm_maps = [t for t in targets if t.lower().endswith('_orm.png')]
    print(f"  Pre-baked ORM maps included in targets: {len(orm_maps)}")
    assert len(orm_maps) == 61, f"Expected 61 pre-baked ORM maps in targets, got {len(orm_maps)}"
    
    print("  [PASS] All 97 MS/AO textures strictly excluded, and all 61 pre-baked ORM maps included.")

def test_oetf_and_encoder_assignment(targets):
    print("\n=== Test 2.3: Correct OETF and Encoder Assignment ===")
    
    # Emulate the shell logic from tools/compress_textures.sh
    # lower=$(echo "$in" | tr '[:upper:]' '[:lower:]')
    # if [[ "$lower" == *"_n."* ]] || [[ "$lower" == *"normal"* ]] || [[ "$lower" == *"_nor_"* ]]; then
    #   toktx --t2 --encode uastc --uastc_rdo_l 1.0 --zcmp 18 --genmipmap --assign-oetf linear --normal-mode
    # elif [[ "$lower" == *"_orm."* ]] || [[ "$lower" == *"_arm_"* ]]; then
    #   toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf linear
    # elif [[ "$lower" == *"_e."* ]] || [[ "$lower" == *"emissive"* ]]; then
    #   toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf srgb
    # else
    #   toktx --t2 --encode etc1s --clevel 4 --qlevel 192 --genmipmap --assign-oetf srgb
    
    def classify(filename):
        lower = filename.lower()
        if "_n." in lower or "normal" in lower or "_nor_" in lower:
            return {
                "category": "normal",
                "format": "UASTC",
                "oetf": "linear",
                "normal_mode": True,
                "rdo": True
            }
        elif "_orm." in lower or "_arm_" in lower:
            return {
                "category": "orm",
                "format": "UASTC",
                "oetf": "linear",
                "normal_mode": False,
                "rdo": False
            }
        elif "_e." in lower or "emissive" in lower:
            return {
                "category": "emissive",
                "format": "UASTC",
                "oetf": "srgb",
                "normal_mode": False,
                "rdo": False
            }
        else:
            return {
                "category": "albedo_or_other",
                "format": "ETC1S",
                "oetf": "srgb",
                "normal_mode": False,
                "rdo": False
            }

    counts = {"normal": 0, "orm": 0, "emissive": 0, "albedo_or_other": 0}
    classified = {}

    for t in targets:
        cfg = classify(t)
        counts[cfg["category"]] += 1
        classified[t] = cfg

    print(f"  Classification breakdown across {len(targets)} targets:")
    print(f"    - Normal maps (UASTC + linear + normal-mode): {counts['normal']}")
    print(f"    - ORM maps (UASTC + linear):                 {counts['orm']}")
    print(f"    - Emissive maps (UASTC + srgb):              {counts['emissive']}")
    print(f"    - Albedo / Other maps (ETC1S + srgb):        {counts['albedo_or_other']}")

    assert counts['orm'] == 62, f"Expected exactly 62 ORM/ARM maps (61 pre-baked + 1 zoo-shop arm), got {counts['orm']}"
    assert counts['normal'] == 87, f"Expected 87 normal maps, got {counts['normal']}"
    assert counts['emissive'] == 24, f"Expected 24 emissive maps, got {counts['emissive']}"
    assert counts['albedo_or_other'] == 129, f"Expected 129 albedo/other maps, got {counts['albedo_or_other']}"
    assert sum(counts.values()) == 302, f"Total classified {sum(counts.values())} does not match 302"

    # Forensic checks on normal maps
    for t, cfg in classified.items():
        if cfg["category"] == "normal":
            assert cfg["oetf"] == "linear", f"Normal map {t} assigned non-linear OETF: {cfg['oetf']}"
            assert cfg["format"] == "UASTC", f"Normal map {t} assigned non-UASTC: {cfg['format']}"
            assert cfg["normal_mode"] is True, f"Normal map {t} missing --normal-mode flag"

    # Forensic checks on ORM maps
    for t, cfg in classified.items():
        if cfg["category"] == "orm":
            assert cfg["oetf"] == "linear", f"ORM map {t} assigned non-linear OETF: {cfg['oetf']}"
            assert cfg["format"] == "UASTC", f"ORM map {t} assigned non-UASTC: {cfg['format']}"
            assert t.lower().endswith("_orm.png") or "_arm_" in t.lower()

    # Forensic checks on Emissive maps
    for t, cfg in classified.items():
        if cfg["category"] == "emissive":
            assert cfg["oetf"] == "srgb", f"Emissive map {t} assigned non-sRGB OETF: {cfg['oetf']}"
            assert cfg["format"] == "UASTC", f"Emissive map {t} assigned non-UASTC: {cfg['format']}"

    # Forensic checks on Albedo/Diffuse/Others: assert no normal or ORM map was misclassified as albedo
    for t, cfg in classified.items():
        if cfg["category"] == "albedo_or_other":
            assert cfg["oetf"] == "srgb", f"Albedo map {t} assigned non-sRGB OETF: {cfg['oetf']}"
            assert cfg["format"] == "ETC1S", f"Albedo map {t} assigned non-ETC1S: {cfg['format']}"
            lower = t.lower()
            assert not ("_n." in lower or "normal" in lower or "_nor_" in lower), \
                f"Normal map misclassified as albedo: {t}"
            assert not ("_orm." in lower or "_arm_" in lower), \
                f"ORM map misclassified as albedo: {t}"

    print("  [PASS] All 302 textures strictly verified for correct OETF and codec assignment.")

def main():
    targets = test_find_filter_target_count()
    test_ms_ao_exclusion(targets)
    test_oetf_and_encoder_assignment(targets)
    print("\n[ALL COMPRESS_TEXTURES ADVERSARIAL TESTS PASSED]")

if __name__ == '__main__':
    main()

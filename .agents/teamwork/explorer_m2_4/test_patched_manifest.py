#!/usr/bin/env python3
"""
test_patched_manifest.py: Validates the proposed fix against tests/test_challenger_manifest.py
using non-invasive monkey-patching in memory, preserving source code immutability.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))

import tools.generate_texture_manifest as manifest_mod
import tests.test_challenger_manifest as challenger_mod

# Define the proposed fix for parse_ktx2_header
original_parse = manifest_mod.parse_ktx2_header

def fixed_parse_ktx2_header(file_path):
    with open(file_path, 'rb') as f:
        header_bytes = f.read(manifest_mod.HEADER_SIZE)
        if len(header_bytes) < manifest_mod.HEADER_SIZE:
            return None
        (magic, vk_format, type_size, width, height, depth,
         layer_count, face_count, level_count, super_scheme,
         dfd_offset, dfd_len, kvd_offset, kvd_len,
         sgd_offset, sgd_len) = manifest_mod.struct.unpack(manifest_mod.HEADER_STRUCT, header_bytes)
        
        if magic != manifest_mod.KTX2_MAGIC:
            return None

        # Format detection: supercompression 1 = ETC1S (BasisLZ), 2 = UASTC (Zstandard)
        format_name = "UASTC" if super_scheme == 2 else "ETC1S"

        # DFD OETF transfer function (transferFunction is at byte 14 of KTX2 DFD chunk)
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

        return {
            'width': width,
            'height': height,
            'mipmaps': level_count,
            'format': format_name,
            'oetf': oetf_name,
            'super_scheme': super_scheme
        }

def run_validation():
    print("=== 1. Running original parse_ktx2_header against challenger test ===")
    manifest_mod.parse_ktx2_header = original_parse
    challenger_mod.parse_ktx2_header = original_parse
    challenger_mod.test_ktx2_header_parsing()

    print("\n" + "=" * 70 + "\n")
    print("=== 2. Running FIXED parse_ktx2_header (byte 14) against challenger test ===")
    manifest_mod.parse_ktx2_header = fixed_parse_ktx2_header
    challenger_mod.parse_ktx2_header = fixed_parse_ktx2_header
    challenger_mod.test_ktx2_header_parsing()

    # Also run strict assertions
    with challenger_mod.tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        
        # Test Linear KTX2
        lin_f = tmp_path / "lin.ktx2"
        lin_f.write_bytes(challenger_mod.create_synthetic_ktx2(super_scheme=2, dfd_transfer_fn=1, dfd_version=2))
        res_lin = fixed_parse_ktx2_header(lin_f)
        assert res_lin['oetf'] == 'linear', f"Expected 'linear', got {res_lin['oetf']}"
        print("  [STRICT ASSERTION PASS] Linear KTX2 returned oetf='linear'")

        # Test sRGB KTX2
        srgb_f = tmp_path / "srgb.ktx2"
        srgb_f.write_bytes(challenger_mod.create_synthetic_ktx2(super_scheme=1, dfd_transfer_fn=2, dfd_version=2))
        res_srgb = fixed_parse_ktx2_header(srgb_f)
        assert res_srgb['oetf'] == 'sRGB', f"Expected 'sRGB', got {res_srgb['oetf']}"
        print("  [STRICT ASSERTION PASS] sRGB KTX2 returned oetf='sRGB'")

        # Test Truncated DFD (< 16 bytes)
        short_dfd_f = tmp_path / "short_dfd.ktx2"
        # Create KTX2 with dfd_len = 12
        raw = challenger_mod.create_synthetic_ktx2(super_scheme=2, dfd_transfer_fn=1, dfd_version=2)
        # Patch dfd_len in header to 12
        raw_short = bytearray(raw[:manifest_mod.HEADER_SIZE + 12])
        manifest_mod.struct.pack_into('<I', raw_short, 12 + 10 * 4, 12)  # dfd_len at offset 52
        short_dfd_f.write_bytes(raw_short)
        res_short = fixed_parse_ktx2_header(short_dfd_f)
        assert res_short['oetf'] == 'sRGB', f"Truncated DFD should safely fall back to default 'sRGB', got {res_short['oetf']}"
        print("  [STRICT ASSERTION PASS] Truncated DFD (<16 bytes) safely fell back to default 'sRGB' without crashing")

    print("\n[ALL VALIDATION CHECKS PASSED]")

if __name__ == '__main__':
    run_validation()

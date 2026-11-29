#!/usr/bin/env python3
"""
Adversarial Verification Suite for tools/generate_texture_manifest.py
Challenger 2 — Milestone 2 Phase 2
"""

import os
import sys
import struct
import tempfile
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

def create_synthetic_ktx2(width=512, height=256, mips=9, super_scheme=2, dfd_transfer_fn=1, dfd_version=2, magic=KTX2_MAGIC):
    """Generates synthetic KTX2 binary data with Khronos DFD specification compliant structure."""
    dfd_len = 24
    dfd = bytearray(dfd_len)
    struct.pack_into('<I', dfd, 0, dfd_len)  # totalSize (4 bytes)
    struct.pack_into('<H', dfd, 4, 0)        # vendorId (2 bytes)
    struct.pack_into('<H', dfd, 6, 0)        # descriptorType (2 bytes)
    struct.pack_into('<H', dfd, 8, dfd_version) # versionNumber (2 bytes, offset 8..9)
    struct.pack_into('<H', dfd, 10, 20)      # descriptorBlockSize (2 bytes, offset 10..11)
    dfd[12] = 0                              # colorModel (offset 12)
    dfd[13] = 1                              # colorPrimaries (offset 13)
    dfd[14] = dfd_transfer_fn                # transferFunction (offset 14: 1=linear, 2=sRGB)
    dfd[15] = 0                              # flags (offset 15)

    dfd_offset = HEADER_SIZE
    hdr = struct.pack(HEADER_STRUCT,
        magic,
        0,                                   # vkFormat (0 for basis universal)
        1,                                   # typeSize
        width,
        height,
        0,                                   # pixelDepth
        0,                                   # layerCount
        1,                                   # faceCount
        mips,                                # levelCount
        super_scheme,                        # supercompressionScheme (1=ETC1S, 2=UASTC)
        dfd_offset,
        len(dfd),
        0, 0,                                # kvd
        0, 0                                 # sgd
    )
    return hdr + dfd

def test_ktx2_header_parsing():
    print("=== Test 3.1: KTX2 Header Parsing Unit Test & DFD Forensic Audit ===")
    
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)

        # 1. Test Valid UASTC Header
        uastc_file = tmp_path / "test_uastc.ktx2"
        uastc_file.write_bytes(create_synthetic_ktx2(width=1024, height=512, mips=11, super_scheme=2, dfd_transfer_fn=1))
        res = parse_ktx2_header(uastc_file)
        assert res is not None, "Failed to parse valid UASTC KTX2 header"
        assert res['width'] == 1024, f"Expected width 1024, got {res['width']}"
        assert res['height'] == 512, f"Expected height 512, got {res['height']}"
        assert res['mipmaps'] == 11, f"Expected 11 mipmaps, got {res['mipmaps']}"
        assert res['format'] == 'UASTC', f"Expected format UASTC, got {res['format']}"
        assert res['super_scheme'] == 2
        print("  [PASS] Valid UASTC header parsed dimensions, mipmaps, and scheme accurately.")

        # 2. Test Valid ETC1S Header
        etc1s_file = tmp_path / "test_etc1s.ktx2"
        etc1s_file.write_bytes(create_synthetic_ktx2(width=256, height=256, mips=9, super_scheme=1, dfd_transfer_fn=2))
        res_etc = parse_ktx2_header(etc1s_file)
        assert res_etc is not None
        assert res_etc['width'] == 256
        assert res_etc['height'] == 256
        assert res_etc['mipmaps'] == 9
        assert res_etc['format'] == 'ETC1S'
        assert res_etc['super_scheme'] == 1
        print("  [PASS] Valid ETC1S header parsed dimensions, mipmaps, and scheme accurately.")

        # 3. Test Corrupted Magic Header
        corrupt_magic = tmp_path / "corrupt_magic.ktx2"
        corrupt_magic.write_bytes(create_synthetic_ktx2(magic=b'BAD_MAGIC_12'))
        assert parse_ktx2_header(corrupt_magic) is None, "Corrupted magic should return None!"
        print("  [PASS] Corrupted magic header safely rejected.")

        # 4. Test Truncated File (< HEADER_SIZE)
        trunc_file = tmp_path / "trunc.ktx2"
        trunc_file.write_bytes(b'\xabKTX 20\xbb\r\n\x1a\n\x00\x00')
        assert parse_ktx2_header(trunc_file) is None, "Truncated header should return None!"
        print("  [PASS] Truncated header (< 80 bytes) safely rejected.")

        # 5. Adversarial Audit of DFD Transfer Function Offset (VULNERABILITY REPRODUCTION & VERIFICATION)
        print("\n  -- Auditing DFD Transfer Function Parsing (tools/generate_texture_manifest.py:43) --")
        # In a genuine KTX2 file with DFD version 2 (dfd_version=2) and linear transferFunction (dfd_transfer_fn=1 at byte 14):
        linear_file = tmp_path / "linear_test.ktx2"
        linear_file.write_bytes(create_synthetic_ktx2(super_scheme=2, dfd_transfer_fn=1, dfd_version=2))
        parsed_linear = parse_ktx2_header(linear_file)
        assert parsed_linear is not None, "Failed to parse linear KTX2 header"
        assert parsed_linear['oetf'] == 'linear', f"Expected oetf='linear', got '{parsed_linear['oetf']}'"
        print(f"  [PASS] Linear KTX2 (dfd_transfer_fn=1, dfd_version=2) correctly parsed as: oetf='{parsed_linear['oetf']}'")

        # In a genuine KTX2 file with sRGB transferFunction (dfd_transfer_fn=2 at byte 14):
        srgb_file = tmp_path / "srgb_test.ktx2"
        srgb_file.write_bytes(create_synthetic_ktx2(super_scheme=2, dfd_transfer_fn=2, dfd_version=2))
        parsed_srgb = parse_ktx2_header(srgb_file)
        assert parsed_srgb is not None, "Failed to parse sRGB KTX2 header"
        assert parsed_srgb['oetf'] == 'sRGB', f"Expected oetf='sRGB', got '{parsed_srgb['oetf']}'"
        print(f"  [PASS] sRGB KTX2 (dfd_transfer_fn=2, dfd_version=2) correctly parsed as: oetf='{parsed_srgb['oetf']}'")

        # 6. Test Corrupted / Short DFD Blocks (dfd_len < 16) Graceful Fallback to 'sRGB'
        print("\n  -- Testing Corrupted / Short DFD Blocks (dfd_len < 16) Fallback --")
        short_lens = [0, 4, 8, 12, 14, 15]
        for slen in short_lens:
            short_f = tmp_path / f"short_{slen}.ktx2"
            hdr = struct.pack(HEADER_STRUCT,
                KTX2_MAGIC, 0, 1, 512, 512, 0, 0, 1, 9, 2,
                HEADER_SIZE if slen > 0 else 0, slen,
                0, 0, 0, 0
            )
            dfd_dummy = b"\x00" * slen
            short_f.write_bytes(hdr + dfd_dummy)
            res_short = parse_ktx2_header(short_f)
            assert res_short is not None, f"parse_ktx2_header crashed on dfd_len={slen}"
            assert res_short['oetf'] == 'sRGB', f"Expected fallback to 'sRGB' for dfd_len={slen}, got '{res_short['oetf']}'"
        print("  [PASS] Corrupted/short DFD blocks (<16 bytes) gracefully fall back to 'sRGB' without exceptions.")

def test_bidirectional_mapping_consistency():
    print("\n=== Test 3.2: Bidirectional Consistency of (source, ktx2) Mapping ===")
    
    # 1. Discover all 302 target textures
    cmd = """
    find textures chars/textures glb/zoo-shop/textures data \
      -type f \( -name "*.webp" -o -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" \) \
      ! -name "*_MS.*" ! -name "*MetallicSmoothness.*" \
      ! -name "*_AO.*" ! -name "*_Hair_AO.*" ! -name "*_Teeth_AO.*" \
      ! -path "*/ktx2/*" ! -path "*/.backup/*" ! -path "*/models_backup/*" ! -path "*/.*"
    """
    import subprocess
    rc, stdout, stderr = subprocess.run(cmd, cwd=ROOT, shell=True, capture_output=True, text=True).returncode, subprocess.run(cmd, cwd=ROOT, shell=True, capture_output=True, text=True).stdout, ""
    targets = [l.strip() for l in stdout.strip().split('\n') if l.strip()]
    assert len(targets) == 302, f"Expected 302 targets, got {len(targets)}"

    # 2. Emulate the mapping generated by tools/generate_texture_manifest.py
    pairs = {}
    reverse = {}

    for t in targets:
        p = Path(t)
        base_name = p.stem
        dir_name = p.parent
        ktx2_path = f"{dir_name}/ktx2/{base_name}.ktx2"

        # Test find_source_texture resolution
        resolved_source = find_source_texture(ktx2_path)
        assert resolved_source is not None, f"find_source_texture failed to resolve source for {ktx2_path}"
        assert Path(resolved_source).resolve() == (ROOT / t).resolve(), \
            f"find_source_texture returned wrong source: expected {t}, got {resolved_source}"

        pairs[t] = ktx2_path
        reverse[ktx2_path] = t

    # 3. Assert Bidirectional Injective and Surjective bijection
    print(f"  Constructed pairs: {len(pairs)}, reverse: {len(reverse)}")
    assert len(pairs) == 302, f"Expected 302 pairs, got {len(pairs)}"
    assert len(reverse) == 302, f"Expected 302 reverse entries, got {len(reverse)}"

    for src, ktx2 in pairs.items():
        assert ktx2 in reverse, f"KTX2 {ktx2} missing from reverse map"
        assert reverse[ktx2] == src, f"Bidirectional mismatch! pairs[{src}]={ktx2}, but reverse[{ktx2}]={reverse[ktx2]}"

    for ktx2, src in reverse.items():
        assert src in pairs, f"Source {src} missing from pairs map"
        assert pairs[src] == ktx2, f"Bidirectional mismatch! reverse[{ktx2}]={src}, but pairs[{src}]={pairs[src]}"

    print("  [PASS] Bidirectional 1-to-1 bijection verified across all 302 texture pairs (reverse[ktx2] == source).")

def main():
    test_ktx2_header_parsing()
    test_bidirectional_mapping_consistency()
    print("\n[ALL MANIFEST ADVERSARIAL TESTS COMPLETED]")

if __name__ == '__main__':
    main()

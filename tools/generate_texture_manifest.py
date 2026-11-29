#!/usr/bin/env python3
"""
tools/generate_texture_manifest.py: Generates data/textures_ktx2.json manifest
mapping all source textures to their KTX2 compressed counterparts with bidirectional
mappings, binary header validation, dimensions, and compression statistics.
"""

import os
import sys
import json
import struct
import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KTX2_MAGIC = b'\xabKTX 20\xbb\r\n\x1a\n'
HEADER_STRUCT = '<12s13I2Q'
HEADER_SIZE = struct.calcsize(HEADER_STRUCT)

def parse_ktx2_header(file_path):
    with open(file_path, 'rb') as f:
        header_bytes = f.read(HEADER_SIZE)
        if len(header_bytes) < HEADER_SIZE:
            return None
        (magic, vk_format, type_size, width, height, depth,
         layer_count, face_count, level_count, super_scheme,
         dfd_offset, dfd_len, kvd_offset, kvd_len,
         sgd_offset, sgd_len) = struct.unpack(HEADER_STRUCT, header_bytes)
        
        if magic != KTX2_MAGIC:
            return None

        # Format detection: supercompression 1 = ETC1S (BasisLZ), 2 = UASTC (Zstandard)
        format_name = "UASTC" if super_scheme == 2 else "ETC1S"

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

        return {
            'width': width,
            'height': height,
            'mipmaps': level_count,
            'format': format_name,
            'oetf': oetf_name,
            'super_scheme': super_scheme
        }

def find_source_texture(ktx2_rel_path):
    p = Path(ktx2_rel_path)
    base_name = p.stem  # without .ktx2
    if p.parent.name == 'ktx2':
        parent = p.parent.parent
    else:
        parent = p.parent
    
    # Candidate extensions (prefer .webp, then .png, .jpg, .jpeg)
    extensions = ['.webp', '.png', '.jpg', '.jpeg']
    
    for ext in extensions:
        cand = parent / f"{base_name}{ext}"
        if cand.exists():
            return str(cand)
    return None

def main():
    os.chdir(ROOT)
    ktx2_files = []
    
    # Discover all .ktx2 files under textures/, chars/textures/, glb/zoo-shop/textures/
    search_dirs = [ROOT / 'textures', ROOT / 'chars/textures', ROOT / 'glb/zoo-shop/textures']
    for sdir in search_dirs:
        if sdir.exists():
            for f in sdir.glob('**/*.ktx2'):
                if '.backup' not in str(f) and 'models_backup' not in str(f) and '.tmp' not in str(f):
                    ktx2_files.append(f)

    ktx2_files.sort()
    print(f"Found {len(ktx2_files)} KTX2 files.")

    pairs = {}
    reverse = {}
    files_list = []
    textures_meta = {}

    total_source_bytes = 0
    total_ktx2_bytes = 0
    total_uncompressed_vram = 0
    total_compressed_vram = 0
    uastc_count = 0
    etc1s_count = 0

    for kf in ktx2_files:
        rel_ktx2 = str(kf.relative_to(ROOT))
        files_list.append(rel_ktx2)
        ktx2_sz = kf.stat().st_size
        total_ktx2_bytes += ktx2_sz

        src_rel = find_source_texture(rel_ktx2)
        src_sz = 0
        if src_rel and os.path.exists(src_rel):
            src_sz = os.path.getsize(src_rel)
            total_source_bytes += src_sz
            pairs[src_rel] = rel_ktx2
            reverse[rel_ktx2] = src_rel

        header_info = parse_ktx2_header(kf)
        if header_info:
            fmt = header_info['format']
            oetf = header_info['oetf']
            w = header_info['width']
            h = header_info['height']
            mips = header_info['mipmaps']
        else:
            fmt = "UNKNOWN"
            oetf = "sRGB"
            w = 0
            h = 0
            mips = 0

        if fmt == "UASTC":
            uastc_count += 1
            # UASTC decompresses to BC7/ASTC 4x4 (1 byte / pixel)
            comp_bpp = 1.0
        elif fmt == "ETC1S":
            etc1s_count += 1
            # ETC1S transcode to ETC1/BC1 (0.5 byte / pixel)
            comp_bpp = 0.5
        else:
            comp_bpp = 1.0

        # Uncompressed RGBA8 with mipmaps: w * h * 4 * (4/3)
        texels_with_mips = w * h * (4.0 / 3.0)
        uncompressed_vram = int(texels_with_mips * 4)
        compressed_vram = int(texels_with_mips * comp_bpp)

        total_uncompressed_vram += uncompressed_vram
        total_compressed_vram += compressed_vram

        ratio_str = f"{src_sz / ktx2_sz:.2f}x" if ktx2_sz > 0 and src_sz > 0 else "N/A"

        textures_meta[rel_ktx2] = {
            'source': src_rel,
            'format': fmt,
            'oetf': oetf,
            'width': w,
            'height': h,
            'sourceBytes': src_sz,
            'ktx2Bytes': ktx2_sz,
            'ratio': ratio_str,
            'mipmaps': mips,
            'uncompressedVramBytes': uncompressed_vram,
            'compressedVramBytes': compressed_vram
        }

    agg_ratio = f"{total_source_bytes / total_ktx2_bytes:.2f}x" if total_ktx2_bytes > 0 else "N/A"
    vram_savings_bytes = total_uncompressed_vram - total_compressed_vram
    vram_ratio = f"{total_uncompressed_vram / total_compressed_vram:.2f}x" if total_compressed_vram > 0 else "N/A"

    manifest = {
        'schemaVersion': '1.0',
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'summary': {
            'totalTextures': len(ktx2_files),
            'uastcCount': uastc_count,
            'etc1sCount': etc1s_count,
            'totalSourceBytes': total_source_bytes,
            'totalKtx2Bytes': total_ktx2_bytes,
            'aggregateCompressionRatio': agg_ratio,
            'uncompressedVramMB': round(total_uncompressed_vram / (1024 * 1024), 2),
            'compressedVramMB': round(total_compressed_vram / (1024 * 1024), 2),
            'vramSavedMB': round(vram_savings_bytes / (1024 * 1024), 2),
            'vramCompressionRatio': vram_ratio
        },
        'pairs': pairs,
        'reverse': reverse,
        'files': files_list,
        'textures': textures_meta
    }

    out_path = Path('data/textures_ktx2.json')
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, 'w') as f:
        json.dump(manifest, f, indent=2)

    print(f"[OK] Manifest generated: {out_path} ({len(ktx2_files)} textures, UASTC: {uastc_count}, ETC1S: {etc1s_count})")
    print(f"     Disk size: {total_source_bytes/(1024*1024):.1f} MB -> {total_ktx2_bytes/(1024*1024):.1f} MB ({agg_ratio})")
    print(f"     GPU VRAM:  {total_uncompressed_vram/(1024*1024):.1f} MB -> {total_compressed_vram/(1024*1024):.1f} MB (Saved: {vram_savings_bytes/(1024*1024):.1f} MB, {vram_ratio})")

if __name__ == '__main__':
    main()

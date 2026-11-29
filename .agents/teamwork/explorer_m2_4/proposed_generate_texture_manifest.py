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
        # Or vk_format
        format_name = "UASTC" if super_scheme == 2 else "ETC1S"

        # DFD OETF transfer function (byte 14 in KTX2 DFD chunk)
        # Khronos DFD layout at dfd_offset:
        #   Bytes 0..3: totalSize (uint32)
        #   Bytes 4..5: vendorId (uint16)
        #   Bytes 6..7: descriptorType (uint16)
        #   Bytes 8..9: versionNumber (uint16: 2 for DFD 1.3/2.0)
        #   Bytes 10..11: descriptorBlockSize (uint16)
        #   Byte 12: colorModel (uint8)
        #   Byte 13: colorPrimaries (uint8)
        #   Byte 14: transferFunction (uint8: 1=linear, 2=sRGB)
        #   Byte 15: flags (uint8)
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
    # ktx2_rel_path looks like: textures/ktx2/foo.ktx2 or textures/cruise/ktx2/bar.ktx2
    p = Path(ktx2_rel_path)
    base_name = p.stem  # without .ktx2
    parent = p.parent.parent  # remove 'ktx2'
    
    # Candidate extensions
    extensions = ['.png', '.webp', '.jpg', '.jpeg']
    
    # Special case: If base_name ends with _ORM, source might be _ORM.png
    for ext in extensions:
        cand = parent / f"{base_name}{ext}"
        if cand.exists():
            return str(cand)
    return None

def main():
    os.chdir(ROOT)
    ktx2_files = []
    
    # Discover all .ktx2 files under textures/, chars/textures/, glb/zoo-shop/textures/, data/
    search_dirs = [Path('textures'), Path('chars/textures'), Path('glb/zoo-shop/textures'), Path('data')]
    for sdir in search_dirs:
        if sdir.exists():
            for f in sdir.glob('**/ktx2/*.ktx2'):
                if '.backup' not in str(f) and 'models_backup' not in str(f):
                    ktx2_files.append(f)

    ktx2_files.sort()
    print(f"Found {len(ktx2_files)} KTX2 files.")

    pairs = {}
    reverse = {}
    files_list = []
    textures_meta = {}

    total_source_bytes = 0
    total_ktx2_bytes = 0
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
        elif fmt == "ETC1S":
            etc1s_count += 1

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
            'mipmaps': mips
        }

    agg_ratio = f"{total_source_bytes / total_ktx2_bytes:.2f}x" if total_ktx2_bytes > 0 else "N/A"

    manifest = {
        'schemaVersion': '1.0',
        'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'summary': {
            'totalTextures': len(ktx2_files),
            'uastcCount': uastc_count,
            'etc1sCount': etc1s_count,
            'totalSourceBytes': total_source_bytes,
            'totalKtx2Bytes': total_ktx2_bytes,
            'aggregateCompressionRatio': agg_ratio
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

if __name__ == '__main__':
    main()

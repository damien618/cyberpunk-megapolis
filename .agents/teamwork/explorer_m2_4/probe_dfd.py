#!/usr/bin/env python3
"""
probe_dfd.py: Empirical forensic audit and probe script for KTX2 Data Format Descriptor (DFD).
Analyzes struct packing, byte offsets (offset 10 vs offset 14), and validates OETF detection.
"""

import sys
import struct
from pathlib import Path

# KTX2 Magic: 12 bytes
KTX2_MAGIC = b'\xabKTX 20\xbb\r\n\x1a\n'

# KTX2 Header Struct: 80 bytes
# magic (12s), vkFormat (I), typeSize (I), pixelWidth (I), pixelHeight (I), pixelDepth (I),
# layerCount (I), faceCount (I), levelCount (I), supercompressionScheme (I),
# dfdByteOffset (I), dfdByteLength (I), kvdByteOffset (I), kvdByteLength (I),
# sgdByteOffset (Q), sgdByteLength (Q)
HEADER_STRUCT = '<12s13I2Q'
HEADER_SIZE = struct.calcsize(HEADER_STRUCT)

# Khronos DFD Constants (from khr_df.h)
KHR_DF_VENDORID_KHRONOS = 0
KHR_DF_KHR_DESCRIPTORTYPE_BASICFORMAT = 0
KHR_DF_VERSIONNUMBER_1_3 = 2  # DFD version 1.3 / 2.0
KHR_DF_MODEL_RGBSDA = 1
KHR_DF_MODEL_ETC1S = 163
KHR_DF_MODEL_UASTC = 166
KHR_DF_PRIMARIES_BT709 = 1
KHR_DF_TRANSFER_LINEAR = 1
KHR_DF_TRANSFER_SRGB = 2

def build_ktx2_binary(
    width=1024,
    height=1024,
    mips=11,
    super_scheme=2,  # 2 = UASTC, 1 = ETC1S
    transfer_fn=KHR_DF_TRANSFER_LINEAR,
    color_model=KHR_DF_MODEL_UASTC,
    dfd_version=KHR_DF_VERSIONNUMBER_1_3
):
    """
    Constructs a spec-compliant KTX2 binary file including:
    1. 80-byte header
    2. DFD chunk (with 4-byte dfdTotalSize prefix followed by Basic Descriptor Block)
    """
    # Basic Descriptor Block (BDB) layout:
    # 24 bytes header + 1 sample (16 bytes) = 40 bytes (or 24 bytes without sample)
    bdb_header_size = 24
    sample_size = 16
    bdb_size = bdb_header_size + sample_size # 40 bytes
    dfd_total_size = 4 + bdb_size             # 44 bytes

    dfd = bytearray(dfd_total_size)
    
    # Prefix: dfdTotalSize (uint32)
    struct.pack_into('<I', dfd, 0, dfd_total_size)
    
    # Word 0: vendorId (uint16) + descriptorType (uint16)
    struct.pack_into('<H', dfd, 4, KHR_DF_VENDORID_KHRONOS)
    struct.pack_into('<H', dfd, 6, KHR_DF_KHR_DESCRIPTORTYPE_BASICFORMAT)
    
    # Word 1: versionNumber (uint16) + descriptorBlockSize (uint16)
    struct.pack_into('<H', dfd, 8, dfd_version)
    struct.pack_into('<H', dfd, 10, bdb_size)
    
    # Word 2: colorModel (uint8) + colorPrimaries (uint8) + transferFunction (uint8) + flags (uint8)
    dfd[12] = color_model
    dfd[13] = KHR_DF_PRIMARIES_BT709
    dfd[14] = transfer_fn
    dfd[15] = 0  # flags
    
    # Word 3: texelBlockDimension0..3
    dfd[16] = 3  # 4x4 texels (encoded as d-1 = 3)
    dfd[17] = 3
    dfd[18] = 0
    dfd[19] = 0
    
    # Word 4-5: bytesPlane0..7
    for i in range(8):
        dfd[20 + i] = 0
        
    # Word 6-9: Sample 0 (16 bytes)
    # bitOffset(uint16), bitLength(uint8), channelType(uint8), samplePosition[4](uint8*4), lower(uint32), upper(uint32)
    struct.pack_into('<H', dfd, 28, 0)
    dfd[30] = 127
    dfd[31] = 0  # channelType
    
    dfd_offset = HEADER_SIZE
    dfd_len = len(dfd)
    
    header = struct.pack(
        HEADER_STRUCT,
        KTX2_MAGIC,
        0,                 # vkFormat (0 for basis)
        1,                 # typeSize
        width,
        height,
        0,                 # pixelDepth
        0,                 # layerCount
        1,                 # faceCount
        mips,              # levelCount
        super_scheme,      # supercompressionScheme
        dfd_offset,
        dfd_len,
        0, 0,              # kvdOffset, kvdLength
        0, 0               # sgdOffset, sgdLength
    )
    
    return header + dfd

def dissect_dfd_bytes(dfd_bytes):
    print("=" * 70)
    print("HEX DUMP OF DFD CHUNK (from dfd_offset):")
    for i in range(0, len(dfd_bytes), 16):
        chunk = dfd_bytes[i:i+16]
        hex_str = ' '.join(f'{b:02x}' for b in chunk)
        ascii_str = ''.join(chr(b) if 32 <= b < 127 else '.' for b in chunk)
        print(f"  [{i:02d}..{min(i+15, len(dfd_bytes)-1):02d}]  {hex_str:<48}  |{ascii_str}|")
    print("=" * 70)

    print("\nFIELD-BY-FIELD DISSECTION:")
    dfd_total_size = struct.unpack_from('<I', dfd_bytes, 0)[0]
    vendor_id = struct.unpack_from('<H', dfd_bytes, 4)[0]
    desc_type = struct.unpack_from('<H', dfd_bytes, 6)[0]
    version = struct.unpack_from('<H', dfd_bytes, 8)[0]
    block_size = struct.unpack_from('<H', dfd_bytes, 10)[0]
    color_model = dfd_bytes[12]
    primaries = dfd_bytes[13]
    transfer_fn = dfd_bytes[14]
    flags = dfd_bytes[15]
    
    print(f"  Bytes  0..3  [uint32] totalSize           = {dfd_total_size}")
    print(f"  Bytes  4..5  [uint16] vendorId            = {vendor_id} (KHR_DF_VENDORID_KHRONOS={KHR_DF_VENDORID_KHRONOS})")
    print(f"  Bytes  6..7  [uint16] descriptorType      = {desc_type} (BASICFORMAT={KHR_DF_KHR_DESCRIPTORTYPE_BASICFORMAT})")
    print(f"  Bytes  8..9  [uint16] versionNumber       = {version} (DFD 1.3/2.0={KHR_DF_VERSIONNUMBER_1_3})")
    print(f"  Bytes 10..11 [uint16] descriptorBlockSize = {block_size}")
    print(f"  Byte  12     [uint8]  colorModel          = {color_model}")
    print(f"  Byte  13     [uint8]  colorPrimaries      = {primaries}")
    print(f"  Byte  14     [uint8]  transferFunction    = {transfer_fn} (1=linear, 2=sRGB)")
    print(f"  Byte  15     [uint8]  flags               = {flags}")

    print("\nCOMPARISON OF OFFSETS:")
    print(f"  - dfd_bytes[8]  (current code): value = {dfd_bytes[8]} (reads low byte of versionNumber={version}) -> always evaluates to {dfd_bytes[8] == 2}")
    print(f"  - dfd_bytes[10] (BDB-only offset): value = {dfd_bytes[10]} (reads low byte of descriptorBlockSize={block_size})")
    print(f"  - dfd_bytes[14] (KTX2 DFD chunk offset): value = {dfd_bytes[14]} (CORRECT transferFunction!)")

def main():
    print("=== PROBING LINEAR NORMAL MAP (toktx --assign-oetf linear) ===")
    linear_ktx2 = build_ktx2_binary(transfer_fn=KHR_DF_TRANSFER_LINEAR, color_model=KHR_DF_MODEL_UASTC)
    dfd_linear = linear_ktx2[HEADER_SIZE:]
    dissect_dfd_bytes(dfd_linear)

    print("\n" + "#" * 70 + "\n")
    print("=== PROBING sRGB ALBEDO MAP (toktx --assign-oetf srgb) ===")
    srgb_ktx2 = build_ktx2_binary(transfer_fn=KHR_DF_TRANSFER_SRGB, color_model=KHR_DF_MODEL_ETC1S, super_scheme=1)
    dfd_srgb = srgb_ktx2[HEADER_SIZE:]
    dissect_dfd_bytes(dfd_srgb)

if __name__ == '__main__':
    main()

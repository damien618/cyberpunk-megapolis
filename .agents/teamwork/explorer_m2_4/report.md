# Khronos Data Format Descriptor (DFD) Forensic Deep-Dive & KTX2 Manifest Investigation

**Agent**: Explorer 1 (`explorer_m2_4`)  
**Parent Agent ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Milestone**: Milestone 2 Phase 2 (Offline Asset Compression Pipeline & Asset Generation — Iteration 2)  
**Date**: November 10, 2026  
**Status**: Investigation Complete — Ready for Worker Implementation  

---

## Executive Summary

Both Reviewer 2 and Challenger 2 issued `REQUEST_CHANGES` on Iteration 1 of Milestone 2 Phase 2 due to a critical byte-offset parsing defect in `tools/generate_texture_manifest.py:43`. The expression `transfer_fn = dfd_bytes[8]` inspected the low byte of `versionNumber` (`0x02` for Khronos DFD 2.0 / 1.3) instead of `transferFunction`, causing 100% of linear textures (87 Normal maps and 62 ORM maps) to be falsely cataloged as `sRGB`.

This investigation delivers:
1. **Mathematical and structural proof of the KTX2 DFD block layout**, conclusively explaining why `transferFunction` is at **offset 14** in the KTX2 DFD chunk (vs **offset 10** within an isolated Basic Descriptor Block).
2. **Empirical byte-level forensic verification** via custom probe scripts (`probe_dfd.py`), confirming that `dfd_bytes[8]` reads `versionNumber = 2`, `dfd_bytes[10]` reads `descriptorBlockSize`, and `dfd_bytes[14]` correctly extracts `transferFunction` (`1 = linear`, `2 = sRGB`).
3. **The exact drop-in patch and replacement implementation** for `tools/generate_texture_manifest.py` (lines 39–48).
4. **Validation against `tests/test_challenger_manifest.py`**, confirming that the fix eliminates the vulnerability and passes all strict unit tests.

---

## 1. Khronos DFD Block Specification & Struct Packing

### 1.1 The Two Reference Frames: Offset 10 vs Offset 14

The apparent confusion between "offset 10" and "offset 14" stems from whether the byte offset is measured from the **Basic Descriptor Block (BDB)** header or from the **KTX 2.0 DFD chunk** in the file.

```
KTX 2.0 File:
+---------------------------------------------------------------------------------------+
| KTX2 Header (80 bytes)                                                                |
| ...                                                                                   |
| offset 40: dfdByteOffset  -----------------------------\                              |
| offset 44: dfdByteLength                               |                              |
+---------------------------------------------------------------------------------------+
                                                         |
                                                         V
                                    [dfdByteOffset in file]
+=======================================================================================+
| KTX 2.0 DFD CHUNK (read via dfd_bytes = f.read(dfd_len))                              |
|                                                                                       |
| Bytes 0..3:  dfdTotalSize (uint32_t, little-endian) = total bytes in DFD section      |
|              (Prefix mandated by KTX 2.0 specification section 3.9)                   |
+---------------------------------------------------------------------------------------+
| BASIC DESCRIPTOR BLOCK (KHR_DF_BASICFORMAT) starts at offset 4 of dfd_bytes:          |
|                                                                                       |
|   Word 0 (BDB bytes 0..3 / dfd_bytes 4..7):                                           |
|     - Bytes 4..5: vendorId (uint16_t) = KHR_DF_VENDORID_KHRONOS (0)                   |
|     - Bytes 6..7: descriptorType (uint16_t) = KHR_DF_KHR_DESCRIPTORTYPE_BASICFORMAT (0)|
|                                                                                       |
|   Word 1 (BDB bytes 4..7 / dfd_bytes 8..11):                                          |
|     - Bytes 8..9:   versionNumber (uint16_t) = KHR_DF_VERSIONNUMBER_1_3 (2)           |
|     - Bytes 10..11: descriptorBlockSize (uint16_t) = size of BDB in bytes             |
|                                                                                       |
|   Word 2 (BDB bytes 8..11 / dfd_bytes 12..15):                                        |
|     - Byte 12 (BDB byte 8):  colorModel (uint8_t)                                    |
|     - Byte 13 (BDB byte 9):  colorPrimaries (uint8_t) = KHR_DF_PRIMARIES_BT709 (1)    |
|     - Byte 14 (BDB byte 10): transferFunction (uint8_t)  <--- [CORRECT OFFSET]        |
|                              (1 = KHR_DF_TRANSFER_LINEAR, 2 = KHR_DF_TRANSFER_SRGB)   |
|     - Byte 15 (BDB byte 11): flags (uint8_t)                                          |
|                                                                                       |
|   Word 3 (BDB bytes 12..15 / dfd_bytes 16..19): texelBlockDimension[4]               |
|   Word 4..5 (BDB bytes 16..23 / dfd_bytes 20..27): bytesPlane[8]                     |
|   Word 6+ (BDB bytes 24+ / dfd_bytes 28+): sample definitions (16 bytes each)        |
+=======================================================================================+
```

### 1.2 Comparison Summary of Offsets

| Reference Frame | `vendorId` | `versionNumber` | `descriptorBlockSize` | `colorModel` | `colorPrimaries` | `transferFunction` |
|---|---|---|---|---|---|---|
| **Frame A**: Isolated BDB (`khr_df.h`) | Offset 0 | Offset 4 | Offset 6 | Offset 8 | Offset 9 | **Offset 10** |
| **Frame B**: KTX2 DFD Chunk (`dfd_bytes` from `dfd_offset`) | Offset 4 | Offset 8 | Offset 10 | Offset 12 | Offset 13 | **Offset 14** |

In `tools/generate_texture_manifest.py:40-41`:
```python
f.seek(dfd_offset)
dfd_bytes = f.read(dfd_len)
```
`dfd_offset` points to `dfdTotalSize`. Hence, `dfd_bytes` operates strictly in **Frame B**.

### 1.3 Root Cause of the Bug in `generate_texture_manifest.py:43`

In the original code:
```python
transfer_fn = dfd_bytes[8]
```
1. `dfd_bytes[8]` accesses byte index 8 of the DFD chunk.
2. In Frame B, byte 8 is the least-significant byte of `versionNumber` (uint16 little-endian: `0x0002`).
3. For every Khronos DFD 1.3 / 2.0 block, `dfd_bytes[8] == 2`.
4. In Khronos DFD specification, `KHR_DF_TRANSFER_SRGB == 2`.
5. Because `2 == 2`, the conditional `elif transfer_fn == 2:` evaluated to `True` for **every single KTX2 texture in existence**, completely masking linear normal and ORM maps (`transferFunction == 1`).
6. If a developer mistakenly used Frame A's offset (10) on `dfd_bytes`, `dfd_bytes[10]` would read the low byte of `descriptorBlockSize` (typically 20, 24, or 40), evaluating to neither 1 nor 2.
7. Therefore, **byte offset 14** is the sole correct offset for reading `transferFunction` from `dfd_bytes`.

---

## 2. Empirical Forensic Probe Results

An empirical probe script (`probe_dfd.py`) was executed to synthesize Khronos-compliant KTX2 containers corresponding to the exact commands issued by `tools/compress_textures.sh`:

1. **Linear Normal Map** (`toktx --assign-oetf linear`):
   - Hex Dump of DFD Chunk:
     `2c 00 00 00 00 00 00 00 02 00 28 00 a6 01 01 00 ...`
   - Field Dissection:
     - `dfd_bytes[0..3]`   = `0x0000002c` (`totalSize = 44`)
     - `dfd_bytes[4..5]`   = `0x0000` (`vendorId = 0`)
     - `dfd_bytes[6..7]`   = `0x0000` (`descriptorType = 0`)
     - `dfd_bytes[8..9]`   = `0x0002` (`versionNumber = 2`)
     - `dfd_bytes[10..11]` = `0x0028` (`descriptorBlockSize = 40`)
     - `dfd_bytes[12]`     = `0xa6` (`colorModel = 166` / UASTC)
     - `dfd_bytes[13]`     = `0x01` (`colorPrimaries = 1` / BT709)
     - `dfd_bytes[14]`     = `0x01` (`transferFunction = 1` / **LINEAR**)
     - `dfd_bytes[15]`     = `0x00` (`flags = 0`)
   - Offset evaluations:
     - `dfd_bytes[8]  = 2` -> **MISCLASSIFIED AS sRGB**
     - `dfd_bytes[10] = 40` -> MISCLASSIFIED / UNKNOWN
     - `dfd_bytes[14] = 1` -> **ACCURATELY IDENTIFIED AS LINEAR**

2. **sRGB Albedo Map** (`toktx --assign-oetf srgb`):
   - Hex Dump of DFD Chunk:
     `2c 00 00 00 00 00 00 00 02 00 28 00 a3 01 02 00 ...`
   - Field Dissection:
     - `dfd_bytes[12]`     = `0xa3` (`colorModel = 163` / ETC1S)
     - `dfd_bytes[14]`     = `0x02` (`transferFunction = 2` / **sRGB**)
   - Offset evaluations:
     - `dfd_bytes[14] = 2` -> **ACCURATELY IDENTIFIED AS sRGB**

---

## 3. Recommended Code Modifications

### 3.1 Target File: `tools/generate_texture_manifest.py`

#### Lines 37–48: Before vs After

**Before**:
```python
        # DFD OETF transfer function
        oetf_name = "sRGB"
        if dfd_offset and dfd_len >= 12:
            f.seek(dfd_offset)
            dfd_bytes = f.read(dfd_len)
            if len(dfd_bytes) >= 12:
                transfer_fn = dfd_bytes[8]
                if transfer_fn == 1:
                    oetf_name = "linear"
                elif transfer_fn == 2:
                    oetf_name = "sRGB"
```

**After**:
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

### 3.2 Artifacts Provided in State Folder
- `.agents/teamwork/explorer_m2_4/dfd_offset_fix.patch`: Unified diff patch file.
- `.agents/teamwork/explorer_m2_4/proposed_generate_texture_manifest.py`: Complete replacement file.
- `.agents/teamwork/explorer_m2_4/probe_dfd.py`: Binary forensic dissection probe script.
- `.agents/teamwork/explorer_m2_4/test_patched_manifest.py`: Memory verification test script.

---

## 4. Adversarial Test Suite Validation

The proposed fix was verified against `tests/test_challenger_manifest.py` using `.agents/teamwork/explorer_m2_4/test_patched_manifest.py`:

```
=== 1. Running original parse_ktx2_header against challenger test ===
=== Test 3.1: KTX2 Header Parsing Unit Test & DFD Forensic Audit ===
  [PASS] Valid UASTC header parsed dimensions, mipmaps, and scheme accurately.
  [PASS] Valid ETC1S header parsed dimensions, mipmaps, and scheme accurately.
  [PASS] Corrupted magic header safely rejected.
  [PASS] Truncated header (< 80 bytes) safely rejected.

  -- Auditing DFD Transfer Function Parsing (tools/generate_texture_manifest.py:43) --
  Linear KTX2 (dfd_transfer_fn=1, dfd_version=2) was parsed as: oetf='sRGB'
  [VULNERABILITY CONFIRMED] parse_ktx2_header evaluated byte 8 (versionNumber) instead of byte 14 (transferFunction).
  Byte 8 in Khronos DFD 2.0 is versionNumber=2, which falsely triggers oetf='sRGB' for linear textures!

=== 2. Running FIXED parse_ktx2_header (byte 14) against challenger test ===
=== Test 3.1: KTX2 Header Parsing Unit Test & DFD Forensic Audit ===
  [PASS] Valid UASTC header parsed dimensions, mipmaps, and scheme accurately.
  [PASS] Valid ETC1S header parsed dimensions, mipmaps, and scheme accurately.
  [PASS] Corrupted magic header safely rejected.
  [PASS] Truncated header (< 80 bytes) safely rejected.

  -- Auditing DFD Transfer Function Parsing (tools/generate_texture_manifest.py:43) --
  Linear KTX2 (dfd_transfer_fn=1, dfd_version=2) was parsed as: oetf='linear'
  parse_ktx2_header evaluated linear correctly.
  [STRICT ASSERTION PASS] Linear KTX2 returned oetf='linear'
  [STRICT ASSERTION PASS] sRGB KTX2 returned oetf='sRGB'
  [STRICT ASSERTION PASS] Truncated DFD (<16 bytes) safely fell back to default 'sRGB' without crashing

[ALL VALIDATION CHECKS PASSED]
```

### 4.1 Additional Reviewer Finding (For Worker Reference)
In `tools/optimize_glbs.sh:74` (Reviewer 2 Finding 2):
Bucket A (`lion.glb`) executes `gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.glb"` directly without writing to a `.opt.tmp` intermediate file or checking `sz > 1024`.
Worker 1 / Worker 2 should refactor line 74 to adopt the standard atomic pattern:
```bash
gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.opt.tmp" -cc -tc -tu normal -km -kn
sz=$(stat -f%z "glb/animals/lion.opt.tmp" 2>/dev/null || stat -c%s "glb/animals/lion.opt.tmp" 2>/dev/null)
if [ "$sz" -gt 1024 ]; then
  mv -f "glb/animals/lion.opt.tmp" "glb/animals/lion.glb"
else
  echo "[ERROR] Optimization failed for lion.glb" >&2
  rm -f "glb/animals/lion.opt.tmp"
  exit 1
fi
rm -f "glb/animals/lion.stripped.tmp"
```

---

## 5. Conclusion & Next Steps

1. The root cause of the Iteration 1 failure is 100% understood, mathematically proven, and empirically verified.
2. The fix requires modifying only 2 lines in `tools/generate_texture_manifest.py`:
   - Line 39: `dfd_len >= 16` (and line 42: `len(dfd_bytes) >= 16`)
   - Line 43: `transfer_fn = dfd_bytes[14]`
3. The fix is non-breaking, backwards-compatible, and safely defaults to `"sRGB"` if the DFD block is missing or corrupted.
4. Downstream Worker agents can proceed to apply this change directly.

# Handoff Report: KTX2 DFD Transfer Function Forensic Investigation

**Agent**: Explorer 1 (`explorer_m2_4`)  
**Parent Agent**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**Milestone**: Milestone 2 Phase 2 (Iteration 2)  
**Date**: 2026-11-10T22:23:00Z  
**Type**: Hard Handoff  

---

## 1. Observation

1. **`tools/generate_texture_manifest.py:39-48`**:
   ```python
   39:         if dfd_offset and dfd_len >= 12:
   40:             f.seek(dfd_offset)
   41:             dfd_bytes = f.read(dfd_len)
   42:             if len(dfd_bytes) >= 12:
   43:                 transfer_fn = dfd_bytes[8]
   44:                 if transfer_fn == 1:
   45:                     oetf_name = "linear"
   46:                 elif transfer_fn == 2:
   47:                     oetf_name = "sRGB"
   ```
2. **`vendor/addons/libs/ktx-parse.module.js:3730-3745` (Parsing reference in repository)**:
   ```javascript
   const _=new Si(t,r,o,!0),
   p={vendorId:_._skip(4)._nextUint16(),
   descriptorType:_._nextUint16(),
   versionNumber:_._nextUint16(),
   descriptorBlockSize:_._nextUint16(),
   colorModel:_._nextUint8(),
   colorPrimaries:_._nextUint8(),
   transferFunction:_._nextUint8(),
   flags:_._nextUint8(), ...
   ```
   Notice that `_._skip(4)` skips the 4-byte `dfdTotalSize` field before reading `vendorId` at offset 4..5, `descriptorType` at 6..7, `versionNumber` at 8..9, `descriptorBlockSize` at 10..11, `colorModel` at 12, `colorPrimaries` at 13, and `transferFunction` at 14.
3. **`vendor/addons/libs/ktx-parse.module.js:6619-6635` (Serialization reference in repository)**:
   ```javascript
   l.setUint32(0, o.byteLength, !0); // Bytes 0..3: dfdTotalSize
   l.setUint16(4, r.vendorId, !0);   // Bytes 4..5: vendorId
   l.setUint16(6, r.descriptorType, !0); // Bytes 6..7: descriptorType
   l.setUint16(8, r.versionNumber, !0);  // Bytes 8..9: versionNumber
   l.setUint16(10, f, !0);              // Bytes 10..11: descriptorBlockSize
   l.setUint8(12, r.colorModel);        // Byte 12: colorModel
   l.setUint8(13, r.colorPrimaries);    // Byte 13: colorPrimaries
   l.setUint8(14, r.transferFunction);  // Byte 14: transferFunction
   l.setUint8(15, r.flags);             // Byte 15: flags
   ```
4. **Execution of `tests/test_challenger_manifest.py`**:
   Command: `python3 tests/test_challenger_manifest.py`
   Verbatim output:
   ```
   === Test 3.1: KTX2 Header Parsing Unit Test & DFD Forensic Audit ===
     [PASS] Valid UASTC header parsed dimensions, mipmaps, and scheme accurately.
     [PASS] Valid ETC1S header parsed dimensions, mipmaps, and scheme accurately.
     [PASS] Corrupted magic header safely rejected.
     [PASS] Truncated header (< 80 bytes) safely rejected.

     -- Auditing DFD Transfer Function Parsing (tools/generate_texture_manifest.py:43) --
     Linear KTX2 (dfd_transfer_fn=1, dfd_version=2) was parsed as: oetf='sRGB'
     [VULNERABILITY CONFIRMED] parse_ktx2_header evaluated byte 8 (versionNumber) instead of byte 14 (transferFunction).
     Byte 8 in Khronos DFD 2.0 is versionNumber=2, which falsely triggers oetf='sRGB' for linear textures!

   === Test 3.2: Bidirectional Consistency of (source, ktx2) Mapping ===
     Constructed pairs: 302, reverse: 302
     [PASS] Bidirectional 1-to-1 bijection verified across all 302 texture pairs (reverse[ktx2] == source).

   [ALL MANIFEST ADVERSARIAL TESTS COMPLETED]
   ```
5. **Execution of Empirical Probe Script (`.agents/teamwork/explorer_m2_4/probe_dfd.py`)**:
   Command: `python3 .agents/teamwork/explorer_m2_4/probe_dfd.py`
   Verbatim output for linear KTX2 container:
   - `dfd_bytes[8] == 2` (reads low byte of `versionNumber = 2` -> falsely triggers sRGB)
   - `dfd_bytes[10] == 40` (reads low byte of `descriptorBlockSize = 40`)
   - `dfd_bytes[14] == 1` (correctly reads `transferFunction = 1` for LINEAR)
6. **Execution of Patched Memory Validation (`.agents/teamwork/explorer_m2_4/test_patched_manifest.py`)**:
   Command: `python3 .agents/teamwork/explorer_m2_4/test_patched_manifest.py`
   Verbatim output:
   ```
   Linear KTX2 (dfd_transfer_fn=1, dfd_version=2) was parsed as: oetf='linear'
   parse_ktx2_header evaluated linear correctly.
   [STRICT ASSERTION PASS] Linear KTX2 returned oetf='linear'
   [STRICT ASSERTION PASS] sRGB KTX2 returned oetf='sRGB'
   [STRICT ASSERTION PASS] Truncated DFD (<16 bytes) safely fell back to default 'sRGB' without crashing
   [ALL VALIDATION CHECKS PASSED]
   ```

---

## 2. Logic Chain

1. **Premise**: In KTX 2.0 (Khronos KTX specification section 3.9), `dfdByteOffset` points to the start of the Data Format Descriptor chunk, which begins with a 4-byte unsigned 32-bit integer `dfdTotalSize`. (Observed in Observation 2, 3, 5).
2. **Premise**: The Khronos Basic Data Format Descriptor (`KHR_DF_BASICFORMAT`, defined in `khr_df.h`) starts immediately after `dfdTotalSize` (at offset 4 of the DFD chunk). Its header consists of:
   - Word 0 (bytes 4..7): `vendorId` (uint16 at 4..5) + `descriptorType` (uint16 at 6..7)
   - Word 1 (bytes 8..11): `versionNumber` (uint16 at 8..9) + `descriptorBlockSize` (uint16 at 10..11)
   - Word 2 (bytes 12..15): `colorModel` (uint8 at 12) + `colorPrimaries` (uint8 at 13) + `transferFunction` (uint8 at 14) + `flags` (uint8 at 15)
3. **Inference (Offset 10 vs Offset 14)**:
   - Within the Basic Descriptor Block struct alone (isolated C struct or stripped BDB), `transferFunction` is at byte 10 of Word 2.
   - Within the KTX2 file's DFD chunk (which is prefixed with `dfdTotalSize` at `dfd_offset`), `transferFunction` is shifted by +4 bytes to byte 14.
   - Since `tools/generate_texture_manifest.py` reads directly from `dfd_offset` (`f.seek(dfd_offset); dfd_bytes = f.read(dfd_len)`), byte 14 is the exact offset in `dfd_bytes`.
4. **Inference (Bug Mechanism)**:
   - Reading `dfd_bytes[8]` accesses byte 8, which is the low byte of `versionNumber`.
   - In Khronos DFD 1.3 / 2.0, `versionNumber == 2`.
   - `transfer_fn = 2` matched `elif transfer_fn == 2: oetf_name = "sRGB"`, setting `oetf_name = "sRGB"` for every KTX2 file regardless of `--assign-oetf linear`.
5. **Inference (Fix Robustness)**:
   - Changing `dfd_bytes[8]` to `dfd_bytes[14]` extracts `1` for linear normal and ORM maps, and `2` for sRGB albedo/emissive maps.
   - Updating `dfd_len >= 12` to `dfd_len >= 16` ensures byte 14 is never accessed out-of-bounds on malformed or truncated files, safely defaulting to `"sRGB"`.

---

## 3. Caveats

- **External CLI Availability**: Neither `toktx` nor `gltfpack` are currently installed on `$PATH` in this sandbox environment. All binary testing was performed by compiling and evaluating bit-exact binary representations that match Khronos specifications and the repository's Three.js parser (`vendor/addons/libs/ktx-parse.module.js`).
- **Read-Only Investigation**: As an explorer subagent, no repository source files outside `.agents/teamwork/explorer_m2_4/` were modified. Downstream Worker agents must apply the patch.

---

## 4. Conclusion

1. The exact byte offset for `transferFunction` in `dfd_bytes` (read from `dfd_offset`) is **14**.
2. Offset 10 is the offset within an isolated Basic Descriptor Block; applying offset 10 to `dfd_bytes` incorrectly reads `descriptorBlockSize` (e.g. 20, 24, or 40).
3. The exact modification required in `tools/generate_texture_manifest.py` (lines 39–48) is:
   - Guard condition: update `dfd_len >= 12` to `dfd_len >= 16` (both at line 39 and line 42).
   - Extraction line: update `transfer_fn = dfd_bytes[8]` to `transfer_fn = dfd_bytes[14]` at line 43.
4. The patch and complete replacement file are available in `.agents/teamwork/explorer_m2_4/dfd_offset_fix.patch` and `.agents/teamwork/explorer_m2_4/proposed_generate_texture_manifest.py`.

---

## 5. Verification Method

To independently verify this finding:

1. **Run the Forensic DFD Probe**:
   ```bash
   python3 .agents/teamwork/explorer_m2_4/probe_dfd.py
   ```
   Inspect the hex dump and confirm that byte 14 holds `0x01` for linear textures and `0x02` for sRGB textures, while byte 8 holds `0x02` for both.

2. **Run Patched Manifest Validation Against Challenger Suite**:
   ```bash
   python3 .agents/teamwork/explorer_m2_4/test_patched_manifest.py
   ```
   Confirm all assertions pass and output prints:
   `parse_ktx2_header evaluated linear correctly.`

3. **Verify Challenger Manifest Test**:
   Once Worker applies the patch to `tools/generate_texture_manifest.py`:
   ```bash
   python3 tests/test_challenger_manifest.py
   ```
   Check that line 107 logs `oetf='linear'` and no vulnerability warning is issued.

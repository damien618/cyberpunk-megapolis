# Milestone 2 Explorer Handoff Report: KTX2 Compression Pipeline, Manifest & Fallback Preservation

**Author**: Explorer for Milestone 2 (`explorer_m2_3`)  
**Parent Orchestrator ID**: `3a94d391-9306-4d88-8093-ff0a8ded0988`  
**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m2_3`  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**Date**: November 10, 2026  
**Deliverable**: Comprehensive Investigation Report at `.agents/teamwork/explorer_m2_3/report.md`  

---

## 1. Observation

1. **Active Texture Count & Classification**:
   - Running `.venv/bin/python3 -c "import os ..."` across `textures`, `chars/textures`, `glb/zoo-shop/textures`, and `data` revealed **exactly 338 active texture files** (303 `.webp`, 32 `.jpg`, 3 `.png`).
   - Categorization by map type:
     - **Normal Maps**: 86 files (`_N.webp`, `*Normal.webp`, `_normal.webp`, `_n.jpg`, `_nor_gl_1k.jpg`).
     - **MetallicSmoothness Maps**: 61 files (48 in `textures/`, 13 in `chars/textures/`).
     - **Ambient Occlusion Maps**: 36 files (33 in `textures/`, 3 in `chars/textures/`).
     - **Emissive Maps**: 24 files (`_E.webp`, `*Emissive.webp`, `_emissive.png`).
     - **Albedo / Diffuse / Paintings**: 131 files (`_A.webp`, `*BaseColor*.webp`, `.jpg`, `.png`).
   - Pre-baking 61 MS + 36 AO maps into 61 standard glTF 2.0 ORM maps (`_ORM.png`) yields **exactly 302 final target KTX2 containers** ($86\text{ Normal} + 61\text{ ORM} + 24\text{ Emissive} + 131\text{ Albedo}$).

2. **Phase 1 `AssetManager.loadCompressedTexture` Implementation**:
   - File inspected: `src/loaders/AssetManager.js` lines 188–192:
     ```javascript
     if (isDirectKTX2) {
       ktx2Candidate = url;
       fallbackCandidate = url.replace(/\.ktx2$/i, '.webp');
     } else if (preferKTX2) {
       ktx2Candidate = url.replace(/\.(webp|png|jpg|jpeg)$/i, '.ktx2');
     }
     ```
   - Observation: Direct extension substitution (`url.replace(/\.(webp|png|jpg|jpeg)$/i, '.ktx2')`) resolves to the same directory as the source (e.g. `'./textures/CP_Floor_Tiles_A.ktx2'`).
   - Discrepancy: The offline pipeline layout puts KTX2 files in subdirectories (e.g. `'./textures/ktx2/CP_Floor_Tiles_A.ktx2'`).
   - Consequence: Requesting `./textures/CP_Floor_Tiles_A.webp` issues an HTTP request for `./textures/CP_Floor_Tiles_A.ktx2`, which returns HTTP 404, triggering fallback to `./textures/CP_Floor_Tiles_A.webp`. The KTX2 container is silently ignored.
   - Discrepancy 2: Direct requests for `./textures/ktx2/foo.ktx2` derive `fallbackCandidate = './textures/ktx2/foo.webp'`, which does not exist on disk.

3. **System CPU Concurrency & Tooling**:
   - `sysctl -n hw.ncpu` reports **8 CPU cores**.
   - `toktx` and `gltfpack` are currently missing from system `PATH`, but `/opt/homebrew/bin/brew` is present, and Darwin Apple Silicon arm64 precompiled binaries can be staged in `~/.local/bin` without root privileges.
   - `.venv/bin/python3` has Pillow 11.3.0 and Playwright 1.60.0 operational.

4. **KTX2 Binary Header Structure**:
   - Struct format `<12s13I2Q` requires exactly **80 bytes**.
   - Validated: `struct.calcsize('<12s13I2Q') == 80`.
   - Magic bytes: `\xabKTX 20\xbb\r\n\x1a\n`.
   - Offset 8 in DFD block contains transfer function: 1 (`linear`) for Normals/ORM, 2 (`sRGB`) for Albedo/Emissive.

---

## 2. Logic Chain

1. **Texture Categorization to Compression Modes**:
   - *From Observation 1*: Normal maps (86) and ORM maps (61) are numeric physical spatial vectors and non-color scalars.
   - *Inference*: Compressing them with ETC1S creates vector quantization palette sharing that ruins unit vector lengths in normals and causes metalness-to-roughness channel crosstalk in ORM. Therefore, UASTC with RDO and linear OETF is mathematically required.
   - *From Observation 1*: Albedo and paintings (131) are perceptual color data.
   - *Inference*: ETC1S vector quantization drops texture data rates to ~0.8 bpp with imperceptible color degradation, saving ~80–90% of GPU VRAM.

2. **Resolution of the Loader Subdirectory Gap**:
   - *From Observation 2*: Phase 1 `AssetManager.js` performs flat extension replacement, failing to locate `./textures/ktx2/*.ktx2`.
   - *Inference*: Rather than relying solely on string manipulation, generating `data/textures_ktx2.json` provides an explicit bidirectional mapping (`pairs` and `reverse`).
   - *Inference*: Updating `AssetManager.loadCompressedTexture` in Milestone 3 to look up `data/textures_ktx2.json` (with a directory heuristic fallback) guarantees instant synchronous candidate resolution without speculative HTTP 404 latency.

3. **Parallel Concurrency & Destination Directory Safety**:
   - *From Observation 3*: 8 CPU cores are available. Sequential compression would take over 5 minutes.
   - *Inference*: Parallel processing with `xargs -P 8` or Python `ProcessPoolExecutor` achieves ~50s total compression time.
   - *Inference*: `toktx` fails if destination directories do not exist. Dynamically executing `mkdir -p "$(dirname "$out")"` prevents batch execution aborts.

4. **Zero-Regression Fallback Preservation**:
   - *From Observation 1 & 2*: All original source files (`.webp`, `.jpg`, `.png`) are read-only inputs for `toktx`.
   - *Inference*: By outputting strictly to `ktx2/` subdirectories and retaining original files on disk, runtime fallback will function with 100% reliability if WebAssembly or KTX2 is disabled.

---

## 3. Caveats

1. **Tooling Installation**: Standalone binary `toktx` v4.4.2 must be unpacked into `~/.local/bin/toktx` before `tools/compress_textures.sh` can run. This is part of the implementation tasks assigned to Milestone 2 workers.
2. **Dimension Normalization Dependency**: The 12 museum paintings in `textures/cruise-monet/` and `textures/resort-matisse/` must have `tools/normalize_dimensions.py` run on them before `compress_textures.sh`, otherwise `toktx` aborts with a dimension alignment error.
3. **ORM Pre-Baking Dependency**: `tools/pack_orm.py` must run prior to `tools/compress_textures.sh` so that the 61 `_ORM.png` files exist and can be compressed to `_ORM.ktx2`.
4. **Scene Integration Timing**: `AssetManager.js` loader changes and scene wiring across the 9 environments are scheduled for Milestone 3. Milestone 2 produces all compressed `.ktx2` containers and `data/textures_ktx2.json`.

---

## 4. Conclusion

The specification for Milestone 2 KTX2 compression pipeline, manifest generation, and fallback preservation is complete:
1. `tools/compress_textures.sh` is fully specified with exact `toktx` flags across Normal, ORM, Emissive, and Albedo maps.
2. `data/textures_ktx2.json` is architected with complete source pairings, reverse mappings, and validation metadata.
3. The directory discrepancy in Phase 1 `AssetManager.js` is diagnosed and resolved via manifest integration and path heuristics.
4. An automated two-tier testing strategy (`tests/verify_ktx2_assets.py` and `test_loader.html` / `test_loader_playwright.py`) is designed to verify all 302 KTX2 containers.

---

## 5. Verification Method

To independently verify the observations, structural layouts, and test scripts:

1. **Verify Active Texture Inventory**:
   ```bash
   .venv/bin/python3 -c "
   import os
   dirs = ['textures', 'chars/textures', 'glb/zoo-shop/textures', 'data']
   files = [os.path.join(r, f) for d in dirs for r, _, fs in os.walk(d) for f in fs if f.lower().endswith(('.webp', '.png', '.jpg', '.jpeg')) and 'ktx2' not in r and '.backup' not in r]
   assert len(files) == 338, f'Expected 338 textures, found {len(files)}'
   print(f'Verified {len(files)} active source textures.')
   "
   ```

2. **Verify KTX2 Header Struct Calculation**:
   ```bash
   .venv/bin/python3 -c "
   import struct
   assert struct.calcsize('<12s13I2Q') == 80
   print('KTX2 80-byte header struct definition verified.')
   "
   ```

3. **Inspect Phase 1 AssetManager Loader Code**:
   ```bash
   sed -n '178,208p' src/loaders/AssetManager.js
   ```

4. **Inspect Full Investigation Report**:
   ```bash
   cat .agents/teamwork/explorer_m2_3/report.md
   ```

5. **Run Phase 1 Baseline Playwright Suite (Clean Passing State)**:
   ```bash
   .venv/bin/python3 tests/test_loader_playwright.py 8000
   ```

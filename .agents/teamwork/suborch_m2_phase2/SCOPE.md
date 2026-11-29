# Scope: Milestone 2 — Offline Asset Compression Pipeline & Asset Generation

## Architecture
Phase 2 implements the automated offline tooling and asset generation pipeline to transform Cyberpunk Megapolis from raw transmission formats (WebP, JPG, uncompressed GLB) decoding into 2.65 GB resident GPU VRAM down to GPU-native block-compressed containers (KTX2 Basis Universal and Meshopt-quantized GLB) occupying ~465 MB VRAM (82.9% reduction), while completely eliminating the 4.19M-iteration main-thread canvas swizzling loops that freeze scene startup.

```
+-------------------------------------------------------------------------+
|                  Offline Tooling & Verification Pipeline                |
+-------------------------------------------------------------------------+
       |
       +---> 1. Tooling Setup & Verification
       |      - gltfpack v1.3 in ~/.local/bin
       |      - toktx v4.4.2 (KTX-Software Darwin arm64) in ~/.local/bin
       |
       +---> 2. Multiple-of-4 Normalization (tools/normalize_dimensions.py)
       |      - Scan 338+ scene textures
       |      - Lanczos rescale 12 non-mult4 paintings (delta <= 2px, <0.17%)
       |      - Pad UI sprites if any to nearest multiple of 4
       |
       +---> 3. glTF 2.0 ORM Pre-Packing (tools/pack_orm.py)
       |      - Convert 61 MetallicSmoothness (_MS.webp) + 36 AO (_AO.webp)
       |      - Vectorised Pillow split/invert/merge -> _ORM.png
       |      - R=AO, G=255-Smoothness (Roughness), B=Metalness, A=255
       |
       +---> 4. Safe GLB Backup & Model Manifest
       |      - Backup all 56 project model files into models_backup/
       |      - Generate models_backup/checksums.sha256 manifest
       |
       +---> 5. Lion Animation Stripping & Peacock Decimation
       |      - tools/strip_glb_clips.py: Strip 143 unused clips from lion.glb
       |        (preserve Idle_00-IP, Idle_01-IP, WalkSlow-IP) -> 5.02 MB uncompressed
       |      - Decimate peacock.glb from 80k to ~12k triangles (gltfpack -si 0.15)
       |
       +---> 6. Batch GLB Optimization (tools/optimize_glbs.sh)
       |      - gltfpack -cc -tc -tu normal -km -kn across models with atomic buffering
       |
       +---> 7. KTX2 Batch Compression (tools/compress_textures.sh)
       |      - Normal maps: UASTC with RDO (--uastc_rdo_l 1.0 --zcmp 18 --assign-oetf linear --normal-mode)
       |      - ORM maps: UASTC (--zcmp 18 --assign-oetf linear)
       |      - Albedo / diffuse: ETC1S (--clevel 4 --qlevel 192 --assign-oetf srgb)
       |      - Emissive maps: UASTC (--assign-oetf srgb)
       |      - Generate data/textures_ktx2.json manifest with DFD offset 14 parsing
       |      - Preserve original source textures (.webp, .jpg, .png) for fallback
       |
       +---> 8. Verification & Gate Checks
              - test_loader_playwright.py (6/6 passing)
              - verify_phase2_assets.py (8/8 passing)
              - adversarial_challenge_m2.py (4/4 passing)
              - Full iteration review & forensic audit (CLEAN, 100% APPROVE)
```

## Feature Inventory
| # | Feature | Description | Milestone | Status |
|---|---------|-------------|-----------|--------|
| 7 | Multiple-of-4 Dimension Normalization | `tools/normalize_dimensions.py` scaling 12 non-mult4 paintings via Lanczos resampling (<0.17% delta) | M2 | DONE |
| 8 | Offline ORM Pre-Packing Tool | `tools/pack_orm.py` converting 61 MS + 36 AO maps into standard glTF 2.0 ORM maps | M2 | DONE |
| 9 | KTX2 Texture Batch Compression Pipeline | Setup `toktx`, run `tools/compress_textures.sh`, generate `data/textures_ktx2.json` | M2 | DONE |
| 10 | GLB Model Optimization & Clip Stripping | Safely backup 56 model files to `models_backup/`, strip `lion.glb` to 3 active clips, decimate `peacock.glb`, harden `tools/optimize_glbs.sh` | M2 | DONE |

## Code Layout & Ownership
- `tools/normalize_dimensions.py`: Dimension normalization script (DONE)
- `tools/pack_orm.py`: High-performance vectorised ORM baking script (DONE)
- `tools/strip_glb_clips.py`: GLB animation buffer pruning script (DONE)
- `tools/optimize_glbs.sh`: Batch GLB optimizer script using gltfpack with atomic replacement (DONE)
- `tools/compress_textures.sh`: Parallel KTX2 compression script using toktx (DONE)
- `tools/generate_texture_manifest.py`: KTX2 manifest generator with DFD byte 14 transferFunction parsing (DONE)
- `models_backup/`: Read-only SHA256-verified backup of all original 56 model files (DONE)
- `tests/verify_phase2_assets.py`: Comprehensive 8-check automated asset test suite (DONE)
- `tests/adversarial_challenge_m2.py`: Exhaustive adversarial stress test suite (DONE)

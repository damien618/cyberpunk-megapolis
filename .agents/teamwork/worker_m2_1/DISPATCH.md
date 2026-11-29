## 2026-11-10T21:45:17Z
You are the Worker for Milestone 2 (Phase 2: Offline Asset Compression Pipeline & Asset Generation).

Read the following mandatory documents before starting work:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m2_phase2/SCOPE.md
- Phase 2 Survey Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase2/survey_phase2_report.md
- Phase 1 Handoff Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/handoff.md
- Explorer 1 Report (Tooling, Normalization, ORM): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m2_1/report.md
- Explorer 2 Report (GLB Backup, Lion Pruning, Peacock Decimation, Batch GLB): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m2_2/report.md
- Explorer 3 Report (KTX2 Compression, Manifest Schema, Fallback Preservation): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m2_3/report.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your working directory is: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder is: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m2_1

Write Ownership:
You exclusively own and may create/modify:
- `tools/normalize_dimensions.py`
- `tools/pack_orm.py`
- `tools/strip_glb_clips.py`
- `tools/optimize_glbs.sh`
- `tools/compress_textures.sh`
- `models_backup/` and `models_backup/checksums.sha256`
- `data/textures_ktx2.json`
- `tests/verify_phase2_assets.py`
- Generated `.ktx2` texture files in `textures/**/ktx2/*.ktx2` and `chars/textures/ktx2/*.ktx2`
- Generated `_ORM.png` files in `textures/` and `chars/textures/`
- Optimized `.glb` models in `glb/` and `chars/glb/`
- Normalized textures in `textures/cruise-monet/` and `textures/resort-matisse/`

Detailed Step-by-Step Execution Plan:

1. Tooling Setup:
   - Stage `gltfpack v1.3` (meshoptimizer) and `toktx v4.4.2` (KTX-Software Darwin arm64) into `~/.local/bin` and `libktx.4.dylib` into `~/.local/lib/` as detailed in Explorer 1 Report and Survey Report §1.2.
   - Verify `gltfpack -v` and `toktx --version` execute cleanly and output expected versions.

2. Safe GLB Backup (`models_backup/`):
   - Safely copy all 55 3D model assets (54 GLBs + 1 glTF `tea_set_01.gltf` and `.bin`) into `models_backup/` preserving directory hierarchy.
   - Note critical collision avoidance: `chars/glb/man.glb` (15.55 MB player rig) and `glb/visitors/man.glb` (2.51 MB crowd template) MUST be preserved in distinct subdirectories: `models_backup/chars/glb/man.glb` and `models_backup/glb/visitors/man.glb`.
   - Generate `models_backup/checksums.sha256` recording SHA256 hashes of all 55 original assets.
   - Verify checksums using `shasum -a 256 -c checksums.sha256`.

3. Dimension Normalization (`tools/normalize_dimensions.py`):
   - Implement `tools/normalize_dimensions.py` using Pillow with Lanczos resampling for 3D environment textures and paintings, and canvas padding for UI sprites.
   - Crucial fix from Explorer 1: Use regex boundary matching `re.compile(r'(^|[/_\.-])(ui|hud|icon|sprite|font)([/_\.-]|$)', re.IGNORECASE)` to prevent `'cruise'` from falsely matching `'ui'`.
   - Run the script across all textures. Verify that all 12 non-multiple-of-4 museum paintings (`textures/cruise-monet/` and `textures/resort-matisse/`) are normalized with pixel delta <= 2px and aspect ratio delta < 0.17%.

4. Offline ORM Pre-Packing (`tools/pack_orm.py`):
   - Implement `tools/pack_orm.py` using vectorised Pillow primitives (`ms_img.split()`, `ImageChops.invert()`, `Image.merge()`).
   - Contract: Red=AO (or 255 fallback), Green=Roughness (255 - Smoothness from MS Alpha), Blue=Metalness (from MS Red), Alpha=255.
   - Handle dimensions: If AO map exists but dimensions differ from MS map, Lanczos resize AO map to match MS map.
   - Omit `optimize=True` to ensure high throughput (<8s batch execution).
   - Run the script across all 61 MS maps (48 environment + 13 character). Verify all 61 `_ORM.png` files are generated.

5. Lion Animation Pruning & Peacock Decimation:
   - Implement `tools/strip_glb_clips.py` using the refined algorithm from Explorer 2 Report §3:
     - Prunes unused accessors (from 37,149 to 715) and remaps all primitive, skin, and animation sampler indices.
     - Slices bufferViews and aligns to 4-byte boundaries.
     - Preserves the 3 active clips used in `fauna.js`: `Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP` (matching with or without `RigRoot|` prefix).
   - Execute pruning on `glb/animals/lion.glb` (shrinks from 28.05 MB to ~5.02 MB uncompressed).
   - Decimate `glb/animals/peacock.glb` using `gltfpack -i models_backup/glb/animals/peacock.glb -o glb/animals/peacock.glb -cc -tc -tu normal -km -kn -si 0.15` (reduces triangles from 80,545 to ~12,080 while preserving 49-bone Rigify skinning).

6. GLB Batch Optimization (`tools/optimize_glbs.sh`):
   - Implement `tools/optimize_glbs.sh` and run it across remaining models reading from `models_backup/`:
     - Skinned character rigs and animals: `gltfpack -cc -tc -tu normal -km -kn` (no polygon simplification).
     - Static props and buildings: `gltfpack -cc -tc -tu normal -km -kn -si 0.75`.
     - Compress `lion.glb` with `gltfpack -cc -tc -tu normal -km -kn` to achieve <1.5 MB final size.
   - Verify all optimized GLB files have valid glTF 2.0 headers, non-zero size, and load without error.

7. KTX2 Batch Compression Pipeline (`tools/compress_textures.sh`):
   - Implement `tools/compress_textures.sh` using `toktx`:
     - Normal maps: UASTC with RDO (`--t2 --encode uastc --uastc_rdo_l 1.0 --zcmp 18 --genmipmap --assign-oetf linear --normal-mode`).
     - ORM maps: UASTC (`--t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf linear`).
     - Albedo / diffuse: ETC1S (`--t2 --encode etc1s --clevel 4 --qlevel 192 --genmipmap --assign-oetf srgb`).
     - Emissive maps: UASTC (`--t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf srgb`).
   - Run parallel compression across all textures. Ensure `_MS.*`, `_AO.*`, and `*MetallicSmoothness.*` are excluded.
   - Destination directories: `textures/ktx2/`, `chars/textures/ktx2/`, `textures/nature/ktx2/`, `textures/cruise-monet/ktx2/`, `textures/resort-matisse/ktx2/`, etc.
   - Crucial constraint: All original source textures (`.webp`, `.jpg`, `.png`) MUST remain intact in their original locations for runtime fallback!

8. Manifest Generation (`data/textures_ktx2.json`):
   - Generate `data/textures_ktx2.json` listing all generated KTX2 textures with bidirectional mappings (`pairs` mapping source path -> ktx2 path, and `reverse` mapping ktx2 path -> source path) as architected in Explorer 3 Report §2.

9. Comprehensive Verification:
   - Create and run `tests/verify_phase2_assets.py` verifying:
     - 100% of the 338 textures satisfy multiple-of-4 dimensions.
     - Exactly 61 `_ORM.png` files generated with correct channel mathematics.
     - `models_backup/checksums.sha256` verifies 55 models.
     - `lion.glb` size is < 1.5 MB and contains exactly the 3 active clips.
     - `peacock.glb` triangle count is ~12k.
     - All GLBs load and pass header validation.
     - All 302 KTX2 containers have valid 80-byte headers with correct OETF.
     - `data/textures_ktx2.json` contains complete entries.
   - Run the Phase 1 test harness `.venv/bin/python3 tests/test_loader_playwright.py 8000` to ensure zero regressions.

Write your completion report to `.agents/teamwork/worker_m2_1/report.md` and deliver your handoff.

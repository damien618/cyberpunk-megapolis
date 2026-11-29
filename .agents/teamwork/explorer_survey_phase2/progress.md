# Progress — Phase 2 Technical Survey

Last visited: 2026-11-10T21:22:00Z

- [x] Initialized DISPATCH.md and BRIEFING.md
- [x] Read ORIGINAL_REQUEST.md and AUDIT_AND_MODERNIZATION_PLAN.md
- [x] 1. Environment & CLI Tooling Audit
  - Homebrew 7.0.10 present at /opt/homebrew/bin/brew
  - Python 3.9.6 in .venv with Pillow 11.3.0 and playwright 1.60.0
  - toktx from KTX-Software: precompiled macOS arm64 package available on GitHub releases (v4.4.2)
  - gltfpack from meshoptimizer: precompiled standalone macOS arm64 binary available on GitHub releases (v1.3)
- [x] 2. Full Texture Inventory Audit
  - 338 total active game textures (278 in textures/, 56 in chars/textures/, 3 in glb/zoo-shop/, 1 in data/)
  - Located 61 MetallicSmoothness maps: 48 in textures/ (CP_*_MS.webp) and 13 in chars/textures/
  - Located 36 AO maps: 33 in textures/ (CP_*_AO.webp) and 3 in chars/textures/
  - Mapped 5 runtime canvas swizzling locations (main.js:379, main.js:1102, main-AIRPORT.js:205, main-LA.js:618, main-ZOO.js:407)
  - Designed tools/pack_orm.py using Pillow vectorised ImageChops.invert and Image.merge (116ms per 1K map)
- [x] 3. Multiple-of-4 Dimension Audit
  - Scanned all 338 textures: exactly 12 fail multiple-of-4 (all Monet and Matisse museum paintings in cruise-monet/ and resort-matisse/)
  - Delta is <= 2 pixels (< 0.15% aspect change)
  - Designed tools/normalize_dimensions.py with Lanczos for 3D textures/paintings vs padding for 2D UI
- [x] 4. KTX2 Compression Strategy & Script Specification
  - Documented exact toktx flags for Normal (UASTC RDO), ORM (UASTC linear), Albedo/paintings (ETC1S srgb), Emissive (UASTC srgb)
  - Designed parallel tools/compress_textures.sh
- [x] 5. GLB Models Audit & Optimization
  - Inventoried 54 GLB models (135.05 MB total on disk, 1.58M triangles)
  - Deep-dive into lion.glb (28.05 MB): 146 clips -> 3 active clips (Idle_00-IP, Idle_01-IP, WalkSlow-IP)
  - Designed python clip-stripping tool bringing lion.glb down by 95%
  - Deep-dive into peacock.glb (7.42 MB, 80,545 triangles): feather mesh Circle.002_Bulu Hijau Luar_0 alone has 43,368 tris; gltfpack -si 0.15 brings it to ~12k tris
  - Specified tools/optimize_glbs.sh with safe flags (-cc -tc -km -kn) and .backup directory
- [x] 6. Compile survey_phase2_report.md
- [x] 7. Compile handoff.md and report to parent

## 2026-11-10T19:51:32Z
You are a read-only specification investigator (teamwork_spec_miner).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase2.
You MUST NOT modify any source code files. You are strictly read-only and analytical.

Read ORIGINAL_REQUEST.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md and AUDIT_AND_MODERNIZATION_PLAN.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md.

Your objective is to conduct a thorough technical survey for **Phase 2: Offline Asset Compression Pipeline**:
1. Environment & CLI Tooling Audit:
   - Check availability of Homebrew at `/opt/homebrew/bin/brew`.
   - Check if `toktx` (from `ktx-software`) is installed or available to install via brew.
   - Check if `gltfpack` (from `meshoptimizer`) is installed or available to install via brew or npm.
   - Check `.venv/bin/python3` packages (Pillow 11.3.0, playwright, etc.).
   - Verify commands and arguments to be used in scripts.
2. Full Texture Inventory Audit:
   - Enumerate all texture files across the project (in `textures/`, `assets/`, `scenes/`, etc.). Count total textures and their formats (.webp, .jpg, .png).
   - Locate all Unity-style MetallicSmoothness (`_MS.webp`, `_MS.png`) and Ambient Occlusion (`_AO.webp`, `_AO.png`) textures. Identify which scenes and models use them, and locate the runtime canvas swizzling code that currently processes them.
   - Design specification for `tools/pack_orm.py`: input paths, channel packing logic (Red = AO, Green = Roughness = 1.0 - Smoothness, Blue = Metallic), output filename convention (`_ORM.png`), performance with Pillow, batch execution across all found pairs.
3. Multiple-of-4 Dimension Audit:
   - Scan dimensions of all textures. Identify which textures have non-multiple-of-4 width or height (e.g. paintings such as Monet/Matisse $2560\times 1191$, $843\times 694$, or UI sprite sheets).
   - Design specification for `tools/normalize_dimensions.py`:
     - Distinguish 3D environment textures & paintings (rescale to nearest multiple of 4 via high-quality Lanczos resampling) vs 2D UI sprites/atlases (pad transparent canvas to next multiple of 4 preserving pixel coordinates).
4. KTX2 Compression Strategy:
   - Specify exact `toktx` commands for each texture category:
     - Normal maps: UASTC with RDO (`--uastc_rdo_l 1.0 --zcmp 18 --assign-oetf linear --normal-mode`).
     - ORM maps: UASTC (`--zcmp 18 --assign-oetf linear`).
     - Albedo / diffuse / paintings: ETC1S (`--clevel 4 --qlevel 192 --assign-oetf srgb`).
     - Emissive maps: UASTC (`--assign-oetf srgb`).
   - Specify `tools/compress_textures.sh` script structure (parallel processing, progress logging, fallback handling).
5. GLB Models Audit & Optimization:
   - Inventory all GLB models in the project (paths, file sizes, triangle counts, animation clips).
   - Specifically inspect `lion.glb` (path, current size ~28.7MB, clips inventory: locate the 146 clips and determine the 3 active clips to preserve, and script/tool to strip unused clips).
   - Specifically inspect `peacock.glb` (path, current triangle count ~80k, target decimation to ~12k triangles using gltfpack `-si 0.15`).
   - Specify `tools/optimize_glbs.sh` using `gltfpack` with safe flags (`-cc -tc -km -kn`), ensuring backup of original models (`.backup` or dedicated backup directory) before any replacement.

Document all findings with exact file paths, line numbers, command line recipes, and data tables in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase2/survey_phase2_report.md`
and produce your final handoff at:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase2/handoff.md`.
Communicate your completion back to parent when done.

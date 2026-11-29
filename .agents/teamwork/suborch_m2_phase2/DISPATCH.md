## 2026-11-10T21:32:42Z

You are the Sub-Orchestrator for Milestone 2 (Phase 2: Offline Asset Compression Pipeline & Asset Generation).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m2_phase2.
Your parent conversation ID is e65260b8-9ae8-4d06-9983-6a20ba029f96.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- Phase 2 Survey Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_phase2/survey_phase2_report.md
- Phase 1 Handoff Report: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/handoff.md
- Master Plan Reference: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md

Your scope (Milestone 2):
1. Tooling verification & setup:
   - Ensure `toktx` (KTX-Software 4.4.2) and `gltfpack` (meshoptimizer 1.3) are available in `~/.local/bin` (or `/opt/homebrew/bin/brew`).
2. Dimension normalization (`tools/normalize_dimensions.py`):
   - Scan all scene textures and normalize the 12 non-multiple-of-4 textures (`textures/cruise-monet/` and `textures/resort-matisse/`) to nearest multiples of 4 via high-order Lanczos interpolation (delta <= 2px, <0.17% geometric variation) to eliminate `toktx` aborts.
3. Offline ORM pre-packing (`tools/pack_orm.py`):
   - Convert all 61 MetallicSmoothness (`_MS.webp`) and 36 Ambient Occlusion (`_AO.webp`) maps into standardized glTF 2.0 ORM maps (`_ORM.png`), where R=AO, G=255-Smoothness, B=Metallic, A=255, using vectorised Pillow split/invert/merge.
4. Safe GLB backup:
   - Safely copy all 55 GLB models across the project into `models_backup/` with a SHA256 checksum manifest before optimizing or replacing any models.
5. Lion animation stripping & Peacock decimation:
   - Implement `tools/strip_glb_clips.py` and strip the 143 unused animation clips from `glb/animals/lion.glb`, preserving only the 3 active clips used in `fauna.js` (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`), shrinking `lion.glb` from 28.05 MB to <1.5 MB.
   - Decimate `glb/animals/peacock.glb` from 80k triangles to ~12k triangles using `gltfpack -si 0.15`.
6. GLB model batch optimization (`tools/optimize_glbs.sh`):
   - Run `gltfpack -cc -tc -km -kn` across all models.
7. KTX2 texture batch compression (`tools/compress_textures.sh`):
   - Run `toktx` to generate `.ktx2` containers:
     - Normal maps: UASTC with RDO (`--uastc_rdo_l 1.0 --zcmp 18 --assign-oetf linear --normal-mode`).
     - ORM maps: UASTC (`--zcmp 18 --assign-oetf linear`).
     - Albedo / diffuse / paintings: ETC1S (`--clevel 4 --qlevel 192 --assign-oetf srgb`).
     - Emissive maps: UASTC (`--assign-oetf srgb`).
   - Generate `data/textures_ktx2.json` manifest listing all generated KTX2 textures.
   - Note: Original source textures (`.webp`, `.jpg`, `.png`) MUST be kept intact alongside `.ktx2` for fallback.
8. Verification & Gate:
   - Test generated assets using `tests/test_loader_playwright.py` and dedicated python verification scripts.
   - Execute the Iteration Loop: Explorers -> Worker (with MANDATORY INTEGRITY WARNING) -> Reviewers (2) -> Challengers (2) -> Forensic Auditor (`teamwork_auditor`).
   - Enforce GATE_STATUS.md strictly (Auditor CLEAN is mandatory binary veto).
   - Deliver handoff report to parent when complete.

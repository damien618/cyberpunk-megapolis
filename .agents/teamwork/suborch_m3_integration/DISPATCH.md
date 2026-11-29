## 2026-11-10T22:42:43Z
You are the Sub-Orchestrator for Milestone 3 (Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m3_integration.
Your parent conversation ID is e65260b8-9ae8-4d06-9983-6a20ba029f96.

Mandatory reading before starting:
- ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
- PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
- Scene Integration Survey: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md
- Milestone 1 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m1_phase1/handoff.md
- Milestone 2 Handoff: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m2_phase2/handoff.md
- Master Plan Reference: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md

Your scope (Milestone 3):
Make Phase 1 & 2 improvements active across all existing scenes with original source texture fallbacks:
1. Wire `AssetManager.loadCompressedTexture(renderer, path, options)` or scene texture loader wrappers across all 9 environments (City Core + AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO) so they attempt loading `.ktx2` first while maintaining automatic fallback to original `.webp`/`.png`/`.jpg` textures.
2. Eliminate CPU canvas `getImageData` pixel-swizzle loops in:
   - `main.js:379` (packMetalRough)
   - `main-AIRPORT.js:200` (msPack)
   - `main-LA.js:618` (charPackMetalRough)
   - `main.js:1102` (charPackMetalRough)
   - `fauna.js:32` (enhanceLionAlbedo)
   by binding the pre-baked glTF 2.0 ORM maps directly via `AssetManager.applyORMMap(material, ormTex, options)` ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$), supporting Airport's authored metalness preservation (`roughnessOnly: true`).
3. Consolidate `GLTFLoader` across all scene modules (`main.js`, `crowd.js`, `fauna.js`, `player.js`, `cars.js`, `zooShopProducts.js`, `main-LA.js`) to use shared `AssetManager.getGLTFLoader(renderer)` pre-wired with DRACOLoader, KTX2Loader, and MeshoptDecoder.
4. Verify that scenes load the optimized GLB models (including `lion.glb` with 3 active clips, decimated `peacock.glb`, and Draco/Meshopt models) cleanly without regressions.
5. Execute the standard Iteration Loop:
   - Explorers (investigate exact diff locations in each scene)
   - Worker (with MANDATORY INTEGRITY WARNING)
   - Reviewers (2 independent reviewers)
   - Challengers (2 adversarial challengers)
   - Forensic Auditor (`teamwork_auditor` - mandatory binary veto)
6. Verify all 9 scenes via Playwright (`tests/verify_all_scenes.py --scenes all`) asserting zero console errors, zero 404s on required assets, active WebGL rendering, and zero regressions.
7. Deliver completion handoff report to parent when done.

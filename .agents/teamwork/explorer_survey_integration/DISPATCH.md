## 2026-11-10T19:51:47Z
From: e65260b8-9ae8-4d06-9983-6a20ba029f96
Priority: MESSAGE_PRIORITY_HIGH

You are a read-only exploration agent (teamwork_explorer).
Your working directory is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis.
Your assigned state folder is /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration.
You MUST NOT modify any source code files. You are strictly read-only and analytical.

Read ORIGINAL_REQUEST.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md and AUDIT_AND_MODERNIZATION_PLAN.md at /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md.

Pay special attention to the user requirement:
"Make the Phase 1 & 2 improvements active across all existing scenes immediately at the end of Phase 2 (do not restrict them only to test_loader.html):
- Keep original source textures (.webp / .jpg / .png) as fallback.
- Back up original .glb models safely before replacing them with optimized .glb models.
- Wire the scene texture / GLB loading paths across all 9 environments (City Core + AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO) to load the new .ktx2 compressed textures, pre-packed ORM maps (bypassing CPU getImageData loops), shared Draco/KTX2/Meshopt loaders, and optimized .glb assets, verifying that existing scenes load and run cleanly with zero regressions."

Your objective is to investigate the exact architecture and code locations across all 9 environments:
1. Scene Entrypoints & Structure:
   - City Core: `main.js`, `level7Apartment.js`, etc.
   - AIRPORT: `main-AIRPORT.js`, etc.
   - BEACH: `main-BEACH.js`, etc.
   - CRUISE: `main-CRUISE.js` and cruise submodules.
   - JUNGLE: `main-JUNGLE.js` and jungle submodules.
   - LA: `main-LA.js`, etc.
   - RESORT: `main-RESORT.js` and resort submodules.
   - SHINTO: `main-SHINTO.js` and kimono/shinto submodules.
   - ZOO: `main-ZOO.js` and zoo shop products.
2. Texture Loading & Runtime Swizzling Audit:
   - Where are textures loaded in each scene? Locate all `new THREE.TextureLoader()`, `loadTexture()`, or custom loading helpers.
   - Locate where canvas swizzling occurs (e.g. `getImageData`, channel recombining for MS and AO maps).
   - How can we provide a unified texture loader helper (e.g. `loadCompressedTexture(path, fallbackPath, ...)` or enhance `AssetManager`) that transparently attempts to load `.ktx2` first, checking if KTX2 is supported/available, and falls back to original `.webp` / `.jpg` / `.png` seamlessly?
   - How can the pre-packed ORM textures (`_ORM.png` / `_ORM.ktx2`) be hooked up so that scenes use the pre-packed texture directly, completely bypassing the CPU canvas swizzle loop?
3. GLTF / GLB Loading Audit:
   - Where is `GLTFLoader` instantiated in each scene? (Identify every `new GLTFLoader()` or `loadGLTF` call).
   - How can all scenes easily share the singleton `AssetManager` / `GLTFLoader` configured with Draco, KTX2, and Meshopt?
   - How to manage `.glb` replacement safely: ensuring `models_backup/` contains intact originals while active scene paths load the optimized models.
4. Regression Risk & Verification Plan:
   - What are the potential pitfalls in each scene (e.g. material colorSpace differences, roughness/metalness inversion if ORM channels are mismatched, UV wrapping repeat modes, animation mixer paths for skinned characters in Airport/Zoo)?
   - Formulate concrete verification tests (Playwright headless tests or manual console scripts) to launch each of the 9 scenes via `serve.py` (`http://localhost:8000/?map=...`) and verify zero errors, clean console, correct mesh rendering, and active KTX2/ORM decoding.

Document all findings with exact file paths, line numbers, code patterns, and an integration blueprint in:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md`
and produce your final handoff at:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/handoff.md`.
Communicate your completion back to parent when done.

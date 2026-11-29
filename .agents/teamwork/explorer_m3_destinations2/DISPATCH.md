## 2026-11-10T22:46:00Z
You are an Explorer for Milestone 3 (Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks).
Your assigned role is: Nature, Cultural & Residential Destinations Explorer.
Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_destinations2

MANDATORY READING before starting:
1. ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
2. PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
3. SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m3_integration/SCOPE.md
4. Scene Integration Survey: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_survey_integration/survey_integration_report.md
5. AssetManager implementation: src/loaders/AssetManager.js

SCOPE & INVESTIGATION FOCUS:
You are responsible for investigating the remaining 5 destination environments and associated modules:
- `main-JUNGLE.js` (and 17 jungle modules)
- `main-LA.js` (Villa & Media Lounge)
- `main-RESORT.js` (Polynesian Village & Matisse gallery, 28 modules)
- `main-SHINTO.js` (Japanese Shrine, turtle-hermit, kimono)
- `main-ZOO.js` (Zoo Aviary & Enclosures)
- `fauna.js` (Animals & wildlife)
- `zooShopProducts.js` (Gift shop merchandise)

Specifically investigate and document:
1. Texture loading across Jungle, LA, Resort, Shinto, Zoo:
   - Jungle: `main-JUNGLE.js:260` water normal, line ~332 `deckTex()`, line ~533 `charTexture()`.
   - LA: `main-LA.js:80-110` `tex()`, `ntex()`, line ~587 `charTexture()`.
   - Resort: `main-RESORT.js:61` `texture()`, `resortMaterials.js`, `resortGalleryMaterials.js` (Matisse paintings).
   - Shinto: `main-SHINTO.js:190-215` `tex()`, `ntex()`, line ~6040 `charTexture()`, `kimono.js:271` fabrics.
   - Zoo: `main-ZOO.js:91-120` `tex()`, `ntex()`, line ~381 `charTexture()`.
   - Propose exact wiring to `AssetManager.loadCompressedTexture` with KTX2 first and original source fallback.
2. CPU canvas swizzling loops:
   - `main-LA.js:618-644` (`charPackMetalRough`): trace callers, propose replacement via `AssetManager.applyORMMap`.
   - `fauna.js:32-61` (`enhanceLionAlbedo`): trace callers and propose clean handling (binding pre-baked or optimized lion diffuse map without CPU canvas manipulation).
3. GLTF/GLB loading consolidation:
   - `main-LA.js:2258`: `new GLTFLoader().loadAsync('./glb/animals/cat.glb')` -> replace with `AssetManager.getGLTFLoader(renderer)`.
   - `zooShopProducts.js:11`: `new GLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf')` -> replace with `AssetManager.getGLTFLoader(renderer)`.
   - `fauna.js:25`: `new DRACOLoader()` -> replace with `AssetManager.getGLTFLoader(renderer)`.
4. Pruned `lion.glb` and decimated `peacock.glb` compatibility:
   - In `fauna.js:82-85` and `fauna.js:259-264`, verify how `lion.glb` animation clips are looked up and played. Ensure the 3 pruned active clips (`RigRoot|Idle_00-IP`, `RigRoot|Idle_01-IP`, `RigRoot|WalkSlow-IP`) match the code expectations.
   - Verify `peacock.glb` mesh hierarchy and animations.

OUTPUT REQUIREMENTS:
- Produce a comprehensive, line-by-line diff proposal and technical analysis.
- Write your complete handoff report to `.agents/teamwork/explorer_m3_destinations2/handoff.md`.
- Maintain `progress.md` with liveness timestamps.
- When finished, send a message to the caller with a concise summary and path to your handoff report.
- Strictly READ-ONLY: Do NOT modify any codebase source files.

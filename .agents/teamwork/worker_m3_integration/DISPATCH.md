## 2026-11-10T22:59:30Z

You are the Worker for Milestone 3 (Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks).
Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/worker_m3_integration

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

MANDATORY READING before starting:
1. ORIGINAL_REQUEST.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
2. PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/PROJECT.md
3. SCOPE.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/suborch_m3_integration/SCOPE.md
4. Explorer 1 Handoff (Core): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_core/handoff.md
5. Explorer 2 Handoff (Transit & Maritime): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_destinations1/handoff.md
6. Explorer 3 Handoff (Nature, Cultural & Residential): /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m3_destinations2/handoff.md
7. AssetManager implementation: src/loaders/AssetManager.js

EXCLUSIVE WRITE OWNERSHIP:
You own modifications to the following files:
- `main.js`
- `main-AIRPORT.js`
- `main-BEACH.js`
- `main-CRUISE.js`
- `main-JUNGLE.js`
- `main-LA.js`
- `main-RESORT.js`
- `main-SHINTO.js`
- `main-ZOO.js`
- `cars.js`
- `player.js`
- `crowd.js`
- `fauna.js`
- `zooShopProducts.js`
- `cruiseMonetGallery.js`

TASK REQUIREMENTS:
Follow the detailed line-by-line diff proposals provided by the three Explorers:

1. **Shared Loader Initialization Across All 9 Scenes**:
   In each of the 9 scene files (`main.js`, `main-AIRPORT.js`, `main-BEACH.js`, `main-CRUISE.js`, `main-JUNGLE.js`, `main-LA.js`, `main-RESORT.js`, `main-SHINTO.js`, `main-ZOO.js`):
   - Import `AssetManager`: `import { AssetManager } from './src/loaders/AssetManager.js';`
   - Immediately after `renderer` is instantiated, initialize the loaders: `AssetManager.initAssetLoaders(renderer);`

2. **Fallback-Safe Texture Loading Across All 9 Scenes**:
   - Update scene texture loading functions (`texture`, `charTexture`, `tex`, `ntex`, `deckTex`, `loadShared`, `cruiseMonetGallery.js`) to probe `.ktx2` via `AssetManager.loadCompressedTexture` while returning an immediate `THREE.Texture` handle pointing to the original `.webp`/`.png`/`.jpg` source.
   - When `.ktx2` resolves and is a `CompressedTexture`, seamlessly update `t.image`, `t.mipmaps`, `t.format`, `t.minFilter`, `t.magFilter`, `t.generateMipmaps`, `t.isCompressedTexture = true`, and `t.needsUpdate = true`. If `.ktx2` is missing or fails, catch benignly and keep the source texture active.

3. **Eradicate CPU Canvas Swizzle Loops**:
   - `main.js:379` (`packMetalRough`): Delete CPU canvas loop. Bind pre-baked `_ORM.png`/`_ORM.ktx2` maps using `AssetManager.applyORMMap(m, ormTex)`.
   - `main.js:1102` (`charPackMetalRough`): Delete CPU canvas loop. Bind character `_ORM.png`/`_ORM.ktx2` maps using `AssetManager.applyORMMap(m, ormTex)`.
   - `main-AIRPORT.js:200` (`msPack`): Delete CPU canvas loop. Update `pbrRough(mat, msUrl, roughScale)` to bind pre-baked `_ORM.png`/`_ORM.ktx2` via `AssetManager.applyORMMap(mat, ormTex, { roughnessOnly: true, roughness: roughScale })`, preserving Airport's authored `mat.metalness`!
   - `main-LA.js:618` (`charPackMetalRough`): Delete CPU canvas loop. Bind character `_ORM.png` maps via `AssetManager.applyORMMap(m, ormTex)`.
   - `fauna.js:32` (`enhanceLionAlbedo`): Add guard `if (tex?.isCompressedTexture || !tex?.image || tex.userData.lionWarmed) return tex;` preventing CPU canvas errors on compressed textures.

4. **Consolidate GLTFLoader Across All Modules**:
   - In `main.js:467`, `cars.js:87`, `player.js:10, 1104`, `crowd.js:28, 87, 841`, `main-LA.js:2258`, `zooShopProducts.js:11`, and `fauna.js:25, 253`:
   - Replace isolated `new DRACOLoader()` and unadorned `new GLTFLoader()` with `AssetManager.getGLTFLoader(renderer)`.

5. **Verification & Testing**:
   After implementing all changes:
   - Run Phase 1 loader regression test:
     `.venv/bin/python3 tests/test_loader_playwright.py 8000`
   - Run 9-scene verification suite:
     `.venv/bin/python3 tests/verify_all_scenes.py --scenes all`
     (Or against active local server if already running on port 8000). Ensure all 9 scenes pass cleanly with 0 fatal errors, 0 required 404s, and active rendering.

6. **Handoff**:
   Write a complete, structured handoff report to `.agents/teamwork/worker_m3_integration/handoff.md` with Observation, Logic Chain, Caveats, Conclusion, and Verification commands + outputs.
   Update `progress.md` with liveness timestamps throughout your work.
   When done, send a message to caller with your verdict and report path.

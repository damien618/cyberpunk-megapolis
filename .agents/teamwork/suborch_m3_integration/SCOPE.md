# Scope: Milestone 3 (Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks)

## Architecture
Cyberpunk Megapolis runs 9 standalone 3D environments via unbundled ES modules:
- City Core (`main.js` + `level7Apartment.js`, `cityBoxes.js`, `player.js`, `cars.js`)
- AIRPORT (`main-AIRPORT.js` + `cars.js`, `crowd.js`, `player.js`)
- BEACH (`main-BEACH.js` + `cars.js`, `crowd.js`, `player.js`)
- CRUISE (`main-CRUISE.js` + 8 cruise modules, `crowd.js`)
- JUNGLE (`main-JUNGLE.js` + 17 jungle modules)
- LA (`main-LA.js` + `cars.js`, `player.js`)
- RESORT (`main-RESORT.js` + 28 resort modules)
- SHINTO (`main-SHINTO.js` + `turtle-hermit.js`, `kimono.js`, `fauna.js`, `crowd.js`)
- ZOO (`main-ZOO.js` + `zooShopProducts.js`, `fauna.js`, `crowd.js`)

In Milestone 3, all 9 environments are integrated with the modernized loader pipeline established in Milestone 1 and the optimized assets generated in Milestone 2.

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M3 | Universal 9-Scene Integration with Active KTX2/ORM & Fallbacks | Features 11: Active scene integration across all 9 environments (City + AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO), bypassing canvas swizzling, with source texture fallback | M1, M2 | DONE |

## Key Deliverables & Targets
1. **Fallback-Safe Texture Loading**:
   - Wire `AssetManager.loadCompressedTexture(renderer, path, options)` or scene texture loader wrappers across all 9 environments.
   - Transparently attempt `.ktx2` first while maintaining automatic fallback to original `.webp`/`.png`/`.jpg` textures.
   - *Status*: **DONE**
2. **CPU Canvas Swizzle Elimination**:
   - Eliminate main-thread CPU canvas `getImageData` pixel-swizzle loops in:
     - `main.js:379` (`packMetalRough`)
     - `main-AIRPORT.js:200` (`msPack`)
     - `main-LA.js:618` (`charPackMetalRough`)
     - `main.js:1102` (`charPackMetalRough`)
     - `fauna.js:32` (`enhanceLionAlbedo`)
   - Bind pre-baked glTF 2.0 ORM maps directly via `AssetManager.applyORMMap(material, ormTex, options)` ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$), supporting Airport's authored metalness preservation (`roughnessOnly: true`).
   - *Status*: **DONE**
3. **GLTFLoader Consolidation**:
   - Consolidate all GLTF/GLB loading across `main.js`, `crowd.js`, `fauna.js`, `player.js`, `cars.js`, `zooShopProducts.js`, `main-LA.js` to use shared `AssetManager.getGLTFLoader(renderer)` pre-wired with DRACOLoader, KTX2Loader, and MeshoptDecoder.
   - *Status*: **DONE**
4. **Optimized GLB Model Compatibility**:
   - Verify that all scenes load the optimized GLB models (including `lion.glb` with 3 active clips, decimated `peacock.glb`, and Draco/Meshopt models) cleanly without regressions.
   - *Status*: **DONE**
5. **Headless Verification across all 9 Scenes**:
   - Verify all 9 scenes via Playwright (`tests/verify_all_scenes.py --scenes all`) asserting zero console errors, zero 404s on required assets, active WebGL rendering, and zero regressions.
   - *Status*: **DONE**

## Interface Contracts
- `AssetManager.initAssetLoaders(renderer)`: Initialize shared loaders for the scene's active `renderer`.
- `AssetManager.getGLTFLoader(renderer)`: Retrieve shared GLTFLoader configured with Draco, KTX2, and Meshopt decoders.
- `AssetManager.loadCompressedTexture(renderer, url, options)`: Asynchronously loads texture with `.ktx2` candidate and fallback to source image.
- `AssetManager.applyORMMap(material, ormTexture, options)`: Binds pre-baked ORM texture to `aoMap`, `roughnessMap`, and `metalnessMap` (`roughnessOnly: true` preserves metalness).

## Verification Criteria
- All 9 scenes pass Playwright verification (`tests/verify_all_scenes.py --scenes all`): **PASS**
- Zero console errors and zero HTTP 404s on required assets: **PASS**
- Canvas animation frames ticking continuously ($rAF \ge 2$): **PASS**
- Verified ORM binding and eliminated CPU canvas loops: **PASS**
- Two independent Reviewers APPROVE, two Challengers APPROVE, Forensic Auditor CLEAN: **PASS**

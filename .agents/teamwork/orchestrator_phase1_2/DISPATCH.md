## 2026-11-10T19:50:00Z

The user has approved `AUDIT_AND_MODERNIZATION_PLAN.md` and answered the implementation scoping questions. Please proceed with executing **Phase 1 and Phase 2** now (leaving Phases 3–5 for after validation of Phases 1–2), with the following confirmed requirements from the user:

1. **Scope (Phases 1 & 2)**:
   - **Phase 1**: Upgrade `vendor/` to Three.js r173+ (including addons, Draco, Basis Universal WASM transcoder, MeshoptDecoder), update `index.html` import maps and `serve.py` (`application/wasm` MIME support), implement shared loader singletons (`DRACOLoaderSingleton`, `KTX2LoaderSingleton`, shared `GLTFLoader` / `AssetManager`), create the `test_loader.html` runtime verification harness, and fix `logarithmicDepthBuffer: true` in `main-SHINTO.js` (with proper camera near/far planes).
   - **Phase 2**: Implement and run the offline asset compression pipeline (`tools/pack_orm.py` to eliminate runtime main-thread canvas ORM swizzling, `tools/normalize_dimensions.py` for mult-of-4 handling, KTX2 Basis Universal UASTC/ETC1S texture compression, and GLB optimization including `lion.glb` animation clip stripping and `peacock.glb` decimation).

2. **Immediate Scene Integration & Fallbacks (Confirmed by User)**:
   - Make the Phase 1 & 2 improvements **active across all existing scenes immediately at the end of Phase 2** (do not restrict them only to `test_loader.html`):
     - Keep original source textures (`.webp` / `.jpg` / `.png`) as fallback.
     - Back up original `.glb` models safely before replacing them with optimized `.glb` models.
     - Wire the scene texture / GLB loading paths across all 9 environments (City Core + `AIRPORT`, `BEACH`, `CRUISE`, `JUNGLE`, `LA`, `RESORT`, `SHINTO`, `ZOO`) to load the new `.ktx2` compressed textures, pre-packed ORM maps (bypassing CPU `getImageData` loops), shared Draco/KTX2/Meshopt loaders, and optimized `.glb` assets, verifying that existing scenes load and run cleanly with zero regressions.

3. **Environment Note**:
   - Homebrew is available at `/opt/homebrew/bin/brew` (if `ktx-software` / `toktx` or `meshoptimizer` / `gltfpack` need to be installed or Three.js r173+ vendor modules fetched), and `.venv/bin/python3` already includes `Pillow 11.3.0` and `playwright 1.60.0`.

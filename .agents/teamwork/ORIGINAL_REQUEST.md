# Original User Request

## Initial Request — 2026-11-10T18:20:59Z

Conduct an end-to-end audit and deliver a comprehensive architectural modernization plan for the Cyberpunk Megapolis project to significantly enhance graphics, optimize textures, and lighten the runtime footprint using modern Three.js capabilities without modifying codebase files in this phase.

Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Integrity mode: development

## Requirements

### R1. Full-Project Performance & Graphics Audit
Analyze the current codebase across the entire project (global engine, shared assets, and all scene environments: AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO). Identify rendering bottlenecks, draw call overhead, geometry complexity, shader inefficiencies, memory footprint, and texture loading overhead.

### R2. Visual & Texture Enhancement Strategy
Formulate concrete proposals to upgrade visual fidelity (lighting, shadows, materials, post-processing) and optimize texture assets (compression formats like KTX2/Basis, mipmapping, resolution budgets, asset streaming/lazy loading).

### R3. Three.js Modernization Roadmap
Evaluate the path to upgrade the project to modern Three.js technologies (referencing official Three.js documentation, including potential WebGPU/TSL transition, modern module ecosystem, standard loaders, and built-in optimization utilities).

### R4. Prioritized Architectural Implementation Plan
Deliver a detailed, phase-by-phase implementation plan structured with clear technical specifications, dependency orders, risk assessments, and targeted performance gains (targeting stable 60 FPS on standard configurations, reduced draw calls, and reduced memory usage) to be approved before any code modifications are made.

## Acceptance Criteria

### Audit Report
- [ ] The audit document covers the engine core and all project environments (AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO).
- [ ] Profiling findings include quantified observations on draw calls, geometry count, texture memory footprint, and rendering pipeline bottlenecks.

### Modernization & Optimization Plan
- [ ] The proposal specifies concrete modernization steps referencing modern Three.js features and official documentation.
- [ ] The texture strategy includes specific compression format recommendations and memory reduction targets.
- [ ] The implementation plan is structured into prioritized, reviewable phases detailing what to change, technical trade-offs, and expected performance impact.
- [ ] Zero code modifications to existing game code or scene files are performed during this phase.


## Follow-up — 2026-11-10T19:49:05Z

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

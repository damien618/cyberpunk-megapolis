# BRIEFING — 2026-11-10T19:33:30Z

## Mission
Conduct a comprehensive performance, graphics, and architectural audit of the Three.js Core Engine and Architecture across the Cyberpunk Megapolis project.

## 🔒 My Identity
- Archetype: explorer
- Roles: Core Engine & Architecture Explorer
- Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
- State folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_survey_core
- Original parent: abca37fd-d964-403a-b4ab-3decc218dbb1
- Milestone: Performance & Graphics Audit - Core Engine & Architecture

## 🔒 Key Constraints
- Read-only investigation — do NOT implement
- Zero code modifications to existing game code or scene files
- Write all findings to handoff.md in state folder

## Current Parent
- Conversation ID: abca37fd-d964-403a-b4ab-3decc218dbb1
- Updated: 2026-11-10T18:23:46Z

## Investigation State
- **Explored paths**:
  - `index.html`, `serve.py`, `vendor/` (Three.js r169, addons, Draco)
  - All 9 environment entry points: `main.js`, `main-AIRPORT.js`, `main-BEACH.js`, `main-CRUISE.js`, `main-JUNGLE.js`, `main-LA.js`, `main-RESORT.js`, `main-SHINTO.js`, `main-ZOO.js`
  - Core subsystem files: `cityBoxes.js`, `controller.js`, `cameraRig.js`, `player.js`, `limbs.js`, `crowd.js`, `fauna.js`, `wildlife.js`, `marketStock.js`, `neonMarket.js`, `level7Apartment.js`, `resort*.js`, `jungle*.js`, `cruise*.js`
  - Profiling records in `scratch/`: `arts-performance.json`, `resort_performance.json`, `cruise_pw_report.json`
- **Key findings**:
  1. No package.json or bundler: Vendored Three.js r169 loaded via direct ES modules over unbundled HTTP, requiring threaded python server (`serve.py`) to avoid dropped sockets.
  2. Map switching via hard page reload (`location.href`), eliminating cross-scene memory leaks but causing repeated cold asset fetches (~100+ MB per reload).
  3. Severe VRAM footprint: 338 uncompressed textures (87 MB disk) occupy **2,242.4 MB (2.24 GB)** in GPU VRAM (no KTX2/Basis compression).
  4. Draw call bottlenecks: Up to 1,400 draw calls and 2.65M triangles per frame in Cruise Atrium.
  5. Shadow pipeline overhead: 2048x2048 to 3072x3072 PCFSoftShadowMap re-rendered every frame with `autoUpdate = true` and no Cascaded Shadow Maps (CSM).
  6. Material overhead: >1,000 material instantiations (865 MeshStandard, 76 MeshPhysical); 35+ custom `onBeforeCompile` chunk hacks without WebGPU/TSL support or proper cache keys.
  7. Post-processing: EffectComposer in City and Shinto with MSAA 4x HDR HalfFloat targets and dimension mismatch on initial load.
  8. Renderer bugs: `logarithmicDepthBuffer: true` hardcoded in Shinto disables GPU early-Z cull; lack of `webglcontextlost` handling in 7 of 9 worlds.
- **Unexplored areas**: None for core architecture; all tasks covered.

## Key Decisions Made
- Fully quantified texture memory using struct-based binary inspection across all 338 texture assets.
- Cross-compared all 9 environments systematically across 8 engine dimensions.

## Artifact Index
- `.agents/teamwork/teamwork_explorer_survey_core/handoff.md` — Final 5-component handoff report
- `.agents/teamwork/teamwork_explorer_survey_core/progress.md` — Heartbeat and status tracking
- `.agents/teamwork/teamwork_explorer_survey_core/DISPATCH.md` — Inbound message log

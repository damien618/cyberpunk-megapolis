# Project: Cyberpunk Megapolis Modernization Architecture

## Architecture
Cyberpunk Megapolis is a multi-environment 3D web application comprising a central cyberpunk metropolis and 8 distinct travel destinations (AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO). The current system is built on Three.js r169 in unbundled vanilla ES modules (73,214 lines of code), loaded via query parameters (`index.html?map=<scene_key>`).

### Target Architecture Overview
1. **Module & Core Engine**:
   - Modernized Three.js r173+ core with WebGPU/TSL dual-backend execution (`WebGPURenderer({ forceWebGL: false })`) structured into:
     - **Stage A**: Immediate production stability using WebGL 2 with `forceWebGL: true`, `EffectComposer`, `GTAOPass`, `UnrealBloomPass`, `LUTPass`, `OutputPass`, and `three/addons/csm/CSM.js`.
     - **Stage B**: Next-gen native WebGPU transition using `three/tsl` node-based `RenderPipeline` / `PostProcessing` (`pass(scene, camera)`, `bloom()`) and `CSMShadowNode`.
   - Centralized Scene & Resource Lifecycle Manager (`SceneManager`, `SceneBase`, `SceneDisposer`) providing unified scene loading, unmounting, and guaranteed disposal (`dispose()`) with a **persistent renderer singleton** (preventing WebGL context pool exhaustion) to eliminate browser page reloads and WebGL memory leaks.
2. **GPU Texture Compression (KTX2 / Basis Universal)**:
   - Complete migration from 2.65 GB uncompressed WebP/JPG textures down to ~465 MB GPU-compressed textures (82.9% VRAM savings).
   - Dual compression strategy: ETC1S for diffuse/albedo/UI, UASTC with RDO for Normal, ORM, and Emissive maps.
   - Automated dimension pre-processing (`tools/normalize_dimensions.py`): Lanczos rescaling to multiples of 4 for 3D art/props (preserving normalized UV coordinates $[0.0, 1.0]$) and canvas padding for UI sprite sheets before invoking `toktx`.
   - Runtime asynchronous transcoding in Web Workers via `KTX2Loader`.
   - Offline pre-packing of Unity MetallicSmoothness into standard glTF ORM to eradicate the runtime 2D canvas pixel swizzling bottleneck.
3. **Geometry & Draw Call Batching**:
   - `BatchedMesh` architecture grouping static architectural and decorative props by material across scenes, dropping draw calls from >1,500 to <60–150 per scene.
   - Enforce `batchedMesh.perObjectFrustumCulled = true`, 50% buffer capacity safety margins, and spatial sectoring.
   - Custom depth material with `#include <batching_vertex>` to prevent batched instances from collapsing to $(0,0,0)$ in shadow maps.
   - Mesh merging (`BufferGeometryUtils.mergeGeometries`) for complex static assemblies (airliner cabins, stage sets, furniture).
   - Distance-based and quadtree LOD for high-density terrain and skinned crowds.
4. **Lighting, Shadows & Visual Fidelity**:
   - Cascaded Shadow Maps (CSM) with 4 distance splits, eliminating close-up shadow acne and providing distant skyline shadows up to 600m.
   - Mandatory `csm.setupMaterial(material)` on receiver materials in `BatchedMesh`.
   - PCFSoft shadows with selective static shadow map caching (`autoUpdate = false`).
   - PBR calibration (MeshPhysicalMaterial) for wet asphalt clearcoat (0.85), oil-slick iridescence (0.65), physical glass transmission (0.94), and HDR neon emissive bloom (3.5 - 7.0).
   - Ground Truth Ambient Occlusion (`GTAOPass`), subtle chromatic aberration, and film grain.
   - Tone mapping transition to `NeutralToneMapping` (Khronos standard preserving true PBR hues).

---

## Feature Inventory
| # | Feature / Work Item | Description | Milestone | Source |
|---|---------------------|-------------|-----------|--------|
| 1 | Full-Project Performance Audit | Core engine, 8 scenes, 73k lines audited with draw call & bottleneck profiling | M0 (Audit) | Survey (Core & Scenes) |
| 2 | Quantitative Texture VRAM Profiling | Audited 423 textures (2.65 GB uncompressed VRAM), quantified VRAM vs WebP fallacy | M0 (Audit) | Survey (Scenes & Tech) |
| 3 | Runtime Canvas Swizzling Bottleneck Discovery | Identified main-thread `packMetalRough` 2D canvas loop and memory multiplication | M0 (Audit) | Survey (Tech & Core) |
| 4 | Logarithmic Depth Buffer Deactivation | Documented `logarithmicDepthBuffer: true` in Shinto disabling GPU Early-Z | M0 (Audit) | Survey (Core & Scenes) |
| 5 | Post-Processing & Target Overhead Audit | Profiled EffectComposer MSAA 4x HalfFloat target overhead (~223 MB VRAM) and desync | M0 (Audit) | Survey (Core & Scenes) |
| 6 | Scene Disposal Deficit Audit | Identified 7 of 8 scenes lacking `.dispose()` and benchmarked Resort disposal model | M0 (Audit) | Survey (Scenes) |
| 7 | KTX2 / Basis Universal Dual-Mode Pipeline | ETC1S for albedo/diffuse; UASTC for normal, ORM, and emissive maps | M1 (Textures) | Spec Miner |
| 8 | Offline ORM Pre-Packing Tooling | Python tool to bake Unity MS + AO into glTF ORM offline; eliminate canvas loop | M1 (Textures) | Spec Miner |
| 9 | GLB Asset Compression (`gltfpack`) | Compress 52 GLB models with `meshopt` and KTX2 embedded textures | M1 (Textures) | Spec Miner |
| 10 | Cascaded Shadow Maps (CSM) Architecture | 4-cascade directional sun shadows with batch depth material integration | M2 (Visuals) | Spec Miner & Core |
| 11 | PBR Material Calibration | Wet asphalt clearcoat, iridescence, transmission glass, HDR emissives | M2 (Visuals) | Spec Miner |
| 12 | Unified Post-Processing & GTAOPass | Standardized EffectComposer, GTAOPass, UnrealBloomPass, LUT color grading | M2 (Visuals) | Spec Miner & Core |
| 13 | Neutral Tone Mapping Transition | Migrate from ACESFilmic to NeutralToneMapping to preserve saturated neon hues | M2 (Visuals) | Spec Miner |
| 14 | BatchedMesh Draw Call Optimization | Group non-identical static props into BatchedMesh, slashing draw calls by >85% | M3 (Modern Three) | Spec Miner |
| 15 | Three.js Core Upgrade to r173+ | Update vendor modules to r173+, resolving deprecations and modern loader APIs | M3 (Modern Three) | Spec Miner |
| 16 | WebGPU & TSL Architecture Transition | Blueprint Stage A (WebGL2) & Stage B (Native WebGPU/TSL) transition | M3 (Modern Three) | Spec Miner & Challengers |
| 17 | Centralized Scene Lifecycle Manager | In-memory SPA swapping, persistent renderer singleton, 100% disposal | M4 (Architecture) | Spec Miner & Scenes |
| 18 | Phased Implementation & Migration Plan | Re-sequenced 5-phase rollout with technical specs, dependencies, and risks | M4 (Architecture) | Master Deliverable |

---

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M0 | Project Audit & Baseline Synthesis | Full-project performance & graphics audit across Core + 8 Scenes | None | DONE |
| M1 | Texture & Asset Optimization Strategy | KTX2/Basis dual-mode compression, mult4 pre-processing, gltfpack pipeline | M0 | DONE (Verified) |
| M2 | Visual Fidelity Upgrade Specifications | CSM shadows + batch depth, PBR calibration, GTAO, NeutralToneMapping | M0 | DONE (Verified) |
| M3 | Modern Three.js & WebGPU Roadmap | Upgrade to r173+, BatchedMesh with culling, Stage A/B WebGPU transition | M0 | DONE (Verified) |
| M4 | Architectural Modernization Master Plan | Prioritized 5-phase execution plan, risk matrix, performance targets | M1, M2, M3 | DONE (Approved) |

---

## Code Layout (Target Modernized Structure)
```
cyberpunk-megapolis/
├── index.html                     # Main application shell with modern import map
├── serve.py                       # Local HTTP server with threaded backlog
├── tools/                         # Offline optimization pipelines
│   ├── requirements.txt           # Python dependencies (Pillow>=10.0.0, numpy)
│   ├── pack_orm.py                # Pre-bakes Unity MS + AO to standard glTF ORM
│   ├── normalize_dimensions.py    # Rescales non-mult4 textures to multiples of 4
│   ├── compress_textures.sh       # Batch toktx script for KTX2 conversion
│   └── optimize_glbs.sh           # gltfpack batch script for meshopt + KTX2
├── vendor/
│   ├── three/                     # Three.js r173+ core (three.module.js, webgpu, tsl)
│   ├── addons/                    # Standardized Three.js addons (csm, loaders, postprocessing)
│   ├── basis/                     # Basis Universal WebAssembly transcoders
│   └── draco/                     # Draco WebAssembly decoders
├── src/                           # Centralized modular engine
│   ├── core/                      # Engine core (Renderer singleton, Loop, Lifecycle, Camera)
│   ├── scene/                     # SceneManager, SceneBase, SceneDisposer
│   ├── render/                    # PostProcessingManager (Stage A/B), ShadowManager (CSM)
│   ├── batch/                     # BatchedMeshManager, BatchDepthMaterial, InstancingManager
│   └── loaders/                   # AssetLoader (KTX2, GLTF/Draco/Meshopt, Audio)
├── scenes/                        # Modular scene definitions (Airport, Beach, Cruise, etc.)
├── textures/                      # Standalone textures (KTX2 UASTC/ETC1S + WebP fallbacks)
├── glb/                           # Optimized GLB models with meshopt + KTX2
└── .agents/teamwork/              # Agent metadata, plans, audit documents
```

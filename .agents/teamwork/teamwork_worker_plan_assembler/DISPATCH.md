# Dispatch: Plan Assembler Worker
State folder for teamwork_worker_plan_assembler.

## 2026-11-10T18:40:03Z
You are the Plan Assembler Worker for the Cyberpunk Megapolis Modernization project.
Read ORIGINAL_REQUEST.md first: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md
Also read PROJECT.md: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/orchestrator/PROJECT.md

Read the three specialist reports:
1. Core Engine Architecture Audit: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_survey_core/handoff.md
2. All 8 Scenes & Assets Deep-Dive Audit: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_survey_scenes/handoff.md
3. Modern Three.js & Texture Technical Specifications: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_spec_miner_modernization/handoff.md

Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

CRITICAL CONSTRAINT:
ZERO code modifications to existing game code or scene files are performed during this phase! All output is strictly documentation and architectural plans within your state folder.

MISSION:
Compile and deliver the comprehensive master deliverable:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md`

STRUCTURE OF AUDIT_AND_MODERNIZATION_PLAN.md:
1. Executive Summary:
   - High-level overview of current state vs modernized target.
   - Key quantified metrics (2.65 GB texture VRAM -> ~465 MB; >1,500 draw calls -> <60; stable 60 FPS).
2. Requirement 1: Full-Project Performance & Graphics Audit Report:
   - Global Engine Core & Architecture (r169, unbundled 73k lines, query routing, hard page reloads).
   - Render pipeline parameters, logarithmicDepthBuffer early-Z issue, shadow autoUpdate, forward lighting with 88 lights.
   - Detailed scene-by-scene audit covering ALL 8 environments individually (AIRPORT, BEACH, CRUISE, JUNGLE, LA, RESORT, SHINTO, ZOO), plus City core. Include geometry, materials, textures, draw calls, lifecycle/disposal, bottlenecks.
   - Comprehensive cross-scene summary and comparison matrix.
3. Requirement 2: Visual & Texture Enhancement Strategy:
   - KTX2 / Basis Universal dual-mode architecture (UASTC for normals/ORM/emissive; ETC1S for diffuse/albedo/sky/facades).
   - Offline tooling: Python ORM pre-packing script to eliminate the main-thread 2D canvas pixel swizzling loop; toktx; gltfpack.
   - Cascaded Shadow Maps (CSM): 4-split practical cascades, eliminating aliasing and covering distance.
   - PBR Material Calibration: MeshPhysicalMaterial clearcoat wet asphalt, oil-slick iridescence, transmission glass, HDR emissive bloom.
   - Post-Processing: Unified EffectComposer, GTAOPass, UnrealBloomPass, LUT color grading, chromatic aberration/film grain.
   - Tone Mapping: Transition from ACESFilmic to NeutralToneMapping.
4. Requirement 3: Three.js Modernization Roadmap:
   - Three.js upgrade to r173+ and deprecation migration plan.
   - BatchedMesh architecture: multi-geometry batching by material.
   - WebGPU / TSL Transition Blueprint: WebGPURenderer({ forceWebGL: false }) with TSL GLSL fallback for universal browser support.
   - Standard loaders, Draco shared worker pool, KTX2Loader integration.
5. Requirement 4: Prioritized Architectural Implementation Plan:
   - 5 structured, reviewable phases:
     - Phase 1: Tooling & Texture Optimization Pipeline (KTX2 conversion, ORM pre-baking, gltfpack).
     - Phase 2: Engine Core Modernization & Shared Loader Infrastructure (Three.js r173+, KTX2Loader, DRACOLoader singleton).
     - Phase 3: Geometry & Draw Call Batching (BatchedMesh, mesh merging, distance LOD).
     - Phase 4: Lighting, Shadows & Visual Fidelity Modernization (CSM, NeutralToneMapping, GTAO, PBR calibration).
     - Phase 5: Centralized Scene Lifecycle Manager & Cross-Environment Integration (SPA scene swapping, 100% disposal, performance verification).
   - For each phase: concrete technical specifications, dependencies, risk assessment & mitigation, and quantified performance gains.
   - Acceptance criteria checklist and verification procedures.

Also write your standard handoff report to:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/handoff.md`

Notify orchestrator when done via send_message.

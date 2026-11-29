# Dispatch: Plan Amendment Integrator Worker

## 2026-11-10T18:56:55Z
You are the Plan Amendment Integrator Worker for the Cyberpunk Megapolis project.
Read ORIGINAL_REQUEST.md first: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/ORIGINAL_REQUEST.md

Read the Master Deliverable:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md

Read the Adversarial Challenger 2 Report:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_feasibility/handoff.md

Read Reviewer 2 and Challenger 1 Reports:
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_reviewer_modern_eval/handoff.md
/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_challenger_vram_perf/handoff.md

Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
Your state folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_amendment_integrator

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

CRITICAL CONSTRAINT:
ZERO code modifications to existing game code or scene files are performed during this phase! All edits are strictly applied to the architectural deliverable `AUDIT_AND_MODERNIZATION_PLAN.md`!

MISSION:
Update `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md` to incorporate the 5 mandatory amendments:

1. Amendment 1: Delineate Stage A (Modernized WebGL 2 with forceWebGL: true, EffectComposer, GTAOPass, UnrealBloomPass, LUTPass, and three/addons/csm/CSM.js for immediate 100% production stability) and Stage B (Native WebGPU with three/tsl node-based RenderPipeline / PostProcessing and CSMShadowNode). Explain the exact technical reason (EffectComposer relies on WebGL contexts and GLSL strings; WebGPURenderer uses TSL node graphs).
2. Amendment 2: Complete the CSM + BatchedMesh specification. Explicitly specify mandatory csm.setupMaterial(material) on receiver materials in BatchedMesh, and specify custom depth materials injecting #include <batching_vertex> so batched instances don't collapse to (0,0,0) in shadow maps. Also add batchedMesh.perObjectFrustumCulled = true.
3. Amendment 3: Upgrade tools/compress_textures.sh with automated multiple-of-4 dimension pre-processing. Explain the 28 non-multiple-of-4 textures discovered (e.g. Monet and Matisse paintings: 2560x1191, 843x694). Include Python/ImageMagick dimension normalization: Lanczos rescaling for paintings/props to nearest multiple of 4 (preserving normalized UV coordinates) and padding for UI sprite sheets before invoking toktx.
4. Amendment 4: Re-architect Scene Lifecycle & Disposer for SPA longevity. Explicitly mandate persistent renderer singleton (renderer.dispose() is strictly forbidden during in-memory scene swaps to prevent browser WebGL context exhaustion). Add input.js listener unbinding/dispose(), AnimationMixer cleanup (mixer.stopAllAction(), mixer.uncacheRoot()), EffectComposer render target disposal, and window namespace cleanup.
5. Amendment 5: Re-sequence the 5-phase implementation plan:
   - Phase 1: Shared Loader Infrastructure & Runtime Verification Harness (Three.js r173+, KTX2Loader, DRACOLoaderSingleton, MeshoptDecoder).
   - Phase 2: Offline Asset Compression Pipeline (pack_orm.py, mult4-safe compress_textures.sh, optimize_glbs.sh).
   - Phase 3: Centralized Engine Shell & SPA Lifecycle Framework (SceneManager, SceneBase, SceneDisposer, persistent renderer).
   - Phase 4: Geometry & Draw Call Batching (BatchedMesh with perObjectFrustumCulled, static mesh merging).
   - Phase 5: Lighting, Shadows (CSM) & Post-Processing Fidelity (CSM + batch depth materials, PBR calibration, unified post-processing).
   Also update draw call targets (<60 for simple scenes, <150-180 for Airport with 75 skinned characters).

Write your handoff report to:
`/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_amendment_integrator/handoff.md`

Send completion message to orchestrator when done.

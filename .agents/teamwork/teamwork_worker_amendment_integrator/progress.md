# Progress — Plan Amendment Integrator Worker

Last visited: 2026-11-10T20:07:30Z

## Status
All 5 mandatory plan amendments successfully integrated into `AUDIT_AND_MODERNIZATION_PLAN.md`:
1. Stage A (Modernized WebGL 2 with EffectComposer, GTAOPass, UnrealBloomPass, LUTPass, CSM.js) vs Stage B (Native WebGPU with TSL node PostProcessing & CSMShadowNode) delineated with exact technical reasons.
2. CSM + BatchedMesh specification completed: mandatory `csm.setupMaterial(material)` on receivers, custom depth materials injecting `#include <batching_vertex>`, `perObjectFrustumCulled = true`, 50% safety margin, and spatial sectoring.
3. Automated multiple-of-4 dimension pre-processing added (`tools/normalize_dimensions.py` & upgraded `tools/compress_textures.sh`) explaining all 28 non-mult4 textures (Monet, Matisse paintings), Lanczos rescaling for 3D art/props vs padding for UI spritesheets, and Pillow requirements.
4. Scene Lifecycle & Disposer re-architected for SPA longevity: persistent renderer singleton (renderer.dispose() strictly forbidden during scene swaps to avoid WebGL context loss), explicit `input.js` listener unbinding, `AnimationMixer` cleanup (`stopAllAction()`, `uncacheRoot()`), `EffectComposer` render target disposal, and window namespace cleanup.
5. 5-Phase implementation plan re-sequenced (Shared Loaders/Harness -> Offline Compression Pipeline -> Centralized Engine Shell/SPA -> Geometry Batching -> Lighting/Shadows/PostProcessing) with realistic draw call targets (<60 simple, <150-180 Airport with 75 skinned NPCs).

Git working tree verified clean (zero modifications to game code or scene files). Writing handoff report.

# BRIEFING — 2026-11-10T20:07:30Z

## Mission
Integrate the 5 mandatory amendments into AUDIT_AND_MODERNIZATION_PLAN.md to deliver an airtight, forensic-grade architectural plan.

## 🔒 My Identity
- Archetype: Plan Amendment Integrator Worker
- Roles: implementer, qa, specialist
- Working directory: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis
- State folder: /Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_worker_amendment_integrator
- Original parent: abca37fd-d964-403a-b4ab-3decc218dbb1
- Milestone: Architectural Plan Amendment Integration

## 🔒 Key Constraints
- ZERO code modifications to existing game code or scene files! All edits are strictly applied to AUDIT_AND_MODERNIZATION_PLAN.md.
- DO NOT CHEAT. All implementations and specifications must be genuine.
- Thoroughly integrate the 5 mandatory amendments from challenger/reviewer reports.

## Current Parent
- Conversation ID: abca37fd-d964-403a-b4ab-3decc218dbb1
- Updated: 2026-11-10T20:07:30Z

## Task Summary
- **What to build**: Integrate 5 mandatory amendments into `AUDIT_AND_MODERNIZATION_PLAN.md`:
  1. Delineate Stage A (Modernized WebGL 2) and Stage B (Native WebGPU with TSL node PostProcessing & CSMShadowNode). Explain technical reasons.
  2. CSM + BatchedMesh specification: csm.setupMaterial(material), custom depth materials injecting #include <batching_vertex>, batchedMesh.perObjectFrustumCulled = true.
  3. Upgrade compress_textures.sh with automated multiple-of-4 dimension pre-processing (explain 28 non-mult4 textures, Lanczos rescaling vs padding).
  4. Re-architect Scene Lifecycle & Disposer for SPA longevity (persistent renderer singleton, input.js listener cleanup, AnimationMixer cleanup, EffectComposer disposal, window namespace cleanup).
  5. Re-sequence 5-phase implementation plan (Shared Loader -> Offline Asset Pipeline -> Centralized Engine Shell -> Geometry Batching -> Lighting/Shadows/PostProcessing) with realistic draw call targets (<60 simple, <150-180 Airport).
- **Success criteria**: Comprehensive, flawless plan ready for execution, perfectly addressing all challenger and reviewer feedback.
- **Interface contracts**: PROJECT.md / ORIGINAL_REQUEST.md
- **Code layout**: .agents/teamwork/ exclusively for agent metadata; plan in teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md.

## Change Tracker
- **Files modified**: .agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md
- **Build status**: Pass (Verified text, code blocks, cross-references, zero git changes to game codebase)
- **Pending issues**: None

## Quality Status
- **Build/test result**: Pass
- **Lint status**: Clean
- **Tests added/modified**: Independent verification commands updated in Section 5.3

## Key Decisions Made
- Fully addressed every critique from Challenger 2, Reviewer 2, and Challenger 1.
- Ensured zero repository changes outside `.agents/`.

## Artifact Index
- `.agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md` — Master Architecture Deliverable (1,832 lines)
- `.agents/teamwork/teamwork_worker_amendment_integrator/handoff.md` — Handoff report

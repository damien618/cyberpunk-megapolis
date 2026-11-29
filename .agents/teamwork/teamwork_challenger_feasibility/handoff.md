# Handoff Report: Challenger 2 — Architectural Feasibility & Edge Case Stress Test

**Document ID**: CMP-CHALLENGE-FEASIBILITY-2026-v1.0  
**Target Document**: `AUDIT_AND_MODERNIZATION_PLAN.md` (`CMP-ARCH-MOD-2026-v1.0`)  
**Challenger Role**: Challenger 2 (Architectural Feasibility & Edge Case Stress Tester)  
**Date**: November 2026  
**Verdict**: **REJECT (Requires Architectural Revisions Before Implementation)**  
**Repository State**: Verified Clean (`git status --porcelain` confirms ZERO game code or scene files modified)

---

## 1. Observation

Direct empirical observations from the codebase, Three.js API specifications, image metadata, and the Master Deliverable (`AUDIT_AND_MODERNIZATION_PLAN.md`):

### 1.1 WebGPU / TSL vs EffectComposer Incompatibility
- **Master Deliverable Line 1079–1089**: Specifies initializing the engine with `WebGPURenderer({ forceWebGL: false })` and `await renderer.init()`.
- **Master Deliverable Line 927–963 & Line 1276–1282 (Phase 4)**: Simultaneously specifies standardizing `EffectComposer`, `GTAOPass`, `UnrealBloomPass`, `BokehPass`, and `LUTPass` across all 9 environments.
- **Three.js Specification**: `EffectComposer` and its passes (`Pass`, `ShaderPass`, `GTAOPass`, `UnrealBloomPass`) are designed strictly for the legacy `WebGLRenderer` and depend on WebGL context bindings (`renderer.getContext()`) and raw GLSL shader strings. Under `WebGPURenderer`, `EffectComposer` throws runtime fatal errors (`TypeError: renderer.getContext is not a function`). Post-processing in `WebGPURenderer` requires the node-based `PostProcessing` / `RenderPipeline` system via `three/tsl` (`pass(scene, camera)`, `bloom()`).

### 1.2 Cascaded Shadow Maps (CSM) vs BatchedMesh Interaction
- **Master Deliverable Line 853–876 & Line 1273–1275**: Specifies 4-cascade shadow maps via `three/addons/csm/CSM.js`.
- **Master Deliverable Line 1039–1060 & Line 1253–1255**: Specifies `THREE.BatchedMesh` for architectural props and static scenery.
- **Master Deliverable Code Search**: An explicit search for `setupMaterial` and `customDepthMaterial` across `AUDIT_AND_MODERNIZATION_PLAN.md` yielded **0 occurrences**:
  - `grep -in "setupMaterial" AUDIT_AND_MODERNIZATION_PLAN.md` -> Not found.
  - `grep -in "customDepthMaterial" AUDIT_AND_MODERNIZATION_PLAN.md` -> Not found.
- **Three.js CSM & BatchedMesh Architecture**:
  1. `three/addons/csm/CSM.js` requires `csm.setupMaterial(material)` to inject cascade depth splits into receiver materials. Without this call, materials cannot receive cascaded shadows.
  2. For shadow casting, `BatchedMesh` relies on `#include <batching_vertex>` to transform instances. If custom depth materials are not configured to mirror batch transformations, instances render at the world origin `(0, 0, 0)` in depth maps.
  3. `three/addons/csm/CSM.js` is an addon built specifically for `WebGLRenderer` using `onBeforeCompile` GLSL chunk replacement; it is fundamentally incompatible with `WebGPURenderer` (which requires `CSMShadowNode` in TSL).

### 1.3 Non-Power-of-Two (NPOT) Textures & Fatal Abort in `compress_textures.sh`
- **Master Deliverable Line 766–803**: Provides `tools/compress_textures.sh` configured with `set -euo pipefail` that loops through images and immediately runs `toktx --t2 --encode etc1s ... "$out" "$f"` and `toktx --t2 --encode uastc ... "$out" "$f"`.
- **Master Deliverable Line 1225–1226 (Phase 1 Risk)**: States: "*Mitigation: Script automatically checks dimensions and pads/scales NPOT images to nearest multiples of 4 before invoking toktx.*"
- **Empirical Codebase Texture Audit**:
  - A comprehensive image parser scan across the active project repository revealed **447 Non-Power-of-Two (NPOT) textures**, of which **28 are NOT multiples of 4**:
    - `textures/cruise-monet/monet-044.jpg`: **2560 × 1191** ($1191 \pmod 4 = 3$)
    - `textures/cruise-monet/seerosen.jpg`: **2560 × 1897** ($1897 \pmod 4 = 1$)
    - `textures/cruise-monet/clouds.jpg`: **2560 × 1207** ($1207 \pmod 4 = 3$)
    - `textures/cruise-monet/willow.jpg`: **1309 × 1215** ($1309 \pmod 4 = 1, 1215 \pmod 4 = 3$)
    - `textures/cruise-monet/san-francisco.jpg`: **2090 × 2560** ($2090 \pmod 4 = 2$)
    - `textures/resort-matisse/femme-divan-rose.jpg`: **843 × 694** ($843 \pmod 4 = 3, 694 \pmod 4 = 2$)
    - `textures/resort-matisse/pommes.jpg`: **843 × 1103** ($843 \pmod 4 = 3, 1103 \pmod 4 = 3$)
    - `textures/resort-matisse/danse.jpg`: **2000 × 1377** ($1377 \pmod 4 = 1$)
    - `textures/resort-matisse/femme-aquarium.jpg`: **843 × 672** ($843 \pmod 4 = 3$)
- **Execution Consequence**: `toktx` strictly aborts with a fatal error when attempting block compression (ETC1S/UASTC/BCn) on dimensions that are not multiples of 4. Because `tools/compress_textures.sh` sets `set -euo pipefail` and contains zero dimension inspection, padding, or scaling logic, the script will crash on line 780 during the very first run, terminating the Phase 1 pipeline.

### 1.4 The Resort Disposal Pattern & SPA Memory Leak Risks
- **Master Deliverable Line 498–508 & Line 1301–1319**: Recommends `main-RESORT.js:131-133` as the project-wide gold standard for resource disposal in an SPA architecture.
- **Codebase Inspection of `main-RESORT.js:125-135`**:
  ```javascript
  function dispose(){
    if(disposed)return;disposed=true;cancelAnimationFrame(frameId);window.removeEventListener('resize',resize);
    props.gallery.dispose();
    galleryInteraction?.dispose();
    const geometries=new Set(),mats=new Set(),textures=new Set();
    scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){mats.add(m);for(const t of Object.values(m))if(t?.isTexture)textures.add(t);}});
    textures.forEach(t=>t.dispose());geometries.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());environmentTarget?.dispose();renderer.dispose();
  }
  ```
- **Critical Flaws Discovered**:
  1. `renderer.dispose()`: Calling `renderer.dispose()` in an in-memory Single-Page Application forcibly terminates the WebGL/WebGPU context. Re-allocating a new context on every scene swap triggers the browser's hard limit of 8–16 active WebGL contexts, causing `CONTEXT_LOST_WEBGL` errors and tab crashes.
  2. `input.js:10-38`: `Input` registers 7 global event listeners on `window` and `document` using anonymous arrow functions (`window.addEventListener('keydown', (e) => ...)`). `Input` contains zero unbind/dispose methods. In an SPA, every scene swap permanently leaks these event listeners, retaining the entire previous scene's controller, camera, and closures in memory.
  3. `AnimationMixer`s: `main-AIRPORT.js` (75 crowd agents) and `main-CRUISE.js` (16 GLB characters) instantiate dozens of `THREE.AnimationMixer`s. `disposeHierarchy()` traverses geometries and materials but never stops mixers (`mixer.stopAllAction()`) or uncaches roots (`mixer.uncacheRoot()`), pinning skinned mesh hierarchies in memory.
  4. Post-Processing Targets: `EffectComposer` allocate multisampled HalfFloat render targets (~223 MB VRAM in Shinto) outside the `scene` graph. `scene.traverse()` never reaches these render targets, leaking hundreds of megabytes of GPU framebuffers across every transition.
  5. Global Window Pollution: `window.__resort`, `window.__cruise`, `window.__airport` retain top-level global references, preventing V8 garbage collection.

### 1.5 5-Phase Dependency Graph Ordering Paradoxes
- **Phase 1 vs Phase 2 Inversion**:
  - Phase 1 runs `tools/optimize_glbs.sh` using `gltfpack -cc -tc` (which applies `meshopt` geometry quantization and KTX2 texture embedding).
  - Current codebase uses Three.js r169 where `GLTFLoader.js:1628` throws:
    `Error: THREE.GLTFLoader: setMeshoptDecoder must be called before loading compressed files`.
  - Neither `MeshoptDecoder` nor `KTX2Loader` exists in the engine runtime until Phase 2.
  - Consequently, Phase 1 asset outputs CANNOT be loaded, tested, or verified in the engine until Phase 2 is complete.
- **Inverted Lifecycle Architecture (Phases 3/4 vs Phase 5)**:
  - Phase 3 modifies all 8 monolithic scripts for `BatchedMesh`.
  - Phase 4 modifies all 8 monolithic scripts for CSM, PBR materials, and `EffectComposer`.
  - Phase 5 then attempts to refactor all 8 monolithic scripts into an in-memory SPA lifecycle (`SceneManager`, `SceneBase.init/update/dispose`).
  - This requires the engineering team to refactor 73,214 lines of disparate legacy code twice, deferring the most critical architectural risk (SPA memory leaks and lifecycle stability) to the very end of the roadmap.

---

## 2. Logic Chain

The step-by-step reasoning leading to our verdict:

### Logic Chain 1: The WebGPU / Post-Processing Contradiction
1. *Observation 1.1*: Section 4.3 mandates `WebGPURenderer({ forceWebGL: false })` while Section 3.5 & Phase 4 mandate `EffectComposer` with `GTAOPass`, `UnrealBloomPass`, and `LUTPass`.
2. *Technical Reality*: In Three.js (r169 through r173+), `EffectComposer` relies on WebGL 1/2 contexts, `WebGLRenderTarget`, and GLSL `ShaderPass`es. It cannot interface with `WebGPURenderer` (which uses a node-based TSL render pipeline).
3. *Fallback Penalty*: Even when forced to fallback to WebGL 2 via `WebGLBackend`, `WebGPURenderer` emulates WebGPU uniform buffers using WebGL 2 UBOs (`gl.bindBufferBase`), causing severe CPU draw call overhead in dense scenes.
4. *Conclusion*: The plan contains a direct architectural contradiction between the renderer (`WebGPURenderer`) and the post-processing pipeline (`EffectComposer`). If implemented as written, the post-processing pipeline will crash immediately on initialization.

### Logic Chain 2: The BatchedMesh & CSM Integration Void
1. *Observation 1.2*: Section 3.3 specifies `three/addons/csm/CSM.js` and Section 4.2 specifies `THREE.BatchedMesh`. The document contains zero references to `setupMaterial`, `customDepthMaterial`, or `#include <batching_vertex>`.
2. *Technical Reality*: In Three.js, `three/addons/csm/CSM.js` modifies GLSL shader strings via `onBeforeCompile` to calculate split cascades from `modelMatrix`. In a `BatchedMesh`, instance transforms reside in GPU data textures or attributes.
3. *Failure Mode*: If `csm.setupMaterial()` is omitted, batched meshes cannot receive CSM shadows. If `customDepthMaterial` lacks batch-aware vertex chunks (`#include <batching_vertex>`), batched meshes will either cast distorted shadows or collapse to `(0, 0, 0)` in depth maps. Furthermore, `three/addons/csm/CSM.js` does not function under `WebGPURenderer`.
4. *Conclusion*: The plan specifies two advanced features that conflict in shader compilation and data structures without defining their integration contract.

### Logic Chain 3: Texture Conversion Pipeline Failure
1. *Observation 1.3*: Phase 1 provides `tools/compress_textures.sh` with `set -euo pipefail` calling `toktx` directly. Codebase audit confirms 28 textures (including Matisse and Monet artwork) have dimensions that are NOT multiples of 4 (e.g., 2560×1191, 843×694).
2. *Technical Reality*: The Khronos `toktx` utility strictly enforces that input image dimensions must be multiples of 4 for block compression (BCn/ETC1S/UASTC/ASTC). When presented with an odd dimension, `toktx` exits with a non-zero error code.
3. *Failure Mode*: Under `set -euo pipefail`, the conversion script terminates upon the first non-multiple-of-4 image, blocking the entire asset pipeline. Furthermore, the plan fails to distinguish between padding (which corrupts UV bounds on 3D frames) and rescaling (which preserves normalized UV mapping).
4. *Conclusion*: The Phase 1 texture conversion pipeline is non-functional for production assets in its current specification.

### Logic Chain 4: In-Memory SPA OOM & Context Death
1. *Observation 1.4*: Section 5.1 (Phase 5) models its disposal engine on `main-RESORT.js:131-133`, which calls `renderer.dispose()`. Codebase inspection reveals anonymous event listeners in `input.js`, unmanaged `AnimationMixer`s in Airport/Cruise, and un-disposed HDR render targets in `EffectComposer`.
2. *Technical Reality*: In an SPA, calling `renderer.dispose()` destroys the WebGL context; repeated recreation rapidly triggers the browser limit (8–16 contexts), permanently disabling rendering. Additionally, un-stopped `AnimationMixer`s and un-removed window listeners keep entire 800k-triangle character rigs pinned in JavaScript heap memory.
3. *Failure Mode*: Navigating between 3 or 4 scenes in the modernized SPA will lead to an out-of-memory tab crash or `WebGL: CONTEXT_LOST_WEBGL`.
4. *Conclusion*: The Resort disposal pattern is insufficient for an SPA architecture. The renderer must be a persistent singleton, and disposal must systematically cover event listeners, animation mixers, and composer render targets.

### Logic Chain 5: Verification Deadlock & Refactoring Waste
1. *Observation 1.5*: Phase 1 produces `meshopt` + KTX2 assets that cannot be loaded by the Phase 1 engine. Phases 3 and 4 refactor monolithic scene files before the Phase 5 SPA architecture is established.
2. *Technical Reality*: Delivering compressed assets before the runtime has decoders prevents continuous integration and independent verification of Phase 1. Refactoring scene internals before establishing the `SceneBase` lifecycle contract forces a costly double refactor of 73,000 lines of code.
3. *Conclusion*: The 5-phase dependency order contains verification deadlocks and inefficient refactoring sequences.

---

## 3. Caveats

1. **WebGPU Standardization Velocity**: WebGPU and TSL are evolving rapidly across Three.js releases (r170 through r183). While node-based post-processing (`three/tsl`) is the designated future, `EffectComposer` remains the battle-tested solution for WebGL. The plan must choose a coherent strategy: either stick with `WebGLRenderer` + `EffectComposer` + `three/addons/csm/CSM.js`, OR fully commit to `WebGPURenderer` + `three/tsl` post-processing + `CSMShadowNode`. Mixing them is fatal.
2. **Rescaling vs Padding**: For decorative museum paintings (Matisse, Monet), bilinear or Lanczos rescaling to the nearest multiple of 4 ($844 \times 696$ instead of $843 \times 694$) causes an unnoticeable 0.1% aspect ratio change that preserves existing UV unwraps. For UI sprite sheets, padding is preferred to prevent bilinear bleeding. This distinction must be formalized in tooling.
3. **Automated Memory Profiling**: Fully proving zero memory leaks in an SPA requires end-to-end Playwright tests measuring heap size and WebGL buffer count across 10 consecutive scene hops. This can only be executed once the lifecycle manager is implemented.

---

## 4. Conclusion & Explicit Verdict

### Explicit Verdict: **REJECT**

While the Master Deliverable (`AUDIT_AND_MODERNIZATION_PLAN.md`) provides an outstanding, highly detailed empirical audit of scene bottlenecks (draw calls, texture VRAM, logarithmic depth buffer in Shinto, and canvas swizzling), its **architectural execution blueprint contains 5 critical feasibility flaws that will cause immediate build and runtime failures**:

1. **Render Pipeline Incompatibility**: Pairing `WebGPURenderer` with `EffectComposer` will crash at runtime.
2. **CSM / BatchedMesh Void**: Omitting `setupMaterial` and batch-aware custom depth materials will break shadows on batched props.
3. **Texture Script Fatal Exit**: `tools/compress_textures.sh` lacks dimension checking and will abort on 28 active project textures.
4. **SPA Lifecycle Context Loss & Leaks**: The proposed Resort disposal pattern destroys the WebGL context via `renderer.dispose()` and ignores anonymous listeners, animation mixers, and composer render targets.
5. **Phase Ordering Inversion**: Asset outputs cannot be verified in Phase 1, and scenes are scheduled to be refactored twice.

---

### Mandatory Actionable Amendments for Plan Approval

To achieve **APPROVAL**, the Plan Assembler must incorporate the following 5 concrete amendments into `AUDIT_AND_MODERNIZATION_PLAN.md`:

#### Amendment 1: Resolve Renderer & Post-Processing Pipeline Architecture
Choose and specify ONE coherent rendering pipeline architecture:
- **Option A (Recommended for 2026 Production Stability)**: Standardize on modernized `WebGLRenderer` (WebGL 2 native). Retain `EffectComposer`, `GTAOPass`, `UnrealBloomPass`, `LUTPass`, and `three/addons/csm/CSM.js`. Maintain WebGPU/TSL as an experimental sandbox branch.
- **Option B (Full WebGPU / TSL Modernization)**: Standardize on `WebGPURenderer`. Replace `EffectComposer` entirely with `three/tsl`'s `RenderPipeline` / `PostProcessing` (`pass(scene, camera)`, `bloom()`, `toneMapping()`). Replace `three/addons/csm/CSM.js` with `CSMShadowNode`. Eliminate all legacy GLSL passes.

#### Amendment 2: Define CSM + BatchedMesh Material Specification
Update Section 3.3 and Section 4.2 to explicitly specify:
1. Mandatory invocation of `csm.setupMaterial(material)` for all receiver materials used in `BatchedMesh`.
2. Construction of a batch-aware `customDepthMaterial` using `#include <batching_vertex>` for any `BatchedMesh` casting shadows with custom vertex shaders.
3. Shadow bounding box union calculation so CSM camera frustums properly encompass all instances in multi-geometry batches.

#### Amendment 3: Upgrade `tools/compress_textures.sh` with Dimension Pre-Processing
Update Section 3.2.2 with automated dimension normalization:
1. Integrate an ImageMagick (`convert`) or Python PIL pre-pass that detects odd or non-multiple-of-4 dimensions.
2. For environment and prop textures, rescale to nearest multiple of 4 (`width = round(w/4)*4, height = round(h/4)*4`) using Lanczos filtering to preserve normalized UV coordinates `[0.0, 1.0]`.
3. For UI sprite atlases, pad canvas with transparent margins.
4. Ensure `toktx` is only invoked once dimensions are guaranteed divisible by 4.

#### Amendment 4: Re-architect Scene Lifecycle & Disposer for SPA Longevity
Update Section 5.1 (Phase 5) to replace naive Resort disposal with an enterprise SPA lifecycle:
1. **Persistent Renderer Singleton**: The `WebGLRenderer` / `WebGPURenderer` canvas and context MUST be owned exclusively by `SceneManager` and NEVER disposed during scene transitions (`renderer.dispose()` forbidden in scene teardown).
2. **Global Event Unbinding**: Refactor `input.js` to store event listener references and expose an explicit `dispose()` method that removes all listeners from `window` and `document`.
3. **Animation Mixer Cleanup**: Explicitly call `mixer.stopAllAction()` and `mixer.uncacheRoot(root)` for all animated character rigs.
4. **Composer RenderTarget Disposal**: Explicitly dispose `EffectComposer` read/write targets, `GTAOPass` depth buffers, and bloom render buffers during unmount.
5. **Window Namespace Cleansing**: Explicitly delete global properties (`delete window.__resort`, `delete window.__cruise`).

#### Amendment 5: Re-sequence the 5-Phase Implementation Plan
Restructure the phase dependencies to eliminate verification deadlocks and double-refactoring:
- **Phase 1: Shared Loader Infrastructure & Runtime Verification Harness**  
  Integrate Three.js upgrade (r173+), `KTX2Loader`, `DRACOLoaderSingleton`, and `MeshoptDecoder` first so that any newly compressed assets can be immediately loaded and visually validated in the browser.
- **Phase 2: Offline Asset Compression Pipeline**  
  Run `pack_orm.py`, updated `compress_textures.sh` (with mult4 rescaling), and `optimize_glbs.sh`. Verify all outputs directly in the Phase 1 loader harness.
- **Phase 3: Centralized Engine Shell & SPA Lifecycle Framework**  
  Implement `SceneManager`, `SceneBase`, `SceneDisposer`, and persistent renderer singleton. Validate memory-flat scene swapping on baseline scenes (Resort and Beach) before heavy geometry refactoring.
- **Phase 4: Geometry & Draw Call Batching (`BatchedMesh`)**  
  Deploy `BatchedMesh` and static mesh merging within the established `SceneBase` structure.
- **Phase 5: Lighting, Shadows (CSM) & Post-Processing Fidelity**  
  Calibrate CSM, PBR materials, and unified post-processing on batched scenes with verified batch-depth materials.

---

## 5. Verification Method

To independently verify the observations and stress-test findings recorded in this report:

1. **Verify Non-Multiple-of-4 Textures in Codebase**:
   ```bash
   python3 -c "
   import os, struct
   def get_dim(p):
       with open(p, 'rb') as f: d = f.read(100)
       if d.startswith(b'\x89PNG\r\n\x1a\n'): return struct.unpack('>II', d[16:24])
       if d.startswith(b'\xff\xd8'):
           with open(p, 'rb') as f:
               f.seek(2); b = f.read(1)
               while b:
                   while b != b'\xff': b = f.read(1)
                   while b == b'\xff': b = f.read(1)
                   if b[0] in [0xc0, 0xc1, 0xc2]: f.read(3); return struct.unpack('>HH', f.read(4))[::-1]
                   else: l = struct.unpack('>H', f.read(2))[0]; f.seek(l-2, 1)
                   b = f.read(1)
       return None
   for r, _, files in os.walk('textures'):
       for f in files:
           if f.lower().endswith(('.jpg','.png')):
               p = os.path.join(r, f); sz = get_dim(p)
               if sz and (sz[0]%4!=0 or sz[1]%4!=0):
                   print(f'FAILS MULT-4: {p} ({sz[0]}x{sz[1]})')
   "
   # Confirms 28 textures fail the multiple-of-4 requirement, including cruise-monet and resort-matisse.
   ```

2. **Verify Lack of `setupMaterial` and `customDepthMaterial` in Master Deliverable**:
   ```bash
   grep -inE "setupMaterial|customDepthMaterial" .agents/teamwork/teamwork_worker_plan_assembler/AUDIT_AND_MODERNIZATION_PLAN.md
   # Returns 0 results.
   ```

3. **Verify Context Destruction in Resort Disposal**:
   ```bash
   sed -n '125,135p' main-RESORT.js | grep "renderer.dispose()"
   # Confirms renderer.dispose() is executed, destroying the WebGL rendering context.
   ```

4. **Verify Anonymous Non-Removable Event Listeners in Input**:
   ```bash
   grep -n "addEventListener" input.js
   # Confirms anonymous arrow functions bound to window without removeEventListener support.
   ```

5. **Verify Repository Immutability**:
   ```bash
   git status --porcelain
   # Confirms: only ?? .agents/ is present. Zero application source or asset files modified.
   ```

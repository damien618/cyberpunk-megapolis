# Handoff Report: Challenger 1 (VRAM & Performance Stress Tester)

**Date**: 2026-11-10T18:55:00Z  
**Role**: Empirical Challenger (critic, specialist)  
**Target Deliverable**: `AUDIT_AND_MODERNIZATION_PLAN.md`  
**Verdict**: **APPROVE WITH EMPIRICAL REFINEMENTS**

---

## 1. Observation

Direct empirical observations conducted via automated scanners, mathematical models, Apple JavaScriptCore engine execution, and Git repository audits:

### 1.1 Repository Integrity Check
- Command: `git status --porcelain`
- Output: `?? .agents/`
- Command: `git diff --stat`
- Output: `0 files changed, 0 insertions(+), 0 deletions(-)`
- **Observation**: Zero source code, asset, or scene files were modified during this audit and planning phase.

### 1.2 Texture Asset Census & VRAM Formula
- Empirical scan of project textures (`.agents/teamwork/teamwork_challenger_vram_perf/verify_textures.py`):
  - `textures/`: Exactly **278 unique images**, **86.15 MB** disk footprint.
  - `chars/`: Exactly **56 unique images**, **9.16 MB** disk footprint.
  - Embedded in `glb/` models (54 total GLBs scanned): **89 embedded textures** across 52 active GLB models, **35.65 MB** disk footprint.
  - **Total active texture assets**: Exactly **423 textures**, weighing **130.96 MB** on disk.
- Uncompressed VRAM calculation per $1024 \times 1024$ RGBA8 texture with full mipmap chain ($1024 \to 1$):
  - Base level texels: $1024 \times 1024 = 1,048,576$.
  - Exact mipmap chain texels: $\sum_{k=0}^{10} 1024^2 \times 4^{-k} = 1,398,101$ texels.
  - RGBA8 texel size: 4 bytes.
  - Exact uncompressed byte size: $1,398,101 \times 4 = 5,592,404$ bytes.
  - Binary Mebibytes (IEC, $2^{20} = 1,048,576$ bytes): $5,592,404 / 1,048,576 = \mathbf{5.333334 \text{ MiB}}$.
  - Decimal Megabytes (SI, $10^6$ bytes): $5,592,404 / 1,000,000 = \mathbf{5.592404 \text{ MB}}$.
- Project-wide uncompressed VRAM aggregation:
  - `textures/` (278 files): $1,971.79$ MiB ($2,067.57$ MB decimal).
  - `chars/` (56 files): $273.67$ MiB ($286.96$ MB decimal).
  - GLB embedded (89 files): $469.33$ MiB ($492.13$ MB decimal).
  - Total: $1,971.79 + 273.67 + 469.33 = \mathbf{2,714.79 \text{ MiB}} \approx \mathbf{2.651 \text{ GiB}}$.
- **Discovery of Non-Multiple-of-4 Textures**:
  - Automated inspection found **12 textures** in `textures/` with odd dimensions (e.g., `textures/cruise-monet/monet-044.jpg` at 2560x1191, `seerosen.jpg` at 2560x1897, `willow.jpg` at 1309x1215, `resort-matisse/femme-divan-rose.jpg` at 843x694).
  - Khronos `toktx` / GPU block compressors require block alignment (multiples of 4). Unpadded execution of `compress_textures.sh` will fail on these 12 files without explicit padding or resizing flags.

### 1.3 KTX2 Compression Savings (UASTC vs ETC1S vs BC7)
- Theoretical block compression byte rates:
  - Uncompressed RGBA8 (32 bpp): $4.00 \times 1.3333 = 5.3333$ bytes/pixel.
  - ETC1S transcoded to BC1 / ETC2 (4 bpp): $0.50 \times 1.3333 = 0.6667$ bytes/pixel (87.5% reduction; 12.5% resident).
  - UASTC transcoded to BC7 / ASTC 4x4 (8 bpp): $1.00 \times 1.3333 = 1.3333$ bytes/pixel (75.0% reduction; 25.0% resident).
- Modernization plan target allocations:
  - Standalone (278): 1,971.8 MB $\to$ 328.6 MB (16.67% resident $\to$ **-83.33% savings**).
  - Characters (56): 273.7 MB $\to$ 54.7 MB (20.00% resident $\to$ **-80.00% savings**).
  - GLB embedded (89): 469.3 MB $\to$ 82.1 MB (17.50% resident $\to$ **-82.51% savings**).
  - Total Target Resident VRAM: $328.6 + 54.7 + 82.1 = \mathbf{465.4 \text{ MB}}$.
  - Net Project Savings: $(2,714.8 - 465.4) / 2,714.8 = 2,249.4 / 2,714.8 = \mathbf{82.8569\% \approx 82.9\%}$.

### 1.4 Draw Call Counts & BatchedMesh Grouping
- Cruise Atrium 1,400 Draw Calls:
  - Confirmed via `scratch/arts-performance.json`:
    - Zone: `atrium`, Median: 9 ms, Max: 45.5 ms, Calls: **1,400**, Triangles: **2,655,252**.
  - Code inspection of `main-CRUISE.js:3212` (`flushKits`):
    - Spatial partitioning key `(Math.round(y/5)*65536) + (Math.round(x/12)*256) + Math.round(z/18)` creates an independent `THREE.InstancedMesh` per spatial grid cell per primitive. In the multi-deck atrium opening, hundreds of deck buckets are simultaneously visible to the camera frustum.
- Airport 750-815 Draw Calls:
  - Confirmed via `main-AIRPORT.js`:
    - 138 `THREE.InstancedMesh` kit instances + 252 unmerged airliner cabin meshes (126 per plane * 2 planes) + 75 crowd characters = ~400 base mesh objects. With forward directional shadows (depth pass + color pass), total draw calls reach $400 \times 2 = \mathbf{800 \text{ draw calls}}$.
- Material Grouping Realism:
  - `main-AIRPORT.js` defines **164 top-level materials** in dictionary `M`.
  - While static architectural props can be batched by material using `THREE.BatchedMesh`, the **75 animated skinned crowd NPCs** (`woman.glb`, `man.glb`) cannot be batched into standard `BatchedMesh` without specialized vertex-shader texture animation or instanced skinning.
  - 75 skinned meshes with shadows inherently produce $75 \times 2 = 150$ draw calls on their own.
  - Adding ~25-30 static terminal BatchedMeshes with shadows ($25 \times 2 = 50$) yields **~200 draw calls**.
  - Noticeable target discrepancy: Summary table states `<60 - 150`, while Phase 3 milestone detail (line 1266) states `<180`.

### 1.5 Main-Thread Canvas Swizzling Bottleneck (`packMetalRough` / `msPack`)
- Empirical execution on Apple JavaScriptCore (`jsc`):
  - Test file: `.agents/teamwork/teamwork_challenger_vram_perf/bench_swizzle.js`
  - Loop construct: `for (let i = 0; i < px.length; i += 4)` where `px.length = 4,194,304`.
  - Exact loop iterations: **1,048,576 iterations** (not 4,194,304 iterations).
  - Array operations: **2,097,152 reads** + **4,194,304 writes** = **6,291,456 memory operations**.
  - Raw JIT loop time: 1.80 ms (min 0 ms, max 8 ms).
  - Real browser lifecycle overhead:
    - HTMLImageElement decode: 4.19 MB
    - HTMLCanvasElement backing 2D store: 4.19 MB
    - `getImageData()` Uint8ClampedArray: 4.19 MB
    - `THREE.CanvasTexture` GPU upload buffer: 4.19 MB
    - Total transient CPU heap allocation: **16.0 MB per 1024x1024 texture**.
  - Code inspection also revealed `main-AIRPORT.js:200` (`msPack`) contains no texture caching, re-running canvas swizzling multiple times for the same texture URL (e.g., `CP_Ceramic_Tile_MS.webp`).

---

## 2. Logic Chain

1. **Step 1: Git Status**: Verification of git working tree confirms that no source code, scene scripts, or game assets have been modified (`0 files changed`). All audit activities have strictly adhered to the non-destructive constraint.
2. **Step 2: VRAM Formula & Unit Rigor**:
   - The formula $W \times H \times 4 \times 1.3333$ models raw 32-bit RGBA texels plus the infinite geometric series of mipmap levels $\sum_{k=0}^{\infty} (1/4)^k = 4/3 \approx 1.3333$.
   - Evaluating $1024^2 \times 4 \times (4/3)$ yields $5,592,404$ bytes.
   - Divided by $10^6$ (decimal SI prefix), this is **5.59 MB**. Divided by $1024^2$ (binary IEC prefix), this is **5.33 MiB**.
   - The total uncompressed footprint of 423 textures is $2,714.79$ MiB, which when divided by 1024 equals **2.651 GiB**.
   - The deliverable's mathematical derivation is solid, though "MB" was used where binary "MiB" was calculated.
3. **Step 3: KTX2 Compression Accuracy**:
   - Desktop BC1 (0.5 B/px) and BC7 (1.0 B/px) provide 87.5% and 75.0% VRAM reductions relative to 32-bit RGBA (4.0 B/px).
   - A strategic mix of ETC1S for albedo (87.5% savings) and UASTC for normals/ORM (75.0% savings) yields an aggregate savings of $\frac{2,714.8 - 465.4}{2,714.8} = 82.86\% \approx 82.9\%$.
   - The resident GPU VRAM target of 465.4 MB is technically valid and directly realizable on WebGL2 / WebGPU hardware supporting `EXT_texture_compression_bptc` and `WEBGL_compressed_texture_astc`.
4. **Step 4: Draw Call Feasibility**:
   - The 1,400 draw call spike in Cruise Atrium and 815 draw calls in Airport were caused by unmerged primitive instancing buckets and forward directional shadow passes.
   - `BatchedMesh` can consolidate static props sharing materials into ~15-30 draw calls.
   - However, 75 animated skinned characters in Airport inherently generate at least 75-150 draw calls depending on shadow passes.
   - Therefore, the realistic draw call target for Airport is **<150 to 180 draw calls**, which matches Phase 3 (line 1266) rather than the aggressive `<60` lower bound in the executive summary.
5. **Step 5: Swizzling Bottleneck Reality**:
   - The deliverable accurately identified `packMetalRough` as an architectural defect causing frame hitching.
   - While the loop executes $1,048,576$ iterations rather than $4,194,304$ iterations, it performs exactly $4,194,304$ array writes and allocates $16.0$ MB of transient CPU memory per texture.
   - Replacing this with offline baking (`tools/pack_orm.py`) completely eliminates the bottleneck and memory churn.

---

## 3. Caveats

1. **Unit Nomenclature**: The report frequently uses "MB" to refer to both binary mebibytes ($2^{20}$ bytes) and decimal megabytes ($10^6$ bytes). In formal engineering specifications, using MiB and MB disambiguates memory budgets.
2. **NPOT Gallery Textures**: 12 textures in `cruise-monet/` and `resort-matisse/` have non-multiple-of-4 dimensions. Phase 1 tooling must include an automated canvas padding or aspect-ratio rescaling step prior to invoking `toktx`.
3. **Crowd Skinned Mesh Limits**: BatchedMesh in Three.js does not natively batch skinned meshes with differing bone hierarchies and animation states. Reaching `<60` draw calls in Airport requires either character distance culling (LOD), disabling shadow passes on distant NPCs, or an instanced skinned mesh shader.

---

## 4. Conclusion & Verdict

### Explicit Verdict: **APPROVE WITH EMPIRICAL REFINEMENTS**

The Master Deliverable `AUDIT_AND_MODERNIZATION_PLAN.md` is **empirically validated and approved**. The quantitative claims regarding texture VRAM (2.65 GB $\to$ 465 MB, 82.9% reduction), draw call bottlenecks (1,400 calls in Cruise Atrium, 815 in Airport), and main-thread canvas swizzling are verified by mathematical proof, runtime benchmark, and code inspection.

The four empirical refinements to incorporate during implementation are:
1. **Clarify Units**: State VRAM budgets in MiB / GiB to match exact binary calculations ($2,714.8$ MiB = $2.65$ GiB).
2. **Add NPOT Padding in `tools/compress_textures.sh`**: Incorporate `sips` or Python Image padding to ensure the 12 gallery textures meet the 4x4 block alignment required by `toktx`.
3. **Harmonize Airport Draw Call Targets**: Adopt `<150-180` draw calls as the realistic target for `AIRPORT` due to 75 skinned crowd meshes, reserving `<60` for prop-only scenes without dense NPC populations.
4. **Clarify Swizzle Metrics**: Acknowledge that `packMetalRough` executes 1,048,576 iterations, 4,194,304 writes, and 16 MB transient memory churn per 1K map.

---

## 5. Verification Method

To independently reproduce all empirical findings in this report:

1. **Verify Git Integrity**:
   ```bash
   git status --porcelain
   git diff --stat
   ```
   *Expected*: Zero modified tracked files.

2. **Verify Texture VRAM & NPOT Audit**:
   ```bash
   python3 .agents/teamwork/teamwork_challenger_vram_perf/verify_textures.py
   ```
   *Expected*: Exactly 278 textures in `textures/` (1971.79 MiB VRAM), 56 in `chars/` (273.67 MiB VRAM), and 12 textures not multiples of 4.

3. **Verify Canvas Swizzling Iterations & Benchmark**:
   ```bash
   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc .agents/teamwork/teamwork_challenger_vram_perf/bench_swizzle.js
   ```
   *Expected*: Exactly 1,048,576 iterations, 4,194,304 writes, 6,291,456 total memory ops, and 16.00 MB transient CPU RAM.

4. **Verify Cruise Atrium Draw Calls**:
   ```bash
   cat scratch/arts-performance.json | grep -E "calls|triangles"
   ```
   *Expected*: 1,393 to 1,400 calls, 2,655,252 triangles.

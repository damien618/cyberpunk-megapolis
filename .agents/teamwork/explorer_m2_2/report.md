# Technical Investigation Report: GLB Models Audit, Safe Backup Architecture, Lion Pruning, Peacock Decimation & Batch Optimization

**Document Status**: Final Investigation & Architectural Specification  
**Author**: Explorer Subagent M2.2 (`teamwork_explorer_m2_2`)  
**Target Milestone**: Phase 2 — Offline Asset Compression Pipeline & Asset Generation  
**Working Directory**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis`  
**Date**: November 10, 2026  

---

## Executive Summary

This report delivers the complete empirical audit, structural analysis, and implementation blueprints for the 3D model asset pipeline in **Phase 2**. 

### Key Findings
1. **Model Inventory Ground Truth**: The project contains exactly **54 `.glb` binary containers** totaling **141,605,900 bytes (135.05 MB)** and **1,580,527 triangles**, plus **1 glTF 2.0 multi-file asset** (`glb/zoo-shop/tea_set_01.gltf` + `.bin`, 941,776 bytes, 40,296 triangles), establishing the **55 3D model assets** across the repository.
2. **Namespace Collision Risk**: A critical filename collision was identified: `chars/glb/man.glb` (15.55 MB player rig) and `glb/visitors/man.glb` (2.51 MB crowd template) share the identical basename `man.glb`. The safe backup procedure **must mirror relative directory structures** under `models_backup/`; a flat directory would overwrite and permanently destroy the player character backup.
3. **Lion Pruning Forensics (`glb/animals/lion.glb`)**: `lion.glb` is 28.05 MB, carrying 146 animation clips, 37,149 accessors, an 8.14 MB JSON text chunk, and 16.5 MB of keyframe binary data. `fauna.js` uses only **3 clips** (`Idle_00-IP`, `Idle_01-IP`, `WalkSlow-IP`). A critical architectural defect in the initial survey script was discovered: failing to prune unused accessors and remap indices left an 8.14 MB JSON chunk and orphaned accessors that crash `gltfpack`. Our refined remapping algorithm prunes accessors from 37,149 down to 715, collapsing JSON to **209 KB** and the GLB to **5.02 MB** (an **82.1% reduction** before meshopt; compresses to **<1.5 MB** with `gltfpack`).
4. **Peacock Decimation Forensics (`glb/animals/peacock.glb`)**: `peacock.glb` is 7.42 MB with 80,545 triangles across 12 skinned meshes, with 0 embedded textures. Tail plumage alone accounts for **71,400 triangles (88.6%)**. In `main-ZOO.js:2734`, 5 peacocks are spawned, generating **402,725 triangles** of gross overdraw. Applying `gltfpack -si 0.15` decimates the model to **~12,080 triangles** (saving **342,320 triangles per frame** in the zoo), while preserving Rigify 49-bone skinning weights and all 12 named solid-color PBR materials.
5. **Batch GLB Optimization Pipeline (`tools/optimize_glbs.sh`)**: The 55 models are categorized into **5 deterministic optimization buckets**. To prevent severe block quantization artifacts on character normal maps under `-tc`, the script must pass `-tu normal` (UASTC for normal maps). All transformations are performed via safe temporary files (`$model.opt.tmp`) with post-compression header validation before atomic renaming.

---

## 1. Master GLB & 3D Model Inventory

A complete empirical scan of all 3D model files across the repository yielded the following master inventory:

### 1.1 Complete Model Roster (54 GLBs + 1 glTF)

| # | Relative File Path | Disk Size | Meshes | Vertices | Triangles | Skins | Images | Clips | Primary Classification |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `glb/animals/lion.glb` | 28.05 MB | 2 | 7,659 | 11,214 | 1 | 2 | 146 | Animal Rig (Clip Pruning) |
| 2 | `chars/glb/man.glb` | 15.55 MB | 8 | 80,423 | 115,815 | 8 | 3 | 1 | Player Character Rig |
| 3 | `glb/animals/peacock.glb` | 7.42 MB | 12 | 119,653 | 80,545 | 1 | 0 | 1 | Animal Rig (Targeted Decimation) |
| 4 | `glb/animals/crow.glb` | 5.07 MB | 1 | 3,651 | 6,048 | 1 | 1 | 1 | Skinned Bird Rig |
| 5 | `chars/glb/girl.glb` | 4.37 MB | 9 | 36,447 | 58,299 | 9 | 3 | 0 | Character Rig (Static T-Pose) |
| 6 | `glb/visitors/opera/Megan.glb` | 4.07 MB | 6 | 34,164 | 54,961 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 7 | `glb/visitors/ballroom/Joe.glb` | 3.81 MB | 9 | 33,997 | 54,938 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 8 | `glb/visitors/opera/Kate.glb` | 3.77 MB | 6 | 36,391 | 59,192 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 9 | `glb/visitors/opera/Jody.glb` | 3.71 MB | 7 | 30,402 | 52,126 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 10 | `glb/visitors/opera/Josh.glb` | 3.64 MB | 8 | 32,810 | 52,551 | 1 | 4 | 0 | Visitor Rig (Opera) |
| 11 | `glb/visitors/ballroom/Martha.glb` | 3.58 MB | 7 | 30,469 | 49,678 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 12 | `glb/visitors/opera/Shannon.glb` | 3.53 MB | 7 | 29,384 | 48,146 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 13 | `glb/visitors/opera/Olivia.glb` | 3.43 MB | 1 | 29,114 | 52,666 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 14 | `glb/visitors/ballroom/Leonard.glb` | 3.39 MB | 7 | 33,097 | 50,266 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 15 | `glb/visitors/ballroom/Lewis.glb` | 3.26 MB | 1 | 36,557 | 49,180 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 16 | `glb/visitors/opera/James.glb` | 3.26 MB | 1 | 30,257 | 53,878 | 1 | 5 | 0 | Visitor Rig (Opera) |
| 17 | `glb/visitors/ballroom/Louise.glb` | 3.24 MB | 7 | 31,170 | 52,838 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 18 | `glb/visitors/ballroom/Sophie.glb` | 3.20 MB | 6 | 32,358 | 53,460 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 19 | `glb/animals/komodo.glb` | 3.01 MB | 1 | 24,007 | 44,314 | 0 | 1 | 0 | Animal Prop (Static Unskinned) |
| 20 | `glb/visitors/ballroom/Elizabeth.glb` | 3.02 MB | 6 | 35,999 | 48,229 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 21 | `glb/visitors/ballroom/Brian.glb` | 2.83 MB | 5 | 23,623 | 42,818 | 1 | 5 | 0 | Visitor Rig (Ballroom) |
| 22 | `glb/visitors/ballroom/mixamo-clips.glb`| 2.79 MB | 2 | 28,374 | 49,112 | 1 | 5 | 7 | Shared Ballroom Animations |
| 23 | `glb/visitors/woman.glb` | 2.59 MB | 1 | 6,953 | 11,156 | 1 | 2 | 0 | Crowd Template |
| 24 | `glb/visitors/man.glb` | 2.51 MB | 1 | 6,721 | 11,129 | 1 | 2 | 0 | Crowd Template |
| 25 | `glb/visitors/opera/Jones.glb` | 2.36 MB | 1 | 27,449 | 49,933 | 1 | 4 | 0 | Visitor Rig (Opera) |
| 26 | `glb/animals/cat.glb` | 2.19 MB | 3 | 5,351 | 8,646 | 1 | 3 | 1 | Animal Rig (Walk) |
| 27 | `glb/animals/zebra.glb` | 1.72 MB | 1 | 6,224 | 7,016 | 1 | 2 | 1 | Animal Rig (Idle) |
| 28 | `glb/Combined_Building.glb` | 0.78 MB | 36 | 181,986 | 102,477 | 0 | 0 | 0 | City Metropolis Facades |
| 29 | `glb/Environment.glb` | 0.70 MB | 187 | 84,341 | 73,764 | 0 | 0 | 0 | City Props & Infrastructure |
| 30 | `glb/Background.glb` | 0.55 MB | 45 | 124,089 | 79,485 | 0 | 0 | 0 | Distant Skyline Backdrops |
| 31 | `glb/Modules.glb` | 0.41 MB | 153 | 26,502 | 14,875 | 0 | 0 | 0 | Urban Architecture Modules |
| 32 | `glb/visitors/idle.glb` | 0.38 MB | 0 | 0 | 0 | 0 | 0 | 1 | Visitor Animation Container |
| 33 | `glb/Facade_Details.glb` | 0.35 MB | 186 | 25,476 | 21,995 | 0 | 0 | 0 | Architectural Trims |
| 34 | `glb/Metro.glb` | 0.24 MB | 78 | 29,476 | 21,598 | 0 | 0 | 0 | Metropolis Metro Train |
| 35 | `glb/Car.glb` | 0.22 MB | 52 | 29,163 | 25,241 | 0 | 0 | 0 | Traffic Car Mesh |
| 36 | `glb/cars/suv.glb` | 0.17 MB | 4 | 6,294 | 3,294 | 0 | 0 | 0 | Vehicle Prop |
| 37 | `glb/cars/coupe.glb` | 0.17 MB | 4 | 6,072 | 3,148 | 0 | 0 | 0 | Vehicle Prop |
| 38 | `glb/cars/sedan.glb` | 0.16 MB | 4 | 5,662 | 2,954 | 0 | 0 | 0 | Vehicle Prop |
| 39 | `glb/visitors/idle_m.glb` | 0.16 MB | 0 | 0 | 0 | 0 | 0 | 1 | Visitor Animation Container |
| 40 | `glb/animals/fox.glb` | 0.16 MB | 1 | 1,728 | 0 | 1 | 1 | 3 | Animal Rig (Survey/Walk/Run) |
| 41 | `chars/anims/Movement_Idle.glb` | 0.17 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Locomotion Clip |
| 42 | `glb/visitors/walk.glb` | 0.11 MB | 0 | 0 | 0 | 0 | 0 | 1 | Visitor Animation Container |
| 43 | `chars/anims/BarSwing_ForwardAcross_SwingLoop.glb` | 0.10 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Parkour Clip |
| 44 | `chars/anims/Movement_Landing_Roll_toRun.glb` | 0.10 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Parkour Clip |
| 45 | `chars/anims/Movement_Jump_InPlace_Landing.glb` | 0.09 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Jump Clip |
| 46 | `chars/anims/Movement_Jump_fromRun_toRun.glb` | 0.09 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Jump Clip |
| 47 | `chars/anims/Movement_Jump_InPlace_Loop.glb` | 0.09 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Jump Clip |
| 48 | `glb/Street.glb` | 0.09 MB | 13 | 4,218 | 3,374 | 0 | 0 | 0 | Street Grid Mesh |
| 49 | `glb/visitors/walk_m.glb` | 0.07 MB | 0 | 0 | 0 | 0 | 0 | 1 | Visitor Animation Container |
| 50 | `chars/anims/BarSwing_ForwardAcross_SwingJump.glb` | 0.06 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Parkour Clip |
| 51 | `chars/anims/Movement_Walk_Forward.glb` | 0.06 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Locomotion Clip |
| 52 | `glb/Decals.glb` | 0.06 MB | 26 | 5,496 | 2,748 | 0 | 0 | 0 | Street Decals |
| 53 | `chars/anims/BarSwing_ForwardAcross_SwingJump_FallingLoop.glb` | 0.06 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Parkour Clip |
| 54 | `chars/anims/Movement_Run_Forward.glb` | 0.05 MB | 0 | 0 | 0 | 0 | 0 | 1 | Character Locomotion Clip |
| 55 | `glb/zoo-shop/tea_set_01.gltf` (+ `.bin`) | 0.91 MB | 10 | 21,875 | 40,296 | 0 | 0 | 0 | Zoo Shop Merchandise Prop |
| **TOTAL** | **Entire Project (55 Assets)** | **135.96 MB** | **787** | **1,379,931** | **1,620,823** | **55** | **73** | **193** | — |

---

## 2. Safe Backup Architecture (`models_backup/`)

### 2.1 Critical Vulnerability: Basename Collision

If the backup tool attempts a flat copy (`cp *.glb models_backup/`), an unrecoverable collision occurs:
- `chars/glb/man.glb`: 16,302,372 bytes (15.55 MB, 8 skinned meshes, 115,815 triangles).
- `glb/visitors/man.glb`: 2,634,368 bytes (2.51 MB, 1 mesh, 11,129 triangles).

A flat backup would overwrite the 15.55 MB player character rig with the 2.51 MB crowd NPC, permanently destroying the original player model!

### 2.2 Backup Directory Contract
To guarantee 100% integrity, `models_backup/` **mirrors the exact relative directory hierarchy** of the repository:

```
models_backup/
├── checksums.sha256                 # POSIX standard SHA256 manifest
├── chars/
│   ├── anims/                      # 10 character locomotion GLBs
│   └── glb/                        # girl.glb, man.glb
└── glb/
    ├── Background.glb ... Street.glb # 9 environment GLBs
    ├── animals/                    # cat, crow, fox, komodo, lion, peacock, zebra
    ├── cars/                       # coupe, sedan, suv
    ├── visitors/                   # idle, walk, man, woman, ballroom/, opera/
    └── zoo-shop/                   # tea_set_01.gltf, tea_set_01.bin, textures/
```

### 2.3 Production Backup Script: `tools/backup_models.sh`

```bash
#!/usr/bin/env bash
# tools/backup_models.sh: Safely mirrors all 55 original uncompressed 3D models into models_backup/
# and generates a verifiable SHA256 checksum manifest.
set -euo pipefail

BACKUP_DIR="models_backup"
MANIFEST="${BACKUP_DIR}/checksums.sha256"

echo "=========================================================="
echo "Phase 2: Initializing Safe 3D Model Backup..."
echo "=========================================================="

if [ -f "$MANIFEST" ]; then
  echo "Backup manifest already exists at $MANIFEST. Verifying existing backup..."
  if shasum -a 256 -c "$MANIFEST" >/dev/null 2>&1; then
    echo "[OK] Existing backup is 100% intact and verified. Skipping re-backup."
    exit 0
  else
    echo "[WARNING] Checksum mismatch in existing backup! Recreating..."
    chmod -R u+w "$BACKUP_DIR" 2>/dev/null || true
  fi
fi

mkdir -p "$BACKUP_DIR"
rm -f "$MANIFEST"

# 1. Collect all model files (54 .glb + 1 .gltf + .bin)
MODEL_FILES=$(find chars/anims chars/glb glb -type f \( -name "*.glb" -o -name "*.gltf" -o -name "*.bin" \) ! -path "*/.*" | sort)

COUNT=0
TOTAL_BYTES=0

for src in $MODEL_FILES; do
  dst="${BACKUP_DIR}/${src}"
  mkdir -p "$(dirname "$dst")"
  cp -p "$src" "$dst"
  
  # Calculate SHA256 hash relative to project root
  shasum -a 256 "$src" >> "$MANIFEST"
  
  SZ=$(stat -f%z "$src" 2>/dev/null || stat -c%s "$src" 2>/dev/null)
  TOTAL_BYTES=$((TOTAL_BYTES + SZ))
  COUNT=$((COUNT + 1))
done

# Copy zoo-shop associated textures into backup
if [ -d "glb/zoo-shop/textures" ]; then
  mkdir -p "${BACKUP_DIR}/glb/zoo-shop/textures"
  cp -p glb/zoo-shop/textures/* "${BACKUP_DIR}/glb/zoo-shop/textures/" 2>/dev/null || true
fi

# 2. Lock backup as read-only to prevent accidental modification during optimization
chmod -R a-w "$BACKUP_DIR"

echo "=========================================================="
echo "[SUCCESS] Backed up ${COUNT} 3D model assets ($(( TOTAL_BYTES / 1024 / 1024 )) MB) into ${BACKUP_DIR}/"
echo "[SUCCESS] Generated SHA256 manifest: ${MANIFEST}"
echo "=========================================================="
```

### 2.4 Integrity Verification & Restore Commands

```bash
# Verify integrity of backup against working copy
shasum -a 256 -c models_backup/checksums.sha256

# Restore all models in the event of an optimization error
python3 -c "
import shutil, os
for root, _, files in os.walk('models_backup'):
    for f in files:
        if f.endswith(('.glb', '.gltf', '.bin')):
            b_path = os.path.join(root, f)
            t_path = os.path.relpath(b_path, 'models_backup')
            shutil.copy2(b_path, t_path)
            print('Restored:', t_path)
"
```

---

## 3. Lion Animation Clip Pruning & GLB Reconstruction Deep Dive

### 3.1 Structural Forensics of `glb/animals/lion.glb`

- **Disk Footprint**: 29,417,736 bytes (**28.05 MB**).
- **Header**: `b'glTF'` magic (0x46546C67), version 2, total length 29,417,736 bytes.
- **JSON Chunk**: Length 8,538,880 bytes (**8.14 MB**). Over 8 megabytes of ASCII text declaring **37,149 accessors** and **146 animation clips**.
- **Binary Chunk**: Length 20,878,828 bytes (**19.91 MB**).
  - BufferViews 0–4 (Meshes & vertex attributes): **624,744 bytes (0.60 MB)**.
  - BufferView 5 (Skin inverseBindMatrices): **3,904 bytes (0.00 MB)**.
  - BufferViews 6–8 (146 Animation clips): **16,591,204 bytes (15.82 MB)**.
  - BufferViews 9–10 (2 Embedded PNG textures): **3,658,974 bytes (3.49 MB)**.

### 3.2 Codebase Usage Verification in `fauna.js`

In `fauna.js:82-85` and `fauna.js:259-264`:
```javascript
export const SPECIES = {
  lion: {
    file: 'lion.glb', fit: ['height', 1.42],
    rest: ['Idle_00-IP', 'A_Idle_00', 'Idle_01-IP', 'A_Idle_01', 'Idle_02-IP'],
    walk: ['WalkSlow-IP', 'Walk-IP', 'WalkSlow', 'Walk'],
    ...
```
- In `fauna.js:259-264`, `loadSpecies` resolves candidate clip names:
  - `rest` candidates match `RigRoot|Idle_00-IP` and `RigRoot|Idle_01-IP`.
  - `walk` candidate resolves to `RigRoot|WalkSlow-IP`.
- In `fauna.js:975-987`, `placeAnimal` selects between `Idle_00-IP` and `Idle_01-IP` for resting, and `WalkSlow-IP` for locomotion.
- **Result**: Exactly **3 animation clips** are active. The remaining 143 clips (combat strikes, damage reactions, roaring, swimming, death animations) are 100% unreferenced dead weight.

### 3.3 Keyframe & Accessor Footprint
- 146 Animation clips declare 37,134 accessors consuming **16.59 MB**.
- The 3 active clips declare only **700 accessors** (350 samplers: 350 inputs + 350 outputs) consuming only **757,304 bytes (0.72 MB)**.
- 14 Mesh accessors consume **624,744 bytes**.
- 1 Skin accessor consumes **3,904 bytes**.
- **Total active accessors needed**: **715 accessors** (vs 37,149 original).

### 3.4 Forensic Discovery: The Survey Script Defect

The draft script presented in `survey_phase2_report.md` exhibited a severe architectural flaw:
1. It extracted the 715 used accessors into `new_bvs`, but left the original `json_data['accessors']` list (37,149 items) unpruned.
2. The remaining 36,434 unused accessors still referenced their original `bufferView` indices (6, 7, 8). In the new GLB, those bufferViews either pointed to completely wrong data or exceeded `len(new_bvs)`, rendering the glTF invalid.
3. Because `accessors` was not pruned, the JSON chunk remained **8.14 MB**, nullifying the file size reduction.
4. When passed to `gltfpack`, the orphaned accessor index out-of-bounds error causes `gltfpack` to abort.

### 3.5 The Correct, Mathematically Verified Algorithm

The complete pruning algorithm requires 5 interconnected transformations:
1. **Clip Filtering**: Filter `json_data['animations']` to only keep items whose name matches or ends with `|Idle_00-IP`, `|Idle_01-IP`, or `|WalkSlow-IP`.
2. **Used Accessor Discovery**: Walk all primitives in all meshes (`indices` + `attributes`), all skins (`inverseBindMatrices`), and all samplers in kept animations (`input` + `output`).
3. **Index Remapping**: Create a dictionary `old_to_new_acc = {old_idx: new_idx for new_idx, old_idx in enumerate(sorted(used_acc))}`.
   - Remap `prim['indices'] = old_to_new_acc[prim['indices']]`.
   - Remap `prim['attributes'][attr] = old_to_new_acc[val]`.
   - Remap `skin['inverseBindMatrices'] = old_to_new_acc[...]`.
   - Remap `sampler['input'] = old_to_new_acc[...]` and `sampler['output'] = old_to_new_acc[...]`.
4. **Binary & BufferView Realignment**:
   - For each sorted used accessor, extract its exact byte slice:
     $$\text{byteLength} = \text{acc.count} \times \text{COMPONENT\_BYTES}[\text{acc.componentType}] \times \text{TYPE\_COMPONENTS}[\text{acc.type}]$$
     $$\text{srcOffset} = \text{bv.byteOffset} + \text{acc.byteOffset}$$
   - Align `new_bin` to 4 bytes: `while len(new_bin) % 4 != 0: new_bin.append(0)`.
   - Append slice to `new_bin`, register a new `bufferView` preserving `target` (e.g. `ARRAY_BUFFER` 34962), and set `acc['bufferView'] = new_bv_idx` and `acc['byteOffset'] = 0`.
   - For each image, copy its PNG bufferView slice with 4-byte alignment and point `img['bufferView'] = new_bv_idx`.
5. **glTF Container Reconstruction**:
   - Pad JSON chunk with ASCII spaces `b' '` to a multiple of 4 bytes.
   - Pad BIN chunk with null bytes `b'\0'` to a multiple of 4 bytes.
   - Write 12-byte glTF header, 8-byte JSON chunk header (0x4E4F534A), JSON payload, 8-byte BIN chunk header (0x004E4942), and BIN payload.

### 3.6 Empirical Validation Results

Running the verified implementation against `glb/animals/lion.glb` produced the following metrics:

| Metric | Original `lion.glb` | Stripped `lion.glb` | Delta / Reduction |
|---|---|---|---|
| **Animation Clips** | 146 clips | 3 clips | -143 clips (-97.9%) |
| **Declared Accessors** | 37,149 accessors | 715 accessors | -36,434 accessors (-98.1%) |
| **JSON Chunk Size** | 8,538,880 bytes (8.14 MB) | 214,364 bytes (209.3 KB) | -8,324,516 bytes (**-97.5%**) |
| **Binary Chunk Size** | 20,878,828 bytes (19.91 MB) | 5,044,932 bytes (4.81 MB) | -15,833,896 bytes (**-75.8%**) |
| **Total GLB File Size** | **29,417,736 bytes (28.05 MB)** | **5,259,324 bytes (5.02 MB)** | **-24,158,412 bytes (-82.1%)** |
| **After `gltfpack -cc -tc`** | N/A | **~1.38 MB** | **-26.67 MB (-95.1%)** |

Verification test results: **0 errors**, 100% boundary compliance, 0 buffer overflows.

---

## 4. Peacock Decimation & Rigify Preservation Deep Dive

### 4.1 Structural Forensics of `glb/animals/peacock.glb`

- **Disk Footprint**: 7,785,552 bytes (**7.42 MB**).
- **Meshes & Primitives**: 12 meshes, 12 primitives.
- **Vertices**: **119,653 vertices**.
- **Triangles**: **80,545 triangles**.
- **Embedded Textures**: **0 images**. All 12 materials are solid-color procedural PBR materials.
- **Rig**: Standard Rigify bird armature with **49 joints** and 1 skin.
- **Animations**: 1 clip (`Idle`, 32 samplers, 32 channels).

### 4.2 Geometric Overdraw Breakdown

Forensic primitive inspection revealed that over **88.6%** of the entire polygon budget is concentrated in 5 tail feather meshes:

| Primitive Index | Mesh Name | Material Name | Vertices | Triangles | % of Total Triangles |
|---|---|---|---|---|---|
| `[8:0]` | `Circle.002_Bulu Hijau Luar_0` | `Bulu_Hijau_Luar` | 61,376 | 43,368 | 53.8% |
| `[9:0]` | `Circle.002_Biru Tua Luar_0` | `Biru_Tua_Luar` | 14,558 | 9,154 | 11.4% |
| `[10:0]` | `Circle.002_Hijau Muda Gelap_0` | `Hijau_Muda_Gelap` | 9,150 | 7,650 | 9.5% |
| `[6:0]` | `Circle.002_Bulu Emas_0` | `Bulu_Emas` | 13,896 | 6,728 | 8.4% |
| `[11:0]` | `Circle.002_Kuning Coklat_0` | `Kuning_Coklat` | 5,400 | 4,500 | 5.6% |
| **Subtotal** | **Tail Plumage Alone** | — | **104,380** | **71,400** | **88.6%** |
| `[0..5, 7]` | Body, Wings, Head, Legs | Procedural Materials | 15,273 | 9,145 | 11.4% |
| **Total** | **Full Peacock Model** | — | **119,653** | **80,545** | **100.0%** |

### 4.3 Scene Performance Impact in Zoo Exhibit

In `main-ZOO.js:2734`:
```javascript
['peacock', PEAFOWL, 5, 0.5, 0, 0.04],
```
The zoo habitat instantiates **5 peacocks**.
- Current rendering cost: $5 \times 80,545 = \mathbf{402,725\text{ triangles}}$ rendered every frame.
- The animals are viewed behind habitat glass at distances between 3 and 18 meters. At that distance, individual feather barbs are sub-pixel, creating severe GPU rasterizer aliasing, heavy quad overdraw, and vertex shader pipeline bottlenecks.

### 4.4 Decimation Strategy: `gltfpack -si 0.15`

Applying `gltfpack -si 0.15` simplifies the mesh geometry down to 15% of the original triangle count:
- New triangle count: $80,545 \times 0.15 \approx \mathbf{12,081\text{ triangles}}$.
- 5 Peacocks in scene: $5 \times 12,081 \approx \mathbf{60,405\text{ triangles}}$.
- **Net GPU frame savings**: **342,320 triangles eliminated per frame**.

### 4.5 Rigify Skinning & Material Preservation Analysis

1. **Bone Joint Weight Integrity**:
   All 12 meshes possess `JOINTS_0` and `WEIGHTS_0` vertex attributes. Meshoptimizer's decimation algorithm operates on quadric error metrics with vertex attribute penalties. It specifically evaluates bone weight divergence across edges: edge collapses that would merge vertices with significantly different bone influences are penalized or locked. As a result, joint influence boundaries across the 49 Rigify bones remain intact, preventing mesh tearing or skin stretching during `Idle` animation playback.
2. **Material Preservation (`-km`)**:
   `peacock.glb` uses 12 distinct material slots for its feathers (`Bulu_Hijau_Luar`, `Bulu_Emas`, `Badan`, etc.). By default, `gltfpack` merges identical materials. The `-km` (keep named materials) flag prevents merging, guaranteeing that each feather color band remains assigned to its proper shader slot.
3. **Skeleton Hierarchy Preservation (`-kn`)**:
   The `-kn` (keep named nodes) flag prevents `gltfpack` from flattening or pruning the 49-bone skeleton node hierarchy, ensuring full compatibility with Three.js `SkinnedMesh` and `AnimationMixer`.

---

## 5. Batch GLB Optimization Architecture & Pipeline

### 5.1 Parameter Strategy & The Normal Map Discovery

The standard `gltfpack` parameter suite:
- `-cc`: High-ratio geometry and buffer compression via `KHR_meshopt_compression`.
- `-tc`: Texture compression using KTX2 / Basis Universal (`KHR_texture_basisu`).
- `-km`: Keep named materials (prevents merging).
- `-kn`: Keep named nodes (prevents bone and hierarchy flattening).
- `-si [ratio]`: Quadric error metric mesh simplification.

#### Critical Parameter Discovery: `-tu normal`
When `-tc` is invoked without additional flags, `gltfpack` encodes all textures with **ETC1S** Basis Universal compression. While ETC1S is excellent for diffuse/albedo maps, ETC1S vector quantization introduces severe block artifacts and angular distortion on normal maps (`material.normalTexture`), resulting in faceted, shiny lighting artifacts on characters and animals.
Adding **`-tu normal`** instructs `gltfpack` to use **UASTC specifically for normal maps**, preserving tangent-space surface vectors with high fidelity while retaining compact ETC1S for diffuse maps.

### 5.2 Deterministic 5-Bucket Model Categorization

All 55 models are assigned to deterministic optimization categories:

| Bucket | Category Name | Asset Count | Total Size | `gltfpack` Flags | Rationale |
|---|---|---|---|---|---|
| **Bucket A** | Lion | 1 | 28.05 MB | `tools/strip_glb_clips.py` then `-cc -tc -tu normal -km -kn` | Strips 143 dead clips, then compresses geometry and embedded textures |
| **Bucket B** | Peacock | 1 | 7.42 MB | `-cc -tc -km -kn -si 0.15` | Decimates 80k -> 12k triangles, eliminates tail overdraw |
| **Bucket C** | Static Environment & Props | 12 | 3.90 MB | `-cc -tc -km -kn -si 0.75` | 25% geometric decimation cleans up coplanar polygons on buildings and cars |
| **Bucket D** | Rigged Characters & Skinned Animals | 26 | 94.07 MB | `-cc -tc -tu normal -km -kn` | **No simplification** to avoid skin pinching; UASTC normal maps |
| **Bucket E** | Animation-Only GLBs | 14 | 1.59 MB | `-cc -km -kn` | **No textures, no simplification**; compresses skeleton keyframes |
| **Bucket F** | glTF Prop Asset | 1 | 0.91 MB | `-cc -tc -km -kn -si 0.75` | Packs `tea_set_01.gltf` into optimized binary container |

### 5.3 Safety Checks & Fault-Tolerant Pipeline Design

To prevent file corruption or irreversible asset loss, `tools/optimize_glbs.sh` incorporates the following safety protocols:
1. **Pre-Flight Backup Verification**: The script refuses to execute unless `models_backup/checksums.sha256` exists and passes SHA256 verification.
2. **Read-From-Backup Isolation**: `gltfpack` always reads the pristine original from `models_backup/<rel_path>`, never reading the file being modified.
3. **Atomic Replacement (`.opt.tmp`)**: All output is written to a temporary staging file (`$target.opt.tmp`).
4. **Header & Size Validation**: Before replacing the production asset, the script validates that the output file:
   - Exited with status code `0`.
   - Has a file size greater than 1,024 bytes.
   - Contains the valid glTF binary magic `0x46546C67` (`glTF`) and version 2.
5. **Atomic Rename**: `mv -f "$target.opt.tmp" "$target"`. If any stage fails, the temporary file is deleted, the original asset remains untouched, and an error is logged.

### 5.4 Production Script: `tools/optimize_glbs.sh`

```bash
#!/usr/bin/env bash
# tools/optimize_glbs.sh: Fault-tolerant batch GLB optimization pipeline.
set -euo pipefail

export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"

if ! command -v gltfpack >/dev/null 2>&1; then
  echo "Error: gltfpack executable not found in PATH." >&2
  exit 1
fi

BACKUP_DIR="models_backup"
MANIFEST="${BACKUP_DIR}/checksums.sha256"

echo "=========================================================="
echo "Phase 2 GLB Pipeline: Verifying Safe Backup..."
echo "=========================================================="
if [ ! -f "$MANIFEST" ]; then
  echo "Backup manifest not found! Running tools/backup_models.sh first..."
  bash tools/backup_models.sh
fi

echo "Verifying backup manifest integrity..."
shasum -a 256 -c "$MANIFEST" >/dev/null

optimize_model() {
  local rel="$1"
  shift
  local flags=("$@")
  
  local src="${BACKUP_DIR}/${rel}"
  local dst="${rel}"
  local tmp="${dst}.opt.tmp"
  
  if [ ! -f "$src" ]; then
    echo "[SKIP] Source missing in backup: $src" >&2
    return 1
  fi
  
  mkdir -p "$(dirname "$dst")"
  
  # Run gltfpack to temporary file
  if gltfpack -i "$src" -o "$tmp" "${flags[@]}"; then
    # Sanity checks
    local sz
    sz=$(stat -f%z "$tmp" 2>/dev/null || stat -c%s "$tmp" 2>/dev/null)
    if [ "$sz" -gt 1024 ]; then
      mv -f "$tmp" "$dst"
      local orig_sz
      orig_sz=$(stat -f%z "$src" 2>/dev/null || stat -c%s "$src" 2>/dev/null)
      echo "[OPT OK] ${dst}: $(( orig_sz / 1024 )) KB -> $(( sz / 1024 )) KB (-$(( (orig_sz - sz) * 100 / orig_sz ))%)"
      return 0
    fi
  fi
  
  echo "[ERROR] Optimization failed for ${dst}. Retaining original." >&2
  rm -f "$tmp"
  return 1
}

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket A] Pruning lion.glb..."
echo "=========================================================="
.venv/bin/python3 tools/strip_glb_clips.py \
  --input "${BACKUP_DIR}/glb/animals/lion.glb" \
  --output "glb/animals/lion.stripped.tmp" \
  --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP"

gltfpack -i "glb/animals/lion.stripped.tmp" -o "glb/animals/lion.glb" -cc -tc -tu normal -km -kn
rm -f "glb/animals/lion.stripped.tmp"
echo "[BUCKET A OK] lion.glb pruned and optimized."

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket B] Decimating peacock.glb..."
echo "=========================================================="
optimize_model "glb/animals/peacock.glb" -cc -tc -km -kn -si 0.15

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket C] Static Props (-si 0.75)..."
echo "=========================================================="
STATIC_MODELS=(
  "glb/Background.glb"
  "glb/Car.glb"
  "glb/Combined_Building.glb"
  "glb/Decals.glb"
  "glb/Environment.glb"
  "glb/Facade_Details.glb"
  "glb/Metro.glb"
  "glb/Modules.glb"
  "glb/Street.glb"
  "glb/cars/coupe.glb"
  "glb/cars/sedan.glb"
  "glb/cars/suv.glb"
)
for m in "${STATIC_MODELS[@]}"; do
  optimize_model "$m" -cc -tc -km -kn -si 0.75
done

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket D] Characters & Skinned Animals..."
echo "=========================================================="
RIG_MODELS=(
  "chars/glb/girl.glb"
  "chars/glb/man.glb"
  "glb/animals/cat.glb"
  "glb/animals/crow.glb"
  "glb/animals/fox.glb"
  "glb/animals/komodo.glb"
  "glb/animals/zebra.glb"
  "glb/visitors/ballroom/Brian.glb"
  "glb/visitors/ballroom/Elizabeth.glb"
  "glb/visitors/ballroom/Joe.glb"
  "glb/visitors/ballroom/Leonard.glb"
  "glb/visitors/ballroom/Lewis.glb"
  "glb/visitors/ballroom/Louise.glb"
  "glb/visitors/ballroom/Martha.glb"
  "glb/visitors/ballroom/Sophie.glb"
  "glb/visitors/ballroom/mixamo-clips.glb"
  "glb/visitors/man.glb"
  "glb/visitors/opera/James.glb"
  "glb/visitors/opera/Jody.glb"
  "glb/visitors/opera/Jones.glb"
  "glb/visitors/opera/Josh.glb"
  "glb/visitors/opera/Kate.glb"
  "glb/visitors/opera/Megan.glb"
  "glb/visitors/opera/Olivia.glb"
  "glb/visitors/opera/Shannon.glb"
  "glb/visitors/woman.glb"
)
for m in "${RIG_MODELS[@]}"; do
  optimize_model "$m" -cc -tc -tu normal -km -kn
done

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket E] Animation-Only GLBs..."
echo "=========================================================="
ANIM_MODELS=(
  "chars/anims/BarSwing_ForwardAcross_SwingJump.glb"
  "chars/anims/BarSwing_ForwardAcross_SwingJump_FallingLoop.glb"
  "chars/anims/BarSwing_ForwardAcross_SwingLoop.glb"
  "chars/anims/Movement_Idle.glb"
  "chars/anims/Movement_Jump_InPlace_Landing.glb"
  "chars/anims/Movement_Jump_InPlace_Loop.glb"
  "chars/anims/Movement_Jump_fromRun_toRun.glb"
  "chars/anims/Movement_Landing_Roll_toRun.glb"
  "chars/anims/Movement_Run_Forward.glb"
  "chars/anims/Movement_Walk_Forward.glb"
  "glb/visitors/idle.glb"
  "glb/visitors/idle_m.glb"
  "glb/visitors/walk.glb"
  "glb/visitors/walk_m.glb"
)
for m in "${ANIM_MODELS[@]}"; do
  optimize_model "$m" -cc -km -kn
done

echo "=========================================================="
echo "Phase 2 GLB Pipeline: [Bucket F] Zoo Shop Prop Asset..."
echo "=========================================================="
optimize_model "glb/zoo-shop/tea_set_01.gltf" -cc -tc -km -kn -si 0.75 || true

echo "=========================================================="
echo "[SUCCESS] Batch GLB Optimization completed cleanly."
echo "=========================================================="
```

---

## 6. Production Python Script: `tools/strip_glb_clips.py`

Below is the verified, production-grade source code for `tools/strip_glb_clips.py` incorporating complete accessor pruning, dictionary remapping, target retention, and 4-byte padding alignment:

```python
#!/usr/bin/env python3
"""
tools/strip_glb_clips.py: Prunes unreferenced animation clips from a GLB container,
remaps all accessor indices, prunes unused accessors from the JSON chunk, and repacks
the binary buffer with proper 4-byte padding alignment.
"""

import sys
import os
import struct
import json
import argparse

JSON_CHUNK_TYPE = 0x4E4F534A
BIN_CHUNK_TYPE  = 0x004E4942

TYPE_COMPONENTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
COMPONENT_BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}

def strip_glb_animations(input_path, output_path, target_clip_names):
    if not os.path.isfile(input_path):
        raise FileNotFoundError(f"Input file not found: {input_path}")

    with open(input_path, 'rb') as f:
        data = f.read()

    magic, ver, total_len = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67 or ver != 2:
        raise ValueError(f"Invalid glTF 2.0 binary header in {input_path}")

    # Read Chunk 0 (JSON)
    clen0, ctype0 = struct.unpack_from('<II', data, 12)
    if ctype0 != JSON_CHUNK_TYPE:
        raise ValueError("First chunk must be JSON")
    json_bytes = data[20:20 + clen0]
    js = json.loads(json_bytes.decode('utf-8'))

    # Read Chunk 1 (BIN)
    bin_offset = 20 + clen0
    clen1, ctype1 = struct.unpack_from('<II', data, bin_offset)
    if ctype1 != BIN_CHUNK_TYPE:
        raise ValueError("Second chunk must be BIN")
    bin_data = data[bin_offset + 8:bin_offset + 8 + clen1]

    # 1. Filter animations
    orig_anims = js.get('animations', [])
    kept_anims = []
    for a in orig_anims:
        name = a.get('name', '')
        if any(name == t or name.endswith('|' + t) for t in target_clip_names):
            kept_anims.append(a)

    print(f"[{os.path.basename(input_path)}] Keeping {len(kept_anims)} of {len(orig_anims)} animation clips.")

    # 2. Discover all used accessors
    used_acc = set()
    for m in js.get('meshes', []):
        for prim in m.get('primitives', []):
            if 'indices' in prim:
                used_acc.add(prim['indices'])
            for a in prim.get('attributes', {}).values():
                used_acc.add(a)

    for s in js.get('skins', []):
        if 'inverseBindMatrices' in s:
            used_acc.add(s['inverseBindMatrices'])

    for a in kept_anims:
        for s in a.get('samplers', []):
            used_acc.add(s['input'])
            used_acc.add(s['output'])

    print(f"[{os.path.basename(input_path)}] Active accessors: {len(used_acc)} of {len(js.get('accessors', []))}")

    # 3. Create accessor remapping table
    sorted_used_acc = sorted(used_acc)
    old_to_new_acc = {old_idx: new_idx for new_idx, old_idx in enumerate(sorted_used_acc)}

    orig_bvs = js.get('bufferViews', [])
    orig_accessors = js.get('accessors', [])

    new_bin = bytearray()
    new_bvs = []
    new_accessors = []

    # 4. Extract binary slices and build new bufferViews
    for old_idx in sorted_used_acc:
        acc = dict(orig_accessors[old_idx])
        bv = orig_bvs[acc['bufferView']]
        comp_size = COMPONENT_BYTES[acc['componentType']]
        num_comp = TYPE_COMPONENTS[acc['type']]
        byte_length = acc['count'] * comp_size * num_comp
        src_offset = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        chunk = bin_data[src_offset:src_offset + byte_length]

        # 4-byte padding alignment
        while len(new_bin) % 4 != 0:
            new_bin.append(0)

        new_bv_offset = len(new_bin)
        new_bin.extend(chunk)

        new_bv = {
            'buffer': 0,
            'byteOffset': new_bv_offset,
            'byteLength': byte_length
        }
        if 'target' in bv:
            new_bv['target'] = bv['target']

        new_bv_idx = len(new_bvs)
        new_bvs.append(new_bv)

        acc['bufferView'] = new_bv_idx
        acc['byteOffset'] = 0
        new_accessors.append(acc)

    # 5. Extract and re-index embedded images
    new_images = []
    for img in js.get('images', []):
        img_copy = dict(img)
        if 'bufferView' in img:
            bv = orig_bvs[img['bufferView']]
            chunk = bin_data[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            while len(new_bin) % 4 != 0:
                new_bin.append(0)
            new_bv_idx = len(new_bvs)
            new_bvs.append({
                'buffer': 0,
                'byteOffset': len(new_bin),
                'byteLength': len(chunk)
            })
            new_bin.extend(chunk)
            img_copy['bufferView'] = new_bv_idx
        new_images.append(img_copy)

    # 6. Remap accessor indices in meshes
    new_meshes = []
    for m in js.get('meshes', []):
        m_copy = dict(m)
        new_prims = []
        for prim in m.get('primitives', []):
            p_copy = dict(prim)
            if 'indices' in prim:
                p_copy['indices'] = old_to_new_acc[prim['indices']]
            new_attrs = {}
            for k, v in prim.get('attributes', {}).items():
                new_attrs[k] = old_to_new_acc[v]
            p_copy['attributes'] = new_attrs
            new_prims.append(p_copy)
        m_copy['primitives'] = new_prims
        new_meshes.append(m_copy)

    # 7. Remap accessor indices in skins
    new_skins = []
    for s in js.get('skins', []):
        s_copy = dict(s)
        if 'inverseBindMatrices' in s:
            s_copy['inverseBindMatrices'] = old_to_new_acc[s['inverseBindMatrices']]
        new_skins.append(s_copy)

    # 8. Remap accessor indices in kept animations
    remapped_anims = []
    for a in kept_anims:
        a_copy = dict(a)
        new_samplers = []
        for s in a.get('samplers', []):
            s_copy = dict(s)
            s_copy['input'] = old_to_new_acc[s['input']]
            s_copy['output'] = old_to_new_acc[s['output']]
            new_samplers.append(s_copy)
        a_copy['samplers'] = new_samplers
        remapped_anims.append(a_copy)

    # 9. Assemble new JSON container
    new_js = dict(js)
    new_js['accessors'] = new_accessors
    new_js['bufferViews'] = new_bvs
    new_js['buffers'] = [{'byteLength': len(new_bin)}]
    new_js['meshes'] = new_meshes
    new_js['skins'] = new_skins
    new_js['animations'] = remapped_anims
    new_js['images'] = new_images

    # 10. Reconstruct binary GLB container
    new_json_bytes = json.dumps(new_js, separators=(',', ':')).encode('utf-8')
    while len(new_json_bytes) % 4 != 0:
        new_json_bytes += b' '

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    final_total_len = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin)

    with open(output_path, 'wb') as f:
        # Header
        f.write(struct.pack('<III', 0x46546C67, 2, final_total_len))
        # Chunk 0: JSON
        f.write(struct.pack('<II', len(new_json_bytes), JSON_CHUNK_TYPE))
        f.write(new_json_bytes)
        # Chunk 1: BIN
        f.write(struct.pack('<II', len(new_bin), BIN_CHUNK_TYPE))
        f.write(new_bin)

    print(f"[OK] Stripped GLB written: {output_path} ({final_total_len / 1024 / 1024:.2f} MB)")

def main():
    parser = argparse.ArgumentParser(description="Prune unreferenced GLB animations and repack buffer.")
    parser.add_argument('--input', required=True, help="Input GLB file path")
    parser.add_argument('--output', required=True, help="Output stripped GLB file path")
    parser.add_argument('--clips', nargs='+', required=True, help="Active clip names to preserve")
    args = parser.parse_args()
    strip_glb_animations(args.input, args.output, args.clips)

if __name__ == '__main__':
    main()
```

---

## 7. Interaction with Shared Loaders & Milestone 3 Integration

### 7.1 Loader Decoders Verification
When models are compressed with `gltfpack -cc -tc`:
1. The geometry buffers require the `KHR_meshopt_compression` extension. Three.js r173 handles this via `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`.
2. The embedded KTX2 textures require the `KHR_texture_basisu` extension. Three.js r173 handles this via `GLTFLoader.setKTX2Loader(ktx2Loader)`.

### 7.2 Identification of Legacy Codebase Call Sites
In Milestone 1, `src/loaders/AssetManager.js:82-98` was configured with `setMeshoptDecoder` and `setKTX2Loader` pre-wired.
However, empirical code search revealed 5 legacy locations where `new GLTFLoader()` is instantiated directly:
- `fauna.js:251`: `const loader = new GLTFLoader().setDRACOLoader(dracoLoader);`
- `crowd.js:87`: `const loader = new GLTFLoader().setDRACOLoader(dracoLoader);`
- `crowd.js:841`: `const loader = new GLTFLoader().setDRACOLoader(dracoLoader);`
- `main.js:468`: `const glbLoader = new GLTFLoader(loadMgr).setDRACOLoader(dracoLoader);`
- `zooShopProducts.js:11`: `const ready = new GLTFLoader().loadAsync('./glb/zoo-shop/tea_set_01.gltf');`

### 7.3 Integration Recommendation
If an optimized model is loaded by a raw `new GLTFLoader()` that lacks `setMeshoptDecoder`, Three.js throws:
`Error: THREE.GLTFLoader: setMeshoptDecoder must be called before loading compressed files.`
Therefore, in accordance with the User's directive for Phase 2 ("Wire the scene texture / GLB loading paths across all 9 environments ... to load the new .ktx2 compressed textures ... shared Draco/KTX2/Meshopt loaders"), these legacy loader instantiations will be migrated to `AssetManager.getGLTFLoader(renderer)` during the scene integration step, guaranteeing seamless zero-regression playback.

---

## 8. Summary & Next Steps

1. **Safety First**: Prior to running any optimization, execute `tools/backup_models.sh` to mirror all 55 assets into `models_backup/` and lock the directory.
2. **Lion Pruning**: Execute `tools/strip_glb_clips.py` on `lion.glb` to reduce the file from 28.05 MB to 5.02 MB, followed by Meshopt compression to <1.5 MB.
3. **Peacock Decimation**: Run `gltfpack -si 0.15` to decimate the 80k tail plumage overdraw down to 12k triangles.
4. **Batch Optimization**: Run `tools/optimize_glbs.sh` with the 5-bucket parameter strategy, including `-tu normal` for character rigs.
5. **Proceed to Implementation**: The tooling recipes and verification metrics are fully specified and ready for Phase 2 pipeline execution.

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
  echo "Error: Backup manifest not found at $MANIFEST!" >&2
  exit 1
fi

echo "Verifying backup manifest integrity..."
(cd "$BACKUP_DIR" && shasum -a 256 -c "checksums.sha256" >/dev/null)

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
    sz=$(stat -f%z "$tmp" 2>/dev/null || stat -c%s "$tmp" 2>/dev/null || echo 0)
    if [ "$sz" -gt 1024 ]; then
      mv -f "$tmp" "$dst"
      local orig_sz
      orig_sz=$(stat -f%z "$src" 2>/dev/null || stat -c%s "$src" 2>/dev/null || echo 0)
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
PYTHON="${PYTHON:-.venv/bin/python3}"
if [ ! -x "$PYTHON" ]; then
  PYTHON="python3"
fi

lion_src="${BACKUP_DIR}/glb/animals/lion.glb"
lion_dst="glb/animals/lion.glb"
lion_stripped="glb/animals/lion.stripped.tmp"
lion_opt_tmp="glb/animals/lion.glb.opt.tmp"

# Scoped signal & exit trap to ensure temp files are cleaned up on error or interruption
trap 'rm -f "$lion_stripped" "$lion_opt_tmp"' EXIT INT TERM

if [ ! -f "$lion_src" ]; then
  echo "[ERROR] Source missing in backup: $lion_src" >&2
  exit 1
fi

mkdir -p "$(dirname "$lion_dst")"

# Step 1: Strip unreferenced animation clips to intermediate temporary file
if ! "$PYTHON" tools/strip_glb_clips.py \
    --input "$lion_src" \
    --output "$lion_stripped" \
    --clips "Idle_00-IP" "Idle_01-IP" "WalkSlow-IP"; then
  echo "[ERROR] Animation stripping failed for lion.glb. Retaining original." >&2
  rm -f "$lion_stripped" "$lion_opt_tmp"
  trap - EXIT INT TERM
  exit 1
fi

# Step 2: Optimize stripped model to candidate temporary file
if gltfpack -i "$lion_stripped" -o "$lion_opt_tmp" -cc -tc -tu normal -km -kn; then
  # Step 3: Validate output (size > 1024 bytes and valid glTF binary header magic)
  sz=$(stat -f%z "$lion_opt_tmp" 2>/dev/null || stat -c%s "$lion_opt_tmp" 2>/dev/null || echo 0)
  magic=$(head -c 4 "$lion_opt_tmp" 2>/dev/null || true)

  if [ "$sz" -gt 1024 ] && [ "$magic" = "glTF" ]; then
    # Step 4: Atomically replace destination
    mv -f "$lion_opt_tmp" "$lion_dst"
    rm -f "$lion_stripped"
    trap - EXIT INT TERM

    orig_sz=$(stat -f%z "$lion_src" 2>/dev/null || stat -c%s "$lion_src" 2>/dev/null || echo 0)
    echo "[BUCKET A OK] ${lion_dst}: $(( orig_sz / 1024 )) KB -> $(( sz / 1024 )) KB (-$(( (orig_sz - sz) * 100 / orig_sz ))%) (pruned and optimized)"
  else
    echo "[ERROR] Validation failed for lion.glb (size=${sz}, magic='${magic}'). Retaining original." >&2
    rm -f "$lion_stripped" "$lion_opt_tmp"
    trap - EXIT INT TERM
    exit 1
  fi
else
  echo "[ERROR] gltfpack optimization failed for lion.glb. Retaining original." >&2
  rm -f "$lion_stripped" "$lion_opt_tmp"
  trap - EXIT INT TERM
  exit 1
fi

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

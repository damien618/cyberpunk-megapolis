#!/usr/bin/env bash
# tools/compress_textures.sh: Parallel, robust KTX2 compression pipeline
set -euo pipefail

# Ensure binaries in ~/.local/bin and Homebrew are discoverable
export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"

if ! command -v toktx >/dev/null 2>&1; then
  echo "FATAL: 'toktx' binary not found in PATH." >&2
  echo "Ensure KTX-Software 4.4.2 is installed in ~/.local/bin or via Homebrew." >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PYTHON="${PYTHON:-${ROOT_DIR}/.venv/bin/python3}"
if [ ! -x "$PYTHON" ]; then
  PYTHON="python3"
fi

echo "=========================================================="
echo "Step 1: Normalizing texture dimensions to multiples of 4..."
echo "=========================================================="
"$PYTHON" tools/normalize_dimensions.py

echo "=========================================================="
echo "Step 2: Pre-baking glTF 2.0 ORM maps (Pillow accelerated)..."
echo "=========================================================="
"$PYTHON" tools/pack_orm.py

echo "=========================================================="
echo "Step 3: Compressing textures to KTX2 Basis Universal..."
echo "=========================================================="

NPROC=$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 4)
echo "Launching parallel worker pool ($NPROC threads)..."

ERR_LOG=$(mktemp /tmp/ktx2_compress_errors.XXXXXX)

compress_texture() {
  local in="$1"
  local err_file="$2"

  local base_name
  base_name=$(basename "${in%.*}")
  local dir_name
  dir_name=$(dirname "$in")
  local out_dir="${dir_name}/ktx2"
  local out="${out_dir}/${base_name}.ktx2"

  # Idempotency check
  if [ -f "$out" ] && [ "$out" -nt "$in" ] && [ -s "$out" ]; then
    return 0
  fi

  mkdir -p "$out_dir"

  local lower
  lower=$(echo "$in" | tr '[:upper:]' '[:lower:]')

  local status=0
  if [[ "$lower" == *"_n."* ]] || [[ "$lower" == *"normal"* ]] || [[ "$lower" == *"_nor_"* ]]; then
    toktx --t2 --encode uastc --uastc_rdo_l 1.0 --zcmp 18 --genmipmap --assign-oetf linear --normal-mode "$out" "$in" 2>>"$err_file" || status=$?
  elif [[ "$lower" == *"_orm."* ]] || [[ "$lower" == *"_arm_"* ]]; then
    toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf linear "$out" "$in" 2>>"$err_file" || status=$?
  elif [[ "$lower" == *"_e."* ]] || [[ "$lower" == *"emissive"* ]]; then
    toktx --t2 --encode uastc --zcmp 18 --genmipmap --assign-oetf srgb "$out" "$in" 2>>"$err_file" || status=$?
  else
    toktx --t2 --encode etc1s --clevel 4 --qlevel 192 --genmipmap --assign-oetf srgb "$out" "$in" 2>>"$err_file" || status=$?
  fi

  if [ $status -ne 0 ]; then
    echo "FAILED: $in (Exit code: $status)" >> "$err_file"
    rm -f "$out"
    return $status
  fi

  echo "[KTX2 OK] $out"
}

export -f compress_texture

# Gather active texture targets excluding redundant source maps and backup dirs
find textures chars/textures glb/zoo-shop/textures data \
  -type f \( -name "*.webp" -o -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" \) \
  ! -name "*_MS.*" ! -name "*MetallicSmoothness.*" \
  ! -name "*_AO.*" ! -name "*_Hair_AO.*" ! -name "*_Teeth_AO.*" \
  ! -path "*/ktx2/*" ! -path "*/.backup/*" ! -path "*/models_backup/*" ! -path "*/.*" | \
  xargs -P "$NPROC" -n 1 -I {} bash -c 'compress_texture "$1" "$2"' _ {} "$ERR_LOG"

if [ -s "$ERR_LOG" ]; then
  echo "=========================================================="
  echo "COMPRESSION ERRORS DETECTED:"
  cat "$ERR_LOG"
  echo "=========================================================="
  rm -f "$ERR_LOG"
  exit 1
fi
rm -f "$ERR_LOG"

echo "=========================================================="
echo "Step 4: Generating texture manifest (data/textures_ktx2.json)..."
echo "=========================================================="
"$PYTHON" tools/generate_texture_manifest.py

echo "[SUCCESS] KTX2 Texture Pipeline completed cleanly."

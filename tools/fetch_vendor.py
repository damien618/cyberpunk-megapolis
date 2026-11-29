#!/usr/bin/env python3
"""Automated vendor fetcher for Three.js r173+.
Downloads official npm tarball (three-0.173.0.tgz) and extracts only required runtime modules,
including Cascaded Shadow Maps (CSM), GTAO, 3D LUT post-processing, and transitive JSM imports.
"""
import hashlib
import io
import os
import re
import sys
import tarfile
import urllib.request
from pathlib import Path

VERSION = "0.173.0"
TARBALL_URL = f"https://registry.npmjs.org/three/-/three-{VERSION}.tgz"
CACHE_PATH = Path(f"/tmp/three-{VERSION}.tgz")
ROOT = Path(__file__).resolve().parent.parent

FILE_MAP = {
    # Core Three.js r173 (Note: three.core.js is mandatory!)
    "package/build/three.module.js": "vendor/three/three.module.js",
    "package/build/three.core.js": "vendor/three/three.core.js",
    "package/build/three.tsl.js": "vendor/three/three.tsl.js",
    "package/build/three.webgpu.js": "vendor/three/three.webgpu.js",

    # Loaders & Controls
    "package/examples/jsm/loaders/GLTFLoader.js": "vendor/addons/loaders/GLTFLoader.js",
    "package/examples/jsm/loaders/DRACOLoader.js": "vendor/addons/loaders/DRACOLoader.js",
    "package/examples/jsm/loaders/KTX2Loader.js": "vendor/addons/loaders/KTX2Loader.js",
    "package/examples/jsm/loaders/LUTCubeLoader.js": "vendor/addons/loaders/LUTCubeLoader.js",
    "package/examples/jsm/controls/PointerLockControls.js": "vendor/addons/controls/PointerLockControls.js",

    # Cascaded Shadow Maps (CSM)
    "package/examples/jsm/csm/CSM.js": "vendor/addons/csm/CSM.js",
    "package/examples/jsm/csm/CSMFrustum.js": "vendor/addons/csm/CSMFrustum.js",
    "package/examples/jsm/csm/CSMShader.js": "vendor/addons/csm/CSMShader.js",
    "package/examples/jsm/csm/CSMHelper.js": "vendor/addons/csm/CSMHelper.js",

    # Utils, Math, and Worker Threading (Mandatory KTX2Loader, GLTFLoader & GTAO dependencies)
    "package/examples/jsm/utils/BufferGeometryUtils.js": "vendor/addons/utils/BufferGeometryUtils.js",
    "package/examples/jsm/utils/WorkerPool.js": "vendor/addons/utils/WorkerPool.js",
    "package/examples/jsm/math/ColorSpaces.js": "vendor/addons/math/ColorSpaces.js",
    "package/examples/jsm/math/SimplexNoise.js": "vendor/addons/math/SimplexNoise.js",

    # Decoder & Parser Libs
    "package/examples/jsm/libs/ktx-parse.module.js": "vendor/addons/libs/ktx-parse.module.js",
    "package/examples/jsm/libs/zstddec.module.js": "vendor/addons/libs/zstddec.module.js",
    "package/examples/jsm/libs/meshopt_decoder.module.js": "vendor/addons/libs/meshopt_decoder.module.js",

    # Postprocessing
    "package/examples/jsm/postprocessing/EffectComposer.js": "vendor/addons/postprocessing/EffectComposer.js",
    "package/examples/jsm/postprocessing/Pass.js": "vendor/addons/postprocessing/Pass.js",
    "package/examples/jsm/postprocessing/RenderPass.js": "vendor/addons/postprocessing/RenderPass.js",
    "package/examples/jsm/postprocessing/ShaderPass.js": "vendor/addons/postprocessing/ShaderPass.js",
    "package/examples/jsm/postprocessing/MaskPass.js": "vendor/addons/postprocessing/MaskPass.js",
    "package/examples/jsm/postprocessing/UnrealBloomPass.js": "vendor/addons/postprocessing/UnrealBloomPass.js",
    "package/examples/jsm/postprocessing/GTAOPass.js": "vendor/addons/postprocessing/GTAOPass.js",
    "package/examples/jsm/postprocessing/LUTPass.js": "vendor/addons/postprocessing/LUTPass.js",
    "package/examples/jsm/postprocessing/OutputPass.js": "vendor/addons/postprocessing/OutputPass.js",

    # Shaders
    "package/examples/jsm/shaders/CopyShader.js": "vendor/addons/shaders/CopyShader.js",
    "package/examples/jsm/shaders/OutputShader.js": "vendor/addons/shaders/OutputShader.js",
    "package/examples/jsm/shaders/LuminosityHighPassShader.js": "vendor/addons/shaders/LuminosityHighPassShader.js",
    "package/examples/jsm/shaders/GTAOShader.js": "vendor/addons/shaders/GTAOShader.js",
    "package/examples/jsm/shaders/PoissonDenoiseShader.js": "vendor/addons/shaders/PoissonDenoiseShader.js",

    # Basis Universal WASM Transcoder
    "package/examples/jsm/libs/basis/basis_transcoder.js": "vendor/basis/basis_transcoder.js",
    "package/examples/jsm/libs/basis/basis_transcoder.wasm": "vendor/basis/basis_transcoder.wasm",

    # Google Draco glTF Decoders
    "package/examples/jsm/libs/draco/gltf/draco_decoder.js": "vendor/draco/draco_decoder.js",
    "package/examples/jsm/libs/draco/gltf/draco_decoder.wasm": "vendor/draco/draco_decoder.wasm",
    "package/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js": "vendor/draco/draco_wasm_wrapper.js",
}

OPTIONAL_FILE_MAP = {
    # Optional Stage B WebGPU/TSL display & shadow nodes if present in r173 tarball
    "package/examples/jsm/tsl/display/BloomNode.js": "vendor/addons/tsl/display/BloomNode.js",
    "package/examples/jsm/csm/CSMShadowNode.js": "vendor/addons/csm/CSMShadowNode.js",
}

RELATIVE_IMPORT_RE = re.compile(
    r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.\.?/[^'"]+)['"]""",
    re.MULTILINE,
)


def extract_member(tar: tarfile.TarFile, tar_path: str, dest_rel: str, tag: str = "OK") -> bool:
    dest = ROOT / dest_rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        member = tar.getmember(tar_path)
        f = tar.extractfile(member)
        if f:
            content = f.read()
            dest.write_bytes(content)
            sha16 = hashlib.sha256(content).hexdigest()[:16]
            print(f"  [{tag}] {dest_rel:52s} ({len(content):8,d} B) [{sha16}...]")
            return True
    except KeyError:
        print(f"  [FAIL] Missing in tarball: {tar_path}", file=sys.stderr)
    return False


def load_tarball_bytes() -> bytes:
    if CACHE_PATH.exists() and CACHE_PATH.stat().st_size > 1_000_000:
        print(f"Using cached tarball: {CACHE_PATH} ({CACHE_PATH.stat().st_size:,} bytes)")
        return CACHE_PATH.read_bytes()

    print(f"Target URL: {TARBALL_URL}")
    req = urllib.request.Request(
        TARBALL_URL,
        headers={"User-Agent": "Cyberpunk-Vendor-Fetcher/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = resp.read()
    except Exception as e:
        print(f"ERROR: Failed to download tarball: {e}", file=sys.stderr)
        sys.exit(1)

    try:
        CACHE_PATH.write_bytes(data)
    except OSError:
        pass
    print(f"Downloaded {len(data):,} bytes successfully.")
    return data


def resolve_and_verify_vendor_imports(tar: tarfile.TarFile) -> int:
    """Resolve any transitive relative imports inside vendor/addons/ from the tarball,
    then verify every relative import in vendor/ resolves cleanly on disk.
    Returns count of auto-extracted transitive files.
    """
    tar_names = set(tar.getnames())
    addons_root = (ROOT / "vendor/addons").resolve()
    vendor_root = (ROOT / "vendor").resolve()
    auto_extracted = 0

    while True:
        added_this_round = 0
        for js_file in sorted(addons_root.rglob("*.js")):
            src_text = js_file.read_text(encoding="utf-8", errors="replace")
            for match in RELATIVE_IMPORT_RE.finditer(src_text):
                spec = match.group(1)
                target = (js_file.parent / spec).resolve()
                if not target.exists():
                    try:
                        rel_to_addons = target.relative_to(addons_root).as_posix()
                    except ValueError:
                        continue
                    tar_candidate = f"package/examples/jsm/{rel_to_addons}"
                    dest_rel = f"vendor/addons/{rel_to_addons}"
                    if tar_candidate in tar_names:
                        if extract_member(tar, tar_candidate, dest_rel, tag="AUTO-DEP"):
                            added_this_round += 1
                            auto_extracted += 1
        if added_this_round == 0:
            break

    missing_imports = []
    for js_file in sorted(vendor_root.rglob("*.js")):
        # Skip non-ESM Emscripten decoder scripts in draco/ and basis/
        if js_file.parent.name in ("draco", "basis"):
            continue
        src_text = js_file.read_text(encoding="utf-8", errors="replace")
        for match in RELATIVE_IMPORT_RE.finditer(src_text):
            spec = match.group(1)
            target = (js_file.parent / spec).resolve()
            if not target.exists():
                rel_src = js_file.relative_to(ROOT).as_posix()
                missing_imports.append((rel_src, spec))

    if missing_imports:
        for rel_src, spec in missing_imports:
            print(f"  [BROKEN IMPORT] {rel_src} -> {spec}", file=sys.stderr)
        sys.exit(1)

    return auto_extracted


def main():
    print(f"=== Cyberpunk Megapolis: Fetching Three.js v{VERSION} ===")
    data = load_tarball_bytes()
    print("Extracting mapped files...")

    extracted_count = 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        tar_names = set(tar.getnames())
        for tar_path, dest_rel in FILE_MAP.items():
            if extract_member(tar, tar_path, dest_rel):
                extracted_count += 1

        for tar_path, dest_rel in OPTIONAL_FILE_MAP.items():
            if tar_path in tar_names:
                extract_member(tar, tar_path, dest_rel, tag="OPT")

        auto_count = resolve_and_verify_vendor_imports(tar)

    print(
        f"=== Vendor synchronization complete "
        f"({extracted_count}/{len(FILE_MAP)} mapped + {auto_count} transitive files verified; "
        f"0 broken relative imports). ==="
    )
    if extracted_count != len(FILE_MAP):
        sys.exit(1)


if __name__ == "__main__":
    main()

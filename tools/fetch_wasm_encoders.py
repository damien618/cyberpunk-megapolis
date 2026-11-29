#!/usr/bin/env python3
"""
Automated WebAssembly encoder fetcher for Cyberpunk Megapolis Phase 2.
Downloads official npm tarballs from registry.npmjs.org into tools/wasm/.
Zero macOS system installation (no brew, no npm -g, no system binaries).
"""
import hashlib
import io
import os
import sys
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WASM_DIR = ROOT / "tools" / "wasm"

PACKAGES = {
    "ktx2-encoder": {
        "version": "0.6.0",
        "url": "https://registry.npmjs.org/ktx2-encoder/-/ktx2-encoder-0.6.0.tgz",
        "files": {
            "package/dist/basis/basis_encoder.js": "basis_encoder.js",
            "package/dist/basis/basis_encoder.wasm": "basis_encoder.wasm",
            "package/dist/web/BrowserBasisEncoder.js": "BrowserBasisEncoder.js",
            "package/dist/encodeCore.js": "encodeCore.js",
            "package/dist/applyInputOptions.js": "applyInputOptions.js",
            "package/dist/enum.js": "enum.js",
            "package/dist/utils.js": "utils.js",
        },
    },
    "meshoptimizer": {
        "version": "1.3.0",
        "url": "https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-1.3.0.tgz",
        "files": {
            "package/meshopt_encoder.js": "meshopt_encoder.js",
            "package/meshopt_decoder.mjs": "meshopt_decoder.module.js",
        },
    },
    "property-graph": {
        "version": "4.1.0",
        "url": "https://registry.npmjs.org/property-graph/-/property-graph-4.1.0.tgz",
        "files": {
            "package/dist/index.mjs": "property_graph.js",
        },
    },
    "gltf-transform-core": {
        "version": "4.5.1",
        "url": "https://registry.npmjs.org/@gltf-transform/core/-/core-4.5.1.tgz",
        "files": {
            "package/dist/index.js": "gltf_transform_core.js",
        },
    },
    "gltf-transform-extensions": {
        "version": "4.5.1",
        "url": "https://registry.npmjs.org/@gltf-transform/extensions/-/extensions-4.5.1.tgz",
        "files": {
            "package/dist/index.js": "gltf_transform_extensions.js",
        },
    },
    "gltf-transform-functions": {
        "version": "4.5.1",
        "url": "https://registry.npmjs.org/@gltf-transform/functions/-/functions-4.5.1.tgz",
        "files": {
            "package/dist/index.js": "gltf_transform_functions.js",
        },
    },
}

def fetch_tarball(url: str) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Cyberpunk-WASM-Fetcher/1.0"}
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()

def main():
    print(f"=== Fetching WebAssembly Encoders into {WASM_DIR} ===")
    WASM_DIR.mkdir(parents=True, exist_ok=True)
    total_extracted = 0

    for pkg_name, pkg_info in PACKAGES.items():
        print(f"\nDownloading {pkg_name} v{pkg_info['version']}...")
        print(f"  URL: {pkg_info['url']}")
        try:
            raw_data = fetch_tarball(pkg_info['url'])
        except Exception as e:
            print(f"ERROR: Failed to download {pkg_name}: {e}", file=sys.stderr)
            sys.exit(1)

        print(f"  Downloaded {len(raw_data):,} bytes. Extracting mapped files...")
        with tarfile.open(fileobj=io.BytesIO(raw_data), mode="r:gz") as tar:
            for tar_path, dest_rel in pkg_info["files"].items():
                dest = WASM_DIR / dest_rel
                try:
                    member = tar.getmember(tar_path)
                    f = tar.extractfile(member)
                    if f:
                        content = f.read()
                        dest.write_bytes(content)
                        sha16 = hashlib.sha256(content).hexdigest()[:16]
                        print(f"  [OK] {dest_rel:32s} ({len(content):8,d} B) [{sha16}...]")
                        total_extracted += 1
                except KeyError:
                    print(f"  [FAIL] Missing in tarball: {tar_path}", file=sys.stderr)
                    sys.exit(1)

    print(f"\n=== WASM encoder sync complete: {total_extracted} files extracted cleanly. ===")

if __name__ == "__main__":
    main()

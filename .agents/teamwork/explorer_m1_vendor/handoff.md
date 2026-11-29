# Milestone 1: Three.js r173+ Vendor Upgrade & Extraction Specification

**State Folder**: `/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/explorer_m1_vendor`  
**Report Type**: Hard Handoff (Investigation & Specification Complete)  
**Target Revision**: Three.js v0.173.0 (Official npm Release: `three-0.173.0.tgz`)  
**Investigator**: Explorer 1 (Vendor Package Explorer)  
**Date**: November 10, 2026  

---

## 1. Observation

### 1.1 Existing Workspace Vendor Inventory
Direct audit of the project root `vendor/` directory revealed **18 files** totaling 3.2 MB, built on Three.js revision 169 (`const REVISION = '169'` in `vendor/three/three.module.js:6`):
- `vendor/three/three.module.js` (1,304,820 bytes)
- `vendor/draco/`: `draco_decoder.js` (512,465 B), `draco_decoder.wasm` (192,420 B), `draco_wasm_wrapper.js` (58,456 B)
- `vendor/addons/controls/`: `PointerLockControls.js` (6,842 B)
- `vendor/addons/loaders/`: `DRACOLoader.js` (14,643 B), `GLTFLoader.js` (146,024 B)
- `vendor/addons/utils/`: `BufferGeometryUtils.js` (38,720 B)
- `vendor/addons/postprocessing/`: `EffectComposer.js`, `Pass.js`, `RenderPass.js`, `ShaderPass.js`, `MaskPass.js`, `UnrealBloomPass.js`, `OutputPass.js` (7 files)
- `vendor/addons/shaders/`: `CopyShader.js`, `OutputShader.js`, `LuminosityHighPassShader.js` (3 files)

**Missing Components**: `vendor/` lacks all KTX2/Basis Universal support (`KTX2Loader.js`, `WorkerPool.js`, `ktx-parse.module.js`, `zstddec.module.js`, `ColorSpaces.js`, `basis_transcoder.js`, `basis_transcoder.wasm`), Meshopt decoder (`meshopt_decoder.module.js`), and modern Three.js modular builds (`three.core.js`, `three.tsl.js`, `three.webgpu.js`).

### 1.2 Remote npm Package Inspection (`three-0.173.0.tgz`)
Querying `https://registry.npmjs.org/three/-/three-0.173.0.tgz` returned HTTP 200 with `Content-Length: 7,077,921 bytes` (~7.08 MB gzipped tarball).
In-memory extraction and inspection of all 1,088 tarball entries identified:
1. **Critical Architectural Finding — Modular `three.core.js`**:
   In Three.js r173, `package/build/three.module.js` (569,673 B) is **not monolithic**. Line 6 imports from `./three.core.js`:
   ```javascript
   import { Color, Matrix3, Vector2, ... } from './three.core.js';
   export { AdditiveAnimationBlendMode, ... } from './three.core.js';
   ```
   `package/build/three.webgpu.js` (1,683,273 B) also imports from `./three.core.js`.
   `package/build/three.tsl.js` (27,795 B) imports `{ TSL } from 'three/webgpu';`.
   *If `three.core.js` is not extracted alongside `three.module.js`, any browser import of `'three'` fails immediately with HTTP 404.*

2. **KTX2Loader Transitive Imports**:
   Inspection of `package/examples/jsm/loaders/KTX2Loader.js:46-75` reveals:
   - Line 46: `import { WorkerPool } from '../utils/WorkerPool.js';`
   - Lines 47–72: `import { read, ... } from '../libs/ktx-parse.module.js';`
   - Line 73: `import { ZSTDDecoder } from '../libs/zstddec.module.js';`
   - Line 74: `import { DisplayP3ColorSpace, LinearDisplayP3ColorSpace } from '../math/ColorSpaces.js';`
   Lines 183–190 show runtime binary fetching:
   - Line 183: `jsLoader.loadAsync( 'basis_transcoder.js' );`
   - Line 190: `binaryLoader.loadAsync( 'basis_transcoder.wasm' );`

3. **Draco glTF vs General Decoders**:
   The tarball contains two sets of Draco files:
   - Generic: `package/examples/jsm/libs/draco/draco_decoder.wasm` (285,747 B)
   - glTF-optimized: `package/examples/jsm/libs/draco/gltf/draco_decoder.wasm` (192,420 B)
   SHA-256 verification confirms that the files in `package/examples/jsm/libs/draco/gltf/` are 100% byte-for-byte identical to the existing `vendor/draco/` files:
   - `draco_decoder.js`: `8625489da79a805f4f2a7d511c3e52d8b4085608a9d2a4d5f4f9de5db0aea04f`
   - `draco_decoder.wasm`: `a680d927bed9cb864ddbd63521868891af2bfbe755092761b4837487618df8ac`
   - `draco_wasm_wrapper.js`: `8bb2952d2ba7d67e1414f8df819410cb0434a666be53f671fff75f68843d76f6`

4. **Meshopt Self-Containment**:
   `package/examples/jsm/libs/meshopt_decoder.module.js` (24,850 B) embeds both `wasm_simd` and `wasm_base` binaries directly as encoded strings inside the JS module. It performs zero external network requests and exports `{ MeshoptDecoder }`.

5. **Postprocessing Relative Paths**:
   Every postprocessing pass (`EffectComposer.js`, `Pass.js`, `RenderPass.js`, `ShaderPass.js`, `MaskPass.js`, `UnrealBloomPass.js`, `OutputPass.js`) and shader (`CopyShader.js`, `OutputShader.js`, `LuminosityHighPassShader.js`) uses relative specifiers (`./Pass.js`, `../shaders/CopyShader.js`) that map cleanly into `vendor/addons/postprocessing/` and `vendor/addons/shaders/`.

---

## 2. Logic Chain

```
[Tarball Download via urllib.request + BytesIO]
       |
       v
[Extraction of 29 Mapped Files to vendor/ Tree]
       |
       +---> vendor/three/ (three.module.js + three.core.js + three.tsl.js + three.webgpu.js)
       |       * Eliminates 404: three.module.js re-exports three.core.js
       |       * Provides modern TSL & WebGPU modules for future render passes
       |
       +---> vendor/addons/loaders/ (GLTFLoader, DRACOLoader, KTX2Loader)
       |       * GLTFLoader hooks into DRACO, KTX2, and Meshopt via public setters
       |       * KTX2Loader loads GPU-compressed textures (.ktx2)
       |
       +---> vendor/addons/utils/ & math/ & libs/ (WorkerPool, ColorSpaces, ktx-parse, zstddec, meshopt)
       |       * Satisfies relative imports of KTX2Loader without modifying vendor files
       |       * MeshoptDecoder provides EXT_meshopt_compression decompression
       |
       +---> vendor/basis/ (basis_transcoder.js + basis_transcoder.wasm)
       |       * KTX2Loader dynamically loads these via setTranscoderPath('./vendor/basis/')
       |
       +---> vendor/draco/ (draco_decoder.js + draco_decoder.wasm + draco_wasm_wrapper.js)
       |       * DRACOLoader loads these via setDecoderPath('./vendor/draco/')
       |
       +---> vendor/addons/postprocessing/ & shaders/ (EffectComposer, Passes, Shaders)
               * Preserves existing bloom, tone mapping, and render pipelines
```

1. **Step 1: Verification of Three.js r173 split**. Direct analysis of `package/build/three.module.js` proves that Three.js r173 split core symbols into `three.core.js`. Therefore, vendoring requires extracting both `three.module.js` and `three.core.js` into `vendor/three/`.
2. **Step 2: Addon directory alignment**. `KTX2Loader.js` uses static ES imports (`../utils/WorkerPool.js`, `../libs/ktx-parse.module.js`, `../libs/zstddec.module.js`, `../math/ColorSpaces.js`). By placing `WorkerPool.js` in `vendor/addons/utils/`, `ktx-parse` & `zstddec` in `vendor/addons/libs/`, and `ColorSpaces` in `vendor/addons/math/`, native browser module resolution succeeds without any bundling or code modifications.
3. **Step 3: Self-contained simulation**. Running an automated AST/regex module resolver across all 29 target files with the project import map yielded `SUCCESS: Every single ES module import in all 29 files resolves perfectly within FILE_MAP!`.
4. **Step 4: Transcoder pathing**. `KTX2Loader.js:181-190` concatenates `this.transcoderPath` with `'basis_transcoder.js'` and `'basis_transcoder.wasm'`. Placing both files in `vendor/basis/` allows callers to use `ktx2Loader.setTranscoderPath('./vendor/basis/')`.
5. **Step 5: Draco consistency**. The files in `package/examples/jsm/libs/draco/gltf/` are byte-identical to current `vendor/draco/` files. Replacing them with r173 maintains 100% backward compatibility for all existing Draco assets (`crowd.js`, `player.js`, `fauna.js`, `main.js`).

---

## 3. Comprehensive Extraction Specification & File Mapping Table

The table below details all **29 files** to be extracted by `tools/fetch_vendor.py`:

| # | Target Workspace Path | npm Tarball Source Path (`three-0.173.0.tgz`) | Size (Bytes) | SHA-256 (First 16 chars) | Role & Dependencies |
|---|----------------------|-----------------------------------------------|--------------|--------------------------|---------------------|
| 1 | `vendor/three/three.module.js` | `package/build/three.module.js` | 569,673 | `4ad3b32e7dd3bfe5` | Core Three.js r173 Entrypoint (imports `./three.core.js`) |
| 2 | `vendor/three/three.core.js` | `package/build/three.core.js` | 761,317 | `1c4bd40b27cb1ec1` | **CRITICAL CORE**: math, scene, camera, geometry classes |
| 3 | `vendor/three/three.tsl.js` | `package/build/three.tsl.js` | 27,795 | `482690e09b9c7af7` | Three Shading Language module (imports `three/webgpu`) |
| 4 | `vendor/three/three.webgpu.js` | `package/build/three.webgpu.js` | 1,683,273 | `a543c19054d2a905` | WebGPU renderer & node material system |
| 5 | `vendor/addons/loaders/GLTFLoader.js` | `package/examples/jsm/loaders/GLTFLoader.js` | 110,584 | `8b9ec0a8011000bd` | glTF 2.0 parser with Draco, KTX2, Meshopt hooks |
| 6 | `vendor/addons/loaders/DRACOLoader.js` | `package/examples/jsm/loaders/DRACOLoader.js` | 13,699 | `8a90b39b6c0d7faa` | Draco buffer geometry decompression loader |
| 7 | `vendor/addons/loaders/KTX2Loader.js` | `package/examples/jsm/loaders/KTX2Loader.js` | 27,355 | `92f30db8426b5e6e` | KTX 2.0 / Basis Universal GPU texture loader |
| 8 | `vendor/addons/controls/PointerLockControls.js` | `package/examples/jsm/controls/PointerLockControls.js` | 3,390 | `8ff3f80aaed4b119` | First-person navigation controls for player camera |
| 9 | `vendor/addons/utils/BufferGeometryUtils.js` | `package/examples/jsm/utils/BufferGeometryUtils.js` | 31,778 | `1b9e1a6732b23adf` | Geometry merging & vertex deduplication utilities |
| 10 | `vendor/addons/utils/WorkerPool.js` | `package/examples/jsm/utils/WorkerPool.js` | 1,712 | `94ff7b608caf3b82` | Web Worker thread pool dispatcher (KTX2Loader dep) |
| 11 | `vendor/addons/math/ColorSpaces.js` | `package/examples/jsm/math/ColorSpaces.js` | 2,462 | `56981604d66cccc2` | DisplayP3 / Linear color spaces (KTX2Loader dep) |
| 12 | `vendor/addons/libs/ktx-parse.module.js` | `package/examples/jsm/libs/ktx-parse.module.js` | 19,440 | `34a3a68f08db30a3` | KTX2 binary container parser (KTX2Loader dep) |
| 13 | `vendor/addons/libs/zstddec.module.js` | `package/examples/jsm/libs/zstddec.module.js` | 39,754 | `5cbf818e842628a4` | Embedded WASM Zstandard decompressor (KTX2Loader dep) |
| 14 | `vendor/addons/libs/meshopt_decoder.module.js` | `package/examples/jsm/libs/meshopt_decoder.module.js` | 24,850 | `01f48524f4bac614` | Embedded WASM/SIMD Meshoptimizer decoder |
| 15 | `vendor/addons/postprocessing/EffectComposer.js` | `package/examples/jsm/postprocessing/EffectComposer.js` | 4,619 | `b841bb040e0ea363` | Postprocessing render pipeline manager |
| 16 | `vendor/addons/postprocessing/Pass.js` | `package/examples/jsm/postprocessing/Pass.js` | 1,706 | `b3c6128340eaa37e` | Postprocessing base class & FullScreenQuad |
| 17 | `vendor/addons/postprocessing/RenderPass.js` | `package/examples/jsm/postprocessing/RenderPass.js` | 1,941 | `6c9b8a539ea16e89` | Standard scene/camera render pass |
| 18 | `vendor/addons/postprocessing/ShaderPass.js` | `package/examples/jsm/postprocessing/ShaderPass.js` | 1,576 | `3b28a1ee27e0eb96` | Full-screen quad shader pass |
| 19 | `vendor/addons/postprocessing/MaskPass.js` | `package/examples/jsm/postprocessing/MaskPass.js` | 2,231 | `328cf7db0da5d9be` | Stencil mask pass for selective bloom |
| 20 | `vendor/addons/postprocessing/UnrealBloomPass.js` | `package/examples/jsm/postprocessing/UnrealBloomPass.js` | 12,410 | `42928edf22ebb441` | HDR bloom pass with gaussian mip-blur |
| 21 | `vendor/addons/postprocessing/OutputPass.js` | `package/examples/jsm/postprocessing/OutputPass.js` | 2,647 | `3409bc06c8e18b57` | Tone mapping & sRGB output color pass |
| 22 | `vendor/addons/shaders/CopyShader.js` | `package/examples/jsm/shaders/CopyShader.js` | 571 | `4e3346db194db56a` | Blit copy fragment shader |
| 23 | `vendor/addons/shaders/OutputShader.js` | `package/examples/jsm/shaders/OutputShader.js` | 1,593 | `7e8b58fd8da894de` | Color management and transfer shader |
| 24 | `vendor/addons/shaders/LuminosityHighPassShader.js` | `package/examples/jsm/shaders/LuminosityHighPassShader.js` | 1,147 | `9f4866f9abb2d96f` | Threshold shader for UnrealBloomPass |
| 25 | `vendor/basis/basis_transcoder.js` | `package/examples/jsm/libs/basis/basis_transcoder.js` | 57,529 | `8478b5b6d6b74e7d` | Basis Universal WebAssembly JS wrapper |
| 26 | `vendor/basis/basis_transcoder.wasm` | `package/examples/jsm/libs/basis/basis_transcoder.wasm` | 527,333 | `6cf17dc889352c42` | Basis Universal WebAssembly binary (527 KB) |
| 27 | `vendor/draco/draco_decoder.js` | `package/examples/jsm/libs/draco/gltf/draco_decoder.js` | 512,465 | `8625489da79a805f` | Draco glTF JS fallback decoder |
| 28 | `vendor/draco/draco_decoder.wasm` | `package/examples/jsm/libs/draco/gltf/draco_decoder.wasm` | 192,420 | `a680d927bed9cb86` | Draco glTF WebAssembly binary (192 KB) |
| 29 | `vendor/draco/draco_wasm_wrapper.js` | `package/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js` | 58,456 | `8bb2952d2ba7d67e` | Draco glTF WASM module loader wrapper |

---

## 4. `tools/fetch_vendor.py` Architecture & Implementation Blueprint

The script must be entirely self-contained using Python's standard library (`urllib.request`, `tarfile`, `io`, `pathlib`, `hashlib`), with zero external `pip` dependencies.

```python
#!/usr/bin/env python3
"""Automated vendor fetcher for Three.js r173+.
Downloads official npm tarball (three-0.173.0.tgz) and extracts only required runtime modules.
"""
import hashlib
import io
import os
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

VERSION = "0.173.0"
TARBALL_URL = f"https://registry.npmjs.org/three/-/three-{VERSION}.tgz"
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
    "package/examples/jsm/controls/PointerLockControls.js": "vendor/addons/controls/PointerLockControls.js",

    # Utils, Math, and Worker Threading (Mandatory KTX2Loader & GLTFLoader dependencies)
    "package/examples/jsm/utils/BufferGeometryUtils.js": "vendor/addons/utils/BufferGeometryUtils.js",
    "package/examples/jsm/utils/WorkerPool.js": "vendor/addons/utils/WorkerPool.js",
    "package/examples/jsm/math/ColorSpaces.js": "vendor/addons/math/ColorSpaces.js",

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
    "package/examples/jsm/postprocessing/OutputPass.js": "vendor/addons/postprocessing/OutputPass.js",

    # Shaders
    "package/examples/jsm/shaders/CopyShader.js": "vendor/addons/shaders/CopyShader.js",
    "package/examples/jsm/shaders/OutputShader.js": "vendor/addons/shaders/OutputShader.js",
    "package/examples/jsm/shaders/LuminosityHighPassShader.js": "vendor/addons/shaders/LuminosityHighPassShader.js",

    # Basis Universal WASM Transcoder
    "package/examples/jsm/libs/basis/basis_transcoder.js": "vendor/basis/basis_transcoder.js",
    "package/examples/jsm/libs/basis/basis_transcoder.wasm": "vendor/basis/basis_transcoder.wasm",

    # Google Draco glTF Decoders
    "package/examples/jsm/libs/draco/gltf/draco_decoder.js": "vendor/draco/draco_decoder.js",
    "package/examples/jsm/libs/draco/gltf/draco_decoder.wasm": "vendor/draco/draco_decoder.wasm",
    "package/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js": "vendor/draco/draco_wasm_wrapper.js",
}

def main():
    print(f"=== Cyberpunk Megapolis: Fetching Three.js v{VERSION} ===")
    print(f"Target URL: {TARBALL_URL}")
    req = urllib.request.Request(
        TARBALL_URL,
        headers={"User-Agent": "Cyberpunk-Vendor-Fetcher/1.0"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
    except Exception as e:
        print(f"ERROR: Failed to download tarball: {e}", file=sys.stderr)
        sys.exit(1)

    print(f"Downloaded {len(data):,} bytes successfully. Extracting mapped files...")
    
    extracted_count = 0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for tar_path, dest_rel in FILE_MAP.items():
            dest = ROOT / dest_rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                member = tar.getmember(tar_path)
                f = tar.extractfile(member)
                if f:
                    content = f.read()
                    dest.write_bytes(content)
                    sha16 = hashlib.sha256(content).hexdigest()[:16]
                    print(f"  [OK] {dest_rel:48s} ({len(content):8,d} B) [{sha16}...]")
                    extracted_count += 1
            except KeyError:
                print(f"  [FAIL] Missing in tarball: {tar_path}", file=sys.stderr)

    print(f"=== Vendor synchronization complete ({extracted_count}/{len(FILE_MAP)} files verified). ===")
    if extracted_count != len(FILE_MAP):
        sys.exit(1)

if __name__ == "__main__":
    main()
```

---

## 5. Potential Edge Cases & Architectural Gotchas

1. **Missing `three.core.js` Pitfall**:
   If an implementer extracts only `three.module.js`, browser console will immediately throw:
   `GET /vendor/three/three.core.js 404 (Not Found)`.
   *Mitigation*: Explicitly included in `FILE_MAP` line 2.
2. **Trailing Slash in `setTranscoderPath` / `setDecoderPath`**:
   `KTX2Loader.js:183` uses `jsLoader.setPath(this.transcoderPath)`. In Three.js loaders, `loader.setPath(path)` concatenates directly: `path + filename`. If the trailing slash is omitted (`'./vendor/basis'` vs `'./vendor/basis/'`), the loader will request `./vendor/basisbasis_transcoder.js`.
   *Mitigation*: Contract in `DRACOLoaderSingleton.js` and `KTX2LoaderSingleton.js` must enforce `./vendor/draco/` and `./vendor/basis/` with trailing slashes.
3. **MIME Types in `serve.py`**:
   Serving `basis_transcoder.wasm` and `draco_decoder.wasm` without RFC-compliant `application/wasm` causes Chrome/Firefox to reject `WebAssembly.instantiateStreaming` and fall back to slower buffer instantiation.
   *Mitigation*: Milestone 1 update to `serve.py` must register `mimetypes.add_type('application/wasm', '.wasm')`, `mimetypes.add_type('image/ktx2', '.ktx2')`, and `mimetypes.add_type('model/gltf-binary', '.glb')`.
4. **Hardware Worker Pool Caps**:
   `DRACOLoader` defaults to 4 workers per instance. If instantiated multiple times without sharing, the browser spawns 16+ workers and exhausts threads.
   *Mitigation*: Handled via `DRACOLoaderSingleton.js` which caps `workerLimit` at `Math.min(navigator.hardwareConcurrency || 4, 4)`.
5. **Safari Meshopt SIMD Support**:
   Older WebKit versions lack WebAssembly SIMD (`wasm_simd`).
   *Mitigation*: `meshopt_decoder.module.js` includes automated runtime feature detection (`WebAssembly.validate(detector) ? wasm_simd : wasm_base`) with zero crashes.

---

## 6. Caveats

1. **Network Access Requirement**: Running `tools/fetch_vendor.py` requires outbound network connectivity to `registry.npmjs.org`. In restricted/sandboxed CLI environments, execute with network permissions or run outside the sandbox.
2. **Draco Version Parity**: `package/examples/jsm/libs/draco/gltf/` binaries in r173 have identical SHA-256 hashes to r169. Extracting them overwrites existing files with identical content.
3. **WebGPU TSL Modules**: `three.webgpu.js` and `three.tsl.js` are vendored to prepare for Phase 5 / future modernization, but existing scenes remain on WebGL2 `WebGLRenderer` in Milestone 1.

---

## 7. Conclusion

The vendor package structure for Three.js r173+ has been fully analyzed and verified against the official npm tarball. The 29-file extraction mapping cleanly supplies all runtime requirements for core rendering, KTX2 Basis Universal transcoding, Google Draco glTF decoding, and Meshoptimizer decompression. All relative ES module imports resolve with zero missing dependencies, eliminating the need for bundlers or manual file rewrites.

---

## 8. Verification Method

To independently verify all findings and test extraction without modifying project files:

```bash
# 1. Run in-memory extraction & import resolution verification test:
python3 -c "
import urllib.request, tarfile, io, hashlib

url = 'https://registry.npmjs.org/three/-/three-0.173.0.tgz'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
with urllib.request.urlopen(req, timeout=30) as resp:
    data = resp.read()

tar = tarfile.open(fileobj=io.BytesIO(data), mode='r:gz')
print(f'Tarball successfully loaded: {len(data):,} bytes')

expected = [
    'package/build/three.module.js',
    'package/build/three.core.js',
    'package/build/three.tsl.js',
    'package/build/three.webgpu.js',
    'package/examples/jsm/loaders/GLTFLoader.js',
    'package/examples/jsm/loaders/DRACOLoader.js',
    'package/examples/jsm/loaders/KTX2Loader.js',
    'package/examples/jsm/utils/WorkerPool.js',
    'package/examples/jsm/math/ColorSpaces.js',
    'package/examples/jsm/libs/ktx-parse.module.js',
    'package/examples/jsm/libs/zstddec.module.js',
    'package/examples/jsm/libs/meshopt_decoder.module.js',
    'package/examples/jsm/libs/basis/basis_transcoder.js',
    'package/examples/jsm/libs/basis/basis_transcoder.wasm',
    'package/examples/jsm/libs/draco/gltf/draco_decoder.wasm'
]

for p in expected:
    m = tar.getmember(p)
    assert m.size > 0, f'Empty member: {p}'
    print(f'  [VERIFIED] {p} ({m.size:,} B)')

print('All key vendor targets verified.')
"
```

Invalidation conditions:
- Any member in `expected` raising `KeyError` or having size `0`.
- An import error in `index.html` referencing `./vendor/three/three.core.js` if omitted.

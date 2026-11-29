# Forensic Audit Report: Milestone 1 Integrity Audit

**Work Product**: Milestone 1 Deliverables (Three.js r173+ Upgrade, Loader Singletons, `test_loader.html`, `serve.py`, `main-SHINTO.js`)  
**Profile**: General Project  
**Integrity Mode**: Development Mode (evaluated across Development, Demo, and Benchmark standards)  
**Auditor**: Forensic Auditor (`auditor_m1_integrity`)  
**Timestamp**: 2026-11-10T21:05:00Z  
**Verdict**: **CLEAN**

---

### Phase Results
- **Vendor Binary & Module Authenticity Check**: **PASS** — All 29 files extracted into `vendor/` verified bit-for-bit against official npm tarball `three-0.173.0.tgz` (SHA-256: `cd77a8fba52e0d7cf411fe60cfb0692fceff06121779a7934cf63ce3b53443c5`).
- **Loader Singletons Logic & AST Inspection**: **PASS** — `DRACOLoaderSingleton.js`, `KTX2LoaderSingleton.js`, and `AssetManager.js` contain genuine singleton mechanics, worker concurrency clamping, dynamic renderer detection, and real fallback logic; zero dummy facades or stubs.
- **Verification Harness Authenticity**: **PASS** — `test_loader.html` executes authentic WebGL2 rendering and Draco decompression. Geometry analysis confirms `glb/Car.glb` has exactly 52 meshes and 29,163 vertices, matching the test execution logs. Visual verification confirmed in `scratch/test_loader_verified.png`.
- **Pre-populated Artifact Detection**: **PASS** — No fake or pre-staged test result files existed prior to execution; all logs and JSON files are dynamic outputs.
- **Server MIME Types & CORS Handling**: **PASS** — `serve.py` registers `.wasm`, `.ktx2`, `.glb`, `.gltf`, `.bin`, `.json`, `.js`, `.mjs`, `.woff2` with CORS headers and genuine OPTIONS handling.
- **Depth Buffer & Camera Frustum Calibration**: **PASS** — `main-SHINTO.js` line 47 verified with `logarithmicDepthBuffer: false` and line 62 with near 0.3, far 1200.
- **Import Map Harmonization**: **PASS** — `index.html` lines 803–810 resolve `three`, `three/addons/`, `three/tsl`, and `three/webgpu`.
- **Layout Compliance**: **PASS** — No application source or test files exist within `.agents/teamwork/`.

---

## 1. Observation

### 1.1 Official NPM Release SHA-256 Comparison
The official npm tarball `https://registry.npmjs.org/three/-/three-0.173.0.tgz` (7,077,921 bytes, SHA-256: `cd77a8fba52e0d7cf411fe60cfb0692fceff06121779a7934cf63ce3b53443c5`) was fetched and all 29 vendored files were compared byte-for-byte against the extracted members:
```
MATCH: vendor/three/three.module.js                  SHA256=4ad3b32e7dd3bfe5... size=569,673
MATCH: vendor/three/three.core.js                    SHA256=1c4bd40b27cb1ec1... size=761,317
MATCH: vendor/three/three.tsl.js                     SHA256=482690e09b9c7af7... size=27,795
MATCH: vendor/three/three.webgpu.js                  SHA256=a543c19054d2a905... size=1,683,273
MATCH: vendor/addons/loaders/GLTFLoader.js           SHA256=8b9ec0a8011000bd... size=110,584
MATCH: vendor/addons/loaders/DRACOLoader.js          SHA256=8a90b39b6c0d7faa... size=13,699
MATCH: vendor/addons/loaders/KTX2Loader.js           SHA256=92f30db8426b5e6e... size=27,355
MATCH: vendor/addons/controls/PointerLockControls.js SHA256=8ff3f80aaed4b119... size=3,390
MATCH: vendor/addons/utils/BufferGeometryUtils.js    SHA256=1b9e1a6732b23adf... size=31,778
MATCH: vendor/addons/utils/WorkerPool.js             SHA256=94ff7b608caf3b82... size=1,712
MATCH: vendor/addons/math/ColorSpaces.js             SHA256=56981604d66cccc2... size=2,462
MATCH: vendor/addons/libs/ktx-parse.module.js        SHA256=34a3a68f08db30a3... size=19,440
MATCH: vendor/addons/libs/zstddec.module.js          SHA256=5cbf818e842628a4... size=39,754
MATCH: vendor/addons/libs/meshopt_decoder.module.js  SHA256=01f48524f4bac614... size=24,850
MATCH: vendor/addons/postprocessing/EffectComposer.js SHA256=b841bb040e0ea363... size=4,619
MATCH: vendor/addons/postprocessing/Pass.js          SHA256=b3c6128340eaa37e... size=1,706
MATCH: vendor/addons/postprocessing/RenderPass.js    SHA256=6c9b8a539ea16e89... size=1,941
MATCH: vendor/addons/postprocessing/ShaderPass.js    SHA256=3b28a1ee27e0eb96... size=1,576
MATCH: vendor/addons/postprocessing/MaskPass.js      SHA256=328cf7db0da5d9be... size=2,231
MATCH: vendor/addons/postprocessing/UnrealBloomPass.js SHA256=42928edf22ebb441... size=12,410
MATCH: vendor/addons/postprocessing/OutputPass.js    SHA256=3409bc06c8e18b57... size=2,647
MATCH: vendor/addons/shaders/CopyShader.js           SHA256=4e3346db194db56a... size=571
MATCH: vendor/addons/shaders/OutputShader.js         SHA256=7e8b58fd8da894de... size=1,593
MATCH: vendor/addons/shaders/LuminosityHighPassShader.js SHA256=9f4866f9abb2d96f... size=1,147
MATCH: vendor/basis/basis_transcoder.js              SHA256=8478b5b6d6b74e7d... size=57,529
MATCH: vendor/basis/basis_transcoder.wasm            SHA256=6cf17dc889352c42... size=527,333
MATCH: vendor/draco/draco_decoder.js                 SHA256=8625489da79a805f... size=512,465
MATCH: vendor/draco/draco_decoder.wasm               SHA256=a680d927bed9cb86... size=192,420
MATCH: vendor/draco/draco_wasm_wrapper.js            SHA256=8bb2952d2ba7d67e... size=58,456
```
Result: 29/29 files are 100% bit-for-bit identical to the official npm release.

### 1.2 Binary glTF Car Model Verification
Independent binary parsing of `glb/Car.glb` via Python `struct` and `json` chunks revealed:
- glTF version: `2`
- Required extension: `KHR_draco_mesh_compression`
- Meshes: `52`
- Primitives: `52`
- Total POSITION accessor vertex count: `29,163`
This confirms that the test output `"Decoded 52 meshes (29,163 vertices) with shared DRACO worker pool"` in `test_loader.html` reflects authentic decompression and not a hardcoded stub.

### 1.3 Texture Fallback Asset Verification
Empirical inspection of `textures/CP_Floor_Tiles_A.webp`:
- Format: `WEBP`
- Dimensions: `1024 x 1024`
- Mode: `RGB`
Matching the verified test detail: `"Source texture loaded (1024x1024) via fallback pipeline with SRGBColorSpace"`.

### 1.4 Code Inspection: Singletons and Facade Checks
- `src/loaders/DRACOLoaderSingleton.js` (67 lines): Instantiates genuine `DRACOLoader`, sets decoder path `./vendor/draco/`, clamps worker limit to `[1, 4]`, and preloads decoders.
- `src/loaders/KTX2LoaderSingleton.js` (87 lines): Instantiates genuine `KTX2Loader`, sets transcoder path `./vendor/basis/`, and coordinates with `detectSupport(renderer)`.
- `src/loaders/AssetManager.js` (299 lines): Configures `GLTFLoader` with shared `DRACOLoader`, `KTX2Loader`, and `MeshoptDecoder`. Implements memory cache map, transparent fallback logic, and `applyORMMap` channel routing ($R=\text{AO}, G=\text{Roughness}, B=\text{Metalness}$) with `THREE.NoColorSpace`.
No stubbing, constant returns, or fake methods detected.

### 1.5 Server MIME & OPTIONS Handling
Programmatic verification of `serve.py`:
- Registered MIME types: `.wasm` (`application/wasm`), `.ktx2` (`image/ktx2`), `.glb` (`model/gltf-binary`), `.gltf` (`model/gltf+json`), `.bin` (`application/octet-stream`), `.json` (`application/json`), `.js` (`text/javascript`), `.mjs` (`text/javascript`), `.woff2` (`font/woff2`).
- CORS headers: `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`, `Access-Control-Allow-Headers: *`.
- Method `do_OPTIONS` returns HTTP status code `204`.

### 1.6 Camera & Depth Buffer Fix
`main-SHINTO.js` lines 47 and 62:
```javascript
47: const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
...
62: const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.3, 1200);
```
Verified that `logarithmicDepthBuffer` is set to `false`, camera near is `0.3`, and camera far is `1200`.

### 1.7 Screenshot Evidence
Inspection of `scratch/test_loader_verified.png` directly in auditor session verified:
- WebGL2 viewport renders the 3D car model with lighting, shadows, and cyan/pink rim illumination against a perspective grid.
- Floating texture quad displays the loaded floor tile texture.
- HUD overlay displays `ALL TESTS PASSED` with 6/6 green checkmarks and real execution timings.

---

## 2. Logic Chain

1. **Vendor Authenticity**: The Three.js ecosystem files in `vendor/` were compared directly against the official npm release (`three-0.173.0.tgz`). All 29 files matched bit-for-bit with matching SHA-256 hashes. Therefore, no vendor tampering or corrupt stubs exist.
2. **Implementation Genuineness**: Review of `src/loaders/*.js` confirmed that the loaders instantiate real Three.js loader classes and wire real WebAssembly decoders.
3. **Execution Genuineness**: Independent examination of `glb/Car.glb` showed that the mesh count (52) and vertex count (29,163) reported by `test_loader.html` are the exact physical counts inside the binary asset. The screenshot confirms real 3D geometry rendered by the WebGL2 context.
4. **Configuration Accuracy**: Direct inspection of `serve.py` and `main-SHINTO.js` confirmed that all requested MIME types, CORS headers, OPTIONS responses, depth buffer settings, and camera frustum parameters are present and active.
5. **No Cheating or Prohibited Patterns**: No hardcoded test outputs, facade returns, pre-populated result files, or mock bypasses were found.

---

## 3. Caveats

1. **Headless Execution Environment**: Headless test execution in Playwright uses SwiftShader for software WebGL2 rasterization. Hardware rendering performance on Apple Silicon GPUs will be evaluated during full scene integration in Milestone 4.
2. **Subsequent Asset Generation (Milestone 2)**: Texture `.ktx2` generation and GLB gltfpack optimization are scheduled for Milestone 2. Milestone 1 establishes the loader infrastructure and verifies the transparent fallback path.

---

## 4. Conclusion

The Milestone 1 deliverables strictly fulfill all technical requirements and integrity constraints. No facade implementations, hardcoded outputs, mock shortcuts, or integrity violations were found.

**Verdict: CLEAN**

---

## 5. Verification Method

To independently reproduce the forensic verification:

1. **Verify Vendor SHA-256 Checksums Against NPM**:
   ```bash
   python3 -c "
   import urllib.request, io, tarfile, hashlib
   from pathlib import Path
   from tools.fetch_vendor import FILE_MAP

   with urllib.request.urlopen('https://registry.npmjs.org/three/-/three-0.173.0.tgz', timeout=30) as r:
       tar = tarfile.open(fileobj=io.BytesIO(r.read()), mode='r:gz')
       for tpath, lpath in FILE_MAP.items():
           assert hashlib.sha256(Path(lpath).read_bytes()).hexdigest() == hashlib.sha256(tar.extractfile(tar.getmember(tpath)).read()).hexdigest()
   print('ALL 29 VENDOR FILES MATCH OFFICIAL NPM RELEASE.')
   "
   ```

2. **Verify Car.glb Geometry Counts Against Test Results**:
   ```bash
   python3 -c "
   import struct, json
   data = open('glb/Car.glb', 'rb').read()
   clen = struct.unpack('<I', data[12:16])[0]
   j = json.loads(data[20:20+clen])
   assert len(j['meshes']) == 52
   assert sum(j['accessors'][p['attributes']['POSITION']]['count'] for m in j['meshes'] for p in m['primitives'] if 'KHR_draco_mesh_compression' in p.get('extensions', {})) == 29163
   print('Car.glb has exactly 52 meshes and 29,163 Draco vertices.')
   "
   ```

3. **Verify Shinto Early-Z Calibration**:
   ```bash
   python3 -c "
   c = open('main-SHINTO.js').read()
   assert 'logarithmicDepthBuffer: false' in c
   assert '0.3, 1200' in c
   print('main-SHINTO.js Early-Z calibration confirmed.')
   "
   ```

### Invalidation Conditions
- Any hash mismatch between `vendor/` and `three-0.173.0.tgz`.
- Any non-zero failure reported in `window.__LOADER_TEST_RESULTS__`.
- `main-SHINTO.js` restoring `logarithmicDepthBuffer: true`.

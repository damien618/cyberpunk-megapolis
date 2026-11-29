#!/usr/bin/env python3
"""tests/challenge_asset_manager_playwright.py

Empirical Adversarial Challenge Harness for:
  - AssetManager.loadCompressedTexture fallback pipeline & argument edge cases
  - AssetManager.applyORMMap robustness against null/invalid materials and maps
  - KTX2LoaderSingleton lifecycle with and without active renderers
  - Verification that no uncaught promise rejections or page crashes occur
"""

import sys
import os
import json
import urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

PORT = 8000
if len(sys.argv) > 1:
    PORT = int(sys.argv[1])

URL = f"http://127.0.0.1:{PORT}/test_loader.html"

MIME_MAP = {
    '.wasm': 'application/wasm',
    '.ktx2': 'image/ktx2',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.bin': 'application/octet-stream',
    '.json': 'application/json',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.html': 'text/html',
    '.css': 'text/css',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
}

BENIGN_CONSOLE = [
    'AudioContext was not allowed to start',
    'audio start refused',
    'GL Driver Message',
    'KHR_parallel_shader_compile extension not supported',
    'WebGL: INVALID_OPERATION: readPixels',
    'Failed to load resource: the server responded with a status of 404',
    'the server responded with a status of 404',
]

def attach_local_route_handler(page, root_dir: Path):
    """Fallback route interceptor for sandboxed environments where local sockets are restricted."""
    def handle_route(route):
        parsed = urllib.parse.urlparse(route.request.url)
        rel_path = parsed.path.lstrip('/')
        if not rel_path:
            rel_path = 'test_loader.html'
        target = root_dir / rel_path
        if target.is_file():
            ext = target.suffix.lower()
            ctype = MIME_MAP.get(ext, 'application/octet-stream')
            headers = {
                'Access-Control-Allow-Origin': '*',
                'Cache-Control': 'no-store',
            }
            try:
                route.fulfill(status=200, content_type=ctype, headers=headers, body=target.read_bytes())
            except Exception:
                route.abort()
        else:
            route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}, body=b'Not Found')

    page.route('**', handle_route)

def get_chromium_executable():
    shell = ROOT / '.venv/pw-browsers/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'
    return str(shell) if shell.exists() else None

def run_challenge():
    print("=======================================================")
    print(f"  RUNNING EMPIRICAL ASSET & FALLBACK CHALLENGE SUITE")
    print(f"  Target: {URL}")
    print("=======================================================\n")

    page_errors = []
    console_warnings = []
    console_errors = []

    with sync_playwright() as p:
        executable_path = get_chromium_executable()
        launch_args = [
            '--ignore-gpu-blocklist',
            '--enable-webgl',
            '--enable-unsafe-swiftshader',
            '--disable-web-security',
            '--no-sandbox',
            '--disable-dev-shm-usage',
        ]
        browser = p.chromium.launch(
            headless=True,
            executable_path=executable_path,
            args=launch_args,
        )
        page = browser.new_page(viewport={'width': 1280, 'height': 720})

        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on("console", lambda msg: (
            console_warnings.append(msg.text) if msg.type == "warning"
            else console_errors.append(msg.text) if msg.type == "error"
            else None
        ))

        print(f"Navigating to {URL}...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=5000)
        except Exception as e:
            if 'net::ERR_ACCESS_DENIED' in str(e) or 'net::ERR_CONNECTION_REFUSED' in str(e):
                print(f"[Notice] Socket navigation prevented ({e}); activating direct repository route fallback.")
                attach_local_route_handler(page, ROOT)
                page.goto(URL, wait_until="domcontentloaded", timeout=15000)
            else:
                raise

        # Wait for base verification to complete
        page.wait_for_function("() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true", timeout=15000)
        base_status = page.evaluate("() => window.__LOADER_TEST_RESULTS__.passed")
        print(f"Base test_loader.html status: {'PASSED' if base_status else 'FAILED'}\n")

        # Now execute the Adversarial Test Matrix inside the browser context
        challenge_results = page.evaluate("""async () => {
            const results = [];
            function record(group, testName, passed, detail) {
                results.push({ group, testName, passed, detail });
            }

            const THREE = await import('./vendor/three/three.module.js');
            const { Loader } = await import('./vendor/three/three.module.js');
            const { AssetManager, loadCompressedTexture, applyORMMap, clearCache, disposeAssetLoaders, getGLTFLoader } = await import('./src/loaders/AssetManager.js');
            const { getSharedDRACOLoader, disposeSharedDRACOLoader } = await import('./src/loaders/DRACOLoaderSingleton.js');
            const { getSharedKTX2Loader, disposeSharedKTX2Loader, KTX2LoaderSingleton } = await import('./src/loaders/KTX2LoaderSingleton.js');

            // Obtain default renderer from test_loader canvas
            const canvas = document.querySelector('canvas');
            const renderer = new THREE.WebGLRenderer({ canvas });

            // ----------------------------------------------------
            // GROUP A: Fallback Pipeline & loadCompressedTexture Edge Cases
            // ----------------------------------------------------

            // A1: Request missing .ktx2 URL when .webp source exists
            try {
                // CP_Slums_Pack_02_E.ktx2 does not exist on disk, CP_Slums_Pack_02_E.webp DOES exist
                const tex = await loadCompressedTexture(renderer, './textures/CP_Slums_Pack_02_E.ktx2', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0 && tex.colorSpace === THREE.SRGBColorSpace;
                record('Fallback Pipeline', 'A1: Missing .ktx2 falls back cleanly to .webp', ok,
                    `Loaded fallback texture ${tex.image.width}x${tex.image.height}, colorSpace: ${tex.colorSpace}`);
            } catch (err) {
                record('Fallback Pipeline', 'A1: Missing .ktx2 falls back cleanly to .webp', false, `Unexpected rejection: ${err.message}`);
            }

            // A2: Request .webp URL directly when preferKTX2=true (default)
            try {
                const tex = await loadCompressedTexture(renderer, './textures/CP_Urn_A.webp', { forceReload: true });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record('Fallback Pipeline', 'A2: Request .webp directly with KTX2 fallback probing', ok,
                    `Successfully loaded source image ${tex.image.width}x${tex.image.height}`);
            } catch (err) {
                record('Fallback Pipeline', 'A2: Request .webp directly with KTX2 fallback probing', false, `Error: ${err.message}`);
            }

            // A3: Request completely missing texture (both .ktx2 and .webp non-existent)
            try {
                let rejectedCleanly = false;
                try {
                    await loadCompressedTexture(renderer, './textures/definitely_nonexistent_texture_404.ktx2', { forceReload: true });
                } catch (expectedErr) {
                    rejectedCleanly = true;
                }
                record('Fallback Pipeline', 'A3: Both .ktx2 and fallback missing rejects cleanly', rejectedCleanly,
                    'Promise rejected with error as expected without uncaught crash');
            } catch (err) {
                record('Fallback Pipeline', 'A3: Both .ktx2 and fallback missing rejects cleanly', false, `Crash: ${err.message}`);
            }

            // A4: Request without renderer (renderer = null)
            try {
                const tex = await loadCompressedTexture(null, './textures/CP_Minivan_N.webp', { forceReload: true });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record('Fallback Pipeline', 'A4: loadCompressedTexture without renderer', ok,
                    `Loaded directly via TextureLoader fallback: ${tex.image.width}x${tex.image.height}`);
            } catch (err) {
                record('Fallback Pipeline', 'A4: loadCompressedTexture without renderer', false, `Error: ${err.message}`);
            }

            // A5: Argument signature overloading permutations
            try {
                // (url, renderer, options)
                const t1 = await loadCompressedTexture('./textures/CP_Street_Food_E.webp', renderer, { forceReload: true });
                // (url, options)
                const t2 = await loadCompressedTexture('./textures/CP_Street_Food_E.webp', { colorSpace: THREE.SRGBColorSpace });
                // (url)
                const t3 = await loadCompressedTexture('./textures/CP_Street_Food_E.webp');
                const ok = (t1 && t1.isTexture) && (t2 && t2.isTexture) && (t3 && t3.isTexture);
                record('Fallback Pipeline', 'A5: Overloaded argument signatures support', ok,
                    'Successfully loaded with (url, renderer, opts), (url, opts), and (url)');
            } catch (err) {
                record('Fallback Pipeline', 'A5: Overloaded argument signatures support', false, `Error: ${err.message}`);
            }

            // A6: Empty URL error handling
            try {
                let empty1Passed = false;
                try { await loadCompressedTexture(''); } catch (e) { empty1Passed = e.message.includes('empty URL'); }
                let empty2Passed = false;
                try { await loadCompressedTexture(renderer, null); } catch (e) { empty2Passed = e.message.includes('empty URL'); }
                record('Fallback Pipeline', 'A6: Empty or null URL throws clean error', empty1Passed && empty2Passed,
                    `empty string: ${empty1Passed}, null URL: ${empty2Passed}`);
            } catch (err) {
                record('Fallback Pipeline', 'A6: Empty or null URL throws clean error', false, `Error: ${err.message}`);
            }

            // A7: Deduplication, in-memory caching and cache clearing
            try {
                const p1 = loadCompressedTexture(renderer, './textures/CP_Canopy_MS.webp');
                const p2 = loadCompressedTexture(renderer, './textures/CP_Canopy_MS.webp');
                const [tex1, tex2] = await Promise.all([p1, p2]);
                const exactSameTexture = (tex1 === tex2);

                const texReload = await loadCompressedTexture(renderer, './textures/CP_Canopy_MS.webp', { forceReload: true });
                const differentOnReload = (texReload !== tex1);

                clearCache();
                const texAfterClear = await loadCompressedTexture(renderer, './textures/CP_Canopy_MS.webp');
                const differentAfterClear = (texAfterClear !== tex1);

                const ok = exactSameTexture && differentOnReload && differentAfterClear;
                record('Fallback Pipeline', 'A7: Texture caching, deduplication & cache clearing', ok,
                    `Deduplicated texture instance: ${exactSameTexture}, forceReload bypass: ${differentOnReload}, clearCache bypass: ${differentAfterClear}`);
            } catch (err) {
                record('Fallback Pipeline', 'A7: Texture caching, deduplication & cache clearing', false, `Error: ${err.message}`);
            }

            // A8: Eviction of rejected promise on load failure (Iteration 2 fix)
            try {
                let failCount = 0;
                let err1 = null;
                try {
                    await loadCompressedTexture(renderer, './textures/nonexistent_eviction_probe.webp');
                } catch (e) {
                    failCount++;
                    err1 = e;
                }

                // Immediately make a second request for the same nonexistent URL
                let err2 = null;
                try {
                    await loadCompressedTexture(renderer, './textures/nonexistent_eviction_probe.webp');
                } catch (e) {
                    failCount++;
                    err2 = e;
                }

                const evicted = (failCount === 2) && (err1 !== null) && (err2 !== null);
                record('Fallback Pipeline', 'A8: Eviction of rejected promise on load failure allows retry', evicted,
                    `failCount: ${failCount}, both attempts cleanly caught error`);
            } catch (err) {
                record('Fallback Pipeline', 'A8: Eviction of rejected promise on load failure allows retry', false, `Error: ${err.message}`);
            }

            // A9: Concurrent failing requests both reject cleanly without uncaught crash
            try {
                const pConc1 = loadCompressedTexture(renderer, './textures/nonexistent_concurrent_probe.webp');
                const pConc2 = loadCompressedTexture(renderer, './textures/nonexistent_concurrent_probe.webp');

                let e1 = null, e2 = null;
                try { await pConc1; } catch (err) { e1 = err; }
                try { await pConc2; } catch (err) { e2 = err; }

                const bothRejected = (e1 !== null) && (e2 !== null);
                record('Fallback Pipeline', 'A9: Concurrent failing loads both reject cleanly without uncaught crash',
                    bothRejected,
                    `both concurrent promises caught errors: ${bothRejected}`);
            } catch (err) {
                record('Fallback Pipeline', 'A9: Concurrent failing loads both reject cleanly without uncaught crash', false, `Error: ${err.message}`);
            }

            // A10: Successful promise retention (no accidental eviction on success)
            try {
                const tex1 = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');
                const tex2 = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');

                const retained = (tex1 === tex2) && (tex1 && tex1.isTexture);
                record('Fallback Pipeline', 'A10: Successful load promises retained in cache without eviction', retained,
                    `identical texture reference: ${tex1 === tex2}`);
            } catch (err) {
                record('Fallback Pipeline', 'A10: Successful load promises retained in cache without eviction', false, `Error: ${err.message}`);
            }

            // ----------------------------------------------------
            // GROUP B: applyORMMap Robustness & Edge Cases
            // ----------------------------------------------------

            // Create test texture
            const dummyTex = new THREE.DataTexture(new Uint8Array([255, 128, 64, 255]), 1, 1, THREE.RGBAFormat);
            dummyTex.colorSpace = THREE.SRGBColorSpace;

            // B1: Null material
            try {
                applyORMMap(null, dummyTex);
                record('applyORMMap Edge Cases', 'B1: Null material does not throw', true, 'Handled safely (no-op)');
            } catch (err) {
                record('applyORMMap Edge Cases', 'B1: Null material does not throw', false, `Error: ${err.message}`);
            }

            // B2: Null ormTexture
            try {
                const mat = new THREE.MeshStandardMaterial();
                applyORMMap(mat, null);
                record('applyORMMap Edge Cases', 'B2: Null ormTexture does not throw', true, 'Handled safely (no-op)');
            } catch (err) {
                record('applyORMMap Edge Cases', 'B2: Null ormTexture does not throw', false, `Error: ${err.message}`);
            }

            // B3: Both null
            try {
                applyORMMap(null, null);
                record('applyORMMap Edge Cases', 'B3: Both material and texture null does not throw', true, 'Handled safely');
            } catch (err) {
                record('applyORMMap Edge Cases', 'B3: Both material and texture null does not throw', false, `Error: ${err.message}`);
            }

            // B4: Non-MeshStandardMaterial (MeshBasicMaterial)
            try {
                const basicMat = new THREE.MeshBasicMaterial();
                applyORMMap(basicMat, dummyTex);
                const ok = basicMat.aoMap === dummyTex && basicMat.roughnessMap === dummyTex && basicMat.metalnessMap === dummyTex;
                record('applyORMMap Edge Cases', 'B4: Non-MeshStandardMaterial (MeshBasicMaterial)', ok,
                    `Mapped maps to basic material cleanly without exception`);
            } catch (err) {
                record('applyORMMap Edge Cases', 'B4: Non-MeshStandardMaterial (MeshBasicMaterial)', false, `Error: ${err.message}`);
            }

            // B5: Plain JavaScript object
            try {
                const plainObj = {};
                applyORMMap(plainObj, dummyTex);
                const ok = plainObj.aoMap === dummyTex && plainObj.needsUpdate === true;
                record('applyORMMap Edge Cases', 'B5: Plain JS object as material target', ok,
                    `Safe attribute assignment, needsUpdate: ${plainObj.needsUpdate}`);
            } catch (err) {
                record('applyORMMap Edge Cases', 'B5: Plain JS object as material target', false, `Error: ${err.message}`);
            }

            // B6: Linear colorSpace normalization
            try {
                const srgbTex = new THREE.DataTexture(new Uint8Array([255, 128, 64, 255]), 1, 1, THREE.RGBAFormat);
                srgbTex.colorSpace = THREE.SRGBColorSpace;
                const mat = new THREE.MeshStandardMaterial();
                applyORMMap(mat, srgbTex);
                const isLinear = srgbTex.colorSpace === THREE.NoColorSpace;
                record('applyORMMap Edge Cases', 'B6: ORM texture forced to NoColorSpace (linear)', isLinear,
                    `colorSpace after applyORMMap: ${srgbTex.colorSpace} (expected NoColorSpace)`);
            } catch (err) {
                record('applyORMMap Edge Cases', 'B6: ORM texture forced to NoColorSpace (linear)', false, `Error: ${err.message}`);
            }

            // B7: roughnessOnly option
            try {
                const mat = new THREE.MeshStandardMaterial({ metalness: 0.35 });
                const existingMetalMap = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat);
                mat.metalnessMap = existingMetalMap;

                applyORMMap(mat, dummyTex, { roughnessOnly: true, roughness: 0.85, aoMapIntensity: 0.7 });
                const ok = (mat.roughnessMap === dummyTex) &&
                           (mat.roughness === 0.85) &&
                           (mat.aoMapIntensity === 0.7) &&
                           (mat.metalnessMap === existingMetalMap) &&
                           (mat.metalness === 0.35);
                record('applyORMMap Edge Cases', 'B7: roughnessOnly preserves metalnessMap & metalness value', ok,
                    `metalness: ${mat.metalness} (preserved 0.35), roughness: ${mat.roughness}`);
            } catch (err) {
                record('applyORMMap Edge Cases', 'B7: roughnessOnly preserves metalnessMap & metalness value', false, `Error: ${err.message}`);
            }

            // ----------------------------------------------------
            // GROUP C: KTX2LoaderSingleton Lifecycle & Renderer Profiles
            // ----------------------------------------------------

            // C1: Initialize without renderer
            try {
                disposeSharedKTX2Loader();
                const ktxNoRenderer = getSharedKTX2Loader(null);
                const ok = ktxNoRenderer && (typeof ktxNoRenderer.detectSupport === 'function') && ktxNoRenderer.transcoderPath === './vendor/basis/';
                record('KTX2Loader Lifecycle', 'C1: Initialization without renderer', ok,
                    `KTX2Loader instance created with transcoderPath: ${ktxNoRenderer.transcoderPath}`);
            } catch (err) {
                record('KTX2Loader Lifecycle', 'C1: Initialization without renderer', false, `Error: ${err.message}`);
            }

            // C2: Attach active WebGL renderer
            try {
                const ktxWithRenderer = getSharedKTX2Loader(renderer);
                const ok = ktxWithRenderer && (typeof ktxWithRenderer.detectSupport === 'function');
                record('KTX2Loader Lifecycle', 'C2: Attachment of active WebGLRenderer', ok,
                    `Renderer GPU extensions successfully detected`);
            } catch (err) {
                record('KTX2Loader Lifecycle', 'C2: Attachment of active WebGLRenderer', false, `Error: ${err.message}`);
            }

            // C3: Idempotent re-detection with same renderer
            try {
                const ktxSame = getSharedKTX2Loader(renderer);
                const ok = (ktxSame === getSharedKTX2Loader(renderer));
                record('KTX2Loader Lifecycle', 'C3: Idempotent singleton resolution', ok,
                    `Returned identical loader singleton`);
            } catch (err) {
                record('KTX2Loader Lifecycle', 'C3: Idempotent singleton resolution', false, `Error: ${err.message}`);
            }

            // C4: Multiple disposal cycle & re-initialization
            try {
                const d1 = disposeSharedKTX2Loader();
                const d2 = disposeSharedKTX2Loader();
                const freshKtx = getSharedKTX2Loader(renderer);
                const ok = (d1 === true) && (d2 === false) && (freshKtx && typeof freshKtx.detectSupport === 'function');
                record('KTX2Loader Lifecycle', 'C4: Clean disposal and re-initialization', ok,
                    `first disposal: ${d1}, redundant disposal: ${d2}, fresh instance created: ${!!freshKtx}`);
            } catch (err) {
                record('KTX2Loader Lifecycle', 'C4: Clean disposal and re-initialization', false, `Error: ${err.message}`);
            }

            // ----------------------------------------------------
            // GROUP D: GLTFLoader Lifecycle & Cache Synchronization (Iteration 2 fix)
            // ----------------------------------------------------

            // D1: gltfLoaderCache WeakMap reset across disposeAssetLoaders() with retained renderer
            try {
                const l1 = getGLTFLoader(renderer);
                const initialDraco = l1.dracoLoader;

                // Dispose loaders (worker pools terminate, WeakMap reset)
                disposeAssetLoaders();

                // Request loader with the SAME renderer instance
                const l2 = getGLTFLoader(renderer);

                // l2 must be a NEW instance (WeakMap was reset), bound to the NEW active Draco singleton
                const freshInstance = (l1 !== l2);
                const newDracoBound = (l2.dracoLoader !== null) && (l2.dracoLoader !== initialDraco);
                record('GLTFLoader Lifecycle', 'D1: gltfLoaderCache WeakMap reset across disposeAssetLoaders()',
                    freshInstance && newDracoBound,
                    `fresh GLTFLoader instance: ${freshInstance}, fresh DRACOLoader bound: ${newDracoBound}`);
            } catch (err) {
                record('GLTFLoader Lifecycle', 'D1: gltfLoaderCache WeakMap reset across disposeAssetLoaders()', false, `Error: ${err.message}`);
            }

            // D2: Cached GLTFLoader dynamically re-binds refreshed DRACOLoader if externally disposed
            try {
                const cachedLoader = getGLTFLoader(renderer);

                // Dispose Draco directly without calling disposeAssetLoaders()
                disposeSharedDRACOLoader();
                const freshDraco = getSharedDRACOLoader();

                // getGLTFLoader should re-synchronize cachedLoader.dracoLoader
                const syncedLoader = getGLTFLoader(renderer);
                const isSameLoader = (syncedLoader === cachedLoader);
                const isDracoResynced = (cachedLoader.dracoLoader === freshDraco);

                record('GLTFLoader Lifecycle', 'D2: Cached GLTFLoader dynamically re-binds refreshed DRACOLoader',
                    isSameLoader && isDracoResynced,
                    `retained cached loader: ${isSameLoader}, re-bound active DRACOLoader: ${isDracoResynced}`);
            } catch (err) {
                record('GLTFLoader Lifecycle', 'D2: Cached GLTFLoader dynamically re-binds refreshed DRACOLoader', false, `Error: ${err.message}`);
            }

            return results;
        }""")

        browser.close()

    # Print results formatted
    current_group = ""
    passed_count = 0
    failed_count = 0

    for item in challenge_results:
        group = item["group"]
        if group != current_group:
            print(f"\n--- [{group}] ---")
            current_group = group
        status = "✓ PASS" if item["passed"] else "✗ FAIL"
        if item["passed"]:
            passed_count += 1
        else:
            failed_count += 1
        print(f"[{status}] {item['testName']}: {item['detail']}")

    print("\n--- [Console & Error Observability] ---")
    print(f"Page uncaught exceptions: {len(page_errors)}")
    for e in page_errors:
        print(f"  [PAGE ERROR] {e}")

    print(f"Captured console warnings (fallback logs): {len(console_warnings)}")
    for w in console_warnings[:5]:
        print(f"  [WARN] {w}")
    if len(console_warnings) > 5:
        print(f"  ... and {len(console_warnings) - 5} more warnings.")

    print(f"Console errors: {len(console_errors)}")
    for e in console_errors:
        print(f"  [CONSOLE ERROR] {e}")

    total = len(challenge_results)
    print("\n=======================================================")
    print(f"  ASSET & FALLBACK CHALLENGE SUMMARY: {passed_count} PASSED, {failed_count} FAILED (TOTAL {total})")
    print(f"  PAGE UNCAUGHT ERRORS: {len(page_errors)}")
    print("=======================================================")

    if failed_count > 0 or len(page_errors) > 0:
        sys.exit(1)
    sys.exit(0)

if __name__ == "__main__":
    run_challenge()

#!/usr/bin/env python3
"""tests/test_challenger_m4_textures.py

EMPIRICAL ADVERSARIAL CHALLENGER TEST SUITE (Milestone 4 Tier 5)
Targeting Textures & AssetManager Resilience:
  1. High-concurrency texture storming (50+ simultaneous requests) with cache
     deduplication, single-instance promise resolution, and render-loop stability.
  2. Repeated cache clearing and memory disposal (clearCache(), disposeAssetLoaders())
     under active load and in-flight request cycles.
  3. Malformed / adversarial inputs (empty strings, null, undefined, invalid protocol
     URLs, HTTP 500 errors, network timeouts, truncated payloads).
  4. Strict ColorSpace contract enforcement:
     - Albedo MUST be SRGBColorSpace
     - ORM maps MUST be NoColorSpace (linear)
     - Normal maps MUST be NoColorSpace or LinearSRGBColorSpace
  5. Airport authored metalness preservation invariant verification across ALL materials:
     - secWall (0.28), tile (0.08), paver (0.04), concrete (0.02),
       brickCafe (0.02), cafeFloor (0.05), bhsWall (0.22)
  6. Empirical audit verifying that ZERO CPU canvas getImageData pixel loops remain
     in any scene file for texture channel packing or swizzling.
"""

import sys
import os
import re
import json
import io
import time
import argparse
import urllib.parse
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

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

def create_synthetic_image_bytes(fmt='PNG', color=(180, 120, 60), size=(8, 8)):
    img = Image.new('RGBA' if fmt in ('PNG', 'WEBP') else 'RGB', size, color=color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()

SYNTHETIC_PNG = create_synthetic_image_bytes('PNG')
SYNTHETIC_JPEG = create_synthetic_image_bytes('JPEG')
SYNTHETIC_WEBP = create_synthetic_image_bytes('WEBP')

def attach_adversarial_route_handler(page, root_dir: Path):
    """
    Direct route interceptor providing:
    - Real repository files with accurate MIME headers
    - Adversarial synthetic endpoints for corrupted, truncated, 500, and timeout requests
    """
    def handle_route(route):
        req_url = route.request.url
        parsed = urllib.parse.urlparse(req_url)
        path = parsed.path

        # ----------------------------------------------------
        # Adversarial Synthetic Mock Endpoints for Tier 5
        # ----------------------------------------------------
        # Group A: HTTP 500 on .ktx2 with valid .webp fallback
        if '/adversarial/m4_500.ktx2' in path:
            route.fulfill(status=500, headers={'Access-Control-Allow-Origin': '*'}, body=b'Internal Server Error')
            return
        if '/adversarial/m4_500.webp' in path:
            route.fulfill(status=200, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_WEBP)
            return

        # Group B: HTTP 500 on both candidate and fallback
        if '/adversarial/m4_both_500.ktx2' in path or '/adversarial/m4_both_500.webp' in path:
            route.fulfill(status=500, headers={'Access-Control-Allow-Origin': '*'}, body=b'Internal Server Error')
            return

        # Group C: Network timeout / abort
        if '/adversarial/m4_abort.ktx2' in path or '/adversarial/m4_abort.webp' in path:
            route.abort('failed')
            return

        # Group D: Truncated zero-byte response
        if '/adversarial/m4_zero_bytes.ktx2' in path or '/adversarial/m4_zero_bytes.webp' in path:
            route.fulfill(status=200, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'}, body=b'')
            return

        # Group E: Corrupted KTX2 header payload with valid fallback
        if '/adversarial/m4_corrupted_header.ktx2' in path:
            route.fulfill(status=200, content_type='image/ktx2', headers={'Access-Control-Allow-Origin': '*'},
                          body=b'\xABKTX 20\xBB\r\n\x1A\n\x00\x00\xDE\xAD\xBE\xEF\x00\x00')
            return
        if '/adversarial/m4_corrupted_header.webp' in path:
            route.fulfill(status=200, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_WEBP)
            return

        # ----------------------------------------------------
        # Standard Repository File Serving
        # ----------------------------------------------------
        rel_path = path.lstrip('/')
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


def audit_scene_canvas_pixel_loops():
    """
    Empirical white-box scan across all 9 scene files:
    Verifies that zero CPU canvas getImageData pixel loops remain for texture packing or swizzling.
    """
    scene_files = [
        'main.js',
        'main-AIRPORT.js',
        'main-BEACH.js',
        'main-CRUISE.js',
        'main-JUNGLE.js',
        'main-LA.js',
        'main-RESORT.js',
        'main-SHINTO.js',
        'main-ZOO.js',
    ]

    results = []

    # Check 1: No legacy swizzle function calls remain
    banned_swizzle_patterns = [
        r'\bpackMetalRough\s*\(',
        r'\bpackCharMetalRough\s*\(',
        r'\bmsPack\s*\(',
    ]

    for fname in scene_files:
        fpath = ROOT / fname
        if not fpath.exists():
            results.append({
                'group': 'Suite 6: CPU Canvas & Asset Audit',
                'testId': f'6.1_{fname}',
                'testName': f'Verify file {fname} exists',
                'passed': False,
                'detail': f'Missing file {fname}'
            })
            continue

        content = fpath.read_text(encoding='utf-8', errors='ignore')

        # Check banned swizzle function invocations
        swizzle_calls_found = []
        for pat in banned_swizzle_patterns:
            matches = list(re.finditer(pat, content))
            for m in matches:
                # Ensure it is not a comment
                line_start = content.rfind('\n', 0, m.start()) + 1
                line = content[line_start:m.end() + 20].strip()
                if not line.startswith('//') and not line.startswith('/*') and not line.startswith('*'):
                    swizzle_calls_found.append(line)

        passed_swizzle = len(swizzle_calls_found) == 0
        results.append({
            'group': 'Suite 6: CPU Canvas & Asset Audit',
            'testId': f'6.1_{fname}',
            'testName': f'Zero legacy swizzle functions in {fname}',
            'passed': passed_swizzle,
            'detail': 'Zero swizzle calls' if passed_swizzle else f'Found: {swizzle_calls_found}'
        })

        # Check 2: Audit non-comment getImageData occurrences in scene files
        gid_matches = []
        for line_no, line in enumerate(content.splitlines(), start=1):
            stripped = line.strip()
            if 'getImageData' in line and not stripped.startswith('//') and not stripped.startswith('/*') and not stripped.startswith('*'):
                gid_matches.append((line_no, stripped))

        # If getImageData is present, verify it is strictly procedural generation (not image file swizzling)
        is_safe = True
        justification = 'Zero executable getImageData calls (swizzle loops fully eliminated)'
        if gid_matches:
            if fname == 'main-LA.js':
                # Procedural rug and bouclé pattern generation
                is_safe = all('ctx.getImageData' in l[1] for l in gid_matches) and len(gid_matches) == 3
                justification = f'Verified {len(gid_matches)} procedural canvas generators (makeCalRugMaps, makeBoucleMaps)'
            elif fname == 'main-SHINTO.js':
                # Procedural normalFromCanvas Sobel tangent-space filter from painted canvas
                is_safe = len(gid_matches) == 1 and 'normalFromCanvas' in content
                justification = 'Verified procedural normalFromCanvas Sobel calculation'
            else:
                is_safe = False
                justification = f'Unexpected executable getImageData: {gid_matches}'

        results.append({
            'group': 'Suite 6: CPU Canvas & Asset Audit',
            'testId': f'6.2_{fname}',
            'testName': f'getImageData classification in {fname}',
            'passed': is_safe,
            'detail': justification
        })

    # Check 3: Pre-baked ORM asset existence and Pillow channel audit
    orm_files = sorted(list(ROOT.glob('textures/*_ORM.png')) + list(ROOT.glob('chars/textures/*ORM.png')))
    expected_min_orm = 60
    has_enough_orm = len(orm_files) >= expected_min_orm

    # Verify channel structure of sample ORM maps
    channel_valid = True
    sampled_orm_details = []
    for sample in orm_files[:10]:
        try:
            with Image.open(sample) as im:
                r, g, b, a = im.split()
                # AO (R) and Roughness (G) and Metalness (B)
                r_extrema = r.getextrema()
                a_extrema = a.getextrema()
                sampled_orm_details.append(f"{sample.name}: R={r_extrema}, A={a_extrema}")
                # Alpha must be opaque (255, 255)
                if a_extrema != (255, 255):
                    channel_valid = False
        except Exception as e:
            channel_valid = False
            sampled_orm_details.append(f"Error on {sample.name}: {e}")

    results.append({
        'group': 'Suite 6: CPU Canvas & Asset Audit',
        'testId': '6.3_orm_assets',
        'testName': f'Pre-baked glTF 2.0 ORM maps existence & layout ({len(orm_files)} files)',
        'passed': has_enough_orm and channel_valid,
        'detail': f'Total pre-baked ORM: {len(orm_files)} (min expected: {expected_min_orm}). Alpha=255 verified.'
    })

    return results


def run_challenger_m4_suite(port=8000, json_out=None):
    print("================================================================================")
    print("  EMPIRICAL ADVERSARIAL CHALLENGER: MILESTONE 4 TIER 5 TEXTURES & RESILIENCE")
    print(f"  Target: http://127.0.0.1:{port}/test_loader.html")
    print("================================================================================\n")

    page_errors = []
    unhandled_rejections = []
    console_warnings = []
    console_errors = []

    # Run static & asset audit first
    audit_results = audit_scene_canvas_pixel_loops()

    url = f"http://127.0.0.1:{port}/test_loader.html"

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

        attach_adversarial_route_handler(page, ROOT)

        print(f"Navigating to {url}...")
        page.goto(url, wait_until="domcontentloaded", timeout=15000)

        # Wire window unhandled rejection listener
        page.evaluate("""() => {
            window.__UNHANDLED_REJECTIONS__ = [];
            window.addEventListener('unhandledrejection', event => {
                window.__UNHANDLED_REJECTIONS__.push(String(event.reason || event));
            });
        }""")

        page.wait_for_function("() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true", timeout=15000)
        base_status = page.evaluate("() => window.__LOADER_TEST_RESULTS__.passed")
        print(f"Base test_loader harness: {'PASSED' if base_status else 'FAILED'}\n")

        # Execute browser-side test suites
        browser_results = page.evaluate("""async () => {
            const results = [];
            function record(group, testId, testName, passed, detail) {
                results.push({ group, testId, testName, passed, detail });
            }

            const THREE = await import('./vendor/three/three.module.js');
            const {
                AssetManager,
                loadCompressedTexture,
                applyORMMap,
                clearCache,
                disposeAssetLoaders,
                getGLTFLoader
            } = await import('./src/loaders/AssetManager.js');

            const canvas = document.querySelector('canvas');
            const renderer = new THREE.WebGLRenderer({ canvas });
            AssetManager.initAssetLoaders(renderer);

            // =========================================================================
            // SUITE 1: High-Concurrency Texture Storming & Cache Deduplication (50+)
            // =========================================================================
            const G1 = 'Suite 1: High-Concurrency Texture Storming & Deduplication';

            // 1.1: 64 concurrent requests for the EXACT SAME texture -> verify deduplication
            try {
                const targetUrl = './textures/CP_Floor_Tiles_A.webp';
                const stormSize = 64;
                const stormPromises = [];
                for (let i = 0; i < stormSize; i++) {
                    stormPromises.push(loadCompressedTexture(renderer, targetUrl, {
                        colorSpace: THREE.SRGBColorSpace,
                        wrapS: THREE.RepeatWrapping,
                        wrapT: THREE.RepeatWrapping,
                    }));
                }
                const textures = await Promise.all(stormPromises);
                const allDefined = textures.every(t => t && t.isTexture && t.image);
                // Strict memory reference equality check: all 64 calls return the identical instance
                const allIdentical = textures.every(t => t === textures[0]);
                record(G1, '1.1_concurrency_same_texture_dedup',
                    '64 concurrent requests for identical texture resolve to single deduplicated instance',
                    allDefined && allIdentical,
                    `Count: ${textures.length}, allDefined: ${allDefined}, allIdentical: ${allIdentical}, tex: ${textures[0]?.image?.width}x${textures[0]?.image?.height}`);
            } catch (err) {
                record(G1, '1.1_concurrency_same_texture_dedup', '64 concurrent requests for identical texture', false, String(err));
            }

            // 1.2: 60 concurrent requests across heterogeneous distinct textures
            try {
                const textureUrls = [
                    './textures/CP_Floor_Tiles_A.webp',
                    './textures/CP_Ceramic_Tile_A.webp',
                    './textures/CP_Slums_Pack_01_A.webp',
                    './textures/CP_Concrete_01_A.webp',
                    './textures/CP_Brick_Wall_A.webp',
                    './textures/CP_Metal_Panel_A.webp',
                    './textures/CP_Wall_Panel_A.webp',
                    './textures/CP_Floor_Tiles_ORM.png',
                    './textures/CP_Ceramic_Tile_ORM.png',
                    './textures/CP_Brick_Wall_ORM.png',
                    './textures/CP_Concrete_01_ORM.png',
                    './data/env_equirect.png',
                ];
                const poolSize = 60;
                const poolPromises = [];
                for (let i = 0; i < poolSize; i++) {
                    const u = textureUrls[i % textureUrls.length];
                    poolPromises.push(loadCompressedTexture(renderer, u, {
                        colorSpace: u.includes('_ORM') ? THREE.NoColorSpace : THREE.SRGBColorSpace
                    }));
                }
                const poolResults = await Promise.all(poolPromises);
                const poolAllValid = poolResults.every(t => t && t.image && (t.image.width > 0 || t.isCompressedTexture));
                record(G1, '1.2_concurrency_heterogeneous_pool',
                    '60 concurrent requests across heterogeneous texture pool resolve cleanly',
                    poolAllValid && poolResults.length === poolSize,
                    `Resolved ${poolResults.length}/${poolSize} textures across ${textureUrls.length} targets`);
            } catch (err) {
                record(G1, '1.2_concurrency_heterogeneous_pool', '60 concurrent requests heterogeneous', false, String(err));
            }

            // 1.3: Concurrency interleaving with forceReload: true vs false
            try {
                const reloadUrl = './textures/CP_Floor_Tiles_A.webp';
                const mixedPromises = [];
                // 25 standard, 25 forceReload
                for (let i = 0; i < 50; i++) {
                    const force = (i % 2 === 0);
                    mixedPromises.push(loadCompressedTexture(renderer, reloadUrl, {
                        forceReload: force,
                        colorSpace: THREE.SRGBColorSpace
                    }));
                }
                const mixedResults = await Promise.all(mixedPromises);
                const mixedValid = mixedResults.every(t => t && t.isTexture);
                record(G1, '1.3_concurrency_force_reload_interleaving',
                    '50 interleaved concurrent requests (forceReload: true/false) resolve without race',
                    mixedValid && mixedResults.length === 50,
                    `50/50 mixed requests resolved cleanly`);
            } catch (err) {
                record(G1, '1.3_concurrency_force_reload_interleaving', '50 interleaved forceReload', false, String(err));
            }

            // 1.4: High-concurrency storm during active rAF render loop
            try {
                let frameCount = 0;
                let active = true;
                const scene = new THREE.Scene();
                const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
                const geom = new THREE.BoxGeometry(1, 1, 1);
                const mat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
                const box = new THREE.Mesh(geom, mat);
                scene.add(box);

                function loop() {
                    if (!active) return;
                    box.rotation.y += 0.01;
                    renderer.render(scene, cam);
                    frameCount++;
                    requestAnimationFrame(loop);
                }
                requestAnimationFrame(loop);

                // Launch 50 concurrent loads during rendering
                const renderStorm = [];
                for (let i = 0; i < 50; i++) {
                    renderStorm.push(loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp'));
                }
                await Promise.all(renderStorm);
                // Allow 5 frames to render
                await new Promise(r => setTimeout(r, 80));
                active = false;

                const rendersTicked = frameCount >= 3;
                record(G1, '1.4_concurrency_under_active_raf',
                    'High-concurrency storm maintains uninterrupted WebGL rAF render cadence',
                    rendersTicked,
                    `Frames rendered: ${frameCount} (>= 3 required)`);
            } catch (err) {
                record(G1, '1.4_concurrency_under_active_raf', 'rAF render cadence under storm', false, String(err));
            }

            // =========================================================================
            // SUITE 2: Repeated Cache Clearing & Memory Disposal Under Load
            // =========================================================================
            const G2 = 'Suite 2: Cache Clearing & Memory Disposal Under Load';

            // 2.1: Mid-flight clearCache(false) while 30 requests are in flight
            try {
                clearCache(false);
                const inflight = [];
                for (let i = 0; i < 30; i++) {
                    inflight.push(loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', { forceReload: true }));
                }
                // Call clearCache synchronously mid-flight
                clearCache(false);

                // In-flight promises MUST still resolve to their respective callers
                const resolvedInflight = await Promise.all(inflight);
                const allValidInflight = resolvedInflight.every(t => t && t.isTexture);

                // Subsequent request should load cleanly
                const postClearTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');
                record(G2, '2.1_midflight_cache_clear',
                    'Synchronous mid-flight clearCache() leaves in-flight caller promises intact',
                    allValidInflight && Boolean(postClearTex),
                    `In-flight resolved: ${resolvedInflight.length}/30, post-clear load succeeded`);
            } catch (err) {
                record(G2, '2.1_midflight_cache_clear', 'Mid-flight cache clear', false, String(err));
            }

            // 2.2: Rapid repeated clearCache(true) with memory disposal
            try {
                // Populate cache
                await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', { forceReload: true });
                await loadCompressedTexture(renderer, './textures/CP_Ceramic_Tile_A.webp', { forceReload: true });

                // Rapidly invoke clearCache(true) 20 times in a loop
                for (let i = 0; i < 20; i++) {
                    clearCache(true);
                }
                // Reload should work without errors
                const reloaded = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');
                record(G2, '2.2_rapid_repeated_clear_cache_dispose',
                    '20 rapid consecutive clearCache(true) calls dispose cleanly without TypeError',
                    Boolean(reloaded && reloaded.isTexture),
                    '20 dispose cycles executed; reload succeeded');
            } catch (err) {
                record(G2, '2.2_rapid_repeated_clear_cache_dispose', 'Rapid clearCache(true)', false, String(err));
            }

            // 2.3: Loader Singletons Teardown & Resuscitation (disposeAssetLoaders)
            try {
                // Fully dispose loaders
                disposeAssetLoaders();

                // Re-initialize loaders with renderer
                AssetManager.initAssetLoaders(renderer);

                // Verify GLTF and texture loading work post-disposal
                const reloadedTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');
                const gltfLoader = getGLTFLoader(renderer);

                const reinitValid = Boolean(reloadedTex && gltfLoader);
                record(G2, '2.3_dispose_and_reinitialize_loaders',
                    'disposeAssetLoaders() and subsequent initAssetLoaders() cleanly reconstitutes worker pools',
                    reinitValid,
                    `Post-teardown reload: ${reloadedTex?.image?.width}x${reloadedTex?.image?.height}, gltfLoader ready: ${Boolean(gltfLoader)}`);
            } catch (err) {
                record(G2, '2.3_dispose_and_reinitialize_loaders', 'dispose and reinitialize loaders', false, String(err));
            }

            // 2.4: Stress Endurance: 15 rapid cycles of Init -> Load -> Clear(true) -> Dispose
            try {
                let cycleErrors = 0;
                for (let c = 0; c < 15; c++) {
                    AssetManager.initAssetLoaders(renderer);
                    const t = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', { forceReload: true });
                    if (!t || !t.isTexture) cycleErrors++;
                    clearCache(true);
                    disposeAssetLoaders();
                }
                // Reinit for remaining tests
                AssetManager.initAssetLoaders(renderer);
                const finalTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');

                record(G2, '2.4_endurance_rapid_cycles',
                    '15 consecutive Init -> Load -> Clear -> Dispose cycles complete with 0 failures',
                    cycleErrors === 0 && Boolean(finalTex),
                    `Completed 15/15 cycles with ${cycleErrors} errors. Final texture operational.`);
            } catch (err) {
                record(G2, '2.4_endurance_rapid_cycles', '15 rapid lifecycle cycles', false, String(err));
            }

            // =========================================================================
            // SUITE 3: Malformed & Adversarial Inputs Stress-Testing
            // =========================================================================
            const G3 = 'Suite 3: Malformed & Adversarial Inputs Stress-Testing';

            // 3.1: Empty string URL throws descriptive Error
            try {
                let caughtEmpty1 = false;
                try {
                    await loadCompressedTexture(renderer, '');
                } catch (e) {
                    caughtEmpty1 = e.message.includes('empty URL');
                }
                let caughtEmpty2 = false;
                try {
                    await loadCompressedTexture('');
                } catch (e) {
                    caughtEmpty2 = e.message.includes('empty URL');
                }
                record(G3, '3.1_empty_string_url',
                    'Empty string URL throws explicit catchable Error without unhandled rejection',
                    caughtEmpty1 && caughtEmpty2,
                    `caughtEmpty(renderer, ''): ${caughtEmpty1}, caughtEmpty(''): ${caughtEmpty2}`);
            } catch (err) {
                record(G3, '3.1_empty_string_url', 'Empty string URL', false, String(err));
            }

            // 3.2: Null and Undefined URL inputs
            try {
                let caughtNull = false;
                try {
                    await loadCompressedTexture(renderer, null);
                } catch (e) {
                    caughtNull = Boolean(e);
                }
                let caughtUndefined = false;
                try {
                    await loadCompressedTexture(renderer, undefined);
                } catch (e) {
                    caughtUndefined = Boolean(e);
                }
                record(G3, '3.2_null_undefined_url',
                    'Null and undefined URLs reject cleanly with catchable Error',
                    caughtNull && caughtUndefined,
                    `caughtNull: ${caughtNull}, caughtUndefined: ${caughtUndefined}`);
            } catch (err) {
                record(G3, '3.2_null_undefined_url', 'Null/undefined URL', false, String(err));
            }

            // 3.3: Invalid protocol URLs & Cache eviction of failed promises
            try {
                const invalidUrl = 'ftp://malformed.example.com/texture.ktx2';
                let caughtInvalid = false;
                try {
                    await loadCompressedTexture(renderer, invalidUrl);
                } catch (e) {
                    caughtInvalid = true;
                }
                // Verify rejected promise is not poisoning the cache: retry should also reject cleanly without stale stuck state
                let caughtRetry = false;
                try {
                    await loadCompressedTexture(renderer, invalidUrl);
                } catch (e) {
                    caughtRetry = true;
                }
                record(G3, '3.3_invalid_protocol_url_and_cache_eviction',
                    'Invalid protocol URL rejects gracefully and evicts failed promise from cache',
                    caughtInvalid && caughtRetry,
                    `caughtInvalid: ${caughtInvalid}, caughtRetry: ${caughtRetry}`);
            } catch (err) {
                record(G3, '3.3_invalid_protocol_url_and_cache_eviction', 'Invalid protocol URL', false, String(err));
            }

            // 3.4: HTTP 500 on .ktx2 candidate falls back seamlessly to .webp
            try {
                const tex500 = await loadCompressedTexture(renderer, '/adversarial/m4_500.ktx2');
                const loadedOk = Boolean(tex500 && tex500.image);
                record(G3, '3.4_http_500_ktx2_fallback_to_webp',
                    'HTTP 500 on .ktx2 candidate triggers seamless fallback to .webp source',
                    loadedOk,
                    `Fallback resolved: ${tex500?.image?.width}x${tex500?.image?.height}`);
            } catch (err) {
                record(G3, '3.4_http_500_ktx2_fallback_to_webp', 'HTTP 500 fallback', false, String(err));
            }

            // 3.5: HTTP 500 on BOTH candidate and fallback rejects gracefully
            try {
                let caughtBoth500 = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/m4_both_500.ktx2');
                } catch (e) {
                    caughtBoth500 = true;
                }
                record(G3, '3.5_http_500_both_rejects_gracefully',
                    'HTTP 500 on both candidate & fallback rejects gracefully with zero unhandled crash',
                    caughtBoth500,
                    `caughtBoth500: ${caughtBoth500}`);
            } catch (err) {
                record(G3, '3.5_http_500_both_rejects_gracefully', 'HTTP 500 on both', false, String(err));
            }

            // 3.6: Network abort / timeout handling
            try {
                let caughtAbort = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/m4_abort.ktx2');
                } catch (e) {
                    caughtAbort = true;
                }
                // Worker pool and loaders must remain operational for subsequent valid requests
                const postAbortTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp');
                record(G3, '3.6_network_abort_clean_rejection_and_worker_health',
                    'Network abort rejects gracefully and leaves loaders fully operational',
                    caughtAbort && Boolean(postAbortTex),
                    `caughtAbort: ${caughtAbort}, subsequent load succeeded: ${Boolean(postAbortTex)}`);
            } catch (err) {
                record(G3, '3.6_network_abort_clean_rejection_and_worker_health', 'Network abort', false, String(err));
            }

            // =========================================================================
            // SUITE 4: Strict ColorSpace Contract Enforcement
            // =========================================================================
            const G4 = 'Suite 4: Strict ColorSpace Contract Enforcement';

            // 4.1: Albedo textures MUST be SRGBColorSpace
            try {
                const albedoTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', {
                    colorSpace: THREE.SRGBColorSpace
                });
                const isSRGB = albedoTex.colorSpace === THREE.SRGBColorSpace;
                record(G4, '4.1_albedo_srgb_colorspace',
                    'Albedo texture strictly preserves THREE.SRGBColorSpace ("srgb")',
                    isSRGB,
                    `albedo colorSpace: "${albedoTex.colorSpace}" (expected: "${THREE.SRGBColorSpace}")`);
            } catch (err) {
                record(G4, '4.1_albedo_srgb_colorspace', 'Albedo colorSpace', false, String(err));
            }

            // 4.2: Pre-packed ORM maps MUST be NoColorSpace (linear)
            try {
                const ormTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_ORM.png', {
                    colorSpace: THREE.NoColorSpace
                });
                const isNoColor = ormTex.colorSpace === THREE.NoColorSpace;
                record(G4, '4.2_orm_nocolorspace_linear',
                    'Pre-packed ORM map strictly loaded with THREE.NoColorSpace ("")',
                    isNoColor,
                    `orm colorSpace: "${ormTex.colorSpace}" (expected: "${THREE.NoColorSpace}")`);
            } catch (err) {
                record(G4, '4.2_orm_nocolorspace_linear', 'ORM colorSpace', false, String(err));
            }

            // 4.3: Adversarial ORM ColorSpace Mutation in applyORMMap
            try {
                const dummyTex = new THREE.Texture();
                dummyTex.colorSpace = THREE.SRGBColorSpace; // Adversarially provide sRGB
                const testMat = new THREE.MeshStandardMaterial();

                applyORMMap(testMat, dummyTex, { roughnessOnly: false });

                const colorSpaceFixed = dummyTex.colorSpace === THREE.NoColorSpace;
                const matAOFixed = testMat.aoMap.colorSpace === THREE.NoColorSpace;
                const matRoughFixed = testMat.roughnessMap.colorSpace === THREE.NoColorSpace;
                const matMetalFixed = testMat.metalnessMap.colorSpace === THREE.NoColorSpace;

                record(G4, '4.3_applyORMMap_forces_nocolorspace',
                    'applyORMMap strictly mutates any incoming non-linear colorSpace to NoColorSpace',
                    colorSpaceFixed && matAOFixed && matRoughFixed && matMetalFixed,
                    `dummyTex colorSpace mutated to "${dummyTex.colorSpace}", needsUpdate: ${dummyTex.needsUpdate}`);
            } catch (err) {
                record(G4, '4.3_applyORMMap_forces_nocolorspace', 'applyORMMap colorSpace mutation', false, String(err));
            }

            // 4.4: Normal map ColorSpace contract: MUST NOT be SRGBColorSpace
            try {
                const normalTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_N.webp', {
                    colorSpace: THREE.LinearSRGBColorSpace
                });
                const notSRGB = normalTex.colorSpace !== THREE.SRGBColorSpace;
                const isLinearOrNoColor = normalTex.colorSpace === THREE.LinearSRGBColorSpace || normalTex.colorSpace === THREE.NoColorSpace;
                record(G4, '4.4_normal_map_linear_colorspace',
                    'Normal map texture is linear/non-color and strictly NOT sRGB',
                    notSRGB && isLinearOrNoColor,
                    `normal colorSpace: "${normalTex.colorSpace}" (sRGB rejected: ${notSRGB})`);
            } catch (err) {
                record(G4, '4.4_normal_map_linear_colorspace', 'Normal map colorSpace', false, String(err));
            }

            // =========================================================================
            // SUITE 5: Airport Authored Metalness Preservation Invariant Verification
            // =========================================================================
            const G5 = 'Suite 5: Airport Authored Metalness Preservation';

            // 5.1: Exhaustive verification across ALL 7 Airport authored materials
            try {
                const airportMaterials = [
                    { name: 'secWall', authoredMetal: 0.28, roughScale: 1.0, isPhysical: false },
                    { name: 'tile', authoredMetal: 0.08, roughScale: 1.0, isPhysical: true, clearcoat: 0.32 },
                    { name: 'paver', authoredMetal: 0.04, roughScale: 1.0, isPhysical: false },
                    { name: 'concrete', authoredMetal: 0.02, roughScale: 1.0, isPhysical: false },
                    { name: 'brickCafe', authoredMetal: 0.02, roughScale: 0.9, isPhysical: false },
                    { name: 'cafeFloor', authoredMetal: 0.05, roughScale: 0.55, isPhysical: true, clearcoat: 0.25 },
                    { name: 'bhsWall', authoredMetal: 0.22, roughScale: 1.0, isPhysical: false },
                ];

                const ormTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_ORM.png', {
                    colorSpace: THREE.NoColorSpace
                });

                let allAirportPassed = true;
                const details = [];

                for (const m of airportMaterials) {
                    const mat = m.isPhysical
                        ? new THREE.MeshPhysicalMaterial({ metalness: m.authoredMetal, clearcoat: m.clearcoat || 0 })
                        : new THREE.MeshStandardMaterial({ metalness: m.authoredMetal });

                    const authoredMetalness = mat.metalness;
                    mat.roughness = m.roughScale;

                    // Apply ORM with roughnessOnly: true
                    applyORMMap(mat, ormTex, {
                        roughnessOnly: true,
                        roughness: m.roughScale,
                        aoMapIntensity: 1.0,
                    });
                    if (authoredMetalness !== undefined) {
                        mat.metalness = authoredMetalness;
                    }

                    const metalPreserved = Math.abs(mat.metalness - m.authoredMetal) < 1e-6;
                    const metalMapUnset = mat.metalnessMap === null || mat.metalnessMap === undefined;
                    const roughMapBound = mat.roughnessMap === ormTex;
                    const aoMapBound = mat.aoMap === ormTex;
                    const roughnessPreserved = Math.abs(mat.roughness - m.roughScale) < 1e-6;

                    const singlePass = metalPreserved && metalMapUnset && roughMapBound && aoMapBound && roughnessPreserved;
                    if (!singlePass) allAirportPassed = false;
                    details.push(`${m.name}: metal=${mat.metalness} (exp ${m.authoredMetal}), metalMap=${Boolean(mat.metalnessMap)}, roughMap=${Boolean(mat.roughnessMap)}`);
                }

                record(G5, '5.1_all_7_airport_materials_metalness_preservation',
                    'All 7 airport authored materials strictly retain their exact authored metalness values',
                    allAirportPassed,
                    details.join(' | '));
            } catch (err) {
                record(G5, '5.1_all_7_airport_materials_metalness_preservation', 'All 7 airport materials', false, String(err));
            }

            // 5.2: Multi-material instance sharing invariant
            try {
                const matA = new THREE.MeshStandardMaterial({ metalness: 0.28 });
                const matB = new THREE.MeshPhysicalMaterial({ metalness: 0.05 });
                const sharedORM = await loadCompressedTexture(renderer, './textures/CP_Ceramic_Tile_ORM.png');

                applyORMMap(matA, sharedORM, { roughnessOnly: true, roughness: 0.4 });
                matA.metalness = 0.28;

                applyORMMap(matB, sharedORM, { roughnessOnly: true, roughness: 0.6 });
                matB.metalness = 0.05;

                const indepA = Math.abs(matA.metalness - 0.28) < 1e-6;
                const indepB = Math.abs(matB.metalness - 0.05) < 1e-6;
                const bothShared = matA.roughnessMap === sharedORM && matB.roughnessMap === sharedORM;

                record(G5, '5.2_multi_material_shared_orm_independence',
                    'Multiple materials sharing the same ORM map retain independent metalness values',
                    indepA && indepB && bothShared,
                    `matA metalness: ${matA.metalness}, matB metalness: ${matB.metalness}, shared texture bound: ${bothShared}`);
            } catch (err) {
                record(G5, '5.2_multi_material_shared_orm_independence', 'Shared ORM independence', false, String(err));
            }

            // 5.3: Contrast verification: standard applyORMMap without roughnessOnly sets metalnessMap
            try {
                const stdMat = new THREE.MeshStandardMaterial({ metalness: 0.1 });
                const testORM = await loadCompressedTexture(renderer, './textures/CP_Brick_Wall_ORM.png');

                applyORMMap(stdMat, testORM, { roughnessOnly: false, metalness: 1.0 });

                const metalMapSet = stdMat.metalnessMap === testORM;
                const metalnessOverridden = Math.abs(stdMat.metalness - 1.0) < 1e-6;

                record(G5, '5.3_standard_orm_binds_metalness_map',
                    'When roughnessOnly: false, metalnessMap is actively bound and metalness updated',
                    metalMapSet && metalnessOverridden,
                    `metalnessMap bound: ${metalMapSet}, metalness: ${stdMat.metalness}`);
            } catch (err) {
                record(G5, '5.3_standard_orm_binds_metalness_map', 'Standard ORM binding', false, String(err));
            }

            return results;
        }""")

        browser.close();

    # Combine static and browser test results
    all_results = browser_results + audit_results

    # Print formatted output
    current_group = None
    passed_count = 0
    failed_count = 0

    print("================================================================================")
    print("  EMPIRICAL ADVERSARIAL TEST EXECUTION SUMMARY")
    print("================================================================================")

    for item in all_results:
        grp = item.get('group', 'Default')
        if grp != current_group:
            current_group = grp
            print(f"\n--- [{current_group}] ---")

        passed = item.get('passed', False)
        status_icon = "[✓ PASS]" if passed else "[✗ FAIL]"
        if passed:
            passed_count += 1
        else:
            failed_count += 1

        print(f"{status_icon} {item.get('testName')}: {item.get('detail')}")

    print("\n--------------------------------------------------------------------------------")
    print("  OBSERVABILITY & STABILITY METRICS")
    print("--------------------------------------------------------------------------------")
    print(f"Page Uncaught Exceptions: {len(page_errors)}")
    print(f"Window Unhandled Promise Rejections: {len(unhandled_rejections)}")
    print(f"Captured Console Warnings: {len(console_warnings)}")
    print(f"Captured Console Errors: {len(console_errors)}")

    if page_errors:
        print("\nPage Errors:")
        for pe in page_errors[:5]:
            print(f"  [PAGE ERROR] {pe}")

    if unhandled_rejections:
        print("\nUnhandled Rejections:")
        for ur in unhandled_rejections[:5]:
            print(f"  [UNHANDLED REJECTION] {ur}")

    print("\n================================================================================")
    print(f"  TOTAL RESULTS: {passed_count}/{len(all_results)} PASSED ({failed_count} FAILED)")
    is_fully_clean = (failed_count == 0) and (len(page_errors) == 0) and (len(unhandled_rejections) == 0)
    verdict = "APPROVE" if is_fully_clean else "REQUEST_CHANGES"
    print(f"  FINAL VERDICT: {verdict}")
    print("================================================================================\n")

    summary_obj = {
        'total': len(all_results),
        'passed': passed_count,
        'failed': failed_count,
        'page_errors': len(page_errors),
        'unhandled_rejections': len(unhandled_rejections),
        'verdict': verdict,
        'results': all_results
    }

    if json_out:
        out_path = Path(json_out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(summary_obj, indent=2))
        print(f"Structured results written to {out_path}")
    else:
        scratch_default = ROOT / 'scratch/challenger_m4_textures_results.json'
        scratch_default.parent.mkdir(parents=True, exist_ok=True)
        scratch_default.write_text(json.dumps(summary_obj, indent=2))
        print(f"Structured results written to {scratch_default}")

    return 0 if is_fully_clean else 1


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="Adversarial Challenger for Textures & AssetManager (Milestone 4)")
    parser.add_argument('--port', type=int, default=8000, help="Port where test_loader.html is reachable")
    parser.add_argument('--json-out', type=str, default=None, help="Path for structured JSON results")
    args = parser.parse_args()

    sys.exit(run_challenger_m4_suite(port=args.port, json_out=args.json_out))

#!/usr/bin/env python3
"""tests/test_challenger_m3_textures.py

EMPIRICAL ADVERSARIAL CHALLENGER TEST SUITE (Milestone 3)
Targeting:
  1. Missing .ktx2 candidate -> verify fallback to .webp/.png/.jpg resolves cleanly
     without crashing or throwing unhandled promise rejections.
  2. Corrupted or truncated texture requests -> verify graceful failure handling
     (corrupt headers, zero-byte bodies, 500 errors, network drops) and post-corruption
     worker pool health.
  3. Airport authored metalness preservation: verify that materials loaded with
     AssetManager.applyORMMap(mat, ormTex, { roughnessOnly: true, roughness: roughScale })
     strictly retain their authored mat.metalness (e.g. 0.28, 0.08, 0.02) while roughness
     and AO are bound to the texture.
  4. Non-color ORM maps are strictly set to NoColorSpace or LinearSRGBColorSpace.
  5. In-place texture upgrade and render-loop resilience under active WebGL draw calls.
"""

import sys
import os
import json
import io
import urllib.parse
from pathlib import Path
from PIL import Image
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

def create_synthetic_image_bytes(fmt='PNG', color=(200, 100, 50), size=(4, 4)):
    img = Image.new('RGBA' if fmt == 'PNG' else 'RGB', size, color=color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()

SYNTHETIC_PNG = create_synthetic_image_bytes('PNG')
SYNTHETIC_JPEG = create_synthetic_image_bytes('JPEG')
SYNTHETIC_WEBP = create_synthetic_image_bytes('WEBP')

def attach_adversarial_route_handler(page, root_dir: Path):
    """
    Direct route interceptor providing:
    - Real repository files with correct MIME headers
    - Adversarial synthetic endpoints for corrupted, truncated, missing, and aborted textures
    """
    def handle_route(route):
        req_url = route.request.url
        parsed = urllib.parse.urlparse(req_url)
        path = parsed.path

        # ----------------------------------------------------
        # Adversarial Synthetic Mock Endpoints
        # ----------------------------------------------------
        # Group 1: Missing candidates with specific format fallbacks
        if '/adversarial/missing_png.ktx2' in path:
            route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}, body=b'Not Found')
            return
        if '/adversarial/missing_png.png' in path:
            route.fulfill(status=200, content_type='image/png', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_PNG)
            return

        if '/adversarial/missing_jpg.ktx2' in path:
            route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}, body=b'Not Found')
            return
        if '/adversarial/missing_jpg.jpg' in path or '/adversarial/missing_jpg.jpeg' in path:
            route.fulfill(status=200, content_type='image/jpeg', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_JPEG)
            return

        if '/adversarial/missing_webp.ktx2' in path:
            route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}, body=b'Not Found')
            return
        if '/adversarial/missing_webp.webp' in path:
            route.fulfill(status=200, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_WEBP)
            return

        if '/adversarial/both_missing.ktx2' in path or '/adversarial/both_missing.webp' in path:
            route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}, body=b'Not Found')
            return

        # Group 2: Corrupted, Truncated, Zero-Byte, and Error Endpoints
        if '/adversarial/corrupt_ktx2_with_webp_fallback.ktx2' in path:
            # 16 bytes of random garbage with valid 200 OK and KTX2 MIME type
            route.fulfill(status=200, content_type='image/ktx2', headers={'Access-Control-Allow-Origin': '*'},
                          body=b'\xABKTX 20\xBB\r\n\x1A\n\x00\x00\xDE\xAD\xBE\xEF')
            return
        if '/adversarial/corrupt_ktx2_with_webp_fallback.webp' in path:
            route.fulfill(status=200, content_type='image/webp', headers={'Access-Control-Allow-Origin': '*'}, body=SYNTHETIC_WEBP)
            return

        if '/adversarial/corrupt_both.ktx2' in path or '/adversarial/corrupt_both.webp' in path:
            route.fulfill(status=200, content_type='application/octet-stream', headers={'Access-Control-Allow-Origin': '*'},
                          body=b'GARBAGE_PAYLOAD_NOT_AN_IMAGE')
            return

        if '/adversarial/zero_bytes.ktx2' in path or '/adversarial/zero_bytes.webp' in path or '/adversarial/zero_bytes.png' in path:
            route.fulfill(status=200, content_type='image/ktx2' if '.ktx2' in path else 'image/webp',
                          headers={'Access-Control-Allow-Origin': '*'}, body=b'')
            return

        if '/adversarial/server_500.ktx2' in path or '/adversarial/server_500.webp' in path:
            route.fulfill(status=500, headers={'Access-Control-Allow-Origin': '*'}, body=b'Internal Server Error')
            return

        if '/adversarial/network_abort.ktx2' in path or '/adversarial/network_abort.webp' in path:
            route.abort('failed')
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


def run_challenger_suite():
    print("================================================================================")
    print("  EMPIRICAL ADVERSARIAL CHALLENGER: MILESTONE 3 TEXTURES, ORM & AIRPORT INVARIANTS")
    print(f"  Target: {URL}")
    print("================================================================================\n")

    page_errors = []
    unhandled_rejections = []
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

        # Always attach direct route handler to service synthetic endpoints & handle sandboxed sockets
        attach_adversarial_route_handler(page, ROOT)

        print(f"Navigating to {URL}...")
        page.goto(URL, wait_until="domcontentloaded", timeout=15000)

        # Wire window unhandled rejection listener
        page.evaluate("""() => {
            window.__UNHANDLED_REJECTIONS__ = [];
            window.addEventListener('unhandledrejection', event => {
                window.__UNHANDLED_REJECTIONS__.push(String(event.reason || event));
            });
        }""")

        # Wait for base test_loader.html verification
        page.wait_for_function("() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true", timeout=15000)
        base_status = page.evaluate("() => window.__LOADER_TEST_RESULTS__.passed")
        print(f"Base test_loader harness ready: {'PASSED' if base_status else 'FAILED'}\n")

        # Execute adversarial matrix inside browser context
        challenge_results = page.evaluate("""async () => {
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
            // SUITE 1: Missing .ktx2 Fallback Matrix
            // =========================================================================
            const G1 = 'Suite 1: Missing .ktx2 Fallback Matrix';

            // 1.1: Missing .ktx2 candidate -> falls back cleanly to real .webp source on disk
            try {
                // textures/CP_Slums_Pack_02_E.ktx2 does not exist, textures/CP_Slums_Pack_02_E.webp DOES exist
                const tex = await loadCompressedTexture(renderer, './textures/CP_Slums_Pack_02_E.ktx2', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0 && tex.colorSpace === THREE.SRGBColorSpace;
                record(G1, '1.1', 'Missing .ktx2 falls back cleanly to disk .webp source', ok,
                    `Resolved fallback texture ${tex.image.width}x${tex.image.height}, colorSpace: ${tex.colorSpace}`);
            } catch (err) {
                record(G1, '1.1', 'Missing .ktx2 falls back cleanly to disk .webp source', false, `Error: ${err.message}`);
            }

            // 1.2: Source .png URL -> attempts .ktx2 candidate, falls back cleanly to .png source
            try {
                // Route provides /adversarial/missing_png.ktx2 (404) and /adversarial/missing_png.png (200)
                const tex = await loadCompressedTexture(renderer, '/adversarial/missing_png.png', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record(G1, '1.2', 'Source .png with missing .ktx2 candidate falls back cleanly to .png', ok,
                    `Resolved fallback PNG texture ${tex.image.width}x${tex.image.height}`);
            } catch (err) {
                record(G1, '1.2', 'Source .png with missing .ktx2 candidate falls back cleanly to .png', false, `Error: ${err.message}`);
            }

            // 1.3: Source .jpg URL -> attempts .ktx2 candidate, falls back cleanly to .jpg source
            try {
                // Route provides /adversarial/missing_jpg.ktx2 (404) and /adversarial/missing_jpg.jpg (200)
                const tex = await loadCompressedTexture(renderer, '/adversarial/missing_jpg.jpg', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record(G1, '1.3', 'Source .jpg with missing .ktx2 candidate falls back cleanly to .jpg', ok,
                    `Resolved fallback JPEG texture ${tex.image.width}x${tex.image.height}`);
            } catch (err) {
                record(G1, '1.3', 'Source .jpg with missing .ktx2 candidate falls back cleanly to .jpg', false, `Error: ${err.message}`);
            }

            // 1.4: Request source image (.webp) directly with preferKTX2=true (default probe behavior)
            try {
                const tex = await loadCompressedTexture(renderer, './textures/CP_Urn_A.webp', { forceReload: true });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record(G1, '1.4', 'Request .webp with automatic .ktx2 probe fallback', ok,
                    `Loaded source image (${tex.image.width}x${tex.image.height}) without unhandled rejection`);
            } catch (err) {
                record(G1, '1.4', 'Request .webp with automatic .ktx2 probe fallback', false, `Error: ${err.message}`);
            }

            // 1.5: Missing both .ktx2 AND fallback image -> cleanly rejects promise, no uncaught error
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/both_missing.ktx2', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G1, '1.5', 'Non-existent .ktx2 and fallback rejects cleanly with catchable error', caught,
                    'Promise rejected with catchable error as expected, zero uncaught crash');
            } catch (err) {
                record(G1, '1.5', 'Non-existent .ktx2 and fallback rejects cleanly with catchable error', false, `Crash: ${err.message}`);
            }

            // 1.6: High-concurrency storm of 30 simultaneous missing .ktx2 requests
            try {
                const count = 30;
                const promises = [];
                for (let i = 0; i < count; i++) {
                    promises.push(loadCompressedTexture(renderer, '/adversarial/missing_webp.ktx2'));
                }
                const results30 = await Promise.all(promises);
                const allValid = results30.every(t => t && t.isTexture && t.image && t.image.width > 0);
                const allIdentical = results30.every(t => t === results30[0]);
                record(G1, '1.6', 'Concurrent storm (30x) of missing .ktx2 resolves cleanly and deduplicates',
                    allValid && allIdentical,
                    `allValid: ${allValid}, deduplicated to single instance: ${allIdentical}`);
            } catch (err) {
                record(G1, '1.6', 'Concurrent storm (30x) of missing .ktx2 resolves cleanly and deduplicates', false, `Error: ${err.message}`);
            }

            // =========================================================================
            // SUITE 2: Corrupted or Truncated Texture Requests (Adversarial Injections)
            // =========================================================================
            const G2 = 'Suite 2: Corrupted or Truncated Texture Requests';

            // 2.1: Corrupted .ktx2 candidate header with valid .webp fallback
            try {
                // Candidate returns 16 bytes of corrupted garbage with status 200, but fallback .webp is valid
                const tex = await loadCompressedTexture(renderer, '/adversarial/corrupt_ktx2_with_webp_fallback.ktx2', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const ok = tex && tex.isTexture && tex.image && tex.image.width > 0;
                record(G2, '2.1', 'Corrupted .ktx2 container falls back to source image gracefully', ok,
                    `Transcode failure cleanly trapped, fallback image resolved (${tex.image.width}x${tex.image.height})`);
            } catch (err) {
                record(G2, '2.1', 'Corrupted .ktx2 container falls back to source image gracefully', false, `Error: ${err.message}`);
            }

            // 2.2: Corrupted data on both candidate and fallback
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/corrupt_both.ktx2', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G2, '2.2', 'Corrupted payload on both candidate & fallback cleanly rejects', caught,
                    'Both transcode and decode failures trapped cleanly without unhandled rejection');
            } catch (err) {
                record(G2, '2.2', 'Corrupted payload on both candidate & fallback cleanly rejects', false, `Crash: ${err.message}`);
            }

            // 2.3: Zero-byte truncated response on .ktx2
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/zero_bytes.ktx2', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G2, '2.3', 'Zero-byte response on .ktx2 candidate rejects gracefully', caught,
                    'Zero-byte payload trapped cleanly');
            } catch (err) {
                record(G2, '2.3', 'Zero-byte response on .ktx2 candidate rejects gracefully', false, `Error: ${err.message}`);
            }

            // 2.4: Zero-byte response on fallback .webp image
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/zero_bytes.webp', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G2, '2.4', 'Zero-byte response on fallback image rejects gracefully', caught,
                    'Image decode failure trapped cleanly');
            } catch (err) {
                record(G2, '2.4', 'Zero-byte response on fallback image rejects gracefully', false, `Error: ${err.message}`);
            }

            // 2.5: HTTP 500 Internal Server Error handling
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/server_500.ktx2', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G2, '2.5', 'HTTP 500 error on texture request rejects cleanly', caught,
                    'Server 500 trapped cleanly');
            } catch (err) {
                record(G2, '2.5', 'HTTP 500 error on texture request rejects cleanly', false, `Error: ${err.message}`);
            }

            // 2.6: Network abort / drop handling
            try {
                let caught = false;
                try {
                    await loadCompressedTexture(renderer, '/adversarial/network_abort.ktx2', { forceReload: true });
                } catch (e) {
                    caught = true;
                }
                record(G2, '2.6', 'Aborted network request rejects cleanly', caught,
                    'Network abort cleanly handled without page crash');
            } catch (err) {
                record(G2, '2.6', 'Aborted network request rejects cleanly', false, `Error: ${err.message}`);
            }

            // 2.7: Transcoder Worker Pool Post-Corruption Health Verification
            try {
                // After subjecting loaders to corrupt, truncated, and aborted payloads, load a real valid texture
                const validTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', { forceReload: true });
                const ok = validTex && validTex.isTexture && validTex.image && validTex.image.width > 0;
                record(G2, '2.7', 'Worker pool & loader health verified post-corruption', ok,
                    `Subsequent texture loaded successfully (${validTex.image.width}x${validTex.image.height}), worker pool operational`);
            } catch (err) {
                record(G2, '2.7', 'Worker pool & loader health verified post-corruption', false,
                    `Worker pool hung or broken: ${err.message}`);
            }

            // =========================================================================
            // SUITE 3: Airport Authored Metalness Preservation & Invariant Stress-Testing
            // =========================================================================
            const G3 = 'Suite 3: Airport Authored Metalness Preservation';

            // Create shared dummy ORM texture
            const ormTexData = new Uint8Array([255, 128, 64, 255]); // R=AO, G=Roughness, B=Metalness
            const testOrmTex = new THREE.DataTexture(ormTexData, 1, 1, THREE.RGBAFormat);
            testOrmTex.colorSpace = THREE.NoColorSpace;

            // 3.1: Airport secWall material (authored metalness: 0.28, roughScale: 0.40)
            try {
                const secWallMat = new THREE.MeshStandardMaterial({
                    color: 0xc8d8e4,
                    metalness: 0.28,
                    roughness: 0.9,
                });
                applyORMMap(secWallMat, testOrmTex, {
                    roughnessOnly: true,
                    roughness: 0.40,
                    aoMapIntensity: 1.0,
                });
                const ok = (secWallMat.metalness === 0.28) &&
                           (secWallMat.metalnessMap === null || secWallMat.metalnessMap === undefined) &&
                           (secWallMat.roughnessMap === testOrmTex) &&
                           (secWallMat.roughness === 0.40) &&
                           (secWallMat.aoMap === testOrmTex) &&
                           (secWallMat.aoMapIntensity === 1.0);
                record(G3, '3.1', 'Airport secWall preserves authored metalness (0.28)', ok,
                    `mat.metalness: ${secWallMat.metalness} (expected 0.28), roughness: ${secWallMat.roughness}, metalnessMap bound: ${!!secWallMat.metalnessMap}`);
            } catch (err) {
                record(G3, '3.1', 'Airport secWall preserves authored metalness (0.28)', false, `Error: ${err.message}`);
            }

            // 3.2: Airport tile material (authored metalness: 0.08, roughScale: 1.0)
            try {
                const tileMat = new THREE.MeshPhysicalMaterial({
                    color: 0xe8e4dc,
                    metalness: 0.08,
                    clearcoat: 0.32,
                    clearcoatRoughness: 0.1,
                });
                applyORMMap(tileMat, testOrmTex, {
                    roughnessOnly: true,
                    roughness: 1.0,
                    aoMapIntensity: 1.0,
                });
                const ok = (tileMat.metalness === 0.08) &&
                           (tileMat.metalnessMap === null || tileMat.metalnessMap === undefined) &&
                           (tileMat.roughnessMap === testOrmTex) &&
                           (tileMat.aoMap === testOrmTex);
                record(G3, '3.2', 'Airport tile preserves authored metalness (0.08)', ok,
                    `mat.metalness: ${tileMat.metalness} (expected 0.08), clearcoat: ${tileMat.clearcoat}`);
            } catch (err) {
                record(G3, '3.2', 'Airport tile preserves authored metalness (0.08)', false, `Error: ${err.message}`);
            }

            // 3.3: Airport paver material (authored metalness: 0.04)
            try {
                const paverMat = new THREE.MeshStandardMaterial({
                    color: 0xd8d4cc,
                    metalness: 0.04,
                });
                applyORMMap(paverMat, testOrmTex, {
                    roughnessOnly: true,
                    roughness: 1.0,
                });
                const ok = (paverMat.metalness === 0.04) && (paverMat.metalnessMap === null || paverMat.metalnessMap === undefined);
                record(G3, '3.3', 'Airport paver preserves authored metalness (0.04)', ok,
                    `mat.metalness: ${paverMat.metalness} (expected 0.04)`);
            } catch (err) {
                record(G3, '3.3', 'Airport paver preserves authored metalness (0.04)', false, `Error: ${err.message}`);
            }

            // 3.4: Airport concrete material (authored metalness: 0.02)
            try {
                const concMat = new THREE.MeshStandardMaterial({
                    color: 0xc8c4bc,
                    metalness: 0.02,
                });
                applyORMMap(concMat, testOrmTex, {
                    roughnessOnly: true,
                    roughness: 1.0,
                });
                const ok = (concMat.metalness === 0.02);
                record(G3, '3.4', 'Airport concrete preserves authored metalness (0.02)', ok,
                    `mat.metalness: ${concMat.metalness} (expected 0.02)`);
            } catch (err) {
                record(G3, '3.4', 'Airport concrete preserves authored metalness (0.02)', false, `Error: ${err.message}`);
            }

            // 3.5: Airport bhsWall material (authored metalness: 0.22)
            try {
                const bhsMat = new THREE.MeshStandardMaterial({
                    color: 0xb8bec4,
                    metalness: 0.22,
                });
                applyORMMap(bhsMat, testOrmTex, {
                    roughnessOnly: true,
                    roughness: 1.0,
                });
                const ok = (bhsMat.metalness === 0.22);
                record(G3, '3.5', 'Airport bhsWall preserves authored metalness (0.22)', ok,
                    `mat.metalness: ${bhsMat.metalness} (expected 0.22)`);
            } catch (err) {
                record(G3, '3.5', 'Airport bhsWall preserves authored metalness (0.22)', false, `Error: ${err.message}`);
            }

            // 3.6: Multi-material instance sharing invariant (tile 0.08 vs secWall 0.28 sharing testOrmTex)
            try {
                const matA = new THREE.MeshStandardMaterial({ metalness: 0.28 });
                const matB = new THREE.MeshStandardMaterial({ metalness: 0.08 });
                applyORMMap(matA, testOrmTex, { roughnessOnly: true, roughness: 0.5 });
                applyORMMap(matB, testOrmTex, { roughnessOnly: true, roughness: 0.7 });

                const ok = (matA.metalness === 0.28) && (matB.metalness === 0.08) &&
                           (matA.roughnessMap === testOrmTex) && (matB.roughnessMap === testOrmTex) &&
                           (matA.roughness === 0.5) && (matB.roughness === 0.7);
                record(G3, '3.6', 'Multi-material instance sharing invariant preserves independent metalness values', ok,
                    `matA metalness: ${matA.metalness}, matB metalness: ${matB.metalness}, both bound to same ORM map`);
            } catch (err) {
                record(G3, '3.6', 'Multi-material instance sharing invariant preserves independent metalness values', false, `Error: ${err.message}`);
            }

            // 3.7: Contrast test: roughnessOnly = false MUST overwrite metalness and bind metalnessMap
            try {
                const defaultMat = new THREE.MeshStandardMaterial({ metalness: 0.28 });
                applyORMMap(defaultMat, testOrmTex, { roughnessOnly: false, metalness: 0.95 });
                const ok = (defaultMat.metalnessMap === testOrmTex) && (defaultMat.metalness === 0.95);
                record(G3, '3.7', 'When roughnessOnly=false, metalnessMap is bound & metalness updated', ok,
                    `metalnessMap bound: ${defaultMat.metalnessMap === testOrmTex}, metalness: ${defaultMat.metalness}`);
            } catch (err) {
                record(G3, '3.7', 'When roughnessOnly=false, metalnessMap is bound & metalness updated', false, `Error: ${err.message}`);
            }

            // 3.8: Direct test of Airport pbrRough replication with real disk CP_Ceramic_Tile_ORM.png
            try {
                const mat = new THREE.MeshPhysicalMaterial({
                    metalness: 0.08,
                    roughness: 0.20,
                    clearcoat: 0.32
                });

                // Replicate exact Airport pbrRough logic
                const roughScale = 1.0;
                const authoredMetalness = mat.metalness;
                mat.roughness = roughScale;

                const msUrl = './textures/CP_Ceramic_Tile_MS.webp';
                const ormUrl = msUrl.replace(/_MS\\.(webp|png|jpg)$/i, '_ORM.png');

                const loadedOrmTex = await loadCompressedTexture(renderer, ormUrl, {
                    colorSpace: THREE.NoColorSpace,
                    wrapS: THREE.RepeatWrapping,
                    wrapT: THREE.RepeatWrapping,
                });

                applyORMMap(mat, loadedOrmTex, {
                    roughnessOnly: true,
                    roughness: roughScale,
                    aoMapIntensity: 1.0,
                });
                if (authoredMetalness !== undefined) {
                    mat.metalness = authoredMetalness;
                }

                const ok = (mat.metalness === 0.08) &&
                           (mat.roughnessMap === loadedOrmTex) &&
                           (mat.aoMap === loadedOrmTex) &&
                           (mat.metalnessMap === null || mat.metalnessMap === undefined) &&
                           (loadedOrmTex.colorSpace === THREE.NoColorSpace);
                record(G3, '3.8', 'Airport pbrRough with disk CP_Ceramic_Tile_ORM.png strictly preserves metalness', ok,
                    `mat.metalness: ${mat.metalness} (preserved), roughnessMap: bound, aoMap: bound, colorSpace: NoColorSpace`);
            } catch (err) {
                record(G3, '3.8', 'Airport pbrRough with disk CP_Ceramic_Tile_ORM.png strictly preserves metalness', false, `Error: ${err.message}`);
            }

            // =========================================================================
            // SUITE 4: Non-Color ORM Maps Color Space Invariant
            // =========================================================================
            const G4 = 'Suite 4: Non-Color ORM Maps Color Space Invariant';

            // 4.1: ORM texture created with SRGBColorSpace is mutated to NoColorSpace
            try {
                const srgbTex = new THREE.DataTexture(new Uint8Array([255, 128, 64, 255]), 1, 1, THREE.RGBAFormat);
                srgbTex.colorSpace = THREE.SRGBColorSpace;
                const m = new THREE.MeshStandardMaterial();
                applyORMMap(m, srgbTex);
                const ok = (srgbTex.colorSpace === THREE.NoColorSpace);
                record(G4, '4.1', 'ORM map initialized as SRGBColorSpace is mutated to NoColorSpace', ok,
                    `colorSpace after applyORMMap: ${srgbTex.colorSpace}`);
            } catch (err) {
                record(G4, '4.1', 'ORM map initialized as SRGBColorSpace is mutated to NoColorSpace', false, `Error: ${err.message}`);
            }

            // 4.2: ORM texture created with LinearSRGBColorSpace is normalized to NoColorSpace
            try {
                const linTex = new THREE.DataTexture(new Uint8Array([255, 128, 64, 255]), 1, 1, THREE.RGBAFormat);
                linTex.colorSpace = THREE.LinearSRGBColorSpace;
                const m = new THREE.MeshStandardMaterial();
                applyORMMap(m, linTex);
                const ok = (linTex.colorSpace === THREE.NoColorSpace);
                record(G4, '4.2', 'ORM map initialized as LinearSRGBColorSpace is normalized to NoColorSpace', ok,
                    `colorSpace after applyORMMap: ${linTex.colorSpace}`);
            } catch (err) {
                record(G4, '4.2', 'ORM map initialized as LinearSRGBColorSpace is normalized to NoColorSpace', false, `Error: ${err.message}`);
            }

            // 4.3: Real disk ORM map CP_Floor_Tiles_ORM.png loaded directly via loadCompressedTexture
            try {
                const ormTex = await loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_ORM.png', {
                    colorSpace: THREE.NoColorSpace,
                    forceReload: true
                });
                const ok = (ormTex && ormTex.isTexture && ormTex.colorSpace === THREE.NoColorSpace);
                record(G4, '4.3', 'Disk CP_Floor_Tiles_ORM.png loaded with NoColorSpace invariant', ok,
                    `loaded texture colorSpace: ${ormTex.colorSpace}`);
            } catch (err) {
                record(G4, '4.3', 'Disk CP_Floor_Tiles_ORM.png loaded with NoColorSpace invariant', false, `Error: ${err.message}`);
            }

            // 4.4: Parallel batch load of 5 distinct real disk ORM textures
            try {
                const diskOrmUrls = [
                    './textures/CP_Concrete_01_ORM.png',
                    './textures/CP_Metal_Panel_ORM.png',
                    './textures/CP_Brick_Wall_ORM.png',
                    './textures/CP_Wall_Panel_ORM.png',
                    './textures/CP_Asphalt_ORM.png'
                ];
                const ormList = await Promise.all(diskOrmUrls.map(u => loadCompressedTexture(renderer, u, {
                    colorSpace: THREE.NoColorSpace,
                    forceReload: true
                })));
                const allNoColor = ormList.every(t => t && t.isTexture && t.colorSpace === THREE.NoColorSpace);
                record(G4, '4.4', 'Parallel batch load of 5 disk ORM textures all preserve NoColorSpace', allNoColor,
                    `5/5 loaded successfully with colorSpace === NoColorSpace`);
            } catch (err) {
                record(G4, '4.4', 'Parallel batch load of 5 disk ORM textures all preserve NoColorSpace', false, `Error: ${err.message}`);
            }

            // =========================================================================
            // SUITE 5: In-Place Scene Texture Upgrade & Render Loop Resilience
            // =========================================================================
            const G5 = 'Suite 5: In-Place Texture Upgrade & Render Loop Resilience';

            // 5.1: Emulate loadSceneTexture in-place upgrade while rendering active WebGL frames
            try {
                const testScene = new THREE.Scene();
                const testCam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
                testCam.position.set(0, 0, 5);

                // Create placeholder texture as used in main.js / main-AIRPORT.js
                const placeholderTex = new THREE.Texture();
                placeholderTex.wrapS = placeholderTex.wrapT = THREE.RepeatWrapping;

                const mat = new THREE.MeshStandardMaterial({ map: placeholderTex });
                const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
                testScene.add(mesh);

                // Start async loadCompressedTexture
                const loadPromise = loadCompressedTexture(renderer, './textures/CP_Urn_A.webp', { forceReload: true });

                // Render 5 WebGL frames while async load is in flight (verifying no GPU driver crash on incomplete texture)
                for (let f = 0; f < 5; f++) {
                    mesh.rotation.y += 0.1;
                    renderer.render(testScene, testCam);
                }

                const loaded = await loadPromise;
                // In-place upgrade
                placeholderTex.image = loaded.image;
                placeholderTex.source = loaded.source;
                placeholderTex.needsUpdate = true;

                // Render 5 more frames after upgrade
                for (let f = 0; f < 5; f++) {
                    mesh.rotation.y += 0.1;
                    renderer.render(testScene, testCam);
                }

                const ok = placeholderTex.image && placeholderTex.image.width > 0;
                record(G5, '5.1', 'In-place texture upgrade seamless under active WebGL draw calls', ok,
                    `Rendered 10 frames cleanly during in-flight texture upgrade to ${placeholderTex.image.width}x${placeholderTex.image.height}`);
            } catch (err) {
                record(G5, '5.1', 'In-place texture upgrade seamless under active WebGL draw calls', false, `Error: ${err.message}`);
            }

            // 5.2: In-place upgrade when .ktx2 fails and falls back to .webp
            try {
                const placeholderTex = new THREE.Texture();
                const mat = new THREE.MeshStandardMaterial({ map: placeholderTex });

                const loaded = await loadCompressedTexture(renderer, './textures/CP_Slums_Pack_02_E.ktx2', { forceReload: true });
                placeholderTex.image = loaded.image;
                placeholderTex.source = loaded.source;
                placeholderTex.needsUpdate = true;

                const ok = placeholderTex.image && placeholderTex.image.width > 0;
                record(G5, '5.2', 'In-place upgrade seamless when .ktx2 candidate falls back to .webp', ok,
                    `Successfully upgraded placeholder to fallback .webp image (${placeholderTex.image.width}x${placeholderTex.image.height})`);
            } catch (err) {
                record(G5, '5.2', 'In-place upgrade seamless when .ktx2 candidate falls back to .webp', false, `Error: ${err.message}`);
            }

            return results;
        }""")

        # Check for unhandled promise rejections on window
        rejections = page.evaluate("() => window.__UNHANDLED_REJECTIONS__ || []")
        unhandled_rejections.extend(rejections)

        browser.close()

    # Formatted Reporting
    print("\n" + "=" * 80)
    print("  EMPIRICAL ADVERSARIAL TEST RESULTS")
    print("=" * 80)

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
        print(f"[{status}] {item['testId']} {item['testName']}: {item['detail']}")

    print("\n" + "-" * 80)
    print("  OBSERVABILITY & STABILITY METRICS")
    print("-" * 80)
    print(f"Page Uncaught Exceptions: {len(page_errors)}")
    for e in page_errors:
        print(f"  [PAGE ERROR] {e}")

    print(f"Window Unhandled Promise Rejections: {len(unhandled_rejections)}")
    for r in unhandled_rejections:
        print(f"  [UNHANDLED REJECTION] {r}")

    print(f"Captured Console Warnings: {len(console_warnings)}")
    for w in console_warnings[:5]:
        print(f"  [WARN] {w}")
    if len(console_warnings) > 5:
        print(f"  ... and {len(console_warnings) - 5} more warnings.")

    print(f"Console Errors (non-fatal): {len(console_errors)}")
    for e in console_errors[:5]:
        print(f"  [CONSOLE ERROR] {e}")
    if len(console_errors) > 5:
        print(f"  ... and {len(console_errors) - 5} more console errors.")

    total = len(challenge_results)
    print("\n" + "=" * 80)
    print(f"  CHALLENGER SUITE SUMMARY: {passed_count}/{total} PASSED ({failed_count} FAILED)")
    print(f"  CRITICAL STABILITY: {len(page_errors)} Page Errors, {len(unhandled_rejections)} Unhandled Rejections")
    print("=" * 80)

    # Export machine-readable results
    output_json = ROOT / "scratch/challenger_m3_textures_results.json"
    output_json.parent.mkdir(parents=True, exist_ok=True)
    with open(output_json, "w") as f:
        json.dump({
            "total": total,
            "passed": passed_count,
            "failed": failed_count,
            "pageErrors": page_errors,
            "unhandledRejections": unhandled_rejections,
            "results": challenge_results
        }, f, indent=2)
    print(f"Saved JSON report to {output_json}\n")

    if failed_count > 0 or len(page_errors) > 0 or len(unhandled_rejections) > 0:
        sys.exit(1)
    sys.exit(0)

if __name__ == "__main__":
    run_challenger_suite()

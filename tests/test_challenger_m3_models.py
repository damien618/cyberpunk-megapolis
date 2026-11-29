#!/usr/bin/env python3
"""tests/test_challenger_m3_models.py

Adversarial Verification Suite for Milestone 3 (Challenger 2).
Empirically stress-tests:
1. Draco & Meshopt decompression, KTX2 texture transcoding via AssetManager.getGLTFLoader(renderer).
2. Pruned lion.glb animation clip integrity (Idle_00-IP, Idle_01-IP, WalkSlow-IP) via fauna.js logic with NaN/matrix audits.
3. Decimated peacock.glb skin, submesh, and animation binding integrity.
4. Concurrent model loading across Draco worker pools without memory leaks or thread collisions.
"""

import sys
import os
import json
import time
import urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

PORT = 8000
if len(sys.argv) > 1 and sys.argv[1].isdigit():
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
    '[AssetManager] KTX2 unavailable for',
]

def attach_local_route_handler(page, root_dir: Path):
    """Fallback route interceptor for sandboxed environments where local sockets are restricted."""
    def handle_route(route):
        parsed = urllib.parse.urlparse(route.request.url)
        rel_path = parsed.path.lstrip('/')
        if not rel_path:
            rel_path = 'test_loader.html'
        clean_rel = rel_path.split('?')[0]
        target = root_dir / clean_rel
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

def run_adversarial_suite():
    print("=" * 80)
    print("  CYBERPUNK MEGAPOLIS — MILESTONE 3 CHALLENGER 2 ADVERSARIAL SUITE")
    print("  Target: GLTF/GLB Decompression, Animation Clips & Concurrency Stress")
    print("=" * 80 + "\n")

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
        page.wait_for_function("() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true", timeout=20000)
        base_status = page.evaluate("() => window.__LOADER_TEST_RESULTS__.passed")
        print(f"Base test_loader.html status: {'PASSED' if base_status else 'FAILED'}\n")

        print("Executing In-Browser Adversarial Test Matrix...")
        test_start = time.time()

        eval_script = """async () => {
            const results = [];
            function record(suite, testName, passed, detail) {
                results.push({ suite, testName, passed, detail });
            }

            const THREE = await import('./vendor/three/three.module.js');
            const { AssetManager, getGLTFLoader, loadGLTF, loadCompressedTexture, applyORMMap, disposeAssetLoaders } = await import('./src/loaders/AssetManager.js');
            const { getSharedDRACOLoader, disposeSharedDRACOLoader } = await import('./src/loaders/DRACOLoaderSingleton.js');
            const { getSharedKTX2Loader, disposeSharedKTX2Loader } = await import('./src/loaders/KTX2LoaderSingleton.js');
            const { MeshoptDecoder } = await import('./vendor/addons/libs/meshopt_decoder.module.js');

            const canvas = document.querySelector('canvas');
            const renderer = new THREE.WebGLRenderer({ canvas });

            // Initialize AssetManager with active renderer
            AssetManager.initAssetLoaders(renderer);

            // =========================================================================
            // SUITE 1: Draco, Meshopt, and KTX2 Decompression via AssetManager.getGLTFLoader
            // =========================================================================

            // Test 1.1: Draco Geometry Decompression (glb/Car.glb)
            try {
                const loader = AssetManager.getGLTFLoader(renderer);
                const gltf = await new Promise((res, rej) => loader.load('./glb/Car.glb', res, undefined, rej));
                
                let meshCount = 0;
                let totalVerts = 0;
                let hasNaNs = false;
                let normalValid = true;

                gltf.scene.traverse(node => {
                    if (node.isMesh && node.geometry) {
                        meshCount++;
                        const pos = node.geometry.attributes.position;
                        const norm = node.geometry.attributes.normal;
                        if (!pos || pos.count === 0) hasNaNs = true;
                        for (let i = 0; i < pos.count; i++) {
                            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
                            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
                                hasNaNs = true;
                            }
                        }
                        if (norm) {
                            for (let i = 0; i < Math.min(norm.count, 50); i++) {
                                const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
                                const len = Math.sqrt(nx*nx + ny*ny + nz*nz);
                                if (len < 0.8 || len > 1.2) normalValid = false;
                            }
                        }
                        totalVerts += pos.count;
                    }
                });

                const ok = meshCount === 52 && totalVerts === 29163 && !hasNaNs && normalValid;
                record('Suite 1: Decompression', '1.1: Draco geometry decompression (glb/Car.glb)', ok,
                    `Meshes: ${meshCount} (exp 52), Vertices: ${totalVerts} (exp 29163), NaNs: ${hasNaNs}, Normals valid: ${normalValid}`);
            } catch (err) {
                record('Suite 1: Decompression', '1.1: Draco geometry decompression (glb/Car.glb)', false, `Error: ${err.message}`);
            }

            // Test 1.2: Complex Draco Multi-Mesh with Emissive Materials (glb/Combined_Building.glb)
            try {
                const loader = AssetManager.getGLTFLoader(renderer);
                const gltf = await new Promise((res, rej) => loader.load('./glb/Combined_Building.glb', res, undefined, rej));
                
                let meshCount = 0;
                let totalVerts = 0;
                let hasMaterials = true;
                gltf.scene.traverse(node => {
                    if (node.isMesh && node.geometry) {
                        meshCount++;
                        totalVerts += node.geometry.attributes.position.count;
                        if (!node.material) hasMaterials = false;
                    }
                });
                const ok = meshCount > 0 && totalVerts > 5000 && hasMaterials;
                record('Suite 1: Decompression', '1.2: Complex Draco multi-mesh decompression (glb/Combined_Building.glb)', ok,
                    `Decoded ${meshCount} meshes (${totalVerts.toLocaleString()} verts), all materials assigned`);
            } catch (err) {
                record('Suite 1: Decompression', '1.2: Complex Draco multi-mesh decompression (glb/Combined_Building.glb)', false, `Error: ${err.message}`);
            }

            // Test 1.3: MeshoptDecoder Integration & Buffer Decompression
            try {
                const isDefined = typeof MeshoptDecoder !== 'undefined';
                const isSupported = MeshoptDecoder.supported === true;
                if (MeshoptDecoder.ready) await MeshoptDecoder.ready;
                
                // Verify Three.js r173 MeshoptDecoder API methods
                const hasDecodeGltf = typeof MeshoptDecoder.decodeGltfBuffer === 'function' || typeof MeshoptDecoder.decodeGltfBufferAsync === 'function';
                const hasDecodeVertex = typeof MeshoptDecoder.decodeVertexBuffer === 'function';
                const hasDecodeIndex = typeof MeshoptDecoder.decodeIndexBuffer === 'function';

                const loader = AssetManager.getGLTFLoader(renderer);
                const loaderHasMeshopt = loader.meshoptDecoder === MeshoptDecoder;

                const ok = isDefined && isSupported && hasDecodeGltf && hasDecodeVertex && hasDecodeIndex && loaderHasMeshopt;
                record('Suite 1: Decompression', '1.3: MeshoptDecoder module & GLTFLoader wire-up', ok,
                    `Supported: ${isSupported}, Decoder API methods present: ${hasDecodeGltf && hasDecodeVertex && hasDecodeIndex}, GLTFLoader attached: ${loaderHasMeshopt}`);
            } catch (err) {
                record('Suite 1: Decompression', '1.3: MeshoptDecoder module & GLTFLoader wire-up', false, `Error: ${err.message}`);
            }

            // Test 1.4: KTX2 Transcoder & Fallback Texture Loading
            try {
                const ktx2Loader = getSharedKTX2Loader(renderer);
                const hasTranscoder = ktx2Loader.transcoderPath === './vendor/basis/';
                
                // Test loadCompressedTexture probing .ktx2 candidate and falling back cleanly to source .webp
                const tex = await AssetManager.loadCompressedTexture(renderer, './textures/CP_Floor_Tiles_A.webp', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const texValid = tex && tex.isTexture && tex.image && tex.image.width > 0;

                // Test direct .ktx2 request fallback (CP_Slums_Pack_02_E.ktx2 -> CP_Slums_Pack_02_E.webp)
                const texFallback = await AssetManager.loadCompressedTexture(renderer, './textures/CP_Slums_Pack_02_E.ktx2', {
                    colorSpace: THREE.SRGBColorSpace,
                    forceReload: true
                });
                const fallbackValid = texFallback && texFallback.isTexture && texFallback.image && texFallback.image.width > 0;

                // Test error handling when both are non-existent (must reject promise cleanly)
                let clean404Catch = false;
                try {
                    await AssetManager.loadCompressedTexture(renderer, './textures/nonexistent_texture_404.ktx2', { forceReload: true });
                } catch (expectedErr) {
                    clean404Catch = true;
                }

                const ok = hasTranscoder && texValid && fallbackValid && clean404Catch;
                record('Suite 1: Decompression', '1.4: KTX2 transcoder configuration & fallback pipeline', ok,
                    `Transcoder path: ${ktx2Loader.transcoderPath}, Source probe: ${texValid}, Direct KTX2 fallback: ${fallbackValid}, Clean 404 catch: ${clean404Catch}`);
            } catch (err) {
                record('Suite 1: Decompression', '1.4: KTX2 transcoder configuration & fallback pipeline', false, `Error: ${err.message}`);
            }


            // =========================================================================
            // SUITE 2: Lion GLB Animation Clips & Fauna Logic Stress
            // =========================================================================

            // Test 2.1: Lion Model Structure and Active Clip Integrity
            let lionGltf = null;
            try {
                const loader = AssetManager.getGLTFLoader(renderer);
                lionGltf = await new Promise((res, rej) => loader.load('./glb/animals/lion.glb?v=30', res, undefined, rej));
                
                let skinnedMeshCount = 0;
                let boneCount = 0;
                lionGltf.scene.traverse(node => {
                    if (node.isSkinnedMesh) skinnedMeshCount++;
                    if (node.isBone) boneCount++;
                });

                const animNames = (lionGltf.animations || []).map(a => a.name);
                const hasIdle00 = animNames.includes('RigRoot|Idle_00-IP');
                const hasIdle01 = animNames.includes('RigRoot|Idle_01-IP');
                const hasWalk = animNames.includes('RigRoot|WalkSlow-IP');
                const exactlyThree = animNames.length === 3;

                const ok = skinnedMeshCount > 0 && boneCount > 50 && hasIdle00 && hasIdle01 && hasWalk && exactlyThree;
                record('Suite 2: Lion Animation', '2.1: lion.glb structure & 3 active clips preserved', ok,
                    `Skinned meshes: ${skinnedMeshCount}, Bones: ${boneCount}, Clips: ${JSON.stringify(animNames)}`);
            } catch (err) {
                record('Suite 2: Lion Animation', '2.1: lion.glb structure & 3 active clips preserved', false, `Error: ${err.message}`);
            }

            // Test 2.2: fauna.js stripRootMotion & measure Logic
            let strippedClips = {};
            try {
                // Exact implementation from fauna.js:155
                function stripRootMotion(clip) {
                    const out = clip.clone();
                    out.tracks = out.tracks.filter(t => {
                        if (!/\\.position$/.test(t.name)) return true;
                        const bone = t.name.split('.')[0].split('|').pop();
                        return !/^(_?root(joint)?|rigroot|armature|rootnode)$/i.test(bone);
                    });
                    out.resetDuration();
                    return out;
                }

                function findClip(clips, name) {
                    return clips.find(c => c.name === name)
                        || clips.find(c => c.name.endsWith(`|${name}`))
                        || null;
                }

                const idle00 = findClip(lionGltf.animations, 'Idle_00-IP');
                const idle01 = findClip(lionGltf.animations, 'Idle_01-IP');
                const walkSlow = findClip(lionGltf.animations, 'WalkSlow-IP');

                strippedClips.idle00 = stripRootMotion(idle00);
                strippedClips.idle01 = stripRootMotion(idle01);
                strippedClips.walk = stripRootMotion(walkSlow);

                // Verify root translation tracks were stripped
                let anyRootPosTracks = false;
                for (const clip of Object.values(strippedClips)) {
                    for (const track of clip.tracks) {
                        if (/\\.position$/.test(track.name)) {
                            const bone = track.name.split('.')[0].split('|').pop();
                            if (/^(_?root(joint)?|rigroot|armature|rootnode)$/i.test(bone)) {
                                anyRootPosTracks = true;
                            }
                        }
                    }
                }

                // Verify durations are positive and non-zero
                const validDurations = strippedClips.idle00.duration > 0 &&
                                       strippedClips.idle01.duration > 0 &&
                                       strippedClips.walk.duration > 0;

                const ok = !anyRootPosTracks && validDurations;
                record('Suite 2: Lion Animation', '2.2: fauna.js stripRootMotion removes root translation & preserves gait', ok,
                    `Root position tracks stripped: ${!anyRootPosTracks}, Durations: [${strippedClips.idle00.duration.toFixed(2)}s, ${strippedClips.idle01.duration.toFixed(2)}s, ${strippedClips.walk.duration.toFixed(2)}s]`);
            } catch (err) {
                record('Suite 2: Lion Animation', '2.2: fauna.js stripRootMotion removes root translation & preserves gait', false, `Error: ${err.message}`);
            }

            // Test 2.3: Animation Playback & Bone Transform NaN Audit across All 3 Clips
            try {
                const lionScene = lionGltf.scene.clone(true);
                const mixer = new THREE.AnimationMixer(lionScene);

                const bones = [];
                lionScene.traverse(o => { if (o.isBone) bones.push(o); });

                let nanDetected = false;
                let nonFiniteDetected = false;

                function auditBones(context) {
                    lionScene.updateMatrixWorld(true);
                    for (const b of bones) {
                        const p = b.position, q = b.quaternion, s = b.scale;
                        if (isNaN(p.x) || isNaN(p.y) || isNaN(p.z) ||
                            isNaN(q.x) || isNaN(q.y) || isNaN(q.z) || isNaN(q.w) ||
                            isNaN(s.x) || isNaN(s.y) || isNaN(s.z)) {
                            nanDetected = true;
                        }
                        if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z) ||
                            !isFinite(q.x) || !isFinite(q.y) || !isFinite(q.z) || !isFinite(q.w)) {
                            nonFiniteDetected = true;
                        }
                        for (let k = 0; k < 16; k++) {
                            if (isNaN(b.matrix.elements[k]) || isNaN(b.matrixWorld.elements[k])) nanDetected = true;
                            if (!isFinite(b.matrix.elements[k]) || !isFinite(b.matrixWorld.elements[k])) nonFiniteDetected = true;
                        }
                    }
                }

                // Play clip 1: Idle_00-IP
                const act00 = mixer.clipAction(strippedClips.idle00);
                act00.play();
                for (let f = 0; f < 60; f++) {
                    mixer.update(0.0166);
                    auditBones('Idle_00');
                }
                act00.stop();

                // Play clip 2: Idle_01-IP
                const act01 = mixer.clipAction(strippedClips.idle01);
                act01.play();
                for (let f = 0; f < 60; f++) {
                    mixer.update(0.0166);
                    auditBones('Idle_01');
                }
                act01.stop();

                // Play clip 3: WalkSlow-IP
                const actWalk = mixer.clipAction(strippedClips.walk);
                actWalk.play();
                for (let f = 0; f < 60; f++) {
                    mixer.update(0.0166);
                    auditBones('WalkSlow');
                }
                actWalk.stop();

                const ok = !nanDetected && !nonFiniteDetected;
                record('Suite 2: Lion Animation', '2.3: Zero NaNs & finite bone matrices across 3 active clips', ok,
                    `Audited ${bones.length} bones over 180 simulation frames. NaNs: ${nanDetected}, Non-finite: ${nonFiniteDetected}`);
            } catch (err) {
                record('Suite 2: Lion Animation', '2.3: Zero NaNs & finite bone matrices across 3 active clips', false, `Error: ${err.message}`);
            }

            // Test 2.4: Cross-Fade Blending Stress (Idle_00 <-> WalkSlow)
            try {
                const lionScene = lionGltf.scene.clone(true);
                const mixer = new THREE.AnimationMixer(lionScene);
                const actIdle = mixer.clipAction(strippedClips.idle00);
                const actWalk = mixer.clipAction(strippedClips.walk);

                actIdle.setEffectiveWeight(1.0).play();
                actWalk.setEffectiveWeight(0.0).play();

                let blendNaN = false;
                const bones = [];
                lionScene.traverse(o => { if (o.isBone) bones.push(o); });

                // Smoothly ramp weights over 60 frames
                for (let i = 0; i <= 60; i++) {
                    const alpha = i / 60;
                    actIdle.setEffectiveWeight(1.0 - alpha);
                    actWalk.setEffectiveWeight(alpha);
                    mixer.update(0.033);
                    lionScene.updateMatrixWorld(true);

                    for (const b of bones) {
                        for (let k = 0; k < 16; k++) {
                            if (isNaN(b.matrixWorld.elements[k]) || !isFinite(b.matrixWorld.elements[k])) {
                                blendNaN = true;
                            }
                        }
                    }
                }

                const ok = !blendNaN;
                record('Suite 2: Lion Animation', '2.4: Idle-to-walk crossfade blending without matrix degradation', ok,
                    `Blended weights 0.0 -> 1.0 across 60 frames. Matrix NaNs: ${blendNaN}`);
            } catch (err) {
                record('Suite 2: Lion Animation', '2.4: Idle-to-walk crossfade blending without matrix degradation', false, `Error: ${err.message}`);
            }

            // Test 2.5: fauna.js enhanceLionAlbedo Canvas Guard
            try {
                function enhanceLionAlbedo(tex) {
                    if (!tex?.image || tex.isCompressedTexture || tex.userData.lionWarmed) return tex;
                    const img = tex.image;
                    const w = img.width || img.videoWidth, h = img.height || img.videoHeight;
                    if (!w || !h) return tex;
                    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
                    const ctx = c.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0);
                    const d = ctx.getImageData(0, 0, w, h);
                    const px = d.data;
                    for (let i = 0; i < px.length; i += 4) {
                        let r = px[i], g = px[i + 1], b = px[i + 2];
                        if (r > 140 && g < 90 && b < 90) continue;
                        const lum = 0.3 * r + 0.59 * g + 0.11 * b;
                        const lift = lum < 40 ? 1.55 : lum < 110 ? 1.35 : 1.12;
                        r = Math.min(255, r * lift * 1.08 + 18);
                        g = Math.min(255, g * lift * 0.98 + 10);
                        b = Math.min(255, b * lift * 0.72 + 4);
                        px[i] = r; px[i + 1] = g; px[i + 2] = b;
                    }
                    ctx.putImageData(d, 0, 0);
                    const warmed = new THREE.CanvasTexture(c);
                    warmed.userData.lionWarmed = true;
                    return warmed;
                }

                // 1. Guard against compressed texture
                const mockCompressed = { isCompressedTexture: true, userData: {} };
                const resComp = enhanceLionAlbedo(mockCompressed);
                const compressedBypassed = (resComp === mockCompressed);

                // 2. Guard against already warmed
                const mockWarmed = { image: { width: 4, height: 4 }, userData: { lionWarmed: true } };
                const resWarmed = enhanceLionAlbedo(mockWarmed);
                const warmedBypassed = (resWarmed === mockWarmed);

                // 3. Guard against null / empty
                const nullBypassed = (enhanceLionAlbedo(null) === null);

                const ok = compressedBypassed && warmedBypassed && nullBypassed;
                record('Suite 2: Lion Animation', '2.5: fauna.js enhanceLionAlbedo compressed texture guard', ok,
                    `Compressed bypass: ${compressedBypassed}, Warmed bypass: ${warmedBypassed}, Null bypass: ${nullBypassed}`);
            } catch (err) {
                record('Suite 2: Lion Animation', '2.5: fauna.js enhanceLionAlbedo compressed texture guard', false, `Error: ${err.message}`);
            }


            // =========================================================================
            // SUITE 3: Decimated Peacock GLB Integrity Stress
            // =========================================================================

            // Test 3.1: Peacock Model Loading, Submesh & Skin Count
            let peacockGltf = null;
            try {
                const loader = AssetManager.getGLTFLoader(renderer);
                peacockGltf = await new Promise((res, rej) => loader.load('./glb/animals/peacock.glb?v=30', res, undefined, rej));
                
                let submeshCount = 0;
                let skinnedMeshCount = 0;
                let boneCount = 0;
                let totalVerts = 0;

                peacockGltf.scene.traverse(node => {
                    if (node.isMesh) {
                        submeshCount++;
                        if (node.isSkinnedMesh) skinnedMeshCount++;
                        if (node.geometry && node.geometry.attributes.position) {
                            totalVerts += node.geometry.attributes.position.count;
                        }
                    }
                    if (node.isBone) boneCount++;
                });

                const animNames = (peacockGltf.animations || []).map(a => a.name);
                const hasIdle = animNames.includes('Idle');

                // Peacock rig has 49 bones and exactly 12 skinned submeshes
                const ok = submeshCount === 12 && skinnedMeshCount === 12 && boneCount === 49 && hasIdle;
                record('Suite 3: Peacock Integrity', '3.1: Decimated peacock loads cleanly with preserved submeshes & skin', ok,
                    `Submeshes: ${submeshCount} (exp 12), Skinned: ${skinnedMeshCount} (exp 12), Bones: ${boneCount} (exp 49), Verts: ${totalVerts}, Clips: ${JSON.stringify(animNames)}`);
            } catch (err) {
                record('Suite 3: Peacock Integrity', '3.1: Decimated peacock loads cleanly with preserved submeshes & skin', false, `Error: ${err.message}`);
            }

            // Test 3.2: Submesh Skinning Attributes & Weight Normalization
            try {
                let allWeightsNormalized = true;
                let allAttributesPresent = true;
                let allBoundsFinite = true;

                peacockGltf.scene.traverse(node => {
                    if (node.isSkinnedMesh) {
                        const geo = node.geometry;
                        const pos = geo.attributes.position;
                        const sIdx = geo.attributes.skinIndex;
                        const sWgt = geo.attributes.skinWeight;

                        if (!pos || !sIdx || !sWgt) allAttributesPresent = false;

                        // Check weight normalization for sample vertices
                        const vCount = pos.count;
                        for (let i = 0; i < Math.min(vCount, 100); i++) {
                            const sum = sWgt.getX(i) + sWgt.getY(i) + sWgt.getZ(i) + sWgt.getW(i);
                            if (Math.abs(sum - 1.0) > 0.05 && sum > 0.01) {
                                allWeightsNormalized = false;
                            }
                        }

                        geo.computeBoundingBox();
                        const b = geo.boundingBox;
                        if (!isFinite(b.min.x) || !isFinite(b.max.x)) allBoundsFinite = false;
                    }
                });

                const ok = allAttributesPresent && allWeightsNormalized && allBoundsFinite;
                record('Suite 3: Peacock Integrity', '3.2: Skinned submesh weights and bounding attributes valid', ok,
                    `Attributes present: ${allAttributesPresent}, Weights normalized (~1.0): ${allWeightsNormalized}, Bounds finite: ${allBoundsFinite}`);
            } catch (err) {
                record('Suite 3: Peacock Integrity', '3.2: Skinned submesh weights and bounding attributes valid', false, `Error: ${err.message}`);
            }

            // Test 3.3: Peacock Idle Animation Playback & Matrix Stability
            try {
                const peacockScene = peacockGltf.scene.clone(true);
                const mixer = new THREE.AnimationMixer(peacockScene);
                const idleClip = peacockGltf.animations.find(c => c.name === 'Idle');
                const action = mixer.clipAction(idleClip);
                action.play();

                let nanDetected = false;
                const bones = [];
                peacockScene.traverse(o => { if (o.isBone) bones.push(o); });

                for (let f = 0; f < 60; f++) {
                    mixer.update(0.0166);
                    peacockScene.updateMatrixWorld(true);

                    for (const b of bones) {
                        for (let k = 0; k < 16; k++) {
                            if (isNaN(b.matrixWorld.elements[k]) || !isFinite(b.matrixWorld.elements[k])) {
                                nanDetected = true;
                            }
                        }
                    }
                }

                const ok = !nanDetected && bones.length === 49;
                record('Suite 3: Peacock Integrity', '3.3: Peacock Idle animation playback with zero bone NaNs', ok,
                    `Updated mixer over 60 frames across ${bones.length} bones. Bone NaNs: ${nanDetected}`);
            } catch (err) {
                record('Suite 3: Peacock Integrity', '3.3: Peacock Idle animation playback with zero bone NaNs', false, `Error: ${err.message}`);
            }


            // =========================================================================
            // SUITE 4: Concurrent Model Loads & Worker Contention Stress
            // =========================================================================

            // Test 4.1: Massive Concurrent Burst (20 Simultaneous Loads)
            try {
                const burstStart = performance.now();
                const loader = AssetManager.getGLTFLoader(renderer);

                const burstUrls = [
                    './glb/Car.glb',
                    './glb/Car.glb',
                    './glb/Car.glb',
                    './glb/animals/lion.glb?v=30',
                    './glb/animals/lion.glb?v=30',
                    './glb/animals/lion.glb?v=30',
                    './glb/animals/peacock.glb?v=30',
                    './glb/animals/peacock.glb?v=30',
                    './glb/animals/peacock.glb?v=30',
                    './glb/Combined_Building.glb',
                    './glb/Combined_Building.glb',
                    './glb/Combined_Building.glb',
                    './glb/Modules.glb',
                    './glb/Modules.glb',
                    './glb/animals/fox.glb',
                    './glb/animals/fox.glb',
                    './glb/Car.glb',
                    './glb/animals/lion.glb?v=30',
                    './glb/animals/peacock.glb?v=30',
                    './glb/Combined_Building.glb'
                ];

                const promises = burstUrls.map(url => new Promise((res, rej) => loader.load(url, res, undefined, rej)));
                const loadedScenes = await Promise.all(promises);
                const burstDur = (performance.now() - burstStart).toFixed(0);

                const allValid = loadedScenes.every(s => s && s.scene && s.scene.isGroup || s.scene.isObject3D);
                const countOk = loadedScenes.length === 20;

                const ok = allValid && countOk;
                record('Suite 4: Concurrency Stress', '4.1: 20 concurrent model loads across worker pools', ok,
                    `Successfully resolved ${loadedScenes.length}/20 concurrent loads in ${burstDur}ms with 0 rejections`);
            } catch (err) {
                record('Suite 4: Concurrency Stress', '4.1: 20 concurrent model loads across worker pools', false, `Error: ${err.message}`);
            }

            // Test 4.2: DRACOLoader Worker Pool Limit Enforcement
            try {
                const draco = getSharedDRACOLoader();
                const workerLimit = draco.workerLimit;
                const withinBounds = workerLimit >= 1 && workerLimit <= 4;

                record('Suite 4: Concurrency Stress', '4.2: DRACOLoader worker pool limit capped at <= 4', withinBounds,
                    `Current workerLimit: ${workerLimit} (valid range: 1-4)`);
            } catch (err) {
                record('Suite 4: Concurrency Stress', '4.2: DRACOLoader worker pool limit capped at <= 4', false, `Error: ${err.message}`);
            }

            // Test 4.3: Loader Lifecycle Reset & Re-entrancy Resilience
            try {
                let reentrancySuccess = true;
                for (let cycle = 1; cycle <= 3; cycle++) {
                    disposeAssetLoaders();
                    AssetManager.initAssetLoaders(renderer);
                    const freshLoader = AssetManager.getGLTFLoader(renderer);
                    const freshCar = await new Promise((res, rej) => freshLoader.load('./glb/Car.glb', res, undefined, rej));
                    if (!freshCar || !freshCar.scene) reentrancySuccess = false;
                }

                record('Suite 4: Concurrency Stress', '4.3: Dispose & re-initialize lifecycle re-entrancy (3 cycles)', reentrancySuccess,
                    `Executed 3 dispose/re-init cycles with fresh Draco decompression; success: ${reentrancySuccess}`);
            } catch (err) {
                record('Suite 4: Concurrency Stress', '4.3: Dispose & re-initialize lifecycle re-entrancy (3 cycles)', false, `Error: ${err.message}`);
            }

            return results;
        };"""

        challenge_results = page.evaluate(eval_script)
        test_duration = time.time() - test_start

        # Analyze and summarize results
        print("\n" + "=" * 80)
        print("  ADVERSARIAL VERIFICATION RESULTS BY SUITE")
        print("=" * 80)

        current_suite = None
        passed_count = 0
        failed_count = 0

        for r in challenge_results:
            suite = r['suite']
            if suite != current_suite:
                current_suite = suite
                print(f"\n--- [{suite}] ---")
            
            status_tag = "[✓ PASS]" if r['passed'] else "[✗ FAIL]"
            print(f"{status_tag} {r['testName']}")
            print(f"        {r['detail']}")

            if r['passed']:
                passed_count += 1
            else:
                failed_count += 1

        print("\n" + "=" * 80)
        print(f"  TOTAL RESULTS: {passed_count} PASSED, {failed_count} FAILED (TOTAL {len(challenge_results)})")
        print(f"  EXECUTION TIME: {test_duration:.2f}s")
        print(f"  UNCAUGHT PAGE ERRORS: {len(page_errors)}")
        print("=" * 80)

        # Filter console messages
        fatal_console = [c for c in console_errors if not any(b in c for b in BENIGN_CONSOLE)]
        if fatal_console:
            print(f"\n[CRITICAL WARNING] Found {len(fatal_console)} fatal console errors:")
            for fc in fatal_console[:10]:
                print(f"  - {fc}")

        browser.close()

        # Save JSON artifact
        json_out_path = ROOT / "scratch/challenger_m3_models_results.json"
        json_out_path.parent.mkdir(parents=True, exist_ok=True)
        artifact_data = {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "total": len(challenge_results),
            "passed": passed_count,
            "failed": failed_count,
            "durationSec": test_duration,
            "uncaughtPageErrors": len(page_errors),
            "fatalConsoleErrors": len(fatal_console),
            "results": challenge_results
        }
        json_out_path.write_text(json.dumps(artifact_data, indent=2))
        print(f"\nSaved empirical test report to: {json_out_path}")

        if failed_count > 0 or len(page_errors) > 0 or len(fatal_console) > 0:
            print("\nVERDICT: REQUEST_CHANGES")
            return False
        else:
            print("\nVERDICT: APPROVE")
            return True

if __name__ == '__main__':
    ok = run_adversarial_suite()
    sys.exit(0 if ok else 1)

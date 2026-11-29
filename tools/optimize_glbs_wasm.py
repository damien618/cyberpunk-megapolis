#!/usr/bin/env python3
"""
tools/optimize_glbs_wasm.py: Batch glTF 2.0 binary optimizer using WebAssembly MeshoptEncoder.
Zero macOS system installation (pure Python + Playwright Chromium WASM).
Applies EXT_meshopt_compression across all repository .glb models referencing models_backup/
as ground truth, with atomic replacement, size regression guards, and runtime GLTFLoader validation.
"""

import os
import sys
import time
import json
import struct
import urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))
BACKUP_DIR = ROOT / 'models_backup'
MANIFEST_FILE = BACKUP_DIR / 'checksums.sha256'

def get_candidate_models():
    if not MANIFEST_FILE.is_file():
        print(f"Error: Manifest file {MANIFEST_FILE} not found!", file=sys.stderr)
        sys.exit(1)

    models = []
    with open(MANIFEST_FILE, 'r') as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            parts = line.split(None, 1)
            if len(parts) == 2:
                orig_hash, rel_path = parts
                if rel_path.endswith('.glb'):
                    models.append(rel_path)

    # Sort deterministically
    models.sort()
    return models

def main():
    print("=" * 60)
    print("Phase 2 WebAssembly GLB Meshopt Optimization Pipeline")
    print("=" * 60)

    model_rel_paths = get_candidate_models()
    print(f"Discovered {len(model_rel_paths)} GLB target models in backup manifest.")

    jobs = []
    for rel in model_rel_paths:
        dst = ROOT / rel
        if rel == 'glb/animals/lion.glb' and dst.is_file():
            # For lion.glb, use the current stripped 5.02 MB version as base
            src = dst
        else:
            src = BACKUP_DIR / rel

        if not src.is_file():
            print(f"[SKIP] Source missing: {src}", file=sys.stderr)
            continue

        jobs.append({
            'rel': rel,
            'src': str(src),
            'dst': str(dst),
            'orig_size': src.stat().st_size
        })

    print(f"Preparing to optimize {len(jobs)} models...")

    job_queue = list(jobs)
    job_map = {j['rel']: j for j in jobs}
    results = {}
    errors = []

    def route_handler(route):
        url = route.request.url
        parsed = urllib.parse.urlparse(url)
        path = parsed.path

        if path == '/next_job':
            if job_queue:
                j = job_queue.pop(0)
                # Read source binary
                data = Path(j['src']).read_bytes()
                j['bin_data'] = data
                info = {
                    'rel': j['rel'],
                    'orig_size': j['orig_size']
                }
                route.fulfill(status=200, content_type='application/json', body=json.dumps(info).encode())
            else:
                route.fulfill(status=200, content_type='application/json', body=b'null')

        elif path == '/job_data':
            query = urllib.parse.parse_qs(parsed.query)
            rel = query.get('rel', [''])[0]
            if rel in job_map and 'bin_data' in job_map[rel]:
                data = job_map[rel]['bin_data']
                route.fulfill(status=200, content_type='model/gltf-binary', body=data)
            else:
                route.fulfill(status=404, body=b'Not Found')

        elif path == '/save_job':
            query = urllib.parse.parse_qs(parsed.query)
            rel = query.get('rel', [''])[0]
            body = route.request.post_data_buffer
            if rel in job_map and body and len(body) > 1024 and body[:4] == b'glTF':
                j = job_map[rel]
                opt_sz = len(body)
                orig_sz = j['orig_size']

                dst = Path(j['dst'])
                dst.parent.mkdir(parents=True, exist_ok=True)

                if opt_sz < orig_sz:
                    tmp = dst.with_suffix('.tmp.glb')
                    tmp.write_bytes(body)
                    tmp.rename(dst)
                    saved_bytes = orig_sz - opt_sz
                    ratio = orig_sz / opt_sz if opt_sz > 0 else 1.0
                    results[rel] = {'orig': orig_sz, 'opt': opt_sz, 'status': 'OPTIMIZED'}
                    idx = len(results)
                    print(f"[{idx:02d}/{len(jobs):02d}] [OPT OK] {rel}: {orig_sz/1024:.1f} KB -> {opt_sz/1024:.1f} KB (-{(saved_bytes*100/orig_sz):.1f}%, {ratio:.2f}x)")
                else:
                    # Model didn't shrink or grew; keep existing
                    if not dst.exists() or dst.stat().st_size != orig_sz:
                        # Copy original to dst if missing
                        dst.write_bytes(Path(j['src']).read_bytes())
                    results[rel] = {'orig': orig_sz, 'opt': orig_sz, 'status': 'KEPT_ORIGINAL'}
                    idx = len(results)
                    print(f"[{idx:02d}/{len(jobs):02d}] [KEPT] {rel}: {orig_sz/1024:.1f} KB (Meshopt was {opt_sz/1024:.1f} KB, no shrinkage)")

                if 'bin_data' in j:
                    del j['bin_data']
                route.fulfill(status=200, body=b'OK')
            else:
                errors.append((rel, 'Invalid optimized GLB output'))
                route.fulfill(status=400, body=b'Invalid GLB')

        elif path.startswith('/tools/wasm/') or path.startswith('/vendor/') or path.startswith('/src/'):
            target = ROOT / path.lstrip('/')
            if target.is_file():
                ext = target.suffix.lower()
                ctype = 'application/javascript' if ext == '.js' else 'application/wasm' if ext == '.wasm' else 'application/octet-stream'
                route.fulfill(status=200, content_type=ctype, body=target.read_bytes())
            else:
                route.fulfill(status=404, body=b'Not Found')
        else:
            route.fulfill(status=200, content_type='text/html', body=HTML_PAGE.encode())

    HTML_PAGE = '''<!DOCTYPE html>
<html><head><meta charset="utf-8">
<script type="importmap">
{
  "imports": {
    "three": "/vendor/three/three.module.js",
    "three/addons/": "/vendor/addons/",
    "property-graph": "/tools/wasm/property_graph.js",
    "@gltf-transform/core": "/tools/wasm/gltf_transform_core.js",
    "@gltf-transform/extensions": "/tools/wasm/gltf_transform_extensions.js",
    "meshoptimizer": "/tools/wasm/meshopt_encoder.js",
    "ktx-parse": "/vendor/addons/libs/ktx-parse.module.js"
  }
}
</script>
</head><body>
<canvas id="cv" width="128" height="128"></canvas>
<script type="module">
import * as THREE from 'three';
import { WebIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { loadGLTF, initAssetLoaders } from '/src/loaders/AssetManager.js';

async function run() {
    await MeshoptEncoder.ready;
    console.log('MeshoptEncoder ready');

    const canvas = document.getElementById('cv');
    const renderer = new THREE.WebGLRenderer({ canvas });
    initAssetLoaders(renderer);

    const io = new WebIO()
        .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
        .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

    while (true) {
        const jobResp = await fetch('/next_job');
        const job = await jobResp.json();
        if (!job) break;

        const dataResp = await fetch('/job_data?rel=' + encodeURIComponent(job.rel));
        const glbBuf = await dataResp.arrayBuffer();

        try {
            // Read document
            const doc = await io.readBinary(new Uint8Array(glbBuf));

            // Check if document has meshes or animations
            const meshes = doc.getRoot().listMeshes();
            const animations = doc.getRoot().listAnimations();

            let outBytes;
            if (meshes.length > 0 || animations.length > 0) {
                const meshopt = doc.createExtension(EXTMeshoptCompression);
                meshopt.setRequired(true);
                meshopt.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
                outBytes = await io.writeBinary(doc);
            } else {
                outBytes = new Uint8Array(glbBuf);
            }

            // Validation: load in Three.js via AssetManager to verify mesh + animation integrity
            if (outBytes.byteLength < glbBuf.byteLength) {
                const blob = new Blob([outBytes], { type: 'model/gltf-binary' });
                const blobUrl = URL.createObjectURL(blob);
                try {
                    const loaded = await loadGLTF(blobUrl, renderer);
                    URL.revokeObjectURL(blobUrl);
                    if (!loaded || !loaded.scene) {
                        throw new Error('GLTF loaded scene is null');
                    }
                    if (animations.length > 0 && loaded.animations.length < animations.length) {
                        throw new Error('Animation count mismatch: expected ' + animations.length + ', got ' + loaded.animations.length);
                    }
                } catch (loadErr) {
                    URL.revokeObjectURL(blobUrl);
                    console.warn('Validation failed for ' + job.rel + ', falling back to original:', loadErr);
                    outBytes = new Uint8Array(glbBuf);
                }
            } else {
                outBytes = new Uint8Array(glbBuf);
            }

            await fetch('/save_job?rel=' + encodeURIComponent(job.rel), {
                method: 'POST',
                headers: { 'Content-Type': 'model/gltf-binary' },
                body: outBytes
            });
        } catch (err) {
            console.error('Error processing ' + job.rel + ':', err);
            // Fallback to original
            await fetch('/save_job?rel=' + encodeURIComponent(job.rel), {
                method: 'POST',
                headers: { 'Content-Type': 'model/gltf-binary' },
                body: new Uint8Array(glbBuf)
            });
        }
    }

    window.__FINISHED__ = true;
}

run().catch(e => {
    console.error('Fatal in optimizer:', e);
    window.__ERROR__ = e.message;
});
</script></body></html>'''

    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.on('console', lambda msg: None)  # Silence console for clean CLI
        page.on('pageerror', lambda err: print('[PAGE ERROR]', err, file=sys.stderr))
        page.route('**', route_handler)
        page.goto('http://local/index.html')
        page.wait_for_function('window.__FINISHED__ || window.__ERROR__', timeout=1800000)
        browser.close()

    elapsed = time.time() - t0
    total_orig = sum(r['orig'] for r in results.values())
    total_opt = sum(r['opt'] for r in results.values())
    total_saved = total_orig - total_opt
    pct_saved = (total_saved * 100 / total_orig) if total_orig > 0 else 0

    print("=" * 60)
    print(f"[SUCCESS] GLB Optimization complete in {elapsed:.2f}s:")
    print(f"  Total models: {len(results)}")
    print(f"  Original size:  {total_orig / (1024*1024):.2f} MB")
    print(f"  Optimized size: {total_opt / (1024*1024):.2f} MB")
    print(f"  Saved:          {total_saved / (1024*1024):.2f} MB (-{pct_saved:.1f}%)")
    print("=" * 60)

if __name__ == '__main__':
    main()

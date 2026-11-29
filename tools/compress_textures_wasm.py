#!/usr/bin/env python3
"""
tools/compress_textures_wasm.py: High-throughput WebAssembly Basis Universal KTX2 encoder.
Zero macOS system installation (pure Python + Pillow + Playwright Chromium WASM).
Encodes standalone textures in textures/ and chars/textures/ to .ktx2 with dual-mode
settings (UASTC for normals/data/paintings/emissive, ETC1S for diffuse/albedo) and
accurate UV flipY conventions.
"""

import os
import sys
import time
import json
import struct
import urllib.parse
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

KTX2_MAGIC = b'\xabKTX 20\xbb\r\n\x1a\n'

def classify_texture(rel_path: str):
    p = Path(rel_path)
    lower = str(rel_path).lower()
    fname = p.name.lower()

    # UV Flip rule:
    # textures/** loaded with default TextureLoader (flipY=true) -> flip in Pillow so KTX2 flipY=false matches
    # chars/textures/** loaded with flipY=false -> DO NOT flip
    is_char = rel_path.startswith('chars/textures/')
    flip_y = not is_char

    is_normal = any(k in fname for k in ['normal', 'nrm', 'bump', '_n.'])
    is_orm = any(k in fname for k in ['_orm', 'rough', 'metal', 'ao', 'occlusion', 'height', 'mask', 'spec', '_arm_'])
    is_painting = 'textures/cruise-monet/' in rel_path or 'textures/resort-matisse/' in rel_path
    is_emissive = any(k in fname for k in ['emissive', 'glow', 'neon', '_e.'])

    if is_normal:
        return {'uastc': True, 'srgb': False, 'normal': True, 'flip': flip_y, 'category': 'Normal (UASTC Linear)'}
    elif is_orm:
        return {'uastc': True, 'srgb': False, 'normal': False, 'flip': flip_y, 'category': 'Data/ORM (UASTC Linear)'}
    elif is_painting:
        return {'uastc': True, 'srgb': True, 'normal': False, 'flip': flip_y, 'category': 'Museum Art (UASTC sRGB)'}
    elif is_emissive:
        return {'uastc': True, 'srgb': True, 'normal': False, 'flip': flip_y, 'category': 'Emissive (UASTC sRGB)'}
    else:
        return {'uastc': False, 'srgb': True, 'normal': False, 'flip': flip_y, 'category': 'Albedo (ETC1S sRGB)'}

def collect_targets():
    targets = []
    search_dirs = ['textures', 'chars/textures', 'glb/zoo-shop/textures']
    for sdir in search_dirs:
        dir_path = ROOT / sdir
        if not dir_path.is_dir():
            continue
        for root, dirs, files in os.walk(dir_path):
            if any(p in root for p in ['.git', 'models_backup', 'scratch', 'ktx2']):
                continue
            for f in files:
                ext = Path(f).suffix.lower()
                if ext in ['.webp', '.png', '.jpg', '.jpeg']:
                    lower = f.lower()
                    # Skip raw Unity source maps that are packed into ORM
                    if '_ms.' in lower or 'metallicsmoothness' in lower:
                        continue
                    if '_ao.' in lower or '_hair_ao.' in lower or '_teeth_ao.' in lower:
                        continue
                    full_p = Path(root) / f
                    rel_p = str(full_p.relative_to(ROOT))
                    if 'env_equirect' in rel_p:
                        continue
                    targets.append(rel_p)

    targets.sort()
    return targets

def main():
    print("=" * 60)
    print("Phase 2 WebAssembly KTX2 Texture Compression Pipeline")
    print("=" * 60)

    all_targets = collect_targets()
    print(f"Total candidate source textures: {len(all_targets)}")

    # Check which targets need encoding (idempotency check)
    jobs = []
    skipped = 0
    for rel_src in all_targets:
        src_path = ROOT / rel_src
        dst_path = src_path.with_suffix('.ktx2')

        if dst_path.is_file() and dst_path.stat().st_size > 1024:
            if dst_path.stat().st_mtime >= src_path.stat().st_mtime:
                # Header check
                with open(dst_path, 'rb') as f:
                    if f.read(12) == KTX2_MAGIC:
                        skipped += 1
                        continue

        meta = classify_texture(rel_src)
        jobs.append({
            'id': rel_src,
            'src': str(src_path),
            'dst': str(dst_path),
            'meta': meta
        })

    print(f"Already up-to-date: {skipped} | Jobs to encode: {len(jobs)}")
    if not jobs:
        print("[SUCCESS] All textures are already compressed and up-to-date.")
        return

    # In-memory dictionary of job metadata and active job queue
    job_queue = list(jobs)
    job_map = {j['id']: j for j in jobs}
    results = {}
    errors = []

    def route_handler(route):
        url = route.request.url
        parsed = urllib.parse.urlparse(url)
        path = parsed.path

        if path == '/next_job':
            if job_queue:
                j = job_queue.pop(0)
                # Load image in Pillow
                try:
                    with Image.open(j['src']) as img:
                        w, h = img.size
                        # Dimensions multiple of 4 check
                        nw = max(4, round(w / 4) * 4)
                        nh = max(4, round(h / 4) * 4)
                        if nw != w or nh != h:
                            img = img.resize((nw, nh), Image.Resampling.LANCZOS)
                            w, h = nw, nh

                        im_rgba = img.convert('RGBA')
                        if j['meta']['flip']:
                            im_rgba = im_rgba.transpose(Image.Transpose.FLIP_TOP_BOTTOM)

                        j['w'] = w
                        j['h'] = h
                        j['raw_bytes'] = im_rgba.tobytes()

                    info = {
                        'id': j['id'],
                        'w': w,
                        'h': h,
                        'uastc': j['meta']['uastc'],
                        'srgb': j['meta']['srgb'],
                        'normal': j['meta']['normal']
                    }
                    route.fulfill(status=200, content_type='application/json', body=json.dumps(info).encode())
                except Exception as e:
                    errors.append((j['id'], str(e)))
                    route.fulfill(status=200, content_type='application/json', body=b'null')
            else:
                route.fulfill(status=200, content_type='application/json', body=b'null')

        elif path == '/job_data':
            query = urllib.parse.parse_qs(parsed.query)
            jid = query.get('id', [''])[0]
            if jid in job_map and 'raw_bytes' in job_map[jid]:
                data = job_map[jid]['raw_bytes']
                route.fulfill(status=200, content_type='application/octet-stream', body=data)
            else:
                route.fulfill(status=404, body=b'Not Found')

        elif path == '/save_job':
            query = urllib.parse.parse_qs(parsed.query)
            jid = query.get('id', [''])[0]
            body = route.request.post_data_buffer
            if jid in job_map and body and body[:12] == KTX2_MAGIC:
                j = job_map[jid]
                dst = Path(j['dst'])
                tmp = dst.with_suffix('.tmp.ktx2')
                tmp.write_bytes(body)
                tmp.rename(dst)
                # Release memory
                del j['raw_bytes']
                results[jid] = len(body)
                src_sz = Path(j['src']).stat().st_size
                ratio = src_sz / len(body) if len(body) > 0 else 0
                idx = len(results)
                print(f"[{idx:03d}/{len(jobs):03d}] [KTX2 OK] {jid} ({src_sz:,} B -> {len(body):,} B, {ratio:.2f}x) [{j['meta']['category']}]")
                route.fulfill(status=200, body=b'OK')
            else:
                errors.append((jid, 'Invalid KTX2 buffer'))
                route.fulfill(status=400, body=b'Bad KTX2 data')

        elif path.startswith('/tools/wasm/') or path.startswith('/vendor/'):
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
<html><body>
<script type="module">
import BASIS from '/tools/wasm/basis_encoder.js';

async function runWorker(workerId) {
    const wasmResp = await fetch('/tools/wasm/basis_encoder.wasm');
    const wasmBinary = await wasmResp.arrayBuffer();
    const basis = await BASIS({ wasmBinary });
    basis.initializeBasis();

    while (true) {
        const jobResp = await fetch('/next_job');
        const job = await jobResp.json();
        if (!job) break;

        const dataResp = await fetch('/job_data?id=' + encodeURIComponent(job.id));
        const rawBuf = await dataResp.arrayBuffer();
        const rawBytes = new Uint8Array(rawBuf);

        const enc = new basis.BasisEncoder();
        enc.setCreateKTX2File(true);
        enc.setUASTC(job.uastc);
        if (job.uastc) {
            enc.setKTX2UASTCSupercompression(true);
            if (job.normal) {
                if (enc.setNormalMapPreset) enc.setNormalMapPreset();
                else enc.setNormalMap();
            }
        } else {
            enc.setQualityLevel(192);
            if (enc.setETC1SCompressionLevel) enc.setETC1SCompressionLevel(1);
        }
        if (enc.setKTX2AndBasisSRGBTransferFunc) enc.setKTX2AndBasisSRGBTransferFunc(job.srgb);
        else enc.setKTX2SRGBTransferFunc(job.srgb);
        enc.setPerceptual(job.srgb);
        enc.setMipGen(true);
        enc.setYFlip(false);

        enc.setSliceSourceImage(0, rawBytes, job.w, job.h, 0);

        let cap = Math.max(1024 * 1024, job.w * job.h * 4);
        let out = new Uint8Array(cap);
        let len = enc.encode(out);
        if (len === 0) {
            cap *= 2;
            out = new Uint8Array(cap);
            len = enc.encode(out);
        }
        if (enc.delete) enc.delete();

        const ktx2Bytes = out.slice(0, len);
        await fetch('/save_job?id=' + encodeURIComponent(job.id), {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: ktx2Bytes
        });
    }
}

window.__start = async function(concurrency) {
    const workers = [];
    for (let i = 0; i < concurrency; i++) {
        workers.push(runWorker(i));
    }
    await Promise.all(workers);
    window.__FINISHED__ = true;
};
</script></body></html>'''

    t0 = time.time()
    num_concurrency = min(4, os.cpu_count() or 4)
    print(f"Launching Playwright Chromium with {num_concurrency} parallel WASM workers...")

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.on('console', lambda msg: None)  # Silence basis compressor logs for clean CLI
        page.on('pageerror', lambda err: print('[PAGE ERROR]', err, file=sys.stderr))
        page.route('**', route_handler)
        page.goto('http://local/index.html')
        page.evaluate(f'window.__start({num_concurrency})')
        page.wait_for_function('window.__FINISHED__', timeout=1800000)
        browser.close()

    elapsed = time.time() - t0
    print("=" * 60)
    print(f"[DONE] Compressed {len(results)} textures in {elapsed:.2f}s ({len(results)/max(1, elapsed):.1f} tex/s)")
    if errors:
        print(f"[WARNING] {len(errors)} errors occurred:")
        for eid, err in errors:
            print(f"  {eid}: {err}")
        sys.exit(1)
    print("=" * 60)

if __name__ == '__main__':
    main()

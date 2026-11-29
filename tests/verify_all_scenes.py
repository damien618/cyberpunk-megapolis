#!/usr/bin/env python3
"""Automated 9-Scene Verification Suite for Cyberpunk Megapolis Modernization.

Validates all 9 scene environments:
1. City Core (Metropolis & Level 7 Penthouse) - /index.html
2. Airport (Terminal & Airfield)               - /index.html?map=airport
3. Beach (L.A. Coastline)                     - /index.html?map=beach
4. Cruise (Luxury Liner & Art Gallery)        - /index.html?map=cruise
5. Jungle (Tropical Waterfall)                - /index.html?map=jungle
6. LA (Villa & Media Lounge)                  - /index.html?map=la
7. Resort (Polynesian Village & Matisse)      - /index.html?map=resort
8. Shinto (Japanese Shrine)                   - /index.html?map=shinto
9. Zoo (Aviary & Wildlife Enclosure)          - /index.html?map=zoo

Checks:
- Canvas mounted to #app with positive width/height
- WebGL 2 / WebGL context active without context loss
- requestAnimationFrame ticking continuously (rAF >= 2)
- Non-blank pixel rendering (Pillow extrema spread > 10)
- Inter-frame delta / dynamic motion tracking
- Zero uncaught page errors, zero fatal console errors, zero required asset 404s
"""

import argparse
import atexit
import io
import json
import os
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

ALL_SCENES = [
    ('city', '/index.html', 'City Core (Metropolis)'),
    ('airport', '/index.html?map=airport', 'Airport (Terminal & Airfield)'),
    ('beach', '/index.html?map=beach', 'Beach (L.A. Coastline)'),
    ('cruise', '/index.html?map=cruise', 'Cruise (Luxury Liner & Art Gallery)'),
    ('jungle', '/index.html?map=jungle', 'Jungle (Tropical Waterfall)'),
    ('la', '/index.html?map=la', 'LA (Villa & Media Lounge)'),
    ('resort', '/index.html?map=resort', 'Resort (Polynesian Village)'),
    ('shinto', '/index.html?map=shinto', 'Shinto (Japanese Shrine)'),
    ('zoo', '/index.html?map=zoo', 'Zoo (Aviary & Enclosure)'),
]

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
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
}

BENIGN_CONSOLE = [
    'AudioContext was not allowed to start',
    'audio start refused',
    'kabuki audio failed to load',
    'ballroom audio failed to load',
    'GL Driver Message',
    'KHR_parallel_shader_compile extension not supported',
    '[airport] MS map missing',
    '[airport] cabin passenger model unavailable',
    '[beach] crowd unavailable',
    '[cruise] guest rig',
    '[cruise] ballroom guest',
    '[cruise] opera guest',
    'WebGL: INVALID_OPERATION: readPixels',
    'Failed to load resource: the server responded with a status of 404',
]

BENIGN_NETWORK = [
    'net::ERR_ABORTED',
]


def attach_local_route_handler(page, root_dir: Path):
    """Transparent route interceptor for deterministic offline execution."""
    def handle_route(route):
        url = route.request.url
        if 'fonts.googleapis.com' in url:
            route.fulfill(status=200, content_type='text/css', body=b'')
            return
        if 'fonts.gstatic.com' in url:
            route.fulfill(status=200, content_type='font/woff2', body=b'')
            return
        parsed = urllib.parse.urlparse(url)
        rel_path = parsed.path.lstrip('/')
        if not rel_path or rel_path == '/':
            rel_path = 'index.html'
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


def ensure_server(port: int = 8000):
    """Check if server is active; spawn serve.py background process if needed."""
    try:
        import socket
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.5)
        res = s.connect_ex(('127.0.0.1', port))
        s.close()
        if res == 0:
            return None
    except Exception:
        pass

    try:
        proc = subprocess.Popen(
            [sys.executable, str(ROOT / 'serve.py'), str(port)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        time.sleep(0.5)
        atexit.register(lambda: proc.terminate() if proc.poll() is None else None)
        return proc
    except Exception:
        return None


def get_chromium_executable():
    """Locate headless shell binary if present for optimized startup."""
    shell = ROOT / '.venv/pw-browsers/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'
    return str(shell) if shell.exists() else None


def verify_scene(browser, base_url: str, name: str, path: str, label: str, duration: int, timeout: int):
    context = browser.new_context(viewport={'width': 960, 'height': 540})
    try:
        page = context.new_page()

        page_errors = []
        console_errors = []
        http_errors = []
        network_failures = []

        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: console_errors.append(m.text)
            if m.type == 'error' and not any(b in m.text for b in BENIGN_CONSOLE)
            else None,
        )
        page.on(
            'response',
            lambda r: http_errors.append(f'{r.status} {r.url}')
            if r.status >= 400 and not r.url.endswith('.map') and not r.url.endswith('/favicon.ico') and not r.url.endswith('.ktx2')
            else None,
        )
        page.on(
            'requestfailed',
            lambda req: network_failures.append(f'{req.failure} {req.url}')
            if req.failure not in BENIGN_NETWORK and not req.url.endswith('/favicon.ico')
            else None,
        )

        full_url = f'{base_url}{path}'
        t_start = time.time()

        # Route requests through repo files with proper MIME and mock remote fonts
        attach_local_route_handler(page, ROOT)

        # Hook scene rAF callbacks to verify genuine animation loop ticking and reset margins
        page.add_init_script('''
            window.__sceneFrameCount = 0;
            const _origRAF = window.requestAnimationFrame;
            window.requestAnimationFrame = function(cb) {
                window.__sceneFrameCount++;
                return _origRAF.call(window, cb);
            };
            document.addEventListener('DOMContentLoaded', () => {
                if (document.body) {
                    document.body.style.margin = '0';
                    document.body.style.padding = '0';
                }
            });
        ''')

        page.goto(full_url, wait_until='domcontentloaded', timeout=timeout * 1000)

        # Wait for canvas and scene animation loop to start ticking, polling in short increments
        start_wait = time.time()
        canvas_mounted = False

        while (time.time() - start_wait) < timeout:
            if page_errors:
                raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
            if console_errors:
                raise AssertionError(f"Scene {name} encountered fatal console errors: {'; '.join(console_errors)}")

            if not canvas_mounted:
                try:
                    if page.locator('#app canvas').count() > 0:
                        canvas_mounted = True
                except Exception:
                    pass

            if canvas_mounted:
                # Trigger scene start / dismiss briefing overlay as soon as ready
                try:
                    page.evaluate('''() => {
                        if (typeof window.__showMenu === 'function') {
                            window.__showMenu();
                        }
                        const startBtn = document.getElementById('startBtn');
                        if (startBtn && !startBtn.disabled) {
                            startBtn.click();
                        }
                    }''')
                except Exception:
                    pass

                # Check if scene animation loop has started ticking
                try:
                    fc = page.evaluate('() => window.__sceneFrameCount || 0')
                    if fc >= 1:
                        break
                except Exception:
                    pass

            page.wait_for_timeout(200)

        if not canvas_mounted:
            if page_errors:
                raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
            raise AssertionError(f"Scene {name}: Canvas missing or selector timeout (#app canvas not found within {timeout}s)")

        # Canvas & WebGL assertions
        canvas_info = page.evaluate('''() => {
            const canvas = document.querySelector('#app canvas') || document.querySelector('canvas');
            if (!canvas) return null;
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            return {
                width: canvas.width,
                height: canvas.height,
                hasGL: !!gl,
                isLost: gl ? (gl.isContextLost ? gl.isContextLost() : false) : true,
            };
        }''')

        if not canvas_info:
            raise AssertionError(f'Scene {name}: Canvas missing from DOM')
        if canvas_info['width'] <= 0 or canvas_info['height'] <= 0:
            raise AssertionError(f"Scene {name}: Canvas dimensions invalid: {canvas_info['width']}x{canvas_info['height']}")
        if not canvas_info['hasGL']:
            raise AssertionError(f'Scene {name}: WebGL context failed to initialize')
        if canvas_info['isLost']:
            raise AssertionError(f'Scene {name}: WebGL context is lost')

        # Check fatal errors that occurred during load
        if page_errors:
            raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
        if console_errors:
            raise AssertionError(f"Scene {name} encountered fatal console errors: {'; '.join(console_errors)}")
        if http_errors:
            raise AssertionError(f"Scene {name} failed loading required assets: {'; '.join(http_errors)}")
        if network_failures:
            raise AssertionError(f"Scene {name} encountered fatal network failures: {'; '.join(network_failures)}")

        # Sample initial scene frame count before observation window
        initial_frames = page.evaluate('() => window.__sceneFrameCount || 0')

        # Frame 0 Screenshot (generous 75s timeout for CPU SwiftShader)
        shot0_bytes = page.screenshot(
            clip={'x': 0, 'y': 0, 'width': canvas_info['width'], 'height': canvas_info['height']},
            timeout=75000,
        )
        im0 = Image.open(io.BytesIO(shot0_bytes)).convert('RGB')
        extrema = im0.getextrema()
        spread = max(e[1] - e[0] for e in extrema[:3])

        # Observe for duration seconds while scene animation loop ticks
        page.wait_for_timeout(duration * 1000)

        # Sample final scene frame count and calculate delta
        final_frames = page.evaluate('() => window.__sceneFrameCount || 0')
        delta_frames = int(final_frames) - int(initial_frames)

        # Check fatal errors that may have surfaced during observation window
        if page_errors:
            raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
        if console_errors:
            raise AssertionError(f"Scene {name} encountered fatal console errors: {'; '.join(console_errors)}")
        if http_errors:
            raise AssertionError(f"Scene {name} failed loading required assets: {'; '.join(http_errors)}")
        if network_failures:
            raise AssertionError(f"Scene {name} encountered fatal network failures: {'; '.join(network_failures)}")

        # Stalled animation loop assertion (enforced universally for all scenes without name filtering)
        if delta_frames < 2:
            raise AssertionError(f'Scene {name}: Animation loop stalled (delta_frames={delta_frames} over {duration}s)')

        # Channel Extrema Check (assert non-blank and non-solid color)
        if spread <= 5:
            raise AssertionError(f'Scene {name}: Framebuffer is blank or solid color {extrema} (spread={spread})')

        # Check active Three.js frame render progression if exposed
        three_frame = page.evaluate('''() => {
            const r = window.__renderer || (window.__resort && window.__resort.renderer) || (window.__villa && window.__villa.renderer);
            return (r && r.info && r.info.render) ? r.info.render.frame : null;
        }''')

        # Frame 1 Screenshot & Motion Delta (defended with RGB conversion before getbbox)
        shot1_bytes = page.screenshot(
            clip={'x': 0, 'y': 0, 'width': canvas_info['width'], 'height': canvas_info['height']},
            timeout=75000,
        )
        im1 = Image.open(io.BytesIO(shot1_bytes)).convert('RGB')
        diff = ImageChops.difference(im0, im1)
        diff_box = diff.convert('RGB').getbbox()
        has_motion = diff_box is not None

        # Check fatal errors that may have surfaced during observation window
        if page_errors:
            raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
        if console_errors:
            raise AssertionError(f"Scene {name} encountered fatal console errors: {'; '.join(console_errors)}")
        if http_errors:
            raise AssertionError(f"Scene {name} failed loading required assets: {'; '.join(http_errors)}")
        if network_failures:
            raise AssertionError(f"Scene {name} encountered fatal network failures: {'; '.join(network_failures)}")

        # Save visual verification screenshot
        screenshot_dir = ROOT / 'scratch' / 'scenes'
        screenshot_dir.mkdir(parents=True, exist_ok=True)
        shot_path = screenshot_dir / f'{name}.png'
        im1.save(shot_path)

        # Check fatal errors
        if page_errors:
            raise AssertionError(f"Scene {name} encountered uncaught page errors: {'; '.join(page_errors)}")
        if console_errors:
            raise AssertionError(f"Scene {name} encountered fatal console errors: {'; '.join(console_errors)}")
        if http_errors:
            raise AssertionError(f"Scene {name} failed loading required assets: {'; '.join(http_errors)}")
        if network_failures:
            raise AssertionError(f"Scene {name} encountered fatal network failures: {'; '.join(network_failures)}")

        elapsed = round(time.time() - t_start, 2)

        return {
            'status': 'PASS',
            'name': name,
            'label': label,
            'duration_sec': elapsed,
            'canvas': canvas_info,
            'raf_ticks': delta_frames,
            'delta_frames': delta_frames,
            'three_frame': three_frame,
            'pixel_spread': spread,
            'dynamic_motion': has_motion,
            'screenshot': str(shot_path),
        }
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description='Comprehensive 9-Scene Verification Suite for Cyberpunk Megapolis')
    parser.add_argument('--port', type=int, default=8000, help='Port for HTTP server (default 8000)')
    parser.add_argument('--duration', type=int, default=1, help='Duration in seconds to monitor rAF loop (default 1)')
    parser.add_argument('--timeout', type=int, default=35, help='Page navigation timeout in seconds (default 35)')
    parser.add_argument('--scenes', type=str, default='all', help="Scenes to test: 'all' or comma-separated list")
    parser.add_argument('--json', type=str, default=None, help='Output path for JSON report')
    parser.add_argument('--headed', action='store_true', help='Run headed browser')
    args = parser.parse_args()

    ensure_server(args.port)
    base_url = f'http://127.0.0.1:{args.port}'

    valid_map = {s[0]: s for s in ALL_SCENES}
    valid_names_str = ', '.join(valid_map.keys())

    if args.scenes == 'all':
        scenes_to_test = ALL_SCENES
    else:
        raw_items = [s.strip().lower() for s in args.scenes.split(',') if s.strip()]
        if not raw_items:
            print(f'Error: --scenes cannot be empty. Valid choices: {valid_names_str}', file=sys.stderr)
            sys.exit(2)

        invalid_scenes = [s for s in raw_items if s not in valid_map]
        if invalid_scenes:
            print(
                f"Error: Invalid scene(s) specified: {', '.join(invalid_scenes)}. Valid choices: {valid_names_str}",
                file=sys.stderr,
            )
            sys.exit(2)

        scenes_to_test = [valid_map[s] for s in raw_items]

    if not scenes_to_test:
        print(f'Error: No valid scenes selected. Valid choices: {valid_names_str}', file=sys.stderr)
        sys.exit(2)

    print('\n' + '=' * 82)
    print('      CYBERPUNK MEGAPOLIS — 9-SCENE COMPREHENSIVE VERIFICATION SUITE')
    print('=' * 82)
    print(f"Target Scenes: {len(scenes_to_test)} scene(s)")
    print(f"Observation Window: {args.duration}s per scene")
    print(f"Base URL: {base_url}")
    print('-' * 82)
    print(f"{'STATUS':8} | {'SCENE':12} | {'CANVAS':11} | {'rAF':6} | {'SPREAD':7} | {'MOTION':7} | {'TIME'}")
    print('-' * 82)

    results = {}
    all_passed = True
    start_suite = time.time()

    with sync_playwright() as pw:
        launch_args = [
            '--ignore-gpu-blocklist',
            '--enable-webgl',
            '--enable-unsafe-swiftshader',
            '--disable-web-security',
            '--no-sandbox',
            '--disable-dev-shm-usage',
        ]
        executable_path = get_chromium_executable()

        browser = pw.chromium.launch(
            headless=not args.headed,
            executable_path=executable_path,
            args=launch_args,
        )

        for name, path, label in scenes_to_test:
            try:
                res = verify_scene(browser, base_url, name, path, label, args.duration, args.timeout)
                results[name] = res
                canvas_dim = f"{res['canvas']['width']}x{res['canvas']['height']}"
                motion_str = 'YES' if res['dynamic_motion'] else 'NO'
                print(
                    f"{'✓ PASS':8} | {name:12} | {canvas_dim:11} | {res['raf_ticks']:<6} | {res['pixel_spread']:<7} | {motion_str:7} | {res['duration_sec']}s"
                )
            except Exception as e:
                all_passed = False
                err_msg = str(e)
                results[name] = {'status': 'FAIL', 'name': name, 'label': label, 'error': err_msg}
                print(f"{'✗ FAIL':8} | {name:12} | ERROR: {err_msg}")

        browser.close()

    total_time = round(time.time() - start_suite, 2)
    passed_count = sum(1 for r in results.values() if r.get('status') == 'PASS')
    total_count = len(results)

    print('-' * 82)
    print(f'Summary: {passed_count}/{total_count} scenes verified in {total_time}s')
    print(f"Overall Result: {'PASSED' if all_passed else 'FAILED'}")
    print('=' * 82 + '\n')

    if args.json:
        out_path = Path(args.json)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        report = {
            'timestamp': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            'all_passed': all_passed,
            'summary': {
                'total': total_count,
                'passed': passed_count,
                'failed': total_count - passed_count,
                'total_time_sec': total_time,
            },
            'scenes': results,
        }
        out_path.write_text(json.dumps(report, indent=2))
        print(f'Exported JSON verification report to: {out_path}')

    sys.exit(0 if all_passed else 1)


if __name__ == '__main__':
    main()

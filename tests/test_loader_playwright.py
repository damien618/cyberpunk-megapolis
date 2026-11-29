#!/usr/bin/env python3
"""Automated headless verification suite for Cyberpunk Megapolis Loader Infrastructure.

Tests DRACOLoaderSingleton, KTX2LoaderSingleton, AssetManager, MeshoptDecoder,
and WebGL2 rendering via test_loader.html using Playwright with SwiftShader.
"""

import argparse
import atexit
import json
import mimetypes
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))

# Standard MIME mappings matching serve.py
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


def ensure_server(port: int = 8000):
    """Check if server is active; spawn serve.py background process if needed."""
    try:
        import socket
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.5)
        res = s.connect_ex(('127.0.0.1', port))
        s.close()
        if res == 0:
            return None  # Server already listening
    except Exception:
        # Socket syscalls may be restricted by sandbox; proceed to spawn or route fallback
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
    except Exception as e:
        print(f"[Notice] Unable to spawn background serve.py ({e}); relying on direct route handling.")
        return None


def get_chromium_executable():
    """Locate headless shell binary if present for optimized startup."""
    shell = ROOT / '.venv/pw-browsers/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'
    return str(shell) if shell.exists() else None


def run_loader_verification(port: int = 8000, timeout_sec: int = 35, headless: bool = True, json_out: str = None, url: str = None):
    target_url = url or f'http://127.0.0.1:{port}/test_loader.html'
    print(f'Starting Loader Verification Suite against: {target_url}')

    server_proc = ensure_server(port)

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
            headless=headless,
            executable_path=executable_path,
            args=launch_args,
        )

        page = browser.new_page(viewport={'width': 1280, 'height': 720})

        console_logs = []
        console_errors = []
        page_errors = []

        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: console_errors.append(m.text)
            if m.type == 'error' and not any(b in m.text for b in BENIGN_CONSOLE)
            else console_logs.append(f'[{m.type}] {m.text}'),
        )

        # Attempt navigation; if sandbox prevents socket connect, activate transparent file routing
        try:
            page.goto(target_url, wait_until='domcontentloaded', timeout=5000)
        except Exception as e:
            if 'net::ERR_ACCESS_DENIED' in str(e) or 'net::ERR_CONNECTION_REFUSED' in str(e):
                print(f"[Notice] Socket navigation prevented ({e}); activating direct repository route fallback.")
                attach_local_route_handler(page, ROOT)
                page.goto(target_url, wait_until='domcontentloaded', timeout=timeout_sec * 1000)
            else:
                print(f'FATAL: Failed to navigate to {target_url}: {e}', file=sys.stderr)
                browser.close()
                return False

        print('Awaiting completion of __LOADER_TEST_RESULTS__...')
        try:
            page.wait_for_function(
                '() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true',
                timeout=timeout_sec * 1000,
            )
            # Allow pending event loop callbacks / delayed page errors to surface
            page.wait_for_timeout(200)
        except Exception as e:
            print(f'TIMEOUT: Test matrix did not finish within {timeout_sec}s: {e}', file=sys.stderr)
            if page_errors:
                print('Page Errors:\n' + '\n'.join(page_errors), file=sys.stderr)
            if console_errors:
                print('Console Errors:\n' + '\n'.join(console_errors), file=sys.stderr)
            browser.close()
            return False

        results = page.evaluate('() => window.__LOADER_TEST_RESULTS__')

        print('\n' + '=' * 78)
        print('          CYBERPUNK MEGAPOLIS — LOADER TEST MATRIX RESULTS')
        print('=' * 78)
        print(f"Three.js Revision:   r{results.get('threeRevision')}")
        print(f"WebGL 2 Context:     {results.get('webgl2')}")
        print(f"GPU Renderer:        {results.get('gpu', {}).get('renderer')}")
        print(f"Compressed Formats:  {', '.join(results.get('gpu', {}).get('compressedFormats', []))}")
        print('-' * 78)
        print(f"{'STATUS':8} | {'TEST NAME':42} | {'DURATION':8} | {'DETAILS'}")
        print('-' * 78)

        for item in results.get('results', []):
            mark = '✓ PASS' if item.get('passed') else '✗ FAIL'
            duration = f"{item.get('durationMs', 0)}ms"
            details = item.get('details', '')
            if len(details) > 38:
                details = details[:35] + '...'
            print(f"{mark:8} | {item.get('name'):42} | {duration:8} | {details}")

        summary = results.get('summary', {})
        total_tests = summary.get('total', 0)
        passed_tests = summary.get('passed', 0)
        failed_tests = summary.get('failed', 0)
        duration_ms = summary.get('durationMs', 0)

        print('-' * 78)
        print(f"Summary: {passed_tests}/{total_tests} passed ({failed_tests} failed) in {duration_ms}ms")
        print(f"Overall Status: {'PASSED' if results.get('passed') else 'FAILED'}")
        print('=' * 78 + '\n')

        # Save visual proof screenshot
        screenshot_dir = ROOT / 'scratch'
        screenshot_dir.mkdir(parents=True, exist_ok=True)
        screenshot_path = screenshot_dir / 'test_loader_verified.png'
        try:
            page.screenshot(path=str(screenshot_path))
            print(f'Saved visual verification screenshot to: {screenshot_path}')
        except Exception as e:
            print(f'Warning: Screenshot capture failed: {e}')

        if json_out:
            out_path = Path(json_out)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(json.dumps(results, indent=2))
            print(f'Exported JSON test results to: {out_path}')

        browser.close()

        if page_errors:
            print(f"FAIL: Uncaught page errors encountered ({len(page_errors)}):", file=sys.stderr)
            for err in page_errors:
                print(f'  - {err}', file=sys.stderr)
            return False

        if console_errors:
            print(f"FAIL: Fatal console errors encountered ({len(console_errors)}):", file=sys.stderr)
            for err in console_errors:
                print(f'  - {err}', file=sys.stderr)
            return False

        if not results.get('passed'):
            print('FAIL: One or more loader tests failed.', file=sys.stderr)
            return False

        test_items = results.get('results', [])
        min_expected = 6 if (url is None or 'test_loader.html' in url) else 1
        if len(test_items) < min_expected or len(test_items) == 0:
            print(f'FAIL: One or more loader tests failed: Expected at least {min_expected} tests, found {len(test_items)}.', file=sys.stderr)
            return False

        failed_items = [item for item in test_items if not item.get('passed')]
        if failed_items:
            print(f'FAIL: One or more loader tests failed ({len(failed_items)} item(s) marked passed=False):', file=sys.stderr)
            for item in failed_items:
                print(f"  - {item.get('name')}: {item.get('details')}", file=sys.stderr)
            return False

        summary_failed = results.get('summary', {}).get('failed', 0)
        if summary_failed != 0:
            print(f'FAIL: One or more loader tests failed: summary reports {summary_failed} failed tests.', file=sys.stderr)
            return False

        return True


def main():
    parser = argparse.ArgumentParser(description='Automated Playwright runner for test_loader.html')
    parser.add_argument('pos_port', nargs='?', type=int, default=None, metavar='PORT', help='Target HTTP server port (positional)')
    parser.add_argument('--port', type=int, default=None, help='Target HTTP server port')
    parser.add_argument('--timeout', type=int, default=35, help='Timeout in seconds (default 35)')
    parser.add_argument('--json-out', type=str, default=None, help='Output path for JSON results')
    parser.add_argument('--url', type=str, default=None, help='Direct URL override')
    parser.add_argument('--headed', action='store_true', help='Run headed browser')
    args = parser.parse_args()

    port = args.port if args.port is not None else (args.pos_port if args.pos_port is not None else 8000)

    success = run_loader_verification(
        port=port,
        timeout_sec=args.timeout,
        headless=not args.headed,
        json_out=args.json_out,
        url=args.url,
    )
    sys.exit(0 if success else 1)


if __name__ == '__main__':
    main()

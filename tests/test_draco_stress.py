#!/usr/bin/env python3
"""Challenger 1: Concurrency & Draco Stress Automated Test Runner.

Executes tests/test_draco_stress.html via Playwright with WebGL and SwiftShader.
Empirically tests DRACOLoaderSingleton identity, worker limit clamping,
multi-threaded Draco decompression under load (10x, 20x concurrent glb/Car.glb),
corrupt/404 error handling, worker pool recovery, and chaos storm.
"""

import argparse
import json
import os
import sys
import time
import urllib.parse
from pathlib import Path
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

# In adversarial testing, 404s for bogus assets are EXPECTED and tested intentionally
BENIGN_CONSOLE = [
    'AudioContext was not allowed to start',
    'audio start refused',
    'GL Driver Message',
    'KHR_parallel_shader_compile extension not supported',
    'WebGL: INVALID_OPERATION: readPixels',
    'non_existent_asset_404',
    'bogus_chaos_',
    'Failed to load resource: the server responded with a status of 404',
    'THREE.GLTFLoader: Couldn\'t load texture',
    'THREE.DRACOLoader: Unexpected geometry type',
    'THREE.DRACOLoader: Unable to decode',
]


def attach_local_route_handler(page, root_dir: Path):
    """Intercept all network requests and serve repository files directly."""
    def handle_route(route):
        parsed = urllib.parse.urlparse(route.request.url)
        rel_path = parsed.path.lstrip('/')
        if not rel_path:
            rel_path = 'tests/test_draco_stress.html'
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


def run_challenger_stress(timeout_sec: int = 60, json_out: str = None):
    print("==============================================================================")
    print("      CHALLENGER 1: CONCURRENCY & DRACO STRESS EMPIRICAL HARNESS             ")
    print("==============================================================================")

    target_url = "http://127.0.0.1:8000/tests/test_draco_stress.html"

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
            headless=True,
            executable_path=executable_path,
            args=launch_args,
        )

        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        attach_local_route_handler(page, ROOT)

        page_errors = []
        fatal_console_errors = []

        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: fatal_console_errors.append(m.text)
            if m.type == 'error' and not any(b in m.text for b in BENIGN_CONSOLE)
            else None,
        )

        print(f"Navigating to {target_url} (with internal file route handler)...")
        page.goto(target_url, wait_until='domcontentloaded', timeout=15000)

        print("Awaiting completion of __CHALLENGER_RESULTS__...")
        t0 = time.time()
        try:
            page.wait_for_function(
                '() => window.__CHALLENGER_RESULTS__ && window.__CHALLENGER_RESULTS__.ready === true',
                timeout=timeout_sec * 1000,
            )
        except Exception as e:
            elapsed = round(time.time() - t0, 2)
            print(f"TIMEOUT: Suite did not complete within {timeout_sec}s (elapsed {elapsed}s): {e}", file=sys.stderr)
            if page_errors:
                print("Page Errors:\n" + "\n".join(page_errors), file=sys.stderr)
            if fatal_console_errors:
                print("Fatal Console Errors:\n" + "\n".join(fatal_console_errors), file=sys.stderr)
            browser.close()
            return False

        results = page.evaluate('() => window.__CHALLENGER_RESULTS__')
        browser.close()

        print("\n" + "=" * 80)
        print("          EMPIRICAL CHALLENGE RESULTS SUMMARY")
        print("=" * 80)
        summary = results.get('suiteSummary', {})
        total = summary.get('total', 0)
        passed = summary.get('passed', 0)
        failed = summary.get('failed', 0)

        print(f"{'STATUS':8} | {'ID':10} | {'DURATION':8} | {'TEST DESCRIPTION'}")
        print("-" * 80)
        for t in results.get('tests', []):
            mark = "✓ PASS" if t.get('passed') else "✗ FAIL"
            tid = t.get('id', '')
            dur = f"{t.get('durationMs', 0)}ms"
            desc = t.get('name', '')
            print(f"{mark:8} | {tid:10} | {dur:8} | {desc}")
            if not t.get('passed'):
                print(f"       ERROR: {t.get('error')}")
            else:
                print(f"       DETAIL: {t.get('details')}")

        print("-" * 80)
        print(f"Metrics Captured: {json.dumps(results.get('metrics', {}), indent=2)}")
        print("-" * 80)
        print(f"Total: {passed}/{total} Passed, {failed} Failed.")
        print(f"Overall Verdict: {'APPROVE (ALL CHALLENGES PASSED)' if results.get('passed') else 'CHALLENGE_FAILED'}")
        print("=" * 80 + "\n")

        if json_out:
            out_p = Path(json_out)
            out_p.parent.mkdir(parents=True, exist_ok=True)
            out_p.write_text(json.dumps(results, indent=2))
            print(f"Exported JSON results to {out_p}")

        if page_errors:
            print("Page Errors encountered:", file=sys.stderr)
            for pe in page_errors:
                print(f"  - {pe}", file=sys.stderr)
            return False

        if fatal_console_errors:
            print("Fatal Console Errors encountered:", file=sys.stderr)
            for ce in fatal_console_errors:
                print(f"  - {ce}", file=sys.stderr)
            return False

        return results.get('passed', False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--timeout', type=int, default=60)
    parser.add_argument('--json-out', type=str, default=None)
    args = parser.parse_args()

    success = run_challenger_stress(timeout_sec=args.timeout, json_out=args.json_out)
    sys.exit(0 if success else 1)


if __name__ == '__main__':
    main()

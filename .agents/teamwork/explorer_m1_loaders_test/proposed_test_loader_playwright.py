#!/usr/bin/env python3
"""Automated headless verification suite for Milestone 1 Loader Infrastructure.

Tests DRACOLoaderSingleton, KTX2LoaderSingleton, AssetManager, MeshoptDecoder,
and WebGL2 rendering via test_loader.html using Playwright with SwiftShader.
"""

import json
import os
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# Use existing pre-downloaded chromium from repo virtualenv
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.venv/pw-browsers'))


def run_loader_verification(port=8000, timeout_sec=45):
    target_url = f'http://127.0.0.1:{port}/test_loader.html'
    print(f'Starting headless verification at: {target_url}')

    with sync_playwright() as pw:
        # Launch Chromium using SwiftShader software rasterizer for reliable headless WebGL2
        browser = pw.chromium.launch(
            headless=True,
            args=[
                '--enable-unsafe-swiftshader',
                '--use-angle=swiftshader',
                '--enable-webgl',
                '--ignore-gpu-blocklist',
                '--no-sandbox',
                '--disable-dev-shm-usage',
            ],
        )

        page = browser.new_page(viewport={'width': 1280, 'height': 720})

        console_logs = []
        console_errors = []
        page_errors = []

        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.on(
            'console',
            lambda m: console_errors.append(m.text)
            if m.type == 'error'
            else console_logs.append(f'[{m.type}] {m.text}'),
        )

        print('Loading test page...')
        try:
            page.goto(target_url, wait_until='domcontentloaded', timeout=timeout_sec * 1000)
        except Exception as e:
            print(f'FATAL: Failed to navigate to {target_url}: {e}', file=sys.stderr)
            browser.close()
            return False

        print('Awaiting completion of __LOADER_TEST_RESULTS__...')
        try:
            page.wait_for_function(
                '() => window.__LOADER_TEST_RESULTS__ && window.__LOADER_TEST_RESULTS__.ready === true',
                timeout=timeout_sec * 1000,
            )
        except Exception as e:
            print(f'TIMEOUT: Test matrix did not finish within {timeout_sec}s: {e}', file=sys.stderr)
            if page_errors:
                print('Page Errors:\n' + '\n'.join(page_errors), file=sys.stderr)
            if console_errors:
                print('Console Errors:\n' + '\n'.join(console_errors), file=sys.stderr)
            browser.close()
            return False

        # Retrieve test results payload
        results = page.evaluate('() => window.__LOADER_TEST_RESULTS__')
        print('\n=== LOADER TEST EXECUTION RESULTS ===')
        print(f"Three.js Revision: r{results.get('threeRevision')}")
        print(f"WebGL 2 Context:   {results.get('webgl2')}")
        print(f"GPU Renderer:      {results.get('gpu', {}).get('renderer')}")
        print(f"Compressed Formats:{results.get('gpu', {}).get('compressedFormats')}")
        print('----------------------------------------')

        for item in results.get('results', []):
            mark = '✓ PASS' if item.get('passed') else '✗ FAIL'
            duration = f"{item.get('durationMs', 0)}ms"
            print(f"{mark:8} | {item.get('name'):40} ({duration:5}) | {item.get('details')}")

        summary = results.get('summary', {})
        print('----------------------------------------')
        print(
            f"Summary: {summary.get('passed')}/{summary.get('total')} passed in {summary.get('durationMs')}ms"
        )
        print(f"Overall Status: {'PASSED' if results.get('passed') else 'FAILED'}")
        print('========================================\n')

        # Take visual proof screenshot
        screenshot_dir = ROOT / 'scratch'
        screenshot_dir.mkdir(parents=True, exist_ok=True)
        screenshot_path = screenshot_dir / 'test_loader_verified.png'
        page.screenshot(path=str(screenshot_path))
        print(f'Saved test verification screenshot to: {screenshot_path}')

        browser.close()

        if page_errors:
            print(f"FAIL: Uncaught page errors encountered ({len(page_errors)}):", file=sys.stderr)
            for err in page_errors:
                print(f'  - {err}', file=sys.stderr)
            return False

        if not results.get('passed'):
            print('FAIL: One or more loader tests failed.', file=sys.stderr)
            return False

        return True


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    success = run_loader_verification(port=port)
    sys.exit(0 if success else 1)

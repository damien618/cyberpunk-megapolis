import os
import sys
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path('/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis')
os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(ROOT / '.venv/pw-browsers')

class DevHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def log_message(self, fmt, *args):
        # silence 200s
        status = str(args[1]) if len(args) > 1 else ''
        if not status.startswith('2'):
            sys.stderr.write(f'[HTTP {status}] {fmt % args}\n')

class ThreadingDevServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

server = ThreadingDevServer(('127.0.0.1', 0), partial(DevHandler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
port = server.server_port
print(f"Dev server listening on http://127.0.0.1:{port}")

SCENES = [
    ("city", "/index.html"),
    ("airport", "/index.html?map=airport"),
    ("beach", "/index.html?map=beach"),
    ("cruise", "/index.html?map=cruise"),
    ("jungle", "/index.html?map=jungle"),
    ("la", "/index.html?map=la"),
    ("resort", "/index.html?map=resort"),
    ("shinto", "/index.html?map=shinto"),
    ("zoo", "/index.html?map=zoo")
]

results = {}

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=['--ignore-gpu-blocklist', '--enable-webgl']
    )
    
    for name, url_path in SCENES:
        print(f"\n--- Testing scene: {name} ({url_path}) ---")
        context = browser.new_context(viewport={'width': 960, 'height': 540})
        page = context.new_page()
        
        console_msgs = []
        page_errors = []
        req_failures = []
        http_errors = []
        
        page.on("console", lambda m: console_msgs.append({"type": m.type, "text": m.text}))
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("requestfailed", lambda req: req_failures.append({"url": req.url, "error": req.failure}))
        page.on("response", lambda res: http_errors.append({"url": res.url, "status": res.status}) if res.status >= 400 else None)
        
        full_url = f"http://127.0.0.1:{port}{url_path}"
        try:
            page.goto(full_url, wait_until="domcontentloaded", timeout=30000)
            
            # Wait 3 seconds to let scripts run and assets begin loading
            page.wait_for_timeout(3000)
            
            # Click startBtn if present and enabled
            start_clicked = page.evaluate('''() => {
                const btn = document.getElementById('startBtn');
                if (btn && !btn.disabled) {
                    btn.click();
                    return true;
                }
                if (window.__showMenu) {
                    // For city, trigger showMenu if not yet shown
                    window.__showMenu();
                    return 'showMenu';
                }
                return false;
            }''')
            
            # Wait another 2 seconds
            page.wait_for_timeout(2000)
            
            # Measure canvas and rAF
            render_info = page.evaluate('''() => {
                const canvas = document.querySelector('#app canvas') || document.querySelector('canvas');
                if (!canvas) return { hasCanvas: false };
                
                // Inspect WebGL context
                const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
                let isLost = false;
                if (gl) {
                    isLost = gl.isContextLost ? gl.isContextLost() : false;
                }
                
                return {
                    hasCanvas: true,
                    width: canvas.width,
                    height: canvas.height,
                    hasGL: !!gl,
                    isContextLost: isLost,
                    datasetMode: document.documentElement.dataset.mode,
                    datasetEngine: document.documentElement.dataset.engine
                };
            }''')
            
            # Count rAF ticks over 2 seconds
            raf_ticks = page.evaluate('''() => new Promise(resolve => {
                let ticks = 0;
                let startTime = performance.now();
                function step() {
                    ticks++;
                    if (performance.now() - startTime >= 1000) {
                        resolve(ticks);
                    } else {
                        requestAnimationFrame(step);
                    }
                }
                requestAnimationFrame(step);
            })''')
            
            results[name] = {
                "url": url_path,
                "start_clicked": start_clicked,
                "render_info": render_info,
                "raf_ticks_1s": raf_ticks,
                "console_count": len(console_msgs),
                "console_errors": [m for m in console_msgs if m["type"] in ("error", "warning")],
                "page_errors": page_errors,
                "req_failures": req_failures,
                "http_errors": http_errors,
            }
            print(f"Scene {name}: Canvas={render_info.get('hasCanvas')}, GL={render_info.get('hasGL')}, rAF/s={raf_ticks}, PageErrors={len(page_errors)}, 404s={len(http_errors)}")
            if page_errors:
                print(f"  Page Errors: {page_errors}")
            if http_errors:
                print(f"  HTTP Errors: {http_errors[:5]}")
            if [m for m in console_msgs if m["type"] == "error"]:
                print(f"  Console Errors: {[m['text'] for m in console_msgs if m['type'] == 'error'][:5]}")
                
        except Exception as ex:
            print(f"Scene {name} exception: {ex}")
            results[name] = {"error": str(ex)}
        finally:
            context.close()
            
    browser.close()

import json
out_path = Path('/Users/damienferrion/Documents/AppleDevelopper/Kimi_Agent_Cyberpunk/cyberpunk-megapolis/.agents/teamwork/teamwork_explorer_e2e_r1_3/probe_results.json')
out_path.write_text(json.dumps(results, indent=2))
print(f"\nWrote full probe results to {out_path}")

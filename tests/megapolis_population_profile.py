"""Profile street, junction and roof, then cycle the apartment for ten minutes.

Run against serve.py with installed Playwright and Chrome. Outputs raw samples,
screenshots and reload metrics to the requested directory for A/B comparisons.
"""
import argparse
import json
import math
import statistics
import subprocess
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--main', type=Path, help='Baseline main.js from before the change')
parser.add_argument('--paired',action='store_true',help='Alternate warmed empty and populated views in the same Chrome process')
parser.add_argument('--minutes', type=float, default=10)
parser.add_argument('--url', default='http://127.0.0.1:8001/index.html')
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
poses = {
    'street': ([-21, 2, 7], [-52, 1.5, 1], [-20, 0, 7]),
    'junction': ([15, 3, 6], [36, 1, -7], [16, 0, 6]),
    'roof': ([-11, 157, 75], [34, 75, -10], [-11, 153.134, 75]),
    'suite': ([-54, 5.9, 12], [-60, 5.4, 12], [-55, 4.2, 12]),
}
def percentile(values, p):
    return round(sorted(values)[math.ceil(len(values)*p)-1], 3)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True, args=['--ignore-gpu-blocklist','--enable-webgl'])
    page = browser.new_page(viewport={'width': 1060, 'height': 595}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('Element.prototype.requestPointerLock = () => Promise.resolve()')
    def instrument(route):
        src=(args.main or Path(__file__).resolve().parents[1]/'main.js').read_text()
        # Pre-factory baselines are modules that used to run on import.
        if 'export async function createWorld(' not in src:
            src += '\nexport async function createWorld(){}'
        marker='  frames++;'
        assert marker in src
        src=src.replace(marker,marker+"""
          if(window.__sampleFrames) window.__sampleFrames.push([performance.now(),window.__population?.lastCPU??0]);
        """)
        if args.paired:
            original="if (phase !== 'pause') population?.update"
            assert original in src
            src=src.replace(original,"if (phase !== 'pause' && window.__profileTraffic !== false) population?.update")
            src = src.replace('} // end createWorld', '').replace('export async function createWorld(){}', 'export async function createWorld(){') + """
            const populationRoot=scene.getObjectByName('Megalopolis population');
            const populationParent=populationRoot.parent;
            window.__toggleTraffic=on=>{
              window.__profileTraffic=on;
              if(on) populationParent.add(populationRoot);else populationRoot.removeFromParent();
            };
            """
        route.fulfill(content_type='application/javascript',body=src if not args.paired else src+'\n}')
    page.route('**/main.js?*',instrument)
    cdp = page.context.new_cdp_session(page)
    system = browser.new_browser_cdp_session()
    cdp.send('Performance.enable')
    def ready():
        page.wait_for_function("window.__player && document.getElementById('loader').style.display==='none'", timeout=180000)
        page.wait_for_function("!window.__population || window.__population.ready", timeout=180000)
    def pose(name):
        page.evaluate("""([eye, target, actor]) => {
          __ctrl.rescueTo(__ctrl.pos.clone().fromArray(actor)); __tp(...eye); __lookAt(...target);
        }""", poses[name])
    def memory():
        cdp.send('HeapProfiler.collectGarbage')
        pids = [p['id'] for p in system.send('SystemInfo.getProcessInfo')['processInfo'] if p['type']=='renderer']
        rss = sum(int(subprocess.check_output(['ps','-o','rss=','-p',str(pid)])) for pid in pids)
        return dict(heapMiB=round(cdp.send('Runtime.getHeapUsage')['usedSize']/2**20,2),
                    rendererRSSMiB=round(rss/1024,2), **page.evaluate('({...__renderer.info.memory})'))
    def cpu():
        metrics = cdp.send('Performance.getMetrics')['metrics']
        return next(v['value'] for v in metrics if v['name']=='TaskDuration')
    page.goto(args.url+'?arrival=avenue&pr=1&nofps',wait_until='domcontentloaded')
    ready()
    report = {'runs':{}, 'memory':[], 'errors':errors}
    def save():
        (args.output/'results.json').write_text(json.dumps(report, indent=2))
    for repeat in range(3):
        for name in ('street','junction','roof'):
            pose(name)
            page.wait_for_timeout(3000 if repeat else 6000)
            # Alternate order by passage to distribute warm-up and clock drift.
            variants=([False,True] if repeat%2==0 else [True,False]) if args.paired else [True]
            for active in variants:
                if args.paired:
                    page.evaluate('on=>__toggleTraffic(on)',active)
                    page.wait_for_timeout(2500)
                start = time.monotonic()
                start_cpu = cpu()
                frames=page.evaluate("""() => new Promise(ok=>{
                  window.__sampleFrames=[];
                  setTimeout(()=>{const frames=window.__sampleFrames;window.__sampleFrames=null;ok(frames);},6000);
                })""")
                busy = 100*(cpu()-start_cpu)/(time.monotonic()-start)
                intervals=[b[0]-a[0] for a,b in zip(frames,frames[1:])]
                run=dict(fps=round(1000/statistics.mean(intervals),2),
                         frameP95=percentile(intervals,.95),populationP95=percentile([a[1] for a in frames],.95) if active else 0,
                         mainBusyPct=round(busy,1))
                key=name if active else name+'-empty'
                report['runs'].setdefault(key,[]).append(run)
                print(key,run,flush=True)
                save()
            if args.paired:
                page.evaluate('()=>__toggleTraffic(true)')
            if not repeat:
                page.screenshot(path=str(args.output/(name+'.jpg')),type='jpeg',quality=82)
            save()
    def snapshot(seconds):
        row = dict(seconds=round(seconds), **memory())
        report['memory'].append(row)
        print(row,flush=True)
        save()
    pose('street')
    snapshot(0)
    start = time.monotonic()
    n = 0
    while time.monotonic()-start < args.minutes*60:
        pose(('street','suite','roof')[n%3])
        page.wait_for_timeout(6500)
        n += 1
        if n%9==0: snapshot(time.monotonic()-start)
    pose('street')
    page.wait_for_timeout(1000)
    snapshot(time.monotonic()-start)
    page.goto('about:blank')
    page.goto(args.url+'?arrival=avenue&pr=1&nofps',wait_until='domcontentloaded')
    ready()
    pose('street')
    page.wait_for_timeout(5000)
    report['reloaded'] = memory()
    save()
    print('Reload', report['reloaded'], errors, flush=True)
    assert not errors, errors
    browser.close()

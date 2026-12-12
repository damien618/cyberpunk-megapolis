// Start the game on port 8001 and run node tests/zooShops.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 910 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.resolve(); });
    await page.goto('http://127.0.0.1:8001/index.html?map=zoo&arrival=la&laNight=0', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__zoo);
    if (await page.locator('#startBtn').isVisible()) await page.click('#startBtn');
    await page.waitForTimeout(1700);
    for (const [shop, x, z, yaw] of [
      ['kiosk', 1.5, -59.08, 0], ['gifts', 13.5, -48.95, -.22], ['cafe', -12, -50.45, 0],
    ]) {
      await page.evaluate(([x, z, yaw]) => {
        const { ctrl, input, rig } = window.__zoo;
        ctrl.rescueTo(ctrl.pos.clone().set(x, .57, z));
        input.yaw = yaw;
        input.pitch = -.21;
        rig.initialized = false;
      }, [x, z, yaw]);
      await page.waitForTimeout(1200);
      const stats = await page.evaluate(async base => {
        const { camera, input, renderer } = window.__zoo;
        const last = camera.position.clone(), rotation = camera.quaternion.clone();
        let step = 0, turn = 0;
        const start = performance.now();
        for (let i = 0; i < 180; i++) {
          input.yaw = base + Math.sin(i * .035) * 1.25;
          await new Promise(requestAnimationFrame);
          step = Math.max(step, last.distanceTo(camera.position));
          turn = Math.max(turn, rotation.angleTo(camera.quaternion));
          last.copy(camera.position);
          rotation.copy(camera.quaternion);
        }
        return { step, turn, ratio: renderer.getPixelRatio(), fps: 180000 / (performance.now() - start) };
      }, yaw);
      console.log(shop, stats);
      assert.ok(stats.step < .35 && stats.turn < .06, shop + ' camera discontinuity');
      assert.ok(stats.ratio >= 1.25, shop + ' resolution dropped');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });


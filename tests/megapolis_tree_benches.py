"""Run against python3 serve.py 8001 with Playwright and Chrome."""
import math
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--ignore-gpu-blocklist', '--enable-webgl'])
    page = browser.new_page(viewport={'width': 651, 'height': 825})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('Element.prototype.requestPointerLock = () => Promise.resolve()')
    page.goto('http://127.0.0.1:8001/index.html?arrival=tree&pr=1', wait_until='domcontentloaded')
    page.wait_for_function('window.__player && __ctrl.mode === "ground"', timeout=120000)
    prompt = page.locator('#furniturePrompt')
    assert not prompt.is_visible()
    for i, (sit, stand) in enumerate([('e', 'e'), ('Enter', 'Enter'), ('click', 'click'), ('e', 'w')]):
        angle = (i + .5) * math.pi / 2
        sx, sz = math.sin(angle), math.cos(angle)
        x, z = -39.8 + 3.55*sx, 9.55 + 3.55*sz
        page.evaluate('''([x,z]) => {
          __ctrl.rescueTo(__ctrl.pos.clone().set(x,0,z));
          __rig.resetFraming();
        }''', [x,z])
        page.wait_for_function("""() => __ctrl.mode === 'ground' &&
          document.querySelector('#furniturePrompt.show')?.textContent.includes('S’asseoir')""", timeout=6000)
        origin = page.evaluate('() => __ctrl.pos.toArray()')
        if sit == 'click':
            prompt.click()
        else:
            page.keyboard.press(sit)
        page.wait_for_function("""() => __ctrl.mode === 'sit' &&
          document.querySelector('#furniturePrompt.show')?.textContent.includes('Se relever')""", timeout=6000)
        if os.getenv('MEGAPOLIS_SHOTS'):
            path = Path(os.environ['MEGAPOLIS_SHOTS']) / f'bench-{i}.jpg'
            path.parent.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(path), quality=92)
        state = page.evaluate('''() => {
          const pack = __player.backpackProp;
          const box = pack.geometry.boundingBox.clone().applyMatrix4(pack.matrix);
          return {
            pos:__ctrl.pos.toArray(), yaw:__player.yaw, speed:__ctrl.vel.length(),
            camera:__camera.position.distanceTo(__ctrl.pos),
            pack:pack.visible && Math.abs(box.min.y)<.01 && box.min.z>-.33 && box.max.z<.17
          };
        }''')
        print(i, state, flush=True)
        px, py, pz = state['pos']
        assert abs(py-.4875) < .001 and abs(math.hypot(px+39.8,pz-9.55)-2.76) < .001
        assert abs(math.cos(state['yaw']-angle)-1) < .001
        assert state['speed'] == 0 and state['camera'] > 1.65 and state['pack']
        if stand == 'click':
            prompt.click()
        else:
            page.keyboard.press(stand)
        page.wait_for_function("() => __ctrl.mode === 'ground' && !__player.backpackProp.visible", timeout=6000)
        if stand != 'w':
            assert math.dist(origin,page.evaluate('() => __ctrl.pos.toArray()')) < .03
    browser.close()
    assert not errors, errors

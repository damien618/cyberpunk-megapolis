"""Check Megalopolis roof support, web anchors and distance-based decoration.

Start python3 serve.py 8001, then run python3 tests/megapolis_roofs.py.
Set PLAYWRIGHT_CHANNEL=chrome to use installed Chrome.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = os.environ.get('MEGAPOLIS_URL', 'http://127.0.0.1:8001/index.html')

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.environ.get('PLAYWRIGHT_CHANNEL'), headless=True,
                                 args=['--ignore-gpu-blocklist', '--enable-webgl'])
    page = browser.new_page(viewport={'width': 1060, 'height': 595})
    page_errors = []
    page.on('pageerror', lambda error: page_errors.append(str(error)))
    page.add_init_script('Element.prototype.requestPointerLock = () => Promise.resolve();')

    def instrument(route):
        source = (root / 'main.js').read_text().replace('  animate();', '  /* Manual controller steps for roof QA. */')
        source = source.replace('} // end createWorld', '') + """
window.__roofTest = { THREE, heroSkyscrapers, ctrl, camera, collisionWorld,
  castRay, groundRayHit, updateBuildingDetailVisibility, buildingDetails };
"""
        route.fulfill(content_type='application/javascript', body=source+'\n}')

    page.route('**/main.js?*', instrument)
    page.goto(f'{url}?pr=1&nofps', wait_until='domcontentloaded')
    page.wait_for_function('!!window.__roofTest', timeout=150000)
    page.evaluate("window.__startGame('girl')")
    report = page.evaluate("""() => {
      const qa = window.__roofTest, T = qa.THREE, ctrl = qa.ctrl;
      const v = (x, y, z) => new T.Vector3(x, y, z);
      const down = v(0, -1, 0), zero = v(0, 0, 0);
      const results = [];
      const check = (name, passed, detail) => results.push({name, passed: !!passed, detail});
      const update = (dt, dir = zero, key) => {
        ctrl.update(dt, {
          pressed: code => code === key,
          down: code => code === key,
          moveVector: move => move.set(0, 0, 0),
        }, Math.atan2(-dir.x, -dir.z), dir);
      };
      const towers = [...qa.heroSkyscrapers].sort((a, b) => a.dist - b.dist).slice(0, 5);
      const directions = [[1, 0], [0, -1], [-1, 0], [0, 1]];
      const isTower = hit => hit?.object.userData.prefab === '__skyscrapers_recomposed';
      const isAt = (value, target) => Math.abs(value - target) < .035;

      let clearRoof;
      for (const [index, tower] of towers.entries()) {
        const {x, z} = tower.bounds.center;
        const top = tower.bounds.max.y;
        const name = tower.prefab + ' #' + index;
        const candidates = [[2, 1], [4, -4], [-4, 4], [-3, -1], [0, 0]];
        const roof = candidates
          .map(([dx, dz]) => qa.groundRayHit(x+dx, z+dz, top+11, 12))
          .find(hit => isTower(hit) && isAt(hit.point.y, top));
        check(name+' exposes its structural roof', roof, {x, z, top});
        if (!roof) continue;
        clearRoof ??= roof.point.clone();
        for (const [speed, dt] of [[15, 1/60], [65, 1/20]]) {
          ctrl.diveFrom(roof.point.clone().add(v(0, 9, 0)), v(0, -speed, 0));
          for (let frame = 0; frame < 60 && ctrl.mode !== 'ground'; frame++) update(dt);
          check(name+' lands from '+speed+' m/s', ctrl.mode === 'ground' && ctrl.hasSupport() && isAt(ctrl.pos.y, top),
                {mode: ctrl.mode, position: ctrl.pos.toArray(), expected: top});
        }

        // Real controller inputs from unobstructed approaches to the crown.
        let swing, zip, zipLanding;
        for (const [dx, dz] of directions) {
          if (!swing) {
            ctrl.diveFrom(v(x+dx*39, top-23, z+dz*39), zero);
            const aim = v(x, top-2, z).sub(ctrl.pos).normalize();
            for (let frame = 0; frame < 20 && !ctrl.webOn; frame++) update(1/60, aim, 'Space');
            if (ctrl.mode === 'swing' && ctrl.webOn && ctrl.anchor.y >= top-12 && ctrl.anchor.y <= top+.05 &&
                Math.hypot(ctrl.anchor.x-x, ctrl.anchor.z-z) <= 32) swing = ctrl.anchor.toArray();
          }
          if (!zipLanding) {
            // Search the midpoint of the real roof edge rather than a screen pixel.
            const edge = [4, 8, 12, 16, 20].reverse()
              .map(offset => qa.groundRayHit(x+dx*offset, z+dz*offset, top+1, 2))
              .find(hit => isTower(hit) && isAt(hit.point.y, top));
            if (!edge) continue;
            ctrl.diveFrom(v(x+dx*32, top+2.6, z+dz*32), zero);
            const aim = edge.point.clone().sub(ctrl.pos).add(v(0, -.8, 0)).normalize();
            update(1/60, aim, 'KeyE');
            if (ctrl.mode === 'zip' && ctrl.webOn && isAt(ctrl.zipTarget.y, top+.5) &&
                Math.hypot(ctrl.zipTarget.x-x, ctrl.zipTarget.z-z) <= 32) {
              zip = ctrl.zipTarget.toArray();
              for (let frame = 0; frame < 110 && ctrl.mode !== 'ground'; frame++) update(1/60);
              if (ctrl.mode === 'ground' && ctrl.hasSupport() && isAt(ctrl.pos.y, top))
                zipLanding = ctrl.pos.toArray();
            }
          }
        }
        check(name+' has a Space attachment on the upper façade', swing, swing);
        check(name+' has an E zip onto the structural roof', zip, zip);
        check(name+' completes an E zip with a roof landing', zipLanding, zipLanding);
      }

      // Put a render-only prop directly above a verified roof. Ground support
      // and the web ray must still snap to the roof below it.
      if (clearRoof) {
        const prop = new T.InstancedMesh(new T.BoxGeometry(1, .2, 1), new T.MeshBasicMaterial(), 1);
        prop.userData.skipCollide = true;
        prop.setMatrixAt(0, new T.Matrix4().makeTranslation(clearRoof.x, clearRoof.y+1, clearRoof.z));
        qa.collisionWorld.add(prop);
        prop.updateMatrixWorld(true);
        const origin = clearRoof.clone().add(v(0, 2, 0));
        check('support and web rays ignore a visual detail above the roof',
          isAt(qa.groundRayHit(origin.x, origin.z, origin.y, 3)?.point.y, clearRoof.y)
            && isAt(qa.castRay(origin, down, 3)?.point.y, clearRoof.y), clearRoof.toArray());
        qa.collisionWorld.remove(prop);
        prop.dispose(); prop.geometry.dispose(); prop.material.dispose();
      }

      const detail = qa.buildingDetails[0];
      check('distance-limited details stay out of shadow passes',
        qa.buildingDetails.length > 0 && qa.buildingDetails.every(item => !item.mesh.castShadow),
        qa.buildingDetails.length);
      if (detail) {
        qa.camera.position.copy(detail.position).add(v(0, 300, 0));
        qa.updateBuildingDetailVisibility();
        const hidden = !detail.mesh.getVisibleAt(detail.id);
        qa.camera.position.copy(detail.position);
        qa.updateBuildingDetailVisibility();
        check('small details return when the camera approaches',
          hidden && detail.mesh.getVisibleAt(detail.id), {hidden});
      }
      return results;
    }""")
    browser.close()

failures = [result for result in report if not result['passed']]
for result in failures:
    print(f"FAIL {result['name']}: {result.get('detail')}")
print(f'{len(report) - len(failures)}/{len(report)} checks passed')
assert not page_errors, page_errors
assert not failures, failures

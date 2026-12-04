// Start python3 serve.py 8001, then run node tests/megapolis_metro.cjs
// with Playwright installed. METRO_SHOTS enables optional screenshot output.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function roundTrip() {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    args: ['--ignore-gpu-blocklist', '--enable-webgl'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      let pointerLock = null;
      const setLock = element => {
        pointerLock = element;
        queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
      };
      Object.defineProperty(document, 'pointerLockElement', { get: () => pointerLock });
      Element.prototype.requestPointerLock = function () { setLock(this); return Promise.resolve(); };
      document.exitPointerLock = () => setLock(null);
    });
    await page.route('**/main.js?*', route => {
      const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8')
        .replace('  animate();', '  /* Test advances the clock. */');
      return route.fulfill({ contentType: 'text/javascript', body: source + `
        import {DECK as metroDeck} from './metroStation.js';
        window.trip = {
          start() {
            window.__startGame('girl');

          },
          aim(yaw, pitch = -.1) {
            input.yaw = yaw;
            input.pitch = pitch;
            rig.resetFraming();
          },
          state() {
            return {x: ctrl.pos.x, y: ctrl.pos.y, z: ctrl.pos.z, active: metroService.inside,
              riding: metroService.riding, streetVisible: world.visible, label: metroService.action()?.label || ''};
          },
          advance(until, limit = 1000) {
            for (let i=0; i<limit; i++) {
              const dt = .05;
              updatePlayerControls(dt);
              chosen.update({dt, mode:ctrl.mode, pos:ctrl.pos, vel:ctrl.vel});
              rig.update(dt, input, ctrl);
              input.endFrame();
              if (until(this.state())) return this.state();
            }
            throw new Error('Could not reach ' + until + ' from ' + JSON.stringify(this.state()));
          },
          trackPositions() {
            return ['M2 · Navette','M2 · Express'].map(name => scene.getObjectByName(name).position.x);
          },
          actorLayers() {
            const cityActors = scene.getObjectByName('Megalopolis population');
            const metro = scene.getObjectByName('M2 · Néon-Centre — Avenue Ouest');
            const visible = new Set();
            scene.traverseVisible(object => visible.add(object));
            let passengers = 0;
            metro?.traverse(object => {
              if (object.isSkinnedMesh && visible.has(object)) passengers++;
            });
            return {city: cityActors ? visible.has(cityActors) : null, passengers};
          },
          roofElevation(x) {
            const metro = scene.getObjectByName('M2 · Néon-Centre — Avenue Ouest');
            const ray = new THREE.Raycaster(new THREE.Vector3(x+11.4,metroDeck+3.4,-.58),
              new THREE.Vector3(0,1,0),0,3);
            return ray.intersectObject(metro)[0]?.point.y;
          },
          stationSurfaceLayers(x) {
            const metro = scene.getObjectByName('M2 · Néon-Centre — Avenue Ouest');
            const down = new THREE.Vector3(0, -1, 0);
            const towardsTracks = new THREE.Vector3(0, 0, -1);
            const floor = [1.86, 2.105, 2.48, 4.12, -6.79, -7.17, -8.13].map(z => {
              const ray = new THREE.Raycaster(new THREE.Vector3(x + 12.19, metroDeck+.22, z), down, 0, .3);
              return ray.intersectObject(metro).filter(hit => Math.abs(hit.point.y - metroDeck) < .024).length;
            });
            const boardRay = new THREE.Raycaster(new THREE.Vector3(x + .47, metroDeck+3.44, 8), towardsTracks, 0, 4);
            const hits = boardRay.intersectObject(metro);
            const panel = hits.filter(hit => hit.distance - hits[0].distance < .007).length;
            return {floor, panel, displayVisible: hits[0]?.object.material.isMeshBasicMaterial === true};
          },
          centerMouthHits() {
            scene.updateMatrixWorld(true);
            const down = new THREE.Vector3(0,-1,0);
            const stairs = scene.getObjectByName('Escalier de rue · Néon-Centre');
            const metro = scene.getObjectByName('M2 · Néon-Centre — Avenue Ouest');
            return [11.7,12.7,13.7,14.7,15.7,16.7].map(z => {
              const ray = new THREE.Raycaster(new THREE.Vector3(-2.49,1,z),down,0,6);
              const [first] = ray.intersectObjects([world,collisionWorld,stairs,metro]);
              return {z,y:first?.point.y,atTread:first?.object.parent === stairs};
            });
          },
          westMouthIsOpen() {
            const down = new THREE.Vector3(0,-1,0);
            const pitches = [-74.3,-75.3,-76.3,-77.3,-78.3,-79.3].every(x => {
              const ray = new THREE.Raycaster(new THREE.Vector3(x,1,3.407),down,0,5);
              const [first] = ray.intersectObject(scene);
              return first?.object.parent?.name === 'Escalier de rue · Avenue Ouest' && first.point.y < -.17;
            });
            const covered = new THREE.Raycaster(new THREE.Vector3(-80.3,-1,3.407),down,0,4);
            const [first] = covered.intersectObject(scene);
            return pitches && first?.object.parent?.name === 'Escalier de rue · Avenue Ouest' && first.point.y < -2.8;
          },
          draw() {
            population?.update(.016, ctrl.pos, camera, metroService.inside);
            postProcessing.render(.016);
          },
        };` });
    });
    const url = new URL(process.env.MEGAPOLIS_URL || 'http://127.0.0.1:8001/index.html?pr=.8&nofps');
    url.searchParams.set('arrival','metro');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.trip, null, { timeout: 200_000 });
    await page.evaluate(() => trip.start());

    async function step(run, key) {
      if (key) await page.keyboard.down(key);
      try {
        return await page.evaluate(run);
      } finally {
        if (key) await page.keyboard.up(key);
      }
    }
    async function use(label) {
      const before = await page.evaluate(() => trip.state());
      assert.ok(before.label.includes(label), label + ' at ' + JSON.stringify(before));
      await page.keyboard.press('e');
      return step(() => trip.advance(() => true));
    }
    const aim = yaw => page.evaluate(yaw => trip.aim(yaw), yaw);
    async function shot(name) {
      if (!process.env.METRO_SHOTS) return;
      fs.mkdirSync(process.env.METRO_SHOTS, { recursive: true });
      await page.evaluate(() => trip.draw());
      await page.screenshot({ path: path.join(process.env.METRO_SHOTS, name + '.jpg'), quality: 87 });
    }

    async function checkDeparture(expectedDirection) {
      const samples = await page.evaluate(() => {
        const before = trip.trackPositions();
        const moving = [];
        trip.advance(() => {
          const positions = trip.trackPositions();
          if (Math.abs(positions[0] - before[0]) > .15) moving.push(positions);
          return moving.length === 30;
        });
        return moving;
      });
      assert.ok(Math.abs(samples[0][0] - samples[0][1]) < 30, 'Express passes the departure platform');
      for (let i=1; i<samples.length; i++) {
        const shuttle = samples[i][0] - samples[i-1][0];
        const express = samples[i][1] - samples[i-1][1];
        assert.equal(Math.sign(shuttle), expectedDirection);
        assert.equal(Math.sign(express), -expectedDirection);
      }
    }

    async function checkStationSurfaces(x) {
      const { floor, panel, displayVisible } = await page.evaluate(x => trip.stationSurfaceLayers(x), x);
      assert.ok(floor.every(layers => layers === 1), 'Tiles, coping and tactile band each render once');
      assert.equal(panel, 1, 'Display face and housing are separated');
      assert.ok(displayVisible, 'Display face is in front of its housing');
      const crown = await page.evaluate(x => trip.roofElevation(x), x);
      assert.ok(crown > -1 && crown < -.5, 'The platform vault crown is below the roadway');
    }

    async function checkActors(onStreet) {
      const {city, passengers} = await page.evaluate(() => trip.actorLayers());
      if (city === null) return;
      assert.equal(city, onStreet, 'Surface traffic follows street visibility');
      assert.equal(passengers > 0, !onStreet, 'Metro passengers belong to the station and train');
    }

    await walkTo('z',8.48,1);
    await shot('entree-centre');
    await use('Composter le billet · Néon-Centre');
    const centerSteps = await walkTo('z',13.7,1);
    assert.ok(centerSteps.active && centerSteps.y < -1 && centerSteps.y > -4.6);
    await shot('escalier');
    const centerLanding = await walkTo('z',18.95,1);
    assert.ok(centerLanding.active && centerLanding.y > -5 && centerLanding.y < -4.6,
      'One flight leads from the Néon-Centre turnstiles to platform level');
    await walkTo('x',.12,1);
    const centerPlatform = await walkTo('z',4.1,-1);
    assert.ok(Math.abs(centerPlatform.y-centerLanding.y)<.06, 'The return corridor stays at platform level');
    await checkStationSurfaces(-2.5);
    await checkActors(false);
    await aim(-2.2);
    await step(() => trip.advance(() => true));
    await shot('commerces');
    await aim(0);
    await step(() => trip.advance(s => s.x < -25.3), 'KeyA');
    await step(() => trip.advance(s => s.label.includes('Monter')));
    await shot('quai');
    const endCar = await use('Monter');
    assert.ok(endCar.riding && endCar.x < -22, 'Player boards in the end car');
    await checkDeparture(-1);
    await step(() => trip.advance(s => s.x < -23 && s.x > -60));
    await checkActors(false);
    await shot('rame');
    await step(() => trip.advance(() => Math.abs(trip.trackPositions()[0]+72)<.2));
    await page.keyboard.press('e');
    const queued = await step(() => trip.advance(() => true));
    assert.ok(queued.riding, 'The rider waits for the doors after requesting an early exit');
    assert.equal(await page.locator('#msg').textContent(), 'Descente demandée · Avenue Ouest');
    const westArrival = await step(() => trip.advance(s => !s.riding, 44));
    assert.ok(!westArrival.riding && westArrival.x < -70 && westArrival.z > 3,
      'An early press of E lets the player off at Avenue Ouest once the doors open');
    await checkStationSurfaces(-72);
    await checkActors(false);
    await page.evaluate(() => trip.aim(0,.29));
    await step(() => trip.advance(() => true));
    await shot('voute-avenue');
    assert.ok(await page.evaluate(() => trip.westMouthIsOpen()), 'Street paving stops at the actual stairwell');
    async function walkTo(axis, target, toward, walkLimit = 350) {
      await aim(axis === 'x' ? toward * -Math.PI/2 : toward === 1 ? Math.PI : 0);
      const initial = await page.evaluate(() => trip.state());
      await page.keyboard.down('KeyW');
      try {
        return await page.evaluate(({axis,target,toward,walkLimit,initial})=>{
          let last=initial;
          return trip.advance(current=>{
            if(Math.hypot(current.x-last.x,current.y-last.y,current.z-last.z)>.85)
              throw new Error('Movement jumped between stair frames: '+JSON.stringify([last,current]));
            last=current;
            return (current[axis]-target)*toward>=0;
          },walkLimit);
        },{axis,target,toward,walkLimit,initial});
      } finally {
        await page.keyboard.up('KeyW');
      }
    }

    await walkTo('z',8.95,1);
    const aisle = await walkTo('x',-83.4,1);
    assert.ok(aisle.z > 9, 'The rear aisle beside the exit is walkable past the former kiosk footprint');
    await shot('kiosque-avenue');
    await walkTo('x',-78.45,1);
    const platform = await walkTo('z',6.65,-1);
    await aim(Math.PI/2);
    await step(() => trip.advance(() => true));
    await shot('acces-avenue');
    assert.ok(platform.y >= -5 && platform.y <= -4.6, 'Avenue Ouest is one storey below the street');
    await walkTo('x',-82,-1);
    await walkTo('z',3.65,-1);
    await walkTo('x',-78,1);
    await shot('escalier-avenue');
    const west=await walkTo('x',-70.6,1);
    assert.ok(!west.active && west.y > -.25 && Math.abs(west.z-3.4)<.86);
    await checkActors(true);
    await aim(Math.PI/2);
    await shot('avenue');
    await use('Composter le billet');
    const firstFlight=await walkTo('x',-78,-1);
    assert.ok(firstFlight.active && firstFlight.y < -1);
    await checkActors(true);
    const landing=await walkTo('x',-82,-1);
    assert.ok(Math.abs(landing.y-platform.y)<.06, 'One flight ends at platform level');
    await walkTo('z',6.1,1);
    await walkTo('x',-77.2,1);
    const underStairs = await walkTo('z',3.3,-1);
    assert.ok(underStairs.active && !underStairs.streetVisible && Math.abs(underStairs.y-platform.y)<.06,
      'The platform remains open beneath the upper steps');
    await walkTo('x',-72.18,1);
    await aim(0);
    await step(() => trip.advance(s => s.label.includes('Monter')));
    const middle = await step(() => trip.advance(s => s.riding, 30), 'KeyW');
    assert.ok(Math.abs(middle.x + 72) < .1, 'Player boards through the new central door');
    await checkDeparture(1);
    await step(() => trip.advance(() => Math.abs(trip.trackPositions()[0]+2.5)<.2));
    const descent = page.getByRole('button', {name:'E · Descendre à Néon-Centre'});
    assert.equal(await page.evaluate(() => document.pointerLockElement), null,
      'The descent button releases the pointer for clicking');
    await shot('bouton-descente');
    await descent.click();
    const centerArrival = await step(() => trip.advance(s => !s.riding, 44));
    assert.ok(Math.abs(centerArrival.x+2.5)<.1 && centerArrival.z>3, 'Clicking alights at Néon-Centre');
    await walkTo('x',-.14,1);
    await walkTo('z',18.95,1);
    await walkTo('x',-2.22,-1);
    await walkTo('z',14,-1);
    await shot('montee-neon-centre');
    const center = await walkTo('z',8.5,-1);
    assert.ok(!center.active && center.y > -.25 && Math.abs(center.x + 2.5) < .7,
      'Walk up the stairs and through the Néon-Centre gates to the street');
    await checkActors(true);
    const centerTreads = await page.evaluate(() => trip.centerMouthHits());
    assert.ok(centerTreads.every(hit => hit.atTread && hit.y < -.17),
      'Néon-Centre paving leaves the staircase open: ' + JSON.stringify(centerTreads));
    assert.deepEqual(errors, []);
    console.log('M2 · Both entrances, stairs, boarding methods, station surfaces, opposite departures, journeys and street exits passed.');
  } finally {
    await browser.close();
  }
}
roundTrip().catch(error => { console.error(error); process.exitCode = 1; });

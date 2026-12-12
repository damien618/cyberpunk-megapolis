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
      return route.fulfill({ contentType: 'text/javascript', body:source.replace('} // end createWorld', `
        const {DECK: metroDeck} = await import('./metroStation.js');
        window.trip = {
          preparedMetro() {
            const metro = scene.getObjectByName('M2 · Néon-Centre — Avenue Ouest');
            const materials = new Set();
            metro?.traverse(object => {
              for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
                if (material?.isMeshStandardMaterial) materials.add(material);
              }
            });
            return {
              built: Boolean(metro?.getObjectByName('M2 · Navette') && metro?.getObjectByName('M2 · Express')),
              hidden: metro?.visible === false,
              optimized: materials.size > 0 && [...materials].every(material =>
                material.customProgramCacheKey().endsWith('|megapolis-local-lights')),
            };
          },
          start() {
            window.__startGame('girl');
          },
          placeOnStreet(x,z) {
            const y=groundAt(x,z,2,0,0);
            if (y===null || Math.abs(y)>1.4) throw new Error('Expected street near '+[x,z]+', got '+y);
            ctrl.pos.set(x,y,z);
            ctrl.prevY=y; ctrl.mode='ground'; ctrl.vel.set(0,0,0);
          },
          resetEntrance() {
            metroService.restoreStreet();
            metroService.startAtEntrance();
          },
          dropThroughStairOpening() {
            ctrl.pos.set(-2.5,1.5,14.7);
            ctrl.prevY=ctrl.pos.y; ctrl.vel.set(0,-3,0); ctrl.mode='air';
          },
          aim(yaw, pitch = -.1) {
            input.yaw = yaw;
            input.pitch = pitch;
            rig.resetFraming();
          },
          state() {
            const train = scene.getObjectByName('M2 · Navette');
            return {x: ctrl.pos.x, y: ctrl.pos.y, z: ctrl.pos.z, active: metroService.inside,
              avatarY: chosen.group.position.y, cameraPosition: camera.position.toArray(),
              riding: metroService.riding, streetVisible: world.visible, label: metroService.action()?.label || '',
              mode: ctrl.mode, relativeX: train ? ctrl.pos.x-train.position.x : null, facing: chosen.yaw,
              arrival: document.getElementById('msg').textContent, yaw: input.yaw, vz: ctrl.vel.z,
              trainX: train?.position.x, doorsOpen: Math.abs(train?.children[1]?.position.x ?? 0)>1.024};
          },
          cameraClearance() {
            return Math.hypot(camera.position.x-ctrl.pos.x,camera.position.z-ctrl.pos.z);
          },
          walkingCameraAligned() {
            const view=camera.getWorldDirection(new THREE.Vector3());
            const heading=Math.atan2(-view.x,-view.z);
            return Math.cos(heading-input.yaw)>.999 && input.down('KeyW') &&
              document.pointerLockElement===renderer.domElement;
          },
          advance(until, limit = 1000) {
            for (let i=0; i<limit; i++) {
              const dt = .05;
              updatePlayerControls(dt);
              updatePlayerPresentation(dt);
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
            return {city: cityActors ? visible.has(cityActors) : null, passengers,
              apartment: visible.has(level7.interiorGroup), market: visible.has(neonMarket.group)};
          },
          checkPassengerContact() {
            const place = (x,z) => {
              ctrl.pos.set(x,metroDeck,z);
              ctrl.prevY=ctrl.pos.y; ctrl.mode='ground'; ctrl.vel.set(0,0,0);
            };
            const tick = frames => {
              for (let i=0; i<frames; i++) updatePlayerControls(.05);
            };
            place(-12,5);
            const group = scene.getObjectByName('M2 · Passagers');
            let passenger;
            this.advance(() => {
              passenger = group.children.find(model => model.visible &&
                Math.abs(model.position.x+7.1)<.01 && model.position.z>2.35 && model.position.z<2.75);
              return !!passenger;
            },3000);
            place(passenger.position.x,3.8);
            const initialZ = passenger.position.z;
            tick(28);
            const waitingZ = passenger.position.z;
            tick(16);
            const stillWaitingZ = passenger.position.z;
            const gap = ctrl.pos.z-stillWaitingZ;
            this.aim(0);
            function walk(key,frames) {
              input.keys.add(key);
              try { tick(frames); } finally { input.keys.delete(key); }
            }
            walk('KeyW',14);
            const blockedZ = ctrl.pos.z;
            walk('KeyD',12);
            walk('KeyW',12);
            return {initialZ, waitingZ, stillWaitingZ, gap, blockedZ, clearedZ:ctrl.pos.z,
              resumedZ:passenger.position.z};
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
          westExitSurfaces() {
            const stairs = scene.getObjectByName('Escalier de rue · Avenue Ouest');
            return [
              [[-79.35,-1.85,8.2],[0,0,-1]],   // side of the lintel
              [[-77.4,-1.85,7.32],[-1,0,0]],  // front of the lintel
              [[-77.4,-2.25,6.24],[-1,0,0]],  // blue exit sign
            ].map(([origin,direction]) => {
              const ray = new THREE.Raycaster(new THREE.Vector3(...origin),new THREE.Vector3(...direction),0,2);
              const hits = ray.intersectObject(stairs);
              return {
                layers: hits.filter(hit => hit.distance - hits[0].distance < .001).length,
                sign: hits[0]?.object.material.isMeshBasicMaterial === true,
              };
            });
          },
          centerCorridorWallLayers() {
            const metro = scene.getObjectByName('Métro M2');
            const stairs = metro.getObjectByName('Escalier de rue · Néon-Centre');
            // Look from the exit corridor through both returns at the heights
            // of the two bands, then through the tiled wall behind them.
            return [-1,1].flatMap(side => [[.34,11.90],[2.28,11.90],[1.4,12.05]].map(([y,z]) => {
              const ray = new THREE.Raycaster(new THREE.Vector3(.235,metroDeck+y,z),
                new THREE.Vector3(side,0,0),0,2);
              const hits = ray.intersectObject(metro);
              return {
                layers: hits.filter(hit => hit.distance-hits[0].distance<.001).length,
                corridorWall: hits[0]?.object.parent === stairs,
              };
            }));
          },
          draw() {
            population?.update(.016, ctrl.pos, camera, metroService.inside);
            postProcessing.render(.016);
          },
        };
      }`) });
    });
    const url = new URL(process.env.MEGAPOLIS_URL || 'http://127.0.0.1:8001/index.html?pr=.8&nofps');
    url.searchParams.set('arrival','metro');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.trip, null, { timeout: 200_000 });
    assert.deepEqual(await page.evaluate(() => trip.preparedMetro()),
      {built:true, hidden:true, optimized:true}, 'The metro is built and registered for local lighting before play');
    assert.deepEqual(await page.evaluate(() => trip.westExitSurfaces()),
      [{layers:1,sign:false},{layers:1,sign:false},{layers:1,sign:true}],
      'The Avenue Ouest exit sign and its lintel have separate visible surfaces');
    assert.deepEqual(await page.evaluate(() => trip.centerCorridorWallLayers()),
      Array.from({length:6},() => ({layers:1,corridorWall:true})),
      'The upper and lower platform bands end behind the Néon-Centre corridor walls');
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
      const {city, passengers, apartment, market} = await page.evaluate(() => trip.actorLayers());
      assert.equal(apartment, onStreet, 'The apartment belongs to the city render layer');
      assert.equal(market, onStreet, 'The market belongs to the city render layer');
      if (city === null) return;
      assert.equal(city, onStreet, 'Surface traffic follows street visibility');
      assert.equal(passengers > 0, !onStreet, 'Metro passengers belong to the station and train');
    }

    await page.evaluate(() => trip.placeOnStreet(-134,3.4));
    const alongWest = await walkTo('x',-136,-1);
    assert.ok(!alongWest.active && alongWest.streetVisible && alongWest.y>-1.45,
      'Walking west along the avenue must not activate its distant metro entrance: '+JSON.stringify(alongWest));
    await page.evaluate(() => trip.placeOnStreet(-2.5,130));
    const alongCenter = await walkTo('z',132,1);
    assert.ok(!alongCenter.active && alongCenter.streetVisible && alongCenter.y>-1.45,
      'Walking through the southern city must not activate Néon-Centre: '+JSON.stringify(alongCenter));
    await checkActors(true);
    await page.evaluate(() => trip.placeOnStreet(-2.5,10.72));
    await page.keyboard.press('Space');
    const stairEntry = await walkTo('z',13.2,1,.85,true);
    assert.ok(stairEntry.active && stairEntry.mode==='ground' && stairEntry.y < -1,
      'Jump input at the stair lip keeps the player walking on the treads, even past the readers');
    await page.evaluate(() => {
      trip.resetEntrance();
      trip.dropThroughStairOpening();
    });
    const stairLanding = await step(() => trip.advance(s => s.mode==='ground'));
    assert.ok(stairLanding.active && stairLanding.y < -2 && stairLanding.y > -2.7,
      'A player already in the air lands on the actual tread rather than the city below');
    await page.evaluate(() => trip.resetEntrance());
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
    await walkTo('x',-24.82,-1);
    await step(() => {
      let n=0;
      return trip.advance(() => ++n===18);
    });
    await step(() => trip.advance(s => Math.abs(s.trainX+2.5)<.01 && s.doorsOpen));
    await shot('quai');
    const centerThresholdIn = await walkTo('z',1.64,-1,.45);
    assert.ok(!centerThresholdIn.riding && !centerThresholdIn.label && centerThresholdIn.z > 1.25,
      'No action prompt or position jump when walking into the open end-car doorway');
    assert.ok(await page.evaluate(() => trip.cameraClearance()>1), 'Camera can follow through the open doorway');
    await shot('embarquement-neon');
    const endCar = await walkTo('z',.55,-1,.25);
    assert.ok(endCar.riding && endCar.x < -22 && Math.abs(endCar.x-centerThresholdIn.x)<.05 &&
      endCar.y > centerPlatform.y+.025 && endCar.y < centerPlatform.y+.075 && endCar.vz < -2 && endCar.yaw === 0,
      'Boarding the end car preserves alignment, speed and facing and steps onto its floor');
    await checkDeparture(-1);
    await step(() => trip.advance(s => s.x < -23 && s.x > -60));
    await checkActors(false);
    await shot('rame');
    await aim(Math.PI);
    const closed = await step(() => {
      let n=0;
      return trip.advance(() => ++n===18);
    }, 'KeyW');
    assert.ok(closed.riding && closed.z > .7 && closed.z < 1.24 && closed.trainX > -72,
      'The player can move inside the moving car, but cannot leave through closed doors');
    const westOpen = await step(() => trip.advance(s => s.arrival.includes('Arrivée à Avenue Ouest')));
    assert.ok(westOpen.riding && westOpen.z < 1.24 && !westOpen.label,
      'Opening the doors does not teleport the player or show a descent action');
    // Found a door, but walk down the aisle to leave by a different one.
    await walkTo('z',.18,-1);
    await walkTo('x',-91.1,1);
    const middleDoor = await walkTo('z',1.45,1,.22);
    assert.ok(middleDoor.riding && middleDoor.x > westOpen.x+3.8);
    assert.ok(await page.evaluate(() => trip.cameraClearance()>1),
      'The track guard does not push the camera into the player at the doorway');
    await shot('seuil-avenue');
    const westArrival = await walkTo('z',3.23,1,.45);
    assert.ok(!westArrival.riding && westArrival.x < -70 && Math.abs(westArrival.y-centerPlatform.y)<.06,
      'The player walks continuously through another door to the Avenue Ouest platform');
    await shot('descente-avenue');
    await checkStationSurfaces(-72);
    await checkActors(false);
    await page.evaluate(() => trip.aim(0,.29));
    await step(() => trip.advance(() => true));
    await shot('voute-avenue');
    assert.ok(await page.evaluate(() => trip.westMouthIsOpen()), 'Street paving stops at the actual stairwell');
    async function walkTo(axis, target, toward, maxStep = .85, checkStairPace = false) {
      await aim(axis === 'x' || axis === 'relativeX' ? toward * -Math.PI/2 : toward === 1 ? Math.PI : 0);
      const initial = await page.evaluate(() => trip.state());
      await page.keyboard.down('KeyW');
      try {
        return await page.evaluate(({axis,target,toward,maxStep,initial,checkStairPace})=>{
          let last=initial;
          return trip.advance(current=>{
            const limit = last.riding !== current.riding ? .23 : maxStep;
             if(Math.hypot(current.x-last.x,current.y-last.y,current.z-last.z)>limit)
               throw new Error('Movement jumped between frames: '+JSON.stringify([last,current]));
             if(checkStairPace && current.y > -4 && current.y < -1 &&
                 (current.mode!=='ground' || Math.hypot(current.x-last.x,current.z-last.z) > .09))
               throw new Error('The player left the walking pace on the stairs: '+JSON.stringify([last,current]));
             if(checkStairPace && current.y > -4 && current.y < -1 && last.y > -4 && last.y < -1 &&
                 (Math.abs(current.avatarY-last.avatarY) > .07 || Math.abs(current.avatarY-current.y) > .11 ||
                  Math.hypot(...current.cameraPosition.map((value,i) => value-last.cameraPosition[i])) > .24))
               throw new Error('The rendered avatar or camera snapped on the stairs: '+JSON.stringify([last,current]));
            if(current.active && current.mode!=='sit' && !trip.walkingCameraAligned())
              throw new Error('Camera or controls changed during a walk in the metro: '+JSON.stringify(current));
            last=current;
            return (current[axis]-target)*toward>=0;
          },350);
         },{axis,target,toward,maxStep,initial,checkStairPace});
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
    await walkTo('x',-78,1,.85,true);
    await shot('escalier-avenue');
    const west=await walkTo('x',-70.6,1);
    assert.ok(!west.active && west.y > -.25 && Math.abs(west.z-3.4)<.86);
    await checkActors(true);
    await aim(Math.PI/2);
    await shot('avenue');
    await use('Composter le billet');
    await page.keyboard.down('ShiftLeft');
    let firstFlight;
    try {
      firstFlight=await walkTo('x',-78,-1,.85,true);
    } finally {
      await page.keyboard.up('ShiftLeft');
    }
    assert.ok(firstFlight.active && firstFlight.y < -1);
    await checkActors(true);
    const landing=await walkTo('x',-82,-1);
    assert.ok(Math.abs(landing.y-platform.y)<.06, 'One flight ends at platform level');
    await walkTo('z',6.1,1);
    await walkTo('x',-77.2,1);
    const underStairs = await walkTo('z',3.3,-1);
    assert.ok(underStairs.active && !underStairs.streetVisible && Math.abs(underStairs.y-platform.y)<.06,
      'The platform remains open beneath the upper steps');
    await walkTo('x',-72.84,1);
    await step(() => {
      let n=0;
      return trip.advance(() => ++n===18);
    });
    await aim(0);
    await step(() => trip.advance(s => s.trainX > -40));
    const noTrain = await step(() => {
      let n=0;
      return trip.advance(() => ++n===24);
    }, 'KeyW');
    assert.ok(!noTrain.riding && noTrain.z>=2.04 && noTrain.z<2.2, 'The track edge is guarded without a train');
    await step(() => trip.advance(s => s.trainX === -72 && !s.doorsOpen));
    const shut = await step(() => {
      let n=0;
      return trip.advance(() => ++n===8);
    }, 'KeyW');
    assert.ok(!shut.riding && !shut.doorsOpen && shut.z>=2.04, 'A stopped train still blocks entry until the doors open');
    await step(() => trip.advance(s => s.trainX === -72 && s.doorsOpen));
    const westThresholdIn = await walkTo('z',1.9,-1,.25);
    assert.ok(!westThresholdIn.riding && !westThresholdIn.label && westThresholdIn.z>1.3,
      'The player can stop in the Avenue Ouest doorway before boarding');
    const westHeld = await step(() => {
      let n=0;
      return trip.advance(() => ++n===320);
    });
    assert.ok(!westHeld.riding && westHeld.doorsOpen && westHeld.trainX === -72 && westHeld.z>1.3 && westHeld.z<2.1,
      'Doors wait while a boarding player stands in the opening');
    await shot('embarquement-avenue');
    const middle = await walkTo('z',.40,-1,.25);
    assert.ok(middle.riding && Math.abs(middle.x-westThresholdIn.x)<.05 && middle.vz < -2 && middle.yaw === 0,
      'The player walks into the middle car through the doorway without a key press');
    await checkDeparture(1);
    await walkTo('relativeX',1.25,1,1.1);
    await walkTo('z',.39,1,1.1);
    const seated = await use('S’asseoir');
    assert.ok(seated.riding && seated.mode === 'sit' && seated.trainX < -15 &&
      seated.y > middle.y+.43 && seated.y < middle.y+.58 && seated.z > 1.1 && seated.facing === Math.PI,
      'A seat in the moving car puts the avatar on the correct cushion, facing the aisle');
    await page.evaluate(x => trip.advance(s => s.trainX>x+5), seated.trainX);
    assert.equal(await page.locator('#furniturePrompt').textContent(), 'E · Se relever');
    await shot('assis-en-route');
    const seatedArrival = await step(() => trip.advance(s => s.arrival.includes('Arrivée à Néon-Centre')));
    assert.ok(seatedArrival.riding && seatedArrival.mode === 'sit' && Math.abs(seatedArrival.relativeX-seated.relativeX)<.01 &&
      seatedArrival.arrival.includes('Relevez-vous'), 'The seated player travels with the carriage and gets a stand-up cue at arrival');
    const standing = await use('Se relever');
    assert.ok(standing.riding && standing.mode === 'ground' && Math.abs(standing.relativeX-seated.relativeX)<.01 &&
      Math.abs(standing.y-middle.y)<.015 && Math.abs(standing.z)<.55, 'Standing safely returns the player to the aisle');
    await use('S’asseoir');
    const movingAgain = await step(() => trip.advance(s => s.mode === 'ground'), 'KeyA');
    assert.ok(movingAgain.riding, 'Movement also lets the player get up');
    await walkTo('x',-2.27,-1);
    assert.ok(await page.evaluate(() => document.pointerLockElement !== null),
      'Camera control remains locked to the game when the doors open');
    const centerThreshold = await walkTo('z',1.4,1,.22);
    assert.ok(centerThreshold.riding, 'The player is still aboard at the threshold');
    const held = await step(() => {
      let n=0;
      return trip.advance(() => ++n===320);
    });
    assert.ok(held.riding && Math.abs(held.x+2.5)<.5 && held.z>1.3 && held.z<2.1,
      'The train waits while someone is in the doorway');
    const centerArrival = await walkTo('z',3.25,1,.45);
    assert.ok(!centerArrival.riding && Math.abs(centerArrival.x-held.x)<.06,
      'The player walks off at Néon-Centre without a key prompt or position jump');
    await shot('descente-neon');
    await walkTo('x',-.14,1);
    await walkTo('z',18.95,1);
    await walkTo('x',-2.22,-1);
    await walkTo('z',14,-1);
    await shot('montee-neon-centre');
    const center = await walkTo('z',8.5,-1);
    assert.ok(!center.active && center.y > -.25 && Math.abs(center.x + 2.5) < .7,
      'Walk up the stairs and through the Néon-Centre gates to the street');
    await checkActors(true);
    const automatic = await walkTo('z',12.15,1);
    assert.ok(automatic.active && automatic.y<-.3, 'Walking through the real entrance still validates a ticket automatically');
    const turnedBack = await walkTo('z',8.4,-1);
    assert.ok(!turnedBack.active && turnedBack.streetVisible && turnedBack.y>-.25,
      'Turning back on the upper steps returns to the street without hiding the city');
    const centerTreads = await page.evaluate(() => trip.centerMouthHits());
    assert.ok(centerTreads.every(hit => hit.atTread && hit.y < -.17),
      'Néon-Centre paving leaves the staircase open: ' + JSON.stringify(centerTreads));
    await walkTo('z',12.15,1);
    const contact = await page.evaluate(() => trip.checkPassengerContact());
    assert.ok(contact.waitingZ > contact.initialZ+.2 && contact.gap >= .70 && contact.gap < .8 &&
      Math.abs(contact.stillWaitingZ-contact.waitingZ)<.01,
      'A passenger approaching a stationary player stops before contact: '+JSON.stringify(contact));
    assert.ok(contact.blockedZ >= contact.stillWaitingZ+.70 && contact.blockedZ < 3.8 &&
      contact.clearedZ < contact.stillWaitingZ-.2 && contact.resumedZ > contact.stillWaitingZ+.4,
      'The player cannot walk through a passenger, but both can continue after going around: '+JSON.stringify(contact));
    assert.deepEqual(errors, []);
    console.log('M2 · Street isolation, both entrances, walking transitions, passenger contact, departures and seating passed.');
  } finally {
    await browser.close();
  }
}
roundTrip().catch(error => { console.error(error); process.exitCode = 1; });

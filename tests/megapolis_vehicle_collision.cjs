// Start python3 serve.py 8000, then run this file with Playwright available.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function checkStreet() {
  const browser = await chromium.launch({channel:'chrome', args:['--ignore-gpu-blocklist','--enable-webgl']});
  try {
    const page = await browser.newPage({viewport:{width:960,height:600}});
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
      const source = fs.readFileSync(path.join(__dirname,'../main.js'),'utf8').replace('  animate();','  /* Manual clock. */');
      return route.fulfill({contentType:'text/javascript',body:source.replace('} // end createWorld', `
        const testCar = population.cars[0];
        const side = new THREE.Vector3(-testCar.direction.z,0,testCar.direction.x);
        window.streetTest = {
          start() { window.__startGame('girl'); },
          approach(offset) {
            ctrl.pos.copy(testCar.position).addScaledVector(side,testCar.halfWidth+.42+offset);
            ctrl.pos.y = groundAt(ctrl.pos.x,ctrl.pos.z,2,0,0) ?? 0;
            ctrl.prevY = ctrl.pos.y;
            ctrl.mode='ground';
            ctrl.vel.set(0,0,0);
            input.yaw = Math.atan2(side.x,side.z);
            chosen.yaw = input.yaw+Math.PI;
            rig.resetFraming();
          },
          playerSide() {
            return (ctrl.pos.x-testCar.position.x)*side.x+(ctrl.pos.z-testCar.position.z)*side.z-testCar.halfWidth;
          },
          stepPlayer(frames) {
            for(let i=0;i<frames;i++) {
              updatePlayerControls(.05);
              updatePlayerAvatar(.05);
              input.endFrame();
            }
            return this.playerSide();
          },
          fastStep() {
            this.approach(.12);
            ctrl.pos.y+=.30;
            ctrl.mode='air';
            ctrl.vel.copy(side).multiplyScalar(-65);
            return this.stepPlayer(1);
          },
          placeOnRoad(x,z,yaw) {
            ctrl.pos.set(x,groundAt(x,z,3,0,0) ?? 0,z);
            ctrl.prevY=ctrl.pos.y;ctrl.mode='ground';ctrl.coyote=0;ctrl.vel.set(0,0,0);
            input.yaw=yaw;input.pitch=-.12;
            rig.blendT=0;
            rig.resetFraming();
          },
          walkOnRoad(frames) {
            const view=new THREE.Vector3();
            const heading=rig.forward(new THREE.Vector3(),input);
            heading.y=0;heading.normalize();
            let alignment=1, boom=Infinity, sawTravelPrompt=false;
            for(let i=0;i<frames;i++) {
              updatePlayerControls(.05);
              updatePlayerAvatar(.05);
              rig.update(.05,input,ctrl);
              camera.getWorldDirection(view);
              view.y=0;view.normalize();
              alignment=Math.min(alignment,view.dot(heading));
              boom=Math.min(boom,camera.position.distanceTo(rig.smoothLook));
              sawTravelPrompt ||= travelPromptShown && travelPrompt.textContent.includes('Voyager à L.A.');
              input.endFrame();
            }
            return {x:ctrl.pos.x,z:ctrl.pos.z,alignment,boom,sawTravelPrompt};
          },
          renderContact() {
            camera.position.copy(ctrl.pos).addScaledVector(side,3.8);
            camera.position.x-=3.9;
            camera.position.y+=2.1;
            camera.lookAt(testCar.position.x,testCar.position.y+.65,testCar.position.z);
            population.update(0,ctrl.pos,camera,false);
            skyDome.position.copy(camera.position);
            updateLightZones(); updateStreetLights(); updateBuildingDetailVisibility();
            csm.update(); postProcessing.render(.016);
          },
          yieldToPlayer() {
            const player = new THREE.Vector3();
            testCar.track.sample(testCar.distance+12,player,new THREE.Vector3());
            const start=testCar.distance;
            for(let i=0;i<150;i++) population.update(1/30,player,camera,false);
            const stopped = {speed:testCar.speed, progress:testCar.distance-start,
              clearance:testCar.position.distanceTo(player)-testCar.half};
            const before=testCar.distance;
            const away = new THREE.Vector3(10,2,8);
            for(let i=0;i<100;i++) population.update(1/30,away,camera,false);
            return {...stopped,resumed:testCar.distance-before};
          },
          pedestrianClearance() {
            const away = new THREE.Vector3(10,2,8);
            let closest=Infinity, contact=null;
            for(let i=0;i<3600;i++) {
              population.update(1/30,away,camera,false);
              for (const car of population.cars) {
                if (car.offstage) continue;
                for (const p of population.people) {
                  const dx=p.position.x-car.position.x, dz=p.position.z-car.position.z;
                  const along=Math.abs(dx*car.direction.x+dz*car.direction.z)-car.half;
                  const across=Math.abs(dz*car.direction.x-dx*car.direction.z)-car.halfWidth;
                  const clearance=Math.max(along,across);
                  if (clearance < closest) {
                    closest=clearance;
                    contact=[i,car.lane,p.route,car.position.toArray(),p.position.toArray()];
                  }
                }
              }
            }
            const crossed=[...new Set(population.people.filter(p=>p.crossings>0).map(p=>p.route))];
            return {closest,crossed,contact};
          },
        };
      }`)});
    });
    const url = process.env.MEGAPOLIS_URL || 'http://127.0.0.1:8000/index.html?pr=.8&nofps';
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.streetTest, null, {timeout:180_000});
    assert.equal(await page.evaluate(()=>window.__population.cars.length),8);
    await page.evaluate(() => { streetTest.start(); streetTest.approach(1.05); });
    await page.keyboard.down('KeyW');
    const stoppedAtSide=await page.evaluate(() => streetTest.stepPlayer(18));
    await page.keyboard.up('KeyW');
    assert.ok(stoppedAtSide >= .41 && stoppedAtSide < .55, `Walking into the door should stop at the body: ${stoppedAtSide}`);
    if (process.env.MEGAPOLIS_SHOTS) {
      fs.mkdirSync(process.env.MEGAPOLIS_SHOTS,{recursive:true});
      await page.evaluate(() => streetTest.renderContact());
      await page.screenshot({path:path.join(process.env.MEGAPOLIS_SHOTS,'collision-voiture.jpg'),quality:88});
    }
    const fast = await page.evaluate(() => streetTest.fastStep());
    assert.ok(fast >= .41 && fast < .55, `A fast airborne step must also hit the body: ${fast}`);
    const driver = await page.evaluate(() => streetTest.yieldToPlayer());
    assert.ok(driver.progress > 3 && driver.speed < .15 && driver.clearance >= .42 && driver.resumed > 2,
      `The car should yield to the player and resume when clear: ${JSON.stringify(driver)}`);
    const walkers = await page.evaluate(() => streetTest.pedestrianClearance());
    assert.ok(walkers.closest > .29 && walkers.crossed.includes(0) && walkers.crossed.includes(2),
      `Pedestrians must clear the crossings without entering any car: ${JSON.stringify(walkers)}`);
    async function walkOnRoad(x,z,yaw,frames) {
      await page.evaluate(args=>streetTest.placeOnRoad(...args),[x,z,yaw]);
      await page.keyboard.down('KeyW');
      try {
        return await page.evaluate(frames=>streetTest.walkOnRoad(frames),frames);
      } finally {
        await page.keyboard.up('KeyW');
      }
    }
    // Keep the original frame budgets and clearance checks at full speed.
    if (await page.locator('#cityStroll').isChecked()) await page.keyboard.press('v');
    const corner=await walkOnRoad(-93,-2.8,-Math.PI/2,36);
    assert.ok(corner.x>-80 && Math.abs(corner.z+2.8)<.2 && corner.alignment>.999 && corner.boom>1.3,
      'The camera and movement keep their direction past the facade corner: '+JSON.stringify(corner));
    const carPrompt=await walkOnRoad(-47,4.45,Math.PI/2,32);
    assert.ok(carPrompt.sawTravelPrompt && carPrompt.x<-57 && carPrompt.alignment>.999 &&
      await page.evaluate(()=>document.pointerLockElement!==null),
      'Holding forward walks past the travel prompt without unlocking the camera: '+JSON.stringify(carPrompt));
    assert.deepEqual(errors,[]);
    console.log('Street traffic and controls · Collisions, crossings, camera heading and walking past the travel prompt passed.');
  } finally {
    await browser.close();
  }
}
checkStreet().catch(error => { console.error(error); process.exitCode = 1; });

// Start python3 serve.py 8000, then run with Playwright available.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function checkForecourt() {
  const browser = await chromium.launch({channel:'chrome', args:['--ignore-gpu-blocklist','--enable-webgl']});
  try {
    const page = await browser.newPage({viewport:{width:980,height:660}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.resolve(); });
    await page.route('**/main.js?*', route => {
      const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8').replace('  animate();','  /* Manual clock. */');
      return route.fulfill({contentType:'text/javascript',body:source.replace('} // end createWorld', `
        window.forecourtTest={
          inspect(){
            const photo=[];
            for (const root of [world,collisionWorld]) root.traverse(o=>{
              if (/^CP_City_Ground/.test(o.material?.name??'')) photo.push(o.material.name);
            });
            return {photo,
              ramp:groundRayHit(-58,31,2,4)?.object.userData.prefab,
              court:groundRayHit(-58,48,2,4)?.point.y,
              apron:groundAt(-83,42,2,0,0),
              trench:groundAt(-12,46,2,0,0),
              planter:groundRayHit(-67,42,2,4)?.object.userData.prefab};
          },
          start(){
            window.__startGame('girl');
            ctrl.pos.set(-58,groundAt(-58,27.5,2,0,0),27.5);
            ctrl.prevY=ctrl.pos.y; ctrl.mode='ground'; ctrl.vel.set(0,0,0);
            input.yaw=Math.PI; chosen.yaw=0;
          },
          walkTo(z,yaw){
            input.yaw=yaw;
            const start=ctrl.pos.clone();
            let verticalStep=0;
            // Allow the entire ramp at walking pace.
            for(let i=0;i<360;i++) {
              const height=ctrl.pos.y;
              updatePlayerControls(.05); updatePlayerAvatar(.05); input.endFrame();
              verticalStep=Math.max(verticalStep,Math.abs(ctrl.pos.y-height));
              if((ctrl.pos.z-z)*(z-start.z)>=0) break;
            }
            return {x:ctrl.pos.x,y:ctrl.pos.y,z:ctrl.pos.z,mode:ctrl.mode,verticalStep};
          },
          draw(eye,target){
            camera.position.fromArray(eye); camera.lookAt(...target); camera.updateMatrixWorld();
            population?.update(.016,ctrl.pos,camera,false);
            skyDome.position.copy(camera.position);
            updateLightZones(); updateStreetLights(); updateBuildingDetailVisibility();
            csm.update(); postProcessing.render(.016);
          },
        };
      }`)});
    });
    const url = process.env.MEGAPOLIS_URL || 'http://127.0.0.1:8000/index.html?pr=.8&nofps';
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.forecourtTest,null,{timeout:180_000});
    const result=await page.evaluate(() => forecourtTest.inspect());
    assert.deepEqual(result.photo,[], 'The photo is absent from both drawing and collision');
    assert.equal(result.ramp,'South forecourt approach');
    assert.ok(Math.abs(result.court+.93)<.01 && result.apron>-1.3, JSON.stringify(result));
    assert.equal(result.planter,'South forecourt planters and curbs');
    assert.ok(result.trench===null || result.trench < -2, 'The old trench keeps its lower level');
    await page.evaluate(() => forecourtTest.start());
    await page.keyboard.down('KeyW');
    const ontoCourt=await page.evaluate(() => forecourtTest.walkTo(46,Math.PI));
    await page.keyboard.up('KeyW');
    assert.ok(ontoCourt.z>=46 && ontoCourt.mode==='ground' && ontoCourt.verticalStep<.32,JSON.stringify(ontoCourt));
    if (process.env.MEGAPOLIS_SHOTS) {
      fs.mkdirSync(process.env.MEGAPOLIS_SHOTS,{recursive:true});
      for (const [name,eye,target] of [
        ['parvis-a-pied',[-59,1.9,39],[-58,.45,62]],
        ['parvis-depuis-les-toits',[-38,32,34],[-58,-.8,53]],
      ]) {
        await page.evaluate(([eye,target])=>forecourtTest.draw(eye,target),[eye,target]);
        await page.screenshot({path:path.join(process.env.MEGAPOLIS_SHOTS,name+'.jpg'),quality:88});
      }
    }
    await page.keyboard.down('KeyW');
    const back=await page.evaluate(() => forecourtTest.walkTo(27.5,0));
    await page.keyboard.up('KeyW');
    assert.ok(back.z<=27.5 && back.mode==='ground' && back.verticalStep<.32,JSON.stringify(back));
    assert.deepEqual(errors,[]);
    console.log('South forecourt · No photo geometry, walkable paving, ramps and trench support passed.');
  } finally {
    await browser.close();
  }
}
checkForecourt().catch(error => { console.error(error); process.exitCode = 1; });

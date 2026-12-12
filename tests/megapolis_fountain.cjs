// Start python3 serve.py 8000, then run with Playwright available.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function checkFountain() {
  const browser=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-webgl']});
  try {
    const page=await browser.newPage({viewport:{width:1080,height:690}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text());});
    await page.addInitScript(()=>{Element.prototype.requestPointerLock=()=>Promise.resolve();});
    await page.route('**/main.js?*',route=>{
      const source=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8').replace('  animate();','  /* Manual clock. */');
      return route.fulfill({contentType:'text/javascript',body:source.replace('} // end createWorld', `
        const {boneNamed,rigOf,rootBoneOf} = await import('./crowd.js?v=68');
        window.fountainTest={
          start(){window.__startGame('girl');},
          inspect(){
            const root=scene.getObjectByName('Esplanade des jets');
            const kids=root.getObjectByName('Fountain · Children playing');
            const parents=root.getObjectByName('Fountain · Seated parents').children.map(holder=>{
              const hip=rootBoneOf(holder);
              const rig=rigOf(holder);
              const knee=boneNamed(holder,rig.calf[0]);
              const hipAt=holder.worldToLocal(hip.getWorldPosition(new THREE.Vector3()));
              const kneeAt=holder.worldToLocal(knee.getWorldPosition(new THREE.Vector3()));
              const hands=rig.hand.map(name=>holder.worldToLocal(boneNamed(holder,name)
                .getWorldPosition(new THREE.Vector3())).x);
              return {anchor:holder.position.toArray(), facingIn:-holder.position.x*Math.sin(holder.rotation.y),
                hip:hipAt.toArray(), knee:kneeAt.toArray(),hands};
            });
            const jets=root.children.filter(o=>o.name==='Fountain · Animated water jets');
            return {position:ctrl.pos.toArray(),mode:ctrl.mode,metro:metroService.inside,
              jets:jets.reduce((n,mesh)=>n+mesh.count,0),childrenParts:kids.children[0].count,
              parents,
              water:Array.from(jets[0].instanceMatrix.array.slice(0,16)),
              child:Array.from(kids.children[0].instanceMatrix.array.slice(0,16)),
              ground:groundRayHit(-110,-21,1,3)?.object.userData.prefab};
          },
          step(n,target){
            let last=ctrl.pos.clone(), maxStep=0;
            for(let i=0;i<n;i++){
              updatePlayerControls(.05);updatePlayerAvatar(.05);rig.update(.05,input,ctrl);
              fountain.update(.05,camera,renderer.domElement.height); input.endFrame();
              maxStep=Math.max(maxStep,last.distanceTo(ctrl.pos));last.copy(ctrl.pos);
              if(target!=null && (target<-15 ? ctrl.pos.z<=target : ctrl.pos.z>=target)) break;
            }
            return {...this.inspect(),maxStep};
          },
          turn(){input.yaw=Math.PI;},
          draw(eye,target){
            camera.position.fromArray(eye); camera.lookAt(...target);camera.updateMatrixWorld();
            population?.update(.016,ctrl.pos,camera,false);
            skyDome.position.copy(camera.position);
            updateLightZones();updateStreetLights();fountain.update(.016,camera,renderer.domElement.height);
            updateBuildingDetailVisibility();csm.update();postProcessing.render(.016);
          },
        };
      }`)});
    });
    const url=new URL(process.env.MEGAPOLIS_URL||'http://127.0.0.1:8000/index.html?pr=.8&nofps');
    url.searchParams.set('arrival','fountain');
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.fountainTest,null,{timeout:180_000});
    await page.evaluate(()=>fountainTest.start());
    const first=await page.evaluate(()=>fountainTest.step(16));
    const second=await page.evaluate(()=>fountainTest.step(18));
    assert.ok(first.jets===26 && first.childrenParts>=80 && first.ground==='Fountain pedestrian apron');
    assert.notDeepEqual(first.water,second.water,'Water jets change height continuously');
    assert.notDeepEqual(first.child,second.child,'Children move and animate between the jets');
    assert.equal(first.parents.length,3,'Three adults are placed on the benches');
    assert.ok(first.parents.every(({anchor,facingIn,hip,knee})=>Math.abs(anchor[0])>7 && facingIn>7 &&
      Math.abs(anchor[1]-.462)<.01 && Math.abs(hip[1]-.112)<.015 && knee[2]-hip[2]>.23),
      'Parents are seated facing the fountain, with their knees bent forward: '+JSON.stringify(first.parents));
    assert.ok(first.parents.every(({hands})=>hands[0]>.05 && hands[1]<-.05),
      'Parents rest their hands on the appropriate sides of their laps');
    assert.deepEqual(first.parents.map(p=>p.anchor),second.parents.map(p=>p.anchor),
      'Parents stay on their seats during the idle animation');
    await page.keyboard.down('KeyW');
    const inside=await page.evaluate(()=>fountainTest.step(170,-24));
    await page.keyboard.up('KeyW');
    assert.ok(inside.position[2]<=-24 && inside.mode==='ground' && !inside.metro && inside.maxStep<.5,
      'The player can walk across the fountain floor: '+JSON.stringify(inside.position));
    if(process.env.MEGAPOLIS_SHOTS){
      fs.mkdirSync(process.env.MEGAPOLIS_SHOTS,{recursive:true});
      for(const [name,eye,target] of [
        ['fontaine-entree',[-110,1.5,-5.7],[-110,.65,-22]],
        ['fontaine-jeux',[-103.7,1.7,-13.7],[-111.5,.9,-21.5]],
        ['fontaine-parents',[-113.5,1.65,-13.4],[-118.1,.85,-16.9]],
        ['fontaine-esplanade',[-120.5,13,-8],[-110,.0,-21.5]],
      ]){
        await page.evaluate(([eye,target])=>fountainTest.draw(eye,target),[eye,target]);
        await page.screenshot({path:path.join(process.env.MEGAPOLIS_SHOTS,name+'.jpg'),quality:90});
      }
    }
    await page.evaluate(()=>fountainTest.turn());
    await page.keyboard.down('KeyW');
    const back=await page.evaluate(()=>fountainTest.step(170,-7));
    await page.keyboard.up('KeyW');
    assert.ok(back.position[2]>=-7 && back.mode==='ground' && !back.metro && back.maxStep<.5,
      'The player can walk back to the avenue: '+JSON.stringify(back.position));
    assert.deepEqual(errors,[]);
    console.log('Fountain · Live jets, playing children, seated parents and pedestrian access passed.');
  } finally { await browser.close(); }
}
checkFountain().catch(error=>{console.error(error);process.exitCode=1;});

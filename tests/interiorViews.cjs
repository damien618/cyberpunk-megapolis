// Run with the local game on port 8001: node tests/interiorViews.cjs after [map ...]
const { chromium } = require('playwright');
const fs = require('node:fs');
const views = {
  la: [0,.54,3,0], beach: [-45.25,3.32,47.7,Math.PI],
  airport: [14,3.1,56,Math.PI], cruise: [0,8.05,3,0],
  shinto: [55,180.25,8,0], resort: [12,2.2,34,Math.PI],
  jungle: null, city: [-54.5,4.25,11.2,0]
};
const [, , label = 'after', ...maps] = process.argv;
if (process.env.SECOND_VIEW) Object.assign(views, {
  la: [-12,.52,-5,0], beach: [-34,3,-26,0], airport: [-16,.1,10,0],
  cruise: [0,3.85,13,Math.PI], shinto: [0,1.63,89,Math.PI],
  resort: 'bungalow', city: [-25.7,.1,-36,0]
});
const dir = 'scratch/interiors-' + label;
fs.mkdirSync(dir,{recursive:true});
(async () => {
  const args = ['--ignore-gpu-blocklist'];
  if (process.env.UNLOCK_FPS) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
  const b = await chromium.launch({channel:'chrome', args});
  try {
    for (const id of maps.length ? maps : Object.keys(views)) {
      const p = await b.newPage({viewport:{width:1000,height:910},deviceScaleFactor:2});
      const errors = new Set();
      p.on('pageerror', e => errors.add(e.message));
      p.on('console', m => { if (m.type()==='error') errors.add(m.text().slice(0,1250)); });
      try {
        const blank = await p.evaluate(async () => {
          const start = performance.now();
          for (let i=0; i<30; i++) await new Promise(requestAnimationFrame);
          return 30000/(performance.now()-start);
        });
        console.log('Blank page', id, blank.toFixed(1));
        await p.addInitScript(()=>{Element.prototype.requestPointerLock=()=>Promise.resolve();});
        await p.goto('http://127.0.0.1:8001/index.html?'+(id==='city'?'arrival=apartment':'map='+id),{waitUntil:'domcontentloaded'});
        await p.waitForFunction(id=>window.__activeWorld?.worldId===id,id,{timeout:90000});
        if(id==='city') {
          await p.waitForFunction(()=>document.querySelector('#menu.show'));
          await p.evaluate(()=>window.__startGame('girl'));
        }
        if (id!=='city' && await p.locator('#startBtn').isVisible()) await p.click('#startBtn');
        await p.waitForTimeout(2100);
        await p.evaluate(([id,view])=>{
          const h = id==='city'?{ctrl:__ctrl,rig:__rig,camera:__camera,renderer:__renderer,input:__input}:window['__'+id]||window.__villa;
          window.testView=h;
          const {ctrl,input,rig}=h;
          if (view === 'bungalow') {
            const b=h.layout.PLAYER_BUNGALOW;
            view=[b.x,b.y+.08,b.z,b.yaw];
          }
          if (!view) {
            h.setJungleTime('night');
            const {x,z}=h.campfire.seat;
            view=[x,h.terrainHeight(x,z)+.1,z+1,0];
          }
          const [x,y,z,yaw]=view;
          ctrl.rescueTo(ctrl.pos.clone().set(x,y,z));
          input.yaw=yaw; input.pitch=-.17;
          if (rig) rig.initialized=false;
        },[id,views[id]]);
        await p.waitForTimeout(1600);
        const result=await p.evaluate(async()=>{
          const {ctrl,camera,renderer,input,rig}=window.testView;
          const last=camera.position.clone(),q=camera.quaternion.clone(),yaw=input.yaw;
          const start=performance.now();
          let jump=0,turn=0;
          for(let i=0;i<120;i++){
            input.yaw=yaw+Math.sin(i*Math.PI/60)*.84;
            await new Promise(requestAnimationFrame);
            jump=Math.max(jump,last.distanceTo(camera.position));
            turn=Math.max(turn,q.angleTo(camera.quaternion));
            last.copy(camera.position);q.copy(camera.quaternion);
          }
          return {fps:120000/(performance.now()-start),ratio:renderer.getPixelRatio(),jump,turn,
            pos:ctrl.pos.toArray(),mode:ctrl.mode,blend:rig?.indoorBlend};
        });
        console.log(id,JSON.stringify(result));
        await p.screenshot({path:dir+'/'+id+'.jpg',quality:92,scale:'css'});
        fs.writeFileSync(dir+'/'+id+'.json',JSON.stringify(result,null,2));
        if (!(result.jump < .35 && result.turn < .08 && result.blend > .9 && result.ratio >= 1.25))
          throw Error('Indoor camera or resolution regression: '+JSON.stringify(result));
        if(errors.size) throw Error([...errors].join(' '));
      } catch(e) {console.error(id,e.message);process.exitCode=1;}
      finally {await p.close();}
    }
  } finally {await b.close();}
})();


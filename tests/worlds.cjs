// Run python3 serve.py 8001 first. Use a fresh Chrome context for each map.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const run=process.argv[2]||'after';
const maps=process.argv.slice(3);
if(!maps.length&&run==='ground')maps.push('beach');
if(!maps.length)maps.push('la','airport','zoo','shinto','beach','cruise','jungle','resort','city');
const base='http://127.0.0.1:8001/index.html?'+(process.env.MEGAPOLIS_COLD?'coldshaders&':'');
const dir='scratch/worlds-'+run;
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-webgl']});
 try{
 for(const map of maps){
  if(run==='controls'&&map==='city')continue;
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
  const errors=new Set();
  page.on('pageerror',e=>errors.add(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.add(m.text().slice(-460))});
  try {
   await page.addInitScript(()=>{Element.prototype.requestPointerLock=()=>Promise.resolve()});
   const cdp=await page.context().newCDPSession(page);
   await cdp.send('Performance.enable');
   const busy=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;
   const loadStart=Date.now();
   await page.goto(base+(map==='city'?'arrival=avenue':'map='+map),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(id=>window.__activeWorld?.worldId===id,map,{timeout:120000});
   const loadMs=Date.now()-loadStart;
   if(map!=='city'&&await page.locator('#startBtn').isVisible())await page.click('#startBtn',{timeout:12000});
   await page.waitForFunction(()=>['overlay','loader'].every(id=>!document.getElementById(id)?.offsetWidth),null,{timeout:25000});
   await page.waitForTimeout(run==='controls'?1800:run==='motion'?4000:7200);
   const shot=name=>page.screenshot({path:dir+'/'+name+'.jpg',quality:90,scale:'css'});
   if(run==='ground' && map==='beach'){
     const results=await page.evaluate(()=>{
       const {THREE,ctrl,world,terrainLOD,terrainHeight,PIER_X,PIER_Y,PROM_Y}=__beach;
       const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),origin=new THREE.Vector3();
       const targets=world.children.filter(o=>o!==terrainLOD.root);
       let maxError=0,count=0;
       function compare(x,z,y){
         ray.set(origin.set(x,y+3,z),down); ray.far=160;
         const cap=y+.75;
         const terrain=terrainHeight(x,z);
         const hit=ray.intersectObjects(targets,true).find(h=>
           !h.object.userData.isPropMesh&&!h.object.userData.prop?.[h.instanceId]&&h.point.y<=cap);
         const expected=Math.max(terrain<=cap?terrain:-Infinity,hit?.point.y??-Infinity)+.02;
         const actual=ctrl.groundFn(x,z,y+3,y);
         const error=Number.isFinite(expected)?Math.abs(expected-(actual??Infinity)):(actual===null?0:Infinity);
         if(error>.002)throw Error('ground mismatch at '+[x,z,y,expected,actual]);
         maxError=Math.max(error,maxError);count++;
       }
       for(let i=0;i<50;i++){
         compare(-2.2,38-i*1.25,PROM_Y);
         compare(PIER_X+.2,30-i*2.7,PIER_Y);
         compare(-98+i*4.2,34.4,PROM_Y);
       }
       return {count,maxError};
     });
     console.log('ground',results);
     continue;
   }
   if(run==='controls' && map!=='city'){
     await page.keyboard.press('o');
     await page.waitForSelector('#worldPanel:not([hidden])',{timeout:4000});
     const frame=()=>page.evaluate(()=>__activeWorld.postProcessing.renderer.info.render.frame);
     await page.waitForTimeout(100);
     const stopped=await frame();
     await page.waitForTimeout(300);
     assert.equal(await frame(),stopped,'pause must suspend rendering');
     if(map==='la')await shot('settings');
     if(await page.locator('#worldLight').isVisible())
       await page.selectOption('#worldLight',map==='beach'?'sunset':map==='jungle'?'day':'night');
     await page.selectOption('#worldQuality','eco');
     await page.click('#worldResume');
     await page.waitForTimeout(650);
     assert.equal(await page.evaluate(()=>__activeWorld.postProcessing.renderer.getPixelRatio()),.85);
     await page.keyboard.press('o');
     await page.selectOption('#worldQuality','balanced');
     await page.click('#worldPhoto');
     await page.waitForTimeout(300);
     const y=await page.evaluate(()=>__activeWorld.camera.position.y);
     await page.keyboard.down('Space');await page.waitForTimeout(500);await page.keyboard.up('Space');
     assert.ok((await page.evaluate(()=>__activeWorld.camera.position.y))>y+.3);
     await page.keyboard.press('h');
     const views={
       la:[[-6,2,-16],[2,0,-24]],airport:[[35,3,200],[41,2,75]],
       shinto:[[-10,2,22],[-7,.7,35]],beach:[[2,1.8,-20],[0,1,-65]],
       jungle:[[21,12,134],[22,15,149]],cruise:[[19,11,45],[8,11,5]],
       resort:[[6,2.4,-7],[3,.1,-18]]
     };
     if(views[map])await page.evaluate(([pos,target])=>{
       const {camera,input}=__activeWorld;
       camera.position.fromArray(pos); camera.lookAt(...target);
       const e=camera.rotation.clone().reorder('YXZ');input.yaw=e.y;input.pitch=e.x;
     },views[map]);
     await page.waitForTimeout(400);
     await shot(map+'-photo');
     if(map==='la'){
       const png=page.waitForEvent('download',{timeout:4000});
       await page.keyboard.press('Enter');
       assert.match((await png).suggestedFilename(),/\.png$/);
     }
     await page.keyboard.press('p');
     assert.equal(await page.evaluate(()=>document.body.classList.contains('world-photo')),false);
     console.log(map,'pause, profile, photo OK');
     continue;
   }
   if(run==='profile'){
     await cdp.send('Profiler.enable');
     await cdp.send('Profiler.start');
     await page.waitForTimeout(3600);
     const {profile}=await cdp.send('Profiler.stop');
     const counts={},parents=new Map(),nodes=new Map();
     for(const n of profile.nodes){
       nodes.set(n.id,n);
       for(const id of n.children||[])parents.set(id,n.id);
     }
     for(const n of profile.nodes.filter(n=>n.hitCount>60 && n.callFrame.functionName==='intersectTriangle')){
       const stack=[];
       for(let id=n.id;id;id=parents.get(id))stack.push(nodes.get(id).callFrame.functionName);
       console.log(n.hitCount,stack.join(' '));
     }
     for(const {callFrame:f,hitCount:c} of profile.nodes){
       const k=(f.url.split('/').pop()||'')+':'+(f.lineNumber+1)+' '+f.functionName;
       counts[k]=(counts[k]||0)+c;
     }
     console.log(map, Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,24));
     continue;
   }
   if(run==='geometry'){
     console.log(map,await page.evaluate(()=>new Promise(resolve=>{
       const r=__activeWorld.postProcessing.renderer;
       const original=r.renderBufferDirect, results=[];
       r.renderBufferDirect=function(camera,scene,geometry,material,o,...args){
         const start=this.info.render.triangles;
         original.call(this,camera,scene,geometry,material,o,...args);
         const count=this.info.render.triangles-start;
         if(count>4000)results.push([count,material.name||o.name||o.parent?.name||o.type,o.position.toArray().map(Math.round),o.count]);
       };
       requestAnimationFrame(()=>requestAnimationFrame(()=>{
         r.renderBufferDirect=original;
         resolve(results.sort((a,b)=>b[0]-a[0]).slice(0,20));
       }));
     })));
     continue;
   }
   if(run==='reference' && ['beach','la','zoo'].includes(map)){
     await page.evaluate(id=>{
       const {input,ctrl}=__villa;
       input.yaw=Math.PI;input.pitch=-.12;
       if(id==='beach')ctrl.rescueTo(ctrl.pos.clone().setX(0));
     },map);
     await page.waitForTimeout(5000);
   }
   if(run==='motion'){
     await page.keyboard.down('w');
     // Keep the movement in the same frame clock as the survey.
     await page.evaluate(()=>{
       const keys=__activeWorld.input.keys;
       setTimeout(()=>{keys.delete('KeyW');keys.add('ArrowLeft')},2100);
       setTimeout(()=>{keys.delete('ArrowLeft');keys.add('ArrowRight')},3450);
       setTimeout(()=>keys.delete('ArrowRight'),4800);
     });
   }
   const before=await busy(),t=Date.now();
   const row=await page.evaluate(()=>new Promise(resolve=>{
    const {camera,postProcessing:p,scene}=__activeWorld,r=p.renderer;
    const intervals=[],start=performance.now();let prev=start;
    function frame(){
     const now=performance.now();intervals.push(now-prev);prev=now;
     if(now-start<6000)return requestAnimationFrame(frame);
     const objects={};let meshes=0,skins=0;
     scene.traverse(o=>{if(o.isMesh){meshes++;if(o.isSkinnedMesh)skins++; const k=o.parent?.name||o.name||o.material?.name||'-';objects[k]=(objects[k]||0)+1}});
     resolve({fps:+(intervals.length*1000/(now-start)).toFixed(2),p95:+intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)].toFixed(2),
      pr:r.getPixelRatio(),calls:r.info.render.calls,triangles:r.info.render.triangles,...r.info.memory,meshes,skins,
      position:camera.position.toArray().map(Math.round),groups:Object.entries(objects).sort((a,b)=>b[1]-a[1]).slice(0,7),
      lost:r.getContext().isContextLost()});
    }
    requestAnimationFrame(frame);
   }));
   if(run==='motion')await page.keyboard.up('w');
   row.busy=+(100000*(await busy()-before)/(Date.now()-t)).toFixed(2);
   const heap=await cdp.send('Runtime.getHeapUsage');
   row.heapMiB=Math.round(heap.usedSize/1048576);
   row.buffersMiB=Math.round(heap.backingStorageSize/1048576);
   console.log(JSON.stringify({map,loadMs,...row}));
   assert.ok(!row.lost);
   await shot(map);
  }catch(e){errors.add(e.message)}
  finally{
   if(errors.size){console.error(map,[...errors].slice(0,4));process.exitCode=1}
   await page.close();
  }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

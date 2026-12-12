// Run with serve.py 8001 and Playwright installed. Modes: hops, soak, scenes, bench, tour, visibility, walk, skyline.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const mode=process.argv[2] || 'bench';
const origin=process.env.MEGAPOLIS_URL || 'http://127.0.0.1:8001/index.html';
const views={
  carrefour:[[15,3,6],[36,1,-7],[16,0,6]],
  roof:[[-11,157,75],[34,75,-10],[-11,153.134,75]],
  avenue:[[-68,2,2],[-29,2,0],[-68,0,3]],
  suite:[[-54,5.9,12],[-60,5.4,12],[-55,4.2,12]]
};
(async()=>{
  fs.mkdirSync('scratch',{recursive:true});
  const browser=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-webgl']});
  try {
    const hd=mode==='bench'||mode==='tour'||mode==='skyline';
    const page=await browser.newPage({viewport:hd?{width:1440,height:900}:{width:1060,height:595},deviceScaleFactor:hd?2:1});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(-800))}});
    await page.addInitScript(()=>Element.prototype.requestPointerLock=()=>Promise.resolve());
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const cpu=async()=>(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='TaskDuration').value;
    const ratio=process.env.MEGAPOLIS_RATIO;
    const url=origin+'?arrival=avenue&nofps'+(ratio?'&pr='+Number(ratio):hd?'':'&pr=1');
    const ready=()=>page.waitForFunction(()=>window.__player&&window.__population?.ready&&document.getElementById('loader').style.display==='none',null,{timeout:150000});
    const navigate=target=>page.evaluate(u=>window.__navigateToWorld(u),target);
    const pose=name=>page.evaluate(([e,t,a])=>{
      __ctrl.rescueTo(__ctrl.pos.clone().fromArray(a));__tp(...e);__lookAt(...t)
    },views[name]);
    const shot=name=>page.screenshot({path:'scratch/'+mode+'-'+name+'.jpg',quality:92,scale:'css'});
    if (mode==='walk') {
      await page.route('**/main.js?*',async route=>{
        const response=await route.fetch();
        const body=(await response.text()).replace('  animate();','').replace('} // end createWorld',`
          window.walkTest=async()=>{
            const {promenade}=await import('./cityExploration.js');
            let frames=0;
            for(const [id,x,z] of promenade){
              for(let i=0;i<600;i++){
                const dx=x-ctrl.pos.x,dz=z-ctrl.pos.z;
                if(Math.hypot(dx,dz)<.22)break;
                if(i===599)throw Error('Blocked at '+[id,x,z]+' from '+ctrl.pos.toArray());
                input.yaw=Math.atan2(-dx,-dz);
                updatePlayerControls(.05);
                exploration.directions(.05,ctrl.pos,metroService.inside);
                input.endFrame();
                frames++;
              }
            }
            return {frames,stops:promenade.length,mode:ctrl.mode,guide:document.getElementById('cityWalk').value};
          };
        }`);
        await route.fulfill({response,body});
      });
      await page.goto(origin+'?pr=1',{waitUntil:'domcontentloaded'});
      await page.click('#enterBtn',{timeout:150000});
      await page.keyboard.press('o');
      await page.selectOption('#cityWalk','tour');
      await page.click('#cityResume');
      await page.keyboard.down('w');
      const result=await page.evaluate(()=>walkTest());
      console.log(result);
      assert.equal(result.mode,'ground');assert.equal(result.guide,'free');
      assert.deepEqual(errors,[]);
      return;
    }
    await page.addInitScript(()=>{window.initialFetch=window.fetch});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await ready();
    const start=Date.now();
    const samples=[];
    const measure=async i=>{
      await cdp.send('HeapProfiler.collectGarbage');
      const h=await cdp.send('Runtime.getHeapUsage');
      const info=await page.evaluate(()=>({ ...__renderer.info.memory,programs:__renderer.info.programs.length,
        lost:__renderer.getContext().isContextLost(),canvases:document.querySelectorAll('#app canvas').length }));
      assert.equal(info.lost,false);assert.equal(info.canvases,1);
      const row={i,s:Math.round((Date.now()-start)/1000),heapMiB:Math.round(h.usedSize/1048576),
        buffersMiB:Math.round(h.backingStorageSize/1048576),...info};
      console.log(JSON.stringify(row));
      samples.push(row);
    };
    if(mode==='hops'){
      for(let i=0;i<=10;i++){
        if(i){await navigate(origin+'?map=la');await page.waitForTimeout(1000);await navigate(url);await ready()}
        await pose('roof');await page.waitForTimeout(3000);await measure(i);
      }
    } else if(mode==='soak'){
      let i=0;
      while(Date.now()-start<1800000){
        for(const view of Object.keys(views)){await pose(view);await page.waitForTimeout(15000)}
        await measure(++i);
      }
    } else if(mode==='scenes'){
      for(const map of ['la','airport','zoo','shinto','beach','cruise','jungle','resort']){
        await navigate(origin+'?map='+map);
        await page.waitForTimeout(2500);
        const info=await page.evaluate(()=>[__activeWorld.worldId,__sceneManager.renderer.getContext().isContextLost()]);
        if(map==='resort') await page.evaluate(()=>__resort.galleryReady.then(()=>true));
        assert.ok(await page.evaluate(()=>window.fetch===window.initialFetch),'World overrode window.fetch');
        console.log(map,info);assert.equal(info[0],map);assert.equal(info[1],false);await shot(map);
      }
      await navigate(url);await ready();await measure('back');
    } else if(mode==='tour'){
      const key=k=>page.keyboard.press(k);
      const open=async()=>{
        await key('o');
        await page.waitForSelector('#pause.show');
        await page.waitForTimeout(380);
      };
      await page.waitForTimeout(1500);
      await shot('start');
      const position=()=>page.evaluate(()=>__ctrl.pos.toArray());
      const initial=await position();
      await page.keyboard.down('w');
      await page.waitForTimeout(420);
      await page.keyboard.up('w');
      assert.ok(Math.abs((await position())[0]-initial[0])>.15);
      await open();
      const paused=await page.evaluate(()=>__renderer.info.render.frame);
      await shot('pause');
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(()=>__renderer.info.render.frame),paused);
      await page.selectOption('#cityWalk','tour');
      await page.selectOption('#cityQuality','balanced');
      await page.click('#cityResume');
      await page.waitForSelector('#cityGuide:not([hidden])');
      await pose('carrefour');
      await page.waitForTimeout(1500);
      await shot('guide');
      for(const [name,minutes,weather,profile] of [['night',1320,'clear','balanced'],['day',720,'clear','ultra'],
        ['dusk',1110,'overcast','eco'],['rain',1300,'rain','auto']]){
        await open();
        await page.selectOption('#cityWalk','free');
        await page.selectOption('#cityWeather',weather);
        await page.selectOption('#cityQuality',profile);
        await page.locator('#cityTime').fill(String(minutes));
        await page.click('#cityResume');
        await page.waitForTimeout(name==='rain'?8500:2300);
        await shot(name);
        console.log(name,await page.evaluate(()=>[__renderer.getPixelRatio(),__renderer.toneMappingExposure]));
      }
      const before=await position();
      await key('p');
      await page.waitForSelector('body.photo');
      const cameraBefore=await page.evaluate(()=>__camera.position.y);
      await page.keyboard.down('Space');
      await page.waitForTimeout(500);
      await page.keyboard.up('Space');
      assert.ok(await page.evaluate(()=>__camera.position.y)>cameraBefore+.3);
      await key('h');await key('Equal');
      await shot('photo');
      const download=page.waitForEvent('download',{timeout:10000});
      await key('Enter');
      await (await download).saveAs('scratch/city-photo.png');
      await key('p');
      await page.waitForSelector('body:not(.photo)');
      assert.ok(Math.abs((await position())[0]-before[0])<.01);
      await measure('tour');
    } else if(mode==='visibility'){
      const counts=await page.evaluate(async views=>{
        const T=await import('three');
        const native=T.BatchedMesh.prototype.onBeforeRender;
        const eye=__camera.clone();
        let tested=0, items=0;
        for (const [pos,target] of Object.values(views)) {
          eye.position.fromArray(pos);eye.lookAt(...target);eye.updateMatrixWorld();
          __world.traverse(mesh=>{
            if(!mesh.isBatchedMesh || mesh.onBeforeRender===native || mesh.sortObjects)return;
            const draw=method=>{
              mesh._visibilityChanged=true;
              method.call(mesh,__renderer,__world,eye,mesh.geometry,mesh.material);
              const ids=mesh._indirectTexture.image.data;
              const pairs=[];
              for(let i=0;i<mesh._multiDrawCount;i++)
                pairs.push([ids[i],mesh._multiDrawStarts[i],mesh._multiDrawCounts[i]].join('/'));
              return pairs.sort().join(',');
            };
            const reference=draw(native), actual=draw(mesh.onBeforeRender);
            if(actual!==reference)throw new Error('Batch differs: '+mesh.material.name);
            tested++;items+=mesh._multiDrawCount;
          });
        }
        return {tested,items};
      },views);
      console.log(counts);assert.ok(counts.tested>0&&counts.items>0);
    } else if(mode==='bench'||mode==='skyline'){
      const skyline=mode==='skyline';
      views.panorama=[[-11,175,75],[34,145,-10],[-11,153.134,75]];
      for(let pass=0;pass<(skyline?1:3);pass++) for(const name of skyline?['panorama']:['carrefour','roof']){
        await pose(name);await page.waitForTimeout(5500);
        const t=Date.now(),before=await cpu();
        const stats=await page.evaluate(()=>new Promise(resolve=>{
          const frames=[],times=[];let prev=performance.now(),from=prev;
          function next(){
            const now=performance.now();frames.push(now-prev);times.push(__population.lastCPU);prev=now;
            if(now-from<6000)return requestAnimationFrame(next);
            const p95=a=>a.sort((a,b)=>a-b)[Math.ceil(.95*a.length)-1];
            resolve({fps:frames.length*1000/(now-from),p95:p95(frames),populationP95:p95(times),
              pr:__renderer.getPixelRatio(),bloomWidth:__postProcessing.bloomPass.renderTargetBright.width,
              ...__renderer.info.memory,...__renderer.info.render});
          }
          requestAnimationFrame(next);
        }));
        console.log(JSON.stringify({name,pass,...stats,busy:100000*(await cpu()-before)/(Date.now()-t)}));
        if(!pass)await shot(name);
      }
    }
    else throw new Error('Unknown test mode '+mode);
    if (mode==='hops'||mode==='soak') {
      // Ignore initial shader compilation and activation of the second world's cache.
      const warm=samples[2], end=samples.at(-1);
      assert.ok(end.heapMiB<warm.heapMiB+30, 'JS heap keeps growing after warm-up');
      assert.ok(end.buffersMiB<warm.buffersMiB+64, 'Buffer storage keeps growing after warm-up');
      assert.ok(end.geometries<warm.geometries+65 && end.textures<warm.textures+90);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

"""Exercise actual traffic actors, crossings, airborne lanes and character rigs."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome',args=['--ignore-gpu-blocklist','--enable-webgl'])
    page = browser.new_page(viewport={'width':1060,'height':595})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: print(m.type,m.text[:300],flush=True) if m.type=='error' or '[Megalopolis]' in m.text else None)
    page.add_init_script('Element.prototype.requestPointerLock=()=>Promise.resolve()')
    def instrument(route):
        main = (root/'main.js').read_text().replace('  animate();','  /* Manual simulation for deterministic traffic tests. */')
        route.fulfill(content_type='application/javascript', body=main.replace('} // end createWorld',
        '\nwindow.qa={THREE,scene,camera,population,groundAt,heroSkyscrapers,postProcessing,csm,skyDome,updateLightZones,updateStreetLights,updateBuildingDetailVisibility};}'))
    page.route('**/main.js?*',instrument)
    page.goto('http://127.0.0.1:8001/index.html?arrival=avenue&pr=1&debug=mem',wait_until='domcontentloaded')
    page.wait_for_function('window.qa',timeout=180000)
    results=page.evaluate("""() => {
      const {THREE:T,population:p,camera,groundAt,heroSkyscrapers}=qa;
      const results=[];
      function check(name,ok,value){results.push({name,ok:Boolean(ok),value});}
      const player=new T.Vector3(-50,0,5), away=new T.Vector3(15,2,9);
      camera.position.set(-50,2,5); camera.lookAt(-26,1,0); camera.updateMatrixWorld(true);
      const step=(n,who=away)=>{for(let i=0;i<n;i++)p.update(1/30,who,camera,false);};
      check('bounded active population',p.cars.length<=12 && p.cars.length>=6 && p.air.length===8 && p.people.length<=24 && p.people.length>=12,
        [p.cars.length,p.air.length,p.people.length]);
      const skins=new Set();for(const a of p.people)a.group.traverse(o=>{if(o.isSkinnedMesh)skins.add(o.geometry.uuid);});
      check('varied rigged bodies',skins.size>=5,skins.size);
      check('six distinct GLB appearances',new Set(p.people.map(a=>a.cast)).size===6, new Set(p.people.map(a=>a.cast)).size);
      const car=p.cars.find(c=>c.lane===0 && c.position.x < -64);
      step(8);car.track.sample(car.distance+11,player,new T.Vector3());
      step(180,player);
      check('car stops before player',car.speed<.15 && car.position.distanceTo(player)>=car.half, [car.speed,car.position.distanceTo(player)]);
      const parked=car.distance;
      step(120);
      check('car resumes once player leaves',car.distance>parked+2,[parked,car.distance]);
      const red=[false,false], green=[false,false], crossings=new Set();
      let minCarGap=Infinity, minWaitingPedGap=Infinity, conflict=0,contact=null;
      for(let i=0;i<3600;i++){
        p.update(1/30,away,camera,false);
        for(const rider of p.people)if(rider.crossings>0)crossings.add(rider.route);
        for(const c of p.cars)for(const z of c.track.zones){
          const d=z.start-c.half-c.distance;
          if(d>0&&d<1.2&&c.speed<.15)red[c.lane]=true;
          if(d<0&&d>-3&&c.speed>1)green[c.lane]=true;
        }
        for(let j=0;j<p.cars.length;j++)for(const other of p.cars.slice(j+1)){
          const a=p.cars[j];if(a.offstage || other.offstage || a.direction.dot(other.direction)<.8)continue;
          const along=a.position.distanceTo(other.position)-a.half-other.half;
          if(along<minCarGap)minCarGap=along;
        }
        for(let j=0;j<p.people.length;j++)for(const other of p.people.slice(j+1)){
          const a=p.people[j];
          if(a.track!==other.track || a.sign!==other.sign || a.speed>.15 || other.speed>.15)continue;
          minWaitingPedGap=Math.min(minWaitingPedGap,Math.abs(a.distance-other.distance));
        }
        for(const a of p.cars)if(!a.offstage)for(const w of p.people){
          const dx=w.position.x-a.position.x,dz=w.position.z-a.position.z;
          if(Math.abs(dx*a.direction.x+dz*a.direction.z)<a.half-.05 &&
             Math.abs(dx*a.direction.z-dz*a.direction.x)<.87){
            conflict++;contact??=[a.lane,w.route,...a.position.toArray(),...w.position.toArray()];}
        }
      }
      check('both traffic approaches stop and clear their signals',red.every(Boolean)&&green.every(Boolean),{red,green});
      check('walkers reach opposite sidewalks',crossings.has(0)&&crossings.has(2),[...crossings]);
      check('following and merging retain clearance',minCarGap>=3,minCarGap);
      check('pedestrian queues keep personal space',
        Number.isFinite(minWaitingPedGap)&&minWaitingPedGap>=1.4,minWaitingPedGap);
      check('no car body crosses a walker',conflict===0,{conflict,contact});
      const badFeet=[];
      for(const a of p.people){
        const {x,y,z}=a.position;const floor=groundAt(x,z,2,0,0);
        if(floor===null || Math.abs(floor-y)>.16)badFeet.push([x,y,z,floor]);
      }
      check('pedestrian origins supported by actual city surfaces',!badFeet.length,badFeet);
      // Put the player directly ahead of a moving pedestrian on an open
      // stretch and observe the full pass, including return to the path.
      const walker=p.people.find(a=>a.route===1);
      walker.sign=1;walker.distance=walker.track.nearest(-47.5,5);walker.speed=1.2;
      walker.track.sample(walker.distance,walker.position,walker.direction);
      walker.track.sample(walker.distance+2.4,player,new T.Vector3());
      const start=walker.distance;let gap=Infinity,side=0;
      for(let i=0;i<200;i++){p.update(1/30,player,camera,false);
        gap=Math.min(gap,walker.position.distanceTo(player));side=Math.max(side,Math.abs(walker.side));}
      check('pedestrian steers past a stationary player',walker.distance>start+3 && gap>.46 && side>.35,
        {progress:walker.distance-start,gap,side});
      // Inspect the deformed shoe geometry on the near rig, not just the
      // object origin used by the route sampler.
      const shoe=new T.Vector3();let minSole=Infinity;
      camera.position.copy(walker.position).add(new T.Vector3(2,1.6,2));camera.lookAt(walker.position);
      step(1);walker.model.updateWorldMatrix(true,true);
      walker.group.traverse(m=>{if(!m.isSkinnedMesh)return;for(let i=0;i<m.geometry.attributes.position.count;i++){
        m.getVertexPosition(i,shoe).applyMatrix4(m.matrixWorld);minSole=Math.min(minSole,shoe.y);}});
      check('animated shoe reaches the pavement',Math.abs(minSole-walker.position.y)<.095,
        {sole:minSole,path:walker.position.y});
      let invalidAir=0;
      const point=new T.Vector3(),dir=new T.Vector3();
      for(const a of p.air)for(let d=0;d<a.track.length;d+=2){
        a.track.sample(d,point,dir);
        for(const {bounds:b} of heroSkyscrapers){
          if(point.y<b.min.y-7 || point.y>b.max.y+9)continue;
          if(point.x>b.min.x-5 &&point.x<b.max.x+5 &&point.z>b.min.z-5&&point.z<b.max.z+5)invalidAir++;
        }
      }
      check('all flight corridors clear tower envelopes',invalidAir===0,invalidAir);
      check('memory diagnostic includes population cost',p.diagnostic().includes('CPU p95'),p.diagnostic());
      return results;
    }""")
    print(json.dumps(results,indent=2),flush=True)
    if os.environ.get('MEGAPOLIS_SHOTS'):
        out=Path(os.environ['MEGAPOLIS_SHOTS'])
        out.mkdir(parents=True,exist_ok=True)
        for name,eye,target in [('suite-street',[-51,1.85,5.2],[-30,1.1,-.6]),('crosswalk',[17,2.2,4],[27,1,-4]),('flying',[8,61,25],[30,62,-5])]:
            page.evaluate("""([eye,target])=>{
              const {camera,population,postProcessing,csm,skyDome}=qa;
              camera.position.fromArray(eye);camera.lookAt(...target);camera.updateMatrixWorld(true);
              for(let i=0;i<5;i++)population.update(1/30,camera.position,camera,false);
              skyDome.position.copy(camera.position);qa.updateLightZones();qa.updateStreetLights();qa.updateBuildingDetailVisibility();csm.update();postProcessing.render(1/30);
              for(const id of ['menu','loader','stats','fade'])document.getElementById(id).style.display='none';
              const hud=document.querySelector('[id*="memory" i]');if(hud)hud.style.display='none';
            }""",[eye,target])
            page.screenshot(path=str(out/(name+'.jpg')),type='jpeg')
    if os.environ.get('MEGAPOLIS_TRAVEL_TEST'):
        # Use the normal in-memory map transition and persistent renderer.
        page.evaluate("() => window.__navigateToWorld('index.html?map=la')")
        page.wait_for_function("typeof window.__population==='undefined' && window.__activeWorld?.worldId==='la'",timeout=180000)
        page.evaluate("() => window.__navigateToWorld('index.html?arrival=avenue')")
        page.wait_for_function("window.__population?.ready && window.__activeWorld?.worldId==='city'",timeout=180000)
        counts=page.evaluate("() => [__population.cars.length,__population.air.length,__population.people.length]")
        assert counts==[8,8,16],counts
        print('SPA Megalopolis → villa → Megalopolis',counts,flush=True)
    browser.close()
    assert not errors,errors
    assert all(r['ok'] for r in results), [r for r in results if not r['ok']]

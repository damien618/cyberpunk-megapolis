"""Exercise the real city controller, raycasts and apartment envelope.

Run: python3 tests/level7_integration.py (starts a temporary local server).
Screenshots and the detailed report are written to scratch/.
"""
import base64
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'scratch'
OUT.mkdir(exist_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128


server = Server(('127.0.0.1', 0), partial(Handler, directory=str(ROOT)))
Thread(target=server.serve_forever, daemon=True).start()
PORT = os.environ.get('CYBERPUNK_PORT', str(server.server_port))

with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.environ.get('PLAYWRIGHT_CHANNEL'), headless=True, args=['--ignore-gpu-blocklist', '--enable-webgl'])
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: print(msg.text, flush=True) if msg.type == 'error' or '[build]' in msg.text else None)

    def instrument(route):
        source = (ROOT / 'main.js').read_text().replace('  animate();', '  /* Manual render in regression test. */')
        # Keep named furniture for mesh-clearance probes before render batching.
        source = source.replace('mergeStaticAssembly(level7.interiorGroup, {',
            'const furnitureGeometry = level7.interiorGroup.clone(true);\n'
            'furnitureGeometry.updateMatrixWorld(true);\nmergeStaticAssembly(level7.interiorGroup, {')
        source = source.replace('} // end createWorld', '') + '''\nwindow.__level7Test = {THREE, scene, world, bw, level7, furnitureGeometry, ctrl, rig, input, camera, renderer,
          groundAt, castRay, collisionWorld, players, updateTravelInteraction, leaveApartmentFurniture,
          get chosen(){return chosen}, get phase(){return phase},
          get activeFurnitureInteraction(){return activeFurnitureInteraction}};'''
        route.fulfill(content_type='text/javascript', body=source+'\n}')

    page.route('**/main.js?*', instrument)
    page.goto(f'http://127.0.0.1:{PORT}/index.html?arrival=apartment', wait_until='domcontentloaded')
    page.wait_for_function('!!window.__level7Test', timeout=180000, polling=100)
    print('City loaded', flush=True)
    page.evaluate("window.__startGame('girl')")
    page.wait_for_timeout(100)
    report = page.evaluate('''async () => {
      const c = window.__level7Test, T = c.THREE, results = [];
      c.scene.updateMatrixWorld(true);
      const check = (name, ok, detail) => results.push({name, ok, detail});
      const reset = pos => { c.ctrl.rescueTo(new T.Vector3(...pos)); c.ctrl.mode = 'ground'; };
      const standAt = pos => {
        reset(pos);
        c.ctrl.pos.y = c.ctrl.prevY = pos[1];
      };
      const chargingPavers = c.collisionWorld.children.filter(mesh =>
        mesh.userData.prefab?.startsWith('CP_Sidewalk'));
      for (const [x, z] of [[-54.35, 3.68], [-47.85, 2.68], [-43.85, 3.68], [-40.35, 4.18]]) {
        const probe = new T.Raycaster(new T.Vector3(x, .12, z), new T.Vector3(0, -1, 0), 0, .2);
        const surfaces = probe.intersectObjects(chargingPavers, false).map(hit => hit.point.y);
        check(`charging bay has one visible paving surface at ${x}, ${z}`,
          surfaces.length > 0 && Math.abs(surfaces[0]) < .001 &&
          surfaces.slice(1).every(y => y < -.01), surfaces);
      }
      const chargingHeights = [-54.35, -49.35, -43.85, -40.35].map(x => c.groundAt(x, 1.18, 1, 0, 0));
      check('charging bay infill still supports the player above the road',
        chargingHeights.every(y => Math.abs(y + .02) < .001), chargingHeights);
      const streetSurfaces = c.collisionWorld.children.filter(mesh =>
        /^CP_(Sidewalk_|Curbstone_|Road_[248]x)/.test(mesh.userData.prefab ?? '') ||
        (mesh.userData.prefab === 'CP_Slums_Pack_100x100_01' && mesh.material?.name === 'CP_Deck'));
      for (const [name, x, z, y, supportY = y] of [
        ['vending machines', -25.5, 3.95, 0],
        ['pavement at the vending-machine corner', -13.75, 3.925, 0],
        ['curb cut', 20.374, 4, 0],
        ['east sidewalk', 56.54, 14.648, 0],
        ['south sidewalk', -25.229, 66.771, 0],
        ['sidewalk over the concrete deck', 72.667, -40.333, 0],
        ['east asphalt junction', 98.082, 4.459, -.1],
        ['south asphalt junction beneath the platform', -4.25, -36.028, -.1, .2],
      ]) {
        const probe = new T.Raycaster(new T.Vector3(x, y + .09, z), new T.Vector3(0, -1, 0), .085, .095);
        const topFaces = probe.intersectObjects(streetSurfaces, false);
        const support = c.groundAt(x, z, y + .9, y, y);
        check(`${name} has a single surface at the original height`, topFaces.length === 1,
          topFaces.map(hit => [hit.object.userData.prefab, hit.instanceId, hit.point.y]));
        check(`${name} supports the player near street level`, support !== null &&
          Math.abs(support - supportY) < .12, support);
      }
      for (const name of ['CP_Road_Markings', 'CP_Metal_Pedestrian']) {
        const markings = c.collisionWorld.children.filter(mesh => mesh.material?.name === name);
        check(`${name} has its own depth bias`, markings.length > 0 &&
          markings.every(mesh => mesh.material.polygonOffset && mesh.material.polygonOffsetUnits < 0),
          markings.length);
      }
      const direction = new T.Vector3();
      let sprint = false;
      const input = {pressed: () => false, down: k => k === 'KeyW' || (sprint && k === 'ShiftLeft'),
        moveVector: v => v.copy(direction)};
      const step = dt => c.ctrl.update(dt, input, Math.atan2(-direction.x, -direction.z), direction);
      const walk = (target, dt = 1/30) => {
        for (let i = 0; i < 180; i++) {
          direction.set(target[0] - c.ctrl.pos.x, 0, target[2] - c.ctrl.pos.z);
          if (direction.length() < .18) break;
          direction.normalize(); step(dt);
        }
        return Math.hypot(c.ctrl.pos.x-target[0], c.ctrl.pos.z-target[2]) < .25
          && Math.abs(c.ctrl.pos.y-target[1]) < .25;
      };

      // Walk off the east road onto the lower district deck, then climb back.
      standAt([202, -.16, 15]);
      for (const [name, target] of [
        ['descend the east road shoulder', [218, -.412, 15]],
        ['return from the district deck', [202, -.16, 15]],
      ]) check(name, walk(target) && c.ctrl.mode === 'ground', c.ctrl.pos.toArray());

      // Every intended route stays usable, including the previously unsupported threshold.
      reset([-48, .02, 7.7]);
      for (const [name, target] of [
        ['up the stairs', [-48,4.22,15.05]],
        ['left into the corridor', [-53.9,4.22,15.05]],
        ['through door 704', [-53.9,4.22,13.4]],
        ['into the apartment', [-54.5,4.22,12.5]],
        ['back through door 704', [-53.9,4.22,15.05]],
        ['back to the landing', [-48,4.22,15.05]],
        ['down the stairs', [-48,.02,7.7]],
      ]) check(name, walk(target), c.ctrl.pos.toArray());

      const prompt = document.getElementById('furniturePrompt');
      const entry = c.level7.entryDoor;
      const entryLeaf = c.level7.interiorGroup.getObjectByName('Level7_EntranceDoor');
      const entryRay = () => c.castRay(new T.Vector3(-54.05, 5.3, 13.65),
        new T.Vector3(0, 0, 1), 0.9);
      const useEntry = (click = false) => {
        c.updateTravelInteraction(1/60);
        if (click) prompt.click();
        else c.input.justPressed.add('KeyE');
        c.updateTravelInteraction(1/60);
        c.input.endFrame();
      };
      const settleEntry = () => {
        for (let i = 0; i < 40; i++) c.updateTravelInteraction(1/60);
      };

      standAt([-54.05, 4.22, 13.08]);
      c.updateTravelInteraction(1/60);
      check('suite entrance starts open and offers to close from inside', entry.isOpen() &&
        !entryRay() && prompt.textContent === 'E · Fermer la porte de la suite 704', prompt.textContent);
      standAt([-54.05, 4.22, 11.6]);
      useEntry();
      for (let i = 0; i < 8; i++) c.updateTravelInteraction(1/60);
      check('suite entrance swings progressively', entry.moving() &&
        entryLeaf.parent.rotation.y > -Math.PI && entryLeaf.parent.rotation.y < -Math.PI / 2,
        entryLeaf.parent.rotation.y);
      settleEntry();
      check('closed suite entrance has a swept-ray surface', !entry.isOpen() &&
        Math.abs((entryRay()?.point.z ?? 0) - 14.092) < .02, entryRay()?.point.toArray());
      check('closed entrance blocks the walk out', !walk([-54.05, 4.22, 15.05]) &&
        c.ctrl.pos.z < 13.72, c.ctrl.pos.toArray());
      standAt([-54.05, 4.22, 15.05]);
      check('closed entrance blocks the walk in', !walk([-54.05, 4.22, 12.75]) &&
        c.ctrl.pos.z > 14.53, c.ctrl.pos.toArray());
      standAt([-54.05, 4.22, 15.05]);
      useEntry();
      settleEntry();
      check('E opens the suite entrance from the corridor', entry.isOpen() && !entryRay() &&
        walk([-54.05, 4.22, 13.08]), c.ctrl.pos.toArray());
      standAt([-54.05, 4.22, 14.13]);
      useEntry();
      settleEntry();
      check('suite entrance waits while the player occupies the threshold',
        entry.isOpen() && entry.moving() && !entryRay() &&
        document.getElementById('msg').textContent.includes('se fermera'),
        entryLeaf.parent.rotation.y);
      const backedAway = walk([-54.05, 4.22, 10.85]);
      settleEntry();
      check('one command closes the suite entrance after backing out of its interaction range',
        backedAway && !entry.inReach(c.ctrl.pos) && !entry.isOpen() && !entry.moving() && !!entryRay(),
        c.ctrl.pos.toArray());
      standAt([-54.05, 4.22, 15.05]);
      useEntry(true);
      settleEntry();
      check('suite entrance can be reopened from the corridor with the prompt', entry.isOpen() && !entryRay(),
        prompt.textContent);
      standAt([-54.05, 4.22, 11.6]);
      useEntry();
      settleEntry();
      check('E closes the suite entrance from inside when the swing is clear', !entry.isOpen() && !!entryRay(),
        prompt.textContent);
      useEntry();
      settleEntry();
      check('E reopens the suite entrance from inside', entry.isOpen() && !entryRay(), prompt.textContent);

      const fridge = c.level7.interiorGroup.getObjectByName('Level7_KitchenetteFridge');
      const microwave = c.level7.interiorGroup.getObjectByName('Level7_KitchenetteMicrowaveDoor');
      const water = c.level7.interiorGroup.getObjectByName('Level7_KitchenetteWater');
      const kitchenSpot = [-52.84, 4.22, 8.09];
      const aimKitchen = pitch => {
        c.input.yaw = -Math.PI / 2;
        c.input.pitch = pitch;
        c.updateTravelInteraction(1/60);
      };
      const tickKitchen = (frames = 30) => {
        for (let i = 0; i < frames; i++) c.updateTravelInteraction(1/60);
      };
      const useKitchen = (repeat = false) => {
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyE', repeat}));
        c.updateTravelInteraction(1/60);
        c.input.endFrame();
        window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyE'}));
      };
      const rayAcrossFridgeDoor = () => c.castRay(new T.Vector3(-52, 4.58, 8.15),
        new T.Vector3(0, 0, -1), 0.5);
      standAt(kitchenSpot);
      aimKitchen(-0.7);
      check('looking down shows the fridge action', prompt.textContent === 'E · Ouvrir le mini-frigo',
        prompt.textContent);
      useKitchen();
      tickKitchen(8);
      check('fridge door swings progressively', fridge.parent.rotation.y < -0.3 &&
        fridge.parent.rotation.y > -1.3, fridge.parent.rotation.y);
      tickKitchen();
      check('open fridge door has collision', Math.abs(fridge.parent.rotation.y + Math.PI / 2) < .001 &&
        Boolean(rayAcrossFridgeDoor()), fridge.parent.rotation.y);

      aimKitchen(0.3);
      useKitchen();
      tickKitchen();
      check('looking up and pressing E opens only the microwave',
        Math.abs(microwave.parent.rotation.y + Math.PI / 2) < .001 &&
        fridge.parent.rotation.y < -1.5 && !water.visible &&
        prompt.textContent === 'E · Fermer le micro-ondes', prompt.textContent);
      aimKitchen(0);
      useKitchen();
      const rippleStart = water.children[1].scale.x;
      tickKitchen(6);
      useKitchen(true);
      check('tap shows flowing water and ignores held-key repeat', water.visible &&
        water.children[1].scale.x !== rippleStart && prompt.textContent === 'E · Couper l’eau',
        prompt.textContent);
      useKitchen();
      check('pressing E again stops the water', !water.visible && prompt.textContent === 'E · Ouvrir le robinet',
        prompt.textContent);

      check('walk past both open appliance doors',
        walk([-52.84, 4.22, 7.88]) && walk([-53.05, 4.22, 9.12]), c.ctrl.pos.toArray());
      standAt(kitchenSpot);
      aimKitchen(0.3);
      useKitchen();
      tickKitchen();
      aimKitchen(-0.7);
      useKitchen();
      tickKitchen();
      check('E closes both doors and clears the fridge swing collider',
        microwave.parent.rotation.y === 0 && fridge.parent.rotation.y === 0 && !rayAcrossFridgeDoor(),
        [microwave.parent.rotation.y, fridge.parent.rotation.y]);

      standAt([-52.16, 4.22, 8.09]);
      aimKitchen(-0.95);
      useKitchen();
      tickKitchen();
      check('fridge stays closed when the player blocks the swing',
        fridge.parent.rotation.y === 0 && document.getElementById('msg').textContent.includes('Reculez'),
        fridge.parent.rotation.y);
      standAt([-55, 4.22, 8.09]);
      aimKitchen(-0.5);
      useKitchen();
      check('kitchenette cannot be operated out of reach', fridge.parent.rotation.y === 0 &&
        !prompt.textContent.includes('mini-frigo'), prompt.textContent);

      // Full route through the bathroom mouth, past the WC and around the
      // glass screen, then back out. All points share the original floor.
      reset([-54.45,4.22,12.9]);
      const door=c.level7.bathroom.door;
      const doorPrompt=document.getElementById('furniturePrompt');
      const tickDoor=()=>{ for(let i=0;i<36;i++) c.updateTravelInteraction(1/60); };
      const useDoor=(method)=>{
        c.updateTravelInteraction(1/60);
        if(method==='click') doorPrompt.click(); else c.input.justPressed.add('KeyE');
        c.updateTravelInteraction(1/60);
        c.input.endFrame();
        tickDoor();
      };
      const throughDoor=()=>c.castRay(new T.Vector3(-54.85,5.3,12.88),new T.Vector3(-1,0,0),1.0);
      check('closed door blocks the opening',!!throughDoor(),throughDoor()?.point.toArray());
      const wallHit=c.castRay(new T.Vector3(-58.65,5.3,11.5),new T.Vector3(0,0,1),1.3);
      check('bed partition reaches the west wall',wallHit && Math.abs(wallHit.point.z-12.08)<.01,
        wallHit?.point.toArray());
      // Probe both sides of the join, including the strip that used to draw
      // the slats and the painted jamb at the same depth.
      const joinFaceCounts = [-55.60, -55.56, -55.46].map(x => {
        const ray = new T.Raycaster(new T.Vector3(x, 6.45, 11.7), new T.Vector3(0, 0, 1), 0, 0.5);
        return ray.intersectObjects(c.level7.collisionMeshes, false)
          .filter(hit => Math.abs(hit.point.z - 12.08) < 0.001).length;
      });
      check('bed partition and bathroom jamb form one continuous front face',
        joinFaceCounts.every(count => count === 1), joinFaceCounts);
      walk([-56.2,4.22,12.88]);
      check('closed door blocks walking',c.ctrl.pos.x> -55.12,c.ctrl.pos.toArray());
      reset([-54.45,4.22,12.9]);useDoor('click');
      check('open door clears the passage',door.isOpen() && !throughDoor(),throughDoor()?.distance);
      reset([-55.5,4.22,12.88]);useDoor('key');
      check('closing waits for a clear threshold',door.isOpen(),c.ctrl.pos.toArray());
      check('walk inside through the open door',walk([-56.17,4.22,12.87]),c.ctrl.pos.toArray());
      useDoor('key');
      check('door closes from inside',!door.isOpen() && !!throughDoor(),doorPrompt.textContent);
      useDoor('key');
      check('door reopens from inside',door.isOpen() && !throughDoor(),doorPrompt.textContent);
      reset([-54.45,4.22,12.9]);
      for (const [x,z] of [[-55.6,12.85],[-57.26,12.972],[-57.26,13.46],[-58.68,13.46],
                           [-57.26,13.46],[-57.26,12.972],[-55.6,12.85],[-54.45,12.9]]) {
        check(`bathroom walk to ${x}, ${z}`,walk([x,4.22,z]),c.ctrl.pos.toArray());
      }
      useDoor('click');
      check('door closes again after exit',!door.isOpen() && !!throughDoor(),doorPrompt.textContent);
      reset([-57.25,4.22,12.84]);c.updateTravelInteraction(1/60);
      check('bed prompt stays on bedroom side',!doorPrompt.classList.contains('show'),doorPrompt.textContent);
      for (const [name,start,dir,blocked] of [
        ['shower screen',[-58.68,4.22,12.80],[1,0,0],p=>p.x<=-58.39 && p.x> -58.48],
        ['washbasin',[-57.64,4.22,13.40],[0,0,-1],p=>p.z>=12.95 && p.z<12.99],
        ['wall-hung WC',[-56.60,4.22,12.78],[0,0,1],p=>p.z<=13.01 && p.z>12.90],
      ]) {
        reset(start); direction.set(...dir);
        for(let i=0;i<60;i++)step(1/30);
        check(name+' stops the player',blocked(c.ctrl.pos),c.ctrl.pos.toArray());
      }
      reset([-57.48,4.22,12.86]);
      c.rig.initialized=false;c.rig.collT=1;c.rig.blendT=0;
      const screen=c.level7.collisionMeshes.find(m=>m.name==='Level7_ShowerScreen');
      const wc=c.level7.collisionMeshes.find(m=>m.name==='Level7_WC_Collision');
      const solids=[screen,wc].map(m=>new T.Box3().setFromObject(m));
      const clearances=[13.99-solids[0].max.z, solids[1].min.z-12.30, solids[1].min.x-solids[0].max.x];
      check('1.05 m clear at shower, WC and turn',Math.min(...clearances)>=1.05,clearances);
      const basinBounds=new T.Box3().setFromObject(c.level7.collisionMeshes.find(m=>m.name==='Level7_Washbasin_Collision'));
      // The two fixtures are staggered on opposite walls. The narrowest
      // point between their physical footprints is now corner to corner.
      const wcGap=Math.hypot(solids[1].min.x-basinBounds.max.x,solids[1].min.z-basinBounds.max.z);
      const bowl=new T.Box3().setFromObject(c.furnitureGeometry.getObjectByName('Level7_Washbasin'));
      check('entire ceramic bowl projects from finished tile',bowl.min.z>=12.296 &&
        bowl.max.z-12.296>0.24,{back:bowl.min.z,front:bowl.max.z});
      check('basin and mirror clear entrance, WC and shower screen',
        wcGap>=1.05 && -55.58-basinBounds.max.x>=1.05 &&
        basinBounds.min.x>solids[0].max.x && Math.abs(bowl.getCenter(new T.Vector3()).x-
          c.level7.bathroom.mirror.position.x)<0.001,{wcGap});
      let cameraClear=true;
      for(let i=0;i<=240;i++){
        c.rig.update(1/60,{yaw:2*Math.PI*i/240,pitch:-.06},c.ctrl);
        cameraClear &&= solids.every(b=>!b.containsPoint(c.camera.position));
      }
      check('camera turns in bathroom clear of fixtures',cameraClear,c.camera.position.toArray());

      // Walk/sprint into the end wall at normal and worst supported frame times.
      for (const dt of [1/60, 1/30, .05]) for (const running of [false,true]) {
        reset([-48,4.22,14.8]); sprint=running; direction.set(0,0,1);
        for(let i=0;i<90;i++) step(dt);
        check(`landing blocks ${running?'sprint':'walk'} at ${Math.round(1/dt)} fps`,
          c.ctrl.pos.z <= 15.54 && Math.abs(c.ctrl.pos.y-4.22)<.05, c.ctrl.pos.toArray());
      }
      // At 20 fps a straight sprint can skip three risers. Check support
      // throughout the run, including the descent from the upper landing.
      sprint=true;
      reset([-48,.02,8.4]); c.ctrl.pos.y=.02;
      for(const dz of [1,-1]) {
        direction.set(0,0,dz);
        let supported=true;
        for(let i=0;i<60;i++){
          step(.05);
          const {y,z}=c.ctrl.pos;
          const treadY=.02+.2*Math.min(21,Math.max(0,1+Math.floor((z-9.20)/.24)));
          supported &&= y>=treadY-.03 && y<=treadY+.45;
          if(dz>0 ? z>=15 : z<=8.6) break;
        }
        check('sprint '+(dz>0?'up':'down')+' every tread',supported &&
          (dz>0 ? c.ctrl.pos.z>=15 : c.ctrl.pos.z<=8.6),c.ctrl.pos.toArray());
      }
      for(const dx of [-1,1]) for(const dz of [-.3,.3]) {
        c.ctrl.pos.set(-48,2.42,12.0); c.ctrl.vel.set(0,0,0); c.ctrl.mode='ground';
        direction.set(dx,0,dz).normalize();
        let inside=true;
        for(let i=0;i<12;i++) {
          step(.05);
          const {x,y,z}=c.ctrl.pos;
          inside &&= x>=-49.09 && x<=-46.91 && y>.02 && z<14.24 && z>9.20;
        }
        check(`sprint along stair wall dx=${dx} dz=${dz}`,inside,c.ctrl.pos.toArray());
      }
      // Keep pushing diagonally across the seam of the two rear wall meshes.
      reset([-48,.02,8.4]); c.ctrl.pos.y=.02; direction.set(-.8,0,1).normalize();
      let behindWall=false;
      for(let i=0;i<80;i++) {
        step(.05); behindWall ||= c.ctrl.pos.z>15.54;
      }
      check('diagonal sprint stays inside the landing wall',!behindWall &&
        c.ctrl.pos.x < -50 && Math.abs(c.ctrl.pos.y-4.22)<.05,c.ctrl.pos.toArray());
      // A fast frame arriving from the stairs must also hit the real wall.
      reset([-48,4.22,15.4]); c.ctrl.vel.set(0,0,40); direction.set(0,0,1); step(.05);
      check('swept landing collision', c.ctrl.pos.z <= 15.54, c.ctrl.pos.toArray());
      sprint=true;
      for(const [name,start,dir,valid] of [
        ['rear west corner',[-58.7,4.22,13.3],[0,0,1],p=>p.z<=13.58],
        ['window pane',[-55.3,4.22,8.2],[0,0,-1],p=>p.z>=7.54],
        ['stairwell left wall',[-48.8,3.82,13.7],[-1,0,0],p=>p.x>=-49.09],
      ]) {
        reset(start); direction.set(...dir); for(let i=0;i<50;i++)step(.05);
        check(name, valid(c.ctrl.pos), c.ctrl.pos.toArray());
      }
      for(const z of [13.99,14.05,14.12,14.2,14.24]) {
        const y=c.groundAt(-53.9,z,6,4.22,4.22);
        check(`door threshold support ${z}`, Math.abs(y-4.22)<.01, y);
      }
      const windowRay = new T.Raycaster();
      const countWindowFaces = (origin, direction, distance) => {
        windowRay.set(new T.Vector3(...origin), new T.Vector3(...direction));
        windowRay.far = distance + .001;
        return windowRay.intersectObjects(c.level7.collisionMeshes, false)
          .filter(hit => Math.abs(hit.distance - distance) < .001).length;
      };
      const sillFaceCounts = [6.95, 7.05, 7.16, 7.26].map(z =>
        countWindowFaces([-55.37, 4.75, z], [0, -1, 0], .11));
      check('window wall and sill have one top surface at every depth',
        sillFaceCounts.every(count => count === 1), sillFaceCounts);
      const railFaceCounts = [4.67, 6.84].flatMap(y =>
        [-58.17, -56.19, -54.19, -52.23].map(x =>
          countWindowFaces([x, y, 7.5], [0, 0, -1], .37)));
      check('window rails and uprights meet without overlapping front faces',
        railFaceCounts.every(count => count === 1), railFaceCounts);
      // Test above the sill: its collision must not mask a missing glass pane.
      const paneHit=c.castRay(new T.Vector3(-55.3,5.5,8),new T.Vector3(0,0,-1),1.2);
      check('glass pane has a swept-ray surface',!!paneHit && Math.abs(paneHit.point.z-7.12)<.01,
        paneHit?.point.toArray());
      reset([-55.3,5.2,8]); c.ctrl.mode='air'; c.ctrl.vel.set(0,0,-40);
      direction.set(0,0,-1); step(.05);
      check('airborne player cannot cross glass',c.ctrl.pos.z>=7.54,c.ctrl.pos.toArray());
      for (const [name,pos] of [['apartment',[-54.5,4.22,12.5]],['landing',[-48,4.22,15.05]]]) {
        reset(pos); c.ctrl.mode='air'; c.ctrl.vel.set(0,13,0); direction.set(0,0,0);
        let maxY=c.ctrl.pos.y;
        for(let i=0;i<40;i++){step(.05);maxY=Math.max(maxY,c.ctrl.pos.y);}
        check(`${name} ceiling stops a jump vertically`, maxY<=5.321 &&
          Math.hypot(c.ctrl.pos.x-pos[0],c.ctrl.pos.z-pos[2])<.01 &&
          Math.abs(c.ctrl.pos.y-4.22)<.01, {maxY,pos:c.ctrl.pos.toArray()});
      }
      // Probe the full span at several heights, including both jambs and
      // the lintel over the 2.2 m opening into the corridor.
      const ray=new T.Raycaster();
      for(const y of [4.35,5.5,6.9]) for(let x=-59.05;x<-51.2;x+=.2) {
        const doorway = x > -55.15 && x < -52.95 && y < 6.52;
        ray.set(new T.Vector3(x,y,13.8),new T.Vector3(0,0,1)); ray.far=.5;
        const hit=ray.intersectObjects(c.level7.collisionMeshes,false)[0];
        check(`${doorway ? 'open suite entrance' : 'rear wall ray'} ${x.toFixed(2)},${y}`,
          doorway ? !hit : Boolean(hit && Math.abs(hit.point.z - 13.99) < .01), hit?.point.toArray());
      }
      const resetCamera = pos => {
        standAt(pos);
        c.rig.initialized=false;
        c.rig.collT=1;c.rig.occlusionAngle=0;c.rig.blendT=0;c.rig.prevYaw=null;
      };
      // A close wall must keep both the lens and the avatar inside the landing.
      resetCamera([-48,4.22,15.5]);
      c.rig.update(1/60,{yaw:0,pitch:0},c.ctrl);
      check('camera stays inside landing wall',c.camera.position.z<15.95,c.camera.position.toArray());
      check('camera stays outside avatar at landing',
        c.camera.position.distanceTo(c.rig.smoothLook)>=1.2,c.camera.position.toArray());

      // Around walls and furniture, every cardinal viewing direction must
      // retain a readable third-person distance instead of entering the body.
      for (const [place,pos] of [['bedroom',[-54.5,4.22,11.2]],['window',[-55.3,4.22,7.8]],
                                  ['rear wall',[-58.7,4.22,13.4]],['corridor',[-53.9,4.22,14.8]]])
        for (const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
          resetCamera(pos);
          for(let i=0;i<45;i++)c.rig.update(1/60,{yaw,pitch:0},c.ctrl);
          const distance=c.camera.position.distanceTo(c.rig.smoothLook);
          check(`${place} camera readable at yaw ${yaw.toFixed(2)}`,distance>=1.2,
            {distance,pos:c.camera.position.toArray(),angle:c.rig.occlusionAngle});
        }

      // Holding an arrow key has to turn the view at once. The wall-dodge used
      // to answer each degree of yaw with an opposite offset, so indoors the
      // key appeared dead until the offsets ran out and the view jumped.
      const yawSpeed = 1.8;  // input.js updateLook
      for (const [place,pos] of [['bedroom',[-54.5,4.22,11.2]],['window',[-55.3,4.22,7.8]],
                                  ['rear wall',[-58.7,4.22,13.4]],['corridor',[-53.9,4.22,14.8]],
                                  ['landing',[-48,4.22,15.3]]])
        for (const sign of [1,-1]) {
          resetCamera(pos);
          const look={yaw:0,pitch:-.05};
          for(let i=0;i<45;i++)c.rig.update(1/60,look,c.ctrl);   // settle, dodge may engage
          const azimuth=()=>Math.atan2(c.camera.position.x-c.rig.smoothLook.x,
                                       c.camera.position.z-c.rig.smoothLook.z);
          let previous=azimuth(), travelled=0, worstStep=Infinity;
          for(let i=0;i<60;i++){
            look.yaw+=sign*yawSpeed/60; c.rig.update(1/60,look,c.ctrl);
            let d=azimuth()-previous;
            while(d>Math.PI)d-=Math.PI*2; while(d<-Math.PI)d+=Math.PI*2;
            previous+=d; travelled+=d*sign; worstStep=Math.min(worstStep,d*sign);
          }
          const expected=yawSpeed;   // one second of held key, in radians
          check(`${place} view follows a held arrow key (${sign>0?'left':'right'})`,
            Math.abs(travelled-expected)<.02 && worstStep>-1e-3, {travelled,expected,worstStep});
        }

      // The prompt must be a real focused button, and a click must seat the
      // player on the following game frame.
      const chair=c.level7.apartmentFurniture.find(item=>item.type==='sit');
      reset([chair.x,chair.approachY,chair.z]);c.ctrl.mode='ground';
      c.updateTravelInteraction(1/60);
      await new Promise(resolve=>setTimeout(resolve,50));
      check('gamer prompt is visible with a free pointer',prompt.classList.contains('show') &&
        getComputedStyle(prompt).pointerEvents==='auto' && !document.pointerLockElement && c.phase==='play',
        {shown:prompt.className,active:document.activeElement?.id,phase:c.phase,
          locked:document.pointerLockElement?.tagName});
      prompt.click();
      const lockedOnSeatingFrame=c.updateTravelInteraction(1/60);
      check('gamer prompt click seats player',c.activeFurnitureInteraction?.type==='sit' &&
        c.ctrl.mode==='sit',{active:c.activeFurnitureInteraction?.type,mode:c.ctrl.mode});
      // The frame that seats her must ALSO lock the controller. animate() runs
      // `if (!locked) ctrl.update(...)`, so returning false here integrates one
      // more physics step over an avatar already parked on the cushion — and
      // this seat is pulled up under the desk, i.e. inside its collision
      // volume, so the solver threw her 26 cm backwards into the backrest and
      // the lock then held her there. One frame, permanent result.
      check('the seating frame locks the controller',lockedOnSeatingFrame===true,
        {returned:lockedOnSeatingFrame});
      // And the consequence, checked directly: running the real loop must not
      // move her off the anchor. Every pose measurement in this file places
      // the avatar by hand and so could never have caught that.
      for(let f=0;f<40;f++){
        const locked=c.updateTravelInteraction(1/60);
        if(!locked) c.ctrl.update(1/60,{pressed:()=>false,down:()=>false,
          moveVector:v=>v.set(0,0,0)},0,new T.Vector3(0,0,1));
      }
      check('the seated player stays on the anchor once the loop runs',
        Math.hypot(c.ctrl.pos.x-chair.x,c.ctrl.pos.z-chair.z)<.002 &&
        Math.abs(c.ctrl.pos.y-chair.y)<.002,
        {anchor:[chair.x,chair.y,chair.z],pos:c.ctrl.pos.toArray()});
      check('gamer seat opens with a readable full-body camera',
        c.ctrl.furnitureCamera?.distance>=2.7 && c.ctrl.furnitureCamera?.lookHeight<.9 &&
        Math.abs(c.input.yaw-chair.camera.yaw)<1e-6 && Math.abs(c.input.pitch-chair.camera.pitch)<1e-6,
        {camera:c.ctrl.furnitureCamera,yaw:c.input.yaw,pitch:c.input.pitch});
      const cushion=c.furnitureGeometry.getObjectByName('Level7_GamerSeat');
      const cushionBounds=new T.Box3().setFromObject(cushion);
      const backBounds=new T.Box3().setFromObject(c.furnitureGeometry.getObjectByName('Level7_GamerBackrest'));
      // The keyboard has no name of its own; it is the one 0.46 x 0.22 plane.
      let keyboard=null;
      c.furnitureGeometry.traverse(o=>{ const pr=o.isMesh&&o.geometry?.parameters;
        if(!keyboard&&pr&&Math.abs((pr.width??0)-.46)<1e-6&&Math.abs((pr.height??0)-.22)<1e-6) keyboard=o; });
      const kbBounds=new T.Box3().setFromObject(keyboard);
      check('gamer seat uses the visible cushion surface',
        Math.abs(c.ctrl.pos.y-cushionBounds.max.y)<.002,
        {anchor:c.ctrl.pos.y,surface:cushionBounds.max.y});
      for(const [gender,player] of Object.entries(c.players)) {
        const scale=player.group.scale.clone();
        player.setOutfit({pyjama:true});
        if(gender==='girl'){
          const w=player.wardrobe;
          check('tank top exposes both arms with its shoulder skin',
            w.pyjamaTop?.visible && w.pyjamaBareArms?.visible && w.pyjamaShoulders?.visible
            && w.pyjamaUpperSkin?.visible && !w.pyjamaSleeves?.visible && !w.swimsuitTop.visible);
          player.setOutfit({});
          check('changing back to street clothes removes the tank and skin patches',
            [w.pyjamaTop,w.pyjamaBareArms,w.pyjamaShoulders,w.pyjamaUpperSkin].every(m=>!m.visible));
          player.setOutfit({pyjama:true});
        }
        const legs=player.wardrobe.pyjamaLegs;
        check(`${gender} wears shorts and bare feet`, legs?.visible && player.wardrobe.pyjamaShorts?.visible
          && !player.wardrobe.swimLegs.visible && player.clothing.shoes.materials.every(m=>!m.visible));
        const stand=new T.Vector3(-54.5,4.22,11.2), still=new T.Vector3();
        for(let i=0;i<45;i++)player.update({dt:1/60,mode:'ground',pos:stand,vel:still});
        player.group.updateMatrixWorld(true);
        let sole=Infinity;
        const vertex=new T.Vector3();
        for(let i=0;i<legs.geometry.attributes.position.count;i++) {
          if(legs.geometry.attributes.position.getY(i)>.16)continue;
          legs.getVertexPosition(i,vertex);legs.localToWorld(vertex);
          sole=Math.min(sole,vertex.y-stand.y);
        }
        check(`${gender} bare soles reach the floor at rest`,sole>-.008 && sole<.012,{sole});
        for(let i=0;i<4;i++)player.update({dt:1/60,mode:'sit',pos:c.ctrl.pos,vel:c.ctrl.vel,
          posture:'sit',facingYaw:c.activeFurnitureInteraction.yaw,floorY:chair.approachY,
          seatPose:chair.pose});
        player.group.updateMatrixWorld(true);
        const forward=new T.Vector3(0,0,1).applyQuaternion(player.group.quaternion);
        const hip=player.bones.thigh_l.getWorldPosition(new T.Vector3());
        const knee=player.bones.calf_l.getWorldPosition(new T.Vector3());
        const foot=player.bones.foot_l.getWorldPosition(new T.Vector3());
        const chest=player.bones.spine_03.getWorldPosition(new T.Vector3());
        check(`${gender} faces the gamer screens`,forward.x>.999 && knee.x>hip.x+.2,
          {forward:forward.toArray(),hip:hip.toArray(),knee:knee.toArray()});
        check(`${gender} sits above the cushion with feet at floor height`,
          hip.y>cushionBounds.max.y+.09 && hip.y<cushionBounds.max.y+.35 &&
          foot.y>chair.approachY && foot.y<chair.approachY+.25,
          {hip:hip.toArray(),foot:foot.toArray(),cushion:cushionBounds.max.y});
        check(`${gender} retains normal scale when seated`,player.group.scale.equals(scale),scale.toArray());
        check(`${gender} pelvis clears the backrest and stays over the cushion`,
          hip.x>backBounds.max.x+.08 && hip.x<cushionBounds.max.x-.12,
          {hipX:hip.x,backrestFront:backBounds.max.x,seatFront:cushionBounds.max.x});
        // The thighs must lie ALONG the cushion, not dive through its front
        // lip: at the old 58 cm seat height they dropped 30 cm over their own
        // length and came out of the underside of the seat.
        check(`${gender} thighs rest along the cushion instead of diving through it`,
          hip.y-knee.y<.14 && knee.x>cushionBounds.max.x,
          {hipY:hip.y,kneeY:knee.y,kneeX:knee.x,seatFront:cushionBounds.max.x});
        // Typing, not lounging: the trunk carries ahead of the pelvis and the
        // shoulder blades stay off the backrest. The margin is 1 cm, not the
        // lean itself: the seat states ONE trunk pitch and the two rigs answer
        // it differently — the same -9 deg carries the girl's chest 4.9 cm
        // ahead of her pelvis and the man's 1.9 cm. Both are forward, which is
        // what this checks; the backrest clearance below is what matters.
        check(`${gender} leans into the desk rather than into the backrest`,
          chest.x>hip.x+.01 && chest.x>backBounds.max.x+.15,
          {chestX:chest.x,hipX:hip.x,backrestFront:backBounds.max.x});
        // The source combat trousers have a deliberately loose rear panel.
        // At a 90-degree hip bend it used to fan out behind the chair like a
        // second pelvis, making the seated avatar look cut in half.
        const pyjamaShorts=player.wardrobe.pyjamaShorts;
        let trouserRear=Infinity;
        if(pyjamaShorts){
          const p=new T.Vector3(),pos=pyjamaShorts.geometry.attributes.position;
          for(let i=0;i<pos.count;i++){
            pyjamaShorts.getVertexPosition(i,p);pyjamaShorts.localToWorld(p);
            if(p.y>cushionBounds.max.y-.04&&p.y<cushionBounds.max.y+.42)
              trouserRear=Math.min(trouserRear,p.x);
          }
        }
        check(`${gender} pyjama seat keeps a single body silhouette`,
          Number.isFinite(trouserRear)&&hip.x-trouserRear<.22,
          {hipX:hip.x,trouserRear,rearDepth:hip.x-trouserRear});
        const seatedMeshRear={};
        player.model.traverse(mesh=>{
          if(!mesh.isSkinnedMesh||!mesh.visible)return;
          const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
          if(mats.every(m=>!m||m.visible===false))return;
          const p=new T.Vector3(),pos=mesh.geometry.attributes.position;
          let rear=Infinity;
          for(let i=0;i<pos.count;i++){
            mesh.getVertexPosition(i,p);mesh.localToWorld(p);
            if(p.y>cushionBounds.max.y&&p.y<cushionBounds.max.y+.65)rear=Math.min(rear,p.x);
          }
          if(Number.isFinite(rear))seatedMeshRear[mesh.name||mesh.uuid]=hip.x-rear;
        });
        check(`${gender} seated wardrobe keeps one attached silhouette`,
          Object.entries(seatedMeshRear).filter(([name])=>name.startsWith('Wardrobe_'))
            .every(([,depth])=>depth<.22),
          seatedMeshRear);
        if(player.wardrobe.pyjamaTop){
          check(`${gender} pyjama top hem stays fitted behind the chair`,
            seatedMeshRear.Wardrobe_PyjamaTop<.115,
            {rearDepth:seatedMeshRear.Wardrobe_PyjamaTop});
        }
        // The one check that speaks for all of them: no visible skin or
        // garment may be INSIDE any part of the chair. Bones are no use here —
        // the pelvis cleared the backrest by 15 cm while the buttock, which is
        // 15 cm of flesh behind that joint, sat 0.3 mm inside it, and the
        // thigh cleared the cushion top while dipping 2.3 cm into its front
        // lip. So sweep the skinned mesh itself, every vertex, and report the
        // deepest entry with the part it entered.
        let deepest={depth:0,what:null,at:null};
        const vtx=new T.Vector3(), chairParts=[];
        c.furnitureGeometry.getObjectByName('Level7_GamerChair')
          .traverse(o=>{ if(o.isMesh) chairParts.push({name:o.name||o.geometry.type,
            box:new T.Box3().setFromObject(o)}); });
        player.model.traverse(mesh=>{
          if(!mesh.isSkinnedMesh||!mesh.visible) return;
          const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
          if(mats.every(m=>!m||m.visible===false)) return;   // retired wardrobe pieces
          const pos=mesh.geometry.attributes.position;
          for(let i=0;i<pos.count;i++){
            mesh.getVertexPosition(i,vtx); mesh.localToWorld(vtx);
            for(const part of chairParts){
              if(!part.box.containsPoint(vtx)) continue;
              const d=Math.min(vtx.x-part.box.min.x,part.box.max.x-vtx.x,
                               vtx.y-part.box.min.y,part.box.max.y-vtx.y,
                               vtx.z-part.box.min.z,part.box.max.z-vtx.z);
              if(d>deepest.depth) deepest={depth:d,what:`${mesh.name} in ${part.name}`,
                at:[+vtx.x.toFixed(3),+vtx.y.toFixed(3),+vtx.z.toFixed(3)]};
            }
          }
        });
        // 8 mm of give: a cushion is upholstery, and a contact patch that
        // grazes it reads as weight on the seat rather than as a clip.
        check(`${gender} body does not enter the chair`, deepest.depth<.008, deepest);
        // Both wrists land on the board, a knuckle over the keys.
        for(const side of ['l','r']) {
          const wrist=player.bones[`hand_${side}`].getWorldPosition(new T.Vector3());
          check(`${gender} ${side} hand rests on the keyboard`,
            wrist.x>kbBounds.min.x-.12 && wrist.x<kbBounds.max.x &&
            wrist.z>kbBounds.min.z && wrist.z<kbBounds.max.z &&
            wrist.y>kbBounds.max.y && wrist.y<kbBounds.max.y+.12,
            {wrist:wrist.toArray(),keyboard:[kbBounds.min.toArray(),kbBounds.max.toArray()]});
        }
      }
      c.leaveApartmentFurniture();

      return results;
    }''')
    mirror_report = page.evaluate("""() => {
      const c=window.__level7Test, {mirror,updateMirror}=c.level7.bathroom;
      const r=c.renderer, original=r.render;
      let passes=0;
      r.render=function(scene,camera) {
        if(camera===mirror.camera) passes++;
        return original.call(this,scene,camera);
      };
      const results=[];
      const configure=(position,target)=>{
        c.camera.position.set(...position);c.camera.lookAt(...target);
        c.camera.updateMatrixWorld(true);updateMirror(c.camera);
      };
      const mx=mirror.position.x;
      const look=[mx,5.79,12.32], near=[mx+0.12,5.85,13.85];
      const avatar=c.chosen.group;
      const oldPos=avatar.position.clone();
      avatar.position.set(mx-0.13,4.22,13.1);
      const rt=mirror.getRenderTarget();
      const read=()=>{
        const pixels=new Uint16Array(rt.width*rt.height*4);
        r.readRenderTargetPixels(rt,0,0,rt.width,rt.height,pixels);
        return pixels;
      };
      const changed=(a,b)=>a.reduce((n,v,i)=>n+(i%4!==3 && v!==b[i]),0);
      try {
        for(const post of [false,true]) {
          for(const [label,pos,target,expected] of [
            ['near',near,look,1],
            ['behind closed door',[-54.60,5.8,13.0],look,0],
            ['out of view',near,[mx+0.12,5.85,15.5],0],
            ['bedroom',[-54.5,5.8,11.2],[-53.0,5.7,8.1],0],
            ['beyond 3.5 m',[-52.5,5.8,13.4],look,0],
            ['street',[-48,1.7,4],look,0],
          ]) {
            configure(pos,target);passes=0;
            if(post) window.__postProcessing.render(1/60); else r.render(c.scene,c.camera);
            results.push({name:`mirror passes ${label}, post=${post}`,ok:passes===expected,detail:passes});
          }
        }
        configure(near,look);r.render(c.scene,c.camera);const still=read();
        avatar.position.x+=.56;r.render(c.scene,c.camera);const moved=read();
        configure([mx+0.46,5.74,13.65],look);r.render(c.scene,c.camera);
        for(const [name,count] of [['avatar',changed(still,moved)],['camera',changed(moved,read())]]) {
          results.push({name:'mirror follows '+name,ok:count>256,detail:count});
        }
      } finally {
        avatar.position.copy(oldPos);r.render=original;
        updateMirror(c.camera);
      }
      return results;
    }""")
    report.extend(mirror_report)
    (OUT / 'level7-integration.json').write_text(json.dumps(report, indent=2))
    for result in report:
        if not result['ok']:
            print('FAIL', result, flush=True)
    print(f"{sum(r['ok'] for r in report)}/{len(report)} checks passed", flush=True)

    # The manual renderer does not tick the HUD message fade.
    page.evaluate("document.getElementById('msg').style.opacity='0'")

    if os.environ.get('LEVEL7_SEAT_VISUAL') == '1':
        def save_canvas(name):
            encoded = page.evaluate('''() => {
              const c=window.__level7Test,r=c.renderer,gl=r.getContext();
              r.render(c.scene,c.camera);
              const w=r.domElement.width,h=r.domElement.height;
              const raw=new Uint8Array(w*h*4), flipped=new Uint8ClampedArray(w*h*4);
              gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw);
              for(let y=0;y<h;y++)flipped.set(raw.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);
              const copy=document.createElement('canvas');copy.width=w;copy.height=h;
              copy.getContext('2d').putImageData(new ImageData(flipped,w,h),0,0);
              return copy.toDataURL('image/png');
            }''')
            (OUT / name).write_bytes(base64.b64decode(encoded.split(',', 1)[1]))

        page.evaluate('''() => {
          const c=window.__level7Test,chair=c.level7.apartmentFurniture.find(s=>s.type==='sit');
          c.ctrl.pos.set(chair.x,chair.approachY,chair.z);c.ctrl.mode='ground';
          c.updateTravelInteraction(1);document.getElementById('furniturePrompt').click();
          c.updateTravelInteraction(1/60);
          for(let i=0;i<120;i++) {
            c.chosen.update({dt:1/60,mode:'sit',pos:c.ctrl.pos,vel:c.ctrl.vel,
              posture:'sit',facingYaw:chair.yaw,floorY:chair.approachY,seatPose:chair.pose});
            c.rig.update(1/60,c.input,c.ctrl);
          }
          c.renderer.setPixelRatio(1);c.renderer.setSize(640,400,false);
          c.camera.aspect=1.6;c.camera.updateProjectionMatrix();
          c.renderer.shadowMap.enabled=false;
          // Render the actual in-game chair camera rather than a diagnostic
          // free camera: this catches the close wide-angle view that made the
          // avatar appear half-sized even though its scale stayed at one.
          c.renderer.render(c.scene,c.camera);
          for(const id of ['loader','menu','pause'])document.getElementById(id).style.display='none';
        }''')
        save_canvas('level7-gamer-seated.png')
        page.evaluate('''() => {
          const c=window.__level7Test,chair=c.level7.apartmentFurniture.find(s=>s.type==='sit');
          c.camera.position.set(chair.x+.3,chair.y+1.0,chair.z+1.55);
          c.camera.lookAt(chair.x+.3,chair.y+.5,chair.z);
        }''')
        save_canvas('level7-gamer-seated-side.png')
        page.evaluate('''() => {
          const c=window.__level7Test;
          if(c.chosen.wardrobe?.pyjamaShorts)c.chosen.wardrobe.pyjamaShorts.visible=false;
          c.renderer.render(c.scene,c.camera);
        }''')
        save_canvas('level7-gamer-seated-side-no-pants.png')

    if os.environ.get('LEVEL7_FAST') != '1':
        camera_report = page.evaluate('''() => {
          const c=window.__level7Test, dt=1/60;
          c.ctrl.rescueTo(new c.THREE.Vector3(-54.5,4.22,11.2));
          c.ctrl.mode='ground';c.ctrl.vel.set(0,0,0);
          c.rig.initialized=false;c.rig.collT=1;c.rig.occlusionAngle=0;c.rig.blendT=0;
          for(let i=0;i<90;i++)c.rig.update(dt,{yaw:-Math.PI/2,pitch:-.05},c.ctrl);
          c.chosen.update({dt,mode:c.ctrl.mode,pos:c.ctrl.pos,vel:c.ctrl.vel});
          c.renderer.setPixelRatio(1);c.renderer.shadowMap.enabled=false;
          c.renderer.render(c.scene,c.camera);
          document.getElementById('loader').style.display='none';
          document.getElementById('menu')?.classList.remove('show');
          return {camera:c.camera.position.toArray(),player:c.ctrl.pos.toArray(),
            distance:c.camera.position.distanceTo(c.rig.smoothLook),angle:c.rig.occlusionAngle};
        }''')
        print('Player camera', camera_report, flush=True)
        page.screenshot(path=str(OUT / 'level7-player-camera.png'),timeout=120000)

    for name, cam, target in [
        ('bathroom-partition', [-58.55,5.72,9.08], [-58.48,5.60,12.3]),
        ('bathroom-door', [-53.30,5.69,12.64], [-55.5,5.50,13.11]),
        ('bathroom', [-56.03,5.73,13.06], [-59.12,5.34,13.12]),
        ('vasque', [-56.10,5.65,13.72], [-57.63,5.37,12.43]),
        ('mirror', [-57.52,5.85,13.85], [-57.64,5.79,12.32]),
        ('rear-wall', [-54.7,5.9,10.7], [-58.4,5.6,14]),
        ('landing', [-48,5.8,13.5], [-49.2,5.5,15.95]),
        ('door', [-54.2,5.8,12.5], [-53.9,5.5,15.5]),
    ]:
        if os.environ.get('LEVEL7_FAST') == '1':
            break
        if os.environ.get('LEVEL7_CAMERA_ONLY') == '1':
            break
        page.evaluate('''a => {const c=window.__level7Test;
          c.renderer.setPixelRatio(1);c.renderer.shadowMap.enabled=false;
          c.camera.position.set(...a.cam);c.camera.lookAt(...a.target);
          c.level7.bathroom.updateMirror(c.camera);
          c.renderer.render(c.scene,c.camera);
          document.getElementById('loader').style.display='none';
          document.getElementById('menu')?.classList.remove('show');
        }''', dict(cam=cam,target=target))
        page.screenshot(path=str(OUT / f'level7-{name}.png'),timeout=120000)
    browser.close()
    assert not errors, errors
    assert all(result['ok'] for result in report), 'See scratch/level7-integration.json'

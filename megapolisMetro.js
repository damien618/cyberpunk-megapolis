import * as THREE from 'three';
import {buildCityBoxes} from './cityBoxes.js?v=3';
import {PLAYER_RADIUS} from './controller.js';
import {createMetroPassengers} from './metroPassengers.js';
import {buildMetroEntrances, buildMetroScenery, buildMetroStairs, DECK, STOPS} from './metroStation.js';
import {CABIN_FLOOR, CABIN_WALL_Z, COACH_PITCH, DOORS, DOOR_HALF_WIDTH, coachBounds, coachWallSpans} from './metroTrain.js';
import {METRO_ACCESSES} from './metroAccess.js';

const OPEN = 1.15, CLOSE = 13, DWELL = CLOSE + OPEN, RUN = 8;
const LEG = DWELL + RUN, EXPRESS_RUNOUT = 76;
const DOOR_PLANE = CABIN_WALL_Z+.01, PLATFORM_EDGE = 1.69;
const ON_PLATFORM = PLATFORM_EDGE+PLAYER_RADIUS+.03;
const INSIDE_CABIN = DOOR_PLANE-PLAYER_RADIUS;
const BOARDING_APPROACH = ON_PLATFORM+.48;
const CABIN_DECK = DECK+CABIN_FLOOR;
const SEATED_POSE = {back:-.08,lean:0};
const MOVEMENT_KEYS = ['KeyW','KeyA','KeyS','KeyD'];
const LANDING_HEIGHT_MARGIN = .55;
const LANE_MARGIN = .07;
const STAIR_PACE = 1.65;
const STAIR_APPROACH = 1.2;
const boardingDoors = [-1,0,1].flatMap(coach =>
  DOORS.map(offset => ({coach,position:coach*COACH_PITCH+offset})),
);
const doorAt = x => boardingDoors.find(door => Math.abs(x-door.position) <= DOOR_HALF_WIDTH-PLAYER_RADIUS+.02);
const smooth = t => THREE.MathUtils.smoothstep(t, 0, 1);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;

function crossesStairLip(layout, from, to) {
  const start = layout.localX(from.x,from.z);
  const end = layout.localX(to.x,to.z);
  if (start<layout.top || end>=layout.top) return false;
  const fraction = (layout.top-start)/(end-start);
  const lateral = lerp(layout.localZ(from.x,from.z),layout.localZ(to.x,to.z),fraction);
  return Math.abs(lateral-layout.center)<layout.half-LANE_MARGIN &&
    Math.abs(lerp(from.y,to.y,fraction))<=LANDING_HEIGHT_MARGIN;
}

function cabinCollisions(stationBoxes, coach) {
  const [left,right] = coachBounds(coach);
  const local = [];
  function wall(x0,x1,z0,z1,{door=false, platformFace=false}={}) {
    local.push({x0,x1,door,platformFace,box:{x0,x1,z0,z1,y0:DECK,y1:DECK+2.5,collide:true,prop:true,camBlock:false}});
  }
  wall(left-.06,left+.06,-1.66,1.66);
  wall(right-.06,right+.06,-1.66,1.66);
  wall(left,right,-1.66,-1.52);
  for (const [low,high] of coachWallSpans(left,right)) {
    wall(low,high,1.51,1.70,{platformFace:true});
    for (const side of [-1,1]) {
      // The molded seats project into the aisle but leave room at each doorway.
      const z=side>0 ? .98 : -1.53;
      wall(low+.16,high-.16,z,z+.55);
    }
  }
  for (const offset of DOORS) wall(offset-DOOR_HALF_WIDTH,offset+DOOR_HALF_WIDTH,DOOR_PLANE,1.72,{door:true});
  const base = stationBoxes.aabbs.length;
  const aabbs = [...stationBoxes.aabbs,...local.map(part => part.box)];
  return {
    aabbs,
    setPose(center,open) {
      for (const part of local) {
        part.box.x0 = center+part.x0;
        part.box.x1 = center+part.x1;
        part.box.collide = !part.door || !open;
        // The open doorway can frame a shot from either side. Its adjoining
        // walls still block the view whenever the camera moves off that line.
        part.box.camBlock = part.platformFace && open;
      }
    },
    queryNearby(x,z,radius) {
      const nearby = stationBoxes.queryNearby(x,z,radius).filter(i => !aabbs[i].metroTrackGuard);
      for (let i=0;i<local.length;i++) {
        const b=local[i].box;
        if (b.collide && x+radius>=b.x0 && x-radius<=b.x1 && z+radius>=b.z0 && z-radius<=b.z1)
          nearby.push(base+i);
      }
      return nearby;
    },
  };
}

export async function createMetroService({scene, world, bw, ctrl, rig, input, population, bakePrefab, showMsg, facePlayer}) {
  const gates = buildMetroEntrances(world,bw,bakePrefab).map((model,index) => ({
    model, layout:METRO_ACCESSES[index], validated:false, comingUp:false, openness:0,
  }));
  const root = new THREE.Group();
  root.name = 'Métro M2';
  scene.add(root);
  const underground = new THREE.Group();
  underground.name = 'M2 · Néon-Centre — Avenue Ouest';
  underground.position.y = DECK;
  underground.visible = false;
  root.add(underground);
  const stationBoxes = buildCityBoxes(underground, 10);
  const stairs = buildMetroStairs(root,stationBoxes,bw);
  const scenery = buildMetroScenery(underground,stationBoxes);
  const passengers = await createMetroPassengers(root,underground,stairs,population?.people ?? []);
  root.updateMatrixWorld(true);
  const updateMatrices = underground.updateMatrixWorld;
  underground.updateMatrixWorld = function(force) {
    if (this.visible) updateMatrices.call(this,force);
  };
  const surfaceGround = ctrl.groundFn, surfaceCast = ctrl.castFn;
  let time = LEG*2-4, station = null, coach = null, cabinBoxes = null;
  let aboard = false;
  let seated = null;
  let announcedLeg = null;
  let cabinText, trainSpeed = 0;
  const walkingInput = {
    down: key => key !== 'Space' && input.down(key),
    pressed: key => key !== 'Space' && input.pressed(key),
    moveVector: out => input.moveVector(out),
  };
  const room = { x:0, z:0, yaw:0, w:17.5, d:2.68 };
  const cabinCamera = { interior:room, minY:DECK+.45, maxY:DECK+2.34 };
  const seatCamera = {...cabinCamera, distance:2.55, lookHeight:.69};
  function ground(x,z,yFrom=ctrl.pos.y+3,feetY=ctrl.pos.y,prevY=feetY) {
    if (coach !== null) return z < PLATFORM_EDGE ? CABIN_DECK : DECK;
    const support = stairs[station]?.heightAt(x,z);
    const reach = Math.min(yFrom,Math.max(feetY+.34,prevY+.31));
    if (support != null && support <= reach) return support;
    const {layout} = gates[station];
    if (layout.localX(x,z) >= layout.top && Math.max(feetY,prevY) >= -LANDING_HEIGHT_MARGIN)
      return surfaceGround(x,z,yFrom,feetY,prevY);
    return DECK;
  }
  function gatePosition({layout}) {
    const {x,y,z} = ctrl.pos;
    const along = layout.localX(x,z);
    return {
      along, depth:layout.gate-along, cross:Math.abs(layout.center-layout.localZ(x,z)),
      inbound:-layout.localX(ctrl.vel.x,ctrl.vel.z), nearLevel:Math.abs(y)<=LANDING_HEIGHT_MARGIN,
    };
  }
  function stairDistance(position) {
    if (coach !== null) return Infinity;
    if (station !== null) return stairs[station].distanceToFlight(position);
    let distance = Infinity;
    for (const access of stairs) distance = Math.min(distance,access.distanceToFlight(position));
    return distance;
  }
  function stairSpeedCap(position, desiredSpeed) {
    const distance = stairDistance(position);
    if (distance < STAIR_APPROACH) return lerp(STAIR_PACE,desiredSpeed,smooth(distance/STAIR_APPROACH));
  }
  function stairVisualHeight() {
    if (station !== null && coach === null && ctrl.mode === 'ground')
      return stairs[station].visualHeight(ctrl.pos);
  }
  function stairFraming() {
    return 1-smooth(stairDistance(ctrl.pos)/STAIR_APPROACH);
  }
  function place(x,y,z,yaw,pitch=-.08) {
    ctrl.pos.set(x,y,z);
    ctrl.prevY=y;
    ctrl.vel.set(0,0,0);
    ctrl.mode='ground';
    ctrl.webOn=false;
    ctrl.coyote=ctrl.airTime=ctrl.safeTimer=0;
    ctrl.lastSafe.copy(ctrl.pos);
    ctrl.hasSafe=true;
    input.yaw=yaw; input.pitch=pitch;
    facePlayer(yaw + Math.PI);
    rig.blendT=0; rig.resetFraming();
  }
  function activate(i) {
    station=i;
    ctrl.groundFn=ground;
    // Subway fixtures have exact collision boxes. Street grapple rays would
    // otherwise attach the runner to the underside of a building overhead.
    ctrl.castFn=()=>null;
    ctrl.bw=rig.bw=stationBoxes;
    rig.keepHeading=true;
  }
  function restoreStreet() {
    underground.visible=false;
    world.visible=true;
    ctrl.groundFn=surfaceGround;
    ctrl.castFn=surfaceCast;
    ctrl.bw=rig.bw=bw;
    rig.keepHeading=false;
    ctrl.speedMult=1;
    ctrl.furnitureCamera=null;
    station=null; coach=null; cabinBoxes=null; aboard=false; seated=null;
    for (const gate of gates) gate.validated = gate.comingUp = false;
  }
  function service() {
    const leg=Math.floor(time/LEG), from=leg%2, to=1-from, t=time-leg*LEG;
    const travel=smooth((t-DWELL)/RUN);
    return {leg,from,to,t,x:lerp(STOPS[from].x,STOPS[to].x,travel),
      doors:smooth(t/OPEN)*(1-smooth((t-CLOSE)/OPEN)), open:t>=OPEN && t<CLOSE};
  }
  function clearCabin() {
    coach=null; cabinBoxes=null; aboard=false; seated=null;
    ctrl.bw=rig.bw=stationBoxes;
    ctrl.furnitureCamera=null;
  }

  function prepareBoarding(s) {
    const {x,y,z} = ctrl.pos;
    if (aboard || (s.open && coach !== null && z < ON_PLATFORM)) return;
    const canApproach = s.open && s.from === station && z >= PLATFORM_EDGE && z <= BOARDING_APPROACH &&
      Math.abs(y-DECK)<.15 && ctrl.mode==='ground' && ctrl.vel.z<=.3;
    const door = canApproach ? doorAt(x-s.x) : undefined;
    if (door && coach !== door.coach) {
      coach=door.coach;
      cabinBoxes=cabinCollisions(stationBoxes,coach);
      ctrl.bw=rig.bw=cabinBoxes;
    } else if (!door && coach !== null) {
      clearCabin();
    }
  }

  function resolvePlayerMotion(from) {
    if (station !== null) {
      passengers.resolvePlayerMotion(ctrl,from);
      return;
    }
    const {x,y,z} = ctrl.pos;
    for (const [i,gate] of gates.entries()) {
      const tread = stairs[i].flightHeightAt(x,z);
      const landingOnTread = tread !== null && ctrl.vel.y <= 0 && from.y >= tread && y <= tread;
      if (!landingOnTread && !crossesStairLip(gate.layout,from,ctrl.pos)) continue;
      // Swap collision worlds before the street ground probe can miss the
      // tread, including when a jump from farther back lands in the opening.
      activate(i);
      gate.validated = true;
      gate.comingUp = false;
      gate.openness = 1;
      gate.model.setOpen(1);
      showMsg(gate.layout.name+' · Descendre vers le quai',2);
      return;
    }
  }
  function finishWalk() {
    if (station === null) return;
    const gate = gates[station];
    const {x,y,z} = ctrl.pos;
    if (coach === null && Math.abs(y)<=LANDING_HEIGHT_MARGIN && gate.layout.localX(x,z)>=gate.layout.top) {
      restoreStreet();
      gate.comingUp=true;
      gate.openness=1;
      gate.model.setOpen(1);
      showMsg('Sortie · '+gate.layout.name);
      return;
    }
    if (coach === null) return;
    ctrl.furnitureCamera = z < ON_PLATFORM ? cabinCamera : null;
    if (!aboard && z <= INSIDE_CABIN) {
      // Attach only after the runner has walked clear of the sill.
      const s=service();
      aboard=true;
      announcedLeg=s.leg;
      showMsg('M2 · Prochain arrêt : '+STOPS[s.to].name,3);
    } else if (aboard && z >= ON_PLATFORM) {
      // Detach on the platform without moving or reorienting the runner.
      station=service().from;
      clearCabin();
      ctrl.speedMult=1;
      showMsg(STOPS[station].name+' · Suivre les panneaux de sortie',3);
    }
  }

  function inDoorway(s) {
    const {x,z} = ctrl.pos;
    return z >= INSIDE_CABIN && z < ON_PLATFORM && doorAt(x-s.x)?.coach === coach;
  }

  function seatInReach() {
    const {x,z} = ctrl.pos;
    if (ctrl.mode !== 'ground' || Math.abs(z) > .72) return null;
    let nearest = null, bestGap = .38;
    const relativeX = x-scenery.shuttle.car.position.x;
    for (const seat of scenery.shuttle.seats[coach+1]) {
      const gap = Math.abs(relativeX-seat.x);
      if (seat.side*z < .17 || gap > bestGap) continue;
      nearest=seat;
      bestGap=gap;
    }
    return nearest;
  }

  function sitDown(seat) {
    seated={type:'sit', yaw:seat.yaw, approachY:CABIN_DECK, pose:SEATED_POSE, side:seat.side};
    ctrl.pos.set(scenery.shuttle.car.position.x+seat.x,DECK+seat.y,seat.z);
    ctrl.prevY=ctrl.pos.y;
    ctrl.vel.set(0,0,0);
    ctrl.mode='sit';
    ctrl.furnitureCamera=seatCamera;
    rig.resetFraming(seatCamera.distance);
  }

  function standUp() {
    // Step into the aisle at the same spot in the coach, even after a full trip.
    ctrl.pos.y=CABIN_DECK;
    ctrl.pos.z=seated.side*.44;
    ctrl.prevY=ctrl.pos.y;
    ctrl.mode='ground';
    ctrl.furnitureCamera=cabinCamera;
    seated=null;
    rig.resetFraming();
  }

  const boardText = ['',''];
  function update(dt,camera) {
    const previous = service();
    // Let players and passengers clear the sill before closing the doors.
    if (!(previous.open && previous.t+dt>=CLOSE &&
        ((coach !== null && inDoorway(previous)) || passengers.inDoorway(previous)))) time += dt;
    const s=service();
    if (station===null) {
      passengers.update(s,dt,camera,null,true,CLOSE,ctrl.pos);
      for (const gate of gates) {
        const {layout} = gate;
        const {along,depth,cross,nearLevel} = gatePosition(gate);
        const atGate = along>=layout.top && cross<layout.half-LANE_MARGIN && nearLevel;
        if (!atGate || depth < -2.1) gate.validated=false;
        if (!atGate || depth < -.83) gate.comingUp=false;
        gate.openness = THREE.MathUtils.damp(gate.openness,gate.validated || gate.comingUp ? 1 : 0,10,dt);
        gate.model.setOpen(gate.openness);
      }
      return;
    }
    const {x,y,z} = ctrl.pos;
    const access = stairs[station];
    const streetSide = coach === null && access.isStreetSide(x,y,z);
    world.visible = streetSide;
    underground.visible = !streetSide;
    if (!streetSide) prepareBoarding(s);
    const support = access.heightAt(x,z);
    ctrl.speedMult = coach !== null ? .49 : support !== null && y >= support-.34 ? .46 : 1;
    trainSpeed = dt > 0 ? Math.abs(s.x - scenery.shuttle.car.position.x) / dt : 0;
    scenery.shuttle.car.position.x=s.x;
    scenery.shuttle.setDoors(s.doors);
    const forward = STOPS[s.to].x>STOPS[s.from].x;
    const direction = forward ? 1 : -1;
    // The express travels from the shuttle's destination to its origin.
    // Successive legs meet at the same point beyond the tunnel portals.
    const expressStart=STOPS[s.to].x+direction*EXPRESS_RUNOUT;
    const expressEnd=STOPS[s.from].x-direction*EXPRESS_RUNOUT;
    scenery.express.car.position.x=lerp(expressStart,expressEnd,smooth(s.t/LEG));
    scenery.express.setDirection(!forward);
    scenery.express.setDestination('');
    scenery.shuttle.setDirection(forward);
    scenery.shuttle.setDestination(STOPS[s.to].name);
    for (const [i, lamp] of scenery.lamps.entries()) {
      lamp.visible = !aboard || s.t < DWELL;
      lamp.position.x = STOPS[aboard ? s.from : station].x + (i-1)*16;
    }
    scenery.cabinLight.visible = coach !== null;
    if (coach !== null) scenery.cabinLight.position.set(ctrl.pos.x+(aboard ? s.x-previous.x : 0),2.17,.12);
    const next = STOPS[s.t < DWELL ? s.from : s.to].name;
    const line = s.t < DWELL ? 'M2   /   À QUAI' : 'M2   /   PROCHAIN ARRÊT';
    if (cabinText !== next + line) {
      scenery.shuttle.displays.forEach(paint => paint(next,line));
      cabinText = next + line;
    }
    for(const i of STOPS.keys()) {
      const here=s.from===i && s.t<DWELL;
      const wait=Math.ceil((s.from===i?2*LEG:LEG)-s.t);
      const status=here?(s.t<CLOSE?'À QUAI   /   PORTES '+(s.open?'OUVERTES':'EN OUVERTURE'):'DÉPART IMMINENT'):
        'PROCHAINE RAME   /   '+wait+' S';
      if(boardText[i]!==status) {
        scenery.boards[i]('M2   '+STOPS[1-i].name,status);
        boardText[i]=status;
      }
    }
    if (coach !== null) {
      const center=s.x+coach*COACH_PITCH, [left,right]=coachBounds(coach);
      cabinBoxes.setPose(center,s.open);
      room.x=center+(left+right)/2;
      room.w=right-left-.4;
      // With the doors open the camera can follow through the same opening.
      const cameraBack = s.open ? 4.9 : 1.34;
      room.z=(cameraBack-1.34)/2;
      room.d=cameraBack+1.34;
    }
    if (aboard) {
      ctrl.pos.x += s.x-previous.x;
      if (s.open && announcedLeg !== s.leg) {
        announcedLeg=s.leg;
        const hint = seated ? 'Relevez-vous pour rejoindre le quai' : 'Rejoignez le quai à pied';
        showMsg('Arrivée à '+STOPS[s.from].name+' · '+hint,4);
      }
    }
    passengers.update(s,dt,camera,station,streetSide,CLOSE,ctrl.pos);
  }

  function action() {
    if (aboard) {
      if (seated) return {label:'Se relever', automatic:MOVEMENT_KEYS.some(key => input.pressed(key)), run:standUp};
      const seat=seatInReach();
      return seat ? {label:'S’asseoir', run:() => sitDown(seat)} : null;
    }
    if (station !== null || ctrl.mode !== 'ground') return null;
    for (const gate of gates) {
      const {depth,cross,inbound,nearLevel} = gatePosition(gate);
      if (!nearLevel || cross>=gate.layout.half-.11 || depth < -2 || depth > .16 || gate.validated || gate.comingUp) continue;
      return {label:'Composter le billet · '+gate.layout.name,automatic:depth>-.57 && inbound>1,keepWalking:true,run() {
        gate.validated = true;
        showMsg('Billet composté · '+gate.layout.name,1.5);
      }};
    }
    return null;
  }

  function warmGeometry(renderer, camera, updateLightSlots) {
    // Upload even the out-of-view batches while the loader is still up.
    // A tiny target keeps this warm-up from drawing over the menu.
    const target = new THREE.WebGLRenderTarget(1, 1, {type:THREE.HalfFloatType});
    const previousTarget = renderer.getRenderTarget();
    const {autoUpdate, needsUpdate} = renderer.shadowMap;
    const streetVisible = world.visible;
    const metroVisible = underground.visible;
    const culled = [];
    try {
      world.visible = false;
      underground.visible = true;
      root.traverseVisible(object => {
        if (!object.isMesh || !object.frustumCulled) return;
        object.frustumCulled = false;
        culled.push(object);
      });
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      updateLightSlots();
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
    } finally {
      for (const object of culled) object.frustumCulled = true;
      world.visible = streetVisible;
      underground.visible = metroVisible;
      renderer.shadowMap.autoUpdate = autoUpdate;
      renderer.shadowMap.needsUpdate = needsUpdate;
      renderer.setRenderTarget(previousTarget);
      target.dispose();
      updateLightSlots();
    }
  }

  return {
    root, warmGeometry, update, action, restoreStreet, resolvePlayerMotion, finishWalk,
    stairSpeedCap, stairVisualHeight, stairFraming, footing:ground,
    get playerInput() { return coach !== null || stairDistance(ctrl.pos) < STAIR_APPROACH ? walkingInput : input; },
    get riding() { return aboard; },
    get seatedPose() { return seated; },
    get inside() { return station !== null; },
    get speed() { return trainSpeed; },
    get trainX() { return scenery.shuttle.car.position.x; },
    startAtEntrance() {
      const {x, gateZ} = STOPS[0];
      const z = gateZ - 4.1;
      place(x, surfaceGround(x,z,2.8,0,0) ?? 0, z, Math.PI);
    },
    cameraFloor() {
      if (seated || ctrl.furnitureCamera === cabinCamera) return cabinCamera.minY;
      return (stairVisualHeight() ?? ground(ctrl.pos.x,ctrl.pos.z)) + .28;
    },
    dispose: passengers.dispose,
  };
}
